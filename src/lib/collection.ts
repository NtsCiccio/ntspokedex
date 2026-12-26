import type { Pokemon } from "@/types/pokemon";

function parseCSV(text: string): number[] {
  // text is already trimmed: a blank line inside the list is a malformed file, not a whitespace issue
  return text.split(/[\n,]/).map((value) => {
    const trimmed = value.trim();
    // Number() alone would turn "" into 0 and accept "0x10" / "1e3"
    if (!/^\d+$/.test(trimmed)) throw new Error("invalid CSV integer");
    return Number(trimmed);
  });
}

function sanitizeIds(value: unknown): number[] {
  if (!Array.isArray(value)) throw new Error("invalid owned list");
  // dex numbers start at 1: zero and negatives are corrupt input, not extra Pokémon
  return [...new Set(value.filter((id): id is number => Number.isInteger(id) && id > 0))];
}

function sanitizeCards(value: unknown): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error("invalid card list");
  return [
    ...new Set(value.filter((key): key is string => typeof key === "string" && key.length > 0)),
  ];
}

export function parseOwnedIds(text: string): number[] {
  let parsed: unknown;
  const trimmed = text.trim();
  if (trimmed.startsWith("[")) {
    parsed = JSON.parse(trimmed.replace(/^\uFEFF/, ""));
  } else {
    parsed = parseCSV(trimmed);
  }
  return sanitizeIds(parsed);
}

export type ExportFormat = "json" | "csv";
export type StatusFilter = "all" | "owned" | "missing" | "wishlist";

export function serializeOwnedIds(ids: number[], format: ExportFormat): string {
  const sorted = [...ids].sort((a, b) => a - b);
  return format === "csv" ? sorted.join("\n") : JSON.stringify(sorted, null, 2);
}

export interface CollectionData {
  pokemon: number[];
  cards: string[];
}

export function parseOwnedCards(text: string): string[] {
  const parsed: unknown = JSON.parse(text.replace(/^\uFEFF/, ""));
  return sanitizeCards(parsed);
}

// JSON files exported before the card collection existed are plain arrays of Pokémon ids
export function parseCollection(text: string): CollectionData {
  const trimmed = text.trim();
  if (!trimmed.startsWith("{")) return { pokemon: parseOwnedIds(trimmed), cards: [] };

  const parsed: unknown = JSON.parse(trimmed.replace(/^\uFEFF/, ""));
  if (!parsed || typeof parsed !== "object") throw new Error("invalid collection");
  const { pokemon, cards } = parsed as { pokemon?: unknown; cards?: unknown };
  return { pokemon: sanitizeIds(pokemon), cards: sanitizeCards(cards) };
}

const CARD_SEPARATOR = "|";

export function variantKey(cardId: string, variant: string): string {
  return `${cardId}${CARD_SEPARATOR}${variant}`;
}

// a flagged variant already means the card is owned, so ownership is derived, not duplicated
export function cardIsOwned(ownedCards: Set<string>, cardId: string): boolean {
  if (ownedCards.has(cardId)) return true;
  const prefix = `${cardId}${CARD_SEPARATOR}`;
  for (const key of ownedCards) if (key.startsWith(prefix)) return true;
  return false;
}

export function variantIsOwned(ownedCards: Set<string>, cardId: string, variant: string): boolean {
  return ownedCards.has(variantKey(cardId, variant));
}

export function parseCardDex(text: string): Record<string, number> {
  const parsed: unknown = JSON.parse(text.replace(/^\uFEFF/, ""));
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("invalid card index");
  }
  return Object.fromEntries(
    Object.entries(parsed).filter(
      ([cardId, dexId]) => cardId.length > 0 && Number.isInteger(dexId) && dexId > 0,
    ),
  ) as Record<string, number>;
}

export function missingPokemon(pokemon: Pokemon[], ownedPokemon: Set<number>): Pokemon[] {
  return pokemon.filter((entry) => !ownedPokemon.has(entry.id));
}

export interface MissingEntry {
  id: number;
  name: string;
}

export function serializeMissing(
  entries: MissingEntry[],
  format: "txt" | "csv",
  header: string,
): string {
  if (format === "csv") {
    return [header, ...entries.map((entry) => `${entry.id},${entry.name}`)].join("\n");
  }
  return entries
    .map((entry) => `#${entry.id.toString().padStart(3, "0")} ${entry.name}`)
    .join("\n");
}

export function filterPokemon(
  pokemon: Pokemon[],
  searchTerm: string,
  statusFilter: StatusFilter,
  ownedPokemon: Set<number>,
  wishlist: Set<string> = new Set(),
): Pokemon[] {
  const trimmedSearch = searchTerm.trim().toLowerCase();

  return pokemon.filter((entry) => {
    const matchesSearch =
      trimmedSearch.length === 0 ||
      entry.name.toLowerCase().includes(trimmedSearch) ||
      entry.id.toString().includes(trimmedSearch);
    const matchesStatus =
      statusFilter === "all" ||
      (statusFilter === "wishlist"
        ? wishlist.has(`pokemon:${entry.id}`)
        : (statusFilter === "owned") === ownedPokemon.has(entry.id));
    return matchesSearch && matchesStatus;
  });
}
