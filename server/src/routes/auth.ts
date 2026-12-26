import { randomUUID } from "node:crypto";
import { APIError } from "better-auth/api";
import { hashPassword } from "better-auth/crypto";
import { and, eq, gt, isNull, ne } from "drizzle-orm";
import { type Context, Hono } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { z } from "zod";
import type { ServerConfig } from "../config.js";
import { invites, session as sessionTable, user as userTable } from "../db/schema.js";
import { clearSetupCode, hasAdmin, verifySetupCode } from "../db/settings.js";
import { ApiError } from "../errors.js";
import {
  type AppEnv,
  hashToken,
  parseJson,
  type RouteContext,
  requireSettings,
  sanitizeUser,
  type UserLike,
} from "../http.js";
import { listUserSessions } from "../sessions.js";

const usernamePattern = /^[A-Za-z0-9_.]+$/;
const setupSchema = z.object({
  code: z.string().trim().min(1).max(64),
  username: z.string().trim().min(3).max(30).regex(usernamePattern),
  password: z.string().min(8).max(128),
});

const registerSchema = z.object({
  username: z.string().trim().min(3).max(30).regex(usernamePattern),
  password: z.string().min(8).max(128),
  invite: z.string().trim().min(1).max(256).optional(),
});

const loginSchema = z.object({
  username: z.string().trim().min(1).max(30),
  password: z.string().min(1).max(128),
});

const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(8).max(128),
});

// Better Auth requires an email; accounts here only have a username.
function syntheticEmail(): string {
  return `${randomUUID()}@users.invalid`;
}

function authCallHeaders(c: Context<AppEnv>, config: ServerConfig): Headers {
  const headers = new Headers(c.req.raw.headers);
  if (!headers.has("origin")) headers.set("origin", config.publicUrl);
  return headers;
}

async function readAuthError(res: Response): Promise<ApiError> {
  const body = (await res
    .clone()
    .json()
    .catch(() => ({}))) as { code?: string; message?: string };
  return new ApiError(
    res.status as ContentfulStatusCode,
    body.code ? body.code.toLowerCase() : "auth_error",
    body.message || "Authentication failed",
  );
}

async function withBearerHeader(res: Response): Promise<Response> {
  const data = (await res
    .clone()
    .json()
    .catch(() => null)) as { token?: string } | null;
  if (!data?.token || res.headers.has("set-auth-token")) return res;
  const headers = new Headers(res.headers);
  headers.set("set-auth-token", data.token);
  headers.delete("content-length");
  return new Response(JSON.stringify(data), { status: res.status, headers });
}

function clearSessionCookie(c: Context<AppEnv>, config: ServerConfig): void {
  const secure = config.publicUrl.startsWith("https://");
  const cookieName = `${secure ? "__Secure-" : ""}better-auth.session_token`;
  c.header(
    "Set-Cookie",
    `${cookieName}=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`,
    { append: true },
  );
}

