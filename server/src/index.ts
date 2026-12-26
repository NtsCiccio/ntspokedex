import { serve } from "@hono/node-server";
import { createServer } from "./app.js";
import { runAutoBackupIfDue } from "./backupService.js";
import { loadConfig } from "./config.js";
import { cleanupExpiredSessions } from "./sessions.js";
import { cleanupSyncMutations } from "./sync.js";

// Database and backups hold password hashes: files created from here on are for this user only.
process.umask(0o077);

const config = loadConfig();
const instance = createServer(config);

if (instance.setupCode) {
  console.log(`[ntspokedex-server] First admin setup code: ${instance.setupCode}`);
  console.log(`[ntspokedex-server] Open ${config.publicUrl}/setup to create the first admin.`);
} else {
  console.log("[ntspokedex-server] Admin already configured.");
}

if (config.env === "production" && config.publicUrl.startsWith("http://")) {
  console.warn(
    "[ntspokedex-server] ALLOW_HTTP is on: passwords travel unencrypted. Use it only on a private network.",
  );
}

const cleanup = () => {
  try {
    const cutoff = new Date(Date.now() - instance.config.mutationRetentionDays * 86_400_000);
    cleanupSyncMutations(instance.db, cutoff);
    cleanupExpiredSessions(instance.db);
  } catch (error) {
    console.error("[ntspokedex-server] cleanup failed", error);
  }
};
cleanup();
const cleanupTimer = setInterval(cleanup, 3_600_000);
cleanupTimer.unref();

const autoBackup = () => {
  try {
    runAutoBackupIfDue(
      instance.db,
      instance.sqlite,
      instance.config.backupDir,
      instance.config.backupRetention,
    );
  } catch (error) {
    console.error("[ntspokedex-server] automatic backup failed", error);
  }
};
autoBackup();
const backupTimer = setInterval(autoBackup, 3_600_000);
backupTimer.unref();

const server = serve(
  {
    fetch: instance.app.fetch,
    hostname: config.host,
    port: config.port,
  },
  (info) => {
    console.log(`[ntspokedex-server] Listening on http://${config.host}:${info.port}`);
    console.log(`[ntspokedex-server] Public URL: ${config.publicUrl}`);
  },
);

const shutdown = () => {
  clearInterval(cleanupTimer);
  clearInterval(backupTimer);
  server.close();
  instance.close();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
