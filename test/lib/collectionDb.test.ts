import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  completeCardDexIds,
  createCollection,
  DATABASE_NAME,
  deleteCollection,
  getActiveCollectionId,
  getCollectionState,
  getCollections,
  migrateLegacyData,
  renameCollection,
  replaceAllData,
  setActiveCollection,
  setCardQuantity,
  setPokemonOwned,
  setWishlistEntry,
} from "@/lib/collectionDb";

async function resetDatabase() {
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DATABASE_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error ?? new Error("delete failed"));
    request.onblocked = () => reject(new Error("delete blocked"));
  });
}

beforeEach(async () => {
  vi.restoreAllMocks();
  localStorage.clear();
  await resetDatabase();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("collections", () => {
  it("creates, renames, activates and deletes collections", async () => {
    const first = await createCollection("Main", "c1");
    expect(first).toEqual({ id: "c1", name: "Main", order: 0 });
    expect(await getActiveCollectionId()).toBe("c1");

    const second = await createCollection(" Alt ", "c2");
    expect(second).toEqual({ id: "c2", name: "Alt", order: 1 });
    expect(await getActiveCollectionId()).toBe("c1");
    expect(await getCollections()).toEqual([first, second]);

    await setActiveCollection("c2");
    expect(await getActiveCollectionId()).toBe("c2");

    await renameCollection("c2", "Second");
    expect((await getCollections())[1].name).toBe("Second");

    await deleteCollection("c2");
    expect(await getCollections()).toEqual([first]);
    expect(await getActiveCollectionId()).toBe("c1");

    await deleteCollection("c1");
    expect(await getCollections()).toEqual([]);
    expect(await getActiveCollectionId()).toBeNull();
  });

  it("rejects blank names, duplicate ids and unknown active collections", async () => {
    await expect(createCollection("   ", "c1")).rejects.toThrow();
    await createCollection("Main", "c1");
    await expect(createCollection("Other", "c1")).rejects.toThrow();
    await expect(setActiveCollection("ghost")).rejects.toThrow();
    await expect(renameCollection("ghost", "Name")).rejects.toThrow();
  });
});

describe("collection state", () => {
  it("reads only its own entries, even when ids share a prefix or need escaping", async () => {
    const ids = ["c1", "c10", 'c"1', "c1,2"];
    for (const [index, id] of ids.entries()) {
      await createCollection(id, id);
      await setPokemonOwned(id, { dexId: index + 1, form: "", shiny: false }, true);
    }
    for (const [index, id] of ids.entries()) {
      const { pokemon } = await getCollectionState(id);
      expect(pokemon).toEqual([{ collectionId: id, dexId: index + 1, form: "", shiny: false }]);
    }
  });

  it("persists Pokémon, card quantities and rule 12 per collection", async () => {
    await createCollection("Main", "c1");
    await createCollection("Other", "c2");

    await setPokemonOwned("c1", { dexId: 25, form: "", shiny: false }, true);
    expect((await getCollectionState("c1")).pokemon).toEqual([
      { collectionId: "c1", dexId: 25, form: "", shiny: false },
    ]);
    expect((await getCollectionState("c2")).pokemon).toEqual([]);

    const identity = {
      cardId: "tag",
      variant: "holo",
      language: "it",
      condition: "NM",
    };
    await setCardQuantity("c1", { ...identity, dexIds: [1, 2] }, 2);
    let state = await getCollectionState("c1");
    expect(state.cards).toEqual([
      {
        collectionId: "c1",
        ...identity,
        quantity: 2,
        dexIds: [1, 2],
        dexIdsIncomplete: false,
      },
    ]);
    expect(state.pokemon.map((entry) => entry.dexId).sort()).toEqual([1, 2, 25]);

    await setCardQuantity("c1", { ...identity, dexIds: [1, 2] }, 1);
    state = await getCollectionState("c1");
    expect(state.cards[0].quantity).toBe(1);
    expect(state.pokemon.map((entry) => entry.dexId).sort()).toEqual([1, 2, 25]);

    await setCardQuantity("c1", { ...identity, dexIds: [1, 2] }, 0);
    state = await getCollectionState("c1");
    expect(state.cards).toEqual([]);
    expect(state.pokemon.map((entry) => entry.dexId)).toEqual([25]);

    await setCardQuantity("c1", { ...identity, dexIds: [2] }, 1);
    await setPokemonOwned("c1", { dexId: 2, form: "", shiny: false }, false);
    state = await getCollectionState("c1");
    expect(state.cards).toEqual([]);
    expect(state.pokemon.map((entry) => entry.dexId)).toEqual([25]);
  });

  it("completes incomplete card dex ids and applies wishlist changes", async () => {
    await createCollection("Main", "c1");
    const identity = {
      cardId: "legacy",
      variant: "",
      language: "",
      condition: "",
    };
    await setCardQuantity("c1", { ...identity, dexIds: [1], dexIdsIncomplete: true }, 1);
    await completeCardDexIds("c1", identity, [1, 2]);

    let state = await getCollectionState("c1");
    expect(state.cards[0]).toMatchObject({ dexIds: [1, 2], dexIdsIncomplete: false });
    expect(state.pokemon.map((entry) => entry.dexId).sort()).toEqual([1, 2]);

    await setWishlistEntry("c1", "pokemon", "pokemon:25", true);
    await setWishlistEntry("c1", "pokemon", "pokemon:25", true);
    await setWishlistEntry("c1", "card", "card:legacy", true);
    state = await getCollectionState("c1");
    expect(state.wishlist).toEqual([
      { collectionId: "c1", kind: "card", itemKey: "card:legacy" },
      { collectionId: "c1", kind: "pokemon", itemKey: "pokemon:25" },
    ]);

    await setWishlistEntry("c1", "pokemon", "pokemon:25", false);
    state = await getCollectionState("c1");
    expect(state.wishlist).toEqual([{ collectionId: "c1", kind: "card", itemKey: "card:legacy" }]);
  });

  it("surfaces IndexedDB write failures and keeps the previous state", async () => {
    await createCollection("Main", "c1");
    const spy = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(() => {
      throw new Error("quota exceeded");
    });

    await expect(setPokemonOwned("c1", { dexId: 1, form: "", shiny: false }, true)).rejects.toThrow(
      "quota exceeded",
    );
    spy.mockRestore();

    expect((await getCollectionState("c1")).pokemon).toEqual([]);
  });
});

describe("legacy migration", () => {
  it("migrates localStorage into the first collection, dedups variants and keeps old keys", async () => {
    localStorage.setItem("ownedPokemon", JSON.stringify([1, 6]));
    localStorage.setItem(
      "ownedCards",
      JSON.stringify(["swsh3-136", "swsh3-136|reverse", "base1-4"]),
    );
    localStorage.setItem("ownedCardDex", JSON.stringify({ "swsh3-136": 162, "base1-4": 6 }));

    expect(await migrateLegacyData("Main collection")).toBe(true);
    expect(await migrateLegacyData("Main collection")).toBe(false);

    const collections = await getCollections();
    expect(collections).toHaveLength(1);
    expect(collections[0].name).toBe("Main collection");
    expect(await getActiveCollectionId()).toBe(collections[0].id);

    const state = await getCollectionState(collections[0].id);
    expect(state.cards).toHaveLength(2);
    expect(state.cards.find((card) => card.cardId === "swsh3-136")).toMatchObject({
      variant: "reverse",
      quantity: 1,
      language: "",
      condition: "",
      dexIds: [162],
      dexIdsIncomplete: true,
    });
    expect(state.cards.find((card) => card.cardId === "base1-4")).toMatchObject({
      variant: "",
      dexIds: [6],
      dexIdsIncomplete: true,
    });
    expect(state.pokemon.map((entry) => entry.dexId).sort((a, b) => a - b)).toEqual([1, 6, 162]);

    expect(localStorage.getItem("ownedPokemon")).toBe(JSON.stringify([1, 6]));
    expect(localStorage.getItem("ownedCards")).toBe(
      JSON.stringify(["swsh3-136", "swsh3-136|reverse", "base1-4"]),
    );
    expect(localStorage.getItem("ownedCardDex")).toBe(
      JSON.stringify({ "swsh3-136": 162, "base1-4": 6 }),
    );
  });

  it("treats malformed legacy localStorage values as empty and still creates the collection", async () => {
    localStorage.setItem("ownedCards", "not json");

    expect(await migrateLegacyData("Main")).toBe(true);
    const collections = await getCollections();
    expect(collections).toHaveLength(1);
    expect(await getCollectionState(collections[0].id)).toEqual({
      pokemon: [],
      cards: [],
      wishlist: [],
    });
    expect(localStorage.getItem("ownedCards")).toBe("not json");
  });

  it("does not mark migration complete or leave partial records when writing fails", async () => {
    localStorage.setItem("ownedPokemon", JSON.stringify([25]));
    const originalPut = IDBObjectStore.prototype.put;
    let calls = 0;
    const spy = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (
      this: IDBObjectStore,
      value: unknown,
      key?: IDBValidKey,
    ) {
      calls += 1;
      if (calls === 2) throw new Error("disk full");
      return originalPut.call(this, value, key);
    });

    await expect(migrateLegacyData("Main")).rejects.toThrow("disk full");
    spy.mockRestore();

    expect(await getCollections()).toEqual([]);
    expect(await getActiveCollectionId()).toBeNull();
    expect(localStorage.getItem("ownedPokemon")).toBe(JSON.stringify([25]));

    expect(await migrateLegacyData("Main")).toBe(true);
    const collections = await getCollections();
    expect(collections).toHaveLength(1);
    expect((await getCollectionState(collections[0].id)).pokemon.map((e) => e.dexId)).toEqual([25]);
  });
});

describe("replaceAllData", () => {
  it("replaces collections, entries, wishlist and the active collection", async () => {
    await createCollection("Old", "old");
    await setPokemonOwned("old", { dexId: 1, form: "", shiny: false }, true);

    await replaceAllData({
      version: 2,
      activeCollectionId: "new-one",
      collections: [
        {
          id: "new-one",
          name: "Imported",
          order: 0,
          pokemon: [{ dexId: 25, form: "", shiny: true }],
          cards: [
            {
              cardId: "swsh3-136",
              variant: "reverse",
              language: "it",
              condition: "NM",
              quantity: 2,
              dexIds: [162],
              dexIdsIncomplete: false,
            },
          ],
          wishlist: [{ kind: "pokemon", itemKey: "pokemon:25" }],
        },
      ],
    });

    expect(await getCollections()).toEqual([{ id: "new-one", name: "Imported", order: 0 }]);
    expect(await getActiveCollectionId()).toBe("new-one");
    expect(await getCollectionState("new-one")).toEqual({
      pokemon: [
        { collectionId: "new-one", dexId: 162, form: "", shiny: false },
        { collectionId: "new-one", dexId: 25, form: "", shiny: true },
      ],
      cards: [
        {
          collectionId: "new-one",
          cardId: "swsh3-136",
          variant: "reverse",
          language: "it",
          condition: "NM",
          quantity: 2,
          dexIds: [162],
          dexIdsIncomplete: false,
        },
      ],
      wishlist: [{ collectionId: "new-one", kind: "pokemon", itemKey: "pokemon:25" }],
    });
    expect(await getCollectionState("old")).toEqual({ pokemon: [], cards: [], wishlist: [] });

    await replaceAllData({ version: 2, activeCollectionId: null, collections: [] });
    expect(await getCollections()).toEqual([]);
    expect(await getActiveCollectionId()).toBeNull();
  });
});
