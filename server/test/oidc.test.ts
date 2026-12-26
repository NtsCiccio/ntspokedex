import { createHash, createSign, generateKeyPairSync, randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { verification } from "../src/db/schema.js";
import { bootstrapAdmin, createTestServer, jsonRequest, type TestServer } from "./helpers.js";

interface Identity {
  sub: string;
  email: string;
  email_verified: boolean;
  name: string;
  preferred_username: string;
}

const defaultIdentity: Identity = {
  sub: "oidc-user-1",
  email: "alice@example.com",
  email_verified: true,
  name: "Alice Example",
  preferred_username: "Alice",
};

function setCookies(headers: Headers): string[] {
  const getSetCookie = (headers as Headers & { getSetCookie?: () => string[] }).getSetCookie;
  return typeof getSetCookie === "function"
    ? getSetCookie.call(headers)
    : [headers.get("set-cookie")].filter((value): value is string => Boolean(value));
}

function cookiePair(headers: Headers, name?: string): string {
  const cookies = setCookies(headers);
  const chosen = name ? cookies.find((cookie) => cookie.startsWith(`${name}=`)) : cookies[0];
  return chosen?.split(";")[0] ?? "";
}

function sessionCookiePair(headers: Headers): string {
  return cookiePair(headers, "better-auth.session_token");
}

class FakeOidcProvider {
  readonly clientId = "test-client";
  readonly clientSecret = "test-secret";
  readonly issuer: string;
  private readonly server = createServer((req, res) => void this.handle(req, res));
  private readonly keyPair = generateKeyPairSync("rsa", { modulusLength: 2048 });
  private readonly codes = new Map<
    string,
    { nonce: string; codeChallenge: string; redirectUri: string; identity: Identity }
  >();
  private readonly requests = new Map<string, URL>();

  private constructor(issuer: string) {
    this.issuer = issuer;
  }

  static async start(): Promise<FakeOidcProvider> {
    const provider = new FakeOidcProvider("http://127.0.0.1");
    await new Promise<void>((resolve) => provider.server.listen(0, "127.0.0.1", resolve));
    const address = provider.server.address() as AddressInfo;
    return Object.assign(provider, {
      issuer: `http://127.0.0.1:${address.port}`,
    });
  }

  close(): void {
    this.server.close();
  }

  private signIdToken(identity: Identity, nonce: string): string {
    const header = Buffer.from(
      JSON.stringify({ alg: "RS256", typ: "JWT", kid: "test-key" }),
    ).toString("base64url");
    const now = Math.floor(Date.now() / 1000);
    const payload = Buffer.from(
      JSON.stringify({
        iss: this.issuer,
        aud: this.clientId,
        sub: identity.sub,
        email: identity.email,
        email_verified: identity.email_verified,
        name: identity.name,
        preferred_username: identity.preferred_username,
        nonce,
        iat: now,
        exp: now + 300,
      }),
    ).toString("base64url");
    const signature = createSign("RSA-SHA256")
      .update(`${header}.${payload}`)
      .sign(this.keyPair.privateKey)
      .toString("base64url");
    return `${header}.${payload}.${signature}`;
  }

  issueCode(
    authorizationUrl: string,
    identity: Identity = defaultIdentity,
  ): {
    code: string;
    state: string;
  } {
    const url = new URL(authorizationUrl);
    expect(url.origin + url.pathname).toBe(`${this.issuer}/authorize`);
    expect(url.searchParams.get("client_id")).toBe(this.clientId);
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("scope")).toContain("openid");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    const state = url.searchParams.get("state");
    const nonce = url.searchParams.get("nonce");
    const codeChallenge = url.searchParams.get("code_challenge");
    const redirectUri = url.searchParams.get("redirect_uri");
    if (!state || !nonce || !codeChallenge || !redirectUri) {
      throw new Error("authorization request missing required parameters");
    }
    this.requests.set(state, url);
    const code = randomUUID();
    this.codes.set(code, { nonce, codeChallenge, redirectUri, identity });
    return { code, state };
  }

  async callbackPath(
    authorizationUrl: string,
    identity: Identity = defaultIdentity,
  ): Promise<string> {
    const { code, state } = this.issueCode(authorizationUrl, identity);
    const url = new URL(authorizationUrl);
    const redirectUri = url.searchParams.get("redirect_uri");
    if (!redirectUri) throw new Error("missing redirect_uri");
    const callback = new URL(redirectUri);
    callback.searchParams.set("code", code);
    callback.searchParams.set("state", state);
    return `${callback.pathname}${callback.search}`;
  }

  errorCallbackPath(authorizationUrl: string): string {
    const url = new URL(authorizationUrl);
    const state = url.searchParams.get("state");
    const redirectUri = url.searchParams.get("redirect_uri");
    if (!state || !redirectUri) throw new Error("missing state or redirect_uri");
    const callback = new URL(redirectUri);
    callback.searchParams.set("state", state);
    callback.searchParams.set("error", "access_denied");
    return `${callback.pathname}${callback.search}`;
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? "/", this.issuer);
    if (url.pathname === "/.well-known/openid-configuration") {
      this.json(res, {
        issuer: this.issuer,
        authorization_endpoint: `${this.issuer}/authorize`,
        token_endpoint: `${this.issuer}/token`,
        jwks_uri: `${this.issuer}/jwks`,
        userinfo_endpoint: `${this.issuer}/userinfo`,
        response_types_supported: ["code"],
        subject_types_supported: ["public"],
        id_token_signing_alg_values_supported: ["RS256"],
      });
      return;
    }
    if (url.pathname === "/jwks") {
      const jwk = this.keyPair.publicKey.export({ format: "jwk" }) as Record<string, unknown>;
      this.json(res, {
        keys: [{ ...jwk, kid: "test-key", alg: "RS256", use: "sig" }],
      });
      return;
    }
    if (url.pathname === "/token" && req.method === "POST") {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(Buffer.from(chunk));
      const body = new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
      const code = body.get("code") ?? "";
      const entry = this.codes.get(code);
      const verifier = body.get("code_verifier") ?? "";
      const expectedChallenge = createHash("sha256").update(verifier).digest("base64url");
      if (
        !entry ||
        body.get("client_id") !== this.clientId ||
        body.get("client_secret") !== this.clientSecret ||
        body.get("grant_type") !== "authorization_code" ||
        body.get("redirect_uri") !== entry.redirectUri ||
        expectedChallenge !== entry.codeChallenge
      ) {
        this.json(res, { error: "invalid_grant" }, 400);
        return;
      }
      this.codes.delete(code);
      this.json(res, {
        access_token: `access-${code}`,
        token_type: "Bearer",
        expires_in: 3600,
        id_token: this.signIdToken(entry.identity, entry.nonce),
      });
      return;
    }
    if (url.pathname === "/userinfo") {
      this.json(res, { error: "not_used" }, 500);
      return;
    }
    this.json(res, { error: "not_found" }, 404);
  }

  private json(res: ServerResponse, body: unknown, status = 200): void {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  }
}

