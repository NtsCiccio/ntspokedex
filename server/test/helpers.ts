import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer, type ServerInstance } from "../src/app.js";
import { loadConfig, type ServerConfig } from "../src/config.js";
import type { RateLimiter } from "../src/rateLimit.js";

export interface TestServer {
  instance: ServerInstance;
  dir: string;
  config: ServerConfig;
  cleanup: () => void;
}

export function testConfig(dir: string, overrides: Partial<ServerConfig> = {}): ServerConfig {
  const base = loadConfig({
    NODE_ENV: "test",
    PUBLIC_URL: "http://localhost:3000",
    BETTER_AUTH_SECRET: "test-secret-0123456789abcdef0123456789abcdef",
    DATABASE_PATH: path.join(dir, "pokedex.sqlite"),
    BACKUP_DIR: path.join(dir, "backups"),
    MIGRATIONS_DIR: fileURLToPath(new URL("../drizzle", import.meta.url)),
  });
  return { ...base, ...overrides };
}

export function createTestServer(
  overrides: Partial<ServerConfig> = {},
  options: { rateLimiter?: RateLimiter; fetch?: typeof fetch } = {},
): TestServer {
  const dir = mkdtempSync(path.join(tmpdir(), "ntspokedex-server-"));
  const config = testConfig(dir, overrides);
  const instance = createServer(config, options);
  return {
    instance,
    dir,
    config,
    cleanup: () => {
      instance.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

export async function jsonRequest(
  instance: ServerInstance,
  path: string,
  options: {
    method?: string;
    body?: unknown;
    token?: string;
    cookie?: string;
    headers?: Record<string, string>;
  } = {},
): Promise<Response> {
  const headers: Record<string, string> = { ...(options.headers ?? {}) };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.cookie) headers.Cookie = options.cookie;
  return instance.app.request(path, {
    method: options.method ?? (options.body !== undefined ? "POST" : "GET"),
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
}

export interface SessionInfo {
  token: string;
  cookie: string | null;
  userId: string;
  response: Response;
}

export async function readSessionInfo(response: Response): Promise<SessionInfo> {
  const data = (await response.clone().json()) as {
    token?: string;
    user?: { id: string };
  };
  if (!response.ok) {
    throw new Error(`auth request failed: ${response.status} ${JSON.stringify(data)}`);
  }
  const token = response.headers.get("set-auth-token") ?? data.token;
  if (!token) throw new Error("missing session token");
  const setCookie = response.headers.get("set-cookie");
  const cookie = setCookie ? setCookie.split(";")[0] : null;
  return { token, cookie, userId: data.user?.id ?? "", response };
}

export async function bootstrapAdmin(
  instance: ServerInstance,
  username = "admin",
  password = "password123",
): Promise<SessionInfo> {
  if (!instance.setupCode) throw new Error("setup code missing");
  const response = await jsonRequest(instance, "/api/v1/setup", {
    body: { code: instance.setupCode, username, password },
  });
  return readSessionInfo(response);
}

export async function createInviteAndMember(
  instance: ServerInstance,
  adminToken: string,
  username = "member",
  password = "password123",
): Promise<SessionInfo> {
  const inviteRes = await jsonRequest(instance, "/api/v1/admin/invites", {
    token: adminToken,
    body: {},
  });
  if (!inviteRes.ok) throw new Error(`invite failed: ${inviteRes.status}`);
  const inviteData = (await inviteRes.json()) as { invite: { token: string } };
  const response = await jsonRequest(instance, "/api/v1/auth/register", {
    body: { username, password, invite: inviteData.invite.token },
  });
  return readSessionInfo(response);
}
