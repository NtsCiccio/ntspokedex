import {
  applyCardQuantity,
  applyPokemonOwned,
  applyWishlistEntry,
  type CardIdentity,
  type Collection,
  type CollectionState,
  emptyCollectionState,
  type PokemonEntry,
  sameCard,
  samePokemon,
  type WishlistEntry,
} from "./collectionModel";
import {
  type CollectionExportV2,
  type ExportCollection,
  exportedCollectionToState,
} from "./collectionTransfer";
import { newId } from "./utils";

export type SyncStatus = "idle" | "syncing" | "error" | "offline";

export interface SyncUser {
  id: string;
  username: string;
  role: "admin" | "member";
}

export interface SyncState {
  serverUrl: string;
  token: string | null;
  user: SyncUser | null;
  epoch: string | null;
  since: number;
  pending: SyncMutation[];
  lastSyncAt: number | null;
  lastSyncStatus: SyncStatus;
  lastError: string | null;
}

export type SyncMutation =
  | {
      id: string;
      type: "collection.upsert";
      collectionId: string;
      name: string;
      order: number;
    }
  | { id: string; type: "collection.delete"; collectionId: string }
  | {
      id: string;
      type: "pokemon.set";
      collectionId: string;
      dexId: number;
      form: string;
      shiny: boolean;
      owned: boolean;
    }
  | {
      id: string;
      type: "card.set";
      collectionId: string;
      cardId: string;
      variant: string;
      language: string;
      condition: string;
      quantity: number;
      dexIds: number[];
    }
  | {
      id: string;
      type: "wishlist.set";
      collectionId: string;
      kind: "pokemon" | "card";
      itemKey: string;
      present: boolean;
    };

export type SyncChange =
  | {
      type: "collection";
      collectionId: string;
      name: string;
      sortOrder: number;
      deletedAt: number | null;
      rev: number;
    }
  | {
      type: "pokemon";
      collectionId: string;
      dexId: number;
      form: string;
      shiny: boolean;
      deletedAt: number | null;
      rev: number;
    }
  | {
      type: "card";
      collectionId: string;
      cardId: string;
      variant: string;
      language: string;
      condition: string;
      quantity: number;
      dexIds: number[];
      deletedAt: number | null;
      rev: number;
    }
  | {
      type: "wishlist";
      collectionId: string;
      kind: "pokemon" | "card";
      itemKey: string;
      deletedAt: number | null;
      rev: number;
    };

export interface SyncResponse {
  rev: number;
  epoch: string;
  changes: SyncChange[];
  hasMore: boolean;
  nextSince: number;
}

export const SYNC_BATCH_LIMIT = 200;

export function emptySyncState(): SyncState {
  return {
    serverUrl: "",
    token: null,
    user: null,
    epoch: null,
    since: 0,
    pending: [],
    lastSyncAt: null,
    lastSyncStatus: "idle",
    lastError: null,
  };
}

export function emptyDocument(): CollectionExportV2 {
  return { version: 2, activeCollectionId: null, collections: [] };
}

function cloneCollection(collection: ExportCollection): ExportCollection {
  return {
    ...collection,
    pokemon: collection.pokemon.map((entry) => ({ ...entry })),
    cards: collection.cards.map((entry) => ({ ...entry, dexIds: [...entry.dexIds] })),
    wishlist: collection.wishlist.map((entry) => ({ ...entry })),
  };
}

function documentToMap(document: CollectionExportV2) {
  const map = new Map<string, ExportCollection>();
  for (const collection of document.collections) {
    map.set(collection.id, cloneCollection(collection));
  }
  return map;
}

function mapToDocument(
  map: Map<string, ExportCollection>,
  activeCollectionId: string | null,
): CollectionExportV2 {
  const collections = [...map.values()].sort(
    (left, right) => left.order - right.order || left.name.localeCompare(right.name),
  );
  const active = collections.some((collection) => collection.id === activeCollectionId)
    ? activeCollectionId
    : (collections[0]?.id ?? null);
  return { version: 2, activeCollectionId: active, collections };
}

