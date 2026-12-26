import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createCollection,
  DATABASE_NAME,
  getCollectionDocument,
  getCollectionState,
  getCollections,
  getSyncState,
  replaceAllData,
  saveSyncState,
  setCardQuantity,
  setPokemonOwned,
  setWishlistEntry,
} from "@/lib/collectionDb";
import {
  connectAccount,
  loginAndFetchContext,
  logoutWithChoice,
  oidcAndFetchContext,
  syncNow,
} from "@/lib/syncEngine";
import {
  applyServerChanges,
  emptyDocument,
  emptySyncState,
  type SyncResponse,
} from "@/lib/syncModel";
import {
  getMe,
  getServerInfo,
  listServerCollections,
  login,
  logout,
  SyncApiError,
  syncRequest,
} from "@/services/syncApi";

vi.mock("@/services/syncApi", async () => {
  const actual = await vi.importActual<typeof import("@/services/syncApi")>("@/services/syncApi");
  return {
    ...actual,
    getServerInfo: vi.fn(),
    getMe: vi.fn(),
    syncRequest: vi.fn(),
    login: vi.fn(),
    register: vi.fn(),
    listServerCollections: vi.fn(),
    logout: vi.fn(),
    listSessions: vi.fn(),
    revokeSession: vi.fn(),
  };
});

const serverInfo = {
  apiVersion: 1,
  serverVersion: "0.1.0",
  groupName: "Test",
  minAppVersion: "0.10.3",
  serverEpoch: "epoch-1",
};

async function resetDatabase() {
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DATABASE_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error ?? new Error("delete failed"));
    request.onblocked = () => reject(new Error("delete blocked"));
  });
}

async function seedLoggedIn(epoch = "epoch-1") {
  await saveSyncState({
    ...emptySyncState(),
    serverUrl: "https://pokedex.example.com",
    token: "token",
    user: { id: "u1", username: "admin", role: "admin" },
    epoch,
  });
}

function emptyResponse(overrides: Partial<SyncResponse> = {}): SyncResponse {
  return {
    rev: 1,
    epoch: "epoch-1",
    changes: [],
    hasMore: false,
    nextSince: 0,
    ...overrides,
  };
}

