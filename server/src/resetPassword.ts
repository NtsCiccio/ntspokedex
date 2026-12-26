import { createInterface } from "node:readline/promises";
import { loadConfig } from "./config.js";
import { openDatabase } from "./db/client.js";
import { resetPasswordByUsername } from "./recovery.js";

const [username, passwordArgument] = process.argv.slice(2);
if (!username) {
  console.error("Usage: node dist/resetPassword.js <username>");
  process.exit(1);
}

// Asked for, not only taken as an argument: arguments stay in the shell history and in `ps`.
const readPassword = async () => {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await terminal.question("New password: ");
  } finally {
    terminal.close();
  }
};
const newPassword = passwordArgument ?? (await readPassword());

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
