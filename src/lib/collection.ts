import type { Pokemon } from "../types/pokemon";

export function parseOwnedIds(text: string): number[] {
  const parsed: unknown = JSON.parse(text.replace(/^\uFEFF/, ""));
  if (!Array.isArray(parsed)) throw new Error("invalid owned list");
  return [...new Set(parsed.filter((id): id is number => Number.isInteger(id)))];
}

export function filterPokemon(
  pokemon: Pokemon[],
  searchTerm: string,
  statusFilter: string,
  ownedPokemon: Set<number>,
): Pokemon[] {
  const trimmedSearch = searchTerm.trim().toLowerCase();

  return pokemon.filter((entry) => {
    const matchesSearch =
      trimmedSearch.length === 0 ||
      entry.name.toLowerCase().includes(trimmedSearch) ||
      entry.id.toString().includes(trimmedSearch);
    const isOwned = ownedPokemon.has(entry.id);
    const matchesStatus =
      statusFilter === "all" ? true : statusFilter === "owned" ? isOwned : !isOwned;
    return matchesSearch && matchesStatus;
  });
}
