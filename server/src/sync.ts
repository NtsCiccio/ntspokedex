import { and, asc, eq, gt, inArray, isNull, lt, sql } from "drizzle-orm";
import { z } from "zod";
import type { AppDb, SqliteDatabase } from "./db/client.js";
import {
  cardEntries,
  collectionShares,
  collections,
  pokemonEntries,
  syncMutations,
  userSyncState,
  wishlistEntries,
} from "./db/schema.js";
import { ApiError } from "./errors.js";

export const SYNC_BATCH_LIMIT = 200;
export const SYNC_PAGE_SIZE = 200;

const text = (max: number) => z.string().max(max);
const collectionIdSchema = z.string().min(1).max(100);
const dexIdSchema = z.number().int().min(1).max(100_000);

const collectionUpsertSchema = z.object({
  id: collectionIdSchema,
  type: z.literal("collection.upsert"),
  collectionId: collectionIdSchema,
  name: z.string().trim().min(1).max(80),
  order: z.number().int().min(0).max(1_000_000),
});

const collectionDeleteSchema = z.object({
  id: collectionIdSchema,
  type: z.literal("collection.delete"),
  collectionId: collectionIdSchema,
});

const pokemonSetSchema = z.object({
  id: collectionIdSchema,
  type: z.literal("pokemon.set"),
  collectionId: collectionIdSchema,
  dexId: dexIdSchema,
  form: text(64),
  shiny: z.boolean(),
  owned: z.boolean(),
});

const cardSetSchema = z.object({
  id: collectionIdSchema,
  type: z.literal("card.set"),
  collectionId: collectionIdSchema,
  cardId: z.string().min(1).max(128),
  variant: text(64),
  language: text(32),
  condition: text(32),
  quantity: z.number().int().min(0).max(100_000),
  dexIds: z.array(dexIdSchema).max(64),
});

const wishlistSetSchema = z.object({
  id: collectionIdSchema,
  type: z.literal("wishlist.set"),
  collectionId: collectionIdSchema,
  kind: z.enum(["pokemon", "card"]),
  itemKey: z.string().min(1).max(512),
  present: z.boolean(),
});

export const syncMutationSchema = z.discriminatedUnion("type", [
  collectionUpsertSchema,
  collectionDeleteSchema,
  pokemonSetSchema,
  cardSetSchema,
  wishlistSetSchema,
]);

export const syncRequestSchema = z.object({
  since: z.number().int().min(0),
  epoch: z.string().min(1).max(100),
  mutations: z.array(syncMutationSchema).max(SYNC_BATCH_LIMIT),
});

export type SyncMutation = z.infer<typeof syncMutationSchema>;
export type SyncRequest = z.infer<typeof syncRequestSchema>;

export type SyncChange =
  | {
      type: "collection";
      collectionId: string;
      name: string;
      sortOrder: number;
      deletedAt: number | null;
      rev: number;
    }
  | {
      type: "pokemon";
      collectionId: string;
      dexId: number;
      form: string;
      shiny: boolean;
      deletedAt: number | null;
      rev: number;
    }
  | {
      type: "card";
      collectionId: string;
      cardId: string;
      variant: string;
      language: string;
      condition: string;
      quantity: number;
      dexIds: number[];
      deletedAt: number | null;
      rev: number;
    }
  | {
      type: "wishlist";
      collectionId: string;
      kind: "pokemon" | "card";
      itemKey: string;
      deletedAt: number | null;
      rev: number;
    };

export interface SyncResponse {
  rev: number;
  epoch: string;
  changes: SyncChange[];
  hasMore: boolean;
  nextSince: number;
}

function ms(value: Date | null): number | null {
  return value ? value.getTime() : null;
}

function getRevision(db: AppDb, userId: string): number {
  const row = db
    .select({ currentRevision: userSyncState.currentRevision })
    .from(userSyncState)
    .where(eq(userSyncState.userId, userId))
    .get();
  if (row) return row.currentRevision;
  db.insert(userSyncState).values({ userId, currentRevision: 0 }).run();
  return 0;
}

function setRevision(db: AppDb, userId: string, revision: number): void {
  db.update(userSyncState)
    .set({ currentRevision: revision })
    .where(eq(userSyncState.userId, userId))
    .run();
}

// False when the collection was deleted elsewhere or is missing after a restore: a queued
// offline edit has nothing left to apply to, and failing it would block the client queue forever.
function hasOwnLiveCollection(db: AppDb, userId: string, collectionId: string): boolean {
  const row = db.select().from(collections).where(eq(collections.id, collectionId)).get();
  if (row && row.userId !== userId) {
    throw new ApiError(404, "collection_not_found", "Collection not found");
  }
  return row !== undefined && row.deletedAt === null;
}

