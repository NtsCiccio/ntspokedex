import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { count, eq } from "drizzle-orm";
import type { AppDb } from "./client.js";
import { appSettings, user } from "./schema.js";

export const SETTINGS_ID = 1;

export type AppSettingsRow = typeof appSettings.$inferSelect;

export interface AppSettingsDefaults {
  groupName: string;
  backupRetention: number;
  minAppVersion: string;
}

export function getAppSettings(db: AppDb): AppSettingsRow | undefined {
  return db.select().from(appSettings).where(eq(appSettings.id, SETTINGS_ID)).get();
}

export function ensureAppSettings(db: AppDb, defaults: AppSettingsDefaults): AppSettingsRow {
  const existing = getAppSettings(db);
  if (existing) return existing;
  const now = new Date();
  db.insert(appSettings)
    .values({
      id: SETTINGS_ID,
      groupName: defaults.groupName,
      openRegistration: false,
      backupRetention: defaults.backupRetention,
      serverEpoch: randomUUID(),
      minAppVersion: defaults.minAppVersion,
      createdAt: now,
      updatedAt: now,
    })
    .run();
  const created = getAppSettings(db);
  if (!created) throw new Error("failed to create app settings");
  return created;
}

export function updateAppSettings(
  db: AppDb,
  patch: Partial<
    Pick<AppSettingsRow, "groupName" | "openRegistration" | "backupRetention" | "minAppVersion">
  >,
): AppSettingsRow {
  db.update(appSettings)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(appSettings.id, SETTINGS_ID))
    .run();
  const updated = getAppSettings(db);
  if (!updated) throw new Error("app settings missing");
  return updated;
}

export function rotateServerEpoch(db: AppDb): string {
  const next = randomUUID();
  db.update(appSettings)
    .set({ serverEpoch: next, updatedAt: new Date() })
    .where(eq(appSettings.id, SETTINGS_ID))
    .run();
  return next;
}

export function hashSetupCode(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}

function adminCount(db: AppDb): number {
  const row = db.select({ value: count() }).from(user).where(eq(user.role, "admin")).get();
  return row?.value ?? 0;
}

export function hasAdmin(db: AppDb): boolean {
  return adminCount(db) > 0;
}

// Returns the plaintext code only while no admin exists and a fresh code is stored.
export function ensureAdminSetupCode(db: AppDb): string | null {
  if (hasAdmin(db)) {
    db.update(appSettings)
      .set({ setupCodeHash: null, updatedAt: new Date() })
      .where(eq(appSettings.id, SETTINGS_ID))
      .run();
    return null;
  }
  const code = randomBytes(4).toString("hex").toUpperCase();
  db.update(appSettings)
    .set({ setupCodeHash: hashSetupCode(code), updatedAt: new Date() })
    .where(eq(appSettings.id, SETTINGS_ID))
    .run();
  return code;
}

export function verifySetupCode(db: AppDb, code: string): boolean {
  const settings = getAppSettings(db);
  if (!settings?.setupCodeHash) return false;
  const expected = Buffer.from(settings.setupCodeHash, "hex");
  const actual = Buffer.from(hashSetupCode(code.trim().toUpperCase()), "hex");
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function clearSetupCode(db: AppDb): void {
  db.update(appSettings)
    .set({ setupCodeHash: null, updatedAt: new Date() })
    .where(eq(appSettings.id, SETTINGS_ID))
    .run();
}
