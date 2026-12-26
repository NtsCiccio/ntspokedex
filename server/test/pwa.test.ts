import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createTestServer, jsonRequest, type TestServer } from "./helpers.js";

let server: TestServer | null = null;
let webDir: string | null = null;

afterEach(() => {
  server?.cleanup();
  server = null;
  if (webDir) {
    rmSync(webDir, { recursive: true, force: true });
    webDir = null;
  }
});

describe("PWA static serving", () => {
  it("serves the app shell, static assets and falls back to index.html without hiding API 404s", async () => {
    webDir = mkdtempSync(path.join(tmpdir(), "ntspokedex-web-"));
    mkdirSync(path.join(webDir, "assets"));
    mkdirSync(path.join(webDir, "icons"));
    writeFileSync(path.join(webDir, "index.html"), '<!doctype html><div id="root"></div>');
    writeFileSync(path.join(webDir, "sw.js"), "self.addEventListener('fetch', () => {});");
    writeFileSync(path.join(webDir, "manifest.webmanifest"), '{"name":"NTS Pokédex"}');
    writeFileSync(path.join(webDir, "assets", "app.js"), `console.log('app');${" ".repeat(4096)}`);
    writeFileSync(path.join(webDir, "icons", "icon-192.png"), "png");

    server = createTestServer({ webDir });

    const root = await jsonRequest(server.instance, "/");
    expect(root.status).toBe(200);
    expect(await root.text()).toContain('<div id="root">');
    // a cached shell would keep pointing at the assets of the previous release
    expect(root.headers.get("cache-control")).toBe("no-cache");
    expect(root.headers.get("content-security-policy")).toContain("default-src 'self'");

    const manifest = await jsonRequest(server.instance, "/manifest.webmanifest");
    expect(manifest.status).toBe(200);
    expect(await manifest.text()).toContain("NTS Pokédex");

    const sw = await jsonRequest(server.instance, "/sw.js");
    expect(sw.status).toBe(200);
    expect(await sw.text()).toContain("fetch");

    const asset = await jsonRequest(server.instance, "/assets/app.js");
    expect(asset.status).toBe(200);
    expect(await asset.text()).toContain("app");
    expect(asset.headers.get("cache-control")).toContain("immutable");

    const zipped = await jsonRequest(server.instance, "/assets/app.js", {
      headers: { "Accept-Encoding": "gzip" },
    });
    expect(zipped.headers.get("content-encoding")).toBe("gzip");

    const icon = await jsonRequest(server.instance, "/icons/icon-192.png");
    expect(icon.status).toBe(200);

    const deep = await jsonRequest(server.instance, "/some/client/route");
    expect(deep.status).toBe(200);
    expect(await deep.text()).toContain('<div id="root">');

    const setup = await jsonRequest(server.instance, "/setup");
    expect(setup.status).toBe(200);
    expect(await setup.text()).toContain("First admin setup");

    const apiMissing = await jsonRequest(server.instance, "/api/v1/does-not-exist");
    expect(apiMissing.status).toBe(404);
    expect(await apiMissing.json()).toMatchObject({ code: "not_found" });

    const assetMissing = await jsonRequest(server.instance, "/assets/missing.js");
    expect(assetMissing.status).toBe(404);
    expect(await assetMissing.json()).toMatchObject({ code: "not_found" });

    const health = await jsonRequest(server.instance, "/healthz");
    expect(health.status).toBe(200);
  });
});
