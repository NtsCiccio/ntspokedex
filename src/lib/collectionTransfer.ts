import { parseCollection } from "./collection";
import {
  applyCardImplications,
  type CardEntry,
  type CardIdentity,
  type Collection,
  type CollectionState,
  cardEntryKey,
  type WishlistKind,
} from "./collectionModel";

export interface ExportPokemonEntry {
  dexId: number;
  form: string;
  shiny: boolean;
}

export interface ExportCardEntry extends CardIdentity {
  quantity: number;
  dexIds: number[];
  dexIdsIncomplete: boolean;
}

export interface ExportWishlistEntry {
  kind: WishlistKind;
  itemKey: string;
}

export interface ExportCollection {
  id: string;
  name: string;
  order: number;
  pokemon: ExportPokemonEntry[];
  cards: ExportCardEntry[];
  wishlist: ExportWishlistEntry[];
}

export interface CollectionExportV2 {
  version: 2;
  activeCollectionId: string | null;
  collections: ExportCollection[];
}

export interface LegacyCollectionData {
  pokemon: number[];
  cards: string[];
}

export type ParsedCollectionExport = CollectionExportV2 | ({ version: 1 } & LegacyCollectionData);

export interface CollectionBundle {
  collection: Collection;
  state: CollectionState;
}

