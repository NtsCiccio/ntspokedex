import { describe, expect, it } from "vitest";
import { filterPokemon, parseOwnedIds } from "@/lib/collection";
import type { Pokemon } from "@/types/pokemon";

describe("parseOwnedIds", () => {
  it("keeps only integers and removes duplicates", () => {
    expect(parseOwnedIds("[1,2,3]")).toEqual([1, 2, 3]);
    expect(parseOwnedIds('[1,"2",3.5,null]')).toEqual([1]);
    expect(parseOwnedIds("[1,1,2]")).toEqual([1, 2]);
    expect(parseOwnedIds("\uFEFF[4]")).toEqual([4]);
  });

  it("rejects input that is not a JSON array", () => {
    expect(() => parseOwnedIds("{}")).toThrow();
    expect(() => parseOwnedIds("not json")).toThrow();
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
