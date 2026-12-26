import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DATABASE_NAME } from "@/lib/collectionDb";
import {
  mergeCachedSpeciesNames,
  readCachedTypes,
  writeCachedGenerations,
  writeCachedSpeciesIndex,
  writeCachedTypes,
} from "@/lib/offlineCache";
import {
  fetchAllGenerationsWithRegions,
  fetchPokemonByGeneration,
  fetchPokemonDetail,
  fetchSpeciesIndex,
  fetchTypeTranslations,
} from "@/services/pokeapi";

type FakeResponse = { ok: boolean; json: () => Promise<unknown> };

const ok = (data: unknown): FakeResponse => ({ ok: true, json: async () => data });
const notFound = (): FakeResponse => ({ ok: false, json: async () => ({}) });

// Routes are matched by substring, in order, so list endpoints come before detail ones.
async function withFetch<T>(
  routes: [string, FakeResponse | "network-error"][],
  run: () => Promise<T>,
): Promise<T> {
  vi.stubGlobal("fetch", async (input: string | URL | Request) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const route = routes.find(([part]) => url.includes(part));
    if (!route) throw new Error(`unexpected fetch: ${url}`);
    if (route[1] === "network-error") throw new TypeError("fetch failed");
    return route[1] as unknown as Response;
  });

  try {
    return await run();
  } finally {
    vi.unstubAllGlobals();
  }
}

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
  localStorage.clear();
  await resetDatabase();
});

const GENERATIONS = {
  results: [
    { name: "generation-i", url: "https://pokeapi.co/api/v2/generation/1" },
    { name: "generation-ii", url: "https://pokeapi.co/api/v2/generation/2" },
  ],
};

const BULBASAUR = {
  id: 1,
  name: "bulbasaur",
  height: 7,
  weight: 69,
  sprites: {
    front_default: "front-1.png",
    other: { "official-artwork": { front_default: "art-1.png" } },
  },
  types: [
    { slot: 1, type: { name: "grass", url: "" } },
    { slot: 2, type: { name: "poison", url: "" } },
  ],
  stats: [
    { base_stat: 45, stat: { name: "hp" } },
    { base_stat: 49, stat: { name: "special-attack" } },
  ],
};

const CHARMANDER = {
  ...BULBASAUR,
  id: 4,
  name: "charmander",
  sprites: { front_default: "front-4.png" },
  types: [{ slot: 1, type: { name: "fire", url: "" } }],
};

describe("fetchAllGenerationsWithRegions", () => {
  it("reads region and species ids", async () => {
    const result = await withFetch(
      [
        ["/generation?limit=20", ok(GENERATIONS)],
        [
          "/generation/1",
          ok({
            main_region: { name: "kanto" },
            pokemon_species: [
              { name: "bulbasaur", url: "https://pokeapi.co/api/v2/pokemon-species/1" },
              { name: "ivysaur", url: "https://pokeapi.co/api/v2/pokemon-species/2" },
            ],
          }),
        ],
        [
          "/generation/2",
          ok({
            pokemon_species: [
              { name: "chikorita", url: "https://pokeapi.co/api/v2/pokemon-species/152" },
            ],
          }),
        ],
      ],
      fetchAllGenerationsWithRegions,
    );

    expect(result).toEqual([
      { ...GENERATIONS.results[0], id: 1, region: "kanto", speciesIds: [1, 2] },
      { ...GENERATIONS.results[1], id: 2, region: null, speciesIds: [152] },
    ]);
  });

  it("fails instead of returning empty generations", async () => {
    await expect(
      withFetch([["/generation?limit=20", notFound()]], fetchAllGenerationsWithRegions),
    ).rejects.toThrow(/generations/);

    await expect(
      withFetch(
        [
          ["/generation?limit=20", ok(GENERATIONS)],
          ["/generation/1", notFound()],
          ["/generation/2", ok({ pokemon_species: [] })],
        ],
        fetchAllGenerationsWithRegions,
      ),
    ).rejects.toThrow(/generations/);

    await expect(
      withFetch(
        [
          ["/generation?limit=20", ok(GENERATIONS)],
          ["/generation/1", ok({ pokemon_species: [] })],
          ["/generation/2", "network-error"],
        ],
        fetchAllGenerationsWithRegions,
      ),
    ).rejects.toThrow(/fetch failed/);
  });
});

