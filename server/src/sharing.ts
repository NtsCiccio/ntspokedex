import { and, asc, eq, isNull } from "drizzle-orm";
import type { AppDb } from "./db/client.js";
import {
  cardEntries,
  collectionShares,
  collections,
  pokemonEntries,
  user,
  wishlistEntries,
} from "./db/schema.js";
import { ApiError } from "./errors.js";

export interface MemberInfo {
  id: string;
  username: string;
  displayUsername: string;
  name: string;
}

export interface ShareInfo extends MemberInfo {
  userId: string;
  createdAt: Date;
}

export interface SharedCollectionSummary {
  id: string;
  name: string;
  sortOrder: number;
  owner: MemberInfo;
  sharedAt: Date;
  updatedAt: Date;
}

export interface SharedCollectionContents {
  id: string;
  name: string;
  owner: MemberInfo;
  updatedAt: Date;
  pokemon: { dexId: number; form: string; shiny: boolean }[];
  cards: {
    cardId: string;
    variant: string;
    language: string;
    condition: string;
    quantity: number;
    dexIds: number[];
  }[];
  wishlist: { kind: "pokemon" | "card"; itemKey: string }[];
}

export interface PokemonCompareEntry {
  dexId: number;
  form: string;
  shiny: boolean;
}

export interface CardCompareEntry {
  cardId: string;
  variant: string;
  mine: number;
  other: number;
  mineDuplicate: boolean;
  otherDuplicate: boolean;
}

export interface CompareResult {
  mine: { id: string; name: string };
  other: { id: string; name: string; owner: MemberInfo; shared: boolean };
  pokemon: {
    missing: PokemonCompareEntry[];
    extra: PokemonCompareEntry[];
    common: PokemonCompareEntry[];
  };
  cards: {
    missing: CardCompareEntry[];
    extra: CardCompareEntry[];
    common: CardCompareEntry[];
  };
}

function memberInfo(row: {
  id: string;
  username: string | null;
  displayUsername: string | null;
  name: string;
}): MemberInfo {
  return {
    id: row.id,
    username: row.username ?? row.name,
    displayUsername: row.displayUsername ?? row.username ?? row.name,
    name: row.name,
  };
}

export function listMembers(db: AppDb, currentUserId: string): MemberInfo[] {
  return db
    .select({
      id: user.id,
      username: user.username,
      displayUsername: user.displayUsername,
      name: user.name,
    })
    .from(user)
    .where(and(eq(user.disabled, false)))
    .orderBy(asc(user.username))
    .all()
    .filter((row) => row.id !== currentUserId)
    .map(memberInfo);
}

function requireOwnedActiveCollection(db: AppDb, ownerId: string, collectionId: string) {
  const row = db
    .select()
    .from(collections)
    .where(
      and(
        eq(collections.id, collectionId),
        eq(collections.userId, ownerId),
        isNull(collections.deletedAt),
      ),
    )
    .get();
  if (!row) throw new ApiError(404, "collection_not_found", "Collection not found");
  return row;
}

function requireActiveUser(db: AppDb, userId: string) {
  const row = db
    .select()
    .from(user)
    .where(and(eq(user.id, userId), eq(user.disabled, false)))
    .get();
  if (!row) throw new ApiError(404, "user_not_found", "User not found");
  return row;
}

export function listCollectionShares(
  db: AppDb,
  ownerId: string,
  collectionId: string,
): ShareInfo[] {
  requireOwnedActiveCollection(db, ownerId, collectionId);
  return db
    .select({
      userId: collectionShares.userId,
      createdAt: collectionShares.createdAt,
      id: user.id,
      username: user.username,
      displayUsername: user.displayUsername,
      name: user.name,
    })
    .from(collectionShares)
    .innerJoin(user, eq(collectionShares.userId, user.id))
    .where(eq(collectionShares.collectionId, collectionId))
    .orderBy(asc(user.username))
    .all()
    .map((row) => ({ ...memberInfo(row), userId: row.userId, createdAt: row.createdAt }));
}

export function shareCollection(
  db: AppDb,
  ownerId: string,
  collectionId: string,
  targetUserId: string,
): ShareInfo {
  requireOwnedActiveCollection(db, ownerId, collectionId);
  if (targetUserId === ownerId) {
    throw new ApiError(400, "cannot_share_self", "You cannot share a collection with yourself");
  }
  const target = requireActiveUser(db, targetUserId);
  const existing = db
    .select()
    .from(collectionShares)
    .where(
      and(
        eq(collectionShares.collectionId, collectionId),
        eq(collectionShares.userId, targetUserId),
      ),
    )
    .get();
  const createdAt = existing?.createdAt ?? new Date();
  if (!existing) {
    db.insert(collectionShares).values({ collectionId, userId: targetUserId, createdAt }).run();
  }
  return {
    ...memberInfo(target),
    userId: target.id,
    createdAt,
  };
}

