import { variantKey } from "./collection";
import type { CollectionState, PokemonTarget } from "./collectionModel";

export interface CollectionView {
  ownedPokemon: Set<number>;
  ownedTargets: Set<string>;
  ownedCards: Set<string>;
  cardQuantities: Record<string, number>;
  wishlist: Set<string>;
}

export function targetKey(target: PokemonTarget): string {
  return JSON.stringify([target.dexId, target.form, target.shiny]);
}

// The legacy card UI speaks card/variant keys; this maps v2 card entries onto them.
export function collectionView(state: CollectionState): CollectionView {
  const ownedPokemon = new Set<number>();
  const ownedTargets = new Set<string>();
  for (const entry of state.pokemon) {
    const target: PokemonTarget = { dexId: entry.dexId, form: entry.form, shiny: entry.shiny };
    ownedTargets.add(targetKey(target));
    if (entry.form === "" && !entry.shiny) ownedPokemon.add(entry.dexId);
  }

  const ownedCards = new Set<string>();
  const cardQuantities: Record<string, number> = {};
  for (const entry of state.cards) {
    if (entry.quantity <= 0) continue;
    const key = entry.variant === "" ? entry.cardId : variantKey(entry.cardId, entry.variant);
    ownedCards.add(key);
    cardQuantities[key] = (cardQuantities[key] ?? 0) + entry.quantity;
  }

  return {
    ownedPokemon,
    ownedTargets,
    ownedCards,
    cardQuantities,
    wishlist: new Set(state.wishlist.map((entry) => entry.itemKey)),
  };
}
