import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readStored } from "@/lib/storage";

describe("storage", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it("reads a stored value", () => {
    localStorage.setItem("owned", "[1,2]");
    expect(readStored("owned", JSON.parse, [])).toEqual([1, 2]);
  });

  it("falls back when the key is missing or the value is malformed", () => {
    expect(readStored("missing", JSON.parse, [])).toEqual([]);
    localStorage.setItem("broken", "not json");
    expect(readStored("broken", JSON.parse, [])).toEqual([]);
  });

  it("keeps the fallback when the parser rejects the value", () => {
    localStorage.setItem("shape", '{"pokemon":"nope"}');
    expect(
      readStored(
        "shape",
        (raw) => {
          const parsed = JSON.parse(raw) as { pokemon?: unknown };
          if (!Array.isArray(parsed.pokemon)) throw new Error("invalid");
          return parsed.pokemon;
        },
        [],
      ),
    ).toEqual([]);
  });

  it("returns the fallback when reading localStorage throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("security error");
    });
    const parse = vi.fn((raw: string): string[] => JSON.parse(raw));

    expect(readStored("key", parse, ["fallback"])).toEqual(["fallback"]);
    expect(parse).not.toHaveBeenCalled();
  });
});