export function revokeCollectionShare(
  db: AppDb,
  ownerId: string,
  collectionId: string,
  targetUserId: string,
): void {
  requireOwnedActiveCollection(db, ownerId, collectionId);
  const result = db
    .delete(collectionShares)
    .where(
      and(
        eq(collectionShares.collectionId, collectionId),
        eq(collectionShares.userId, targetUserId),
      ),
    )
    .run();
  if (result.changes === 0) throw new ApiError(404, "share_not_found", "Share not found");
}

export function listSharedCollections(db: AppDb, viewerId: string): SharedCollectionSummary[] {
  return db
    .select({
      id: collections.id,
      name: collections.name,
      sortOrder: collections.sortOrder,
      updatedAt: collections.updatedAt,
      sharedAt: collectionShares.createdAt,
      ownerId: user.id,
      ownerUsername: user.username,
      ownerDisplayUsername: user.displayUsername,
      ownerName: user.name,
    })
    .from(collectionShares)
    .innerJoin(collections, eq(collectionShares.collectionId, collections.id))
    .innerJoin(user, eq(collections.userId, user.id))
    .where(and(eq(collectionShares.userId, viewerId), isNull(collections.deletedAt)))
    .orderBy(asc(user.username), asc(collections.name))
    .all()
    .map((row) => ({
      id: row.id,
      name: row.name,
      sortOrder: row.sortOrder,
      updatedAt: row.updatedAt,
      sharedAt: row.sharedAt,
      owner: memberInfo({
        id: row.ownerId,
        username: row.ownerUsername,
        displayUsername: row.ownerDisplayUsername,
        name: row.ownerName,
      }),
    }));
}

function findAccessibleCollection(db: AppDb, viewerId: string, collectionId: string) {
  const row = db
    .select({
      collection: collections,
      ownerId: user.id,
      ownerUsername: user.username,
      ownerDisplayUsername: user.displayUsername,
      ownerName: user.name,
    })
    .from(collections)
    .innerJoin(user, eq(collections.userId, user.id))
    .where(and(eq(collections.id, collectionId), isNull(collections.deletedAt)))
    .get();
  if (!row) throw new ApiError(404, "collection_not_found", "Collection not found");
  if (row.collection.userId !== viewerId) {
    const share = db
      .select()
      .from(collectionShares)
      .where(
        and(eq(collectionShares.collectionId, collectionId), eq(collectionShares.userId, viewerId)),
      )
      .get();
    if (!share) throw new ApiError(404, "collection_not_found", "Collection not found");
  }
  return row;
}

function readCollectionEntries(db: AppDb, collectionId: string) {
  const pokemon = db
    .select({
      dexId: pokemonEntries.dexId,
      form: pokemonEntries.form,
      shiny: pokemonEntries.shiny,
    })
    .from(pokemonEntries)
    .where(and(eq(pokemonEntries.collectionId, collectionId), isNull(pokemonEntries.deletedAt)))
    .orderBy(asc(pokemonEntries.dexId), asc(pokemonEntries.form), asc(pokemonEntries.shiny))
    .all();
  const cards = db
    .select({
      cardId: cardEntries.cardId,
      variant: cardEntries.variant,
      language: cardEntries.language,
      condition: cardEntries.condition,
      quantity: cardEntries.quantity,
      dexIds: cardEntries.dexIds,
    })
    .from(cardEntries)
    .where(and(eq(cardEntries.collectionId, collectionId), isNull(cardEntries.deletedAt)))
    .orderBy(asc(cardEntries.cardId), asc(cardEntries.variant))
    .all();
  return { pokemon, cards };
}

