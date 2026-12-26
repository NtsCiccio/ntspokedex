import { Hono } from "hono";
import { type AppEnv, parseJson, type RouteContext, requireSettings } from "../http.js";
import {
  compareCollections,
  getSharedCollection,
  listCollectionShares,
  listMembers,
  listSharedCollections,
  revokeCollectionShare,
  shareCollection,
} from "../sharing.js";
import { handleSync, listOwnCollections, syncRequestSchema } from "../sync.js";

// Sync, sharing and comparison.
export function collectionRoutes(ctx: RouteContext): Hono<AppEnv> {
  const { config, db, sqlite, requireAuth, enforce } = ctx;
  const app = new Hono<AppEnv>();

  app.get("/users", requireAuth, (c) => {
    const authSession = c.get("auth");
    return c.json({ users: listMembers(db, authSession.user.id) });
  });

  app.get("/collections", requireAuth, (c) => {
    const authSession = c.get("auth");
    const rows = listOwnCollections(db, authSession.user.id);
    return c.json({
      collections: rows.map((row) => ({
        id: row.id,
        name: row.name,
        sortOrder: row.sortOrder,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        rev: row.rev,
      })),
    });
  });

  app.get("/collections/:id/shares", requireAuth, (c) => {
    const authSession = c.get("auth");
    return c.json({
      shares: listCollectionShares(db, authSession.user.id, c.req.param("id")),
    });
  });

  app.put("/collections/:id/shares/:userId", requireAuth, (c) => {
    const authSession = c.get("auth");
    return c.json({
      share: shareCollection(db, authSession.user.id, c.req.param("id"), c.req.param("userId")),
    });
  });

  app.delete("/collections/:id/shares/:userId", requireAuth, (c) => {
    const authSession = c.get("auth");
    revokeCollectionShare(db, authSession.user.id, c.req.param("id"), c.req.param("userId"));
    return c.body(null, 204);
  });

  app.get("/shared", requireAuth, (c) => {
    const authSession = c.get("auth");
    return c.json({ collections: listSharedCollections(db, authSession.user.id) });
  });

  app.get("/shared/collections/:id", requireAuth, (c) => {
    const authSession = c.get("auth");
    return c.json({
      collection: getSharedCollection(db, authSession.user.id, c.req.param("id")),
    });
  });

  app.get("/collections/:id/compare/:otherId", requireAuth, (c) => {
    const authSession = c.get("auth");
    return c.json(
      compareCollections(db, authSession.user.id, c.req.param("id"), c.req.param("otherId")),
    );
  });

  app.post("/sync", requireAuth, enforce("sync", config.rateLimits.sync), async (c) => {
    const authSession = c.get("auth");
    const body = await parseJson(c, syncRequestSchema);
    const settings = requireSettings(db);
    return c.json(handleSync(db, sqlite, authSession.user.id, settings.serverEpoch, body));
  });

  return app;
}
