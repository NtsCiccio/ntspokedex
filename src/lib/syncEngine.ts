import {
  type AuthResult,
  getServerInfo,
  listServerCollections,
  login as loginRequest,
  logout as logoutRequest,
  register as registerRequest,
  type ServerInfo,
  SyncApiError,
  syncRequest,
} from "@/services/syncApi";
import {
  exclusive,
  getCollectionDocument,
  getSyncState,
  patchSyncState,
  saveSyncState,
  writeAllData,
} from "./collectionDb";
import type { CollectionExportV2 } from "./collectionTransfer";
import { type ConnectChoice, connectChoices, prepareConnectPlan } from "./syncConnect";
import {
  applyPendingMutations,
  applyServerChanges,
  emptyDocument,
  emptySyncState,
  SYNC_BATCH_LIMIT,
  type SyncState,
} from "./syncModel";

export interface SyncOptions {
  onEpochBackup?: (document: CollectionExportV2) => Promise<boolean>;
  onBackupLocal?: (document: CollectionExportV2) => Promise<boolean>;
  onBackupServer?: (document: CollectionExportV2) => Promise<boolean>;
}

export interface SyncOutcome {
  status: SyncState["lastSyncStatus"] | "not_connected";
  pending: number;
  error: string | null;
}

function outcomeFromState(state: SyncState): SyncOutcome {
  return {
    status: state.token ? state.lastSyncStatus : "not_connected",
    pending: state.pending.length,
    error: state.lastError,
  };
}

export async function pullServerDocument(
  baseUrl: string,
  token: string,
  epoch: string,
): Promise<{ document: CollectionExportV2; rev: number }> {
  let document = emptyDocument();
  let since = 0;
  let rev = 0;
  for (let page = 0; page < 1000; page += 1) {
    const response = await syncRequest(baseUrl, token, { since, epoch, mutations: [] });
    if (response.epoch !== epoch) {
      throw new SyncApiError(409, "epoch_mismatch", "Server epoch changed during pull");
    }
    document = applyServerChanges(document, response.changes);
    rev = response.rev;
    if (!response.hasMore) return { document, rev };
    since = response.nextSince;
  }
  throw new SyncApiError(500, "sync_loop", "Too many sync pages");
}

async function epochFullResync(
  state: SyncState,
  info: ServerInfo,
  options: SyncOptions,
): Promise<void> {
  const token = state.token;
  if (!token) throw new SyncApiError(401, "unauthorized", "Not logged in");
  const localDocument = await getCollectionDocument();
  if (options.onEpochBackup) {
    const allowed = await options.onEpochBackup(localDocument);
    if (allowed === false) {
      throw new SyncApiError(0, "backup_cancelled", "Backup cancelled");
    }
  }
  const server = await pullServerDocument(state.serverUrl, token, info.serverEpoch);
  await exclusive(async () => {
    // the pull can take seconds: overlay what is queued now, not what was queued before it
    const current = await getSyncState();
    await writeAllData(applyPendingMutations(server.document, current.pending), {
      ...current,
      epoch: info.serverEpoch,
      since: server.rev,
      lastSyncStatus: "syncing",
      lastError: null,
    });
  });
}

async function pushAndPull(state: SyncState): Promise<SyncState> {
  let since = state.since;
  const { epoch, token, serverUrl } = state;
  if (!epoch || !token) throw new SyncApiError(401, "unauthorized", "Not logged in");

  for (let loop = 0; loop < 1000; loop += 1) {
    const batch = (await getSyncState()).pending.slice(0, SYNC_BATCH_LIMIT);
    const response = await syncRequest(serverUrl, token, { since, epoch, mutations: batch });
    if (response.epoch !== epoch) {
      throw new SyncApiError(409, "epoch_mismatch", "Server epoch changed");
    }
    since = response.hasMore ? response.nextSince : response.rev;

    const sent = new Set(batch.map((mutation) => mutation.id));
    const remaining = await exclusive(async () => {
      const current = await getSyncState();
      const pending = current.pending.filter((mutation) => !sent.has(mutation.id));
      const next = { ...current, pending, since, lastSyncAt: Date.now() };
      if (response.changes.length > 0) {
        const withServer = applyServerChanges(await getCollectionDocument(), response.changes);
        await writeAllData(applyPendingMutations(withServer, pending), next);
      } else {
        await saveSyncState(next);
      }
      return pending.length;
    });

    if (!response.hasMore && (remaining === 0 || batch.length === 0)) break;
  }

  return patchSyncState({ lastSyncAt: Date.now(), lastSyncStatus: "idle", lastError: null });
}

