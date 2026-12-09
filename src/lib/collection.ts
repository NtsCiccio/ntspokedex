import type { Pokemon } from "../types/pokemon";

function parseCSV(arrStr: string): number[] {
  const rows = arrStr
    .trim()
    .split("\n")
    .map((l) => l.split(","));
  return rows.reduce((acc, row) => {
    for (const v of row) {
      const n = Number(v.trim());
      if (!Number.isInteger(n)) throw new Error("invalid CSV integer");
      acc.push(n);
    }
    return acc;
  }, [] as number[]);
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
