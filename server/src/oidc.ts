import { createHash, randomBytes, randomUUID } from "node:crypto";
import { getOAuthState } from "better-auth/api";
import { and, eq, gt, isNull } from "drizzle-orm";
import type { AppDb } from "./db/client.js";
import { invites, user, verification } from "./db/schema.js";
import { getAppSettings } from "./db/settings.js";

const FLOW_PREFIX = "oidc_flow:";
export const OIDC_FLOW_TTL_MS = 10 * 60_000;

export interface OidcFlow {
  mode: "browser" | "native";
  status: "pending" | "ready" | "failed";
  pollSecretHash: string;
  inviteId?: string;
  inviteClaimed?: boolean;
  authorizationUrl?: string;
  stateCookies?: string[];
  sessionToken?: string;
  userId?: string;
  error?: string;
}

function hashSecret(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function flowIdentifier(flowId: string): string {
  return `${FLOW_PREFIX}${flowId}`;
}

function releaseInvite(db: AppDb, flow: OidcFlow): void {
  if (!flow.inviteClaimed || !flow.inviteId) return;
  db.update(invites)
    .set({ usedAt: null })
    .where(and(eq(invites.id, flow.inviteId), isNull(invites.usedBy)))
    .run();
}

function deleteFlowRow(db: AppDb, flowId: string): void {
  db.delete(verification)
    .where(eq(verification.identifier, flowIdentifier(flowId)))
    .run();
}

export function createOidcFlow(
  db: AppDb,
  input: { mode: "browser" | "native"; inviteId?: string; now?: Date },
): { flowId: string; pollSecret: string; expiresAt: Date; flow: OidcFlow } {
  const now = input.now ?? new Date();
  const expiresAt = new Date(now.getTime() + OIDC_FLOW_TTL_MS);
  const flowId = randomBytes(24).toString("base64url");
  const pollSecret = randomBytes(32).toString("base64url");
  const flow: OidcFlow = {
    mode: input.mode,
    status: "pending",
    pollSecretHash: hashSecret(pollSecret),
    ...(input.inviteId ? { inviteId: input.inviteId } : {}),
  };
  db.insert(verification)
    .values({
      id: randomUUID(),
      identifier: flowIdentifier(flowId),
      value: JSON.stringify(flow),
      expiresAt,
      createdAt: now,
      updatedAt: now,
    })
    .run();
  return { flowId, pollSecret, expiresAt, flow };
}

export function getOidcFlow(db: AppDb, flowId: string, now: Date = new Date()): OidcFlow | null {
  const row = db
    .select()
    .from(verification)
    .where(eq(verification.identifier, flowIdentifier(flowId)))
    .get();
  if (!row) return null;
  if (row.expiresAt.getTime() <= now.getTime()) {
    const flow = JSON.parse(row.value) as OidcFlow;
    releaseInvite(db, flow);
    deleteFlowRow(db, flowId);
    return null;
  }
  return JSON.parse(row.value) as OidcFlow;
}

export function saveOidcFlow(db: AppDb, flowId: string, flow: OidcFlow): void {
  db.update(verification)
    .set({ value: JSON.stringify(flow), updatedAt: new Date() })
    .where(eq(verification.identifier, flowIdentifier(flowId)))
    .run();
}

export function consumeOidcFlow(db: AppDb, flowId: string): void {
  deleteFlowRow(db, flowId);
}

export function failOidcFlow(db: AppDb, flowId: string, error: string): OidcFlow | null {
  const flow = getOidcFlow(db, flowId);
  if (!flow) return null;
  if (flow.status === "pending") {
    flow.status = "failed";
    flow.error = error;
    releaseInvite(db, flow);
    saveOidcFlow(db, flowId, flow);
  }
  return flow;
}

export function markOidcFlowReady(
  db: AppDb,
  flowId: string,
  flow: OidcFlow,
  input: { sessionToken: string; userId: string },
): void {
  flow.status = "ready";
  flow.sessionToken = input.sessionToken;
  flow.userId = input.userId;
  if (flow.inviteClaimed && flow.inviteId) {
    db.update(invites)
      .set({ usedBy: input.userId })
      .where(and(eq(invites.id, flow.inviteId), isNull(invites.usedBy)))
      .run();
  }
  saveOidcFlow(db, flowId, flow);
}

export function verifyOidcPollSecret(flow: OidcFlow, pollSecret: string): boolean {
  return flow.pollSecretHash === hashSecret(pollSecret);
}

export async function validateOidcUserInfo(
  db: AppDb,
  input: { action: string; userId?: string },
): Promise<{ error: string; errorDescription?: string } | undefined> {
  if (input.action === "sign-in" || input.action === "link-account") {
    if (!input.userId)
      return { error: "account_not_linked", errorDescription: "Account not found" };
    const existing = db
      .select({ disabled: user.disabled })
      .from(user)
      .where(eq(user.id, input.userId))
      .get();
    if (existing?.disabled) {
      return { error: "account_disabled", errorDescription: "Account disabled" };
    }
    return undefined;
  }
  if (input.action !== "create-user") return undefined;

  const state = await getOAuthState();
  const flowId = state?.serverContext?.oidcFlowId;
  if (typeof flowId !== "string") {
    return { error: "oidc_flow_invalid", errorDescription: "OIDC flow not found" };
  }
  const flow = getOidcFlow(db, flowId);
  if (flow?.status !== "pending") {
    return { error: "oidc_flow_expired", errorDescription: "Sign-in flow expired" };
  }
  if (flow.inviteId) {
    const now = new Date();
    const claim = db
      .update(invites)
      .set({ usedAt: now })
      .where(and(eq(invites.id, flow.inviteId), isNull(invites.usedAt), gt(invites.expiresAt, now)))
      .run();
    if (claim.changes !== 1) {
      return { error: "invalid_invite", errorDescription: "Invalid or expired invite" };
    }
    flow.inviteClaimed = true;
    saveOidcFlow(db, flowId, flow);
    return undefined;
  }
  const settings = getAppSettings(db);
  if (!settings?.openRegistration) {
    return { error: "invite_required", errorDescription: "A valid invite is required" };
  }
  return undefined;
}

function cleanUsername(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9_.]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 30);
}

