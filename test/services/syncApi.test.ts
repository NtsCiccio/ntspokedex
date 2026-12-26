import { afterEach, describe, expect, it, vi } from "vitest";
import {
  assertServerCompatible,
  getOidcAvailability,
  normalizeServerUrl,
  pollOidc,
  SyncApiError,
  startOidc,
} from "@/services/syncApi";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("syncApi", () => {
  it("normalizes HTTPS server URLs and keeps only the origin", () => {
    expect(normalizeServerUrl("  https://pokedex.example.com/  ")).toBe(
      "https://pokedex.example.com",
    );
    expect(normalizeServerUrl("https://pokedex.example.com:8443")).toBe(
      "https://pokedex.example.com:8443",
    );
  });

  it("rejects URLs that are not a bare HTTPS origin", () => {
    for (const raw of [
      "not a url",
      "http://pokedex.example.com",
      "https://user:pass@pokedex.example.com",
      "https://pokedex.example.com/subpath",
      "https://pokedex.example.com?x=1",
      "https://pokedex.example.com#frag",
    ]) {
      expect(() => normalizeServerUrl(raw)).toThrowError(
        expect.objectContaining({ code: "invalid_server_url" }),
      );
    }
  });

  it("accepts localhost HTTP only during development", () => {
    const dev = import.meta.env.DEV;
    if (dev) {
      expect(normalizeServerUrl("http://localhost:8787")).toBe("http://localhost:8787");
    } else {
      expect(() => normalizeServerUrl("http://localhost:8787")).toThrow(SyncApiError);
    }
  });

  it("calls the OIDC availability, start and poll endpoints", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const bodies = [
      { oidc: { displayName: "Test SSO" }, inviteRequired: true },
      {
        flowId: "flow-1",
        pollSecret: "secret-1",
        launchUrl: "https://pokedex.example.com/api/v1/auth/oidc/launch?flow=flow-1",
        expiresAt: "2026-12-26T12:10:00.000Z",
      },
      { status: "pending" },
      { status: "complete", token: "session-token" },
    ];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        calls.push({ url: String(input), init });
        return new Response(JSON.stringify(bodies.shift()), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );

    const availability = await getOidcAvailability("https://pokedex.example.com/");
    expect(availability).toEqual({
      oidc: { displayName: "Test SSO" },
      inviteRequired: true,
    });
    const start = await startOidc("https://pokedex.example.com", {
      mode: "native",
      invite: "invite-1",
    });
    expect(start.launchUrl).toContain("/api/v1/auth/oidc/launch?flow=flow-1");
    const pending = await pollOidc("https://pokedex.example.com", "flow-1", "secret-1");
    expect(pending).toEqual({ status: "pending" });
    const complete = await pollOidc("https://pokedex.example.com", "flow-1", "secret-1");
    expect(complete).toEqual({ status: "complete", token: "session-token" });

    expect(calls.map((call) => call.url)).toEqual([
      "https://pokedex.example.com/api/v1/auth/oidc/config",
      "https://pokedex.example.com/api/v1/auth/oidc/start",
      "https://pokedex.example.com/api/v1/auth/oidc/poll",
      "https://pokedex.example.com/api/v1/auth/oidc/poll",
    ]);
    expect(calls[0]?.init?.credentials).toBe("include");
    expect(calls[1]?.init?.method).toBe("POST");
    expect(JSON.parse(String(calls[1]?.init?.body))).toEqual({
      mode: "native",
      invite: "invite-1",
    });
    expect(JSON.parse(String(calls[2]?.init?.body))).toEqual({
      flowId: "flow-1",
      pollSecret: "secret-1",
    });
  });

  it("surfaces OIDC poll errors with their server code", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ code: "oidc_flow_expired", message: "Expired" }), {
            status: 404,
            headers: { "Content-Type": "application/json" },
          }),
      ),
    );
    await expect(
      pollOidc("https://pokedex.example.com", "flow-1", "secret-1"),
    ).rejects.toMatchObject({ status: 404, code: "oidc_flow_expired" });
  });

  it("checks server API version and minimum app version", () => {
    expect(() =>
      assertServerCompatible({ apiVersion: 1, minAppVersion: "0.10.3" }, "0.10.3"),
    ).not.toThrow();
    expect(() =>
      assertServerCompatible({ apiVersion: 2, minAppVersion: "0.1.0" }, "0.10.3"),
    ).toThrowError(expect.objectContaining({ code: "server_incompatible" }));
    expect(() =>
      assertServerCompatible({ apiVersion: 1, minAppVersion: "0.11.0" }, "0.10.3"),
    ).toThrowError(expect.objectContaining({ code: "app_outdated" }));
  });
});
