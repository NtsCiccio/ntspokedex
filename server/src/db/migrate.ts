import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { type BackupFile, createBackup, rotateBackups } from "../backup.js";
import type { AppDb } from "./client.js";
import { backupRuns } from "./schema.js";

export interface MigrationOptions {
  db: AppDb;
  sqlite: Database.Database;
  migrationsFolder: string;
  backupDir: string;
  backupRetention: number;
  now?: Date;
}

export function hasPendingMigrations(sqlite: Database.Database, migrationsFolder: string): boolean {
  const migrations = readMigrationFiles({ migrationsFolder });
  if (migrations.length === 0) return false;
  const table = sqlite
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = '__drizzle_migrations'",
    )
    .get() as { name: string } | undefined;
  if (!table) return true;
  const last = sqlite
    .prepare("SELECT created_at FROM __drizzle_migrations ORDER BY created_at DESC LIMIT 1")
    .get() as { created_at: number } | undefined;
  if (!last) return true;
  return migrations.some((migration) => migration.folderMillis > last.created_at);
}

// A new installation has nothing to save: an empty snapshot could not be restored, and it would
// count as the daily backup.
function isEmptyDatabase(sqlite: Database.Database): boolean {
  return sqlite.prepare("SELECT 1 FROM sqlite_master LIMIT 1").get() === undefined;
}

function hasBackupRunsTable(sqlite: Database.Database): boolean {
  const row = sqlite
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'backup_runs'")
    .get() as { name: string } | undefined;
  return row !== undefined;
}

function recordBackup(db: AppDb, backup: BackupFile, now: Date): void {
  db.insert(backupRuns)
    .values({
      id: randomUUID(),
      startedAt: backup.createdAt,
      finishedAt: now,
      status: "success",
      filename: backup.filename,
      size: backup.size,
      trigger: "auto",
    })
    .run();
}

// A pre-migration backup is mandatory: if it fails, migrations never run.
export function migrateWithBackup(options: MigrationOptions): BackupFile | null {
  const now = options.now ?? new Date();
  let backup: BackupFile | null = null;
  if (
    !isEmptyDatabase(options.sqlite) &&
    hasPendingMigrations(options.sqlite, options.migrationsFolder)
  ) {
    backup = createBackup(options.sqlite, options.backupDir, { now });
    rotateBackups(options.backupDir, options.backupRetention);
  }
  migrate(options.db, { migrationsFolder: options.migrationsFolder });
  if (backup && hasBackupRunsTable(options.sqlite)) {
    recordBackup(options.db, backup, now);
  }
  return backup;
}