export async function syncNow(options: SyncOptions = {}): Promise<SyncOutcome> {
  let state = await getSyncState();
  if (!state.serverUrl || !state.token || !state.user) {
    return { status: "not_connected", pending: state.pending.length, error: null };
  }
  state = await patchSyncState({ lastSyncStatus: "syncing", lastError: null });
  let retriedEpoch = false;

  try {
    while (true) {
      try {
        const info = await getServerInfo(state.serverUrl);
        if (state.epoch && info.serverEpoch !== state.epoch) {
          await epochFullResync(state, info, options);
          state = await getSyncState();
        } else if (!state.epoch) {
          state = await patchSyncState({ epoch: info.serverEpoch, since: 0 });
        }
        const done = await pushAndPull(state);
        return outcomeFromState(done);
      } catch (error) {
        if (
          error instanceof SyncApiError &&
          error.code === "epoch_mismatch" &&
          !retriedEpoch &&
          state.token
        ) {
          retriedEpoch = true;
          const info = await getServerInfo(state.serverUrl);
          await epochFullResync(state, info, options);
          state = await getSyncState();
          continue;
        }
        throw error;
      }
    }
  } catch (error) {
    const offline =
      error instanceof SyncApiError
        ? error.status === 0 && error.code === "network_error"
        : error instanceof TypeError;
    const message = error instanceof Error ? error.message : String(error);
    const failed = await patchSyncState({
      lastSyncStatus: offline ? "offline" : "error",
      lastError: message,
    });
    return outcomeFromState(failed);
  }
}

export async function connectAccount(input: {
  baseUrl: string;
  auth: AuthResult;
  choice: ConnectChoice;
  localDocument: CollectionExportV2;
  serverCollectionIds: string[];
  options?: SyncOptions;
}): Promise<SyncOutcome> {
  const options = input.options ?? {};
  const plan = prepareConnectPlan(input.choice, input.localDocument, input.serverCollectionIds);
  const info = await getServerInfo(input.baseUrl);

  if (plan.backup === "local") {
    const current = await getCollectionDocument();
    if (options.onBackupLocal) {
      const allowed = await options.onBackupLocal(current);
      if (allowed === false) {
        throw new SyncApiError(0, "backup_cancelled", "Backup cancelled");
      }
    }
  }
  if (plan.backup === "server") {
    const server = await pullServerDocument(input.baseUrl, input.auth.token, info.serverEpoch);
    if (options.onBackupServer) {
      const allowed = await options.onBackupServer(server.document);
      if (allowed === false) {
        throw new SyncApiError(0, "backup_cancelled", "Backup cancelled");
      }
    }
  }

  const next: SyncState = {
    ...emptySyncState(),
    serverUrl: input.baseUrl,
    token: input.auth.token,
    user: input.auth.user,
    epoch: info.serverEpoch,
    since: 0,
    pending: plan.pending,
  };
  await exclusive(async () => {
    if (plan.replaceLocal) await writeAllData(plan.localDocument, next);
    else await saveSyncState(next);
  });
  return syncNow(options);
}

async function fetchConnectContext(baseUrl: string, auth: AuthResult) {
  const [info, collections] = await Promise.all([
    getServerInfo(baseUrl),
    listServerCollections(baseUrl, auth.token),
  ]);
  const localDocument = await getCollectionDocument();
  return {
    auth,
    info,
    localDocument,
    serverCollectionIds: collections.map((collection) => collection.id),
    choices: connectChoices(localDocument, collections.length > 0),
  };
}

export async function loginAndFetchContext(baseUrl: string, username: string, password: string) {
  const auth = await loginRequest(baseUrl, username, password);
  return fetchConnectContext(baseUrl, auth);
}

export async function registerAndFetchContext(
  baseUrl: string,
  input: { username: string; password: string; invite?: string },
) {
  const auth = await registerRequest(baseUrl, input);
  return fetchConnectContext(baseUrl, auth);
}

export async function logoutAccount(): Promise<SyncState> {
  const state = await getSyncState();
  if (state.serverUrl && state.token) {
    try {
      await logoutRequest(state.serverUrl, state.token);
    } catch (error) {
      // Local logout still proceeds when the server is unreachable.
      console.warn("server logout failed", error);
    }
  }
  const next: SyncState = {
    ...emptySyncState(),
    serverUrl: state.serverUrl,
  };
  await saveSyncState(next);
  return next;
}

export interface LogoutChoice {
  keepLocalData: boolean;
}

export async function logoutWithChoice(choice: LogoutChoice): Promise<SyncState> {
  const next = await logoutAccount();
  if (!choice.keepLocalData) {
    await exclusive(() => writeAllData(emptyDocument()));
  }
  return { ...next, user: null };
}
