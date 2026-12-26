import { describe, expect, it } from "vitest";
import { collectionView, targetKey } from "@/lib/collectionView";

describe("collectionView", () => {
  it("maps base Pokémon separately from shiny and regional targets", () => {
    const view = collectionView({
      pokemon: [
        { collectionId: "c1", dexId: 25, form: "", shiny: false },
        { collectionId: "c1", dexId: 25, form: "", shiny: true },
        { collectionId: "c1", dexId: 25, form: "alola", shiny: false },
      ],
      cards: [],
      wishlist: [],
    });

    expect([...view.ownedPokemon]).toEqual([25]);
    expect(view.ownedTargets.size).toBe(3);
    expect(view.ownedTargets.has(targetKey({ dexId: 25, form: "alola", shiny: false }))).toBe(true);
  });

  it("maps card quantities to card and variant keys and sums duplicates", () => {
    const view = collectionView({
      pokemon: [],
      cards: [
        {
          collectionId: "c1",
          cardId: "a",
          variant: "",
          language: "",
          condition: "NM",
          quantity: 2,
          dexIds: [1],
          dexIdsIncomplete: false,
        },
        {
          collectionId: "c1",
          cardId: "a",
          variant: "",
          language: "it",
          condition: "NM",
          quantity: 1,
          dexIds: [1],
          dexIdsIncomplete: false,
        },
        {
          collectionId: "c1",
          cardId: "a",
          variant: "reverse",
          language: "",
          condition: "",
          quantity: 1,
          dexIds: [1],
          dexIdsIncomplete: false,
        },
        {
          collectionId: "c1",
          cardId: "b",
          variant: "",
          language: "",
          condition: "",
          quantity: 0,
          dexIds: [2],
          dexIdsIncomplete: false,
        },
      ],
      wishlist: [{ collectionId: "c1", kind: "pokemon", itemKey: "pokemon:25" }],
    });

    expect([...view.ownedCards].sort()).toEqual(["a", "a|reverse"]);
    expect(view.cardQuantities).toEqual({ a: 3, "a|reverse": 1 });
    expect(view.wishlist.has("pokemon:25")).toBe(true);
  });
});
