import { randomBytes, randomUUID } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

export interface BackupFile {
  filename: string;
  path: string;
  size: number;
  createdAt: Date;
}

function compactTimestamp(date: Date): string {
  return date.toISOString().replace(/[-:.]/g, "");
}

// VACUUM INTO produces a consistent snapshot without copying an open WAL database.
export function createBackup(
  sqlite: Database.Database,
  backupDir: string,
  options: { now?: Date; prefix?: string } = {},
): BackupFile {
  mkdirSync(backupDir, { recursive: true });
  const now = options.now ?? new Date();
  const prefix = options.prefix ?? "pokedex";
  const filename = `${prefix}-${compactTimestamp(now)}-${randomBytes(3).toString("hex")}.sqlite`;
  const destination = path.join(backupDir, filename);
  const escaped = destination.replace(/'/g, "''");
  sqlite.exec(`VACUUM INTO '${escaped}'`);
  const size = statSync(destination).size;
  return { filename, path: destination, size, createdAt: now };
}

export function listBackupFiles(backupDir: string): BackupFile[] {
  if (!existsSync(backupDir)) return [];
  return readdirSync(backupDir)
    .filter((name) => /^pokedex-.*\.sqlite$/.test(name))
    .sort()
    .reverse()
    .map((filename) => {
      const filePath = path.join(backupDir, filename);
      const stats = statSync(filePath);
      return { filename, path: filePath, size: stats.size, createdAt: stats.mtime };
    });
}

export function rotateBackups(backupDir: string, retention: number): string[] {
  const keep = Math.max(1, retention);
  const files = listBackupFiles(backupDir);
  const removed: string[] = [];
  for (const file of files.slice(keep)) {
    rmSync(file.path, { force: true });
    removed.push(file.filename);
  }
  return removed;
}

function verifySqliteFile(filePath: string): void {
  if (!existsSync(filePath)) throw new Error(`backup file not found: ${filePath}`);
  const probe = new Database(filePath, { readonly: true, fileMustExist: true });
  try {
    const result = probe.pragma("integrity_check", { simple: true });
    if (result !== "ok") throw new Error(`backup integrity check failed: ${String(result)}`);
  } finally {
    probe.close();
  }
}

// Restoring rotates the server epoch so clients perform a full resync.
export function restoreBackup(options: {
  backupPath: string;
  databasePath: string;
  backupDir: string;
  backupRetention: number;
  now?: Date;
}): { serverEpoch: string; preRestoreBackup?: BackupFile } {
  if (options.databasePath === ":memory:") throw new Error("cannot restore an in-memory database");
  verifySqliteFile(options.backupPath);

  let preRestoreBackup: BackupFile | undefined;
  if (existsSync(options.databasePath)) {
    const current = new Database(options.databasePath);
    try {
      preRestoreBackup = createBackup(current, options.backupDir, {
        now: options.now,
        prefix: "pre-restore",
      });
    } finally {
      current.close();
    }
  }

  mkdirSync(path.dirname(options.databasePath), { recursive: true });
  for (const suffix of ["-wal", "-shm"]) {
    rmSync(`${options.databasePath}${suffix}`, { force: true });
  }
  copyFileSync(options.backupPath, options.databasePath);

  const restored = new Database(options.databasePath);
  let serverEpoch: string;
  try {
    restored.pragma("foreign_keys = ON");
    serverEpoch = randomUUID();
    const result = restored
      .prepare("UPDATE app_settings SET server_epoch = ?, updated_at = ? WHERE id = 1")
      .run(serverEpoch, Date.now());
    if (result.changes !== 1) throw new Error("backup is missing app_settings");
  } finally {
    restored.close();
  }

  if (preRestoreBackup) {
    rotatePreRestoreBackups(options.backupDir, options.backupRetention);
  }
  return { serverEpoch, preRestoreBackup };
}

function rotatePreRestoreBackups(backupDir: string, retention: number): void {
  const files = readdirSync(backupDir)
    .filter((name) => /^pre-restore-.*\.sqlite$/.test(name))
    .sort()
    .reverse();
  for (const filename of files.slice(Math.max(1, retention))) {
    rmSync(path.join(backupDir, filename), { force: true });
  }
}