function pokemonKey(entry: { dexId: number; form: string; shiny: boolean }): string {
  return JSON.stringify([entry.dexId, entry.form, entry.shiny]);
}

function cardKey(identity: CardIdentity): string {
  return JSON.stringify([identity.cardId, identity.variant, identity.language, identity.condition]);
}

function wishlistKey(entry: { kind: string; itemKey: string }): string {
  return JSON.stringify([entry.kind, entry.itemKey]);
}

function sameIntList(left: number[], right: number[]): boolean {
  if (left.length !== right.length) return false;
  const a = [...left].sort((x, y) => x - y);
  const b = [...right].sort((x, y) => x - y);
  return a.every((value, index) => value === b[index]);
}

export function diffCollectionState(
  collectionId: string,
  before: CollectionState,
  after: CollectionState,
): SyncMutation[] {
  const mutations: SyncMutation[] = [];
  const beforePokemon = new Map(before.pokemon.map((entry) => [pokemonKey(entry), entry]));
  const afterPokemon = new Map(after.pokemon.map((entry) => [pokemonKey(entry), entry]));
  for (const [key, entry] of afterPokemon) {
    if (!beforePokemon.has(key)) {
      mutations.push({
        id: newId(),
        type: "pokemon.set",
        collectionId,
        dexId: entry.dexId,
        form: entry.form,
        shiny: entry.shiny,
        owned: true,
      });
    }
  }
  for (const [key, entry] of beforePokemon) {
    if (!afterPokemon.has(key)) {
      mutations.push({
        id: newId(),
        type: "pokemon.set",
        collectionId,
        dexId: entry.dexId,
        form: entry.form,
        shiny: entry.shiny,
        owned: false,
      });
    }
  }

  const beforeCards = new Map(before.cards.map((entry) => [cardKey(entry), entry]));
  const afterCards = new Map(after.cards.map((entry) => [cardKey(entry), entry]));
  for (const [key, entry] of afterCards) {
    const previous = beforeCards.get(key);
    if (
      !previous ||
      previous.quantity !== entry.quantity ||
      !sameIntList(previous.dexIds, entry.dexIds)
    ) {
      mutations.push({
        id: newId(),
        type: "card.set",
        collectionId,
        cardId: entry.cardId,
        variant: entry.variant,
        language: entry.language,
        condition: entry.condition,
        quantity: entry.quantity,
        dexIds: [...entry.dexIds],
      });
    }
  }
  for (const [key, entry] of beforeCards) {
    if (!afterCards.has(key)) {
      mutations.push({
        id: newId(),
        type: "card.set",
        collectionId,
        cardId: entry.cardId,
        variant: entry.variant,
        language: entry.language,
        condition: entry.condition,
        quantity: 0,
        dexIds: [...entry.dexIds],
      });
    }
  }

  const beforeWishlist = new Map(before.wishlist.map((entry) => [wishlistKey(entry), entry]));
  const afterWishlist = new Map(after.wishlist.map((entry) => [wishlistKey(entry), entry]));
  for (const [key, entry] of afterWishlist) {
    if (!beforeWishlist.has(key)) {
      mutations.push({
        id: newId(),
        type: "wishlist.set",
        collectionId,
        kind: entry.kind,
        itemKey: entry.itemKey,
        present: true,
      });
    }
  }
  for (const [key, entry] of beforeWishlist) {
    if (!afterWishlist.has(key)) {
      mutations.push({
        id: newId(),
        type: "wishlist.set",
        collectionId,
        kind: entry.kind,
        itemKey: entry.itemKey,
        present: false,
      });
    }
  }
  return mutations;
}

export function upsertMutation({ id, name, order }: Collection): SyncMutation {
  return { id: newId(), type: "collection.upsert", collectionId: id, name, order };
}

