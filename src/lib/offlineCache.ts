import type { GenerationWithRegion, Pokemon } from "@/types/pokemon";
import { readCacheEntry, writeCacheEntry } from "./collectionDb";
import { localizePokemonName } from "./pokemonNames";
import type { SpeciesEntry } from "./search";

export interface CachedTypes {
  translations: Record<string, string>;
  pokemonTypes: Record<number, string[]>;
}

const GENERATIONS_KEY = "cache:generations";
const SPECIES_INDEX_KEY = "cache:speciesIndex";
const SPECIES_NAMES_KEY = "cache:speciesNames";
const POKEMON_TYPES_KEY = "cache:pokemonTypes";
const typesKey = (language: string) => `cache:types:${language}`;

// Cache is an offline convenience: failing to read or write it must never break online use.
export async function readCached<T>(key: string): Promise<T | undefined> {
  try {
    return await readCacheEntry<T>(key);
  } catch {
    return undefined;
  }
}

export async function writeCached(key: string, value: unknown): Promise<void> {
  try {
    await writeCacheEntry(key, value);
  } catch {
    // IndexedDB unavailable or full: the live response already satisfied the request
  }
}

export function readCachedGenerations(): Promise<GenerationWithRegion[] | undefined> {
  return readCached<GenerationWithRegion[]>(GENERATIONS_KEY);
}

export function writeCachedGenerations(generations: GenerationWithRegion[]): Promise<void> {
  return writeCached(GENERATIONS_KEY, generations);
}

export function readCachedSpeciesIndex(): Promise<SpeciesEntry[] | undefined> {
  return readCached<SpeciesEntry[]>(SPECIES_INDEX_KEY);
}

export function writeCachedSpeciesIndex(species: SpeciesEntry[]): Promise<void> {
  return writeCached(SPECIES_INDEX_KEY, species);
}

export async function readCachedTypes(language: string): Promise<CachedTypes | undefined> {
  const [translations, pokemonTypes] = await Promise.all([
    readCached<Record<string, string>>(typesKey(language)),
    readCached<Record<number, string[]>>(POKEMON_TYPES_KEY),
  ]);
  if (!translations && !pokemonTypes) return undefined;
  return { translations: translations ?? {}, pokemonTypes: pokemonTypes ?? {} };
}

export async function writeCachedTypes(language: string, data: CachedTypes): Promise<void> {
  await Promise.all([
    writeCached(typesKey(language), data.translations),
    writeCached(POKEMON_TYPES_KEY, data.pokemonTypes),
  ]);
}

// The generation and species-index requests can finish together: serialize the read-merge-write.
let speciesNameWrites: Promise<void> = Promise.resolve();

export function mergeCachedSpeciesNames(names: Record<number, string>): Promise<void> {
  const task = speciesNameWrites.then(async () => {
    const existing = (await readCached<Record<number, string>>(SPECIES_NAMES_KEY)) ?? {};
    await writeCached(SPECIES_NAMES_KEY, { ...existing, ...names });
  });
  speciesNameWrites = task.catch(() => {});
  return task;
}

export async function buildOfflineGenerationPokemon(
  generationName: string,
  language: string,
): Promise<Pokemon[]> {
  const [generations, names, types] = await Promise.all([
    readCachedGenerations(),
    readCached<Record<number, string>>(SPECIES_NAMES_KEY),
    readCachedTypes(language),
  ]);
  const generation = generations?.find((entry) => entry.name === generationName);
  if (!generation) return [];

  return generation.speciesIds
    .map((id) => ({
      id,
      name: localizePokemonName(id, names?.[id] ?? `#${id}`, language),
      sprite: `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`,
      types: types?.pokemonTypes[id] ?? [],
    }))
    .sort((left, right) => left.id - right.id);
}