function setPokemonOwned(
  db: AppDb,
  key: { collectionId: string; dexId: number; form: string; shiny: boolean },
  rev: number,
): void {
  db.insert(pokemonEntries)
    .values({ ...key, deletedAt: null, rev })
    .onConflictDoUpdate({
      target: [
        pokemonEntries.collectionId,
        pokemonEntries.dexId,
        pokemonEntries.form,
        pokemonEntries.shiny,
      ],
      set: { deletedAt: null, rev },
    })
    .run();
}

function applyMutation(
  db: AppDb,
  userId: string,
  mutation: SyncMutation,
  nextRev: () => number,
  now: Date,
): void {
  const { collectionId } = mutation;
  const live = hasOwnLiveCollection(db, userId, collectionId);

  if (mutation.type === "collection.upsert") {
    const values = {
      name: mutation.name,
      sortOrder: mutation.order,
      updatedAt: now,
      deletedAt: null,
      rev: nextRev(),
    };
    db.insert(collections)
      .values({ id: collectionId, userId, createdAt: now, ...values })
      .onConflictDoUpdate({ target: collections.id, set: values })
      .run();
    return;
  }
  if (!live) return;

  switch (mutation.type) {
    case "collection.delete": {
      db.update(collections)
        .set({ deletedAt: now, updatedAt: now, rev: nextRev() })
        .where(eq(collections.id, collectionId))
        .run();
      db.delete(collectionShares).where(eq(collectionShares.collectionId, collectionId)).run();
      // every tombstone needs its own revision, or pagination could skip rows sharing one
      for (const table of [pokemonEntries, cardEntries, wishlistEntries]) {
        const rows = db
          .select({ rowid: sql<number>`rowid` })
          .from(table)
          .where(and(eq(table.collectionId, collectionId), isNull(table.deletedAt)))
          .all();
        for (const { rowid } of rows) {
          db.update(table)
            .set({ deletedAt: now, rev: nextRev(), ...(table === cardEntries && { quantity: 0 }) })
            .where(sql`rowid = ${rowid}`)
            .run();
        }
      }
      return;
    }
    case "pokemon.set": {
      const { dexId, form, shiny } = mutation;
      if (mutation.owned) {
        setPokemonOwned(db, { collectionId, dexId, form, shiny }, nextRev());
        return;
      }
      db.update(pokemonEntries)
        .set({ deletedAt: now, rev: nextRev() })
        .where(
          and(
            eq(pokemonEntries.collectionId, collectionId),
            eq(pokemonEntries.dexId, dexId),
            eq(pokemonEntries.form, form),
            eq(pokemonEntries.shiny, shiny),
            isNull(pokemonEntries.deletedAt),
          ),
        )
        .run();
      return;
    }
    case "card.set": {
      const { cardId, variant, language, condition, quantity } = mutation;
      const dexIds = [...new Set(mutation.dexIds)];
      const values = { quantity, dexIds: JSON.stringify(dexIds), rev: nextRev() };
      if (quantity === 0) {
        db.update(cardEntries)
          .set({ ...values, deletedAt: now })
          .where(
            and(
              eq(cardEntries.collectionId, collectionId),
              eq(cardEntries.cardId, cardId),
              eq(cardEntries.variant, variant),
              eq(cardEntries.language, language),
              eq(cardEntries.condition, condition),
              isNull(cardEntries.deletedAt),
            ),
          )
          .run();
        return;
      }
      db.insert(cardEntries)
        .values({ collectionId, cardId, variant, language, condition, ...values, deletedAt: null })
        .onConflictDoUpdate({
          target: [
            cardEntries.collectionId,
            cardEntries.cardId,
            cardEntries.variant,
            cardEntries.language,
            cardEntries.condition,
          ],
          set: { ...values, deletedAt: null },
        })
        .run();
      // rule 12: an owned card implies its base Pokémon are owned
      for (const dexId of dexIds) {
        const implied = db
          .select({ deletedAt: pokemonEntries.deletedAt })
          .from(pokemonEntries)
          .where(
            and(
              eq(pokemonEntries.collectionId, collectionId),
              eq(pokemonEntries.dexId, dexId),
              eq(pokemonEntries.form, ""),
              eq(pokemonEntries.shiny, false),
            ),
          )
          .get();
        if (!implied || implied.deletedAt) {
          setPokemonOwned(db, { collectionId, dexId, form: "", shiny: false }, nextRev());
        }
      }
      return;
    }
    case "wishlist.set": {
      const { kind, itemKey } = mutation;
      const rev = nextRev();
      if (mutation.present) {
        db.insert(wishlistEntries)
          .values({ collectionId, kind, itemKey, deletedAt: null, rev })
          .onConflictDoUpdate({
            target: [wishlistEntries.collectionId, wishlistEntries.kind, wishlistEntries.itemKey],
            set: { deletedAt: null, rev },
          })
          .run();
        return;
      }
      db.update(wishlistEntries)
        .set({ deletedAt: now, rev })
        .where(
          and(
            eq(wishlistEntries.collectionId, collectionId),
            eq(wishlistEntries.kind, kind),
            eq(wishlistEntries.itemKey, itemKey),
            isNull(wishlistEntries.deletedAt),
          ),
        )
        .run();
      return;
    }
  }
}

