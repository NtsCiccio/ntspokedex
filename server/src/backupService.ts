import { randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { type BackupFile, createBackup, rotateBackups } from "./backup.js";
import type { AppDb, SqliteDatabase } from "./db/client.js";
import { backupRuns } from "./db/schema.js";
import { getAppSettings } from "./db/settings.js";

export type BackupTrigger = "auto" | "admin";

export function runBackup(
  db: AppDb,
  sqlite: SqliteDatabase,
  backupDir: string,
  retention: number,
  trigger: BackupTrigger,
  now: Date = new Date(),
): BackupFile {
  const runId = randomUUID();
  db.insert(backupRuns)
    .values({
      id: runId,
      startedAt: now,
      status: "running",
      trigger,
    })
    .run();
  try {
    const backup = createBackup(sqlite, backupDir, { now });
    rotateBackups(backupDir, retention);
    db.update(backupRuns)
      .set({
        status: "success",
        filename: backup.filename,
        size: backup.size,
        finishedAt: new Date(),
      })
      .where(eq(backupRuns.id, runId))
      .run();
    return backup;
  } catch (error) {
    db.update(backupRuns)
      .set({
        status: "failed",
        error: error instanceof Error ? error.message : String(error),
        finishedAt: new Date(),
      })
      .where(eq(backupRuns.id, runId))
      .run();
    throw error;
  }
}

const DAY_MS = 86_400_000;

export function runAutoBackupIfDue(
  db: AppDb,
  sqlite: SqliteDatabase,
  backupDir: string,
  fallbackRetention: number,
  now: Date = new Date(),
): BackupFile | null {
  const last = db
    .select({ startedAt: backupRuns.startedAt })
    .from(backupRuns)
    .where(and(eq(backupRuns.trigger, "auto"), eq(backupRuns.status, "success")))
    .orderBy(desc(backupRuns.startedAt))
    .limit(1)
    .get();
  if (last && now.getTime() - last.startedAt.getTime() < DAY_MS) return null;
  const retention = getAppSettings(db)?.backupRetention ?? fallbackRetention;
  return runBackup(db, sqlite, backupDir, retention, "auto", now);
}
