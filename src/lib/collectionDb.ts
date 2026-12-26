import { parseCardDex, parseOwnedCards, parseOwnedIds } from "./collection";
import {
  applyCardDexIds,
  applyCardQuantity,
  applyCardQuantityAggregate,
  applyCardToggle,
  applyPokemonOwned,
  applyWishlistEntry,
  type CardIdentity,
  type CardQuantityInput,
  type CardToggleInput,
  type Collection,
  type CollectionState,
  cardEntryKey,
  type PokemonTarget,
  pokemonEntryKey,
  type WishlistKind,
  wishlistEntryKey,
} from "./collectionModel";
import {
  buildCollectionExport,
  type CollectionExportV2,
  exportV2ToBundles,
  legacyToCollection,
} from "./collectionTransfer";
import { readStored } from "./storage";
import {
  diffCollectionState,
  diffDocuments,
  emptySyncState,
  type SyncMutation,
  type SyncState,
} from "./syncModel";

export const DATABASE_NAME = "ntspokedex";
// v3 adds the offline cache store; older databases upgrade in place.
const DATABASE_VERSION = 3;
const MIGRATION_SETTING = "legacyMigrationV1";
const ACTIVE_COLLECTION_SETTING = "activeCollectionId";
const SYNC_STATE_SETTING = "syncState";

type StoreName = "collections" | "pokemon" | "cards" | "wishlist" | "settings" | "cache";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    } catch (error) {
      reject(error);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("collections")) {
        db.createObjectStore("collections", { keyPath: "id" });
      }
      for (const name of ["pokemon", "cards", "wishlist", "settings", "cache"] as const) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("failed to open local database"));
    request.onblocked = () => reject(new Error("local database upgrade blocked"));
  });
}

async function readStore<T>(storeName: StoreName): Promise<T[]> {
  const db = await openDatabase();
  try {
    return await new Promise<T[]>((resolve, reject) => {
      const tx = db.transaction(storeName, "readonly");
      const request = tx.objectStore(storeName).getAll();
      request.onsuccess = () => resolve(request.result as T[]);
      request.onerror = () => reject(request.error ?? new Error(`failed to read ${storeName}`));
    });
  } finally {
    db.close();
  }
}

async function readSetting<T>(key: string): Promise<T | undefined> {
  const db = await openDatabase();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction("settings", "readonly");
      const request = tx.objectStore("settings").get(key);
      request.onsuccess = () => resolve(request.result as T | undefined);
      request.onerror = () => reject(request.error ?? new Error("failed to read settings"));
    });
  } finally {
    db.close();
  }
}

async function writeTransaction(
  storeNames: StoreName[],
  run: (stores: Record<StoreName, IDBObjectStore>) => void,
): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeNames, "readwrite");
      const stores = {} as Record<StoreName, IDBObjectStore>;
      for (const name of storeNames) stores[name] = tx.objectStore(name);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("local database write failed"));
      tx.onabort = () => reject(tx.error ?? new Error("local database write aborted"));
      try {
        run(stores);
      } catch (error) {
        try {
          tx.abort();
        } catch {
          // transaction already finished
        }
        reject(error);
      }
    });
  } finally {
    db.close();
  }
}

function applyDiff<T>(
  store: IDBObjectStore,
  before: T[],
  after: T[],
  keyOf: (value: T) => string,
): void {
  const beforeByKey = new Map(before.map((value) => [keyOf(value), value]));
  const afterByKey = new Map(after.map((value) => [keyOf(value), value]));
  for (const key of beforeByKey.keys()) {
    if (!afterByKey.has(key)) store.delete(key);
  }
  for (const [key, value] of afterByKey) {
    const previous = beforeByKey.get(key);
    if (!previous || JSON.stringify(previous) !== JSON.stringify(value)) {
      store.put(value, key);
    }
  }
}

async function persistStateDiff(
  before: CollectionState,
  after: CollectionState,
  nextSync: SyncState | null = null,
): Promise<void> {
  const stores: StoreName[] = ["pokemon", "cards", "wishlist"];
  if (nextSync) stores.push("settings");
  await writeTransaction(stores, (tx) => {
    applyDiff(tx.pokemon, before.pokemon, after.pokemon, pokemonEntryKey);
    applyDiff(tx.cards, before.cards, after.cards, cardEntryKey);
    applyDiff(tx.wishlist, before.wishlist, after.wishlist, wishlistEntryKey);
    if (nextSync) tx.settings.put(nextSync, SYNC_STATE_SETTING);
  });
}

