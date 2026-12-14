import { beforeEach, describe, expect, it } from "vitest";
import { readStored, writeStored } from "@/lib/storage";

describe("storage", () => {
  beforeEach(() => localStorage.clear());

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
});
