import { randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

export type ServerEnvName = "development" | "production" | "test";

export interface RateLimitsConfig {
  windowMs: number;
  login: number;
  register: number;
  setup: number;
  invites: number;
  sync: number;
}

export interface ServerConfig {
  env: ServerEnvName;
  host: string;
  port: number;
  publicUrl: string;
  databasePath: string;
  backupDir: string;
  backupRetention: number;
  catalogDir: string;
  catalogMaxBytes: number;
  secret: string;
  trustedProxies: string[];
  allowedOrigins: string[];
  migrationsDir: string;
  webDir: string | null;
  groupName: string;
  minAppVersion: string;
  mutationRetentionDays: number;
  rateLimits: RateLimitsConfig;
}

function parseList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

function positiveInt(value: string | undefined, fallback: number, name: string): number {
  if (value === undefined || value === "") return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive integer`);
  }
  return parsed;
}

function flag(value: string | undefined, name: string): boolean {
  const text = value?.trim().toLowerCase() ?? "";
  if (text === "" || text === "false") return false;
  if (text === "true") return true;
  throw new Error(`${name} must be true or false`);
}

function localHost(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "[::1]" ||
    hostname === "::1"
  );
}

export function validatePublicUrl(raw: string, env: ServerEnvName, allowHttp = false): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("PUBLIC_URL must be a valid URL");
  }
  if (url.username || url.password) throw new Error("PUBLIC_URL must not contain credentials");
  if (url.pathname !== "/" || url.search || url.hash) {
    throw new Error("PUBLIC_URL must be the root of a hostname, without path, query or hash");
  }
  if (allowHttp && url.protocol === "http:") return url.origin;
  if (env === "production") {
    if (url.protocol !== "https:") {
      throw new Error(
        "PUBLIC_URL must use HTTPS in production (set ALLOW_HTTP=true only on a private network)",
      );
    }
  } else if (url.protocol !== "https:" && !(url.protocol === "http:" && localHost(url.hostname))) {
    throw new Error(
      "PUBLIC_URL must use HTTPS (HTTP is allowed only for localhost in development)",
    );
  }
  return url.origin;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const envName: ServerEnvName =
    env.NODE_ENV === "production" ? "production" : env.NODE_ENV === "test" ? "test" : "development";
  const port = positiveInt(env.PORT, 3000, "PORT");
  const host = env.HOST?.trim() || "127.0.0.1";
  const publicUrl = validatePublicUrl(
    env.PUBLIC_URL ?? `http://localhost:${port}`,
    envName,
    flag(env.ALLOW_HTTP, "ALLOW_HTTP"),
  );

  const secret = env.BETTER_AUTH_SECRET ?? env.AUTH_SECRET;
  // the documented placeholder is public: sessions signed with it can be forged
  if (envName === "production" && (!secret || secret.length < 32 || /^replace-with/.test(secret))) {
    throw new Error(
      "BETTER_AUTH_SECRET must be a random value of at least 32 characters in production (openssl rand -hex 32)",
    );
  }

  const databasePath = path.resolve(env.DATABASE_PATH ?? "data/pokedex.sqlite");
  const backupDir = path.resolve(
    env.BACKUP_DIR ?? path.join(path.dirname(databasePath), "backups"),
  );

  return {
    env: envName,
    host,
    port,
    publicUrl,
    databasePath,
    backupDir,
    backupRetention: positiveInt(env.BACKUP_RETENTION, 14, "BACKUP_RETENTION"),
    // beside the database, on the same volume, but never part of a backup
    catalogDir: path.join(path.dirname(databasePath), "catalog"),
    catalogMaxBytes: positiveInt(env.CATALOG_CACHE_MB, 1024, "CATALOG_CACHE_MB") * 1024 * 1024,
    secret: secret ?? randomBytes(32).toString("hex"),
    trustedProxies: parseList(env.TRUSTED_PROXIES),
    allowedOrigins: [
      "tauri://localhost",
      "http://tauri.localhost",
      ...(envName === "production" ? [] : ["http://localhost:1420"]),
    ],
    migrationsDir: env.MIGRATIONS_DIR
      ? path.resolve(env.MIGRATIONS_DIR)
      : fileURLToPath(new URL("../drizzle", import.meta.url)),
    webDir: env.WEB_DIR?.trim() ? path.resolve(env.WEB_DIR.trim()) : null,
    groupName: env.GROUP_NAME?.trim() || "NTS Pokédex",
    minAppVersion: env.MIN_APP_VERSION?.trim() || "0.10.3",
    mutationRetentionDays: positiveInt(
      env.SYNC_MUTATION_RETENTION_DAYS,
      30,
      "SYNC_MUTATION_RETENTION_DAYS",
    ),
    rateLimits: {
      windowMs: positiveInt(env.RATE_LIMIT_WINDOW_MS, 60_000, "RATE_LIMIT_WINDOW_MS"),
      login: positiveInt(env.RATE_LIMIT_LOGIN, 10, "RATE_LIMIT_LOGIN"),
      register: positiveInt(env.RATE_LIMIT_REGISTER, 10, "RATE_LIMIT_REGISTER"),
      setup: positiveInt(env.RATE_LIMIT_SETUP, 5, "RATE_LIMIT_SETUP"),
      invites: positiveInt(env.RATE_LIMIT_INVITES, 30, "RATE_LIMIT_INVITES"),
      sync: positiveInt(env.RATE_LIMIT_SYNC, 600, "RATE_LIMIT_SYNC"),
    },
  };
}
