import { createHash } from "node:crypto";
import type { Context, MiddlewareHandler } from "hono";
import type { z } from "zod";
import type { Auth } from "./auth.js";
import { getClientIp, rateLimitAddress } from "./clientIp.js";
import type { ServerConfig } from "./config.js";
import type { AppDb, SqliteDatabase } from "./db/client.js";
import { getAppSettings } from "./db/settings.js";
import { ApiError } from "./errors.js";
import type { RateLimiter } from "./rateLimit.js";

type AuthSession = NonNullable<Awaited<ReturnType<Auth["api"]["getSession"]>>>;
export type AppEnv = { Variables: { auth: AuthSession } };

// What every group of routes needs; built once in createServer.
export interface RouteContext {
  config: ServerConfig;
  db: AppDb;
  sqlite: SqliteDatabase;
  auth: Auth;
  rateLimiter: RateLimiter;
  requireAuth: MiddlewareHandler<AppEnv>;
  enforce: (name: string, limit: number) => MiddlewareHandler<AppEnv>;
}

export type UserLike = {
  id: string;
  name: string;
  username?: string | null;
  displayUsername?: string | null;
  role?: string | null;
  disabled?: boolean | null;
  createdAt: Date;
  updatedAt: Date;
};

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function sanitizeUser(user: UserLike) {
  return {
    id: user.id,
    username: user.username ?? null,
    displayUsername: user.displayUsername ?? user.username ?? null,
    name: user.name,
    role: user.role === "admin" ? "admin" : "member",
    disabled: Boolean(user.disabled),
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function remoteAddress(c: Context<AppEnv>): string | undefined {
  const env = c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined;
  return env?.incoming?.socket?.remoteAddress;
}

// One limit per account once signed in: a family behind one router shares its address.
export function rateLimitClient(c: Context<AppEnv>, config: ServerConfig): string {
  const session = c.get("auth") as AuthSession | undefined;
  if (session) return `user:${session.user.id}`;
  return rateLimitAddress(getClientIp(c.req.raw.headers, remoteAddress(c), config.trustedProxies));
}

export function requireSettings(db: AppDb) {
  const settings = getAppSettings(db);
  if (!settings) throw new ApiError(500, "not_configured", "Server settings missing");
  return settings;
}

export async function parseJson<T>(c: Context<AppEnv>, schema: z.ZodType<T>): Promise<T> {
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
