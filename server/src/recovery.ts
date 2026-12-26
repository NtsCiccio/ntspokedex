import { hashPassword } from "better-auth/crypto";
import { and, eq } from "drizzle-orm";
import type { AppDb } from "./db/client.js";
import {
  account as accountTable,
  session as sessionTable,
  user as userTable,
} from "./db/schema.js";

export async function resetPasswordByUsername(
  db: AppDb,
  username: string,
  newPassword: string,
): Promise<void> {
  if (newPassword.length < 8) {
    throw new Error("Password must be at least 8 characters");
  }
  const normalized = username.toLowerCase();
  const target = db.select().from(userTable).where(eq(userTable.username, normalized)).get();
  if (!target) throw new Error(`User not found: ${username}`);
  const credential = db
    .select()
    .from(accountTable)
    .where(and(eq(accountTable.userId, target.id), eq(accountTable.providerId, "credential")))
    .get();
  if (!credential) throw new Error(`No password account for user: ${username}`);
  const passwordHash = await hashPassword(newPassword);
  const now = new Date();
  db.update(accountTable)
    .set({ password: passwordHash, updatedAt: now })
    .where(eq(accountTable.id, credential.id))
    .run();
  db.delete(sessionTable).where(eq(sessionTable.userId, target.id)).run();
}