export function getSharedCollection(
  db: AppDb,
  viewerId: string,
  collectionId: string,
): SharedCollectionContents {
  const row = db
    .select({
      collection: collections,
      ownerId: user.id,
      ownerUsername: user.username,
      ownerDisplayUsername: user.displayUsername,
      ownerName: user.name,
    })
    .from(collectionShares)
    .innerJoin(collections, eq(collectionShares.collectionId, collections.id))
    .innerJoin(user, eq(collections.userId, user.id))
    .where(
      and(
        eq(collectionShares.collectionId, collectionId),
        eq(collectionShares.userId, viewerId),
        isNull(collections.deletedAt),
      ),
    )
    .get();
  if (!row) throw new ApiError(404, "collection_not_found", "Collection not found");
  const entries = readCollectionEntries(db, collectionId);
  const wishlist = db
    .select({ kind: wishlistEntries.kind, itemKey: wishlistEntries.itemKey })
    .from(wishlistEntries)
    .where(and(eq(wishlistEntries.collectionId, collectionId), isNull(wishlistEntries.deletedAt)))
    .orderBy(asc(wishlistEntries.kind), asc(wishlistEntries.itemKey))
    .all();
  return {
    id: row.collection.id,
    name: row.collection.name,
    owner: memberInfo({
      id: row.ownerId,
      username: row.ownerUsername,
      displayUsername: row.ownerDisplayUsername,
      name: row.ownerName,
    }),
    updatedAt: row.collection.updatedAt,
    pokemon: entries.pokemon,
    cards: entries.cards.map((card) => ({
      ...card,
      dexIds: JSON.parse(card.dexIds) as number[],
    })),
    wishlist,
  };
}

function pokemonKey(entry: PokemonCompareEntry): string {
  return `${entry.dexId}:${entry.form}:${entry.shiny ? 1 : 0}`;
}

function aggregateCards(
  rows: { cardId: string; variant: string; quantity: number }[],
): Map<string, { cardId: string; variant: string; quantity: number }> {
  const totals = new Map<string, { cardId: string; variant: string; quantity: number }>();
  for (const row of rows) {
    if (row.quantity <= 0) continue;
    const key = `${row.cardId}\u0000${row.variant}`;
    const existing = totals.get(key);
    if (existing) existing.quantity += row.quantity;
    else totals.set(key, { cardId: row.cardId, variant: row.variant, quantity: row.quantity });
  }
  return totals;
}

function cardCompareEntry(
  cardId: string,
  variant: string,
  mine: number,
  other: number,
): CardCompareEntry {
  return {
    cardId,
    variant,
    mine,
    other,
    mineDuplicate: mine >= 2,
    otherDuplicate: other >= 2,
  };
}

export function compareCollections(
  db: AppDb,
  viewerId: string,
  mineId: string,
  otherId: string,
): CompareResult {
  const mine = requireOwnedActiveCollection(db, viewerId, mineId);
  const other = findAccessibleCollection(db, viewerId, otherId);
  const mineEntries = readCollectionEntries(db, mineId);
  const otherEntries = readCollectionEntries(db, otherId);

  const minePokemon = new Map(mineEntries.pokemon.map((entry) => [pokemonKey(entry), entry]));
  const otherPokemon = new Map(otherEntries.pokemon.map((entry) => [pokemonKey(entry), entry]));
  const pokemon = {
    missing: [...otherPokemon.entries()]
      .filter(([key]) => !minePokemon.has(key))
      .map(([, entry]) => entry),
    extra: [...minePokemon.entries()]
      .filter(([key]) => !otherPokemon.has(key))
      .map(([, entry]) => entry),
    common: [...minePokemon.entries()]
      .filter(([key]) => otherPokemon.has(key))
      .map(([, entry]) => entry),
  };

  const mineCards = aggregateCards(mineEntries.cards);
  const otherCards = aggregateCards(otherEntries.cards);
  const cardKeys = new Set([...mineCards.keys(), ...otherCards.keys()]);
  const cards = {
    missing: [] as CardCompareEntry[],
    extra: [] as CardCompareEntry[],
    common: [] as CardCompareEntry[],
  };
  for (const key of [...cardKeys].sort()) {
    const mineCard = mineCards.get(key);
    const otherCard = otherCards.get(key);
    const cardId = mineCard?.cardId ?? otherCard?.cardId ?? "";
    const variant = mineCard?.variant ?? otherCard?.variant ?? "";
    const mineQuantity = mineCard?.quantity ?? 0;
    const otherQuantity = otherCard?.quantity ?? 0;
    const entry = cardCompareEntry(cardId, variant, mineQuantity, otherQuantity);
    if (mineQuantity === 0) cards.missing.push(entry);
    else if (otherQuantity === 0) cards.extra.push(entry);
    else cards.common.push(entry);
  }

  return {
    mine: { id: mine.id, name: mine.name },
    other: {
      id: other.collection.id,
      name: other.collection.name,
      owner: memberInfo({
        id: other.ownerId,
        username: other.ownerUsername,
        displayUsername: other.ownerDisplayUsername,
        name: other.ownerName,
      }),
      shared: other.collection.userId !== viewerId,
    },
    pokemon,
    cards,
  };
}
