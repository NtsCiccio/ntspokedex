import { restoreBackup } from "./backup.js";
import { loadConfig } from "./config.js";

const backupPath = process.argv[2];
if (!backupPath) {
  console.error("Usage: pnpm --dir server restore <path-to-backup.sqlite>");
  process.exit(1);
}

// like the server: the restored database and the safety copy hold password hashes
process.umask(0o077);

const config = loadConfig();
const result = restoreBackup({
  backupPath,
  databasePath: config.databasePath,
  backupDir: config.backupDir,
  backupRetention: config.backupRetention,
});
console.log(`Restored database from ${backupPath}`);
console.log(`New server epoch: ${result.serverEpoch}`);
if (result.preRestoreBackup) {
  console.log(`Previous database saved as ${result.preRestoreBackup.path}`);
}
console.log("Start the server and have clients run a full resync.");
