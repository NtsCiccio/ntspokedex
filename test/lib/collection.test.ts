import { describe, expect, it } from "vitest";
import {
  cardIsOwned,
  filterPokemon,
  missingPokemon,
  parseCardDex,
  parseCollection,
  parseOwnedCards,
  parseOwnedIds,
  serializeMissing,
  serializeOwnedIds,
  variantIsOwned,
  variantKey,
} from "@/lib/collection";
import type { Pokemon } from "@/types/pokemon";

describe("parseOwnedIds", () => {
  it("keeps only integers and removes duplicates", () => {
    expect(parseOwnedIds("[1,2,3]")).toEqual([1, 2, 3]);
    expect(parseOwnedIds('[1,"2",3.5,null]')).toEqual([1]);
    expect(parseOwnedIds("[1,1,2]")).toEqual([1, 2]);
    expect(parseOwnedIds("[-1,0,1]")).toEqual([1]);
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

  it("accepts a BOM, whitespace and duplicates in JSON and CSV input", () => {
    expect(parseOwnedIds("\uFEFF[4, 4, 5]")).toEqual([4, 5]);
    expect(parseOwnedIds("\uFEFF 4 \r\n 4, 5 ")).toEqual([4, 5]);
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

describe("collection export/import", () => {
  it("reads the new JSON shape", () => {
    expect(parseCollection('{"pokemon":[25],"cards":["swsh3-136|reverse"]}')).toEqual({
      pokemon: [25],
      cards: ["swsh3-136|reverse"],
    });
  });

  it("still reads legacy id arrays and CSV files", () => {
    expect(parseCollection("[1,2]")).toEqual({ pokemon: [1, 2], cards: [] });
    expect(parseCollection("1\n2")).toEqual({ pokemon: [1, 2], cards: [] });
  });

  it("cleans legacy JSON arrays and CSV files and leaves cards empty", () => {
    expect(parseCollection('\uFEFF[2, "2", 0, 1, 1]')).toEqual({ pokemon: [2, 1], cards: [] });
    expect(parseCollection("2,2\r\n1\n")).toEqual({ pokemon: [2, 1], cards: [] });
  });

  it("cleans the JSON object fields and accepts a BOM", () => {
    expect(parseCollection(' \uFEFF {"pokemon":[2,2,0,"3"],"cards":["c","c","",4]} \n')).toEqual({
      pokemon: [2],
      cards: ["c"],
    });
  });

  it("defaults a missing cards field to an empty list but still requires pokemon", () => {
    expect(parseCollection('{"pokemon":[1]}')).toEqual({ pokemon: [1], cards: [] });
    expect(() => parseCollection('{"cards":[]}')).toThrow();
  });

  it("rejects a malformed collection", () => {
    expect(() => parseCollection('{"pokemon":"nope","cards":[]}')).toThrow();
    expect(() => parseCollection('{"pokemon":[],"cards":"nope"}')).toThrow();
    expect(() => parseCollection('{"pokemon":[],"cards":null}')).toThrow();
    expect(() => parseCollection("{}")).toThrow();
    expect(() => parseCollection('{"pokemon":[]} trailing')).toThrow();
  });
});

describe("parseOwnedCards", () => {
  it("keeps unique non-empty strings", () => {
    expect(parseOwnedCards('["a","a","",1]')).toEqual(["a"]);
    expect(parseOwnedCards('\uFEFF["a","b"]')).toEqual(["a", "b"]);
    expect(() => parseOwnedCards('{"a":1}')).toThrow();
    expect(() => parseOwnedCards("[] trailing")).toThrow();
  });
});

describe("serializeMissing", () => {
  const entries = [
    { id: 1, name: "Bulbasaur" },
    { id: 25, name: "Pikachu" },
  ];

  it("numbers the TXT list", () => {
    expect(serializeMissing(entries, "txt", "numero,nome")).toBe("#001 Bulbasaur\n#025 Pikachu");
  });

  it("writes header and rows for CSV", () => {
    expect(serializeMissing(entries, "csv", "numero,nome")).toBe(
      "numero,nome\n1,Bulbasaur\n25,Pikachu",
    );
  });
});

describe("parseCardDex", () => {
  it("keeps only entries with a positive integer dex number", () => {
    expect(parseCardDex('{"base1-4":6,"x":"6","":1,"neg":-1,"zero":0}')).toEqual({
      "base1-4": 6,
    });
  });

  it("rejects anything that is not an object map", () => {
    expect(() => parseCardDex("[]")).toThrow();
    expect(() => parseCardDex("null")).toThrow();
    expect(() => parseCardDex("nope")).toThrow();
  });
});

describe("filterPokemon wishlist", () => {
  it("keeps only wishlisted base Pokémon when filtering by wishlist", () => {
    const wishlist = new Set(["pokemon:25"]);

    expect(
      filterPokemon([bulbasaur, pikachu], "", "wishlist", new Set(), wishlist).map(
        (entry) => entry.id,
      ),
    ).toEqual([25]);
    expect(
      filterPokemon([bulbasaur, pikachu], "", "wishlist", new Set([25])).map((entry) => entry.id),
    ).toEqual([]);
  });
});

describe("card and variant ownership", () => {
  it("builds variant keys with a pipe and keeps the empty variant distinct from the base key", () => {
    expect(variantKey("base1-4", "reverse")).toBe("base1-4|reverse");
    expect(variantKey("base1-4", "")).toBe("base1-4|");
    expect(variantIsOwned(new Set(["base1-4|"]), "base1-4", "")).toBe(true);
    expect(variantIsOwned(new Set(["base1-4"]), "base1-4", "")).toBe(false);
  });

  it("treats a card as owned when the base key or any variant key is present", () => {
    expect(cardIsOwned(new Set(), "base1-4")).toBe(false);
    expect(cardIsOwned(new Set(["base1-4"]), "base1-4")).toBe(true);
    expect(cardIsOwned(new Set(["base1-4|reverse"]), "base1-4")).toBe(true);
    expect(cardIsOwned(new Set(["base1-40"]), "base1-4")).toBe(false);
    expect(variantIsOwned(new Set(["base1-4|reverse"]), "base1-4", "reverse")).toBe(true);
    expect(variantIsOwned(new Set(["base1-4|reverse"]), "base1-4", "holo")).toBe(false);
  });
});
