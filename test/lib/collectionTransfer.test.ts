import { describe, expect, it } from "vitest";
import {
  buildCollectionExport,
  type CollectionBundle,
  exportV2ToBundles,
  legacyToCollection,
  parseCollectionExport,
} from "@/lib/collectionTransfer";

const bundle: CollectionBundle = {
  collection: { id: "c1", name: "Main", order: 0 },
  state: {
    pokemon: [
      { collectionId: "c1", dexId: 25, form: "", shiny: false },
      { collectionId: "c1", dexId: 6, form: "", shiny: true },
    ],
    cards: [
      {
        collectionId: "c1",
        cardId: "swsh3-136",
        variant: "reverse",
        language: "it",
        condition: "NM",
        quantity: 2,
        dexIds: [162],
        dexIdsIncomplete: false,
      },
    ],
    wishlist: [{ collectionId: "c1", kind: "card", itemKey: "card:swsh3-136" }],
  },
};

describe("v2 export/import", () => {
  it("round-trips collections, entries and the active collection", () => {
    const text = JSON.stringify(buildCollectionExport([bundle], "c1"));
    expect(parseCollectionExport(text)).toEqual({
      version: 2,
      activeCollectionId: "c1",
      collections: [
        {
          id: "c1",
          name: "Main",
          order: 0,
          pokemon: [
            { dexId: 6, form: "", shiny: true },
            { dexId: 25, form: "", shiny: false },
          ],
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
          wishlist: [{ kind: "card", itemKey: "card:swsh3-136" }],
        },
      ],
    });
  });

  it("marks base Pokémon implied by owned cards when converting v2 bundles", () => {
    const [bundle] = exportV2ToBundles({
      version: 2,
      activeCollectionId: "c1",
      collections: [
        {
          id: "c1",
          name: "Main",
          order: 0,
          pokemon: [],
          cards: [
            {
              cardId: "swsh3-136",
              variant: "",
              language: "",
              condition: "",
              quantity: 1,
              dexIds: [162],
              dexIdsIncomplete: false,
            },
          ],
          wishlist: [],
        },
      ],
    });

    expect(bundle.state.pokemon).toEqual([
      { collectionId: "c1", dexId: 162, form: "", shiny: false },
    ]);
  });

  it("accepts an empty export with no active collection", () => {
    expect(
      parseCollectionExport('{"version":2,"activeCollectionId":null,"collections":[]}'),
    ).toEqual({ version: 2, activeCollectionId: null, collections: [] });
  });

  it("rejects unsupported or malformed v2 documents", () => {
    expect(() =>
      parseCollectionExport('{"version":3,"activeCollectionId":null,"collections":[]}'),
    ).toThrow();
    expect(() => parseCollectionExport('{"version":2,"collections":[]}')).toThrow();
    expect(() =>
      parseCollectionExport('{"version":2,"activeCollectionId":"ghost","collections":[]}'),
    ).toThrow();
    expect(() =>
      parseCollectionExport('{"version":2,"activeCollectionId":null,"collections":[{"id":"c1"}]}'),
    ).toThrow();
    expect(() =>
      parseCollectionExport(
        '{"version":2,"activeCollectionId":null,"collections":[{"id":"c1","name":"A","order":0,"pokemon":[],"cards":[],"wishlist":[]},{"id":"c1","name":"B","order":1,"pokemon":[],"cards":[],"wishlist":[]}]}',
      ),
    ).toThrow();
    expect(() =>
      parseCollectionExport(
        '{"version":2,"activeCollectionId":null,"collections":[{"id":"c1","name":"A","order":0,"pokemon":[],"cards":[{"cardId":"x","variant":"","language":"","condition":"","quantity":0,"dexIds":[]}],"wishlist":[]}]}',
      ),
    ).toThrow();
    expect(() =>
      parseCollectionExport(
        '{"version":2,"activeCollectionId":null,"collections":[{"id":"c1","name":"A","order":0,"pokemon":[],"cards":[{"cardId":"x","variant":"","language":"","condition":"","quantity":1,"dexIds":[]},{"cardId":"x","variant":"","language":"","condition":"","quantity":1,"dexIds":[]}],"wishlist":[]}]}',
      ),
    ).toThrow();
    expect(() => parseCollectionExport("{broken")).toThrow();
  });
});

describe("legacy import", () => {
  it("returns v1 objects, legacy id arrays and CSV as version 1 data", () => {
    expect(parseCollectionExport('{"pokemon":[25],"cards":["swsh3-136|reverse"]}')).toEqual({
      version: 1,
      pokemon: [25],
      cards: ["swsh3-136|reverse"],
    });
    expect(parseCollectionExport("[1,2]")).toEqual({ version: 1, pokemon: [1, 2], cards: [] });
    expect(parseCollectionExport("1\n2")).toEqual({ version: 1, pokemon: [1, 2], cards: [] });
  });

  it("converts legacy cards with variant keys only and keeps only the variants", () => {
    const { collection, state } = legacyToCollection(
      {
        pokemon: [1, 6],
        cards: ["swsh3-136", "swsh3-136|reverse", "base1-4", "base1-4|holo"],
        cardDex: { "swsh3-136": 162, "base1-4": 6 },
      },
      { id: "c1", name: " Main ", order: 0 },
    );

    expect(collection).toEqual({ id: "c1", name: "Main", order: 0 });
    expect(state.cards).toHaveLength(2);
    expect(
      state.cards
        .map(({ cardId, variant, quantity, language, condition, dexIds, dexIdsIncomplete }) => ({
          cardId,
          variant,
          quantity,
          language,
          condition,
          dexIds,
          dexIdsIncomplete,
        }))
        .sort((left, right) => left.cardId.localeCompare(right.cardId)),
    ).toEqual([
      {
        cardId: "base1-4",
        variant: "holo",
        quantity: 1,
        language: "",
        condition: "",
        dexIds: [6],
        dexIdsIncomplete: true,
      },
      {
        cardId: "swsh3-136",
        variant: "reverse",
        quantity: 1,
        language: "",
        condition: "",
        dexIds: [162],
        dexIdsIncomplete: true,
      },
    ]);
    expect(state.pokemon.map((entry) => entry.dexId).sort((left, right) => left - right)).toEqual([
      1, 6, 162,
    ]);
  });

  it("keeps a bare card key as the unspecified variant and unknown dex ids as empty", () => {
    const { state } = legacyToCollection(
      { pokemon: [], cards: ["only-bare", "with-variant|"], cardDex: {} },
      { id: "c1", name: "Main", order: 0 },
    );

    expect(
      state.cards.map(({ cardId, variant, dexIds, dexIdsIncomplete }) => ({
        cardId,
        variant,
        dexIds,
        dexIdsIncomplete,
      })),
    ).toEqual([
      { cardId: "only-bare", variant: "", dexIds: [], dexIdsIncomplete: true },
      { cardId: "with-variant", variant: "", dexIds: [], dexIdsIncomplete: true },
    ]);
    expect(state.pokemon).toEqual([]);
  });

  it("marks Pokémon owned by cards even when they were not in the legacy Pokémon list", () => {
    const { state } = legacyToCollection(
      { pokemon: [25], cards: ["c1"], cardDex: { c1: 6 } },
      { id: "c1", name: "Main", order: 0 },
    );
    expect(state.pokemon.map((entry) => entry.dexId).sort((a, b) => a - b)).toEqual([6, 25]);
  });
});
