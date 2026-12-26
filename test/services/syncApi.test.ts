import { afterEach, describe, expect, it, vi } from "vitest";
import { assertServerCompatible, normalizeServerUrl, SyncApiError } from "@/services/syncApi";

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
