import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { getSyncState, saveSyncState } from "@/lib/collectionDb";
import type { CollectionExportV2 } from "@/lib/collectionTransfer";
import { downloadBlob } from "@/lib/download";
import type { ConnectChoice } from "@/lib/syncConnect";
import {
  connectAccount,
  loginAndFetchContext,
  logoutWithChoice,
  registerAndFetchContext,
  syncNow as runSyncEngine,
  type SyncOptions,
  type SyncOutcome,
} from "@/lib/syncEngine";
import { emptySyncState, type SyncState } from "@/lib/syncModel";
import {
  type AuthResult,
  getServerInfo,
  listSessions,
  logout as logoutRequest,
  normalizeServerUrl,
  revokeSession,
  type ServerInfo,
  type SessionInfo,
  SyncApiError,
} from "@/services/syncApi";

export interface ConnectContext {
  baseUrl: string;
  auth: AuthResult;
  info: ServerInfo;
  localDocument: CollectionExportV2;
  serverCollectionIds: string[];
  choices: ConnectChoice[];
}

export interface SyncController {
  state: SyncState;
  busy: boolean;
  connect: ConnectContext | null;
  serverInfo: ServerInfo | null;
  sessions: SessionInfo[];
  error: string | null;
  checkServer: (rawUrl: string) => Promise<ServerInfo | null>;
  login: (rawUrl: string, username: string, password: string) => Promise<void>;
  register: (
    rawUrl: string,
    input: { username: string; password: string; invite?: string },
  ) => Promise<void>;
  confirmConnect: (choice: ConnectChoice) => Promise<void>;
  cancelConnect: () => Promise<void>;
  syncNow: () => Promise<void>;
  logout: (keepLocalData: boolean) => Promise<void>;
  refreshSessions: () => Promise<void>;
  revokeSession: (sessionId: string) => Promise<void>;
  notifyLocalChange: () => void;
  clearError: () => void;
}

const ERROR_KEYS: Record<string, string> = {
  invalid_credentials: "sync_error_invalid_credentials",
  invite_required: "sync_error_invite_required",
  invalid_invite: "sync_error_invalid_invite",
  validation_error: "sync_error_validation",
  network_error: "sync_error_network",
  invalid_server_url: "sync_error_invalid_server_url",
  server_incompatible: "sync_error_server_incompatible",
  app_outdated: "sync_error_app_outdated",
  backup_cancelled: "sync_backup_cancelled",
  epoch_mismatch: "sync_error_epoch",
  account_disabled: "sync_error_account_disabled",
};

function today(): string {
  return new Date().toISOString().split("T")[0];
}

interface UseSyncOptions {
  ready: boolean;
  onDataChanged: () => Promise<unknown> | undefined;
}

