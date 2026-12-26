import { afterEach, describe, expect, it } from "vitest";
import { getAppSettings } from "../src/db/settings.js";
import {
  bootstrapAdmin,
  createInviteAndMember,
  createTestServer,
  jsonRequest,
  readSessionInfo,
  type TestServer,
} from "./helpers.js";

let server: TestServer | null = null;

afterEach(() => {
  server?.cleanup();
  server = null;
});

describe("info and setup", () => {
  it("serves health and public info without authentication", async () => {
    server = createTestServer();
    const health = await server.instance.app.request("/healthz");
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ status: "ok" });

    const info = await jsonRequest(server.instance, "/api/v1/info");
    expect(info.status).toBe(200);
    expect(info.headers.get("cache-control")).toBe("no-store");
    expect(info.headers.get("x-content-type-options")).toBe("nosniff");
    expect(info.headers.get("x-frame-options")).toBe("DENY");
    const body = (await info.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      apiVersion: 1,
      groupName: "NTS Pokédex",
      minAppVersion: "0.10.3",
    });
    expect(typeof body.serverVersion).toBe("string");
    expect(typeof body.serverEpoch).toBe("string");
    expect(Object.keys(body).sort()).toEqual(
      ["apiVersion", "groupName", "minAppVersion", "serverEpoch", "serverVersion"].sort(),
    );
  });

  it("prints a setup code while no admin exists and serves the setup page", async () => {
    server = createTestServer();
    expect(server.instance.setupCode).toMatch(/^[0-9A-F]{8}$/);

    const page = await server.instance.app.request("/setup");
    expect(page.status).toBe(200);
    expect(page.headers.get("content-security-policy")).toContain("default-src 'none'");
    const html = await page.text();
    expect(html).toContain("First admin setup");
    expect(html).toContain("/api/v1/setup");
    expect(html).not.toContain(server.instance.setupCode);
  });

  it("creates the first admin with the one-time code and invalidates it", async () => {
    server = createTestServer();
    const code = server.instance.setupCode as string;

    const rejected = await jsonRequest(server.instance, "/api/v1/setup", {
      body: { code: "WRONG123", username: "admin", password: "password123" },
    });
    expect(rejected.status).toBe(403);
    expect(await rejected.json()).toMatchObject({ code: "invalid_setup_code" });

    const invalid = await jsonRequest(server.instance, "/api/v1/setup", {
      body: { code, username: "a", password: "short" },
    });
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toMatchObject({ code: "validation_error" });

    const created = await jsonRequest(server.instance, "/api/v1/setup", {
      body: { code, username: "admin", password: "password123" },
    });
    expect(created.status).toBe(200);
    const session = await readSessionInfo(created);
    expect(session.token.length).toBeGreaterThan(10);
    expect(session.cookie).toContain("better-auth.session_token=");
    const data = (await created.json()) as {
      user: { role: string; username: string };
    };
    expect(data.user).toMatchObject({
      role: "admin",
      username: "admin",
    });

    const settings = getAppSettings(server.instance.db);
    expect(settings?.setupCodeHash).toBeNull();

    const second = await jsonRequest(server.instance, "/api/v1/setup", {
      body: { code, username: "other", password: "password123" },
    });
    expect(second.status).toBe(409);
    expect(await second.json()).toMatchObject({ code: "already_configured" });
  });

  it("does not print a setup code after restart once an admin exists", async () => {
    server = createTestServer();
    await bootstrapAdmin(server.instance);
    const dir = server.dir;
    const config = server.config;
    server.instance.close();
    server = null;

    const { createServer } = await import("../src/app.js");
    const reopened = createServer(config);
    try {
      expect(reopened.setupCode).toBeNull();
    } finally {
      reopened.close();
      const { rmSync } = await import("node:fs");
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("username login and sessions", () => {
  it("logs in with username and password", async () => {
    server = createTestServer();
    const admin = await bootstrapAdmin(server.instance);

    const me = await jsonRequest(server.instance, "/api/v1/me", { token: admin.token });
    expect(me.status).toBe(200);
    const meData = (await me.json()) as {
      user: { id: string; username: string; role: string };
      session: { id: string };
    };
    expect(meData.user).toMatchObject({
      id: admin.userId,
      username: "admin",
      role: "admin",
    });
    expect(meData.user).not.toHaveProperty("email");
    expect(meData.session.id.length).toBeGreaterThan(0);

    const login = await jsonRequest(server.instance, "/api/v1/auth/login", {
      body: { username: "ADMIN", password: "password123" },
    });
    expect(login.status).toBe(200);
    const session = await readSessionInfo(login);
    expect(session.userId).toBe(admin.userId);
    expect(login.headers.get("set-auth-token")).toBeTruthy();
    expect(login.headers.get("set-cookie")).toContain("HttpOnly");

    const cookieMe = await jsonRequest(server.instance, "/api/v1/me", {
      cookie: session.cookie ?? "",
    });
    expect(cookieMe.status).toBe(200);

    const wrong = await jsonRequest(server.instance, "/api/v1/auth/login", {
      body: { username: "admin", password: "wrongpassword" },
    });
    expect(wrong.status).toBe(401);
    expect(await wrong.json()).toEqual({
      code: "invalid_credentials",
      message: "Invalid username or password",
    });

    const missing = await jsonRequest(server.instance, "/api/v1/auth/login", {
      body: { username: "nobody", password: "password123" },
    });
    expect(missing.status).toBe(401);
    expect(await missing.json()).toMatchObject({ code: "invalid_credentials" });

    const nativeSignup = await jsonRequest(server.instance, "/api/auth/sign-up/email", {
      body: { email: "x@example.com", password: "password123", name: "x", username: "xuser" },
    });
    expect(nativeSignup.status).toBe(404);
  });

  it("changes the password only with the current one and signs out the other devices", async () => {
    server = createTestServer();
    const { instance } = server;
    const admin = await bootstrapAdmin(instance);
    const login = (password: string) =>
      jsonRequest(instance, "/api/v1/auth/login", { body: { username: "admin", password } });
    const otherDevice = await readSessionInfo(await login("password123"));
    const change = (currentPassword: string, newPassword: string, token?: string) =>
      jsonRequest(instance, "/api/v1/auth/password", {
        token,
        body: { currentPassword, newPassword },
      });
    const me = async (token: string) =>
      (await jsonRequest(instance, "/api/v1/me", { token })).status;

    expect((await change("password123", "new-password")).status).toBe(401);
    expect((await change("password123", "short", admin.token)).status).toBe(400);
    const wrong = await change("not-the-password", "new-password", admin.token);
    expect(wrong.status).toBe(400);
    expect(await wrong.json()).toMatchObject({ code: "invalid_password" });
    expect(await me(otherDevice.token)).toBe(200);

    expect((await change("password123", "new-password", admin.token)).status).toBe(204);
    expect(await me(admin.token)).toBe(200);
    expect(await me(otherDevice.token)).toBe(401);
    expect((await login("password123")).status).toBe(401);
    expect((await login("new-password")).status).toBe(200);
  });

  it("refuses a session token read from the database or a backup", async () => {
    server = createTestServer();
    await bootstrapAdmin(server.instance);
    const row = server.instance.sqlite.prepare("SELECT token FROM session").get() as {
      token: string;
    };
    const me = await jsonRequest(server.instance, "/api/v1/me", { token: row.token });
    expect(me.status).toBe(401);
  });

  it("does not let a user revoke another user's session", async () => {
    server = createTestServer();
    const admin = await bootstrapAdmin(server.instance);
    const member = await createInviteAndMember(server.instance, admin.token);
    const adminMe = await jsonRequest(server.instance, "/api/v1/me", { token: admin.token });
    const adminSessionId = ((await adminMe.json()) as { session: { id: string } }).session.id;

    const attempt = await jsonRequest(server.instance, `/api/v1/auth/sessions/${adminSessionId}`, {
      method: "DELETE",
      token: member.token,
    });
    expect(attempt.status).toBe(404);
    expect(await attempt.json()).toMatchObject({ code: "not_found" });
    expect((await jsonRequest(server.instance, "/api/v1/me", { token: admin.token })).status).toBe(
      200,
    );
  });

  it("lists and revokes only the current user's sessions and logs out", async () => {
    server = createTestServer();
    const admin = await bootstrapAdmin(server.instance);
    const login = await jsonRequest(server.instance, "/api/v1/auth/login", {
      body: { username: "admin", password: "password123" },
      headers: { "User-Agent": "test-device" },
    });
    const second = await readSessionInfo(login);

    const list = await jsonRequest(server.instance, "/api/v1/auth/sessions", {
      token: admin.token,
    });
    expect(list.status).toBe(200);
    const sessions = (
      (await list.json()) as { sessions: { id: string; current: boolean; token?: string }[] }
    ).sessions;
    expect(sessions).toHaveLength(2);
    expect(sessions.filter((item) => item.current)).toHaveLength(1);
    expect(sessions.every((item) => item.token === undefined)).toBe(true);

    const currentId = sessions.find((item) => item.current)?.id;
    const otherSession = sessions.find((item) => item.id !== currentId);
    if (!otherSession) throw new Error("second session missing");
    // The other session was created by the login call, so revoking it must keep admin.token alive.
    const revoked = await jsonRequest(server.instance, `/api/v1/auth/sessions/${otherSession.id}`, {
      method: "DELETE",
      token: admin.token,
    });
    expect(revoked.status).toBe(204);
    expect((await jsonRequest(server.instance, "/api/v1/me", { token: second.token })).status).toBe(
      401,
    );
    expect((await jsonRequest(server.instance, "/api/v1/me", { token: admin.token })).status).toBe(
      200,
    );

    const logout = await jsonRequest(server.instance, "/api/v1/auth/logout", {
      method: "POST",
      token: admin.token,
    });
    expect(logout.status).toBe(204);
    expect(logout.headers.get("set-cookie")).toContain("Max-Age=0");
    expect((await jsonRequest(server.instance, "/api/v1/me", { token: admin.token })).status).toBe(
      401,
    );
  });
});
