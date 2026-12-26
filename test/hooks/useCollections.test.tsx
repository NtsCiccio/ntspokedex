import "fake-indexeddb/auto";
import { act, renderHook, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCollections } from "@/hooks/useCollections";
import { DATABASE_NAME, getCollectionState } from "@/lib/collectionDb";
import { collectionView } from "@/lib/collectionView";

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

const mockToastError = vi.mocked(toast.error);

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
  mockToastError.mockClear();
  localStorage.clear();
  await resetDatabase();
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function readyHook() {
  const hook = renderHook(() => useCollections());
  await waitFor(() => expect(hook.result.current.ready).toBe(true));
  return hook;
}

describe("useCollections", () => {
  it("migrates legacy localStorage data into the first collection and keeps old keys", async () => {
    localStorage.setItem("ownedPokemon", JSON.stringify([25]));
    localStorage.setItem("ownedCards", JSON.stringify(["swsh3-136|reverse"]));
    localStorage.setItem("ownedCardDex", JSON.stringify({ "swsh3-136": 162 }));

    const { result } = await readyHook();

    expect(result.current.loadFailed).toBe(false);
    expect(result.current.collections).toMatchObject([{ name: "Collezione principale", order: 0 }]);
    expect(result.current.activeCollectionId).toBe(result.current.collections[0].id);
    expect(result.current.state.pokemon.map((entry) => entry.dexId).sort((a, b) => a - b)).toEqual([
      25, 162,
    ]);
    expect(result.current.state.cards).toMatchObject([
      { cardId: "swsh3-136", variant: "reverse", quantity: 1, dexIds: [162] },
    ]);
    expect(localStorage.getItem("ownedPokemon")).toBe(JSON.stringify([25]));
    expect(localStorage.getItem("ownedCards")).toBe(JSON.stringify(["swsh3-136|reverse"]));
    expect(localStorage.getItem("ownedCardDex")).toBe(JSON.stringify({ "swsh3-136": 162 }));
  });

  it("creates, switches, renames and deletes collections", async () => {
    const { result } = await readyHook();
    const firstId = result.current.collections[0].id;

    await act(async () => {
      await result.current.createCollection("Seconda");
    });
    expect(result.current.collections.map((collection) => collection.name)).toEqual([
      "Collezione principale",
      "Seconda",
    ]);
    const secondId = result.current.collections.find((collection) => collection.name === "Seconda")
      ?.id as string;
    expect(result.current.activeCollectionId).toBe(secondId);

    await act(async () => {
      await result.current.selectCollection(firstId);
    });
    expect(result.current.activeCollectionId).toBe(firstId);

    await act(async () => {
      await result.current.renameCollection(secondId, "Rinominata");
    });
    expect(result.current.collections.find((collection) => collection.id === secondId)?.name).toBe(
      "Rinominata",
    );

    await act(async () => {
      await result.current.deleteCollection(firstId);
    });
    expect(result.current.collections.map((collection) => collection.id)).toEqual([secondId]);
    expect(result.current.activeCollectionId).toBe(secondId);
  });

  it("handles shiny/forms, card quantities, dex completion, wishlist and rule 12", async () => {
    const { result } = await readyHook();

    await act(async () => {
      await result.current.togglePokemon({ dexId: 25, form: "", shiny: false }, true);
      await result.current.togglePokemon({ dexId: 25, form: "", shiny: true }, true);
      await result.current.togglePokemon({ dexId: 25, form: "alola", shiny: false }, true);
    });
    const view = collectionView(result.current.state);
    expect([...view.ownedPokemon]).toEqual([25]);
    expect(view.ownedTargets.size).toBe(3);

    await act(async () => {
      await result.current.togglePokemon({ dexId: 25, form: "", shiny: true }, false);
      await result.current.togglePokemon({ dexId: 25, form: "alola", shiny: false }, false);
    });
    expect(result.current.state.pokemon).toEqual([
      { collectionId: result.current.activeCollectionId, dexId: 25, form: "", shiny: false },
    ]);

    await act(async () => {
      await result.current.toggleCard("shared", [1, 2], false);
      await result.current.setCardQuantity("shared", "", 2, [1, 2], false);
      await result.current.toggleVariant("shared", "reverse", [1, 2], false);
      await result.current.toggleCard("legacy", [7], true);
      await result.current.completeCardDex(
        { cardId: "legacy", variant: "", language: "", condition: "" },
        [7, 8],
      );
      await result.current.toggleWishlist("pokemon", "pokemon:25", true);
    });

    const legacy = result.current.state.cards.find((card) => card.cardId === "legacy");
    expect(legacy).toMatchObject({ dexIds: [7, 8], dexIdsIncomplete: false });
    expect(result.current.state.pokemon.map((entry) => entry.dexId).sort((a, b) => a - b)).toEqual([
      1, 2, 7, 8, 25,
    ]);
    expect(result.current.state.cards.find((card) => card.cardId === "shared")).toMatchObject({
      variant: "",
      quantity: 2,
    });
    expect(result.current.state.cards.filter((card) => card.cardId === "shared")).toHaveLength(2);
    expect(result.current.state.wishlist).toEqual([
      {
        collectionId: result.current.activeCollectionId,
        kind: "pokemon",
        itemKey: "pokemon:25",
      },
    ]);

    await act(async () => {
      await result.current.togglePokemon({ dexId: 1, form: "", shiny: false }, false);
    });
    expect(result.current.state.cards.map((card) => card.cardId).sort()).toEqual(["legacy"]);
    expect(result.current.state.pokemon.map((entry) => entry.dexId).sort((a, b) => a - b)).toEqual([
      7, 8, 25,
    ]);
  });

  it("toggles and adjusts imported card entries split by language and condition as one quantity", async () => {
    const { result } = await readyHook();
    const collectionId = result.current.activeCollectionId as string;
    const card = {
      cardId: "base1-4",
      variant: "reverse",
      dexIds: [6],
      dexIdsIncomplete: false,
    };

    await act(async () => {
      await result.current.replaceAll({
        version: 2,
        activeCollectionId: collectionId,
        collections: [
          {
            id: collectionId,
            name: "Principale",
            order: 0,
            pokemon: [{ dexId: 6, form: "", shiny: false }],
            cards: [
              { ...card, language: "it", condition: "NM", quantity: 2 },
              { ...card, language: "en", condition: "LP", quantity: 1 },
            ],
            wishlist: [],
          },
        ],
      });
    });
    expect(collectionView(result.current.state).cardQuantities["base1-4|reverse"]).toBe(3);

    await act(async () => {
      await result.current.setCardQuantity("base1-4", "reverse", 4, [6], false);
    });
    expect(collectionView(result.current.state).cardQuantities["base1-4|reverse"]).toBe(4);

    await act(async () => {
      await result.current.setCardQuantity("base1-4", "reverse", 2, [6], false);
    });
    expect(collectionView(result.current.state).cardQuantities["base1-4|reverse"]).toBe(2);

    await act(async () => {
      await result.current.toggleVariant("base1-4", "reverse", [6], false);
    });
    expect(result.current.state.cards).toEqual([]);
    expect(result.current.state.pokemon).toEqual([]);
  });

  it("keeps every split card row when a multi-row removal fails midway", async () => {
    const { result } = await readyHook();
    const collectionId = result.current.activeCollectionId as string;
    const card = {
      cardId: "base1-4",
      variant: "reverse",
      dexIds: [6],
      dexIdsIncomplete: false,
    };

    await act(async () => {
      await result.current.replaceAll({
        version: 2,
        activeCollectionId: collectionId,
        collections: [
          {
            id: collectionId,
            name: "Principale",
            order: 0,
            pokemon: [],
            cards: [
              { ...card, language: "it", condition: "NM", quantity: 2 },
              { ...card, language: "en", condition: "LP", quantity: 1 },
            ],
            wishlist: [],
          },
        ],
      });
    });

    vi.spyOn(console, "error").mockImplementation(() => {});
    const originalDelete = IDBObjectStore.prototype.delete;
    let deletes = 0;
    const spy = vi.spyOn(IDBObjectStore.prototype, "delete").mockImplementation(function (
      this: IDBObjectStore,
      query: IDBValidKey | IDBKeyRange,
    ) {
      deletes += 1;
      if (deletes === 3) throw new Error("disk full");
      return originalDelete.call(this, query);
    });

    let saved = true;
    await act(async () => {
      saved = await result.current.toggleVariant("base1-4", "reverse", [6], false);
    });
    spy.mockRestore();

    expect(saved).toBe(false);
    expect(mockToastError).toHaveBeenCalledWith("Impossibile salvare i dati");
    expect(collectionView(result.current.state).cardQuantities["base1-4|reverse"]).toBe(3);
    const stored = await getCollectionState(collectionId);
    expect(stored.cards).toHaveLength(2);
    expect(stored.pokemon.map((entry) => entry.dexId)).toEqual([6]);
  });

  it("shows a toast and keeps the old state when IndexedDB writes fail", async () => {
    const { result } = await readyHook();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const spy = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(() => {
      throw new Error("quota exceeded");
    });

    let saved = true;
    await act(async () => {
      saved = await result.current.togglePokemon({ dexId: 1, form: "", shiny: false }, true);
    });
    spy.mockRestore();

    expect(saved).toBe(false);
    expect(mockToastError).toHaveBeenCalledWith("Impossibile salvare i dati");
    expect(result.current.state.pokemon).toEqual([]);
  });
});
