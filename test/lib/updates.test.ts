import { describe, expect, it } from "vitest";
import { isNewerVersion } from "@/lib/updates";

describe("isNewerVersion", () => {
  it("detects a newer patch", () => {
    expect(isNewerVersion("v0.5.2", "0.5.1")).toBe(true);
  });

  it("compares numerically, not alphabetically", () => {
    expect(isNewerVersion("v0.10.0", "0.9.9")).toBe(true);
    expect(isNewerVersion("v0.9.9", "0.10.0")).toBe(false);
  });

  it("returns false for the same or an older version", () => {
    expect(isNewerVersion("v0.5.1", "0.5.1")).toBe(false);
    expect(isNewerVersion("v0.4.9", "0.5.1")).toBe(false);
  });

  it("treats missing parts as zero", () => {
    expect(isNewerVersion("v0.6", "0.5.9")).toBe(true);
    expect(isNewerVersion("v0.5", "0.5.0")).toBe(false);
  });

  it("ignores the tag prefix", () => {
    expect(isNewerVersion("1.0.0", "v0.9.9")).toBe(true);
    expect(isNewerVersion("v1.0.0", "0.9.9")).toBe(true);
  });
});