beforeEach(async () => {
  vi.restoreAllMocks();
  await resetDatabase();
  vi.mocked(getServerInfo).mockReset();
  vi.mocked(syncRequest).mockReset();
  vi.mocked(login).mockReset();
  vi.mocked(listServerCollections).mockReset();
  vi.mocked(logout).mockReset();
  vi.mocked(getServerInfo).mockResolvedValue(serverInfo);
  vi.mocked(logout).mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("sync engine", () => {
  it("queues local mutations only while logged in, including rule 12 changes", async () => {
    await createCollection("Main", "c1");
    expect((await getSyncState()).pending).toEqual([]);

    await seedLoggedIn();
    await setCardQuantity(
      "c1",
      { cardId: "sv1-1", variant: "", language: "", condition: "", dexIds: [1] },
      1,
    );
    await setWishlistEntry("c1", "pokemon", "pokemon:1", true);
    await setPokemonOwned("c1", { dexId: 1, form: "", shiny: false }, false);

    const state = await getSyncState();
    const types = state.pending.map((mutation) => mutation.type);
    expect(types).toContain("card.set");
    expect(types).toContain("pokemon.set");
    expect(types).toContain("wishlist.set");
    // Card implication added pokemon 1 as owned, then local removal removed card and pokemon.
    const cardMutations = state.pending.filter((mutation) => mutation.type === "card.set");
    expect(cardMutations.map((mutation) => mutation.quantity)).toEqual([1, 0]);
    const collection = await getCollectionState("c1");
    expect(collection.pokemon).toEqual([]);
    expect(collection.cards).toEqual([]);
  });

  it("reports offline and keeps pending mutations when the network fails", async () => {
    await createCollection("Main", "c1");
    await seedLoggedIn();
    await setPokemonOwned("c1", { dexId: 4, form: "", shiny: false }, true);
    vi.mocked(syncRequest).mockRejectedValue(
      new SyncApiError(0, "network_error", "Failed to fetch"),
    );

    const outcome = await syncNow();
    expect(outcome).toMatchObject({ status: "offline", pending: 1 });
    const state = await getSyncState();
    expect(state.pending).toHaveLength(1);
    expect(state.lastSyncStatus).toBe("offline");
    const doc = await getCollectionDocument();
    expect(doc.collections[0].pokemon).toEqual([{ dexId: 4, form: "", shiny: false }]);
  });

  it("pushes pending mutations, applies server changes and keeps pending local edits on top", async () => {
    await createCollection("Main", "c1");
    await seedLoggedIn();
    await setPokemonOwned("c1", { dexId: 1, form: "", shiny: false }, true);
    await setWishlistEntry("c1", "pokemon", "pokemon:1", true);

    const serverDoc = applyServerChanges(emptyDocument(), [
      {
        type: "collection",
        collectionId: "c1",
        name: "Main",
        sortOrder: 0,
        deletedAt: null,
        rev: 1,
      },
      {
        type: "pokemon",
        collectionId: "c1",
        dexId: 4,
        form: "",
        shiny: false,
        deletedAt: null,
        rev: 2,
      },
      {
        type: "pokemon",
        collectionId: "c1",
        dexId: 1,
        form: "",
        shiny: false,
        deletedAt: 5,
        rev: 3,
      },
    ]);
    expect(serverDoc.collections).toHaveLength(1);

    vi.mocked(syncRequest).mockResolvedValueOnce(
      emptyResponse({
        rev: 10,
        changes: [
          {
            type: "collection",
            collectionId: "c1",
            name: "Main",
            sortOrder: 0,
            deletedAt: null,
            rev: 8,
          },
          {
            type: "pokemon",
            collectionId: "c1",
            dexId: 4,
            form: "",
            shiny: false,
            deletedAt: null,
            rev: 9,
          },
          {
            type: "pokemon",
            collectionId: "c1",
            dexId: 1,
            form: "",
            shiny: false,
            deletedAt: 10,
            rev: 10,
          },
        ],
      }),
    );

    const outcome = await syncNow();
    expect(outcome).toMatchObject({ status: "idle", pending: 0 });
    const calls = vi.mocked(syncRequest).mock.calls;
    expect(calls).toHaveLength(1);
    expect(calls[0][2]).toMatchObject({ since: 0, epoch: "epoch-1" });
    expect(calls[0][2].mutations).toHaveLength(2);

    const doc = await getCollectionDocument();
    expect(doc.collections[0].pokemon.map((entry) => entry.dexId).sort()).toEqual([4]);
    expect(doc.collections[0].wishlist).toEqual([{ kind: "pokemon", itemKey: "pokemon:1" }]);
    const state = await getSyncState();
    expect(state.since).toBe(10);
    expect(state.epoch).toBe("epoch-1");
    expect(state.pending).toEqual([]);
    expect(state.lastSyncAt).toBeGreaterThan(0);
  });

  it("performs a full resync on epoch change, backing up first and preserving pending edits", async () => {
    await createCollection("Main", "c1");
    await seedLoggedIn("old-epoch");
    await setPokemonOwned("c1", { dexId: 1, form: "", shiny: false }, true);
    await setWishlistEntry("c1", "pokemon", "pokemon:1", true);

    vi.mocked(getServerInfo).mockResolvedValue({ ...serverInfo, serverEpoch: "new-epoch" });
    const backup = vi.fn().mockResolvedValue(true);
    vi.mocked(syncRequest)
      .mockResolvedValueOnce(
        emptyResponse({
          epoch: "new-epoch",
          rev: 5,
          changes: [
            {
              type: "collection",
              collectionId: "c1",
              name: "Server Main",
              sortOrder: 0,
              deletedAt: null,
              rev: 1,
            },
            {
              type: "pokemon",
              collectionId: "c1",
              dexId: 25,
              form: "",
              shiny: false,
              deletedAt: null,
              rev: 2,
            },
            {
              type: "pokemon",
              collectionId: "c1",
              dexId: 1,
              form: "",
              shiny: false,
              deletedAt: 3,
              rev: 3,
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        emptyResponse({
          epoch: "new-epoch",
          rev: 8,
          changes: [
            {
              type: "pokemon",
              collectionId: "c1",
              dexId: 1,
              form: "",
              shiny: false,
              deletedAt: null,
              rev: 6,
            },
            {
              type: "wishlist",
              collectionId: "c1",
              kind: "pokemon",
              itemKey: "pokemon:1",
              deletedAt: null,
              rev: 7,
            },
          ],
        }),
      );

    const outcome = await syncNow({ onEpochBackup: backup });
    expect(outcome).toMatchObject({ status: "idle", pending: 0 });
    expect(backup).toHaveBeenCalledTimes(1);
    const backupDoc = await backup.mock.calls[0][0];
    expect(backupDoc.collections[0].pokemon).toEqual([{ dexId: 1, form: "", shiny: false }]);

    const calls = vi.mocked(syncRequest).mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[0][2]).toMatchObject({ since: 0, epoch: "new-epoch", mutations: [] });
    expect(calls[1][2]).toMatchObject({ epoch: "new-epoch" });
    expect(calls[1][2].mutations).toHaveLength(2);

    const doc = await getCollectionDocument();
    expect(doc.collections[0].name).toBe("Server Main");
    expect(doc.collections[0].pokemon.map((entry) => entry.dexId).sort()).toEqual([1, 25]);
    expect(doc.collections[0].wishlist).toHaveLength(1);
    const state = await getSyncState();
    expect(state.epoch).toBe("new-epoch");
    expect(state.pending).toEqual([]);
  });

  it("aborts full resync when the automatic backup is cancelled", async () => {
    await createCollection("Main", "c1");
    await seedLoggedIn("old-epoch");
    vi.mocked(getServerInfo).mockResolvedValue({ ...serverInfo, serverEpoch: "new-epoch" });

    const outcome = await syncNow({ onEpochBackup: async () => false });
    expect(outcome.status).toBe("error");
    expect(vi.mocked(syncRequest)).not.toHaveBeenCalled();
    const state = await getSyncState();
    expect(state.epoch).toBe("old-epoch");
    expect((await getCollections()).map((item) => item.id)).toEqual(["c1"]);
  });

  it("connects with add, use server and overwrite server choices", async () => {
    await createCollection("Local", "local-c1");
    await setPokemonOwned("local-c1", { dexId: 1, form: "", shiny: false }, true);

    const backupLocal = vi.fn().mockResolvedValue(true);
    const backupServer = vi.fn().mockResolvedValue(true);
    const auth = { token: "token", user: { id: "u1", username: "admin", role: "admin" as const } };
    const localDocument = await getCollectionDocument();

    // overwrite_server: server state is backed up before deleting its collections and uploading local data.
    vi.mocked(syncRequest)
      .mockResolvedValueOnce(
        emptyResponse({
          rev: 1,
          changes: [
            {
              type: "collection",
              collectionId: "server-c1",
              name: "Server",
              sortOrder: 0,
              deletedAt: null,
              rev: 1,
            },
            {
              type: "pokemon",
              collectionId: "server-c1",
              dexId: 4,
              form: "",
              shiny: false,
              deletedAt: null,
              rev: 2,
            },
          ],
        }),
      )
      .mockResolvedValue(emptyResponse({ rev: 20 }));
    const overwrite = await connectAccount({
      baseUrl: "https://pokedex.example.com",
      auth,
      choice: "overwrite_server",
      localDocument,
      serverCollectionIds: ["server-c1"],
      options: { onBackupServer: backupServer, onBackupLocal: backupLocal },
    });
    expect(overwrite.status).toBe("idle");
    expect(backupServer).toHaveBeenCalledTimes(1);
    const serverBackup = backupServer.mock.calls[0][0];
    expect(serverBackup.collections[0].pokemon).toEqual([{ dexId: 4, form: "", shiny: false }]);
    const firstPush = vi
      .mocked(syncRequest)
      .mock.calls.find((call) => call[2].mutations.length > 0);
    expect(firstPush?.[2].mutations[0]).toMatchObject({
      type: "collection.delete",
      collectionId: "server-c1",
    });
    expect(firstPush?.[2].mutations.some((mutation) => mutation.type === "pokemon.set")).toBe(true);

    // use_server: local data is backed up, then local storage is replaced with server data.
    await replaceAllData(localDocument, { track: false });
    vi.mocked(syncRequest).mockReset();
    vi.mocked(syncRequest).mockResolvedValueOnce(
      emptyResponse({
        rev: 3,
        changes: [
          {
            type: "collection",
            collectionId: "server-c1",
            name: "Server",
            sortOrder: 0,
            deletedAt: null,
            rev: 1,
          },
        ],
      }),
    );
    vi.mocked(syncRequest).mockResolvedValue(emptyResponse({ rev: 3 }));
    const useServer = await connectAccount({
      baseUrl: "https://pokedex.example.com",
      auth,
      choice: "use_server",
      localDocument: await getCollectionDocument(),
      serverCollectionIds: ["server-c1"],
      options: { onBackupLocal: backupLocal },
    });
    expect(useServer.status).toBe("idle");
    expect(backupLocal).toHaveBeenCalled();
    const lastBackup = backupLocal.mock.calls[backupLocal.mock.calls.length - 1]?.[0];
    expect(lastBackup.collections[0].pokemon).toEqual([{ dexId: 1, form: "", shiny: false }]);
    const afterUseServer = await getCollectionDocument();
    expect(afterUseServer.collections.map((collection) => collection.id)).toEqual(["server-c1"]);

    // add: local collections get fresh ids and upload while server collections are kept.
    await resetDatabase();
    await createCollection("Local", "local-c1");
    await setPokemonOwned("local-c1", { dexId: 1, form: "", shiny: false }, true);
    vi.mocked(syncRequest).mockReset();
    vi.mocked(syncRequest).mockResolvedValue(emptyResponse({ rev: 9 }));
    const add = await connectAccount({
      baseUrl: "https://pokedex.example.com",
      auth,
      choice: "add",
      localDocument: await getCollectionDocument(),
      serverCollectionIds: ["server-c1"],
    });
    expect(add.status).toBe("idle");
    const requestCalls = vi.mocked(syncRequest).mock.calls;
    const pushCall = requestCalls[requestCalls.length - 1];
    expect(pushCall?.[2].mutations.every((mutation) => mutation.collectionId !== "local-c1")).toBe(
      true,
    );
    expect(pushCall?.[2].mutations.some((mutation) => mutation.type === "collection.delete")).toBe(
      false,
    );
  });

  it("prepares login context and choices from local and server data", async () => {
    await createCollection("Local", "local-c1");
    await setPokemonOwned("local-c1", { dexId: 1, form: "", shiny: false }, true);
    vi.mocked(login).mockResolvedValue({
      token: "token",
      user: { id: "u1", username: "admin", role: "admin" },
    });
    vi.mocked(listServerCollections).mockResolvedValue([
      {
        id: "server-c1",
        name: "Server",
        sortOrder: 0,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        rev: 1,
      },
    ]);
    const context = await loginAndFetchContext(
      "https://pokedex.example.com",
      "admin",
      "password123",
    );
    expect(context.choices).toEqual(["add", "use_server", "overwrite_server"]);
    expect(context.serverCollectionIds).toEqual(["server-c1"]);
    expect(context.localDocument.collections[0].pokemon).toHaveLength(1);
  });

  it("prepares the connect context from an OIDC session token", async () => {
    await createCollection("Local", "local-c1");
    await setPokemonOwned("local-c1", { dexId: 1, form: "", shiny: false }, true);
    vi.mocked(getMe).mockResolvedValue({
      id: "u2",
      username: "alice",
      role: "member",
    });
    vi.mocked(listServerCollections).mockResolvedValue([
      {
        id: "server-c1",
        name: "Server",
        sortOrder: 0,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        rev: 1,
      },
    ]);

    const context = await oidcAndFetchContext("https://pokedex.example.com", "oidc-token");

    expect(getMe).toHaveBeenCalledWith("https://pokedex.example.com", "oidc-token");
    expect(context.auth).toEqual({
      token: "oidc-token",
      user: { id: "u2", username: "alice", role: "member" },
    });
    expect(context.serverCollectionIds).toEqual(["server-c1"]);
    expect(context.choices).toEqual(["add", "use_server", "overwrite_server"]);
  });

  it("logs out keeping or removing local data", async () => {
    await createCollection("Main", "c1");
    await seedLoggedIn();
    await setPokemonOwned("c1", { dexId: 1, form: "", shiny: false }, true);

    const keep = await logoutWithChoice({ keepLocalData: true });
    expect(keep.token).toBeNull();
    expect(keep.user).toBeNull();
    expect((await getCollections()).map((collection) => collection.id)).toEqual(["c1"]);
    expect((await getCollectionState("c1")).pokemon).toHaveLength(1);

    await seedLoggedIn();
    await logoutWithChoice({ keepLocalData: false });
    expect(await getCollections()).toEqual([]);
  });
});
