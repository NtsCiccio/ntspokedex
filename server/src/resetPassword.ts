import { loadConfig } from "./config.js";
import { openDatabase } from "./db/client.js";
import { resetPasswordByUsername } from "./recovery.js";

const [username, newPassword] = process.argv.slice(2);
if (!username || !newPassword) {
  console.error("Usage: node dist/resetPassword.js <username> <new-password>");
  process.exit(1);
}

const config = loadConfig();
const { sqlite, db } = openDatabase(config.databasePath);
try {
  await resetPasswordByUsername(db, username, newPassword);
  console.log(`Password updated for ${username}; all active sessions revoked.`);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  sqlite.close();
}
