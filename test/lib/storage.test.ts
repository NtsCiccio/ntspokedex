import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readStored, writeStored } from "@/lib/storage";

describe("storage", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it("round-trips a value", () => {
    writeStored("owned", [1, 2]);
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

  it("does not throw when writing fails and keeps the previous value", () => {
    writeStored("owned", [1]);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota exceeded");
    });

    expect(() => writeStored("owned", [2])).not.toThrow();
    vi.restoreAllMocks();
    expect(readStored("owned", JSON.parse, [])).toEqual([1]);
  });

  it("does not throw when the value cannot be serialized and leaves storage untouched", () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;

    expect(() => writeStored("broken", circular)).not.toThrow();
    expect(localStorage.getItem("broken")).toBeNull();
  });
});
