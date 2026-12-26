import { afterEach, describe, expect, it } from "vitest";
import { syncMutations } from "../src/db/schema.js";
import type { SyncChange, SyncMutation, SyncResponse } from "../src/sync.js";
import { cleanupSyncMutations, SYNC_BATCH_LIMIT } from "../src/sync.js";
import {
  bootstrapAdmin,
  createInviteAndMember,
  createTestServer,
  jsonRequest,
  type TestServer,
} from "./helpers.js";

let server: TestServer | null = null;

afterEach(() => {
  server?.cleanup();
  server = null;
});

async function infoEpoch(instance: TestServer["instance"]): Promise<string> {
  const response = await jsonRequest(instance, "/api/v1/info");
  return ((await response.json()) as { serverEpoch: string }).serverEpoch;
}

async function sync(
  instance: TestServer["instance"],
  token: string,
  epoch: string,
  since: number,
  mutations: SyncMutation[] = [],
): Promise<SyncResponse> {
  const response = await jsonRequest(instance, "/api/v1/sync", {
    token,
    body: { since, epoch, mutations },
  });
  if (!response.ok) {
    throw new Error(`sync failed: ${response.status} ${await response.text()}`);
  }
  return (await response.json()) as SyncResponse;
}

let mutationCounter = 0;
function mutationId(): string {
  mutationCounter += 1;
  return `00000000-0000-4000-8000-${String(mutationCounter).padStart(12, "0")}`;
}

function collectionUpsert(collectionId: string, name = "Collection", order = 0): SyncMutation {
  return { id: mutationId(), type: "collection.upsert", collectionId, name, order };
}

function pokemonSet(
  collectionId: string,
  dexId: number,
  owned: boolean,
  form = "",
  shiny = false,
): SyncMutation {
  return {
    id: mutationId(),
    type: "pokemon.set",
    collectionId,
    dexId,
    form,
    shiny,
    owned,
  };
}

function cardSet(
  collectionId: string,
  cardId: string,
  quantity: number,
  dexIds: number[] = [1],
  variant = "",
): SyncMutation {
  return {
    id: mutationId(),
    type: "card.set",
    collectionId,
    cardId,
    variant,
    language: "",
    condition: "",
    quantity,
    dexIds,
  };
}

function wishlistSet(
  collectionId: string,
  kind: "pokemon" | "card",
  itemKey: string,
  present: boolean,
): SyncMutation {
  return { id: mutationId(), type: "wishlist.set", collectionId, kind, itemKey, present };
}

function byType<T extends SyncChange["type"]>(
  changes: SyncChange[],
  type: T,
): Extract<SyncChange, { type: T }>[] {
  return changes.filter((change) => change.type === type) as Extract<SyncChange, { type: T }>[];
}

