import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { compress } from "hono/compress";
import { type Catalog, isCatalogSource } from "../catalog.js";
import { ApiError } from "../errors.js";
import { type AppEnv, type RouteContext, rateLimitClient } from "../http.js";

// Pokémon data, cards and images all come from /catalog: only the update check leaves this origin.
const webAppCsp =
  "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'self' https://api.github.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

// First visit of a generation: about 160 Pokémon and as many images, twice over for a large family.
const CATALOG_DOWNLOADS_PER_WINDOW = 1200;

// Public files: the catalog copy and the PWA itself.
export function webRoutes(ctx: RouteContext, catalog: Catalog): Hono<AppEnv> {
  const { config, rateLimiter } = ctx;
  const app = new Hono<AppEnv>();

  // Only public files are compressed: API responses carry session tokens (BREACH).
  const zip = compress();

  app.get("/catalog/:source/*", zip, async (c) => {
    const source = c.req.param("source");
    if (!isCatalogSource(source)) throw new ApiError(404, "not_found", "Not found");
    const url = new URL(c.req.url);
    const resource = url.pathname.slice(`/catalog/${source}/`.length) + url.search;
    const client = rateLimitClient(c, config);
    const result = await catalog.get(
      source,
      resource,
      () =>
        rateLimiter.check(
          `catalog:${client}`,
          CATALOG_DOWNLOADS_PER_WINDOW,
          config.rateLimits.windowMs,
        ).allowed,
    );
    if (result.status !== 200) {
      return c.json({ code: "catalog_unavailable", message: "Not available" }, result.status);
    }
    return c.body(result.body, 200, {
      "Content-Type": result.type,
      "Cache-Control": result.image ? "public, max-age=2592000" : "public, max-age=3600",
    });
  });

  if (config.webDir) {
    const root = config.webDir;
    const immutable = serveStatic({
      root,
      onFound: (_path, c) => c.header("Cache-Control", "public, max-age=31536000, immutable"),
    });
    const revalidate = (path?: string) =>
      serveStatic({ root, path, onFound: (_path, c) => c.header("Cache-Control", "no-cache") });
    // Vite puts a content hash in every name under /assets/
    app.use("/assets/*", zip, immutable);
    app.use("/icons/*", revalidate());
    app.on(["GET", "HEAD"], ["/manifest.webmanifest", "/sw.js"], zip, revalidate());
    const indexHandler = revalidate("index.html");
    app.get("*", zip, async (c, next) => {
      const requestPath = c.req.path;
      if (
        requestPath.startsWith("/api/") ||
        requestPath.startsWith("/catalog/") ||
        requestPath === "/healthz"
      ) {
        await next();
        return;
      }
      if (
        requestPath.startsWith("/assets/") ||
        requestPath.startsWith("/icons/") ||
        requestPath === "/manifest.webmanifest" ||
        requestPath === "/sw.js"
      ) {
        return c.json({ code: "not_found", message: "Not found" }, 404);
      }
      c.header("Content-Security-Policy", webAppCsp);
      return await indexHandler(c, next);
    });
  }

  return app;
}