let server: TestServer | null = null;
let provider: FakeOidcProvider | null = null;

afterEach(() => {
  server?.cleanup();
  server = null;
  provider?.close();
  provider = null;
});

async function setupOidc() {
  provider = await FakeOidcProvider.start();
  const oidcServer = createTestServer({
    oidc: {
      issuer: provider.issuer,
      clientId: "test-client",
      clientSecret: "test-secret",
      displayName: "Test SSO",
    },
  });
  server = oidcServer;
  return { server: oidcServer, provider };
}

async function initiate(
  testServer: TestServer,
  input: { mode: "browser" | "native"; invite?: string },
) {
  const response = await jsonRequest(testServer.instance, "/api/v1/auth/oidc/start", {
    body: input,
  });
  const data = (await response.json()) as {
    flowId?: string;
    pollSecret?: string;
    authorizationUrl?: string;
    launchUrl?: string;
    expiresAt?: string;
    code?: string;
  };
  if (response.status !== 200) {
    return { response, data, authorizationUrl: "", stateCookie: "" };
  }
  if (input.mode === "native") {
    const launchUrl = new URL(data.launchUrl ?? "");
    const launch = await testServer.instance.app.request(
      `${launchUrl.pathname}${launchUrl.search}`,
    );
    expect(launch.status).toBe(302);
    return {
      response,
      data,
      authorizationUrl: launch.headers.get("location") ?? "",
      stateCookie: cookiePair(launch.headers),
    };
  }
  return {
    response,
    data,
    authorizationUrl: data.authorizationUrl ?? "",
    stateCookie: cookiePair(response.headers),
  };
}

async function poll(testServer: TestServer, flowId: string, pollSecret: string) {
  const response = await jsonRequest(testServer.instance, "/api/v1/auth/oidc/poll", {
    body: { flowId, pollSecret },
  });
  const data = (await response.json()) as {
    status?: string;
    token?: string;
    error?: string;
    code?: string;
  };
  return { response, data };
}

