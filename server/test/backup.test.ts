import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { createServer } from "../src/app.js";
import { createBackup, listBackupFiles, restoreBackup, rotateBackups } from "../src/backup.js";
import { runAutoBackupIfDue, runBackup } from "../src/backupService.js";
import { appSettings } from "../src/db/schema.js";
import {
  bootstrapAdmin,
  createTestServer,
  jsonRequest,
  type TestServer,
  testConfig,
} from "./helpers.js";

let server: TestServer | null = null;
let tempDir: string | null = null;

afterEach(() => {
  server?.cleanup();
  server = null;
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true });
    tempDir = null;
  }
});

function seedOlderDatabase(databasePath: string): void {
  const older = new Database(databasePath);
  older.exec("CREATE TABLE older (id INTEGER)");
  older.close();
}

describe("backups and migrations", () => {
  it("backups before applying pending migrations and records the run", async () => {
    tempDir = mkdtempSync(path.join(tmpdir(), "ntspokedex-server-"));
    const config = testConfig(tempDir);
    seedOlderDatabase(config.databasePath);
    const instance = createServer(config);
    const files = listBackupFiles(config.backupDir);
    expect(files).toHaveLength(1);
    expect(files[0].filename).toMatch(/^pokedex-.*\.sqlite$/);
    const runs = instance.sqlite
      .prepare("SELECT trigger, status, filename FROM backup_runs")
      .all() as { trigger: string; status: string; filename: string }[];
    instance.close();
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      trigger: "auto",
      status: "success",
      filename: files[0].filename,
    });
  });

  it("saves nothing for a new installation or without pending migrations", async () => {
    server = createTestServer();
    const dir = server.dir;
    const config = server.config;
    expect(listBackupFiles(config.backupDir)).toHaveLength(0);
    server.instance.close();
    server = null;

    tempDir = dir;
    const reopened = createServer(config);
    try {
      expect(listBackupFiles(config.backupDir)).toHaveLength(0);
    } finally {
      reopened.close();
    }
  });

  it("blocks migrations when the pre-migration backup fails", () => {
    tempDir = mkdtempSync(path.join(tmpdir(), "ntspokedex-server-"));
    const blockedPath = path.join(tempDir, "not-a-directory");
    writeFileSync(blockedPath, "file");
    const config = testConfig(tempDir, { backupDir: blockedPath });
    seedOlderDatabase(config.databasePath);
    expect(() => createServer(config)).toThrow();
    const probe = new Database(config.databasePath, { readonly: true });
    try {
      const tables = probe.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as {
        name: string;
      }[];
      expect(tables).toEqual([{ name: "older" }]);
    } finally {
      probe.close();
    }
  });

  it("rotates old backups keeping the newest entries", () => {
    tempDir = mkdtempSync(path.join(tmpdir(), "ntspokedex-server-"));
    const config = testConfig(tempDir);
    const instance = createServer(config);
    try {
      for (const day of ["2026-01-01", "2026-01-02", "2026-01-03"]) {
        createBackup(instance.sqlite, config.backupDir, { now: new Date(`${day}T10:00:00Z`) });
      }
      const before = listBackupFiles(config.backupDir);
      expect(before.length).toBeGreaterThanOrEqual(3);
      rotateBackups(config.backupDir, 2);
      expect(listBackupFiles(config.backupDir)).toHaveLength(2);
    } finally {
      instance.close();
    }
  });

  it("runs daily automatic backups at most once per day", () => {
    server = createTestServer();
    const base = Date.now();
    const day = 86_400_000;
    const first = runAutoBackupIfDue(
      server.instance.db,
      server.instance.sqlite,
      server.config.backupDir,
      server.config.backupRetention,
      new Date(base + 2 * day),
    );
    expect(first).not.toBeNull();
    const sameDay = runAutoBackupIfDue(
      server.instance.db,
      server.instance.sqlite,
      server.config.backupDir,
      server.config.backupRetention,
      new Date(base + 2 * day + 3_600_000),
    );
    expect(sameDay).toBeNull();
    const nextDay = runAutoBackupIfDue(
      server.instance.db,
      server.instance.sqlite,
      server.config.backupDir,
      server.config.backupRetention,
      new Date(base + 3 * day + 3_600_000),
    );
    expect(nextDay).not.toBeNull();
    const runs = server.instance.sqlite
      .prepare("SELECT trigger, status FROM backup_runs WHERE trigger = 'auto'")
      .all() as { trigger: string; status: string }[];
    expect(runs).toHaveLength(2);
    expect(runs.every((run) => run.status === "success")).toBe(true);
  });

  it("uses the admin retention setting for automatic backups", () => {
    server = createTestServer();
    for (const day of ["2026-01-01", "2026-01-02"]) {
      createBackup(server.instance.sqlite, server.config.backupDir, { now: new Date(day) });
    }
    server.instance.db
      .update(appSettings)
      .set({ backupRetention: 2 })
      .where(eq(appSettings.id, 1))
      .run();
    const backup = runAutoBackupIfDue(
      server.instance.db,
      server.instance.sqlite,
      server.config.backupDir,
      14,
      new Date(Date.now() + 2 * 86_400_000),
    );
    expect(backup).not.toBeNull();
    expect(listBackupFiles(server.config.backupDir)).toHaveLength(2);
  });

  it("records failed backups with the error message", () => {
    server = createTestServer();
    const blockedPath = path.join(server.dir, "not-a-directory");
    writeFileSync(blockedPath, "file");
    expect(() =>
      runBackup(server.instance.db, server.instance.sqlite, blockedPath, 3, "admin"),
    ).toThrow();
    const failed = server.instance.sqlite
      .prepare(
        "SELECT trigger, status, error FROM backup_runs WHERE trigger = 'admin' ORDER BY started_at DESC LIMIT 1",
      )
      .get() as { trigger: string; status: string; error: string } | undefined;
    expect(failed).toMatchObject({ trigger: "admin", status: "failed" });
    expect(failed?.error.length).toBeGreaterThan(0);
  });

  it("rejects a corrupt backup without touching the live database", async () => {
    server = createTestServer();
    await bootstrapAdmin(server.instance);
    server.instance.db
      .update(appSettings)
      .set({ groupName: "Still live" })
      .where(eq(appSettings.id, 1))
      .run();
    const config = server.config;
    const bogus = path.join(server.dir, "corrupt.sqlite");
    writeFileSync(bogus, "not a sqlite database");
    expect(() =>
      restoreBackup({
        backupPath: bogus,
        databasePath: config.databasePath,
        backupDir: config.backupDir,
        backupRetention: 3,
      }),
    ).toThrow();
    const info = await jsonRequest(server.instance, "/api/v1/info");
    expect(info.status).toBe(200);
    expect(((await info.json()) as { groupName: string }).groupName).toBe("Still live");
  });

  it("restores a backup and rotates the server epoch", async () => {
    server = createTestServer();
    const admin = await bootstrapAdmin(server.instance);
    const beforeInfo = (await (await jsonRequest(server.instance, "/api/v1/info")).json()) as {
      serverEpoch: string;
      groupName: string;
    };

    server.instance.db
      .update(appSettings)
      .set({ groupName: "Before backup" })
      .where(eq(appSettings.id, 1))
      .run();
    const backup = createBackup(server.instance.sqlite, server.config.backupDir, {
      now: new Date("2026-06-01T12:00:00Z"),
    });

    server.instance.db
      .update(appSettings)
      .set({ groupName: "After backup" })
      .where(eq(appSettings.id, 1))
      .run();
    const config = server.config;
    const dir = server.dir;
    server.instance.close();
    server = null;
    tempDir = dir;

    const restored = restoreBackup({
      backupPath: backup.path,
      databasePath: config.databasePath,
      backupDir: config.backupDir,
      backupRetention: 3,
    });
    expect(restored.serverEpoch).not.toBe(beforeInfo.serverEpoch);
    expect(restored.preRestoreBackup?.filename).toMatch(/^pre-restore-.*\.sqlite$/);

    const reopened = createServer(config);
    try {
      expect(reopened.setupCode).toBeNull();
      const info = (await (await jsonRequest(reopened, "/api/v1/info")).json()) as {
        serverEpoch: string;
        groupName: string;
      };
      expect(info.serverEpoch).toBe(restored.serverEpoch);
      expect(info.serverEpoch).not.toBe(beforeInfo.serverEpoch);
      expect(info.groupName).toBe("Before backup");
      const me = await jsonRequest(reopened, "/api/v1/me", { token: admin.token });
      expect(me.status).toBe(200);
    } finally {
      reopened.close();
    }
  });
});
