import { describe, expect, it } from "vitest";
import type { CollectionExportV2 } from "@/lib/collectionTransfer";
import {
  applyPendingMutations,
  applyServerChanges,
  buildOverwriteServerMutations,
  buildUploadMutations,
  diffDocuments,
  emptyDocument,
  hasLocalData,
  remapLocalCollections,
  type SyncChange,
  type SyncMutation,
} from "@/lib/syncModel";

function sampleDocument(): CollectionExportV2 {
  return {
    version: 2,
    activeCollectionId: "c1",
    collections: [
      {
        id: "c1",
        name: "Main",
        order: 0,
        pokemon: [{ dexId: 1, form: "", shiny: false }],
        cards: [
          {
            cardId: "sv1-1",
            variant: "",
            language: "",
            condition: "",
            quantity: 1,
            dexIds: [1],
            dexIdsIncomplete: false,
          },
        ],
        wishlist: [{ kind: "pokemon", itemKey: "pokemon:4" }],
      },
    ],
  };
}

function change(overrides: Partial<SyncChange> & { type: SyncChange["type"]; rev: number }) {
  return overrides as SyncChange;
}

describe("sync model", () => {
  it("applies server changes and keeps active collection valid", () => {
    const added = applyServerChanges(emptyDocument(), [
      change({
        type: "collection",
        collectionId: "c1",
        name: "Server",
        sortOrder: 2,
        deletedAt: null,
        rev: 1,
      }),
      change({
        type: "collection",
        collectionId: "c2",
        name: "Second",
        sortOrder: 5,
        deletedAt: null,
        rev: 2,
      }),
      change({
        type: "pokemon",
        collectionId: "c2",
        dexId: 25,
        form: "",
        shiny: true,
        deletedAt: null,
        rev: 3,
      }),
      change({
        type: "card",
        collectionId: "c2",
        cardId: "sv1-2",
        variant: "holo",
        language: "en",
        condition: "nm",
        quantity: 2,
        dexIds: [25],
        deletedAt: null,
        rev: 4,
      }),
      change({
        type: "wishlist",
        collectionId: "c1",
        kind: "pokemon",
        itemKey: "pokemon:1",
        deletedAt: null,
        rev: 5,
      }),
    ]);
    expect(added.collections.map((item) => item.name)).toEqual(["Server", "Second"]);
    expect(added.activeCollectionId).toBe("c1");
    const c2 = added.collections.find((item) => item.id === "c2");
    expect(c2?.pokemon).toEqual([{ dexId: 25, form: "", shiny: true }]);
    expect(c2?.cards[0]).toMatchObject({ cardId: "sv1-2", quantity: 2, dexIds: [25] });

    const deleted = applyServerChanges(added, [
      change({
        type: "collection",
        collectionId: "c2",
        name: "Second",
        sortOrder: 5,
        deletedAt: 10,
        rev: 6,
      }),
      change({
        type: "pokemon",
        collectionId: "c2",
        dexId: 25,
        form: "",
        shiny: true,
        deletedAt: 11,
        rev: 7,
      }),
    ]);
    expect(deleted.collections.map((item) => item.id)).toEqual(["c1"]);
    expect(deleted.activeCollectionId).toBe("c1");

    const tombstone = applyServerChanges(deleted, [
      change({
        type: "card",
        collectionId: "c1",
        cardId: "sv1-1",
        variant: "",
        language: "",
        condition: "",
        quantity: 0,
        dexIds: [],
        deletedAt: 12,
        rev: 8,
      }),
      change({
        type: "wishlist",
        collectionId: "c1",
        kind: "pokemon",
        itemKey: "pokemon:1",
        deletedAt: 13,
        rev: 9,
      }),
    ]);
    expect(tombstone.collections[0].cards).toEqual([]);
    expect(tombstone.collections[0].wishlist).toEqual([]);
  });

  it("diffs documents into mutations for collections and rule 12 state changes", () => {
    const before = sampleDocument();
    const after: CollectionExportV2 = {
      version: 2,
      activeCollectionId: "c1",
      collections: [
        {
          ...before.collections[0],
          name: "Renamed",
          pokemon: [
            { dexId: 1, form: "", shiny: false },
            { dexId: 4, form: "", shiny: false },
          ],
          cards: [
            {
              cardId: "sv1-1",
              variant: "",
              language: "",
              condition: "",
              quantity: 3,
              dexIds: [1],
              dexIdsIncomplete: false,
            },
          ],
          wishlist: [],
        },
        {
          id: "c2",
          name: "Second",
          order: 1,
          pokemon: [],
          cards: [],
          wishlist: [],
        },
      ],
    };
    const mutations = diffDocuments(before, after);
    const types = mutations.map((mutation) => mutation.type).sort();
    expect(types).toEqual([
      "card.set",
      "collection.upsert",
      "collection.upsert",
      "pokemon.set",
      "wishlist.set",
    ]);
    expect(mutations.find((mutation) => mutation.type === "card.set")).toMatchObject({
      quantity: 3,
    });
    expect(
      mutations.find(
        (mutation) => mutation.type === "collection.upsert" && mutation.collectionId === "c1",
      ),
    ).toMatchObject({ name: "Renamed" });
    expect(mutations.find((mutation) => mutation.type === "wishlist.set")).toMatchObject({
      present: false,
    });

    const removed = diffDocuments(before, emptyDocument());
    expect(removed).toEqual([
      expect.objectContaining({ type: "collection.delete", collectionId: "c1" }),
    ]);
  });

  it("queues the entries of a collection that did not exist before", () => {
    const types = diffDocuments(emptyDocument(), sampleDocument()).map((item) => item.type);
    expect(types).toEqual(["collection.upsert", "pokemon.set", "card.set", "wishlist.set"]);
  });

  it("uploads and overwrites server collections with deterministic mutation shapes", () => {
    const document = sampleDocument();
    const upload = buildUploadMutations(document);
    expect(upload.map((mutation) => mutation.type)).toEqual([
      "collection.upsert",
      "pokemon.set",
      "card.set",
      "wishlist.set",
    ]);

    const overwrite = buildOverwriteServerMutations(["old"], document);
    expect(overwrite[0]).toMatchObject({ type: "collection.delete", collectionId: "old" });
    expect(overwrite.filter((mutation) => mutation.type === "collection.delete")).toHaveLength(1);
    expect(overwrite).toHaveLength(upload.length + 1);
  });

  it("remaps local collection ids when adding collections as separate", () => {
    const document = sampleDocument();
    const { document: remapped, mutations } = remapLocalCollections(document);
    expect(remapped.collections[0].id).not.toBe("c1");
    expect(remapped.activeCollectionId).toBe(remapped.collections[0].id);
    expect(
      mutations.every((mutation) => mutation.collectionId === remapped.collections[0].id),
    ).toBe(true);
    expect(remapped.collections[0].pokemon).toEqual(document.collections[0].pokemon);
  });

  it("overlays pending mutations on server state using client rule 12", () => {
    const server = applyServerChanges(emptyDocument(), [
      change({
        type: "collection",
        collectionId: "c1",
        name: "Main",
        sortOrder: 0,
        deletedAt: null,
        rev: 1,
      }),
      change({
        type: "pokemon",
        collectionId: "c1",
        dexId: 1,
        form: "",
        shiny: false,
        deletedAt: null,
        rev: 2,
      }),
      change({
        type: "pokemon",
        collectionId: "c1",
        dexId: 4,
        form: "",
        shiny: false,
        deletedAt: null,
        rev: 3,
      }),
    ]);
    const pending: SyncMutation[] = [
      {
        id: "m1",
        type: "pokemon.set",
        collectionId: "c1",
        dexId: 1,
        form: "",
        shiny: false,
        owned: false,
      },
      {
        id: "m2",
        type: "card.set",
        collectionId: "c1",
        cardId: "sv1-1",
        variant: "",
        language: "",
        condition: "",
        quantity: 1,
        dexIds: [1],
      },
    ];
    const merged = applyPendingMutations(server, pending);
    const collection = merged.collections[0];
    expect(collection.pokemon.map((entry) => entry.dexId).sort()).toEqual([1, 4]);
    expect(collection.cards).toHaveLength(1);

    const unpending = applyPendingMutations(merged, [
      {
        id: "m3",
        type: "card.set",
        collectionId: "c1",
        cardId: "sv1-1",
        variant: "",
        language: "",
        condition: "",
        quantity: 0,
        dexIds: [1],
      },
    ]);
    expect(unpending.collections[0].cards).toEqual([]);
    expect(unpending.collections[0].pokemon.map((entry) => entry.dexId)).toEqual([4]);
  });

  it("detects whether local data is empty", () => {
    expect(hasLocalData(emptyDocument())).toBe(false);
    const emptyCollection: CollectionExportV2 = {
      version: 2,
      activeCollectionId: "c1",
      collections: [{ id: "c1", name: "Main", order: 0, pokemon: [], cards: [], wishlist: [] }],
    };
    expect(hasLocalData(emptyCollection)).toBe(false);
    expect(hasLocalData(sampleDocument())).toBe(true);
  });
});
