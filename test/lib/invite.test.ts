import { describe, expect, it } from "vitest";
import { inviteCode, inviteFromHash, inviteLink } from "@/lib/invite";

describe("invite links", () => {
  it("round-trips a code through a link and accepts the bare code too", () => {
    const link = inviteLink("https://pokedex.example.com", "aB-_9");
    expect(new URL(link).search).toBe("");
    expect(inviteFromHash(new URL(link).hash)).toBe("aB-_9");
    expect(inviteCode(` ${link} `)).toBe("aB-_9");
    expect(inviteCode(" aB-_9 ")).toBe("aB-_9");
    expect(inviteFromHash("#other")).toBe("");
  });
});
