import { and, asc, eq, gt, inArray, isNull, lt } from "drizzle-orm";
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

function normalizeDexIds(dexIds: number[]): number[] {
  return [...new Set(dexIds)];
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

function findOwnCollection(db: AppDb, userId: string, collectionId: string) {
  const row = db.select().from(collections).where(eq(collections.id, collectionId)).get();
  if (!row || row.userId !== userId) {
    throw new ApiError(404, "collection_not_found", "Collection not found");
  }
  return row;
}

function findOwnActiveCollection(db: AppDb, userId: string, collectionId: string) {
  const row = findOwnCollection(db, userId, collectionId);
  if (row.deletedAt) {
    throw new ApiError(409, "collection_deleted", "Collection was deleted");
  }
  return row;
}

function applyMutation(
  db: AppDb,
  userId: string,
  mutation: SyncMutation,
  nextRev: () => number,
  now: Date,
): void {
  switch (mutation.type) {
    case "collection.upsert": {
      const existing = db
        .select()
        .from(collections)
        .where(eq(collections.id, mutation.collectionId))
        .get();
      if (existing && existing.userId !== userId) {
        throw new ApiError(404, "collection_not_found", "Collection not found");
      }
      const rev = nextRev();
      if (existing) {
        db.update(collections)
          .set({
            name: mutation.name,
            sortOrder: mutation.order,
            updatedAt: now,
            deletedAt: null,
            rev,
          })
          .where(eq(collections.id, mutation.collectionId))
          .run();
      } else {
        db.insert(collections)
          .values({
            id: mutation.collectionId,
            userId,
            name: mutation.name,
            sortOrder: mutation.order,
            createdAt: now,
            updatedAt: now,
            deletedAt: null,
            rev,
          })
          .run();
      }
      return;
    }
    case "collection.delete": {
      const existing = findOwnCollection(db, userId, mutation.collectionId);
      if (!existing.deletedAt) {
        db.update(collections)
          .set({ deletedAt: now, updatedAt: now, rev: nextRev() })
          .where(eq(collections.id, mutation.collectionId))
          .run();
        db.delete(collectionShares)
          .where(eq(collectionShares.collectionId, mutation.collectionId))
          .run();
      }
      const livePokemon = db
        .select()
        .from(pokemonEntries)
        .where(
          and(
            eq(pokemonEntries.collectionId, mutation.collectionId),
            isNull(pokemonEntries.deletedAt),
          ),
        )
        .all();
      for (const row of livePokemon) {
        db.update(pokemonEntries)
          .set({ deletedAt: now, rev: nextRev() })
          .where(
            and(
              eq(pokemonEntries.collectionId, row.collectionId),
              eq(pokemonEntries.dexId, row.dexId),
              eq(pokemonEntries.form, row.form),
              eq(pokemonEntries.shiny, row.shiny),
            ),
          )
          .run();
      }
      const liveCards = db
        .select()
        .from(cardEntries)
        .where(
          and(eq(cardEntries.collectionId, mutation.collectionId), isNull(cardEntries.deletedAt)),
        )
        .all();
      for (const row of liveCards) {
        db.update(cardEntries)
          .set({ quantity: 0, deletedAt: now, rev: nextRev() })
          .where(
            and(
              eq(cardEntries.collectionId, row.collectionId),
              eq(cardEntries.cardId, row.cardId),
              eq(cardEntries.variant, row.variant),
              eq(cardEntries.language, row.language),
              eq(cardEntries.condition, row.condition),
            ),
          )
          .run();
      }
      const liveWishlist = db
        .select()
        .from(wishlistEntries)
        .where(
          and(
            eq(wishlistEntries.collectionId, mutation.collectionId),
            isNull(wishlistEntries.deletedAt),
          ),
        )
        .all();
      for (const row of liveWishlist) {
        db.update(wishlistEntries)
          .set({ deletedAt: now, rev: nextRev() })
          .where(
            and(
              eq(wishlistEntries.collectionId, row.collectionId),
              eq(wishlistEntries.kind, row.kind),
              eq(wishlistEntries.itemKey, row.itemKey),
            ),
          )
          .run();
      }
      return;
    }
    case "pokemon.set": {
      findOwnActiveCollection(db, userId, mutation.collectionId);
      const existing = db
        .select()
        .from(pokemonEntries)
        .where(
          and(
            eq(pokemonEntries.collectionId, mutation.collectionId),
            eq(pokemonEntries.dexId, mutation.dexId),
            eq(pokemonEntries.form, mutation.form),
            eq(pokemonEntries.shiny, mutation.shiny),
          ),
        )
        .get();
      if (mutation.owned) {
        const rev = nextRev();
        if (existing) {
          db.update(pokemonEntries)
            .set({ deletedAt: null, rev })
            .where(
              and(
                eq(pokemonEntries.collectionId, mutation.collectionId),
                eq(pokemonEntries.dexId, mutation.dexId),
                eq(pokemonEntries.form, mutation.form),
                eq(pokemonEntries.shiny, mutation.shiny),
              ),
            )
            .run();
        } else {
          db.insert(pokemonEntries)
            .values({
              collectionId: mutation.collectionId,
              dexId: mutation.dexId,
              form: mutation.form,
              shiny: mutation.shiny,
              deletedAt: null,
              rev,
            })
            .run();
        }
        return;
      }
      if (existing && !existing.deletedAt) {
        db.update(pokemonEntries)
          .set({ deletedAt: now, rev: nextRev() })
          .where(
            and(
              eq(pokemonEntries.collectionId, mutation.collectionId),
              eq(pokemonEntries.dexId, mutation.dexId),
              eq(pokemonEntries.form, mutation.form),
              eq(pokemonEntries.shiny, mutation.shiny),
            ),
          )
          .run();
      }
      return;
    }
    case "card.set": {
      findOwnActiveCollection(db, userId, mutation.collectionId);
      const existing = db
        .select()
        .from(cardEntries)
        .where(
          and(
            eq(cardEntries.collectionId, mutation.collectionId),
            eq(cardEntries.cardId, mutation.cardId),
            eq(cardEntries.variant, mutation.variant),
            eq(cardEntries.language, mutation.language),
            eq(cardEntries.condition, mutation.condition),
          ),
        )
        .get();
      const dexIds = normalizeDexIds(mutation.dexIds);
      if (mutation.quantity > 0) {
        const rev = nextRev();
        const values = {
          quantity: mutation.quantity,
          dexIds: JSON.stringify(dexIds),
          deletedAt: null,
          rev,
        };
        if (existing) {
          db.update(cardEntries)
            .set(values)
            .where(
              and(
                eq(cardEntries.collectionId, mutation.collectionId),
                eq(cardEntries.cardId, mutation.cardId),
                eq(cardEntries.variant, mutation.variant),
                eq(cardEntries.language, mutation.language),
                eq(cardEntries.condition, mutation.condition),
              ),
            )
            .run();
        } else {
          db.insert(cardEntries)
            .values({
              collectionId: mutation.collectionId,
              cardId: mutation.cardId,
              variant: mutation.variant,
              language: mutation.language,
              condition: mutation.condition,
              ...values,
            })
            .run();
        }
        // rule 12: an owned card implies its base Pokémon are owned
        for (const dexId of dexIds) {
          const implied = db
            .select()
            .from(pokemonEntries)
            .where(
              and(
                eq(pokemonEntries.collectionId, mutation.collectionId),
                eq(pokemonEntries.dexId, dexId),
                eq(pokemonEntries.form, ""),
                eq(pokemonEntries.shiny, false),
              ),
            )
            .get();
          if (!implied) {
            db.insert(pokemonEntries)
              .values({
                collectionId: mutation.collectionId,
                dexId,
                form: "",
                shiny: false,
                deletedAt: null,
                rev: nextRev(),
              })
              .run();
          } else if (implied.deletedAt) {
            db.update(pokemonEntries)
              .set({ deletedAt: null, rev: nextRev() })
              .where(
                and(
                  eq(pokemonEntries.collectionId, mutation.collectionId),
                  eq(pokemonEntries.dexId, dexId),
                  eq(pokemonEntries.form, ""),
                  eq(pokemonEntries.shiny, false),
                ),
              )
              .run();
          }
        }
        return;
      }
      if (existing && !existing.deletedAt) {
        db.update(cardEntries)
          .set({
            quantity: 0,
            dexIds: JSON.stringify(dexIds),
            deletedAt: now,
            rev: nextRev(),
          })
          .where(
            and(
              eq(cardEntries.collectionId, mutation.collectionId),
              eq(cardEntries.cardId, mutation.cardId),
              eq(cardEntries.variant, mutation.variant),
              eq(cardEntries.language, mutation.language),
              eq(cardEntries.condition, mutation.condition),
            ),
          )
          .run();
      }
      return;
    }
    case "wishlist.set": {
      findOwnActiveCollection(db, userId, mutation.collectionId);
      const existing = db
        .select()
        .from(wishlistEntries)
        .where(
          and(
            eq(wishlistEntries.collectionId, mutation.collectionId),
            eq(wishlistEntries.kind, mutation.kind),
            eq(wishlistEntries.itemKey, mutation.itemKey),
          ),
        )
        .get();
      if (mutation.present) {
        const rev = nextRev();
        if (existing) {
          db.update(wishlistEntries)
            .set({ deletedAt: null, rev })
            .where(
              and(
                eq(wishlistEntries.collectionId, mutation.collectionId),
                eq(wishlistEntries.kind, mutation.kind),
                eq(wishlistEntries.itemKey, mutation.itemKey),
              ),
            )
            .run();
        } else {
          db.insert(wishlistEntries)
            .values({
              collectionId: mutation.collectionId,
              kind: mutation.kind,
              itemKey: mutation.itemKey,
              deletedAt: null,
              rev,
            })
            .run();
        }
        return;
      }
      if (existing && !existing.deletedAt) {
        db.update(wishlistEntries)
          .set({ deletedAt: now, rev: nextRev() })
          .where(
            and(
              eq(wishlistEntries.collectionId, mutation.collectionId),
              eq(wishlistEntries.kind, mutation.kind),
              eq(wishlistEntries.itemKey, mutation.itemKey),
            ),
          )
          .run();
      }
      return;
    }
  }
}

function collectChanges(db: AppDb, userId: string, since: number, limit: number): SyncChange[] {
  const ownCollections = db
    .select({ id: collections.id })
    .from(collections)
    .where(eq(collections.userId, userId))
    .all();
  const collectionIds = ownCollections.map((row) => row.id);
  const fetchLimit = limit + 1;

  const collectionRows = db
    .select()
    .from(collections)
    .where(and(eq(collections.userId, userId), gt(collections.rev, since)))
    .orderBy(asc(collections.rev))
    .limit(fetchLimit)
    .all();

  const pokemonRows =
    collectionIds.length === 0
      ? []
      : db
          .select()
          .from(pokemonEntries)
          .where(
            and(inArray(pokemonEntries.collectionId, collectionIds), gt(pokemonEntries.rev, since)),
          )
          .orderBy(asc(pokemonEntries.rev))
          .limit(fetchLimit)
          .all();
  const cardRows =
    collectionIds.length === 0
      ? []
      : db
          .select()
          .from(cardEntries)
          .where(and(inArray(cardEntries.collectionId, collectionIds), gt(cardEntries.rev, since)))
          .orderBy(asc(cardEntries.rev))
          .limit(fetchLimit)
          .all();
  const wishlistRows =
    collectionIds.length === 0
      ? []
      : db
          .select()
          .from(wishlistEntries)
          .where(
            and(
              inArray(wishlistEntries.collectionId, collectionIds),
              gt(wishlistEntries.rev, since),
            ),
          )
          .orderBy(asc(wishlistEntries.rev))
          .limit(fetchLimit)
          .all();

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
  return changes.slice(0, limit + 1);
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
    let revision = getRevision(db, userId);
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
    if (revision !== getRevision(db, userId)) setRevision(db, userId, revision);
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
