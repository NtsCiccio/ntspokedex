import { describe, expect, it } from "vitest";
import { filterPokemon, missingPokemon, parseOwnedIds, serializeOwnedIds } from "@/lib/collection";
import type { Pokemon } from "@/types/pokemon";

describe("parseOwnedIds", () => {
  it("keeps only integers and removes duplicates", () => {
    expect(parseOwnedIds("[1,2,3]")).toEqual([1, 2, 3]);
    expect(parseOwnedIds('[1,"2",3.5,null]')).toEqual([1]);
    expect(parseOwnedIds("[1,1,2]")).toEqual([1, 2]);
    expect(parseOwnedIds("\uFEFF[4]")).toEqual([4]);
  });

  it("parses CSV ids separated by commas, newlines or CRLF", () => {
    expect(parseOwnedIds("1,2\n3")).toEqual([1, 2, 3]);
    expect(parseOwnedIds("4\r\n5,6\r\n")).toEqual([4, 5, 6]);
  });

  it("rejects malformed input", () => {
    expect(() => parseOwnedIds("{}")).toThrow();
    expect(() => parseOwnedIds("not json")).toThrow();
    expect(() => parseOwnedIds("1,x")).toThrow();
    expect(() => parseOwnedIds("")).toThrow();
    expect(() => parseOwnedIds("1,,2")).toThrow();
    expect(() => parseOwnedIds("0x10")).toThrow();
  });
});

const bulbasaur: Pokemon = { id: 1, name: "Bulbasaur", sprite: "", types: ["grass"] };
const pikachu: Pokemon = { id: 25, name: "Pikachu", sprite: "", types: ["electric"] };
const list = [bulbasaur, pikachu];
const owned = new Set([1]);

describe("filterPokemon", () => {
  it("filters by name, number and owned status", () => {
    expect(filterPokemon(list, "pika", "all", owned).map((p) => p.id)).toEqual([25]);
    expect(filterPokemon(list, "25", "all", owned).map((p) => p.id)).toEqual([25]);
    expect(filterPokemon(list, "", "owned", owned).map((p) => p.id)).toEqual([1]);
    expect(filterPokemon(list, "", "missing", owned).map((p) => p.id)).toEqual([25]);
    expect(filterPokemon(list, "  ", "all", owned).map((p) => p.id)).toEqual([1, 25]);
  });
});

describe("missingPokemon", () => {
  it("returns generation entries that are not owned, ignoring filters", () => {
    expect(missingPokemon(list, owned).map((p) => p.id)).toEqual([25]);
    expect(missingPokemon(list, new Set([1, 25]))).toEqual([]);
  });
});

describe("serializeOwnedIds", () => {
  it("writes sorted JSON or one id per CSV line", () => {
    expect(serializeOwnedIds([25, 1], "json")).toBe("[\n  1,\n  25\n]");
    expect(serializeOwnedIds([25, 1], "csv")).toBe("1\n25");
  });
});
