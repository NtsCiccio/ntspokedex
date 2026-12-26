import { afterEach, describe, expect, it } from "vitest";
import { resetPasswordByUsername } from "../src/recovery.js";
import { bootstrapAdmin, createTestServer, jsonRequest, type TestServer } from "./helpers.js";

let server: TestServer | null = null;

afterEach(() => {
  server?.cleanup();
  server = null;
});

describe("CLI emergency password recovery", () => {
  it("resets a password, revokes existing sessions and allows the new password", async () => {
    server = createTestServer();
    const admin = await bootstrapAdmin(server.instance);

    const oldLogin = await jsonRequest(server.instance, "/api/v1/auth/login", {
      body: { username: "admin", password: "password123" },
    });
    expect(oldLogin.status).toBe(200);

    await resetPasswordByUsername(server.instance.db, "Admin", "new-password-456");

    const revoked = await jsonRequest(server.instance, "/api/v1/me", {
      token: admin.token,
    });
    expect(revoked.status).toBe(401);

    const oldPassword = await jsonRequest(server.instance, "/api/v1/auth/login", {
      body: { username: "admin", password: "password123" },
    });
    expect(oldPassword.status).toBe(401);

    const newPassword = await jsonRequest(server.instance, "/api/v1/auth/login", {
      body: { username: "admin", password: "new-password-456" },
    });
    expect(newPassword.status).toBe(200);
  });

  it("rejects unknown users and short passwords", async () => {
    server = createTestServer();
    await bootstrapAdmin(server.instance);

    await expect(
      resetPasswordByUsername(server.instance.db, "missing", "new-password-456"),
    ).rejects.toThrow("User not found");
    await expect(resetPasswordByUsername(server.instance.db, "admin", "short")).rejects.toThrow(
      "at least 8 characters",
    );
  });
});
