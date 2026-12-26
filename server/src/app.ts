import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { serveStatic } from "@hono/node-server/serve-static";
import { APIError } from "better-auth/api";
import { and, count, desc, eq, gt, isNull } from "drizzle-orm";
import { type Context, Hono, type MiddlewareHandler } from "hono";
import { cors } from "hono/cors";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { z } from "zod";
import { type Auth, createAuth } from "./auth.js";
import { listBackupFiles } from "./backup.js";
import { runBackup } from "./backupService.js";
import { getClientIp } from "./clientIp.js";
import type { ServerConfig } from "./config.js";
import { type AppDb, openDatabase, type SqliteDatabase } from "./db/client.js";
import { migrateWithBackup } from "./db/migrate.js";
import { backupRuns, invites, session as sessionTable, user as userTable } from "./db/schema.js";
import {
  clearSetupCode,
  ensureAdminSetupCode,
  ensureAppSettings,
  getAppSettings,
  hasAdmin,
  updateAppSettings,
  verifySetupCode,
} from "./db/settings.js";
import { ApiError } from "./errors.js";
import {
  consumeOidcFlow,
  createOidcFlow,
  failOidcFlow,
  getOidcFlow,
  markOidcFlowReady,
  saveOidcFlow,
  verifyOidcPollSecret,
} from "./oidc.js";
import { createRateLimiter, type RateLimiter } from "./rateLimit.js";
import { setupPageHtml } from "./setupPage.js";
import {
  compareCollections,
  getSharedCollection,
  listCollectionShares,
  listMembers,
  listSharedCollections,
  revokeCollectionShare,
  shareCollection,
} from "./sharing.js";
import { handleSync, listOwnCollections, syncRequestSchema } from "./sync.js";

type AuthSession = NonNullable<Awaited<ReturnType<Auth["api"]["getSession"]>>>;
type AppEnv = { Variables: { auth: AuthSession } };

type UserLike = {
  id: string;
  name: string;
  username?: string | null;
  displayUsername?: string | null;
  email: string;
  role?: string | null;
  disabled?: boolean | null;
  createdAt: Date;
  updatedAt: Date;
};

const usernamePattern = /^[A-Za-z0-9_.]+$/;
const emailSchema = z.union([
  z.literal(""),
  z
    .string()
    .trim()
    .max(254)
    .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/),
]);

const setupSchema = z.object({
  code: z.string().trim().min(1).max(64),
  username: z.string().trim().min(3).max(30).regex(usernamePattern),
  password: z.string().min(8).max(128),
  email: emailSchema.optional(),
});

const registerSchema = z.object({
  username: z.string().trim().min(3).max(30).regex(usernamePattern),
  password: z.string().min(8).max(128),
  email: emailSchema.optional(),
  invite: z.string().trim().min(1).max(256).optional(),
});

const loginSchema = z.object({
  username: z.string().trim().min(1).max(30),
  password: z.string().min(1).max(128),
});

const oidcStartSchema = z.object({
  mode: z.enum(["browser", "native"]),
  invite: z.string().trim().min(1).max(256).optional(),
});

const oidcPollSchema = z.object({
  flowId: z.string().trim().min(1).max(128),
  pollSecret: z.string().trim().min(1).max(128),
});

const inviteCreateSchema = z
  .object({
    expiresInDays: z.number().int().min(1).max(365).default(7),
  })
  .default({ expiresInDays: 7 });

const settingsPatchSchema = z.object({
  groupName: z.string().trim().min(1).max(80).optional(),
  openRegistration: z.boolean().optional(),
  backupRetention: z.number().int().min(1).max(365).optional(),
});

const disableUserSchema = z.object({ disabled: z.boolean() });

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function syntheticEmail(): string {
  return `${randomUUID()}@users.invalid`;
}

function realEmail(email: string): string | null {
  return email.endsWith("@users.invalid") ? null : email;
}

