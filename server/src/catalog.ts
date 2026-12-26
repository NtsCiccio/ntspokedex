import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const UPSTREAM_TIMEOUT_MS = 10_000;
// after an outage, stale copies are served at once instead of waiting for a timeout each time
const RETRY_AFTER_FAILURE_MS = 60_000;
const MAX_BODY_BYTES = 10 * 1024 * 1024;

const POKEAPI = "https://pokeapi.co/api/v2/";
const SPRITES = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/";
const TCGDEX = "https://api.tcgdex.net/v2/";
const CARDS = "https://assets.tcgdex.net/";

// Only what the web app requests: the server must not become a proxy for arbitrary URLs.
const SOURCES = {
  pokeapi: {
    base: POKEAPI,
    allow:
      /^(generation|pokemon|pokemon-species|type)(\/[a-z0-9-]{1,40}\/?|\/?\?limit=\d{1,4}|\/?)$/,
    maxAge: 30 * DAY,
    type: "application/json",
  },
  tcgdex: {
    base: TCGDEX,
    allow: /^(it|en)\/cards(\/[\w.%!+-]{1,60}|\?dexId=eq:\d{1,5})$/,
    // Cardmarket prices change daily: half a day keeps them current without polling
    maxAge: 12 * HOUR,
    type: "application/json",
  },
  sprites: {
    base: SPRITES,
    allow: /^pokemon\/[a-z0-9/-]{1,80}\.png$/,
    maxAge: Number.POSITIVE_INFINITY,
    type: "image/png",
  },
  cards: {
    base: CARDS,
    allow: /^[\w./-]{1,120}\/(low|high)\.webp$/,
    maxAge: Number.POSITIVE_INFINITY,
    type: "image/webp",
  },
} as const;

export type CatalogSource = keyof typeof SOURCES;

export function isCatalogSource(value: string): value is CatalogSource {
  return Object.hasOwn(SOURCES, value);
}

export type CatalogResult =
  | { status: 200; body: Buffer<ArrayBuffer>; type: string; image: boolean }
  | { status: 404 | 429 | 502 };

export interface Catalog {
  get(source: CatalogSource, resource: string, mayFetch: () => boolean): Promise<CatalogResult>;
}

// Parts of a PokeAPI answer that the app never reads and that make up most of its size.
const UNUSED_POKEAPI_KEYS = new Set([
  "moves",
  "versions",
  "game_indices",
  "held_items",
  "flavor_text_entries",
]);

function localJson(source: CatalogSource, text: string): string {
  const data: unknown = JSON.parse(text, (key, value) =>
    source === "pokeapi" && UNUSED_POKEAPI_KEYS.has(key) ? undefined : value,
  );
  // follow-up requests and images named by the answer must come back here too
  return JSON.stringify(data)
    .replaceAll(POKEAPI, "/catalog/pokeapi/")
    .replaceAll(SPRITES, "/catalog/sprites/")
    .replaceAll(CARDS, "/catalog/cards/")
    .replaceAll(CARDS.slice(0, -1), "/catalog/cards");
}

export function createCatalog(options: {
  dir: string;
  maxBytes: number;
  fetch?: typeof fetch;
  now?: () => number;
}): Catalog {
  const { dir, maxBytes } = options;
  const now = options.now ?? Date.now;
  const load = options.fetch ?? fetch;
  const inFlight = new Map<string, Promise<CatalogResult>>();
  const retryAt = new Map<CatalogSource, number>();
  let used: number | null = null;

  const listFiles = async () => {
    const names = await readdir(dir);
    const files = await Promise.all(
      names.map(async (name) => {
        const file = path.join(dir, name);
        const info = await stat(file).catch(() => null);
        return { file, size: info?.size ?? 0, time: info?.mtimeMs ?? 0 };
      }),
    );
    return files.sort((left, right) => left.time - right.time);
  };

  // ponytail: evicts by download date, not by last use; enough while a full cache is rare.
  const prune = async () => {
    const files = await listFiles();
    used = files.reduce((sum, entry) => sum + entry.size, 0);
    for (const entry of files) {
      if (used <= maxBytes * 0.9) break;
      await rm(entry.file, { force: true });
      used -= entry.size;
    }
  };

  const store = async (file: string, body: Buffer) => {
    try {
      await mkdir(dir, { recursive: true });
      const partial = `${file}.${process.pid}.tmp`;
      await writeFile(partial, body);
      await rename(partial, file);
      if (used !== null) used += body.length;
      if (used === null || used > maxBytes) await prune();
    } catch (error) {
      // a full or read-only disk must not hide an answer that has already arrived
      console.error("[ntspokedex-server] catalog cache write failed", error);
    }
  };

  const download = async (
    source: CatalogSource,
    url: string,
    file: string,
  ): Promise<CatalogResult> => {
    const { type } = SOURCES[source];
    const image = type.startsWith("image/");
    try {
      const response = await load(url, {
        headers: { Accept: type, "User-Agent": "ntspokedex-server" },
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      });
      if (response.status === 404) return { status: 404 };
      if (!response.ok) throw new Error(`upstream answered ${response.status}`);
      if (Number(response.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
        throw new Error("upstream answer too large");
      }
      const raw = Buffer.from(await response.arrayBuffer());
      const body = image ? raw : Buffer.from(localJson(source, raw.toString("utf8")));
      await store(file, body);
      retryAt.delete(source);
      return { status: 200, body, type, image };
    } catch (error) {
      retryAt.set(source, now() + RETRY_AFTER_FAILURE_MS);
      console.warn(`[ntspokedex-server] catalog request failed: ${url}`, error);
      return { status: 502 };
    }
  };

  return {
    async get(source, resource, mayFetch) {
      const { base, allow, maxAge, type } = SOURCES[source];
      if (!allow.test(resource) || resource.includes("..")) return { status: 404 };
      const url = base + resource;
      const image = type.startsWith("image/");
      const file = path.join(dir, createHash("sha256").update(url).digest("hex"));

      const cached = await readFile(file).catch(() => null);
      const saved: CatalogResult | null = cached && { status: 200, body: cached, type, image };
      if (saved) {
        const info = await stat(file).catch(() => null);
        const fresh = info !== null && now() - info.mtimeMs < maxAge;
        if (fresh || now() < (retryAt.get(source) ?? 0)) return saved;
      }

      let request = inFlight.get(url);
      if (!request) {
        if (!mayFetch()) return saved ?? { status: 429 };
        request = download(source, url, file).finally(() => inFlight.delete(url));
        inFlight.set(url, request);
      }
      const result = await request;
      return result.status === 200 ? result : (saved ?? result);
    },
  };
}
