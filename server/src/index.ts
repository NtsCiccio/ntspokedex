import { serve } from "@hono/node-server";
import { createServer } from "./app.js";
import { runAutoBackupIfDue } from "./backupService.js";
import { loadConfig } from "./config.js";
import { cleanupSyncMutations } from "./sync.js";

const config = loadConfig();
const instance = createServer(config);

if (instance.setupCode) {
  console.log(`[ntspokedex-server] First admin setup code: ${instance.setupCode}`);
  console.log(`[ntspokedex-server] Open ${config.publicUrl}/setup to create the first admin.`);
} else {
  console.log("[ntspokedex-server] Admin already configured.");
}

const cleanup = () => {
  try {
    const cutoff = new Date(Date.now() - instance.config.mutationRetentionDays * 86_400_000);
    cleanupSyncMutations(instance.db, cutoff);
  } catch (error) {
    console.error("[ntspokedex-server] sync mutation cleanup failed", error);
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
