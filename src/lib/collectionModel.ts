export type WishlistKind = "pokemon" | "card";

export interface Collection {
  id: string;
  name: string;
  order: number;
}

export interface PokemonEntry {
  collectionId: string;
  dexId: number;
  form: string;
  shiny: boolean;
}

export interface CardIdentity {
  cardId: string;
  variant: string;
  language: string;
  condition: string;
}

export interface CardEntry extends CardIdentity {
  collectionId: string;
  quantity: number;
  dexIds: number[];
  dexIdsIncomplete: boolean;
}

export interface WishlistEntry {
  collectionId: string;
  kind: WishlistKind;
  itemKey: string;
}

export interface CollectionState {
  pokemon: PokemonEntry[];
  cards: CardEntry[];
  wishlist: WishlistEntry[];
}

export interface PokemonTarget {
  dexId: number;
  form: string;
  shiny: boolean;
}

export interface CardQuantityInput extends CardIdentity {
  dexIds: number[];
  dexIdsIncomplete?: boolean;
}

export function emptyCollectionState(): CollectionState {
  return { pokemon: [], cards: [], wishlist: [] };
}

function entryKey(parts: unknown[]): string {
  return JSON.stringify(parts);
}

export function pokemonEntryKey(entry: PokemonEntry): string {
  return entryKey([entry.collectionId, entry.dexId, entry.form, entry.shiny]);
}

export function cardEntryKey(entry: CardEntry): string {
  return entryKey([
    entry.collectionId,
    entry.cardId,
    entry.variant,
    entry.language,
    entry.condition,
  ]);
}

export function wishlistEntryKey(entry: WishlistEntry): string {
  return entryKey([entry.collectionId, entry.kind, entry.itemKey]);
}

// Compared field by field: building a key per entry made large collections quadratic in strings.
export function sameCard(left: CardIdentity, right: CardIdentity): boolean {
  return (
    left.cardId === right.cardId &&
    left.variant === right.variant &&
    left.language === right.language &&
    left.condition === right.condition
  );
}

