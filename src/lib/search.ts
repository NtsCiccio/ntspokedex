import type { StatusFilter } from "./collection";

export interface SpeciesEntry {
  id: number;
  name: string;
}

export interface GenerationMatch extends SpeciesEntry {
  generationId: number;
  generationName: string;
}

// one letter matches hundreds of species and would flood the suggestion panel
export const MIN_SEARCH_LENGTH = 2;

export function searchSpecies(species: SpeciesEntry[], term: string): SpeciesEntry[] {
  const needle = term.trim().toLowerCase();
  if (needle.length < MIN_SEARCH_LENGTH) return [];
  return species.filter(
    (entry) => entry.name.toLowerCase().includes(needle) || entry.id.toString().includes(needle),
  );
}

/** Matches outside the active generation, matching the active owned/missing filter. */
export function outsideGeneration(
  matches: GenerationMatch[],
  activeGen: string,
  statusFilter: StatusFilter,
  ownedPokemon: Set<number>,
  wishlist: Set<string> = new Set(),
): GenerationMatch[] {
  return matches
    .filter((match) => match.generationName !== activeGen)
    .filter((match) => {
      if (statusFilter === "all") return true;
      if (statusFilter === "wishlist") return wishlist.has(`pokemon:${match.id}`);
      return (statusFilter === "owned") === ownedPokemon.has(match.id);
    })
    .sort((a, b) => a.id - b.id);
}