describe("fetchPokemonByGeneration", () => {
  it("maps sprites, types and names", async () => {
    const result = await withFetch(
      [
        [
          "/generation/generation-i",
          ok({
            pokemon_species: [
              { name: "bulbasaur", url: "https://pokeapi.co/api/v2/pokemon-species/1" },
              { name: "charmander", url: "https://pokeapi.co/api/v2/pokemon-species/4" },
            ],
          }),
        ],
        ["/pokemon/1", ok(BULBASAUR)],
        ["/pokemon/4", ok(CHARMANDER)],
      ],
      () => fetchPokemonByGeneration("generation-i"),
    );

    expect(result).toEqual([
      { id: 1, name: "Bulbasaur", sprite: "art-1.png", types: ["grass", "poison"] },
      { id: 4, name: "Charmander", sprite: "front-4.png", types: ["fire"] },
    ]);
  });

  it("throws when a single Pokémon fails", async () => {
    await expect(
      withFetch(
        [
          [
            "/generation/generation-i",
            ok({
              pokemon_species: [
                { name: "bulbasaur", url: "https://pokeapi.co/api/v2/pokemon-species/1" },
                { name: "charmander", url: "https://pokeapi.co/api/v2/pokemon-species/4" },
              ],
            }),
          ],
          ["/pokemon/1", ok(BULBASAUR)],
          ["/pokemon/4", notFound()],
        ],
        () => fetchPokemonByGeneration("generation-i"),
      ),
    ).rejects.toThrow(/Pokémon 4/);
  });
});

const TYPE_NULL = {
  ...BULBASAUR,
  id: 772,
  name: "type-null",
  height: 19,
  weight: 1205,
  sprites: {
    front_default: "front-772.png",
    other: { "official-artwork": { front_default: "art-772.png" } },
  },
  types: [{ slot: 1, type: { name: "normal", url: "" } }],
  stats: [
    { base_stat: 95, stat: { name: "hp" } },
    { base_stat: 95, stat: { name: "special-attack" } },
  ],
};

const TYPE_NULL_NAMES = {
  names: [
    { language: { name: "en" }, name: "Type: Null" },
    { language: { name: "it" }, name: "Tipo Zero" },
  ],
};

describe("fetchPokemonDetail", () => {
  it("maps stats, units and the localized name", async () => {
    const result = await withFetch(
      [
        ["/pokemon/772", ok(TYPE_NULL)],
        ["/pokemon-species/772", ok(TYPE_NULL_NAMES)],
      ],
      () => fetchPokemonDetail(772, "it"),
    );

    expect(result).toEqual({
      id: 772,
      localizedName: "Tipo Zero",
      sprite: "art-772.png",
      types: ["normal"],
      height: 1.9,
      weight: 120.5,
      stats: [
        { name: "hp", value: 95 },
        { name: "special-attack", value: 95 },
      ],
    });
  });

  it("survives a failing species request", async () => {
    const result = await withFetch(
      [
        ["/pokemon/772", ok(TYPE_NULL)],
        ["/pokemon-species/772", "network-error"],
      ],
      () => fetchPokemonDetail(772, "it"),
    );

    // species is optional: the local name map still gives the right display name
    expect(result.localizedName).toBe("Tipo Zero");
    expect(result.sprite).toBe("art-772.png");
  });

  it("falls back to the API name without species data", async () => {
    const result = await withFetch(
      [
        ["/pokemon/1", ok(BULBASAUR)],
        ["/pokemon-species/1", notFound()],
      ],
      () => fetchPokemonDetail(1, "it"),
    );

    expect(result.localizedName).toBe("Bulbasaur");
    expect(result.sprite).toBe("art-1.png");
  });

  it("fails when the Pokémon request itself fails", async () => {
    await expect(
      withFetch(
        [
          ["/pokemon/772", notFound()],
          ["/pokemon-species/772", ok(TYPE_NULL_NAMES)],
        ],
        () => fetchPokemonDetail(772, "it"),
      ),
    ).rejects.toThrow(/details/);
  });
});

describe("fetchTypeTranslations", () => {
  it("strips the Italian 'Tipo' prefix and skips broken types", async () => {
    const result = await withFetch(
      [
        [
          "/type?limit=20",
          ok({
            results: [
              { name: "grass", url: "https://pokeapi.co/api/v2/type/12" },
              { name: "fire", url: "https://pokeapi.co/api/v2/type/10" },
              { name: "fairy", url: "https://pokeapi.co/api/v2/type/18" },
            ],
          }),
        ],
        [
          "/type/12",
          ok({
            names: [
              { language: { name: "it" }, name: "Tipo Erba" },
              { language: { name: "en" }, name: "Grass" },
            ],
          }),
        ],
        ["/type/10", ok({ names: [{ language: { name: "it" }, name: "Fuoco" }] })],
        ["/type/18", notFound()],
      ],
      () => fetchTypeTranslations("it"),
    );

    expect(result).toEqual({ grass: "Erba", fire: "Fuoco" });
    expect(await readCachedTypes("it")).toBeUndefined();
  });

  it("caches translations and PokǸmon types when every type succeeds", async () => {
    await withFetch(
      [
        [
          "/type?limit=20",
          ok({ results: [{ name: "grass", url: "https://pokeapi.co/api/v2/type/12" }] }),
        ],
        [
          "/type/12",
          ok({
            names: [{ language: { name: "it" }, name: "Tipo Erba" }],
            pokemon: [{ slot: 1, pokemon: { name: "bulbasaur", url: "/pokemon/1" } }],
          }),
        ],
      ],
      () => fetchTypeTranslations("it"),
    );

    expect(await readCachedTypes("it")).toEqual({
      translations: { grass: "Erba" },
      pokemonTypes: { 1: ["grass"] },
    });
  });

  it("fails when the type list fails", async () => {
    await expect(
      withFetch([["/type?limit=20", notFound()]], () => fetchTypeTranslations("it")),
    ).rejects.toThrow(/types/);
  });
});