export function samePokemon(left: PokemonTarget, right: PokemonTarget): boolean {
  return left.dexId === right.dexId && left.form === right.form && left.shiny === right.shiny;
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

function normalizeDexIds(dexIds: number[]): number[] {
  return [...new Set(dexIds.filter(isPositiveInteger))];
}

function withBasePokemon(
  pokemon: PokemonEntry[],
  collectionId: string,
  dexIds: number[],
): PokemonEntry[] {
  const additions = [...new Set(dexIds)]
    .map((dexId): PokemonEntry => ({ collectionId, dexId, form: "", shiny: false }))
    .filter(
      (entry) =>
        !pokemon.some((item) => item.collectionId === collectionId && samePokemon(item, entry)),
    );
  return additions.length === 0 ? pokemon : [...pokemon, ...additions];
}

// rule 12: a base Pokémon stays owned while at least one of its cards is owned
function unmarkWithoutCards(
  pokemon: PokemonEntry[],
  cards: CardEntry[],
  collectionId: string,
  dexIds: number[],
): PokemonEntry[] {
  const covered = new Set<number>();
  for (const card of cards) {
    if (card.collectionId !== collectionId || card.quantity <= 0) continue;
    for (const dexId of card.dexIds) covered.add(dexId);
  }
  const doomed = new Set(dexIds.filter((dexId) => !covered.has(dexId)));
  if (doomed.size === 0) return pokemon;
  return pokemon.filter(
    (entry) =>
      !(
        entry.collectionId === collectionId &&
        doomed.has(entry.dexId) &&
        entry.form === "" &&
        !entry.shiny
      ),
  );
}

export function applyPokemonOwned(
  state: CollectionState,
  collectionId: string,
  target: PokemonTarget,
  owned: boolean,
): CollectionState {
  if (!isPositiveInteger(target.dexId)) throw new Error("invalid dex id");
  const entry: PokemonEntry = { collectionId, ...target };
  const existing = state.pokemon.find(
    (item) => item.collectionId === collectionId && samePokemon(item, entry),
  );

  if (owned) {
    if (existing) return state;
    return { ...state, pokemon: [...state.pokemon, entry] };
  }
  if (!existing) return state;

  const pokemon = state.pokemon.filter((item) => item !== existing);
  // Only the standard Pokémon owns printings; shiny/forms are separate flags.
  if (target.form !== "" || target.shiny) return { ...state, pokemon };

  const removed = state.cards.filter(
    (card) => card.collectionId === collectionId && card.dexIds.includes(target.dexId),
  );
  if (removed.length === 0) return { ...state, pokemon };
  const cards = state.cards.filter((card) => !removed.includes(card));
  const affected = [...new Set(removed.flatMap((card) => card.dexIds))];
  return {
    ...state,
    cards,
    pokemon: unmarkWithoutCards(pokemon, cards, collectionId, affected),
  };
}

export function applyCardQuantity(
  state: CollectionState,
  collectionId: string,
  card: CardQuantityInput,
  quantity: number,
): CollectionState {
  if (!Number.isInteger(quantity) || quantity < 0) throw new Error("invalid card quantity");
  if (card.cardId.length === 0) throw new Error("invalid card id");

  const identity: CardIdentity = {
    cardId: card.cardId,
    variant: card.variant,
    language: card.language,
    condition: card.condition,
  };
  const existing = state.cards.find(
    (item) => item.collectionId === collectionId && sameCard(item, identity),
  );

  if (quantity === 0) {
    if (!existing) return state;
    const cards = state.cards.filter((item) => item !== existing);
    return {
      ...state,
      cards,
      pokemon: unmarkWithoutCards(state.pokemon, cards, collectionId, existing.dexIds),
    };
  }

  const dexIds = normalizeDexIds(card.dexIds);
  const next: CardEntry = {
    collectionId,
    ...identity,
    quantity,
    dexIds,
    dexIdsIncomplete: card.dexIdsIncomplete ?? existing?.dexIdsIncomplete ?? false,
  };
  let pokemon = withBasePokemon(state.pokemon, collectionId, dexIds);
  // sync re-applies its whole queue after every page, and most of it is already there
  if (
    pokemon === state.pokemon &&
    existing?.quantity === quantity &&
    existing.dexIdsIncomplete === next.dexIdsIncomplete &&
    existing.dexIds.join() === dexIds.join()
  ) {
    return state;
  }
  const cards = existing
    ? state.cards.map((item) => (item === existing ? next : item))
    : [...state.cards, next];
  if (existing) {
    const dropped = existing.dexIds.filter((dexId) => !dexIds.includes(dexId));
    if (dropped.length > 0) pokemon = unmarkWithoutCards(pokemon, cards, collectionId, dropped);
  }
  return { ...state, pokemon, cards };
}

export function applyCardDexIds(
  state: CollectionState,
  collectionId: string,
  identity: CardIdentity,
  dexIds: number[],
): CollectionState {
  const existing = state.cards.find(
    (item) => item.collectionId === collectionId && sameCard(item, identity),
  );
  if (!existing) return state;

  const normalized = normalizeDexIds(dexIds);
  const next: CardEntry = {
    ...existing,
    dexIds: normalized,
    dexIdsIncomplete: normalized.length === 0 ? existing.dexIdsIncomplete : false,
  };
  const cards = state.cards.map((item) => (item === existing ? next : item));
  let pokemon = withBasePokemon(state.pokemon, collectionId, normalized);
  const dropped = existing.dexIds.filter((dexId) => !normalized.includes(dexId));
  if (dropped.length > 0) pokemon = unmarkWithoutCards(pokemon, cards, collectionId, dropped);
  return { ...state, pokemon, cards };
}

export interface CardToggleInput {
  cardId: string;
  variant: string;
  dexIds: number[];
  dexIdsIncomplete: boolean;
}

function removeCardMatches(
  state: CollectionState,
  collectionId: string,
  matches: CardEntry[],
): CollectionState {
  let next = state;
  for (const entry of matches) {
    next = applyCardQuantity(
      next,
      collectionId,
      {
        cardId: entry.cardId,
        variant: entry.variant,
        language: entry.language,
        condition: entry.condition,
        dexIds: entry.dexIds,
        dexIdsIncomplete: entry.dexIdsIncomplete,
      },
      0,
    );
  }
  return next;
}

// The UI toggles a card or one variant across every language/condition row as one unit.
export function applyCardToggle(
  state: CollectionState,
  collectionId: string,
  card: CardToggleInput,
  scope: "card" | "variant",
): CollectionState {
  if (card.cardId.length === 0) throw new Error("invalid card id");
  const matching = state.cards.filter(
    (entry) =>
      entry.collectionId === collectionId &&
      entry.cardId === card.cardId &&
      (scope === "card" || entry.variant === card.variant),
  );
  if (matching.length > 0) return removeCardMatches(state, collectionId, matching);
  return applyCardQuantity(
    state,
    collectionId,
    {
      cardId: card.cardId,
      variant: scope === "card" ? "" : card.variant,
      language: "",
      condition: "",
      dexIds: card.dexIds,
      dexIdsIncomplete: card.dexIdsIncomplete,
    },
    1,
  );
}

export function applyCardQuantityAggregate(
  state: CollectionState,
  collectionId: string,
  card: CardToggleInput,
  quantity: number,
): CollectionState {
  if (!Number.isInteger(quantity) || quantity < 0) throw new Error("invalid card quantity");
  if (card.cardId.length === 0) throw new Error("invalid card id");
  const matching = state.cards.filter(
    (entry) =>
      entry.collectionId === collectionId &&
      entry.cardId === card.cardId &&
      entry.variant === card.variant,
  );
  const total = matching.reduce((sum, entry) => sum + entry.quantity, 0);
  if (total === quantity) return state;
  if (quantity === 0) return removeCardMatches(state, collectionId, matching);
  if (quantity > total) {
    const base = matching.find((entry) => entry.language === "" && entry.condition === "");
    const input: CardQuantityInput = base
      ? {
          cardId: base.cardId,
          variant: base.variant,
          language: base.language,
          condition: base.condition,
          dexIds: base.dexIds,
          dexIdsIncomplete: base.dexIdsIncomplete,
        }
      : {
          cardId: card.cardId,
          variant: card.variant,
          language: "",
          condition: "",
          dexIds: card.dexIds,
          dexIdsIncomplete: card.dexIdsIncomplete,
        };
    return applyCardQuantity(
      state,
      collectionId,
      input,
      base ? base.quantity + (quantity - total) : quantity - total,
    );
  }
  let next = state;
  let remaining = quantity;
  for (const entry of matching) {
    const nextQuantity = Math.min(entry.quantity, remaining);
    if (nextQuantity !== entry.quantity) {
      next = applyCardQuantity(
        next,
        collectionId,
        {
          cardId: entry.cardId,
          variant: entry.variant,
          language: entry.language,
          condition: entry.condition,
          dexIds: entry.dexIds,
          dexIdsIncomplete: entry.dexIdsIncomplete,
        },
        nextQuantity,
      );
    }
    remaining -= nextQuantity;
  }
  return next;
}

export function pokemonWishlistKey(dexId: number): string {
  return `pokemon:${dexId}`;
}

export function cardWishlistKey(identity: CardIdentity): string {
  return `card:${JSON.stringify([
    identity.cardId,
    identity.variant,
    identity.language,
    identity.condition,
  ])}`;
}

export function applyWishlistEntry(
  state: CollectionState,
  collectionId: string,
  kind: WishlistKind,
  itemKey: string,
  present: boolean,
): CollectionState {
  if (kind !== "pokemon" && kind !== "card") throw new Error("invalid wishlist kind");
  if (itemKey.length === 0) throw new Error("invalid wishlist item");
  const entry: WishlistEntry = { collectionId, kind, itemKey };
  const key = wishlistEntryKey(entry);
  const exists = state.wishlist.some((item) => wishlistEntryKey(item) === key);
  if (present) return exists ? state : { ...state, wishlist: [...state.wishlist, entry] };
  return exists
    ? { ...state, wishlist: state.wishlist.filter((item) => wishlistEntryKey(item) !== key) }
    : state;
}

// Re-applies "owned card => its Pokémon are owned"; used after migration and dex completion.
export function applyCardImplications(state: CollectionState): CollectionState {
  let pokemon = state.pokemon;
  for (const card of state.cards) {
    pokemon = withBasePokemon(pokemon, card.collectionId, card.dexIds);
  }
  return pokemon === state.pokemon ? state : { ...state, pokemon };
}