async function readTrackedSyncState(): Promise<SyncState | null> {
  const stored = await readSetting<SyncState>(SYNC_STATE_SETTING);
  if (!stored?.token || !stored.user) return null;
  return { ...emptySyncState(), ...stored };
}

async function syncStateAfterMutations(mutations: SyncMutation[]): Promise<SyncState | null> {
  if (mutations.length === 0) return null;
  const tracked = await readTrackedSyncState();
  if (!tracked) return null;
  return { ...tracked, pending: [...tracked.pending, ...mutations] };
}

async function persistMutation(
  collectionId: string,
  before: CollectionState,
  after: CollectionState,
): Promise<void> {
  const mutations = diffCollectionState(collectionId, before, after);
  const nextSync = await syncStateAfterMutations(mutations);
  await persistStateDiff(before, after, nextSync);
}

export async function getSyncState(): Promise<SyncState> {
  const stored = await readSetting<SyncState>(SYNC_STATE_SETTING);
  return stored ? { ...emptySyncState(), ...stored } : emptySyncState();
}

export async function saveSyncState(state: SyncState): Promise<void> {
  await writeTransaction(["settings"], (stores) => {
    stores.settings.put(state, SYNC_STATE_SETTING);
  });
}

export async function clearPendingMutations(ids: string[]): Promise<SyncState> {
  const drop = new Set(ids);
  const current = await getSyncState();
  const next = { ...current, pending: current.pending.filter((item) => !drop.has(item.id)) };
  await saveSyncState(next);
  return next;
}

export async function getCollectionDocument(): Promise<CollectionExportV2> {
  const list = await getCollections();
  const bundles = await Promise.all(
    list.map(async (collection) => ({
      collection,
      state: await getCollectionState(collection.id),
    })),
  );
  return buildCollectionExport(bundles, await getActiveCollectionId());
}

function cleanCollectionName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length === 0) throw new Error("invalid collection name");
  return trimmed;
}

export async function readCacheEntry<T>(key: string): Promise<T | undefined> {
  const db = await openDatabase();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction("cache", "readonly");
      const request = tx.objectStore("cache").get(key);
      request.onsuccess = () => resolve(request.result as T | undefined);
      request.onerror = () => reject(request.error ?? new Error("failed to read cache"));
    });
  } finally {
    db.close();
  }
}

export async function writeCacheEntry(key: string, value: unknown): Promise<void> {
  await writeTransaction(["cache"], (stores) => {
    stores.cache.put(value, key);
  });
}

export async function getCollections(): Promise<Collection[]> {
  const collections = await readStore<Collection>("collections");
  return collections.sort(
    (left, right) => left.order - right.order || left.name.localeCompare(right.name),
  );
}

export async function getActiveCollectionId(): Promise<string | null> {
  const active = await readSetting<string | null>(ACTIVE_COLLECTION_SETTING);
  return active ?? null;
}

export async function setActiveCollection(collectionId: string): Promise<void> {
  const collections = await getCollections();
  if (!collections.some((collection) => collection.id === collectionId)) {
    throw new Error("collection not found");
  }
  await writeTransaction(["settings"], (stores) => {
    stores.settings.put(collectionId, ACTIVE_COLLECTION_SETTING);
  });
}

export async function createCollection(
  name: string,
  id: string = crypto.randomUUID(),
): Promise<Collection> {
  const cleanName = cleanCollectionName(name);
  if (id.length === 0) throw new Error("invalid collection id");
  const collections = await getCollections();
  if (collections.some((collection) => collection.id === id)) {
    throw new Error("collection already exists");
  }
  const active = await getActiveCollectionId();
  const order =
    collections.reduce((highest, collection) => Math.max(highest, collection.order), -1) + 1;
  const collection: Collection = { id, name: cleanName, order };
  const tracked = await readTrackedSyncState();
  const nextSync = tracked
    ? {
        ...tracked,
        pending: [
          ...tracked.pending,
          {
            id: crypto.randomUUID(),
            type: "collection.upsert" as const,
            collectionId: collection.id,
            name: collection.name,
            order: collection.order,
          },
        ],
      }
    : null;
  await writeTransaction(["collections", "settings"], (stores) => {
    stores.collections.put(collection);
    if (!active) stores.settings.put(collection.id, ACTIVE_COLLECTION_SETTING);
    if (nextSync) stores.settings.put(nextSync, SYNC_STATE_SETTING);
  });
  return collection;
}

