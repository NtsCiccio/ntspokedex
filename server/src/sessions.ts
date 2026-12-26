import { desc, eq, lt } from "drizzle-orm";
import type { AppDb } from "./db/client.js";
import { session } from "./db/schema.js";

// Never the token: it is what signs a device in.
export function listUserSessions(db: AppDb, userId: string) {
  return db
    .select({
      id: session.id,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
      expiresAt: session.expiresAt,
      ipAddress: session.ipAddress,
      userAgent: session.userAgent,
    })
    .from(session)
    .where(eq(session.userId, userId))
    .orderBy(desc(session.createdAt))
    .all();
}

// Better Auth removes an expired session only when its device comes back; the others would keep
// their IP address and browser in the database, and in every backup, forever.
export function cleanupExpiredSessions(db: AppDb, now: Date = new Date()): number {
  return db.delete(session).where(lt(session.expiresAt, now)).run().changes;
}
