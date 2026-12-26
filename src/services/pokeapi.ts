import { mapLimit } from "@/lib/concurrency";
import {
  buildOfflineGenerationPokemon,
  mergeCachedSpeciesNames,
  readCachedGenerations,
  readCachedSpeciesIndex,
  readCachedTypes,
  writeCachedGenerations,
  writeCachedSpeciesIndex,
  writeCachedTypes,
} from "@/lib/offlineCache";
import { parseRegionalForms } from "@/lib/pokemonForms";
import { localizePokemonName } from "@/lib/pokemonNames";
import type { SpeciesEntry } from "@/lib/search";
import { capitalize } from "@/lib/utils";
import type {
  GenerationDetailResponse,
  GenerationListResponse,
  GenerationWithRegion,
  Pokemon,
  PokemonDetail,
  PokemonDetailResponse,
  PokemonSpeciesResponse,
  TypeDetailResponse,
  TypeListResponse,
} from "@/types/pokemon";

const API_BASE = "https://pokeapi.co/api/v2";
// a generation has 150+ species: PokeAPI asks for fair use, so keep the window small
const POKEMON_CONCURRENCY = 8;

function idFromUrl(url: string): number {
  const parts = url.split("/").filter(Boolean);
  return parseInt(parts[parts.length - 1], 10);
}

export async function fetchAllGenerationsWithRegions(): Promise<GenerationWithRegion[]> {
  try {
    const listRes = await fetch(`${API_BASE}/generation?limit=20`);
    if (!listRes.ok) throw new Error("failed to load generations");
    const listData: GenerationListResponse = await listRes.json();
    const names: Record<number, string> = {};

    const enriched = await Promise.all(
      listData.results.map(async (gen) => {
        const id = idFromUrl(gen.url);
        const detailRes = await fetch(gen.url);
        if (!detailRes.ok) throw new Error("failed to load generations");
        const detail: GenerationDetailResponse = await detailRes.json();
        for (const species of detail.pokemon_species) {
          names[idFromUrl(species.url)] = capitalize(species.name);
        }
        return {
          ...gen,
          id,
          region: detail.main_region?.name ?? null,
          speciesIds: detail.pokemon_species.map((species) => idFromUrl(species.url)),
        };
      }),
    );

    await writeCachedGenerations(enriched);
    await mergeCachedSpeciesNames(names);
    return enriched;
  } catch (error) {
    const cached = await readCachedGenerations();
    if (cached) return cached;
    throw error;
  }
}

export async function fetchSpeciesIndex(): Promise<SpeciesEntry[]> {
  try {
    const res = await fetch(`${API_BASE}/pokemon-species?limit=2000`);
    if (!res.ok) throw new Error("failed to load species");
    const data: { results: { name: string; url: string }[] } = await res.json();
    const species = data.results.map((entry) => ({
      id: idFromUrl(entry.url),
      name: capitalize(entry.name),
    }));
    await writeCachedSpeciesIndex(species);
    await mergeCachedSpeciesNames(
      Object.fromEntries(species.map((entry) => [entry.id, entry.name])),
    );
    return species;
  } catch (error) {
    const cached = await readCachedSpeciesIndex();
    if (cached) return cached;
    throw error;
  }
}

export async function fetchPokemonByGeneration(
  generationName: string,
  language = "it",
): Promise<Pokemon[]> {
  try {
    const res = await fetch(`${API_BASE}/generation/${generationName}`);
    if (!res.ok) throw new Error("failed to load generation");
    const data: GenerationDetailResponse = await res.json();

    const ids = data.pokemon_species.map((species) => idFromUrl(species.url));

    const details = await mapLimit(ids, POKEMON_CONCURRENCY, async (id: number) => {
      const pokeRes = await fetch(`${API_BASE}/pokemon/${id}`);
      if (!pokeRes.ok) throw new Error(`failed to load Pokémon ${id}`);
      const pokeData: PokemonDetailResponse = await pokeRes.json();

      const sprite =
        pokeData.sprites.other?.["official-artwork"]?.front_default ||
        pokeData.sprites.front_default;

      return {
        id: pokeData.id,
        name: capitalize(pokeData.name),
        sprite,
        types: pokeData.types.map((t) => t.type.name),
      };
    });

    return details;
  } catch (error) {
    const offline = await buildOfflineGenerationPokemon(generationName, language);
    if (offline.length > 0) return offline;
    throw error;
  }
}

export async function fetchPokemonDetail(id: number, lang: string): Promise<PokemonDetail> {
  const [pokemonRes, speciesRes] = await Promise.all([
    fetch(`${API_BASE}/pokemon/${id}`),
    // the species request only adds the localized name and forms: a failure must not hide the detail
    fetch(`${API_BASE}/pokemon-species/${id}`).catch(() => null),
  ]);

  if (!pokemonRes.ok) throw new Error("failed to load details");

  const data: PokemonDetailResponse = await pokemonRes.json();
  const speciesData: PokemonSpeciesResponse | null = speciesRes?.ok
    ? await speciesRes.json()
    : null;

  const localizedName =
    speciesData?.names.find((n) => n.language.name === lang)?.name ??
    localizePokemonName(data.id, capitalize(data.name), lang);

  const stats = data.stats.map((s) => ({
    name: s.stat.name.replace("-", " ").toUpperCase(),
    value: s.base_stat,
  }));

  const shinySprite =
    data.sprites.other?.["official-artwork"]?.front_shiny || data.sprites.front_shiny || undefined;
  const forms = parseRegionalForms(speciesData?.varieties);

  return {
    id: data.id,
    localizedName,
    sprite: data.sprites.other?.["official-artwork"]?.front_default || data.sprites.front_default,
    ...(shinySprite ? { shinySprite } : {}),
    types: data.types.map((t) => t.type.name),
    height: data.height / 10,
    weight: data.weight / 10,
    stats,
    ...(forms.length > 0 ? { forms } : {}),
  };
}

export async function fetchTypeTranslations(lang: string): Promise<Record<string, string>> {
  try {
    const listRes = await fetch(`${API_BASE}/type?limit=20`);
    if (!listRes.ok) throw new Error("failed to load types");
    const listData: TypeListResponse = await listRes.json();

    const translations: Record<string, string> = {};
    const pokemonTypes: Record<number, string[]> = {};
    let failed = false;

    await Promise.all(
      listData.results.map(async (type) => {
        const typeRes = await fetch(type.url);
        if (!typeRes.ok) {
          failed = true;
          return;
        }
        const typeData: TypeDetailResponse = await typeRes.json();

        const localized = typeData.names.find((n) => n.language.name === lang)?.name;

        if (localized) {
          translations[type.name] = localized.replace(/^Tipo\s+/i, "");
        } else {
          translations[type.name] = type.name;
        }

        for (const entry of typeData.pokemon ?? []) {
          const pokemonId = idFromUrl(entry.pokemon.url);
          const list = pokemonTypes[pokemonId] ?? [];
          list.push(type.name);
          pokemonTypes[pokemonId] = list;
        }
      }),
    );

    // A partial type list would stay incomplete in the offline cache until the next online session.
    if (!failed) await writeCachedTypes(lang, { translations, pokemonTypes });
    return translations;
  } catch (error) {
    const cached = await readCachedTypes(lang);
    if (cached && Object.keys(cached.translations).length > 0) return cached.translations;
    throw error;
  }
}