function stringClaim(profile: Record<string, unknown>, key: string): string {
  const value = profile[key];
  return typeof value === "string" ? value.trim() : "";
}

export function mapOidcProfile(
  db: AppDb,
  profile: Record<string, unknown>,
): { email: string; emailVerified?: boolean; username: string; name: string } {
  const rawEmail = stringClaim(profile, "email").toLowerCase();
  const email = rawEmail || `${randomUUID()}@users.invalid`;
  const emailLocal = email.endsWith("@users.invalid") ? "" : email.split("@")[0];
  const preferred =
    stringClaim(profile, "preferred_username") ||
    stringClaim(profile, "username") ||
    emailLocal ||
    stringClaim(profile, "name") ||
    stringClaim(profile, "sub");
  let base = cleanUsername(preferred);
  if (base.length < 3) {
    const sub = cleanUsername(stringClaim(profile, "sub"));
    base = cleanUsername(base ? `${base}_${sub}` : sub);
  }
  if (base.length < 3) base = "user";
  base = base.slice(0, 30);

  let username = base;
  for (let attempt = 1; attempt < 1000; attempt += 1) {
    const taken = db.select({ id: user.id }).from(user).where(eq(user.username, username)).get();
    if (!taken) break;
    const suffix = `_${attempt}`;
    username = `${base.slice(0, 30 - suffix.length)}${suffix}`;
  }
  const name = stringClaim(profile, "name").slice(0, 80) || username;
  return {
    email,
    ...(rawEmail ? {} : { emailVerified: false }),
    username,
    name,
  };
}
