import { describe, expect, it } from "vitest";
import {
  applyCardDexIds,
  applyCardImplications,
  applyCardQuantity,
  applyPokemonOwned,
  applyWishlistEntry,
  type CardIdentity,
  type CollectionState,
  emptyCollectionState,
} from "@/lib/collectionModel";

const collection = "c1";
const identity: CardIdentity = {
  cardId: "base1-4",
  variant: "",
  language: "",
  condition: "",
};

function withCard(state: CollectionState, cardId: string, dexIds: number[], quantity = 1) {
  return applyCardQuantity(state, collection, { ...identity, cardId, dexIds }, quantity);
}

describe("rule 12 — Pokémon ownership", () => {
  it("marks every Pokémon of an owned card as owned", () => {
    const state = withCard(emptyCollectionState(), "xy-1", [6, 7]);

    expect(state.pokemon.map((entry) => entry.dexId).sort()).toEqual([6, 7]);
    expect(state.cards).toEqual([
      {
        collectionId: collection,
        cardId: "xy-1",
        variant: "",
        language: "",
        condition: "",
        quantity: 1,
        dexIds: [6, 7],
        dexIdsIncomplete: false,
      },
    ]);
  });

  it("keeps a Pokémon owned while another print of it is owned, and unmarks it with the last one", () => {
    let state = withCard(emptyCollectionState(), "a", [25]);
    state = applyCardQuantity(
      state,
      collection,
      { ...identity, cardId: "b", variant: "reverse", dexIds: [25] },
      1,
    );

    state = applyCardQuantity(state, collection, { ...identity, cardId: "a", dexIds: [25] }, 0);
    expect(state.pokemon.map((entry) => entry.dexId)).toEqual([25]);
    expect(state.cards.map((entry) => entry.cardId)).toEqual(["b"]);

    state = applyCardQuantity(
      state,
      collection,
      { ...identity, cardId: "b", variant: "reverse", dexIds: [25] },
      0,
    );
    expect(state.pokemon).toEqual([]);
    expect(state.cards).toEqual([]);
  });

  it("removing a Pokémon removes its cards and cascades to other Pokémon of those cards", () => {
    let state = withCard(emptyCollectionState(), "shared", [1, 2]);
    state = withCard(state, "only-2", [2]);

    state = applyPokemonOwned(state, collection, { dexId: 1, form: "", shiny: false }, false);
    expect(state.cards.map((entry) => entry.cardId)).toEqual(["only-2"]);
    expect(state.pokemon.map((entry) => entry.dexId)).toEqual([2]);

    state = applyPokemonOwned(state, collection, { dexId: 2, form: "", shiny: false }, false);
    expect(state.cards).toEqual([]);
    expect(state.pokemon).toEqual([]);
  });

  it("unmarks another Pokémon when the removed Pokémon's shared card was its last card", () => {
    let state = withCard(emptyCollectionState(), "shared", [1, 2]);

    state = applyPokemonOwned(state, collection, { dexId: 1, form: "", shiny: false }, false);
    expect(state.cards).toEqual([]);
    expect(state.pokemon).toEqual([]);
  });

  it("leaves cards and standard ownership alone when removing a shiny or regional form", () => {
    let state = withCard(emptyCollectionState(), "card", [25]);
    state = applyPokemonOwned(state, collection, { dexId: 25, form: "alola", shiny: false }, true);
    state = applyPokemonOwned(state, collection, { dexId: 25, form: "", shiny: true }, true);
    expect(state.pokemon).toHaveLength(3);

    state = applyPokemonOwned(state, collection, { dexId: 25, form: "alola", shiny: false }, false);
    expect(state.cards).toHaveLength(1);
    expect(state.pokemon.map((entry) => `${entry.form}:${entry.shiny}`).sort()).toEqual([
      ":false",
      ":true",
    ]);
  });

  it("ignores removing an entry that is not owned and rejects invalid dex ids", () => {
    const empty = emptyCollectionState();
    expect(applyPokemonOwned(empty, collection, { dexId: 1, form: "", shiny: false }, false)).toBe(
      empty,
    );
    expect(() =>
      applyPokemonOwned(empty, collection, { dexId: 0, form: "", shiny: false }, true),
    ).toThrow();
  });
});

describe("rule 12 — cards and quantities", () => {
  it("keeps card identities separate by variant, language and condition", () => {
    let state = applyCardQuantity(
      emptyCollectionState(),
      collection,
      { ...identity, variant: "reverse", dexIds: [1] },
      2,
    );
    state = applyCardQuantity(
      state,
      collection,
      { ...identity, variant: "reverse", language: "it", dexIds: [1] },
      1,
    );
    expect(state.cards).toHaveLength(2);

    state = applyCardQuantity(
      state,
      collection,
      { ...identity, variant: "reverse", dexIds: [1] },
      0,
    );
    expect(state.cards).toHaveLength(1);
    expect(state.cards[0].language).toBe("it");
    expect(state.pokemon.map((entry) => entry.dexId)).toEqual([1]);
  });

  it("rejects invalid quantities and empty card ids", () => {
    const empty = emptyCollectionState();
    expect(() => applyCardQuantity(empty, collection, { ...identity, dexIds: [1] }, -1)).toThrow();
    expect(() => applyCardQuantity(empty, collection, { ...identity, dexIds: [1] }, 1.5)).toThrow();
    expect(() =>
      applyCardQuantity(empty, collection, { ...identity, cardId: "", dexIds: [1] }, 1),
    ).toThrow();
  });

  it("completes dex ids, clears the incomplete flag and re-applies rule 12", () => {
    let state = applyCardQuantity(
      emptyCollectionState(),
      collection,
      { ...identity, cardId: "tag", dexIds: [1], dexIdsIncomplete: true },
      1,
    );
    state = withCard(state, "other", [3]);

    state = applyCardDexIds(state, collection, { ...identity, cardId: "tag" }, [1, 2]);
    const tag = state.cards.find((entry) => entry.cardId === "tag");
    expect(tag).toMatchObject({ dexIds: [1, 2], dexIdsIncomplete: false });
    expect(state.pokemon.map((entry) => entry.dexId).sort()).toEqual([1, 2, 3]);

    state = applyCardDexIds(state, collection, { ...identity, cardId: "tag" }, [2]);
    expect(state.pokemon.map((entry) => entry.dexId).sort()).toEqual([2, 3]);
  });

  it("adds base Pokémon when re-applying card implications", () => {
    const state = applyCardImplications({
      pokemon: [],
      cards: [
        {
          collectionId: collection,
          cardId: "a",
          variant: "",
          language: "",
          condition: "",
          quantity: 1,
          dexIds: [4],
          dexIdsIncomplete: true,
        },
      ],
      wishlist: [],
    });
    expect(state.pokemon).toEqual([{ collectionId: collection, dexId: 4, form: "", shiny: false }]);
  });
});

describe("wishlist", () => {
  it("adds and removes entries idempotently", () => {
    let state = applyWishlistEntry(
      emptyCollectionState(),
      collection,
      "pokemon",
      "pokemon:25",
      true,
    );
    state = applyWishlistEntry(state, collection, "pokemon", "pokemon:25", true);
    expect(state.wishlist).toEqual([
      { collectionId: collection, kind: "pokemon", itemKey: "pokemon:25" },
    ]);

    state = applyWishlistEntry(state, collection, "pokemon", "pokemon:25", false);
    expect(state.wishlist).toEqual([]);
    expect(applyWishlistEntry(state, collection, "pokemon", "pokemon:25", false)).toBe(state);
    expect(() => applyWishlistEntry(state, collection, "card", "", true)).toThrow();
  });
});
