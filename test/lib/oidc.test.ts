import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearPendingOidcFlow,
  OIDC_STORAGE_KEY,
  type PendingOidcFlow,
  readPendingOidcFlow,
  savePendingOidcFlow,
  validateOidcUrl,
  validateSameOriginOidcUrl,
  waitForOidcToken,
} from "@/lib/oidc";
import { pollOidc } from "@/services/syncApi";

vi.mock("@/services/syncApi", async () => {
  const actual = await vi.importActual<typeof import("@/services/syncApi")>("@/services/syncApi");
  return { ...actual, pollOidc: vi.fn() };
});

const flow: PendingOidcFlow = {
  baseUrl: "https://pokedex.example.com",
  flowId: "flow-1",
  pollSecret: "secret-1",
  expiresAt: "2027-01-01T00:00:00.000Z",
};

beforeEach(() => {
  sessionStorage.clear();
  vi.clearAllMocks();
});

describe("oidc flow helpers", () => {
  it("stores, reads and clears the pending browser flow", () => {
    savePendingOidcFlow(flow);
    expect(JSON.parse(sessionStorage.getItem(OIDC_STORAGE_KEY) ?? "null")).toEqual(flow);
    expect(readPendingOidcFlow()).toEqual(flow);

    sessionStorage.setItem(OIDC_STORAGE_KEY, "{not json");
    expect(readPendingOidcFlow()).toBeNull();
    expect(sessionStorage.getItem(OIDC_STORAGE_KEY)).toBeNull();

    savePendingOidcFlow(flow);
    clearPendingOidcFlow();
    expect(readPendingOidcFlow()).toBeNull();
  });

  it("polls until the token is ready and waits between requests", async () => {
    vi.mocked(pollOidc)
      .mockResolvedValueOnce({ status: "pending" })
      .mockResolvedValueOnce({ status: "pending" })
      .mockResolvedValueOnce({ status: "complete", token: "session-token" });
    const wait = vi.fn(async () => undefined);
    const now = vi.fn(() => Date.parse("2026-12-26T12:00:00.000Z"));
    // The flow is still valid at this fake time.

    const token = await waitForOidcToken(flow, { intervalMs: 25, wait, now });

    expect(token).toBe("session-token");
    expect(pollOidc).toHaveBeenCalledTimes(3);
    expect(pollOidc).toHaveBeenCalledWith(flow.baseUrl, flow.flowId, flow.pollSecret);
    expect(wait).toHaveBeenCalledTimes(2);
    expect(wait).toHaveBeenCalledWith(25);
  });

  it("fails on a terminal provider error, cancellation or expiry", async () => {
    vi.mocked(pollOidc).mockResolvedValueOnce({ status: "failed", error: "account_disabled" });
    await expect(waitForOidcToken(flow, { wait: async () => undefined })).rejects.toMatchObject({
      code: "account_disabled",
    });

    const cancelled = vi.fn(() => true);
    await expect(waitForOidcToken(flow, { cancelled })).rejects.toMatchObject({
      code: "oidc_cancelled",
    });
    expect(pollOidc).toHaveBeenCalledTimes(1);

    await expect(
      waitForOidcToken(flow, { now: () => Date.parse("2027-01-01T00:00:00.000Z") }),
    ).rejects.toMatchObject({ code: "oidc_flow_expired" });
    expect(pollOidc).toHaveBeenCalledTimes(1);
  });

  it("only accepts secure redirect URLs and same-origin native launch URLs", () => {
    expect(validateOidcUrl("https://login.example.com/auth?x=1")).toBe(
      "https://login.example.com/auth?x=1",
    );
    expect(validateOidcUrl("http://localhost:3000/auth")).toBe("http://localhost:3000/auth");
    expect(() => validateOidcUrl(undefined)).toThrow("redirect URL");
    expect(() => validateOidcUrl("http://login.example.com/auth")).toThrow("insecure");
    expect(() => validateOidcUrl("javascript:alert(1)")).toThrow("insecure");

    const launch = "https://pokedex.example.com/api/v1/auth/oidc/launch?flow=f1";
    expect(validateSameOriginOidcUrl(launch, "https://pokedex.example.com")).toBe(launch);
    expect(() =>
      validateSameOriginOidcUrl(
        "https://evil.example.com/api/v1/auth/oidc/launch?flow=f1",
        "https://pokedex.example.com",
      ),
    ).toThrow("foreign");
  });
});