describe("sync API", () => {
  it("uploads mutations, applies rule 12 and returns changes since cursor", async () => {
    server = createTestServer();
    const admin = await bootstrapAdmin(server.instance);
    const epoch = await infoEpoch(server.instance);
    const collectionId = crypto.randomUUID();

    const response = await sync(server.instance, admin.token, epoch, 0, [
      collectionUpsert(collectionId, "Main", 0),
      cardSet(collectionId, "sv1-1", 2, [25, 25]),
    ]);
    expect(response.epoch).toBe(epoch);
    expect(response.hasMore).toBe(false);
    expect(response.rev).toBe(3);
    expect(response.nextSince).toBe(3);
    expect(response.changes.map((change) => change.type)).toEqual([
      "collection",
      "card",
      "pokemon",
    ]);
    const cards = byType(response.changes, "card");
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({
      collectionId,
      cardId: "sv1-1",
      quantity: 2,
      dexIds: [25],
      deletedAt: null,
    });
    const pokemon = byType(response.changes, "pokemon");
    expect(pokemon).toHaveLength(1);
    expect(pokemon[0]).toMatchObject({ dexId: 25, form: "", shiny: false, deletedAt: null });
    expect(byType(response.changes, "collection")[0]).toMatchObject({
      collectionId,
      name: "Main",
    });

    const incremental = await sync(server.instance, admin.token, epoch, response.rev, []);
    expect(incremental.changes).toEqual([]);
    expect(incremental.nextSince).toBe(response.rev);

    const additions = await sync(server.instance, admin.token, epoch, response.rev, [
      pokemonSet(collectionId, 6, true, "galar", true),
      wishlistSet(collectionId, "pokemon", "pokemon:6", true),
      pokemonSet(collectionId, 25, false),
    ]);
    expect(additions.changes).toHaveLength(3);
    expect(additions.changes.every((change) => change.rev > response.rev)).toBe(true);
    const wishlist = byType(additions.changes, "wishlist")[0];
    expect(wishlist).toMatchObject({ kind: "pokemon", itemKey: "pokemon:6", deletedAt: null });
    expect(byType(additions.changes, "pokemon").some((change) => change.deletedAt !== null)).toBe(
      true,
    );
  });

  it("tombstones cards, wishlist items and collections without deleting rows", async () => {
    server = createTestServer();
    const admin = await bootstrapAdmin(server.instance);
    const epoch = await infoEpoch(server.instance);
    const collectionId = crypto.randomUUID();

    const created = await sync(server.instance, admin.token, epoch, 0, [
      collectionUpsert(collectionId, "Main", 0),
      cardSet(collectionId, "sv1-1", 1, [1]),
      wishlistSet(collectionId, "card", "card:sv1-1", true),
    ]);
    expect(created.rev).toBe(4);

    const removed = await sync(server.instance, admin.token, epoch, created.rev, [
      cardSet(collectionId, "sv1-1", 0, []),
      wishlistSet(collectionId, "card", "card:sv1-1", false),
    ]);
    expect(removed.changes).toHaveLength(2);
    expect(byType(removed.changes, "card")[0]).toMatchObject({
      quantity: 0,
      deletedAt: expect.any(Number),
    });
    expect(byType(removed.changes, "wishlist")[0].deletedAt).not.toBeNull();
    const pokemon = byType(removed.changes, "pokemon");
    expect(pokemon).toHaveLength(0);

    const deleted = await sync(server.instance, admin.token, epoch, removed.rev, [
      { id: mutationId(), type: "collection.delete", collectionId },
    ]);
    expect(deleted.changes).toHaveLength(2);
    expect(byType(deleted.changes, "collection")[0]).toMatchObject({
      collectionId,
      deletedAt: expect.any(Number),
    });
    expect(byType(deleted.changes, "pokemon")[0].deletedAt).not.toBeNull();

    const collections = await jsonRequest(server.instance, "/api/v1/collections", {
      token: admin.token,
    });
    expect(((await collections.json()) as { collections: unknown[] }).collections).toEqual([]);

    const afterDelete = await sync(server.instance, admin.token, epoch, deleted.rev, [
      pokemonSet(collectionId, 1, true),
    ]);
    expect(afterDelete.changes).toEqual([]);
  });

  it("tombstones live cards, wishlist items and pokemon when a collection is deleted", async () => {
    server = createTestServer();
    const admin = await bootstrapAdmin(server.instance);
    const epoch = await infoEpoch(server.instance);
    const collectionId = crypto.randomUUID();

    const created = await sync(server.instance, admin.token, epoch, 0, [
      collectionUpsert(collectionId, "Main", 0),
      pokemonSet(collectionId, 6, true),
      cardSet(collectionId, "sv1-1", 2, [25]),
      wishlistSet(collectionId, "pokemon", "pokemon:25", true),
    ]);
    expect(created.rev).toBe(5);

    const deleted = await sync(server.instance, admin.token, epoch, created.rev, [
      { id: mutationId(), type: "collection.delete", collectionId },
    ]);
    expect(deleted.changes).toHaveLength(5);
    expect(byType(deleted.changes, "collection")[0].deletedAt).not.toBeNull();
    expect(byType(deleted.changes, "pokemon")).toHaveLength(2);
    expect(byType(deleted.changes, "pokemon").every((change) => change.deletedAt !== null)).toBe(
      true,
    );
    expect(byType(deleted.changes, "card")[0]).toMatchObject({
      cardId: "sv1-1",
      quantity: 0,
      deletedAt: expect.any(Number),
    });
    expect(byType(deleted.changes, "wishlist")[0]).toMatchObject({
      kind: "pokemon",
      itemKey: "pokemon:25",
      deletedAt: expect.any(Number),
    });

    const collections = await jsonRequest(server.instance, "/api/v1/collections", {
      token: admin.token,
    });
    expect(((await collections.json()) as { collections: unknown[] }).collections).toEqual([]);
  });

  it("revives tombstoned collections and implied pokemon on later mutations", async () => {
    server = createTestServer();
    const admin = await bootstrapAdmin(server.instance);
    const epoch = await infoEpoch(server.instance);
    const collectionId = crypto.randomUUID();

    const created = await sync(server.instance, admin.token, epoch, 0, [
      collectionUpsert(collectionId, "Main", 0),
      cardSet(collectionId, "sv1-1", 1, [25]),
    ]);
    expect(created.rev).toBe(3);

    const unowned = await sync(server.instance, admin.token, epoch, created.rev, [
      pokemonSet(collectionId, 25, false),
    ]);
    expect(byType(unowned.changes, "pokemon")[0].deletedAt).not.toBeNull();

    const reowned = await sync(server.instance, admin.token, epoch, unowned.rev, [
      cardSet(collectionId, "sv1-1", 2, [25]),
    ]);
    expect(byType(reowned.changes, "pokemon")[0]).toMatchObject({
      dexId: 25,
      form: "",
      shiny: false,
      deletedAt: null,
    });

    const deleted = await sync(server.instance, admin.token, epoch, reowned.rev, [
      { id: mutationId(), type: "collection.delete", collectionId },
    ]);
    expect(byType(deleted.changes, "collection")[0].deletedAt).not.toBeNull();

    const restored = await sync(server.instance, admin.token, epoch, deleted.rev, [
      collectionUpsert(collectionId, "Restored", 2),
    ]);
    expect(byType(restored.changes, "collection")[0]).toMatchObject({
      collectionId,
      name: "Restored",
      sortOrder: 2,
      deletedAt: null,
    });

    const collections = await jsonRequest(server.instance, "/api/v1/collections", {
      token: admin.token,
    });
    const list = (await collections.json()) as {
      collections: { id: string; name: string; sortOrder: number }[];
    };
    expect(list.collections).toHaveLength(1);
    expect(list.collections[0]).toMatchObject({
      id: collectionId,
      name: "Restored",
      sortOrder: 2,
    });
  });

  it("ignores duplicate mutation ids and keeps the latest mutation per item", async () => {
    server = createTestServer();
    const admin = await bootstrapAdmin(server.instance);
    const epoch = await infoEpoch(server.instance);
    const collectionId = crypto.randomUUID();
    const first = collectionUpsert(collectionId, "Main", 0);
    const created = await sync(server.instance, admin.token, epoch, 0, [first]);
    expect(created.rev).toBe(1);

    const duplicate = await sync(server.instance, admin.token, epoch, created.rev, [first]);
    expect(duplicate.rev).toBe(created.rev);
    expect(duplicate.changes).toEqual([]);

    const updated = await sync(server.instance, admin.token, epoch, created.rev, [
      cardSet(collectionId, "base-1", 1, [1]),
      cardSet(collectionId, "base-1", 3, [1, 2]),
    ]);
    const cards = byType(updated.changes, "card");
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ quantity: 3, dexIds: [1, 2] });
    expect(updated.changes.filter((change) => change.type === "pokemon")).toHaveLength(2);

    const pulled = await sync(server.instance, admin.token, epoch, created.rev, []);
    expect(byType(pulled.changes, "card")[0].quantity).toBe(3);
  });

  it("paginates changes and returns them in stable revision order", async () => {
    server = createTestServer();
    const admin = await bootstrapAdmin(server.instance);
    const epoch = await infoEpoch(server.instance);
    const collectionId = crypto.randomUUID();

    await sync(server.instance, admin.token, epoch, 0, [collectionUpsert(collectionId)]);
    const total = 250;
    for (let start = 0; start < total; start += SYNC_BATCH_LIMIT) {
      const batch: SyncMutation[] = [];
      for (let index = start; index < Math.min(start + SYNC_BATCH_LIMIT, total); index += 1) {
        batch.push(pokemonSet(collectionId, index + 1, true));
      }
      await sync(server.instance, admin.token, epoch, 0, batch);
    }

    const firstPage = await sync(server.instance, admin.token, epoch, 0, []);
    expect(firstPage.changes).toHaveLength(200);
    expect(firstPage.hasMore).toBe(true);
    expect(firstPage.nextSince).toBe(firstPage.changes[199].rev);
    const secondPage = await sync(server.instance, admin.token, epoch, firstPage.nextSince, []);
    expect(secondPage.changes).toHaveLength(51);
    expect(secondPage.hasMore).toBe(false);
    expect(secondPage.changes[0].rev).toBeGreaterThan(firstPage.nextSince);
    const revisions = [...firstPage.changes, ...secondPage.changes].map((change) => change.rev);
    expect(new Set(revisions).size).toBe(revisions.length);
  });

  it("rejects batches over the limit and invalid mutations", async () => {
    server = createTestServer();
    const admin = await bootstrapAdmin(server.instance);
    const epoch = await infoEpoch(server.instance);
    const collectionId = crypto.randomUUID();
    await sync(server.instance, admin.token, epoch, 0, [collectionUpsert(collectionId)]);

    const tooMany: SyncMutation[] = [];
    for (let index = 0; index < SYNC_BATCH_LIMIT + 1; index += 1) {
      tooMany.push(pokemonSet(collectionId, index + 1, true));
    }
    const rejected = await jsonRequest(server.instance, "/api/v1/sync", {
      token: admin.token,
      body: { since: 0, epoch, mutations: tooMany },
    });
    expect(rejected.status).toBe(400);
    expect(await rejected.json()).toMatchObject({ code: "validation_error" });

    const invalid = await jsonRequest(server.instance, "/api/v1/sync", {
      token: admin.token,
      body: { since: 0, epoch, mutations: [{ id: "x", type: "unknown" }] },
    });
    expect(invalid.status).toBe(400);
  });

  it("rejects epoch mismatch with 409 without applying mutations", async () => {
    server = createTestServer();
    const admin = await bootstrapAdmin(server.instance);
    const collectionId = crypto.randomUUID();

    const mismatch = await jsonRequest(server.instance, "/api/v1/sync", {
      token: admin.token,
      body: {
        since: 0,
        epoch: "old-epoch",
        mutations: [collectionUpsert(collectionId)],
      },
    });
    expect(mismatch.status).toBe(409);
    expect(await mismatch.json()).toMatchObject({ code: "epoch_mismatch" });
    const check = await jsonRequest(server.instance, "/api/v1/collections", {
      token: admin.token,
    });
    expect(((await check.json()) as { collections: unknown[] }).collections).toEqual([]);
  });

  it("isolates collections between users and rolls back failed batches", async () => {
    server = createTestServer();
    const admin = await bootstrapAdmin(server.instance);
    const member = await createInviteAndMember(server.instance, admin.token);
    const epoch = await infoEpoch(server.instance);
    const adminCollection = crypto.randomUUID();
    const memberCollection = crypto.randomUUID();

    await sync(server.instance, admin.token, epoch, 0, [
      collectionUpsert(adminCollection, "Admin", 0),
    ]);

    const hijack = await jsonRequest(server.instance, "/api/v1/sync", {
      token: member.token,
      body: {
        since: 0,
        epoch,
        mutations: [collectionUpsert(adminCollection, "Stolen", 0)],
      },
    });
    expect(hijack.status).toBe(404);
    expect(await hijack.json()).toMatchObject({ code: "collection_not_found" });

    const rollback = await jsonRequest(server.instance, "/api/v1/sync", {
      token: member.token,
      body: {
        since: 0,
        epoch,
        mutations: [
          collectionUpsert(memberCollection, "Member", 0),
          pokemonSet(adminCollection, 1, true),
        ],
      },
    });
    expect(rollback.status).toBe(404);
    const memberList = await jsonRequest(server.instance, "/api/v1/collections", {
      token: member.token,
    });
    expect(((await memberList.json()) as { collections: unknown[] }).collections).toEqual([]);

    const adminPull = await sync(server.instance, admin.token, epoch, 0, []);
    expect(byType(adminPull.changes, "collection")).toHaveLength(1);
    expect(byType(adminPull.changes, "collection")[0]).toMatchObject({
      collectionId: adminCollection,
      name: "Admin",
    });
  });

  it("drops offline edits to a collection deleted elsewhere instead of blocking the queue", async () => {
    server = createTestServer();
    const admin = await bootstrapAdmin(server.instance);
    const epoch = await infoEpoch(server.instance);
    const deleted = crypto.randomUUID();
    const kept = crypto.randomUUID();
    await sync(server.instance, admin.token, epoch, 0, [
      collectionUpsert(deleted, "Deleted", 0),
      collectionUpsert(kept, "Kept", 1),
    ]);
    await sync(server.instance, admin.token, epoch, 0, [
      { id: mutationId(), type: "collection.delete", collectionId: deleted },
    ]);

    const result = await sync(server.instance, admin.token, epoch, 0, [
      pokemonSet(deleted, 1, true),
      cardSet(deleted, "sv1-1", 1),
      wishlistSet(deleted, "pokemon", "pokemon:1", true),
      // unknown after restoring a backup older than the collection
      pokemonSet(crypto.randomUUID(), 2, true),
      pokemonSet(kept, 4, true),
    ]);
    expect(byType(result.changes, "pokemon").map((change) => change.collectionId)).toEqual([kept]);
    expect(byType(result.changes, "card")).toEqual([]);
    expect(byType(result.changes, "wishlist")).toEqual([]);
  });

  it("cleans old mutation ids but keeps tombstones", async () => {
    server = createTestServer();
    const admin = await bootstrapAdmin(server.instance);
    const epoch = await infoEpoch(server.instance);
    const collectionId = crypto.randomUUID();
    await sync(server.instance, admin.token, epoch, 0, [
      collectionUpsert(collectionId, "Main", 0),
      cardSet(collectionId, "sv1-1", 1, [1]),
    ]);
    const removed = await sync(server.instance, admin.token, epoch, 0, [
      cardSet(collectionId, "sv1-1", 0, []),
    ]);
    expect(byType(removed.changes, "card")[0].deletedAt).not.toBeNull();

    const future = new Date(Date.now() + 60_000);
    const deleted = cleanupSyncMutations(server.instance.db, future);
    expect(deleted).toBeGreaterThan(0);
    expect(server.instance.db.select().from(syncMutations).all()).toEqual([]);

    const pulled = await sync(server.instance, admin.token, epoch, 0, []);
    expect(byType(pulled.changes, "card")[0].deletedAt).not.toBeNull();
  });

  it("requires authentication on sync and collection endpoints", async () => {
    server = createTestServer();
    for (const [method, path] of [
      ["POST", "/api/v1/sync"],
      ["GET", "/api/v1/collections"],
    ] as const) {
      const response = await jsonRequest(server.instance, path, {
        method,
        body: method === "POST" ? { since: 0, epoch: "x", mutations: [] } : undefined,
      });
      expect(response.status).toBe(401);
    }
    const user = await bootstrapAdmin(server.instance);
    const sessions = await jsonRequest(server.instance, "/api/v1/auth/sessions", {
      token: user.token,
    });
    expect(sessions.status).toBe(200);
  });
});
