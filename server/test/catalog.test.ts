import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCatalog } from "../src/catalog.js";
import { createTestServer } from "./helpers.js";

const HOUR = 3_600_000;
let dir: string;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "ntspokedex-catalog-"));
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

const always = () => true;

function card(price: number): Response {
  return Response.json({
    id: "base1-4",
    image: "https://assets.tcgdex.net/it/base/base1/4",
    price,
  });
}

async function body(result: Awaited<ReturnType<ReturnType<typeof createCatalog>["get"]>>) {
  if (result.status !== 200) throw new Error(`status ${result.status}`);
  return JSON.parse(result.body.toString()) as Record<string, unknown>;
}

describe("catalog cache", () => {
  it("downloads once, refreshes prices after half a day and survives an outage", async () => {
    let now = Date.now();
    const upstream = vi.fn<typeof fetch>();
    const catalog = createCatalog({ dir, maxBytes: 1e6, fetch: upstream, now: () => now });
    const get = () => catalog.get("tcgdex", "it/cards/base1-4", always);

    upstream.mockResolvedValueOnce(card(10));
    // two people opening the same card share one download
    const [first] = await Promise.all([get(), get()]);
    expect(await body(first)).toMatchObject({ price: 10, image: "/catalog/cards/it/base/base1/4" });
    now += 11 * HOUR;
    expect(await body(await get())).toMatchObject({ price: 10 });
    expect(upstream).toHaveBeenCalledTimes(1);

    now += 2 * HOUR;
    upstream.mockResolvedValueOnce(card(12));
    expect(await body(await get())).toMatchObject({ price: 12 });
    expect(upstream).toHaveBeenCalledTimes(2);

    now += 24 * HOUR;
    upstream.mockRejectedValue(new Error("offline"));
    expect(await body(await get())).toMatchObject({ price: 12 });
    expect(await body(await get())).toMatchObject({ price: 12 });
    // the second request did not wait for the dead source again
    expect(upstream).toHaveBeenCalledTimes(3);
  });

  it("drops the unused parts of PokeAPI answers and keeps links on this server", async () => {
    const upstream = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        id: 1,
        moves: [{}],
        types: [{ type: { url: "https://pokeapi.co/api/v2/type/12/" } }],
        sprites: {
          versions: {},
          front_default:
            "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/1.png",
        },
      }),
    );
    const catalog = createCatalog({ dir, maxBytes: 1e6, fetch: upstream });
    expect(await body(await catalog.get("pokeapi", "pokemon/1", always))).toEqual({
      id: 1,
      types: [{ type: { url: "/catalog/pokeapi/type/12/" } }],
      sprites: { front_default: "/catalog/sprites/pokemon/1.png" },
    });
  });

  it("refuses anything the app does not request, without contacting the source", async () => {
    const upstream = vi.fn<typeof fetch>();
    const catalog = createCatalog({ dir, maxBytes: 1e6, fetch: upstream });
    for (const [source, resource] of [
      ["pokeapi", "berry/1"],
      ["pokeapi", "pokemon/1?x=2"],
      ["tcgdex", "it/cards"],
      ["tcgdex", "it/cards/..%2f..%2fsets"],
      ["sprites", "../../../other/repo/file.png"],
      ["cards", "../secret/low.webp"],
      ["cards", "it/base/base1/4/low.svg"],
    ] as const) {
      expect((await catalog.get(source, resource, always)).status, resource).toBe(404);
    }
    expect(upstream).not.toHaveBeenCalled();
  });

  it("stays within its disk limit and stops downloading for a client over its quota", async () => {
    const upstream = vi.fn<typeof fetch>(async () => new Response(new Uint8Array(400)));
    const catalog = createCatalog({ dir, maxBytes: 1000, fetch: upstream });
    for (const id of [1, 2, 3, 4]) {
      expect((await catalog.get("sprites", `pokemon/${id}.png`, always)).status).toBe(200);
    }
    expect(readdirSync(dir).length).toBeLessThanOrEqual(2);
    expect((await catalog.get("sprites", "pokemon/9.png", () => false)).status).toBe(429);
    expect((await catalog.get("sprites", "pokemon/4.png", () => false)).status).toBe(200);
  });

  it("is served by the app without a session", async () => {
    const server = createTestServer({}, { fetch: async () => new Response(new Uint8Array(4)) });
    try {
      const image = await server.instance.app.request("/catalog/sprites/pokemon/1.png");
      expect(image.status).toBe(200);
      expect(image.headers.get("content-type")).toBe("image/png");
      expect((await server.instance.app.request("/catalog/other/x")).status).toBe(404);
    } finally {
      server.cleanup();
    }
  });
});
