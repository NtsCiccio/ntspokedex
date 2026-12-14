import { describe, expect, it, vi } from "vitest";
import {
  fetchAllGenerationsWithRegions,
  fetchPokemonByGeneration,
  fetchPokemonDetail,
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
        { name: "HP", value: 95 },
        { name: "SPECIAL ATTACK", value: 95 },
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
  });

  it("fails when the type list fails", async () => {
    await expect(
      withFetch([["/type?limit=20", notFound()]], () => fetchTypeTranslations("it")),
    ).rejects.toThrow(/types/);
  });
});