// Setup, registration, sign-in and the signed-in user's own sessions.
export function authRoutes(ctx: RouteContext): Hono<AppEnv> {
  const { config, db, auth, requireAuth, enforce } = ctx;
  const app = new Hono<AppEnv>();

  app.post("/setup", enforce("setup", config.rateLimits.setup), async (c) => {
    const body = await parseJson(c, setupSchema);
    if (hasAdmin(db)) {
      throw new ApiError(409, "already_configured", "An admin account already exists");
    }
    if (!verifySetupCode(db, body.code)) {
      throw new ApiError(403, "invalid_setup_code", "Invalid setup code");
    }
    const res = await auth.api.signUpEmail({
      body: {
        email: syntheticEmail(),
        password: body.password,
        name: body.username,
        username: body.username,
      },
      headers: authCallHeaders(c, config),
      asResponse: true,
    });
    if (!res.ok) throw await readAuthError(res);
    const data = (await res.clone().json()) as {
      user: UserLike;
      token?: string;
    };
    try {
      db.update(userTable)
        .set({ role: "admin", updatedAt: new Date() })
        .where(eq(userTable.id, data.user.id))
        .run();
      clearSetupCode(db);
    } catch (error) {
      db.delete(userTable).where(eq(userTable.id, data.user.id)).run();
      throw error;
    }
    data.user.role = "admin";
    const headers = new Headers(res.headers);
    headers.delete("content-length");
    return new Response(JSON.stringify(data), { status: res.status, headers });
  });

  app.post("/auth/register", enforce("register", config.rateLimits.register), async (c) => {
    const body = await parseJson(c, registerSchema);
    const settings = requireSettings(db);

    let claimedInviteId: string | null = null;
    if (!settings.openRegistration) {
      if (!body.invite) throw new ApiError(403, "invite_required", "A valid invite is required");
      const invite = db
        .select()
        .from(invites)
        .where(
          and(
            eq(invites.tokenHash, hashToken(body.invite)),
            isNull(invites.usedAt),
            gt(invites.expiresAt, new Date()),
          ),
        )
        .get();
      if (!invite) throw new ApiError(403, "invalid_invite", "Invalid or expired invite");
      const claim = db
        .update(invites)
        .set({ usedAt: new Date() })
        .where(and(eq(invites.id, invite.id), isNull(invites.usedAt)))
        .run();
      if (claim.changes !== 1) {
        throw new ApiError(403, "invalid_invite", "Invalid or expired invite");
      }
      claimedInviteId = invite.id;
    }

    const releaseInvite = () => {
      if (!claimedInviteId) return;
      db.update(invites)
        .set({ usedAt: null })
        .where(and(eq(invites.id, claimedInviteId), isNull(invites.usedBy)))
        .run();
    };

    try {
      const res = await auth.api.signUpEmail({
        body: {
          email: syntheticEmail(),
          password: body.password,
          name: body.username,
          username: body.username,
        },
        headers: authCallHeaders(c, config),
        asResponse: true,
      });
      if (!res.ok) {
        releaseInvite();
        throw await readAuthError(res);
      }
      const data = (await res.clone().json()) as { user: UserLike };
      if (claimedInviteId) {
        db.update(invites)
          .set({ usedBy: data.user.id })
          .where(eq(invites.id, claimedInviteId))
          .run();
      }
      return await withBearerHeader(res);
    } catch (error) {
      releaseInvite();
      throw error;
    }
  });

  app.post("/auth/login", enforce("login", config.rateLimits.login), async (c) => {
    const body = await parseJson(c, loginSchema);
    const normalized = body.username.toLowerCase();
    const account = db.select().from(userTable).where(eq(userTable.username, normalized)).get();
    if (account?.disabled) {
      // same work as a wrong password, or the faster answer would tell that the account exists
      await hashPassword(body.password);
      throw new ApiError(401, "invalid_credentials", "Invalid username or password");
    }
    let res: Response;
    try {
      res = await auth.api.signInUsername({
        body: { username: body.username, password: body.password },
        headers: authCallHeaders(c, config),
        asResponse: true,
      });
    } catch (error) {
      if (error instanceof APIError) {
        throw new ApiError(401, "invalid_credentials", "Invalid username or password");
      }
      throw error;
    }
    if (!res.ok) {
      throw new ApiError(401, "invalid_credentials", "Invalid username or password");
    }
    return await withBearerHeader(res);
  });

  app.get("/me", requireAuth, (c) => {
    const authSession = c.get("auth");
    return c.json({
      user: sanitizeUser(authSession.user as unknown as UserLike),
      session: {
        id: authSession.session.id,
        expiresAt: authSession.session.expiresAt,
      },
    });
  });

  app.post(
    "/auth/password",
    requireAuth,
    enforce("password", config.rateLimits.login),
    async (c) => {
      const authSession = c.get("auth");
      const body = await parseJson(c, passwordChangeSchema);
      const res = await auth.api.changePassword({
        body,
        headers: authCallHeaders(c, config),
        asResponse: true,
      });
      if (!res.ok) throw await readAuthError(res);
      // Better Auth can do this too, but it would replace the session of this device as well.
      db.delete(sessionTable)
        .where(
          and(
            eq(sessionTable.userId, authSession.user.id),
            ne(sessionTable.id, authSession.session.id),
          ),
        )
        .run();
      return c.body(null, 204);
    },
  );

  app.post("/auth/logout", requireAuth, (c) => {
    const authSession = c.get("auth");
    db.delete(sessionTable).where(eq(sessionTable.id, authSession.session.id)).run();
    clearSessionCookie(c, config);
    return c.body(null, 204);
  });

  app.get("/auth/sessions", requireAuth, (c) => {
    const authSession = c.get("auth");
    const rows = listUserSessions(db, authSession.user.id);
    return c.json({
      sessions: rows.map((row) => ({
        ...row,
        current: row.id === authSession.session.id,
      })),
    });
  });

  app.delete("/auth/sessions/:id", requireAuth, (c) => {
    const authSession = c.get("auth");
    const id = c.req.param("id");
    const result = db
      .delete(sessionTable)
      .where(and(eq(sessionTable.id, id), eq(sessionTable.userId, authSession.user.id)))
      .run();
    if (result.changes === 0) throw new ApiError(404, "not_found", "Session not found");
    return c.body(null, 204);
  });

  return app;
}
