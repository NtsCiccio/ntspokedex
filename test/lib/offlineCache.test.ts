import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DATABASE_NAME } from "@/lib/collectionDb";
import {
  buildOfflineGenerationPokemon,
  mergeCachedSpeciesNames,
  readCachedGenerations,
  readCachedSpeciesIndex,
  readCachedTypes,
  writeCached,
  writeCachedGenerations,
  writeCachedSpeciesIndex,
  writeCachedTypes,
} from "@/lib/offlineCache";

async function resetDatabase() {
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DATABASE_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error ?? new Error("delete failed"));
    request.onblocked = () => reject(new Error("delete blocked"));
  });
}

beforeEach(async () => {
  vi.restoreAllMocks();
  await resetDatabase();
});

describe("offlineCache", () => {
  it("round-trips generation lists, the species index and language-specific types", async () => {
    const generations = [
      { id: 1, name: "generation-i", region: "kanto", speciesIds: [1, 772] },
      { id: 2, name: "generation-ii", region: "johto", speciesIds: [152] },
    ];
    await writeCachedGenerations(generations);
    await writeCachedSpeciesIndex([
      { id: 1, name: "Bulbasaur" },
      { id: 772, name: "Type-null" },
    ]);
    await writeCachedTypes("it", {
      translations: { normal: "Normale" },
      pokemonTypes: { 1: ["grass"], 772: ["normal"] },
    });
    await writeCachedTypes("en", {
      translations: { normal: "Normal" },
      pokemonTypes: { 1: ["grass"], 772: ["normal"] },
    });

    expect(await readCachedGenerations()).toEqual(generations);
    expect(await readCachedSpeciesIndex()).toEqual([
      { id: 1, name: "Bulbasaur" },
      { id: 772, name: "Type-null" },
    ]);
    expect((await readCachedTypes("it"))?.translations).toEqual({ normal: "Normale" });
    expect((await readCachedTypes("en"))?.pokemonTypes[1]).toEqual(["grass"]);
  });

  it("merges species names without losing entries written by concurrent requests", async () => {
    await Promise.all([
      mergeCachedSpeciesNames({ 1: "Bulbasaur" }),
      mergeCachedSpeciesNames({ 772: "Type-null" }),
      mergeCachedSpeciesNames({ 25: "Pikachu" }),
    ]);

    const generations = [
      { id: 1, name: "generation-i", region: "kanto", speciesIds: [1, 25, 772] },
    ];
    await writeCachedGenerations(generations);
    await writeCachedTypes("en", { translations: {}, pokemonTypes: { 1: ["grass"] } });

    const offline = await buildOfflineGenerationPokemon("generation-i", "en");
    expect(offline.map((pokemon) => pokemon.name)).toEqual(["Bulbasaur", "Pikachu", "Type: Null"]);
  });

  it("builds offline generation Pokémon with localized names and shared types in every language", async () => {
    await writeCachedGenerations([
      { id: 1, name: "generation-i", region: "kanto", speciesIds: [772, 1] },
    ]);
    await mergeCachedSpeciesNames({ 1: "Bulbasaur", 772: "Type-null" });
    await writeCachedTypes("it", {
      translations: {},
      pokemonTypes: { 1: ["grass"], 772: ["normal"] },
    });

    const italian = await buildOfflineGenerationPokemon("generation-i", "it");
    expect(italian).toEqual([
      {
        id: 1,
        name: "Bulbasaur",
        types: ["grass"],
        sprite:
          "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/1.png",
      },
      {
        id: 772,
        name: "Tipo Zero",
        types: ["normal"],
        sprite:
          "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/772.png",
      },
    ]);

    const english = await buildOfflineGenerationPokemon("generation-i", "en");
    expect(english.map((pokemon) => [pokemon.name, pokemon.types])).toEqual([
      ["Bulbasaur", ["grass"]],
      ["Type: Null", ["normal"]],
    ]);
  });

  it("returns an empty list when the generation was never cached", async () => {
    expect(await buildOfflineGenerationPokemon("generation-ix", "it")).toEqual([]);
  });

  it("swallows cache write failures so online use keeps working", async () => {
    vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(() => {
      throw new Error("quota exceeded");
    });

    await expect(writeCached("k", { value: 1 })).resolves.toBeUndefined();
  });
});