export async function renameCollection(collectionId: string, name: string): Promise<void> {
  const cleanName = cleanCollectionName(name);
  const collections = await getCollections();
  const existing = collections.find((collection) => collection.id === collectionId);
  if (!existing) throw new Error("collection not found");
  const updated: Collection = { ...existing, name: cleanName };
  const tracked = await readTrackedSyncState();
  const nextSync = tracked
    ? {
        ...tracked,
        pending: [
          ...tracked.pending,
          {
            id: crypto.randomUUID(),
            type: "collection.upsert" as const,
            collectionId: updated.id,
            name: updated.name,
            order: updated.order,
          },
        ],
      }
    : null;
  const stores: StoreName[] = nextSync ? ["collections", "settings"] : ["collections"];
  await writeTransaction(stores, (tx) => {
    tx.collections.put(updated);
    if (nextSync) tx.settings.put(nextSync, SYNC_STATE_SETTING);
  });
}

export async function deleteCollection(collectionId: string): Promise<void> {
  const collections = await getCollections();
  if (!collections.some((collection) => collection.id === collectionId)) return;
  const state = await getCollectionState(collectionId);
  const remaining = collections.filter((collection) => collection.id !== collectionId);
  const active = await getActiveCollectionId();
  const tracked = await readTrackedSyncState();
  const nextSync = tracked
    ? {
        ...tracked,
        pending: [
          ...tracked.pending,
          {
            id: crypto.randomUUID(),
            type: "collection.delete" as const,
            collectionId,
          },
        ],
      }
    : null;
  await writeTransaction(["collections", "pokemon", "cards", "wishlist", "settings"], (stores) => {
    stores.collections.delete(collectionId);
    for (const entry of state.pokemon) stores.pokemon.delete(pokemonEntryKey(entry));
    for (const entry of state.cards) stores.cards.delete(cardEntryKey(entry));
    for (const entry of state.wishlist) stores.wishlist.delete(wishlistEntryKey(entry));
    if (active === collectionId) {
      const nextActive = remaining[0]?.id;
      if (nextActive) stores.settings.put(nextActive, ACTIVE_COLLECTION_SETTING);
      else stores.settings.delete(ACTIVE_COLLECTION_SETTING);
    }
    if (nextSync) stores.settings.put(nextSync, SYNC_STATE_SETTING);
  });
}

export async function getCollectionState(collectionId: string): Promise<CollectionState> {
  const [pokemon, cards, wishlist] = await Promise.all([
    readStore<CollectionState["pokemon"][number]>("pokemon"),
    readStore<CollectionState["cards"][number]>("cards"),
    readStore<CollectionState["wishlist"][number]>("wishlist"),
  ]);
  return {
    pokemon: pokemon.filter((entry) => entry.collectionId === collectionId),
    cards: cards.filter((entry) => entry.collectionId === collectionId),
    wishlist: wishlist.filter((entry) => entry.collectionId === collectionId),
  };
}

export async function setPokemonOwned(
  collectionId: string,
  target: PokemonTarget,
  owned: boolean,
): Promise<void> {
  const before = await getCollectionState(collectionId);
  const after = applyPokemonOwned(before, collectionId, target, owned);
  if (after === before) return;
  await persistMutation(collectionId, before, after);
}

export async function setPokemonOwnedMany(
  collectionId: string,
  targets: PokemonTarget[],
  owned: boolean,
): Promise<void> {
  const before = await getCollectionState(collectionId);
  let after = before;
  for (const target of targets) {
    after = applyPokemonOwned(after, collectionId, target, owned);
  }
  if (after === before) return;
  await persistMutation(collectionId, before, after);
}