export function useSync({ ready, onDataChanged }: UseSyncOptions): SyncController {
  const { t } = useTranslation();
  const [state, setState] = useState<SyncState>(emptySyncState);
  const [busy, setBusy] = useState(false);
  const [connect, setConnect] = useState<ConnectContext | null>(null);
  const [serverInfo, setServerInfo] = useState<ServerInfo | null>(null);
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [error, setError] = useState<string | null>(null);

  const stateRef = useRef(state);
  stateRef.current = state;
  const inFlightRef = useRef<Promise<void> | null>(null);
  const timerRef = useRef<number | null>(null);

  const describeError = useCallback(
    (caught: unknown): string => {
      if (caught instanceof SyncApiError) {
        const key = ERROR_KEYS[caught.code] ?? "sync_error_generic";
        return t(key);
      }
      return t("sync_error_generic");
    },
    [t],
  );

  const refreshState = useCallback(async () => {
    const next = await getSyncState();
    setState(next);
    return next;
  }, []);

  useEffect(() => {
    let cancelled = false;
    getSyncState()
      .then((next) => {
        if (!cancelled) setState(next);
      })
      .catch((caught) => {
        console.error("failed to read sync state", caught);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const downloadBackup = useCallback(
    async (document: CollectionExportV2, prefix: string): Promise<boolean> => {
      try {
        const blob = new Blob([JSON.stringify(document, null, 2)], {
          type: "application/json",
        });
        const result = await downloadBlob(blob, `${prefix}-${today()}.json`);
        if (result === "saved") {
          toast.success(t("sync_backup_saved"));
          return true;
        }
        if (result === "failed") toast.error(t("download_error"));
        return false;
      } catch (caught) {
        console.error("failed to export backup before sync replacement", caught);
        toast.error(t("download_error"));
        return false;
      }
    },
    [t],
  );

  const engineOptions = useCallback(
    (): SyncOptions => ({
      onEpochBackup: async (document) => {
        toast.warning(t("sync_epoch_restore_notice"));
        return downloadBackup(document, "pokedex-backup");
      },
      onBackupLocal: (document) => downloadBackup(document, "pokedex-backup"),
      onBackupServer: (document) => downloadBackup(document, "pokedex-server-backup"),
    }),
    [downloadBackup, t],
  );

  const finishDataChange = useCallback(async () => {
    try {
      await onDataChanged();
    } catch (caught) {
      console.error("failed to reload collections after sync", caught);
    }
    await refreshState();
  }, [onDataChanged, refreshState]);

  const runSync = useCallback(
    async (manual: boolean): Promise<void> => {
      if (inFlightRef.current) return inFlightRef.current;
      const task = (async () => {
        setBusy(true);
        setError(null);
        try {
          const outcome: SyncOutcome = await runSyncEngine(engineOptions());
          await finishDataChange();
          if (manual) {
            if (outcome.status === "error" || outcome.status === "offline") {
              toast.error(t(outcome.status === "offline" ? "sync_offline" : "sync_failed"));
            } else if (outcome.status !== "not_connected") {
              toast.success(t("sync_success"));
            }
          }
        } catch (caught) {
          console.error("sync failed", caught);
          const message = describeError(caught);
          setError(message);
          if (manual) toast.error(message);
        } finally {
          setBusy(false);
        }
      })();
      inFlightRef.current = task;
      task.finally(() => {
        if (inFlightRef.current === task) inFlightRef.current = null;
      });
      return task;
    },
    [describeError, engineOptions, finishDataChange, t],
  );

  const runSyncRef = useRef(runSync);
  runSyncRef.current = runSync;

  useEffect(() => {
    if (!ready || !state.token) return;
    void runSyncRef.current(false);
  }, [ready, state.token]);

  useEffect(() => {
    const onOnline = () => {
      if (stateRef.current.token) void runSyncRef.current(false);
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, []);

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    },
    [],
  );

  const notifyLocalChange = useCallback(() => {
    if (!stateRef.current.token) return;
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      if (stateRef.current.token) void runSyncRef.current(false);
    }, 1000);
  }, []);

  const checkServer = useCallback(
    async (rawUrl: string): Promise<ServerInfo | null> => {
      setBusy(true);
      setError(null);
      setServerInfo(null);
      try {
        const baseUrl = normalizeServerUrl(rawUrl);
        const info = await getServerInfo(baseUrl);
        const current = await getSyncState();
        if (!current.token) {
          const next = { ...current, serverUrl: baseUrl };
          await saveSyncState(next);
          setState(next);
        }
        setServerInfo(info);
        return info;
      } catch (caught) {
        setError(describeError(caught));
        return null;
      } finally {
        setBusy(false);
      }
    },
    [describeError],
  );

  const login = useCallback(
    async (rawUrl: string, username: string, password: string) => {
      setBusy(true);
      setError(null);
      try {
        const baseUrl = normalizeServerUrl(rawUrl);
        const context = await loginAndFetchContext(baseUrl, username, password);
        const current = await getSyncState();
        const next = { ...current, serverUrl: baseUrl };
        await saveSyncState(next);
        setState(next);
        setServerInfo(context.info);
        setConnect({ baseUrl, ...context });
      } catch (caught) {
        setError(describeError(caught));
      } finally {
        setBusy(false);
      }
    },
    [describeError],
  );

  const register = useCallback(
    async (rawUrl: string, input: { username: string; password: string; invite?: string }) => {
      setBusy(true);
      setError(null);
      try {
        const baseUrl = normalizeServerUrl(rawUrl);
        const context = await registerAndFetchContext(baseUrl, input);
        const current = await getSyncState();
        const next = { ...current, serverUrl: baseUrl };
        await saveSyncState(next);
        setState(next);
        setServerInfo(context.info);
        setConnect({ baseUrl, ...context });
      } catch (caught) {
        setError(describeError(caught));
      } finally {
        setBusy(false);
      }
    },
    [describeError],
  );

  const confirmConnect = useCallback(
    async (choice: ConnectChoice) => {
      const context = connect;
      if (!context) return;
      setBusy(true);
      setError(null);
      try {
        const outcome = await connectAccount({
          baseUrl: context.baseUrl,
          auth: context.auth,
          choice,
          localDocument: context.localDocument,
          serverCollectionIds: context.serverCollectionIds,
          options: engineOptions(),
        });
        setConnect(null);
        await finishDataChange();
        if (outcome.status === "error" || outcome.status === "offline") {
          toast.error(t(outcome.status === "offline" ? "sync_offline" : "sync_failed"));
        } else {
          toast.success(t("sync_connected"));
        }
      } catch (caught) {
        console.error("failed to connect account", caught);
        const message = describeError(caught);
        setError(message);
        if (!(caught instanceof SyncApiError && caught.code === "backup_cancelled")) {
          toast.error(message);
        }
      } finally {
        setBusy(false);
      }
    },
    [connect, describeError, engineOptions, finishDataChange, t],
  );

  const cancelConnect = useCallback(async () => {
    const context = connect;
    setConnect(null);
    if (!context) return;
    try {
      await logoutRequest(context.baseUrl, context.auth.token);
    } catch (caught) {
      console.warn("failed to close unused server session", caught);
    }
  }, [connect]);

  const syncNow = useCallback(async () => {
    await runSync(true);
  }, [runSync]);

  const logout = useCallback(
    async (keepLocalData: boolean) => {
      setBusy(true);
      setError(null);
      try {
        await logoutWithChoice({ keepLocalData });
        setSessions([]);
        await finishDataChange();
      } catch (caught) {
        console.error("failed to log out", caught);
        setError(describeError(caught));
        toast.error(describeError(caught));
      } finally {
        setBusy(false);
      }
    },
    [describeError, finishDataChange],
  );

  const refreshSessions = useCallback(async () => {
    const current = stateRef.current;
    if (!current.serverUrl || !current.token) {
      setSessions([]);
      return;
    }
    try {
      setSessions(await listSessions(current.serverUrl, current.token));
    } catch (caught) {
      console.error("failed to list sessions", caught);
      setError(describeError(caught));
    }
  }, [describeError]);

  const revokeSessionAction = useCallback(
    async (sessionId: string) => {
      const current = stateRef.current;
      if (!current.serverUrl || !current.token) return;
      setError(null);
      try {
        await revokeSession(current.serverUrl, current.token, sessionId);
        setSessions(await listSessions(current.serverUrl, current.token));
      } catch (caught) {
        console.error("failed to revoke session", caught);
        setError(describeError(caught));
        toast.error(describeError(caught));
      }
    },
    [describeError],
  );

  const clearError = useCallback(() => setError(null), []);

  return {
    state,
    busy,
    connect,
    serverInfo,
    sessions,
    error,
    checkServer,
    login,
    register,
    confirmConnect,
    cancelConnect,
    syncNow,
    logout,
    refreshSessions,
    revokeSession: revokeSessionAction,
    notifyLocalChange,
    clearError,
  };
}
