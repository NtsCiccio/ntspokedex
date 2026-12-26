import { readFileSync } from "node:fs";
import { APIError } from "better-auth/api";
import { eq } from "drizzle-orm";
import { Hono, type MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { type Auth, createAuth } from "./auth.js";
import { createCatalog } from "./catalog.js";
import type { ServerConfig } from "./config.js";
import { type AppDb, openDatabase, type SqliteDatabase } from "./db/client.js";
import { migrateWithBackup } from "./db/migrate.js";
import { session as sessionTable } from "./db/schema.js";
import { ensureAdminSetupCode, ensureAppSettings } from "./db/settings.js";
import { ApiError } from "./errors.js";
import {
  type AppEnv,
  type RouteContext,
  rateLimitClient,
  requireSettings,
  type UserLike,
} from "./http.js";
import { createRateLimiter, type RateLimiter } from "./rateLimit.js";
import { adminRoutes } from "./routes/admin.js";
import { authRoutes } from "./routes/auth.js";
import { collectionRoutes } from "./routes/collections.js";
import { webRoutes } from "./routes/web.js";
import { setupPageHtml } from "./setupPage.js";

function serverVersion(): string {
  try {
    const raw = readFileSync(new URL("../package.json", import.meta.url), "utf8");
    return (JSON.parse(raw) as { version?: string }).version ?? "0.0.0";
  } catch {
    return "0.0.0";
  }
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
  options: { rateLimiter?: RateLimiter; fetch?: typeof fetch } = {},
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
  const catalog = createCatalog({
    dir: config.catalogDir,
    maxBytes: config.catalogMaxBytes,
    fetch: options.fetch,
  });
  const app = new Hono<AppEnv>();

  const enforce = (name: string, limit: number): MiddlewareHandler<AppEnv> => {
    return async (c, next) => {
      const key = `${name}:${rateLimitClient(c, config)}`;
      const result = rateLimiter.check(key, limit, config.rateLimits.windowMs);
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
      exposeHeaders: ["set-auth-token"],
      credentials: true,
      maxAge: 600,
    }),
  );
  app.use("/api/*", async (c, next) => {
    c.header("Cache-Control", "no-store");
    await next();
  });
  // A full sync batch stays well below 1 MB; anything larger is refused before it is buffered.
  app.use(
    "/api/*",
    bodyLimit({
      maxSize: 1024 * 1024,
      onError: () => {
        throw new ApiError(413, "payload_too_large", "Request body too large");
      },
    }),
  );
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
    const settings = requireSettings(db);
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

  const ctx: RouteContext = { config, db, sqlite, auth, rateLimiter, requireAuth, enforce };
  app.route("/api/v1", authRoutes(ctx));
  app.route("/api/v1", collectionRoutes(ctx));
  app.route("/api/v1/admin", adminRoutes(ctx));
  app.route("/", webRoutes(ctx, catalog));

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
