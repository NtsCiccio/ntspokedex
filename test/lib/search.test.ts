import { describe, expect, it } from "vitest";
import { outsideGeneration, searchSpecies } from "@/lib/search";

const species = [
  { id: 25, name: "Pikachu" },
  { id: 26, name: "Raichu" },
  { id: 172, name: "Pichu" },
  { id: 250, name: "Ho-Oh" },
];

describe("searchSpecies", () => {
  it("matches by name, ignoring case", () => {
    expect(searchSpecies(species, "PIKA").map((entry) => entry.id)).toEqual([25]);
  });

  it("matches by id", () => {
    expect(searchSpecies(species, "250").map((entry) => entry.name)).toEqual(["Ho-Oh"]);
  });

  it("ignores a term shorter than two characters", () => {
    expect(searchSpecies(species, "p")).toEqual([]);
  });

  it("returns nothing for an unknown term", () => {
    expect(searchSpecies(species, "zzz")).toEqual([]);
  });
});

describe("outsideGeneration", () => {
  const matches = [
    { id: 25, name: "Pikachu", generationId: 1, generationName: "generation-i" },
    { id: 152, name: "Chikorita", generationId: 2, generationName: "generation-ii" },
    { id: 155, name: "Cyndaquil", generationId: 2, generationName: "generation-ii" },
  ];

  it("drops the active generation and keeps id order", () => {
    const result = outsideGeneration(matches, "generation-i", "all", new Set());

    expect(result.map((match) => match.id)).toEqual([152, 155]);
  });

  it("keeps only the owned ones when filtering by owned", () => {
    const result = outsideGeneration(matches, "generation-i", "owned", new Set([155]));

    expect(result.map((match) => match.id)).toEqual([155]);
  });

  it("keeps only the missing ones when filtering by missing", () => {
    const result = outsideGeneration(matches, "generation-i", "missing", new Set([155]));

    expect(result.map((match) => match.id)).toEqual([152]);
  });

  it("keeps only the wishlisted ones when filtering by wishlist", () => {
    const result = outsideGeneration(
      matches,
      "generation-i",
      "wishlist",
      new Set(),
      new Set(["pokemon:155"]),
    );

    expect(result.map((match) => match.id)).toEqual([155]);
  });
});