export async function setCardQuantity(
  collectionId: string,
  card: CardQuantityInput,
  quantity: number,
): Promise<void> {
  const before = await getCollectionState(collectionId);
  const after = applyCardQuantity(before, collectionId, card, quantity);
  if (after === before) return;
  await persistMutation(collectionId, before, after);
}

export async function toggleCardPresence(
  collectionId: string,
  card: CardToggleInput,
  scope: "card" | "variant",
): Promise<void> {
  const before = await getCollectionState(collectionId);
  const after = applyCardToggle(before, collectionId, card, scope);
  if (after === before) return;
  await persistMutation(collectionId, before, after);
}

export async function setCardQuantityTotal(
  collectionId: string,
  card: CardToggleInput,
  quantity: number,
): Promise<void> {
  const before = await getCollectionState(collectionId);
  const after = applyCardQuantityAggregate(before, collectionId, card, quantity);
  if (after === before) return;
  await persistMutation(collectionId, before, after);
}

export async function completeCardDexIds(
  collectionId: string,
  identity: CardIdentity,
  dexIds: number[],
): Promise<void> {
  const before = await getCollectionState(collectionId);
  const after = applyCardDexIds(before, collectionId, identity, dexIds);
  if (after === before) return;
  await persistMutation(collectionId, before, after);
}

export async function setWishlistEntry(
  collectionId: string,
  kind: WishlistKind,
  itemKey: string,
  present: boolean,
): Promise<void> {
  const before = await getCollectionState(collectionId);
  const after = applyWishlistEntry(before, collectionId, kind, itemKey, present);
  if (after === before) return;
  await persistMutation(collectionId, before, after);
}

export async function replaceAllData(
  document: CollectionExportV2,
  options: { track?: boolean } = {},
): Promise<void> {
  const bundles = exportV2ToBundles(document);
  const before = options.track === false ? null : await getCollectionDocument();
  const nextSync =
    before && options.track !== false
      ? await syncStateAfterMutations(diffDocuments(before, document))
      : null;
  await writeTransaction(["collections", "pokemon", "cards", "wishlist", "settings"], (stores) => {
    stores.collections.clear();
    stores.pokemon.clear();
    stores.cards.clear();
    stores.wishlist.clear();
    for (const { collection, state } of bundles) {
      stores.collections.put(collection);
      for (const entry of state.pokemon) {
        stores.pokemon.put(entry, pokemonEntryKey(entry));
      }
      for (const entry of state.cards) stores.cards.put(entry, cardEntryKey(entry));
      for (const entry of state.wishlist) {
        stores.wishlist.put(entry, wishlistEntryKey(entry));
      }
    }
    if (document.activeCollectionId === null) {
      stores.settings.delete(ACTIVE_COLLECTION_SETTING);
    } else {
      stores.settings.put(document.activeCollectionId, ACTIVE_COLLECTION_SETTING);
    }
    if (nextSync) stores.settings.put(nextSync, SYNC_STATE_SETTING);
  });
}

export async function migrateLegacyData(collectionName: string): Promise<boolean> {
  if (await readSetting<boolean>(MIGRATION_SETTING)) return false;

  const pokemon = readStored("ownedPokemon", parseOwnedIds, []);
  const cards = readStored("ownedCards", parseOwnedCards, []);
  const cardDex = readStored("ownedCardDex", parseCardDex, {});
  const existing = await getCollections();
  const active = await getActiveCollectionId();
  const order =
    existing.reduce((highest, collection) => Math.max(highest, collection.order), -1) + 1;
  const { collection, state } = legacyToCollection(
    { pokemon, cards, cardDex },
    { id: crypto.randomUUID(), name: cleanCollectionName(collectionName), order },
  );

  await writeTransaction(["collections", "pokemon", "cards", "wishlist", "settings"], (stores) => {
    stores.collections.put(collection);
    for (const entry of state.pokemon) stores.pokemon.put(entry, pokemonEntryKey(entry));
    for (const entry of state.cards) stores.cards.put(entry, cardEntryKey(entry));
    for (const entry of state.wishlist) {
      stores.wishlist.put(entry, wishlistEntryKey(entry));
    }
    stores.settings.put(true, MIGRATION_SETTING);
    if (!active) stores.settings.put(collection.id, ACTIVE_COLLECTION_SETTING);
  });
  return true;
}