export function diffDocuments(
  before: CollectionExportV2,
  after: CollectionExportV2,
): SyncMutation[] {
  const previousById = new Map(before.collections.map((item) => [item.id, item]));
  const keptIds = new Set(after.collections.map((item) => item.id));
  const mutations: SyncMutation[] = before.collections
    .filter((item) => !keptIds.has(item.id))
    .map((item) => ({ id: newId(), type: "collection.delete", collectionId: item.id }));

  for (const collection of after.collections) {
    const previous = previousById.get(collection.id);
    if (!previous || previous.name !== collection.name || previous.order !== collection.order) {
      mutations.push(upsertMutation(collection));
    }
    mutations.push(
      ...diffCollectionState(
        collection.id,
        previous ? exportedCollectionToState(previous) : emptyCollectionState(),
        exportedCollectionToState(collection),
      ),
    );
  }
  return mutations;
}

export function buildUploadMutations(document: CollectionExportV2): SyncMutation[] {
  return diffDocuments(emptyDocument(), {
    ...document,
    collections: [...document.collections].sort(
      (left, right) => left.order - right.order || left.id.localeCompare(right.id),
    ),
  });
}

export function buildOverwriteServerMutations(
  serverCollectionIds: string[],
  document: CollectionExportV2,
): SyncMutation[] {
  const mutations: SyncMutation[] = serverCollectionIds.map((collectionId) => ({
    id: newId(),
    type: "collection.delete",
    collectionId,
  }));
  mutations.push(...buildUploadMutations(document));
  return mutations;
}

export function remapLocalCollections(document: CollectionExportV2): {
  document: CollectionExportV2;
  mutations: SyncMutation[];
} {
  const idMap = new Map<string, string>();
  const remapped: CollectionExportV2 = {
    version: 2,
    activeCollectionId: null,
    collections: document.collections.map((collection) => {
      const id = newId();
      idMap.set(collection.id, id);
      return { ...cloneCollection(collection), id };
    }),
  };
  remapped.activeCollectionId = document.activeCollectionId
    ? (idMap.get(document.activeCollectionId) ?? remapped.collections[0]?.id ?? null)
    : (remapped.collections[0]?.id ?? null);
  return { document: remapped, mutations: buildUploadMutations(remapped) };
}

export function hasLocalData(document: CollectionExportV2): boolean {
  if (document.collections.length > 1) return true;
  return document.collections.some(
    (collection) =>
      collection.pokemon.length > 0 ||
      collection.cards.length > 0 ||
      collection.wishlist.length > 0,
  );
}

export function applyServerChanges(
  document: CollectionExportV2,
  changes: SyncChange[],
): CollectionExportV2 {
  const map = documentToMap(document);
  const ordered = [...changes].sort((left, right) => left.rev - right.rev);
  for (const change of ordered) {
    switch (change.type) {
      case "collection": {
        if (change.deletedAt !== null) {
          map.delete(change.collectionId);
          continue;
        }
        const existing = map.get(change.collectionId);
        if (existing) {
          existing.name = change.name;
          existing.order = change.sortOrder;
        } else {
          map.set(change.collectionId, {
            id: change.collectionId,
            name: change.name,
            order: change.sortOrder,
            pokemon: [],
            cards: [],
            wishlist: [],
          });
        }
        continue;
      }
      case "pokemon": {
        const collection = map.get(change.collectionId);
        if (!collection) continue;
        const index = collection.pokemon.findIndex((entry) => samePokemon(entry, change));
        if (change.deletedAt !== null) {
          if (index >= 0) collection.pokemon.splice(index, 1);
        } else if (index >= 0) {
          collection.pokemon[index] = {
            dexId: change.dexId,
            form: change.form,
            shiny: change.shiny,
          };
        } else {
          collection.pokemon.push({
            dexId: change.dexId,
            form: change.form,
            shiny: change.shiny,
          });
        }
        continue;
      }
      case "card": {
        const collection = map.get(change.collectionId);
        if (!collection) continue;
        const index = collection.cards.findIndex((entry) => sameCard(entry, change));
        if (change.deletedAt !== null || change.quantity <= 0) {
          if (index >= 0) collection.cards.splice(index, 1);
        } else if (index >= 0) {
          const previous = collection.cards[index];
          collection.cards[index] = {
            cardId: change.cardId,
            variant: change.variant,
            language: change.language,
            condition: change.condition,
            quantity: change.quantity,
            dexIds: [...change.dexIds],
            dexIdsIncomplete: previous.dexIdsIncomplete,
          };
        } else {
          collection.cards.push({
            cardId: change.cardId,
            variant: change.variant,
            language: change.language,
            condition: change.condition,
            quantity: change.quantity,
            dexIds: [...change.dexIds],
            dexIdsIncomplete: false,
          });
        }
        continue;
      }
      case "wishlist": {
        const collection = map.get(change.collectionId);
        if (!collection) continue;
        const index = collection.wishlist.findIndex(
          (entry) => entry.kind === change.kind && entry.itemKey === change.itemKey,
        );
        if (change.deletedAt !== null) {
          if (index >= 0) collection.wishlist.splice(index, 1);
        } else if (index < 0) {
          collection.wishlist.push({ kind: change.kind, itemKey: change.itemKey });
        }
        continue;
      }
    }
  }
  return mapToDocument(map, document.activeCollectionId);
}