describe("fetchPokemonDetail shiny and forms", () => {
  const DECIDUEYE = {
    ...BULBASAUR,
    id: 724,
    name: "decidueye",
    sprites: {
      front_default: "front-724.png",
      front_shiny: "front-shiny-724.png",
      other: {
        "official-artwork": {
          front_default: "art-724.png",
          front_shiny: "shiny-art-724.png",
        },
      },
    },
  };

  it("reads shiny artwork and regional forms from the species response without extra requests", async () => {
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      urls.push(url);
      if (url.includes("/pokemon-species/724")) {
        return ok({
          names: [
            { language: { name: "it" }, name: "Decidueye" },
            { language: { name: "en" }, name: "Decidueye" },
          ],
          varieties: [
            { is_default: true, pokemon: { name: "decidueye", url: "" } },
            { is_default: false, pokemon: { name: "decidueye-hisui", url: "" } },
            { is_default: false, pokemon: { name: "decidueye-mega", url: "" } },
          ],
        }) as unknown as Response;
      }
      if (url.includes("/pokemon/724")) return ok(DECIDUEYE) as unknown as Response;
      throw new Error(`unexpected fetch: ${url}`);
    });

    try {
      const result = await fetchPokemonDetail(724, "it");

      expect(result.shinySprite).toBe("shiny-art-724.png");
      expect(result.forms).toEqual([
        { form: "hisui", region: "hisui", breed: "", key: "decidueye_hisui" },
      ]);
      expect(urls).toHaveLength(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("falls back to sprites.front_shiny when official artwork has no shiny", async () => {
    const result = await withFetch(
      [
        [
          "/pokemon/1",
          ok({
            ...BULBASAUR,
            sprites: {
              front_default: "front-1.png",
              front_shiny: "front-shiny-1.png",
              other: { "official-artwork": { front_default: "art-1.png" } },
            },
          }),
        ],
        ["/pokemon-species/1", notFound()],
      ],
      () => fetchPokemonDetail(1, "it"),
    );

    expect(result.shinySprite).toBe("front-shiny-1.png");
    expect(result.forms).toBeUndefined();
  });

  it("omits the shiny sprite when the API has neither artwork nor fallback", async () => {
    const result = await withFetch(
      [
        ["/pokemon/1", ok(BULBASAUR)],
        ["/pokemon-species/1", notFound()],
      ],
      () => fetchPokemonDetail(1, "it"),
    );

    expect("shinySprite" in result).toBe(false);
    expect("forms" in result).toBe(false);
  });
});

describe("offline fallbacks", () => {
  it("builds a generation from cached names, types and generation lists when offline", async () => {
    await writeCachedGenerations([
      { id: 1, name: "generation-i", region: "kanto", speciesIds: [1, 772] },
    ]);
    await mergeCachedSpeciesNames({ 1: "Bulbasaur", 772: "Type-null" });
    await writeCachedTypes("it", {
      translations: { normal: "Normale" },
      pokemonTypes: { 1: ["grass"], 772: ["normal"] },
    });

    const result = await withFetch([["/generation/generation-i", "network-error"]], () =>
      fetchPokemonByGeneration("generation-i", "it"),
    );

    expect(result.map((pokemon) => [pokemon.id, pokemon.name, pokemon.types])).toEqual([
      [1, "Bulbasaur", ["grass"]],
      [772, "Tipo Zero", ["normal"]],
    ]);
  });

  it("falls back to cached generations, species and type translations when offline", async () => {
    const generations = [{ id: 1, name: "generation-i", region: "kanto", speciesIds: [1] }];
    const species = [{ id: 1, name: "Bulbasaur" }];
    await writeCachedGenerations(generations);
    await writeCachedSpeciesIndex(species);
    await writeCachedTypes("it", {
      translations: { grass: "Erba" },
      pokemonTypes: { 1: ["grass"] },
    });

    expect(
      await withFetch([["/generation?limit=20", "network-error"]], fetchAllGenerationsWithRegions),
    ).toEqual(generations);
    expect(
      await withFetch([["/pokemon-species?limit=2000", "network-error"]], fetchSpeciesIndex),
    ).toEqual(species);
    expect(
      await withFetch([["/type?limit=20", "network-error"]], () => fetchTypeTranslations("it")),
    ).toEqual({ grass: "Erba" });
  });
});