export interface LegacyConversionInput extends LegacyCollectionData {
  cardDex?: Record<string, number>;
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

export function buildCollectionExport(
  items: CollectionBundle[],
  activeCollectionId: string | null,
): CollectionExportV2 {
  const collections: ExportCollection[] = [...items]
    .sort(
      (left, right) =>
        left.collection.order - right.collection.order ||
        compareText(left.collection.id, right.collection.id),
    )
    .map(({ collection, state }) => ({
      id: collection.id,
      name: collection.name,
      order: collection.order,
      pokemon: state.pokemon
        .filter((entry) => entry.collectionId === collection.id)
        .map(({ dexId, form, shiny }) => ({ dexId, form, shiny }))
        .sort(
          (left, right) =>
            left.dexId - right.dexId ||
            compareText(left.form, right.form) ||
            Number(left.shiny) - Number(right.shiny),
        ),
      cards: state.cards
        .filter((entry) => entry.collectionId === collection.id)
        .map(({ cardId, variant, language, condition, quantity, dexIds, dexIdsIncomplete }) => ({
          cardId,
          variant,
          language,
          condition,
          quantity,
          dexIds: [...new Set(dexIds)].sort((left, right) => left - right),
          dexIdsIncomplete,
        }))
        .sort(
          (left, right) =>
            compareText(left.cardId, right.cardId) ||
            compareText(left.variant, right.variant) ||
            compareText(left.language, right.language) ||
            compareText(left.condition, right.condition),
        ),
      wishlist: state.wishlist
        .filter((entry) => entry.collectionId === collection.id)
        .map(({ kind, itemKey }) => ({ kind, itemKey }))
        .sort(
          (left, right) =>
            compareText(left.kind, right.kind) || compareText(left.itemKey, right.itemKey),
        ),
    }));

  return { version: 2, activeCollectionId, collections };
}

export function serializeCollectionExport(
  items: CollectionBundle[],
  activeCollectionId: string | null,
): string {
  return JSON.stringify(buildCollectionExport(items, activeCollectionId), null, 2);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function expectRecord(value: unknown, message: string): Record<string, unknown> {
  if (!isRecord(value)) throw new Error(message);
  return value;
}

function expectArray(value: unknown, message: string): unknown[] {
  if (!Array.isArray(value)) throw new Error(message);
  return value;
}

function expectString(value: unknown, message: string): string {
  if (typeof value !== "string") throw new Error(message);
  return value;
}

function expectNonEmptyString(value: unknown, message: string): string {
  const text = expectString(value, message);
  if (text.trim().length === 0) throw new Error(message);
  return text;
}

function expectBoolean(value: unknown, message: string): boolean {
  if (typeof value !== "boolean") throw new Error(message);
  return value;
}

function expectInteger(value: unknown, min: number, message: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min) {
    throw new Error(message);
  }
  return value;
}

function parseExportPokemon(value: unknown): ExportPokemonEntry[] {
  const entries: ExportPokemonEntry[] = [];
  const keys = new Set<string>();
  for (const raw of expectArray(value, "invalid pokemon list")) {
    const item = expectRecord(raw, "invalid pokemon entry");
    const entry: ExportPokemonEntry = {
      dexId: expectInteger(item.dexId, 1, "invalid pokemon id"),
      form: expectString(item.form, "invalid pokemon form"),
      shiny: expectBoolean(item.shiny, "invalid shiny flag"),
    };
    const key = JSON.stringify([entry.dexId, entry.form, entry.shiny]);
    if (keys.has(key)) throw new Error("duplicate pokemon entry");
    keys.add(key);
    entries.push(entry);
  }
  return entries;
}

function parseExportCards(value: unknown): ExportCardEntry[] {
  const entries: ExportCardEntry[] = [];
  const keys = new Set<string>();
  for (const raw of expectArray(value, "invalid card list")) {
    const item = expectRecord(raw, "invalid card entry");
    const cardId = expectNonEmptyString(item.cardId, "invalid card id");
    const identity: CardIdentity = {
      cardId,
      variant: expectString(item.variant, "invalid card variant"),
      language: expectString(item.language, "invalid card language"),
      condition: expectString(item.condition, "invalid card condition"),
    };
    const dexIds = expectArray(item.dexIds, "invalid card dex ids").map((dexId) =>
      expectInteger(dexId, 1, "invalid card dex id"),
    );
    const entry: ExportCardEntry = {
      ...identity,
      quantity: expectInteger(item.quantity, 1, "invalid card quantity"),
      dexIds: [...new Set(dexIds)],
      dexIdsIncomplete:
        item.dexIdsIncomplete === undefined
          ? false
          : expectBoolean(item.dexIdsIncomplete, "invalid dex completion flag"),
    };
    const key = JSON.stringify([entry.cardId, entry.variant, entry.language, entry.condition]);
    if (keys.has(key)) throw new Error("duplicate card entry");
    keys.add(key);
    entries.push(entry);
  }
  return entries;
}

function parseExportWishlist(value: unknown): ExportWishlistEntry[] {
  const entries: ExportWishlistEntry[] = [];
  const keys = new Set<string>();
  for (const raw of expectArray(value, "invalid wishlist list")) {
    const item = expectRecord(raw, "invalid wishlist entry");
    const kind = item.kind;
    if (kind !== "pokemon" && kind !== "card") throw new Error("invalid wishlist kind");
    const itemKey = expectNonEmptyString(item.itemKey, "invalid wishlist item");
    const key = JSON.stringify([kind, itemKey]);
    if (keys.has(key)) throw new Error("duplicate wishlist entry");
    keys.add(key);
    entries.push({ kind, itemKey });
  }
  return entries;
}

function validateExportV2(value: Record<string, unknown>): CollectionExportV2 {
  const collections: ExportCollection[] = [];
  const ids = new Set<string>();
  for (const raw of expectArray(value.collections, "invalid collections")) {
    const item = expectRecord(raw, "invalid collection");
    const id = expectNonEmptyString(item.id, "invalid collection id");
    if (ids.has(id)) throw new Error("duplicate collection id");
    ids.add(id);
    collections.push({
      id,
      name: expectNonEmptyString(item.name, "invalid collection name"),
      order: expectInteger(item.order, 0, "invalid collection order"),
      pokemon: parseExportPokemon(item.pokemon),
      cards: parseExportCards(item.cards),
      wishlist: parseExportWishlist(item.wishlist),
    });
  }

  if (!("activeCollectionId" in value)) throw new Error("invalid active collection");
  let activeCollectionId: string | null = null;
  if (value.activeCollectionId !== null) {
    activeCollectionId = expectNonEmptyString(
      value.activeCollectionId,
      "invalid active collection",
    );
    if (!ids.has(activeCollectionId)) throw new Error("active collection not found");
  }

  return { version: 2, activeCollectionId, collections };
}

export function parseCollectionExport(text: string): ParsedCollectionExport {
  const trimmed = text.trim();
  if (trimmed.startsWith("{")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed.replace(/^\uFEFF/, ""));
    } catch {
      throw new Error("invalid collection export");
    }
    if (isRecord(parsed) && "version" in parsed) {
      if (parsed.version !== 2) throw new Error("unsupported export version");
      return validateExportV2(parsed);
    }
  }
  return { version: 1, ...parseCollection(text) };
}