function sanitizeUser(user: UserLike) {
  return {
    id: user.id,
    username: user.username ?? null,
    displayUsername: user.displayUsername ?? user.username ?? null,
    name: user.name,
    email: realEmail(user.email),
    role: user.role === "admin" ? "admin" : "member",
    disabled: Boolean(user.disabled),
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function serverVersion(): string {
  try {
    const raw = readFileSync(new URL("../package.json", import.meta.url), "utf8");
    return (JSON.parse(raw) as { version?: string }).version ?? "0.0.0";
  } catch {
    return "0.0.0";
  }
}

function remoteAddress(c: Context<AppEnv>): string | undefined {
  const env = c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined;
  return env?.incoming?.socket?.remoteAddress;
}

function authCallHeaders(c: Context<AppEnv>, config: ServerConfig): Headers {
  const headers = new Headers(c.req.raw.headers);
  if (!headers.has("origin")) headers.set("origin", config.publicUrl);
  return headers;
}

async function parseJson<T>(c: Context<AppEnv>, schema: z.ZodType<T>): Promise<T> {
  const text = await c.req.text();
  let raw: unknown;
  if (text.trim() !== "") {
    try {
      raw = JSON.parse(text);
    } catch {
      throw new ApiError(400, "invalid_json", "Invalid JSON body");
    }
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new ApiError(400, "validation_error", issue?.message ?? "Invalid request");
  }
  return parsed.data;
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

function oidcResultPage(title: string, message: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head><body><main><h1>${title}</h1><p>${message}</p></main></body></html>`;
}

const oidcPageHeaders = {
  "Content-Security-Policy":
    "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
};

function setCookiesFromResponse(res: Response): string[] {
  const getSetCookie = (res.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie;
  if (typeof getSetCookie === "function") return getSetCookie.call(res.headers);
  const single = res.headers.get("set-cookie");
  return single ? [single] : [];
}

function normalizedOidcError(raw: string | undefined): string {
  const value = (raw ?? "").trim().toLowerCase();
  return /^[a-z0-9_]{1,64}$/.test(value) ? value : "oidc_error";
}

export interface ServerInstance {
  app: Hono<AppEnv>;
  config: ServerConfig;
  db: AppDb;
  sqlite: SqliteDatabase;
  auth: Auth;
  setupCode: string | null;
  rateLimiter: RateLimiter;
  close(): void;
}

export function createServer(
  config: ServerConfig,
  options: { rateLimiter?: RateLimiter } = {},
): ServerInstance {
  const { sqlite, db } = openDatabase(config.databasePath);
  try {
    migrateWithBackup({
      db,
      sqlite,
      migrationsFolder: config.migrationsDir,
      backupDir: config.backupDir,
      backupRetention: config.backupRetention,
    });
    ensureAppSettings(db, {
      groupName: config.groupName,
      backupRetention: config.backupRetention,
      minAppVersion: config.minAppVersion,
    });
  } catch (error) {
    sqlite.close();
    throw error;
  }

  const setupCode = ensureAdminSetupCode(db);
  const auth = createAuth(db, config);
  const rateLimiter = options.rateLimiter ?? createRateLimiter();
  const app = new Hono<AppEnv>();

  const enforce = (name: string, limit: number): MiddlewareHandler<AppEnv> => {
    return async (c, next) => {
      const ip = getClientIp(c.req.raw.headers, remoteAddress(c), config.trustedProxies);
      const result = rateLimiter.check(`${name}:${ip}`, limit, config.rateLimits.windowMs);
      if (!result.allowed) {
        c.header("Retry-After", String(result.retryAfterSeconds));
        return c.json({ code: "rate_limited", message: "Too many requests" }, 429);
      }
      await next();
    };
  };

  app.use("*", async (c, next) => {
    c.header("X-Content-Type-Options", "nosniff");
    c.header("X-Frame-Options", "DENY");
    c.header("Referrer-Policy", "no-referrer");
    c.header("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    if (config.publicUrl.startsWith("https://")) {
      c.header("Strict-Transport-Security", "max-age=31536000");
    }
    await next();
  });

  const allowedOrigins = new Set(config.allowedOrigins);
  app.use(
    "/api/*",
    cors({
      origin: (origin) => (allowedOrigins.has(origin) ? origin : undefined),
      allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
      allowHeaders: ["Content-Type", "Authorization"],
      credentials: true,
      maxAge: 600,
    }),
  );
  app.use("/api/*", async (c, next) => {
    c.header("Cache-Control", "no-store");
    await next();
  });
  // Cookie sessions need origin validation on mutating routes; bearer clients may omit Origin.
  app.use("/api/v1/*", async (c, next) => {
    if (!["GET", "HEAD", "OPTIONS"].includes(c.req.method)) {
      const origin = c.req.header("origin");
      if (origin && origin !== config.publicUrl && !allowedOrigins.has(origin)) {
        throw new ApiError(403, "invalid_origin", "Origin not allowed");
      }
    }
    await next();
  });

  const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
    const authSession = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!authSession) throw new ApiError(401, "unauthorized", "Authentication required");
    const account = authSession.user as UserLike;
    if (account.disabled) {
      db.delete(sessionTable).where(eq(sessionTable.id, authSession.session.id)).run();
      throw new ApiError(401, "account_disabled", "Account disabled");
    }
    c.set("auth", authSession);
    await next();
  };

  const requireAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
    const authSession = c.get("auth");
    const role = (authSession.user as UserLike).role;
    if (role !== "admin") throw new ApiError(403, "forbidden", "Admin access required");
    await next();
  };

  app.onError((error, c) => {
    if (error instanceof ApiError) {
      return c.json({ code: error.code, message: error.message }, error.status);
    }
    if (error instanceof APIError) {
      const body = error.body as { code?: string; message?: string } | undefined;
      return c.json(
        {
          code: body?.code ? body.code.toLowerCase() : "auth_error",
          message: body?.message ?? error.message,
        },
        (error.statusCode || 400) as ContentfulStatusCode,
      );
    }
    console.error("unhandled server error", error);
    return c.json({ code: "internal_error", message: "Internal server error" }, 500);
  });

  app.notFound((c) => c.json({ code: "not_found", message: "Not found" }, 404));

  app.get("/healthz", (c) => c.json({ status: "ok" }));

  app.get("/api/v1/info", (c) => {
    const settings = getAppSettings(db);
    if (!settings) throw new ApiError(500, "not_configured", "Server settings missing");
    return c.json({
      apiVersion: 1,
      serverVersion: serverVersion(),
      groupName: settings.groupName,
      minAppVersion: settings.minAppVersion,
      serverEpoch: settings.serverEpoch,
    });
  });

  app.get("/setup", (c) =>
    c.html(setupPageHtml, 200, {
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    }),
  );

  app.post("/api/v1/setup", enforce("setup", config.rateLimits.setup), async (c) => {
    const body = await parseJson(c, setupSchema);
    if (hasAdmin(db)) {
      throw new ApiError(409, "already_configured", "An admin account already exists");
    }
    if (!verifySetupCode(db, body.code)) {
      throw new ApiError(403, "invalid_setup_code", "Invalid setup code");
    }
    const email = body.email?.trim() ? body.email.trim() : syntheticEmail();
    const res = await auth.api.signUpEmail({
      body: {
        email,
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

  app.post("/api/v1/auth/register", enforce("register", config.rateLimits.register), async (c) => {
    const body = await parseJson(c, registerSchema);
    const settings = getAppSettings(db);
    if (!settings) throw new ApiError(500, "not_configured", "Server settings missing");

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
      const email = body.email?.trim() ? body.email.trim() : syntheticEmail();
      const res = await auth.api.signUpEmail({
        body: {
          email,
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

  app.post("/api/v1/auth/login", enforce("login", config.rateLimits.login), async (c) => {
    const body = await parseJson(c, loginSchema);
    const normalized = body.username.toLowerCase();
    const account = db.select().from(userTable).where(eq(userTable.username, normalized)).get();
    if (!account || account.disabled) {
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

  app.get("/api/v1/me", requireAuth, (c) => {
    const authSession = c.get("auth");
    return c.json({
      user: sanitizeUser(authSession.user as unknown as UserLike),
      session: {
        id: authSession.session.id,
        expiresAt: authSession.session.expiresAt,
      },
    });
  });

  app.get("/api/v1/users", requireAuth, (c) => {
    const authSession = c.get("auth");
    return c.json({ users: listMembers(db, authSession.user.id) });
  });

  app.get("/api/v1/collections", requireAuth, (c) => {
    const authSession = c.get("auth");
    const rows = listOwnCollections(db, authSession.user.id);
    return c.json({
      collections: rows.map((row) => ({
        id: row.id,
        name: row.name,
        sortOrder: row.sortOrder,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        rev: row.rev,
      })),
    });
  });

  app.get("/api/v1/collections/:id/shares", requireAuth, (c) => {
    const authSession = c.get("auth");
    return c.json({
      shares: listCollectionShares(db, authSession.user.id, c.req.param("id")),
    });
  });

  app.put("/api/v1/collections/:id/shares/:userId", requireAuth, (c) => {
    const authSession = c.get("auth");
    return c.json({
      share: shareCollection(db, authSession.user.id, c.req.param("id"), c.req.param("userId")),
    });
  });

  app.delete("/api/v1/collections/:id/shares/:userId", requireAuth, (c) => {
    const authSession = c.get("auth");
    revokeCollectionShare(db, authSession.user.id, c.req.param("id"), c.req.param("userId"));
    return c.body(null, 204);
  });

  app.get("/api/v1/shared", requireAuth, (c) => {
    const authSession = c.get("auth");
    return c.json({ collections: listSharedCollections(db, authSession.user.id) });
  });

  app.get("/api/v1/shared/collections/:id", requireAuth, (c) => {
    const authSession = c.get("auth");
    return c.json({
      collection: getSharedCollection(db, authSession.user.id, c.req.param("id")),
    });
  });

  app.get("/api/v1/collections/:id/compare/:otherId", requireAuth, (c) => {
    const authSession = c.get("auth");
    return c.json(
      compareCollections(db, authSession.user.id, c.req.param("id"), c.req.param("otherId")),
    );
  });

  app.post("/api/v1/sync", requireAuth, enforce("sync", config.rateLimits.sync), async (c) => {
    const authSession = c.get("auth");
    const body = await parseJson(c, syncRequestSchema);
    const settings = getAppSettings(db);
    if (!settings) throw new ApiError(500, "not_configured", "Server settings missing");
    return c.json(handleSync(db, sqlite, authSession.user.id, settings.serverEpoch, body));
  });

  app.post("/api/v1/auth/logout", requireAuth, (c) => {
    const authSession = c.get("auth");
    db.delete(sessionTable).where(eq(sessionTable.id, authSession.session.id)).run();
    const secure = config.publicUrl.startsWith("https://");
    const cookieName = `${secure ? "__Secure-" : ""}better-auth.session_token`;
    c.header(
      "Set-Cookie",
      `${cookieName}=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`,
    );
    return c.body(null, 204);
  });

  app.get("/api/v1/auth/sessions", requireAuth, (c) => {
    const authSession = c.get("auth");
    const rows = db
      .select({
        id: sessionTable.id,
        createdAt: sessionTable.createdAt,
        updatedAt: sessionTable.updatedAt,
        expiresAt: sessionTable.expiresAt,
        ipAddress: sessionTable.ipAddress,
        userAgent: sessionTable.userAgent,
      })
      .from(sessionTable)
      .where(eq(sessionTable.userId, authSession.user.id))
      .orderBy(desc(sessionTable.createdAt))
      .all();
    return c.json({
      sessions: rows.map((row) => ({
        ...row,
        current: row.id === authSession.session.id,
      })),
    });
  });

  app.delete("/api/v1/auth/sessions/:id", requireAuth, (c) => {
    const authSession = c.get("auth");
    const id = c.req.param("id");
    const result = db
      .delete(sessionTable)
      .where(and(eq(sessionTable.id, id), eq(sessionTable.userId, authSession.user.id)))
      .run();
    if (result.changes === 0) throw new ApiError(404, "not_found", "Session not found");
    return c.body(null, 204);
  });

  app.use("/api/v1/admin/*", requireAuth, requireAdmin);

  app.get("/api/v1/admin/users", (c) => {
    const rows = db.select().from(userTable).all();
    return c.json({ users: rows.map((row) => sanitizeUser(row as unknown as UserLike)) });
  });

  app.post("/api/v1/admin/users/:id/disable", async (c) => {
    const authSession = c.get("auth");
    const body = await parseJson(c, disableUserSchema);
    const id = c.req.param("id");
    const target = db.select().from(userTable).where(eq(userTable.id, id)).get();
    if (!target) throw new ApiError(404, "not_found", "User not found");
    if (body.disabled && target.id === authSession.user.id) {
      throw new ApiError(400, "cannot_disable_self", "You cannot disable your own account");
    }
    if (body.disabled && target.role === "admin") {
      const activeAdmins = db
        .select({ value: count() })
        .from(userTable)
        .where(and(eq(userTable.role, "admin"), eq(userTable.disabled, false)))
        .get();
      if ((activeAdmins?.value ?? 0) <= 1) {
        throw new ApiError(400, "last_admin", "The last active admin cannot be disabled");
      }
    }
    db.update(userTable)
      .set({ disabled: body.disabled, updatedAt: new Date() })
      .where(eq(userTable.id, id))
      .run();
    if (body.disabled) {
      db.delete(sessionTable).where(eq(sessionTable.userId, id)).run();
    }
    const updated = db.select().from(userTable).where(eq(userTable.id, id)).get();
    if (!updated) throw new ApiError(404, "not_found", "User not found");
    return c.json({ user: sanitizeUser(updated as unknown as UserLike) });
  });

  app.get("/api/v1/admin/users/:id/sessions", (c) => {
    const id = c.req.param("id");
    const target = db.select().from(userTable).where(eq(userTable.id, id)).get();
    if (!target) throw new ApiError(404, "not_found", "User not found");
    const rows = db
      .select({
        id: sessionTable.id,
        createdAt: sessionTable.createdAt,
        updatedAt: sessionTable.updatedAt,
        expiresAt: sessionTable.expiresAt,
        ipAddress: sessionTable.ipAddress,
        userAgent: sessionTable.userAgent,
      })
      .from(sessionTable)
      .where(eq(sessionTable.userId, id))
      .orderBy(desc(sessionTable.createdAt))
      .all();
    return c.json({ sessions: rows });
  });

  app.delete("/api/v1/admin/sessions/:id", (c) => {
    const id = c.req.param("id");
    const result = db.delete(sessionTable).where(eq(sessionTable.id, id)).run();
    if (result.changes === 0) throw new ApiError(404, "not_found", "Session not found");
    return c.body(null, 204);
  });

  app.post("/api/v1/admin/invites", enforce("invites", config.rateLimits.invites), async (c) => {
    const authSession = c.get("auth");
    const body = await parseJson(c, inviteCreateSchema);
    const token = randomBytes(32).toString("base64url");
    const now = new Date();
    const expiresAt = new Date(now.getTime() + body.expiresInDays * 86_400_000);
    const id = randomUUID();
    db.insert(invites)
      .values({
        id,
        tokenHash: hashToken(token),
        createdBy: authSession.user.id,
        expiresAt,
        createdAt: now,
      })
      .run();
    return c.json({ invite: { id, token, expiresAt, createdAt: now } }, 201);
  });

  app.get("/api/v1/admin/invites", (c) => {
    const now = Date.now();
    const rows = db.select().from(invites).orderBy(desc(invites.createdAt)).all();
    return c.json({
      invites: rows.map((row) => ({
        id: row.id,
        createdBy: row.createdBy,
        createdAt: row.createdAt,
        expiresAt: row.expiresAt,
        usedAt: row.usedAt,
        usedBy: row.usedBy,
        used: row.usedAt !== null,
        expired: row.usedAt === null && row.expiresAt.getTime() <= now,
      })),
    });
  });

  app.delete("/api/v1/admin/invites/:id", (c) => {
    const id = c.req.param("id");
    const invite = db.select().from(invites).where(eq(invites.id, id)).get();
    if (!invite) throw new ApiError(404, "not_found", "Invite not found");
    if (invite.usedAt) throw new ApiError(409, "invite_already_used", "Invite was already used");
    db.delete(invites).where(eq(invites.id, id)).run();
    return c.body(null, 204);
  });

  const settingsView = () => {
    const settings = getAppSettings(db);
    if (!settings) throw new ApiError(500, "not_configured", "Server settings missing");
    return {
      groupName: settings.groupName,
      openRegistration: settings.openRegistration,
      backupRetention: settings.backupRetention,
      smtpConfigured: config.smtp !== null,
      oidcConfigured: config.oidc !== null,
    };
  };

  app.get("/api/v1/admin/settings", (c) => c.json({ settings: settingsView() }));

  app.put("/api/v1/admin/settings", async (c) => {
    const body = await parseJson(c, settingsPatchSchema);
    updateAppSettings(db, body);
    return c.json({ settings: settingsView() });
  });

  app.get("/api/v1/admin/backups", (c) => {
    const rows = db.select().from(backupRuns).orderBy(desc(backupRuns.startedAt)).all();
    return c.json({
      backups: rows,
      files: listBackupFiles(config.backupDir).map((file) => ({
        filename: file.filename,
        size: file.size,
        createdAt: file.createdAt,
      })),
    });
  });

  app.post("/api/v1/admin/backups", enforce("backups", config.rateLimits.invites), (c) => {
    const settings = getAppSettings(db);
    if (!settings) throw new ApiError(500, "not_configured", "Server settings missing");
    const backup = runBackup(db, sqlite, config.backupDir, settings.backupRetention, "admin");
    return c.json(
      {
        backup: {
          filename: backup.filename,
          size: backup.size,
          createdAt: backup.createdAt,
        },
      },
      201,
    );
  });

  app.get("/api/v1/auth/oidc/config", (c) => {
    const settings = getAppSettings(db);
    if (!settings) throw new ApiError(500, "not_configured", "Server settings missing");
    return c.json({
      oidc: config.oidc ? { displayName: config.oidc.displayName } : null,
      inviteRequired: !settings.openRegistration,
    });
  });

  app.post("/api/v1/auth/oidc/start", enforce("oidc_start", config.rateLimits.login), async (c) => {
    if (!config.oidc) {
      throw new ApiError(404, "oidc_not_configured", "OIDC is not configured");
    }
    const settings = getAppSettings(db);
    if (!settings) throw new ApiError(500, "not_configured", "Server settings missing");
    const body = await parseJson(c, oidcStartSchema);

    let inviteId: string | undefined;
    if (body.invite) {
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
      inviteId = invite.id;
    }

    const { flowId, pollSecret, expiresAt, flow } = createOidcFlow(db, {
      mode: body.mode,
      inviteId,
    });
    const callbackUrl = `${config.publicUrl}/api/v1/auth/oidc/finish?flow=${encodeURIComponent(flowId)}`;
    const errorUrl = `${config.publicUrl}/api/v1/auth/oidc/error?flow=${encodeURIComponent(flowId)}`;
    const headers = new Headers({
      origin: config.publicUrl,
      "x-oidc-flow-id": flowId,
    });
    let authRes: Response;
    try {
      authRes = await auth.api.signInSocial({
        body: {
          provider: "oidc",
          callbackURL: callbackUrl,
          newUserCallbackURL: callbackUrl,
          errorCallbackURL: errorUrl,
          disableRedirect: true,
        },
        headers,
        asResponse: true,
      });
    } catch (error) {
      consumeOidcFlow(db, flowId);
      throw error;
    }
    if (!authRes.ok) {
      consumeOidcFlow(db, flowId);
      throw await readAuthError(authRes);
    }
    const data = (await authRes.json()) as { url?: string };
    if (!data.url) {
      consumeOidcFlow(db, flowId);
      throw new ApiError(
        500,
        "oidc_start_failed",
        "OIDC provider did not return an authorization URL",
      );
    }
    const stateCookies = setCookiesFromResponse(authRes);
    flow.authorizationUrl = data.url;
    flow.stateCookies = stateCookies;
    saveOidcFlow(db, flowId, flow);

    if (body.mode === "native") {
      return c.json({
        flowId,
        pollSecret,
        launchUrl: `${config.publicUrl}/api/v1/auth/oidc/launch?flow=${encodeURIComponent(flowId)}`,
        expiresAt,
      });
    }
    for (const cookie of stateCookies) {
      c.header("Set-Cookie", cookie, { append: true });
    }
    return c.json({ flowId, pollSecret, authorizationUrl: data.url, expiresAt });
  });

  app.get("/api/v1/auth/oidc/launch", (c) => {
    const flowId = c.req.query("flow");
    const flow = flowId ? getOidcFlow(db, flowId) : null;
    if (flow?.status !== "pending" || !flow.authorizationUrl) {
      return c.html(
        oidcResultPage("Sign-in link expired", "Open the app and start sign-in again."),
        400,
        oidcPageHeaders,
      );
    }
    for (const cookie of flow.stateCookies ?? []) {
      c.header("Set-Cookie", cookie, { append: true });
    }
    return c.redirect(flow.authorizationUrl, 302);
  });

  app.get("/api/v1/auth/oidc/finish", async (c) => {
    const flowId = c.req.query("flow");
    const flow = flowId ? getOidcFlow(db, flowId) : null;
    if (!flow || !flowId) {
      return c.html(
        oidcResultPage("Sign-in failed", "This sign-in link is invalid or expired."),
        400,
        oidcPageHeaders,
      );
    }
    if (flow.mode === "browser" && flow.status !== "pending") {
      return c.redirect("/?oidc=return", 303);
    }
    if (flow.status === "ready") {
      return c.html(
        oidcResultPage("Sign-in complete", "You can return to the app."),
        200,
        oidcPageHeaders,
      );
    }
    if (flow.status === "failed") {
      clearSessionCookie(c, config);
      return c.html(
        oidcResultPage("Sign-in failed", "You can return to the app and try again."),
        200,
        oidcPageHeaders,
      );
    }

    const authSession = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!authSession) {
      failOidcFlow(db, flowId, "oidc_no_session");
      clearSessionCookie(c, config);
      if (flow.mode === "browser") return c.redirect("/?oidc=return", 303);
      return c.html(
        oidcResultPage("Sign-in failed", "You can return to the app and try again."),
        200,
        oidcPageHeaders,
      );
    }
    const account = authSession.user as unknown as UserLike;
    if (account.disabled) {
      db.delete(sessionTable).where(eq(sessionTable.id, authSession.session.id)).run();
      failOidcFlow(db, flowId, "account_disabled");
      clearSessionCookie(c, config);
      if (flow.mode === "browser") return c.redirect("/?oidc=return", 303);
      return c.html(
        oidcResultPage("Sign-in failed", "This account is disabled."),
        200,
        oidcPageHeaders,
      );
    }
    markOidcFlowReady(db, flowId, flow, {
      sessionToken: authSession.session.token,
      userId: account.id,
    });
    clearSessionCookie(c, config);
    if (flow.mode === "browser") return c.redirect("/?oidc=return", 303);
    return c.html(
      oidcResultPage("Sign-in complete", "You can return to the app."),
      200,
      oidcPageHeaders,
    );
  });

  app.get("/api/v1/auth/oidc/error", (c) => {
    const flowId = c.req.query("flow");
    const error = normalizedOidcError(c.req.query("error"));
    const flow = flowId ? failOidcFlow(db, flowId, error) : null;
    if (flow?.mode === "browser") return c.redirect("/?oidc=return", 303);
    return c.html(
      oidcResultPage("Sign-in failed", "You can return to the app and try again."),
      flow ? 200 : 400,
      oidcPageHeaders,
    );
  });

  app.post("/api/v1/auth/oidc/poll", enforce("oidc_poll", 120), async (c) => {
    const body = await parseJson(c, oidcPollSchema);
    const flow = getOidcFlow(db, body.flowId);
    if (!flow || !verifyOidcPollSecret(flow, body.pollSecret)) {
      throw new ApiError(404, "oidc_flow_expired", "Sign-in flow not found or expired");
    }
    if (flow.status === "pending") {
      return c.json({ status: "pending" }, 202);
    }
    if (flow.status === "failed") {
      const error = flow.error ?? "oidc_error";
      consumeOidcFlow(db, body.flowId);
      return c.json({ status: "failed", error });
    }
    const token = flow.sessionToken;
    const userId = flow.userId;
    consumeOidcFlow(db, body.flowId);
    if (!token || !userId) {
      throw new ApiError(401, "session_expired", "Sign-in session expired");
    }
    const sessionRow = db.select().from(sessionTable).where(eq(sessionTable.token, token)).get();
    const account = db.select().from(userTable).where(eq(userTable.id, userId)).get();
    if (!sessionRow || !account) {
      if (sessionRow) db.delete(sessionTable).where(eq(sessionTable.id, sessionRow.id)).run();
      throw new ApiError(401, "session_expired", "Sign-in session expired");
    }
    if (account.disabled) {
      db.delete(sessionTable).where(eq(sessionTable.id, sessionRow.id)).run();
      throw new ApiError(401, "account_disabled", "Account disabled");
    }
    return c.json({ status: "complete", token });
  });

  app.on(["GET", "POST"], "/api/auth/*", (c) => auth.handler(c.req.raw));

  if (config.webDir) {
    const webDir = config.webDir;
    app.use("/assets/*", serveStatic({ root: webDir }));
    app.use("/icons/*", serveStatic({ root: webDir }));
    app.on(["GET", "HEAD"], "/manifest.webmanifest", serveStatic({ root: webDir }));
    app.on(["GET", "HEAD"], "/sw.js", serveStatic({ root: webDir }));
    const indexHandler = serveStatic({ root: webDir, path: "index.html" });
    app.get("*", async (c, next) => {
      const requestPath = c.req.path;
      if (requestPath.startsWith("/api/") || requestPath === "/healthz") {
        await next();
        return;
      }
      if (
        requestPath.startsWith("/assets/") ||
        requestPath.startsWith("/icons/") ||
        requestPath === "/manifest.webmanifest" ||
        requestPath === "/sw.js"
      ) {
        return c.json({ code: "not_found", message: "Not found" }, 404);
      }
      return await indexHandler(c, next);
    });
  }

  return {
    app,
    config,
    db,
    sqlite,
    auth,
    setupCode,
    rateLimiter,
    close() {
      sqlite.close();
    },
  };
}
