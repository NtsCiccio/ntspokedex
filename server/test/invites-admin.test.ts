import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { invites } from "../src/db/schema.js";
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

describe("invites and registration", () => {
  it("requires an invite by default and consumes it on registration", async () => {
    server = createTestServer();
    const admin = await bootstrapAdmin(server.instance);

    const noInvite = await jsonRequest(server.instance, "/api/v1/auth/register", {
      body: { username: "member", password: "password123" },
    });
    expect(noInvite.status).toBe(403);
    expect(await noInvite.json()).toMatchObject({ code: "invite_required" });

    const badInvite = await jsonRequest(server.instance, "/api/v1/auth/register", {
      body: { username: "member", password: "password123", invite: "not-a-token" },
    });
    expect(badInvite.status).toBe(403);
    expect(await badInvite.json()).toMatchObject({ code: "invalid_invite" });

    const created = await jsonRequest(server.instance, "/api/v1/admin/invites", {
      token: admin.token,
      body: { expiresInDays: 3 },
    });
    expect(created.status).toBe(201);
    const invite = (
      (await created.json()) as {
        invite: { id: string; token: string; expiresAt: string };
      }
    ).invite;
    expect(invite.token.length).toBeGreaterThan(20);

    const list = await jsonRequest(server.instance, "/api/v1/admin/invites", {
      token: admin.token,
    });
    const listed = (await list.json()) as { invites: Record<string, unknown>[] };
    expect(listed.invites).toHaveLength(1);
    expect(JSON.stringify(listed)).not.toContain(invite.token);
    expect(listed.invites[0]).toMatchObject({ id: invite.id, used: false, expired: false });

    const register = await jsonRequest(server.instance, "/api/v1/auth/register", {
      body: { username: "member", password: "password123", invite: invite.token },
    });
    expect(register.status).toBe(200);
    const member = await readSessionInfo(register);
    expect(member.userId.length).toBeGreaterThan(0);
    const me = await jsonRequest(server.instance, "/api/v1/me", { token: member.token });
    expect(((await me.json()) as { user: { role: string } }).user.role).toBe("member");

    const reused = await jsonRequest(server.instance, "/api/v1/auth/register", {
      body: { username: "member2", password: "password123", invite: invite.token },
    });
    expect(reused.status).toBe(403);
    expect(await reused.json()).toMatchObject({ code: "invalid_invite" });

    const listAfter = await jsonRequest(server.instance, "/api/v1/admin/invites", {
      token: admin.token,
    });
    const after = (await listAfter.json()) as {
      invites: { id: string; used: boolean; usedBy: string }[];
    };
    expect(after.invites[0]).toMatchObject({ id: invite.id, used: true, usedBy: member.userId });

    const deleteUsed = await jsonRequest(server.instance, `/api/v1/admin/invites/${invite.id}`, {
      method: "DELETE",
      token: admin.token,
    });
    expect(deleteUsed.status).toBe(409);
  });

  it("releases the invite when account creation fails and rejects expired invites", async () => {
    server = createTestServer();
    const admin = await bootstrapAdmin(server.instance);
    const inviteRes = await jsonRequest(server.instance, "/api/v1/admin/invites", {
      token: admin.token,
      body: {},
    });
    const invite = ((await inviteRes.json()) as { invite: { id: string; token: string } }).invite;

    const duplicate = await jsonRequest(server.instance, "/api/v1/auth/register", {
      body: { username: "admin", password: "password123", invite: invite.token },
    });
    expect(duplicate.ok).toBe(false);
    expect(duplicate.status).toBeGreaterThanOrEqual(400);

    const list = await jsonRequest(server.instance, "/api/v1/admin/invites", {
      token: admin.token,
    });
    const listed = ((await list.json()) as { invites: { id: string; used: boolean }[] }).invites;
    expect(listed.find((item) => item.id === invite.id)?.used).toBe(false);

    const retry = await jsonRequest(server.instance, "/api/v1/auth/register", {
      body: { username: "newmember", password: "password123", invite: invite.token },
    });
    expect(retry.status).toBe(200);

    const expiredRes = await jsonRequest(server.instance, "/api/v1/admin/invites", {
      token: admin.token,
      body: {},
    });
    const expiredInvite = ((await expiredRes.json()) as { invite: { id: string; token: string } })
      .invite;
    server.instance.db
      .update(invites)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(invites.id, expiredInvite.id))
      .run();
    const expired = await jsonRequest(server.instance, "/api/v1/auth/register", {
      body: { username: "late", password: "password123", invite: expiredInvite.token },
    });
    expect(expired.status).toBe(403);
    expect(await expired.json()).toMatchObject({ code: "invalid_invite" });
  });

  it("deletes unused invites and allows open registration only when enabled", async () => {
    server = createTestServer();
    const admin = await bootstrapAdmin(server.instance);
    const inviteRes = await jsonRequest(server.instance, "/api/v1/admin/invites", {
      token: admin.token,
      body: {},
    });
    const invite = ((await inviteRes.json()) as { invite: { id: string } }).invite;
    const deleted = await jsonRequest(server.instance, `/api/v1/admin/invites/${invite.id}`, {
      method: "DELETE",
      token: admin.token,
    });
    expect(deleted.status).toBe(204);
    const missing = await jsonRequest(server.instance, `/api/v1/admin/invites/${invite.id}`, {
      method: "DELETE",
      token: admin.token,
    });
    expect(missing.status).toBe(404);

    const settings = await jsonRequest(server.instance, "/api/v1/admin/settings", {
      token: admin.token,
    });
    expect(settings.status).toBe(200);
    expect(await settings.json()).toEqual({
      settings: {
        groupName: "NTS Pokédex",
        openRegistration: false,
        backupRetention: 14,
      },
    });

    const updated = await jsonRequest(server.instance, "/api/v1/admin/settings", {
      method: "PUT",
      token: admin.token,
      body: { openRegistration: true, groupName: "Poké Club", backupRetention: 7 },
    });
    expect(updated.status).toBe(200);
    expect(await updated.json()).toMatchObject({
      settings: {
        groupName: "Poké Club",
        openRegistration: true,
        backupRetention: 7,
      },
    });
    const info = await jsonRequest(server.instance, "/api/v1/info");
    expect(await info.json()).toMatchObject({ groupName: "Poké Club" });
    const invalidSettings = await jsonRequest(server.instance, "/api/v1/admin/settings", {
      method: "PUT",
      token: admin.token,
      body: { backupRetention: 0 },
    });
    expect(invalidSettings.status).toBe(400);
    expect(await invalidSettings.json()).toMatchObject({ code: "validation_error" });

    const open = await jsonRequest(server.instance, "/api/v1/auth/register", {
      body: { username: "openmember", password: "password123" },
    });
    expect(open.status).toBe(200);
    await readSessionInfo(open);

    await jsonRequest(server.instance, "/api/v1/admin/settings", {
      method: "PUT",
      token: admin.token,
      body: { openRegistration: false },
    });
    const closed = await jsonRequest(server.instance, "/api/v1/auth/register", {
      body: { username: "closedmember", password: "password123" },
    });
    expect(closed.status).toBe(403);
  });
});