export function exportedCollectionToState(collection: ExportCollection): CollectionState {
  return {
    pokemon: collection.pokemon.map((entry) => ({
      collectionId: collection.id,
      dexId: entry.dexId,
      form: entry.form,
      shiny: entry.shiny,
    })),
    cards: collection.cards.map((entry) => ({
      collectionId: collection.id,
      cardId: entry.cardId,
      variant: entry.variant,
      language: entry.language,
      condition: entry.condition,
      quantity: entry.quantity,
      dexIds: [...entry.dexIds],
      dexIdsIncomplete: entry.dexIdsIncomplete,
    })),
    wishlist: collection.wishlist.map((entry) => ({
      collectionId: collection.id,
      kind: entry.kind,
      itemKey: entry.itemKey,
    })),
  };
}

export function exportV2ToBundles(document: CollectionExportV2): CollectionBundle[] {
  return document.collections.map((collection) => ({
    collection: { id: collection.id, name: collection.name, order: collection.order },
    state: applyCardImplications(exportedCollectionToState(collection)),
  }));
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

export function legacyToCollection(
  input: LegacyConversionInput,
  meta: { id: string; name: string; order: number },
): CollectionBundle {
  if (meta.name.trim().length === 0) throw new Error("invalid collection name");

  const ownedIds = [...new Set(input.pokemon.filter(isPositiveInteger))];
  const rawKeys = [
    ...new Set(input.cards.filter((key) => typeof key === "string" && key.length > 0)),
  ];
  const parsedKeys = rawKeys
    .map((key) => {
      const separator = key.indexOf("|");
      return separator === -1
        ? { cardId: key, variant: "", explicitVariant: false }
        : {
            cardId: key.slice(0, separator),
            variant: key.slice(separator + 1),
            explicitVariant: true,
          };
    })
    .filter((entry) => entry.cardId.length > 0);

  // A bare card key and a variant key of the same card are the same thing in v2.
  const cardsWithVariant = new Set(
    parsedKeys.filter((entry) => entry.explicitVariant).map((entry) => entry.cardId),
  );
  const cards = new Map<string, CardEntry>();
  for (const parsed of parsedKeys) {
    if (!parsed.explicitVariant && cardsWithVariant.has(parsed.cardId)) continue;
    const knownDex = input.cardDex?.[parsed.cardId];
    const card: CardEntry = {
      collectionId: meta.id,
      cardId: parsed.cardId,
      variant: parsed.variant,
      language: "",
      condition: "",
      quantity: 1,
      dexIds: isPositiveInteger(knownDex) ? [knownDex] : [],
      dexIdsIncomplete: true,
    };
    cards.set(cardEntryKey(card), card);
  }

  const state = applyCardImplications({
    pokemon: ownedIds.map((dexId) => ({
      collectionId: meta.id,
      dexId,
      form: "",
      shiny: false,
    })),
    cards: [...cards.values()],
    wishlist: [],
  });

  return {
    collection: { id: meta.id, name: meta.name.trim(), order: meta.order },
    state,
  };
}
