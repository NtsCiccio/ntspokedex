import { afterEach, describe, expect, it } from "vitest";
import { getClientIp, isTrustedProxy } from "../src/clientIp.js";
import { loadConfig, validatePublicUrl } from "../src/config.js";
import { createRateLimiter } from "../src/rateLimit.js";
import { bootstrapAdmin, createTestServer, jsonRequest, type TestServer } from "./helpers.js";

let server: TestServer | null = null;

afterEach(() => {
  server?.cleanup();
  server = null;
});

describe("CORS and headers", () => {
  it("allows only the configured app origins", async () => {
    server = createTestServer();
    for (const origin of ["tauri://localhost", "http://tauri.localhost", "http://localhost:1420"]) {
      const preflight = await server.instance.app.request("/api/v1/info", {
        method: "OPTIONS",
        headers: {
          Origin: origin,
          "Access-Control-Request-Method": "GET",
          "Access-Control-Request-Headers": "authorization",
        },
      });
      expect(preflight.headers.get("access-control-allow-origin")).toBe(origin);
      expect(preflight.headers.get("access-control-allow-credentials")).toBe("true");
    }

    const evil = await server.instance.app.request("/api/v1/info", {
      method: "OPTIONS",
      headers: {
        Origin: "https://evil.example",
        "Access-Control-Request-Method": "GET",
      },
    });
    expect(evil.headers.get("access-control-allow-origin")).toBeNull();

    const get = await server.instance.app.request("/api/v1/info", {
      headers: { Origin: "https://evil.example" },
    });
    expect(get.headers.get("access-control-allow-origin")).toBeNull();

    const mutated = await jsonRequest(server.instance, "/api/v1/auth/login", {
      body: { username: "admin", password: "password123" },
      headers: { Origin: "https://evil.example" },
    });
    expect(mutated.status).toBe(403);
    expect(await mutated.json()).toMatchObject({ code: "invalid_origin" });

    const sameOrigin = await jsonRequest(server.instance, "/api/v1/auth/login", {
      body: { username: "admin", password: "password123" },
      headers: { Origin: "http://localhost:3000" },
    });
    // Public URL is accepted even when not in the CORS allowlist (same-origin PWA).
    expect(sameOrigin.status).toBe(401);
  });

  it("omits the dev origin and requires HTTPS in production config", () => {
    const prod = loadConfig({
      NODE_ENV: "production",
      PUBLIC_URL: "https://pokedex.example.com",
      BETTER_AUTH_SECRET: "x".repeat(32),
    });
    expect(prod.allowedOrigins).toEqual(["tauri://localhost", "http://tauri.localhost"]);
    expect(() =>
      loadConfig({
        NODE_ENV: "production",
        PUBLIC_URL: "http://pokedex.example.com",
        BETTER_AUTH_SECRET: "x".repeat(32),
      }),
    ).toThrow(/HTTPS/);
    expect(() =>
      loadConfig({
        NODE_ENV: "production",
        PUBLIC_URL: "https://pokedex.example.com/app",
        BETTER_AUTH_SECRET: "x".repeat(32),
      }),
    ).toThrow(/root of a hostname/);
    expect(() =>
      loadConfig({
        NODE_ENV: "production",
        PUBLIC_URL: "https://pokedex.example.com",
      }),
    ).toThrow(/BETTER_AUTH_SECRET/);
    expect(validatePublicUrl("http://localhost:3000", "development")).toBe("http://localhost:3000");
    expect(() => validatePublicUrl("http://example.com", "development")).toThrow(/HTTPS/);
  });
});

describe("client IP and rate limits", () => {
  it("trusts forwarded headers only from configured proxies", () => {
    const headers = new Headers({ "x-forwarded-for": "203.0.113.9, 10.0.0.2" });
    expect(getClientIp(headers, "198.51.100.7", [])).toBe("198.51.100.7");
    expect(getClientIp(headers, "10.0.0.2", ["10.0.0.0/24"])).toBe("203.0.113.9");
    expect(getClientIp(headers, "::ffff:10.0.0.2", ["10.0.0.2"])).toBe("203.0.113.9");
    expect(getClientIp(headers, undefined, ["10.0.0.2"])).toBe("unknown");
    expect(isTrustedProxy("10.0.0.2", ["10.0.0.0/33"])).toBe(false);
    expect(isTrustedProxy("10.0.0.2", ["10.0.0.2"])).toBe(true);
  });

  it("resets a rate limit window after time passes", () => {
    let now = 1_000;
    const limiter = createRateLimiter(() => now);
    expect(limiter.check("k", 2, 1000).allowed).toBe(true);
    expect(limiter.check("k", 2, 1000).allowed).toBe(true);
    const denied = limiter.check("k", 2, 1000);
    expect(denied).toEqual({ allowed: false, retryAfterSeconds: 1 });
    now = 2500;
    expect(limiter.check("k", 2, 1000).allowed).toBe(true);
  });

  it("rate limits login attempts with Retry-After", async () => {
    server = createTestServer({
      rateLimits: { windowMs: 60_000, login: 2, register: 10, setup: 5, invites: 30, sync: 60 },
    });

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await jsonRequest(server.instance, "/api/v1/auth/login", {
        body: { username: "admin", password: "wrongpassword" },
      });
      expect(response.status).toBe(401);
    }
    const limited = await jsonRequest(server.instance, "/api/v1/auth/login", {
      body: { username: "admin", password: "wrongpassword" },
    });
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBeTruthy();
    expect(await limited.json()).toMatchObject({ code: "rate_limited" });
  });

  it("rate limits sync requests per client", async () => {
    server = createTestServer({
      rateLimits: { windowMs: 60_000, login: 10, register: 10, setup: 5, invites: 30, sync: 2 },
    });
    const admin = await bootstrapAdmin(server.instance);
    const info = await jsonRequest(server.instance, "/api/v1/info");
    const epoch = ((await info.json()) as { serverEpoch: string }).serverEpoch;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await jsonRequest(server.instance, "/api/v1/sync", {
        token: admin.token,
        body: { since: 0, epoch, mutations: [] },
      });
      expect(response.status).toBe(200);
    }
    const limited = await jsonRequest(server.instance, "/api/v1/sync", {
      token: admin.token,
      body: { since: 0, epoch, mutations: [] },
    });
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBeTruthy();
    expect(await limited.json()).toMatchObject({ code: "rate_limited" });
  });

  it("limits setup attempts as well", async () => {
    server = createTestServer({
      rateLimits: { windowMs: 60_000, login: 10, register: 10, setup: 2, invites: 30, sync: 60 },
    });
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await jsonRequest(server.instance, "/api/v1/setup", {
        body: { code: "WRONG123", username: "admin", password: "password123" },
      });
      expect(response.status).toBe(403);
    }
    const limited = await jsonRequest(server.instance, "/api/v1/setup", {
      body: { code: "WRONG123", username: "admin", password: "password123" },
    });
    expect(limited.status).toBe(429);
  });
});