describe("admin users, sessions, backups and authorization", () => {
  it("enforces admin role on admin routes and isolates users", async () => {
    server = createTestServer();
    const admin = await bootstrapAdmin(server.instance);
    const member = await createInviteAndMember(server.instance, admin.token);

    const forbidden = await jsonRequest(server.instance, "/api/v1/admin/users", {
      token: member.token,
    });
    expect(forbidden.status).toBe(403);
    expect(await forbidden.json()).toMatchObject({ code: "forbidden" });

    const unauthenticated = await jsonRequest(server.instance, "/api/v1/admin/users");
    expect(unauthenticated.status).toBe(401);

    const users = await jsonRequest(server.instance, "/api/v1/admin/users", { token: admin.token });
    const list = (
      (await users.json()) as {
        users: { id: string; username: string; role: string }[];
      }
    ).users;
    expect(list).toHaveLength(2);
    expect(list.map((item) => [item.username, item.role])).toEqual([
      ["admin", "admin"],
      ["member", "member"],
    ]);
    expect(JSON.stringify(list)).not.toContain("users.invalid");
  });

  it("disables users, revokes their sessions and protects the last admin", async () => {
    server = createTestServer();
    const admin = await bootstrapAdmin(server.instance);
    const member = await createInviteAndMember(server.instance, admin.token);

    const self = await jsonRequest(server.instance, `/api/v1/admin/users/${admin.userId}/disable`, {
      token: admin.token,
      body: { disabled: true },
    });
    expect(self.status).toBe(400);
    expect(await self.json()).toMatchObject({ code: "cannot_disable_self" });

    const disabled = await jsonRequest(
      server.instance,
      `/api/v1/admin/users/${member.userId}/disable`,
      {
        token: admin.token,
        body: { disabled: true },
      },
    );
    expect(disabled.status).toBe(200);
    expect(await disabled.json()).toMatchObject({ user: { disabled: true } });

    const memberMe = await jsonRequest(server.instance, "/api/v1/me", { token: member.token });
    expect(memberMe.status).toBe(401);

    const login = await jsonRequest(server.instance, "/api/v1/auth/login", {
      body: { username: "member", password: "password123" },
    });
    expect(login.status).toBe(401);
    expect(await login.json()).toMatchObject({ code: "invalid_credentials" });

    const reenabled = await jsonRequest(
      server.instance,
      `/api/v1/admin/users/${member.userId}/disable`,
      {
        token: admin.token,
        body: { disabled: false },
      },
    );
    expect(reenabled.status).toBe(200);
    const loginAgain = await jsonRequest(server.instance, "/api/v1/auth/login", {
      body: { username: "member", password: "password123" },
    });
    expect(loginAgain.status).toBe(200);
  });

  it("lists and revokes another user's session as admin", async () => {
    server = createTestServer();
    const admin = await bootstrapAdmin(server.instance);
    const member = await createInviteAndMember(server.instance, admin.token);

    const sessions = await jsonRequest(
      server.instance,
      `/api/v1/admin/users/${member.userId}/sessions`,
      { token: admin.token },
    );
    expect(sessions.status).toBe(200);
    const list = ((await sessions.json()) as { sessions: { id: string; token?: string }[] })
      .sessions;
    expect(list).toHaveLength(1);
    expect(list[0].token).toBeUndefined();

    const revoked = await jsonRequest(server.instance, `/api/v1/admin/sessions/${list[0].id}`, {
      method: "DELETE",
      token: admin.token,
    });
    expect(revoked.status).toBe(204);
    const me = await jsonRequest(server.instance, "/api/v1/me", { token: member.token });
    expect(me.status).toBe(401);
  });

  it("creates manual backups and lists backup runs and files", async () => {
    server = createTestServer();
    const admin = await bootstrapAdmin(server.instance);

    const created = await jsonRequest(server.instance, "/api/v1/admin/backups", {
      method: "POST",
      token: admin.token,
    });
    expect(created.status).toBe(201);
    const data = (await created.json()) as { backup: { filename: string; size: number } };
    expect(data.backup.filename).toMatch(/^pokedex-.*\.sqlite$/);
    expect(data.backup.size).toBeGreaterThan(0);

    const list = await jsonRequest(server.instance, "/api/v1/admin/backups", {
      token: admin.token,
    });
    const body = (await list.json()) as {
      backups: { trigger: string; status: string; filename: string | null }[];
      files: { filename: string }[];
    };
    expect(body.backups.some((run) => run.trigger === "admin" && run.status === "success")).toBe(
      true,
    );
    expect(body.files.some((file) => file.filename === data.backup.filename)).toBe(true);
  });

  it("lets only an admin download a listed backup", async () => {
    server = createTestServer();
    const { instance } = server;
    const admin = await bootstrapAdmin(instance);
    const member = await createInviteAndMember(instance, admin.token);
    const created = await jsonRequest(instance, "/api/v1/admin/backups", {
      method: "POST",
      token: admin.token,
    });
    const { backup } = (await created.json()) as { backup: { filename: string; size: number } };
    const url = `/api/v1/admin/backups/${backup.filename}`;

    const file = await jsonRequest(instance, url, { token: admin.token });
    expect(file.status).toBe(200);
    const bytes = Buffer.from(await file.arrayBuffer());
    expect(bytes.length).toBe(backup.size);
    expect(bytes.subarray(0, 15).toString()).toBe("SQLite format 3");

    expect((await jsonRequest(instance, url, { token: member.token })).status).toBe(403);
    expect((await jsonRequest(instance, url)).status).toBe(401);
    const outside = await jsonRequest(instance, "/api/v1/admin/backups/..%2Fpokedex.sqlite", {
      token: admin.token,
    });
    expect(outside.status).toBe(404);
  });
});