async function followCallback(testServer: TestServer, callbackPath: string, stateCookie: string) {
  const callback = await testServer.instance.app.request(callbackPath, {
    headers: { Cookie: stateCookie },
  });
  expect(callback.status).toBe(302);
  const location = callback.headers.get("location") ?? "";
  const target = new URL(location, testServer.config.publicUrl);
  const sessionCookie = sessionCookiePair(callback.headers);
  const page = await testServer.instance.app.request(`${target.pathname}${target.search}`, {
    headers: sessionCookie ? { Cookie: sessionCookie } : {},
  });
  return { callback, location, target, page };
}

describe("OIDC login", () => {
  it("reports availability and rejects starts when OIDC is not configured", async () => {
    server = createTestServer();
    const config = await jsonRequest(server.instance, "/api/v1/auth/oidc/config");
    expect(config.status).toBe(200);
    expect(await config.json()).toEqual({ oidc: null, inviteRequired: true });

    const start = await jsonRequest(server.instance, "/api/v1/auth/oidc/start", {
      body: { mode: "native" },
    });
    expect(start.status).toBe(404);
    expect(await start.json()).toMatchObject({ code: "oidc_not_configured" });
  });

  it("keeps Better Auth social sign-in closed to direct HTTP calls", async () => {
    const { server: testServer } = await setupOidc();
    await bootstrapAdmin(testServer.instance);
    const direct = await jsonRequest(testServer.instance, "/api/auth/sign-in/social", {
      body: { provider: "oidc", callbackURL: "/", disableRedirect: true },
    });
    expect(direct.status).toBe(404);
  });

  it("completes native login with one-time handoff, creates an invited user and consumes the invite", async () => {
    const { server: testServer, provider: idp } = await setupOidc();
    const admin = await bootstrapAdmin(testServer.instance);
    const inviteResponse = await jsonRequest(testServer.instance, "/api/v1/admin/invites", {
      token: admin.token,
      body: {},
    });
    const invite = ((await inviteResponse.json()) as { invite: { token: string } }).invite.token;

    const config = await jsonRequest(testServer.instance, "/api/v1/auth/oidc/config");
    expect(await config.json()).toEqual({
      oidc: { displayName: "Test SSO" },
      inviteRequired: true,
    });

    const start = await initiate(testServer, { mode: "native", invite });
    expect(start.response.status).toBe(200);
    expect(start.data.flowId).toBeTruthy();
    expect(start.data.pollSecret).toBeTruthy();
    expect(start.data.authorizationUrl).toBeUndefined();
    expect(start.authorizationUrl).toContain(`${idp.issuer}/authorize`);
    expect(start.stateCookie).toBeTruthy();

    const pending = await poll(testServer, start.data.flowId ?? "", start.data.pollSecret ?? "");
    expect(pending.response.status).toBe(202);
    expect(pending.data).toEqual({ status: "pending" });

    const callbackPath = await idp.callbackPath(start.authorizationUrl);
    const finished = await followCallback(testServer, callbackPath, start.stateCookie);
    expect(finished.target.pathname).toBe("/api/v1/auth/oidc/finish");
    expect(finished.page.status).toBe(200);
    expect(await finished.page.text()).toContain("You can return to the app.");
    expect(finished.page.headers.get("set-cookie")).toContain("Max-Age=0");

    const complete = await poll(testServer, start.data.flowId ?? "", start.data.pollSecret ?? "");
    expect(complete.response.status).toBe(200);
    expect(complete.data.status).toBe("complete");
    const token = complete.data.token ?? "";
    expect(token.length).toBeGreaterThan(10);

    const me = await jsonRequest(testServer.instance, "/api/v1/me", { token });
    expect(me.status).toBe(200);
    const meData = (await me.json()) as {
      user: { id: string; username: string; email: string; role: string };
    };
    expect(meData.user).toMatchObject({
      username: "alice",
      email: "alice@example.com",
      role: "member",
    });

    const consumed = await poll(testServer, start.data.flowId ?? "", start.data.pollSecret ?? "");
    expect(consumed.response.status).toBe(404);
    expect(consumed.data).toMatchObject({ code: "oidc_flow_expired" });

    const invites = await jsonRequest(testServer.instance, "/api/v1/admin/invites", {
      token: admin.token,
    });
    const inviteList = (
      (await invites.json()) as { invites: { used: boolean; usedBy: string | null }[] }
    ).invites;
    expect(inviteList[0]).toMatchObject({ used: true, usedBy: meData.user.id });
  });

  it("completes browser login with open registration and reuses the same linked account", async () => {
    const { server: testServer, provider: idp } = await setupOidc();
    const admin = await bootstrapAdmin(testServer.instance);
    const settings = await jsonRequest(testServer.instance, "/api/v1/admin/settings", {
      method: "PUT",
      token: admin.token,
      body: { openRegistration: true },
    });
    expect(settings.status).toBe(200);

    const first = await initiate(testServer, { mode: "browser" });
    expect(first.response.status).toBe(200);
    expect(first.response.headers.get("set-cookie")).toContain("HttpOnly");
    expect(first.data.authorizationUrl).toContain(`${idp.issuer}/authorize`);

    const callbackPath = await idp.callbackPath(first.authorizationUrl);
    const finished = await followCallback(testServer, callbackPath, first.stateCookie);
    expect(finished.target.pathname).toBe("/api/v1/auth/oidc/finish");
    expect(finished.page.status).toBe(303);
    expect(finished.page.headers.get("location")).toBe("/?oidc=return");

    const complete = await poll(testServer, first.data.flowId ?? "", first.data.pollSecret ?? "");
    expect(complete.data.status).toBe("complete");
    const firstMe = (await (
      await jsonRequest(testServer.instance, "/api/v1/me", { token: complete.data.token })
    ).json()) as { user: { id: string; username: string } };
    expect(firstMe.user.username).toBe("alice");

    const second = await initiate(testServer, { mode: "browser" });
    const secondCallback = await idp.callbackPath(second.authorizationUrl, {
      ...defaultIdentity,
      email: "alice-new@example.com",
      preferred_username: "someone",
    });
    const secondFinished = await followCallback(testServer, secondCallback, second.stateCookie);
    expect(secondFinished.target.pathname).toBe("/api/v1/auth/oidc/finish");
    const secondComplete = await poll(
      testServer,
      second.data.flowId ?? "",
      second.data.pollSecret ?? "",
    );
    expect(secondComplete.data.status).toBe("complete");
    const secondMe = (await (
      await jsonRequest(testServer.instance, "/api/v1/me", { token: secondComplete.data.token })
    ).json()) as { user: { id: string; username: string } };
    expect(secondMe.user.id).toBe(firstMe.user.id);
    expect(secondMe.user.username).toBe("alice");

    const users = await jsonRequest(testServer.instance, "/api/v1/admin/users", {
      token: admin.token,
    });
    const userList = ((await users.json()) as { users: { id: string }[] }).users;
    expect(userList).toHaveLength(2);
  });

  it("requires an invite for new users when registration is closed", async () => {
    const { server: testServer, provider: idp } = await setupOidc();
    await bootstrapAdmin(testServer.instance);

    const start = await initiate(testServer, { mode: "native" });
    const callbackPath = await idp.callbackPath(start.authorizationUrl);
    const finished = await followCallback(testServer, callbackPath, start.stateCookie);
    expect(finished.target.pathname).toBe("/api/v1/auth/oidc/error");
    expect(finished.target.searchParams.get("error")).toBe("invite_required");
    expect(finished.page.status).toBe(200);

    const failed = await poll(testServer, start.data.flowId ?? "", start.data.pollSecret ?? "");
    expect(failed.response.status).toBe(200);
    expect(failed.data).toEqual({ status: "failed", error: "invite_required" });

    const users = await jsonRequest(testServer.instance, "/api/v1/admin/users", {
      token: (await bootstrapAdminAgain(testServer)).token,
    });
    expect(((await users.json()) as { users: unknown[] }).users).toHaveLength(1);
  });

  it("rejects disabled users before issuing a session", async () => {
    const { server: testServer, provider: idp } = await setupOidc();
    const admin = await bootstrapAdmin(testServer.instance);
    const inviteResponse = await jsonRequest(testServer.instance, "/api/v1/admin/invites", {
      token: admin.token,
      body: {},
    });
    const invite = ((await inviteResponse.json()) as { invite: { token: string } }).invite.token;
    const first = await initiate(testServer, { mode: "native", invite });
    const firstFinished = await followCallback(
      testServer,
      await idp.callbackPath(first.authorizationUrl),
      first.stateCookie,
    );
    expect(firstFinished.target.pathname).toBe("/api/v1/auth/oidc/finish");
    const firstComplete = await poll(
      testServer,
      first.data.flowId ?? "",
      first.data.pollSecret ?? "",
    );
    const memberMe = (await (
      await jsonRequest(testServer.instance, "/api/v1/me", { token: firstComplete.data.token })
    ).json()) as { user: { id: string } };

    const disable = await jsonRequest(
      testServer.instance,
      `/api/v1/admin/users/${memberMe.user.id}/disable`,
      { token: admin.token, body: { disabled: true } },
    );
    expect(disable.status).toBe(200);

    const second = await initiate(testServer, { mode: "native" });
    const secondFinished = await followCallback(
      testServer,
      await idp.callbackPath(second.authorizationUrl),
      second.stateCookie,
    );
    expect(secondFinished.target.pathname).toBe("/api/v1/auth/oidc/error");
    expect(secondFinished.target.searchParams.get("error")).toBe("account_disabled");
    const secondPoll = await poll(
      testServer,
      second.data.flowId ?? "",
      second.data.pollSecret ?? "",
    );
    expect(secondPoll.data).toEqual({ status: "failed", error: "account_disabled" });
  });

  it("does not implicitly link an unverified local account by email", async () => {
    const { server: testServer, provider: idp } = await setupOidc();
    const admin = await bootstrapAdmin(testServer.instance);
    const inviteResponse = await jsonRequest(testServer.instance, "/api/v1/admin/invites", {
      token: admin.token,
      body: {},
    });
    const invite = ((await inviteResponse.json()) as { invite: { token: string } }).invite.token;
    const registered = await jsonRequest(testServer.instance, "/api/v1/auth/register", {
      body: {
        username: "localbob",
        password: "password123",
        email: defaultIdentity.email,
        invite,
      },
    });
    expect(registered.status).toBe(200);

    const start = await initiate(testServer, { mode: "native" });
    const finished = await followCallback(
      testServer,
      await idp.callbackPath(start.authorizationUrl, {
        ...defaultIdentity,
        preferred_username: "bob",
      }),
      start.stateCookie,
    );
    expect(finished.target.pathname).toBe("/api/v1/auth/oidc/error");
    expect(finished.target.searchParams.get("error")).toBe("account_not_linked");
    const result = await poll(testServer, start.data.flowId ?? "", start.data.pollSecret ?? "");
    expect(result.data).toEqual({ status: "failed", error: "account_not_linked" });
  });

  it("handles provider errors, bad poll secrets, invalid invites and expired flows", async () => {
    const { server: testServer, provider: idp } = await setupOidc();
    await bootstrapAdmin(testServer.instance);

    const invalidInvite = await jsonRequest(testServer.instance, "/api/v1/auth/oidc/start", {
      body: { mode: "native", invite: "does-not-exist" },
    });
    expect(invalidInvite.status).toBe(403);
    expect(await invalidInvite.json()).toMatchObject({ code: "invalid_invite" });

    const denied = await initiate(testServer, { mode: "native" });
    const deniedPath = idp.errorCallbackPath(denied.authorizationUrl);
    const deniedFinished = await followCallback(testServer, deniedPath, denied.stateCookie);
    expect(deniedFinished.target.pathname).toBe("/api/v1/auth/oidc/error");
    expect(deniedFinished.target.searchParams.get("error")).toBe("access_denied");
    const deniedPoll = await poll(
      testServer,
      denied.data.flowId ?? "",
      denied.data.pollSecret ?? "",
    );
    expect(deniedPoll.data).toEqual({ status: "failed", error: "access_denied" });

    const wrongSecret = await initiate(testServer, { mode: "native" });
    const wrong = await poll(testServer, wrongSecret.data.flowId ?? "", "wrong-secret");
    expect(wrong.response.status).toBe(404);
    expect(wrong.data).toMatchObject({ code: "oidc_flow_expired" });

    const expired = await initiate(testServer, { mode: "native" });
    testServer.instance.db
      .update(verification)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(verification.identifier, `oidc_flow:${expired.data.flowId}`))
      .run();
    const expiredPoll = await poll(
      testServer,
      expired.data.flowId ?? "",
      expired.data.pollSecret ?? "",
    );
    expect(expiredPoll.response.status).toBe(404);
    expect(expiredPoll.data).toMatchObject({ code: "oidc_flow_expired" });
  });
});

async function bootstrapAdminAgain(testServer: TestServer) {
  // Admin already exists: reuse a login instead of the one-time setup code.
  const response = await jsonRequest(testServer.instance, "/api/v1/auth/login", {
    body: { username: "admin", password: "password123" },
  });
  const data = (await response.json()) as { token: string };
  return { token: data.token ?? response.headers.get("set-auth-token") ?? "" };
}
