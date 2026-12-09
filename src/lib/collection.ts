import type { Pokemon } from "../types/pokemon";

function parseCSV(text: string): number[] {
  return text.split(/[\n,]/).map((value) => {
    const trimmed = value.trim();
    // Number() alone would turn "" into 0 and accept "0x10" / "1e3"
    if (!/^\d+$/.test(trimmed)) throw new Error("invalid CSV integer");
    return Number(trimmed);
  });
}

export function parseOwnedIds(text: string): number[] {
  let parsed: unknown;
  const trimmed = text.trim();
  if (trimmed.startsWith("[")) {
    parsed = JSON.parse(trimmed.replace(/^\uFEFF/, ""));
  } else {
    parsed = parseCSV(trimmed);
  }
  if (!Array.isArray(parsed)) throw new Error("invalid owned list");
  return [...new Set(parsed.filter((id): id is number => Number.isInteger(id)))];
}

export type ExportFormat = "json" | "csv";

export function serializeOwnedIds(ids: number[], format: ExportFormat): string {
  const sorted = [...ids].sort((a, b) => a - b);
  return format === "csv" ? sorted.join("\n") : JSON.stringify(sorted, null, 2);
}

export function missingPokemon(pokemon: Pokemon[], ownedPokemon: Set<number>): Pokemon[] {
  return pokemon.filter((entry) => !ownedPokemon.has(entry.id));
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
