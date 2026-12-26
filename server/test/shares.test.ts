import { afterEach, describe, expect, it } from "vitest";
import type { SyncMutation, SyncResponse } from "../src/sync.js";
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

function collectionUpsert(collectionId: string, name = "Collection"): SyncMutation {
  return { id: mutationId(), type: "collection.upsert", collectionId, name, order: 0 };
}

function pokemonSet(collectionId: string, dexId: number, form = "", shiny = false): SyncMutation {
  return {
    id: mutationId(),
    type: "pokemon.set",
    collectionId,
    dexId,
    form,
    shiny,
    owned: true,
  };
}

function cardSet(
  collectionId: string,
  cardId: string,
  quantity: number,
  options: { variant?: string; language?: string; condition?: string; dexIds?: number[] } = {},
): SyncMutation {
  return {
    id: mutationId(),
    type: "card.set",
    collectionId,
    cardId,
    variant: options.variant ?? "",
    language: options.language ?? "",
    condition: options.condition ?? "",
    quantity,
    dexIds: options.dexIds ?? [1],
  };
}

describe("sharing and comparison API", () => {
  it("lists members and manages read-only shares with owner checks", async () => {
    server = createTestServer();
    const admin = await bootstrapAdmin(server.instance);
    const member = await createInviteAndMember(server.instance, admin.token);
    const epoch = await infoEpoch(server.instance);
    const collectionId = crypto.randomUUID();

    await sync(server.instance, admin.token, epoch, 0, [
      collectionUpsert(collectionId, "Admin Main"),
      pokemonSet(collectionId, 25),
      cardSet(collectionId, "sv1-1", 2, { dexIds: [25] }),
    ]);

    const adminMembers = await jsonRequest(server.instance, "/api/v1/users", {
      token: admin.token,
    });
    const adminUsers = (
      (await adminMembers.json()) as { users: { id: string; username: string }[] }
    ).users;
    expect(adminUsers.map((item) => item.username)).toEqual(["member"]);
    expect(adminUsers[0]).not.toHaveProperty("email");

    const memberMembers = await jsonRequest(server.instance, "/api/v1/users", {
      token: member.token,
    });
    const memberUsers = (
      (await memberMembers.json()) as { users: { id: string; username: string }[] }
    ).users;
    expect(memberUsers.map((item) => item.username)).toEqual(["admin"]);

    const initialShares = await jsonRequest(
      server.instance,
      `/api/v1/collections/${collectionId}/shares`,
      { token: admin.token },
    );
    expect(await initialShares.json()).toEqual({ shares: [] });

    const share = await jsonRequest(
      server.instance,
      `/api/v1/collections/${collectionId}/shares/${member.userId}`,
      { method: "PUT", token: admin.token },
    );
    expect(share.status).toBe(200);
    const shareBody = (await share.json()) as {
      share: { userId: string; username: string; createdAt: string };
    };
    expect(shareBody.share).toMatchObject({ userId: member.userId, username: "member" });

    const repeated = await jsonRequest(
      server.instance,
      `/api/v1/collections/${collectionId}/shares/${member.userId}`,
      { method: "PUT", token: admin.token },
    );
    expect(repeated.status).toBe(200);
    expect(((await repeated.json()) as { share: { createdAt: string } }).share.createdAt).toBe(
      shareBody.share.createdAt,
    );

    const selfShare = await jsonRequest(
      server.instance,
      `/api/v1/collections/${collectionId}/shares/${admin.userId}`,
      { method: "PUT", token: admin.token },
    );
    expect(selfShare.status).toBe(400);
    expect(await selfShare.json()).toMatchObject({ code: "cannot_share_self" });

    const unknownShare = await jsonRequest(
      server.instance,
      `/api/v1/collections/${collectionId}/shares/${crypto.randomUUID()}`,
      { method: "PUT", token: admin.token },
    );
    expect(unknownShare.status).toBe(404);

    const sharedList = await jsonRequest(server.instance, "/api/v1/shared", {
      token: member.token,
    });
    const shared = (
      (await sharedList.json()) as {
        collections: { id: string; name: string; owner: { username: string } }[];
      }
    ).collections;
    expect(shared).toHaveLength(1);
    expect(shared[0]).toMatchObject({
      id: collectionId,
      name: "Admin Main",
      owner: { username: "admin" },
    });

    const sharedContents = await jsonRequest(
      server.instance,
      `/api/v1/shared/collections/${collectionId}`,
      { token: member.token },
    );
    expect(sharedContents.status).toBe(200);
    const contents = (
      (await sharedContents.json()) as {
        collection: {
          pokemon: { dexId: number }[];
          cards: { cardId: string; quantity: number; dexIds: number[] }[];
        };
      }
    ).collection;
    expect(contents.pokemon.map((entry) => entry.dexId)).toEqual([25]);
    expect(contents.cards).toEqual([
      { cardId: "sv1-1", variant: "", language: "", condition: "", quantity: 2, dexIds: [25] },
    ]);

    const memberShares = await jsonRequest(
      server.instance,
      `/api/v1/collections/${collectionId}/shares`,
      { token: member.token },
    );
    expect(memberShares.status).toBe(404);

    const memberWrite = await jsonRequest(server.instance, "/api/v1/sync", {
      token: member.token,
      body: {
        since: 0,
        epoch,
        mutations: [pokemonSet(collectionId, 1)],
      },
    });
    expect(memberWrite.status).toBe(404);

    const revoke = await jsonRequest(
      server.instance,
      `/api/v1/collections/${collectionId}/shares/${member.userId}`,
      { method: "DELETE", token: admin.token },
    );
    expect(revoke.status).toBe(204);

    const afterRevoke = await jsonRequest(server.instance, "/api/v1/shared", {
      token: member.token,
    });
    expect(((await afterRevoke.json()) as { collections: unknown[] }).collections).toEqual([]);

    const contentsAfterRevoke = await jsonRequest(
      server.instance,
      `/api/v1/shared/collections/${collectionId}`,
      { token: member.token },
    );
    expect(contentsAfterRevoke.status).toBe(404);

    const revokeAgain = await jsonRequest(
      server.instance,
      `/api/v1/collections/${collectionId}/shares/${member.userId}`,
      { method: "DELETE", token: admin.token },
    );
    expect(revokeAgain.status).toBe(404);
  });

  it("compares collections with card aggregation across language and condition", async () => {
    server = createTestServer();
    const admin = await bootstrapAdmin(server.instance);
    const member = await createInviteAndMember(server.instance, admin.token);
    const epoch = await infoEpoch(server.instance);
    const adminCollection = crypto.randomUUID();
    const memberCollection = crypto.randomUUID();

    await sync(server.instance, admin.token, epoch, 0, [
      collectionUpsert(adminCollection, "Mine"),
      pokemonSet(adminCollection, 1),
      pokemonSet(adminCollection, 25),
      cardSet(adminCollection, "card-1", 1, { language: "it", condition: "near mint" }),
      cardSet(adminCollection, "card-1", 1, { language: "en", condition: "mint" }),
      cardSet(adminCollection, "card-2", 1),
    ]);
    await sync(server.instance, member.token, epoch, 0, [
      collectionUpsert(memberCollection, "Theirs"),
      pokemonSet(memberCollection, 1),
      pokemonSet(memberCollection, 4),
      cardSet(memberCollection, "card-1", 1),
      cardSet(memberCollection, "card-3", 1),
    ]);

    const beforeShare = await jsonRequest(
      server.instance,
      `/api/v1/collections/${adminCollection}/compare/${memberCollection}`,
      { token: admin.token },
    );
    expect(beforeShare.status).toBe(404);

    await jsonRequest(
      server.instance,
      `/api/v1/collections/${memberCollection}/shares/${admin.userId}`,
      { method: "PUT", token: member.token },
    );

    const response = await jsonRequest(
      server.instance,
      `/api/v1/collections/${adminCollection}/compare/${memberCollection}`,
      { token: admin.token },
    );
    expect(response.status).toBe(200);
    const result = (await response.json()) as {
      mine: { id: string; name: string };
      other: { id: string; name: string; shared: boolean; owner: { username: string } };
      pokemon: {
        missing: { dexId: number }[];
        extra: { dexId: number }[];
        common: { dexId: number }[];
      };
      cards: {
        missing: { cardId: string; mine: number; other: number }[];
        extra: { cardId: string; mine: number; other: number }[];
        common: {
          cardId: string;
          mine: number;
          other: number;
          mineDuplicate: boolean;
          otherDuplicate: boolean;
        }[];
      };
    };
    expect(result.mine).toEqual({ id: adminCollection, name: "Mine" });
    expect(result.other).toMatchObject({
      id: memberCollection,
      name: "Theirs",
      shared: true,
      owner: { username: "member" },
    });
    expect(result.pokemon.missing.map((entry) => entry.dexId)).toEqual([4]);
    expect(result.pokemon.extra.map((entry) => entry.dexId)).toEqual([25]);
    expect(result.pokemon.common.map((entry) => entry.dexId)).toEqual([1]);
    expect(result.cards.missing).toEqual([
      {
        cardId: "card-3",
        variant: "",
        mine: 0,
        other: 1,
        mineDuplicate: false,
        otherDuplicate: false,
        dexIds: [1],
      },
    ]);
    expect(result.cards.extra).toEqual([
      {
        cardId: "card-2",
        variant: "",
        mine: 1,
        other: 0,
        mineDuplicate: false,
        otherDuplicate: false,
        dexIds: [1],
      },
    ]);
    expect(result.cards.common).toEqual([
      {
        cardId: "card-1",
        variant: "",
        mine: 2,
        other: 1,
        mineDuplicate: true,
        otherDuplicate: false,
        dexIds: [1],
      },
    ]);

    const memberCompare = await jsonRequest(
      server.instance,
      `/api/v1/collections/${memberCollection}/compare/${adminCollection}`,
      { token: member.token },
    );
    expect(memberCompare.status).toBe(404);
  });

  it("excludes disabled users from members and rejects sharing with them", async () => {
    server = createTestServer();
    const admin = await bootstrapAdmin(server.instance);
    const member = await createInviteAndMember(server.instance, admin.token);
    const epoch = await infoEpoch(server.instance);
    const collectionId = crypto.randomUUID();
    await sync(server.instance, admin.token, epoch, 0, [collectionUpsert(collectionId, "Main")]);

    const disabled = await jsonRequest(
      server.instance,
      `/api/v1/admin/users/${member.userId}/disable`,
      { token: admin.token, body: { disabled: true } },
    );
    expect(disabled.status).toBe(200);

    const members = await jsonRequest(server.instance, "/api/v1/users", {
      token: admin.token,
    });
    expect(await members.json()).toEqual({ users: [] });

    const share = await jsonRequest(
      server.instance,
      `/api/v1/collections/${collectionId}/shares/${member.userId}`,
      { method: "PUT", token: admin.token },
    );
    expect(share.status).toBe(404);
    expect(await share.json()).toMatchObject({ code: "user_not_found" });
  });

  it("keeps card variants separate when comparing collections", async () => {
    server = createTestServer();
    const admin = await bootstrapAdmin(server.instance);
    const member = await createInviteAndMember(server.instance, admin.token);
    const epoch = await infoEpoch(server.instance);
    const adminCollection = crypto.randomUUID();
    const memberCollection = crypto.randomUUID();

    await sync(server.instance, admin.token, epoch, 0, [
      collectionUpsert(adminCollection, "Mine"),
      cardSet(adminCollection, "card-1", 2, { variant: "holo" }),
      cardSet(adminCollection, "card-1", 1, { variant: "reverse" }),
    ]);
    await sync(server.instance, member.token, epoch, 0, [
      collectionUpsert(memberCollection, "Theirs"),
      cardSet(memberCollection, "card-1", 1, { variant: "holo" }),
      cardSet(memberCollection, "card-1", 2, { variant: "reverse" }),
    ]);
    const share = await jsonRequest(
      server.instance,
      `/api/v1/collections/${memberCollection}/shares/${admin.userId}`,
      { method: "PUT", token: member.token },
    );
    expect(share.status).toBe(200);

    const response = await jsonRequest(
      server.instance,
      `/api/v1/collections/${adminCollection}/compare/${memberCollection}`,
      { token: admin.token },
    );
    expect(response.status).toBe(200);
    const result = (await response.json()) as {
      cards: {
        missing: unknown[];
        extra: unknown[];
        common: {
          cardId: string;
          variant: string;
          mine: number;
          other: number;
          mineDuplicate: boolean;
          otherDuplicate: boolean;
        }[];
      };
    };
    expect(result.cards.missing).toEqual([]);
    expect(result.cards.extra).toEqual([]);
    expect(result.cards.common).toEqual([
      {
        cardId: "card-1",
        variant: "holo",
        mine: 2,
        other: 1,
        mineDuplicate: true,
        otherDuplicate: false,
        dexIds: [1],
      },
      {
        cardId: "card-1",
        variant: "reverse",
        mine: 1,
        other: 2,
        mineDuplicate: false,
        otherDuplicate: true,
        dexIds: [1],
      },
    ]);
  });

  it("removes shares when the owner deletes the collection", async () => {
    server = createTestServer();
    const admin = await bootstrapAdmin(server.instance);
    const member = await createInviteAndMember(server.instance, admin.token);
    const epoch = await infoEpoch(server.instance);
    const collectionId = crypto.randomUUID();

    await sync(server.instance, admin.token, epoch, 0, [collectionUpsert(collectionId)]);
    await jsonRequest(
      server.instance,
      `/api/v1/collections/${collectionId}/shares/${member.userId}`,
      { method: "PUT", token: admin.token },
    );
    await sync(server.instance, admin.token, epoch, 2, [
      { id: mutationId(), type: "collection.delete", collectionId },
    ]);

    const sharedList = await jsonRequest(server.instance, "/api/v1/shared", {
      token: member.token,
    });
    expect(((await sharedList.json()) as { collections: unknown[] }).collections).toEqual([]);
    const shares = await jsonRequest(
      server.instance,
      `/api/v1/collections/${collectionId}/shares`,
      { token: admin.token },
    );
    expect(shares.status).toBe(404);
  });
});