export function applyPendingMutations(
  document: CollectionExportV2,
  pending: SyncMutation[],
): CollectionExportV2 {
  const map = documentToMap(document);
  let activeCollectionId = document.activeCollectionId;
  // converting per mutation would copy the whole collection every time
  const states = new Map<string, CollectionState>();
  for (const mutation of pending) {
    if (mutation.type === "collection.upsert") {
      const existing = map.get(mutation.collectionId);
      if (existing) {
        existing.name = mutation.name;
        existing.order = mutation.order;
      } else {
        map.set(mutation.collectionId, {
          id: mutation.collectionId,
          name: mutation.name,
          order: mutation.order,
          pokemon: [],
          cards: [],
          wishlist: [],
        });
      }
      if (!activeCollectionId) activeCollectionId = mutation.collectionId;
      continue;
    }
    if (mutation.type === "collection.delete") {
      map.delete(mutation.collectionId);
      states.delete(mutation.collectionId);
      if (activeCollectionId === mutation.collectionId) {
        activeCollectionId = [...map.keys()][0] ?? null;
      }
      continue;
    }
    const collection = map.get(mutation.collectionId);
    if (!collection) continue;
    const { collectionId } = mutation;
    const state = states.get(collectionId) ?? exportedCollectionToState(collection);
    states.set(
      collectionId,
      mutation.type === "pokemon.set"
        ? applyPokemonOwned(
            state,
            collectionId,
            { dexId: mutation.dexId, form: mutation.form, shiny: mutation.shiny },
            mutation.owned,
          )
        : mutation.type === "card.set"
          ? applyCardQuantity(state, collectionId, mutation, mutation.quantity)
          : applyWishlistEntry(
              state,
              collectionId,
              mutation.kind,
              mutation.itemKey,
              mutation.present,
            ),
    );
  }
  for (const [collectionId, state] of states) {
    const collection = map.get(collectionId);
    if (collection) fromState(collection, state);
  }
  return mapToDocument(map, activeCollectionId);
}

function fromState(collection: ExportCollection, state: CollectionState): void {
  collection.pokemon = state.pokemon.map((entry) => ({
    dexId: entry.dexId,
    form: entry.form,
    shiny: entry.shiny,
  }));
  collection.cards = state.cards.map((entry) => ({
    cardId: entry.cardId,
    variant: entry.variant,
    language: entry.language,
    condition: entry.condition,
    quantity: entry.quantity,
    dexIds: [...entry.dexIds],
    dexIdsIncomplete: entry.dexIdsIncomplete,
  }));
  collection.wishlist = state.wishlist.map((entry) => ({
    kind: entry.kind,
    itemKey: entry.itemKey,
  }));
}

export type { PokemonEntry, WishlistEntry };