function collectChanges(db: AppDb, userId: string, since: number, limit: number): SyncChange[] {
  const fetchLimit = limit + 1;
  const collectionRows = db
    .select()
    .from(collections)
    .where(and(eq(collections.userId, userId), gt(collections.rev, since)))
    .orderBy(asc(collections.rev))
    .limit(fetchLimit)
    .all();

  const ownIds = db
    .select({ id: collections.id })
    .from(collections)
    .where(eq(collections.userId, userId));
  // One page can come entirely from any table, so each is read up to the limit.
  const entriesOf = <T extends typeof pokemonEntries | typeof cardEntries | typeof wishlistEntries>(
    table: T,
  ) =>
    db
      .select()
      .from(table as typeof pokemonEntries)
      .where(and(inArray(table.collectionId, ownIds), gt(table.rev, since)))
      .orderBy(asc(table.rev))
      .limit(fetchLimit)
      .all() as unknown as T["$inferSelect"][];
  const pokemonRows = entriesOf(pokemonEntries);
  const cardRows = entriesOf(cardEntries);
  const wishlistRows = entriesOf(wishlistEntries);

  const changes: SyncChange[] = [
    ...collectionRows.map<SyncChange>((row) => ({
      type: "collection",
      collectionId: row.id,
      name: row.name,
      sortOrder: row.sortOrder,
      deletedAt: ms(row.deletedAt),
      rev: row.rev,
    })),
    ...pokemonRows.map<SyncChange>((row) => ({
      type: "pokemon",
      collectionId: row.collectionId,
      dexId: row.dexId,
      form: row.form,
      shiny: row.shiny,
      deletedAt: ms(row.deletedAt),
      rev: row.rev,
    })),
    ...cardRows.map<SyncChange>((row) => ({
      type: "card",
      collectionId: row.collectionId,
      cardId: row.cardId,
      variant: row.variant,
      language: row.language,
      condition: row.condition,
      quantity: row.quantity,
      dexIds: JSON.parse(row.dexIds) as number[],
      deletedAt: ms(row.deletedAt),
      rev: row.rev,
    })),
    ...wishlistRows.map<SyncChange>((row) => ({
      type: "wishlist",
      collectionId: row.collectionId,
      kind: row.kind,
      itemKey: row.itemKey,
      deletedAt: ms(row.deletedAt),
      rev: row.rev,
    })),
  ];
  changes.sort((left, right) => left.rev - right.rev);
  return changes.slice(0, fetchLimit);
}

export function handleSync(
  db: AppDb,
  sqlite: SqliteDatabase,
  userId: string,
  serverEpoch: string,
  request: SyncRequest,
): SyncResponse {
  if (request.epoch !== serverEpoch) {
    throw new ApiError(409, "epoch_mismatch", "Server epoch changed, full resync required");
  }

  const withTransaction = <T>(run: () => T): T => {
    sqlite.exec("BEGIN IMMEDIATE");
    try {
      const result = run();
      sqlite.exec("COMMIT");
      return result;
    } catch (error) {
      sqlite.exec("ROLLBACK");
      throw error;
    }
  };

  const { rev, changes, hasMore, nextSince } = withTransaction(() => {
    const now = new Date();
    const initial = getRevision(db, userId);
    let revision = initial;
    const nextRev = () => {
      revision += 1;
      return revision;
    };
    for (const mutation of request.mutations) {
      const existing = db
        .select({ mutationId: syncMutations.mutationId })
        .from(syncMutations)
        .where(and(eq(syncMutations.userId, userId), eq(syncMutations.mutationId, mutation.id)))
        .get();
      if (existing) continue;
      applyMutation(db, userId, mutation, nextRev, now);
      db.insert(syncMutations).values({ userId, mutationId: mutation.id, appliedAt: now }).run();
    }
    if (revision !== initial) setRevision(db, userId, revision);
    const page = collectChanges(db, userId, request.since, SYNC_PAGE_SIZE);
    const hasMore = page.length > SYNC_PAGE_SIZE;
    const returned = hasMore ? page.slice(0, SYNC_PAGE_SIZE) : page;
    const lastRev = returned[returned.length - 1]?.rev ?? request.since;
    return { rev: revision, changes: returned, hasMore, nextSince: lastRev };
  });

  return { rev, epoch: serverEpoch, changes, hasMore, nextSince };
}

export function cleanupSyncMutations(db: AppDb, olderThan: Date): number {
  const result = db.delete(syncMutations).where(lt(syncMutations.appliedAt, olderThan)).run();
  return result.changes;
}

export function listOwnCollections(db: AppDb, userId: string) {
  return db
    .select()
    .from(collections)
    .where(and(eq(collections.userId, userId), isNull(collections.deletedAt)))
    .orderBy(asc(collections.sortOrder), asc(collections.createdAt))
    .all();
}
