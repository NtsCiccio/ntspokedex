import { describe, expect, it } from "vitest";
import {
  clearCardsForDex,
  filterPokemon,
  missingPokemon,
  ownsAnyCard,
  parseCardDex,
  parseCollection,
  parseOwnedCards,
  parseOwnedIds,
  serializeCollection,
  serializeMissing,
  serializeOwnedIds,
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
  it("writes Pokémon and cards in JSON", () => {
    expect(serializeCollection([25, 1], ["swsh3-136|reverse", "swsh3-136"], "json")).toBe(
      JSON.stringify(
        {
          pokemon: [1, 25],
          cards: ["swsh3-136", "swsh3-136|reverse"],
        },
        null,
        2,
      ),
    );
  });

  it("keeps the CSV export Pokémon-only", () => {
    expect(serializeCollection([25, 1], ["swsh3-136"], "csv")).toBe("1\n25");
  });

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

  it("rejects a malformed collection", () => {
    expect(() => parseCollection('{"pokemon":"nope","cards":[]}')).toThrow();
    expect(() => parseCollection('{"pokemon":[],"cards":"nope"}')).toThrow();
    expect(() => parseCollection("{}")).toThrow();
  });
});

describe("parseOwnedCards", () => {
  it("keeps unique non-empty strings", () => {
    expect(parseOwnedCards('["a","a","",1]')).toEqual(["a"]);
    expect(() => parseOwnedCards('{"a":1}')).toThrow();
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

describe("clearCardsForDex", () => {
  it("drops the card and its variants when the Pokémon is unmarked", () => {
    const owned = new Set(["base1-4", "base1-4|holo", "swsh3-136|reverse"]);
    const dex = { "base1-4": 6, "swsh3-136": 4 };

    expect([...clearCardsForDex(owned, dex, 6)]).toEqual(["swsh3-136|reverse"]);
  });

  it("keeps cards whose dex is unknown", () => {
    const owned = new Set(["legacy-card|reverse"]);
    expect([...clearCardsForDex(owned, {}, 6)]).toEqual(["legacy-card|reverse"]);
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

describe("ownsAnyCard", () => {
  it("keeps the Pokémon owned while any of its prints is flagged", () => {
    const owned = new Set(["swsh3-136|reverse", "base1-4"]);
    expect(ownsAnyCard(owned, ["swsh3-136", "base1-44"])).toBe(true);
    expect(ownsAnyCard(owned, ["base1-44"])).toBe(false);
    expect(ownsAnyCard(owned, [])).toBe(false);
  });
});
