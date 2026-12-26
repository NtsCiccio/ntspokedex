import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { and, count, desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { listBackupFiles } from "../backup.js";
import { runBackup } from "../backupService.js";
import { backupRuns, invites, session as sessionTable, user as userTable } from "../db/schema.js";
import { updateAppSettings } from "../db/settings.js";
import { ApiError } from "../errors.js";
import {
  type AppEnv,
  hashToken,
  parseJson,
  type RouteContext,
  requireSettings,
  sanitizeUser,
  type UserLike,
} from "../http.js";
import { listUserSessions } from "../sessions.js";

const inviteCreateSchema = z
  .object({
    expiresInDays: z.number().int().min(1).max(365).default(7),
  })
  .default({ expiresInDays: 7 });

const settingsPatchSchema = z.object({
  groupName: z.string().trim().min(1).max(80).optional(),
  openRegistration: z.boolean().optional(),
  backupRetention: z.number().int().min(1).max(365).optional(),
});

const disableUserSchema = z.object({ disabled: z.boolean() });

// Mounted under /admin: every route here needs an admin.
export function adminRoutes(ctx: RouteContext): Hono<AppEnv> {
  const { config, db, sqlite, requireAuth, enforce } = ctx;
  const app = new Hono<AppEnv>();

  app.use("*", requireAuth, async (c, next) => {
    if ((c.get("auth").user as UserLike).role !== "admin") {
      throw new ApiError(403, "forbidden", "Admin access required");
    }
    await next();
  });

  app.get("/users", (c) => {
    const rows = db.select().from(userTable).all();
    return c.json({ users: rows.map((row) => sanitizeUser(row as unknown as UserLike)) });
  });

  app.post("/users/:id/disable", async (c) => {
    const authSession = c.get("auth");
    const body = await parseJson(c, disableUserSchema);
    const id = c.req.param("id");
    const target = db.select().from(userTable).where(eq(userTable.id, id)).get();
    if (!target) throw new ApiError(404, "not_found", "User not found");
    if (body.disabled && target.id === authSession.user.id) {
      throw new ApiError(400, "cannot_disable_self", "You cannot disable your own account");
    }
    if (body.disabled && target.role === "admin") {
      const activeAdmins = db
        .select({ value: count() })
        .from(userTable)
        .where(and(eq(userTable.role, "admin"), eq(userTable.disabled, false)))
        .get();
      if ((activeAdmins?.value ?? 0) <= 1) {
        throw new ApiError(400, "last_admin", "The last active admin cannot be disabled");
      }
    }
    db.update(userTable)
      .set({ disabled: body.disabled, updatedAt: new Date() })
      .where(eq(userTable.id, id))
      .run();
    if (body.disabled) {
      db.delete(sessionTable).where(eq(sessionTable.userId, id)).run();
    }
    const updated = db.select().from(userTable).where(eq(userTable.id, id)).get();
    if (!updated) throw new ApiError(404, "not_found", "User not found");
    return c.json({ user: sanitizeUser(updated as unknown as UserLike) });
  });

  app.get("/users/:id/sessions", (c) => {
    const id = c.req.param("id");
    const target = db.select().from(userTable).where(eq(userTable.id, id)).get();
    if (!target) throw new ApiError(404, "not_found", "User not found");
    return c.json({ sessions: listUserSessions(db, id) });
  });

  app.delete("/sessions/:id", (c) => {
    const id = c.req.param("id");
    const result = db.delete(sessionTable).where(eq(sessionTable.id, id)).run();
    if (result.changes === 0) throw new ApiError(404, "not_found", "Session not found");
    return c.body(null, 204);
  });

  app.post("/invites", enforce("invites", config.rateLimits.invites), async (c) => {
    const authSession = c.get("auth");
    const body = await parseJson(c, inviteCreateSchema);
    const token = randomBytes(32).toString("base64url");
    const now = new Date();
    const expiresAt = new Date(now.getTime() + body.expiresInDays * 86_400_000);
    const id = randomUUID();
    db.insert(invites)
      .values({
        id,
        tokenHash: hashToken(token),
        createdBy: authSession.user.id,
        expiresAt,
        createdAt: now,
      })
      .run();
    return c.json({ invite: { id, token, expiresAt, createdAt: now } }, 201);
  });

  app.get("/invites", (c) => {
    const now = Date.now();
    const rows = db.select().from(invites).orderBy(desc(invites.createdAt)).all();
    return c.json({
      invites: rows.map((row) => ({
        id: row.id,
        createdBy: row.createdBy,
        createdAt: row.createdAt,
        expiresAt: row.expiresAt,
        usedAt: row.usedAt,
        usedBy: row.usedBy,
        used: row.usedAt !== null,
        expired: row.usedAt === null && row.expiresAt.getTime() <= now,
      })),
    });
  });

  app.delete("/invites/:id", (c) => {
    const id = c.req.param("id");
    const invite = db.select().from(invites).where(eq(invites.id, id)).get();
    if (!invite) throw new ApiError(404, "not_found", "Invite not found");
    if (invite.usedAt) throw new ApiError(409, "invite_already_used", "Invite was already used");
    db.delete(invites).where(eq(invites.id, id)).run();
    return c.body(null, 204);
  });

  const settingsView = () => {
    const settings = requireSettings(db);
    return {
      groupName: settings.groupName,
      openRegistration: settings.openRegistration,
      backupRetention: settings.backupRetention,
    };
  };

  app.get("/settings", (c) => c.json({ settings: settingsView() }));

  app.put("/settings", async (c) => {
    const body = await parseJson(c, settingsPatchSchema);
    updateAppSettings(db, body);
    return c.json({ settings: settingsView() });
  });

  app.get("/backups", (c) => {
    const rows = db.select().from(backupRuns).orderBy(desc(backupRuns.startedAt)).all();
    return c.json({
      backups: rows,
      files: listBackupFiles(config.backupDir).map((file) => ({
        filename: file.filename,
        size: file.size,
        createdAt: file.createdAt,
      })),
    });
  });

  app.get("/backups/:filename", async (c) => {
    // looked up in the list, never joined to a path: the name comes from the client
    const file = listBackupFiles(config.backupDir).find(
      (entry) => entry.filename === c.req.param("filename"),
    );
    if (!file) throw new ApiError(404, "not_found", "Backup not found");
    return c.body(await readFile(file.path), 200, {
      "Content-Type": "application/vnd.sqlite3",
      "Content-Disposition": `attachment; filename="${file.filename}"`,
    });
  });

  app.post("/backups", enforce("backups", config.rateLimits.invites), (c) => {
    const settings = requireSettings(db);
    const backup = runBackup(db, sqlite, config.backupDir, settings.backupRetention, "admin");
    return c.json(
      {
        backup: {
          filename: backup.filename,
          size: backup.size,
          createdAt: backup.createdAt,
        },
      },
      201,
    );
  });

  return app;
}
