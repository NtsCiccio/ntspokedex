import type { SyncMutation, SyncResponse, SyncUser } from "@/lib/syncModel";
import { isNewerVersion } from "@/lib/updates";
import packageJson from "../../package.json";

export class SyncApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export interface ServerInfo {
  apiVersion: number;
  serverVersion: string;
  groupName: string;
  minAppVersion: string;
  serverEpoch: string;
}

export interface ServerCollectionMeta {
  id: string;
  name: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  rev: number;
}

export interface SessionInfo {
  id: string;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  ipAddress: string | null;
  userAgent: string | null;
  current?: boolean;
}

export interface AuthResult {
  token: string;
  user: SyncUser;
}

export interface MemberInfo {
  id: string;
  username: string;
  displayUsername: string;
  name: string;
}

export interface ShareInfo extends MemberInfo {
  userId: string;
  createdAt: string;
}

export interface SharedCollectionSummary {
  id: string;
  name: string;
  sortOrder: number;
  owner: MemberInfo;
  sharedAt: string;
  updatedAt: string;
}

export interface SharedCollectionContents {
  id: string;
  name: string;
  owner: MemberInfo;
  updatedAt: string;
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

export interface AdminUser {
  id: string;
  username: string | null;
  displayUsername: string | null;
  name: string;
  email: string | null;
  role: "admin" | "member";
  disabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdminInvite {
  id: string;
  createdBy: string;
  createdAt: string;
  expiresAt: string;
  usedAt: string | null;
  usedBy: string | null;
  used: boolean;
  expired: boolean;
}

export interface CreatedInvite {
  id: string;
  token: string;
  expiresAt: string;
  createdAt: string;
}

export interface AdminSettings {
  groupName: string;
  openRegistration: boolean;
  backupRetention: number;
  smtpConfigured: boolean;
  oidcConfigured: boolean;
}

export interface AdminBackupRun {
  id: string;
  startedAt: string;
  finishedAt: string | null;
  status: "running" | "success" | "failed";
  filename: string | null;
  size: number | null;
  trigger: "auto" | "admin";
  error: string | null;
}

export interface AdminBackupFile {
  filename: string;
  size: number;
  createdAt: string;
}

export interface AdminBackupList {
  backups: AdminBackupRun[];
  files: AdminBackupFile[];
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  token?: string | null;
}

async function request<T>(
  baseUrl: string,
  path: string,
  options: RequestOptions = {},
): Promise<{ data: T; response: Response }> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  let response: Response;
  try {
    response = await fetch(`${baseUrl.replace(/\/+$/, "")}${path}`, {
      method: options.method ?? (options.body !== undefined ? "POST" : "GET"),
      headers,
      credentials: "include",
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch (error) {
    throw new SyncApiError(
      0,
      "network_error",
      error instanceof Error ? error.message : "Network error",
    );
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { code?: string; message?: string };
    throw new SyncApiError(
      response.status,
      body.code ?? "request_failed",
      body.message ?? `Request failed (${response.status})`,
    );
  }
  if (response.status === 204) return { data: null as T, response };
  const data = (await response.json()) as T;
  return { data, response };
}

function localHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}

export function normalizeServerUrl(raw: string): string {
  const trimmed = raw.trim();
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new SyncApiError(0, "invalid_server_url", "Invalid server URL");
  }
  if (url.username || url.password) {
    throw new SyncApiError(0, "invalid_server_url", "Server URL must not contain credentials");
  }
  if (url.pathname !== "/" || url.search || url.hash) {
    throw new SyncApiError(0, "invalid_server_url", "Server URL must be the root of a hostname");
  }
  const isLocalHttp = url.protocol === "http:" && localHost(url.hostname);
  if (url.protocol !== "https:" && !(isLocalHttp && import.meta.env.DEV)) {
    throw new SyncApiError(0, "invalid_server_url", "Server URL must use HTTPS");
  }
  return url.origin;
}

export function assertServerCompatible(
  info: Pick<ServerInfo, "apiVersion" | "minAppVersion">,
  appVersion: string = packageJson.version,
): void {
  if (info.apiVersion !== 1) {
    throw new SyncApiError(426, "server_incompatible", "Unsupported server API version");
  }
  if (isNewerVersion(info.minAppVersion, appVersion)) {
    throw new SyncApiError(426, "app_outdated", "App update required by this server");
  }
}

export async function getServerInfo(baseUrl: string): Promise<ServerInfo> {
  const { data } = await request<ServerInfo>(baseUrl, "/api/v1/info");
  assertServerCompatible(data);
  return data;
}

export async function login(
  baseUrl: string,
  username: string,
  password: string,
): Promise<AuthResult> {
  const { data, response } = await request<{ token?: string; user?: { id: string } }>(
    baseUrl,
    "/api/v1/auth/login",
    { body: { username, password } },
  );
  const token = response.headers.get("set-auth-token") ?? data.token;
  if (!token) throw new SyncApiError(500, "missing_token", "Login response had no token");
  const me = await getMe(baseUrl, token);
  return { token, user: me };
}

export async function register(
  baseUrl: string,
  input: { username: string; password: string; email?: string; invite?: string },
): Promise<AuthResult> {
  const body: Record<string, string> = {
    username: input.username,
    password: input.password,
  };
  if (input.email?.trim()) body.email = input.email.trim();
  if (input.invite?.trim()) body.invite = input.invite.trim();
  const { data, response } = await request<{ token?: string; user?: { id: string } }>(
    baseUrl,
    "/api/v1/auth/register",
    { body },
  );
  const token = response.headers.get("set-auth-token") ?? data.token;
  if (!token) throw new SyncApiError(500, "missing_token", "Registration response had no token");
  const me = await getMe(baseUrl, token);
  return { token, user: me };
}

export interface OidcAvailability {
  oidc: { displayName: string } | null;
  inviteRequired: boolean;
}

export interface OidcStartResult {
  flowId: string;
  pollSecret: string;
  authorizationUrl?: string;
  launchUrl?: string;
  expiresAt: string;
}

export type OidcPollResult =
  | { status: "pending" }
  | { status: "complete"; token: string }
  | { status: "failed"; error: string };

export async function getOidcAvailability(baseUrl: string): Promise<OidcAvailability> {
  const { data } = await request<OidcAvailability>(baseUrl, "/api/v1/auth/oidc/config");
  return data;
}

export async function startOidc(
  baseUrl: string,
  input: { mode: "browser" | "native"; invite?: string },
): Promise<OidcStartResult> {
  const { data } = await request<OidcStartResult>(baseUrl, "/api/v1/auth/oidc/start", {
    body: input,
  });
  return data;
}

export async function pollOidc(
  baseUrl: string,
  flowId: string,
  pollSecret: string,
): Promise<OidcPollResult> {
  const { data } = await request<OidcPollResult>(baseUrl, "/api/v1/auth/oidc/poll", {
    body: { flowId, pollSecret },
  });
  return data;
}

export async function getMe(baseUrl: string, token: string): Promise<SyncUser> {
  const { data } = await request<{
    user: { id: string; username: string | null; name: string; role: string };
  }>(baseUrl, "/api/v1/me", { token });
  return {
    id: data.user.id,
    username: data.user.username ?? data.user.name,
    role: data.user.role === "admin" ? "admin" : "member",
  };
}

export async function logout(baseUrl: string, token: string): Promise<void> {
  await request<null>(baseUrl, "/api/v1/auth/logout", { method: "POST", token });
}

export async function listSessions(baseUrl: string, token: string): Promise<SessionInfo[]> {
  const { data } = await request<{ sessions: SessionInfo[] }>(baseUrl, "/api/v1/auth/sessions", {
    token,
  });
  return data.sessions;
}

export async function revokeSession(
  baseUrl: string,
  token: string,
  sessionId: string,
): Promise<void> {
  await request<null>(baseUrl, `/api/v1/auth/sessions/${encodeURIComponent(sessionId)}`, {
    method: "DELETE",
    token,
  });
}

export async function syncRequest(
  baseUrl: string,
  token: string,
  body: { since: number; epoch: string; mutations: SyncMutation[] },
): Promise<SyncResponse> {
  const { data } = await request<SyncResponse>(baseUrl, "/api/v1/sync", {
    token,
    body,
  });
  return data;
}

export async function listServerCollections(
  baseUrl: string,
  token: string,
): Promise<ServerCollectionMeta[]> {
  const { data } = await request<{ collections: ServerCollectionMeta[] }>(
    baseUrl,
    "/api/v1/collections",
    { token },
  );
  return data.collections;
}

export async function listUsers(baseUrl: string, token: string): Promise<MemberInfo[]> {
  const { data } = await request<{ users: MemberInfo[] }>(baseUrl, "/api/v1/users", { token });
  return data.users;
}

export async function listCollectionShares(
  baseUrl: string,
  token: string,
  collectionId: string,
): Promise<ShareInfo[]> {
  const { data } = await request<{ shares: ShareInfo[] }>(
    baseUrl,
    `/api/v1/collections/${encodeURIComponent(collectionId)}/shares`,
    { token },
  );
  return data.shares;
}

export async function shareCollection(
  baseUrl: string,
  token: string,
  collectionId: string,
  userId: string,
): Promise<ShareInfo> {
  const { data } = await request<{ share: ShareInfo }>(
    baseUrl,
    `/api/v1/collections/${encodeURIComponent(collectionId)}/shares/${encodeURIComponent(userId)}`,
    { method: "PUT", token },
  );
  return data.share;
}

export async function revokeCollectionShare(
  baseUrl: string,
  token: string,
  collectionId: string,
  userId: string,
): Promise<void> {
  await request<null>(
    baseUrl,
    `/api/v1/collections/${encodeURIComponent(collectionId)}/shares/${encodeURIComponent(userId)}`,
    { method: "DELETE", token },
  );
}

export async function listSharedCollections(
  baseUrl: string,
  token: string,
): Promise<SharedCollectionSummary[]> {
  const { data } = await request<{ collections: SharedCollectionSummary[] }>(
    baseUrl,
    "/api/v1/shared",
    { token },
  );
  return data.collections;
}

export async function getSharedCollection(
  baseUrl: string,
  token: string,
  collectionId: string,
): Promise<SharedCollectionContents> {
  const { data } = await request<{ collection: SharedCollectionContents }>(
    baseUrl,
    `/api/v1/shared/collections/${encodeURIComponent(collectionId)}`,
    { token },
  );
  return data.collection;
}

export async function compareCollections(
  baseUrl: string,
  token: string,
  mineId: string,
  otherId: string,
): Promise<CompareResult> {
  const { data } = await request<CompareResult>(
    baseUrl,
    `/api/v1/collections/${encodeURIComponent(mineId)}/compare/${encodeURIComponent(otherId)}`,
    { token },
  );
  return data;
}

export async function listAdminUsers(baseUrl: string, token: string): Promise<AdminUser[]> {
  const { data } = await request<{ users: AdminUser[] }>(baseUrl, "/api/v1/admin/users", {
    token,
  });
  return data.users;
}

export async function setAdminUserDisabled(
  baseUrl: string,
  token: string,
  userId: string,
  disabled: boolean,
): Promise<AdminUser> {
  const { data } = await request<{ user: AdminUser }>(
    baseUrl,
    `/api/v1/admin/users/${encodeURIComponent(userId)}/disable`,
    { token, body: { disabled } },
  );
  return data.user;
}

export async function listAdminUserSessions(
  baseUrl: string,
  token: string,
  userId: string,
): Promise<SessionInfo[]> {
  const { data } = await request<{ sessions: SessionInfo[] }>(
    baseUrl,
    `/api/v1/admin/users/${encodeURIComponent(userId)}/sessions`,
    { token },
  );
  return data.sessions;
}

export async function revokeAdminSession(
  baseUrl: string,
  token: string,
  sessionId: string,
): Promise<void> {
  await request<null>(baseUrl, `/api/v1/admin/sessions/${encodeURIComponent(sessionId)}`, {
    method: "DELETE",
    token,
  });
}

export async function listAdminInvites(baseUrl: string, token: string): Promise<AdminInvite[]> {
  const { data } = await request<{ invites: AdminInvite[] }>(baseUrl, "/api/v1/admin/invites", {
    token,
  });
  return data.invites;
}

export async function createAdminInvite(
  baseUrl: string,
  token: string,
  expiresInDays = 7,
): Promise<CreatedInvite> {
  const { data } = await request<{ invite: CreatedInvite }>(baseUrl, "/api/v1/admin/invites", {
    token,
    body: { expiresInDays },
  });
  return data.invite;
}

export async function revokeAdminInvite(
  baseUrl: string,
  token: string,
  inviteId: string,
): Promise<void> {
  await request<null>(baseUrl, `/api/v1/admin/invites/${encodeURIComponent(inviteId)}`, {
    method: "DELETE",
    token,
  });
}

export async function getAdminSettings(baseUrl: string, token: string): Promise<AdminSettings> {
  const { data } = await request<{ settings: AdminSettings }>(baseUrl, "/api/v1/admin/settings", {
    token,
  });
  return data.settings;
}

export async function updateAdminSettings(
  baseUrl: string,
  token: string,
  patch: Partial<Pick<AdminSettings, "groupName" | "openRegistration" | "backupRetention">>,
): Promise<AdminSettings> {
  const { data } = await request<{ settings: AdminSettings }>(baseUrl, "/api/v1/admin/settings", {
    method: "PUT",
    token,
    body: patch,
  });
  return data.settings;
}

export async function listAdminBackups(baseUrl: string, token: string): Promise<AdminBackupList> {
  const { data } = await request<AdminBackupList>(baseUrl, "/api/v1/admin/backups", { token });
  return data;
}

export async function createAdminBackup(baseUrl: string, token: string): Promise<AdminBackupFile> {
  const { data } = await request<{ backup: AdminBackupFile }>(baseUrl, "/api/v1/admin/backups", {
    token,
    body: {},
  });
  return data.backup;
}
