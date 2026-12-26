const SHELL_CACHE = "ntspokedex-shell-v2";
const ASSET_CACHE = "ntspokedex-assets-v2";
// Pokémon and cards already seen, for offline use. The limits matter: a browser short of space
// deletes everything a site stores, and that would include the collection itself.
const IMAGE_CACHE = "ntspokedex-images-v1";
const DATA_CACHE = "ntspokedex-data-v1";
const CACHES = [SHELL_CACHE, ASSET_CACHE, IMAGE_CACHE, DATA_CACHE];
const MAX_IMAGES = 800;
const MAX_DATA = 3000;

async function remember(cacheName, limit, request, response) {
  const cache = await caches.open(cacheName);
  await cache.put(request, response);
  const keys = await cache.keys();
  // keys come back oldest first
  await Promise.all(keys.slice(0, Math.max(0, keys.length - limit)).map((key) => cache.delete(key)));
}

async function catalogImage(event) {
  const cached = await caches.match(event.request);
  if (cached) return cached;
  const response = await fetch(event.request);
  if (response.ok) {
    event.waitUntil(remember(IMAGE_CACHE, MAX_IMAGES, event.request, response.clone()));
  }
  return response;
}

// Prices and lists change: the saved copy is only for when the server cannot be reached.
async function catalogData(event) {
  try {
    const response = await fetch(event.request);
    if (response.ok) {
      event.waitUntil(remember(DATA_CACHE, MAX_DATA, event.request, response.clone()));
    }
    return response;
  } catch (error) {
    const cached = await caches.match(event.request);
    if (cached) return cached;
    throw error;
  }
}

// Files are cached before the shell that names them, so an offline start never finds a shell
// pointing at files it does not have.
async function cacheShell(response) {
  const html = await response.clone().text();
  const files = [...html.matchAll(/(?:src|href)="(\/(?:assets|icons)\/[^"]+)"/g)].map((m) => m[1]);
  const assets = await caches.open(ASSET_CACHE);
  await Promise.all(
    files.map(async (file) => (await assets.match(file)) || (await assets.add(file))),
  );
  const shell = await caches.open(SHELL_CACHE);
  await shell.put("/", response);
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    fetch("/", { cache: "no-cache" })
      .then((response) => {
        if (!response.ok) throw new Error(`shell request failed: ${response.status}`);
        return cacheShell(response);
      })
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => !CACHES.includes(key))
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  if (url.pathname.startsWith("/catalog/")) {
    const image = /^\/catalog\/(sprites|cards)\//.test(url.pathname);
    event.respondWith(image ? catalogImage(event) : catalogData(event));
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          // a new release brings a new shell: keep the offline copy in step with it
          if (response.ok && url.pathname === "/") {
            event.waitUntil(cacheShell(response.clone()).catch(() => undefined));
          }
          return response;
        })
        .catch(async () => (await caches.match("/")) || Response.error()),
    );
    return;
  }

  if (
    url.pathname.startsWith("/assets/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname === "/manifest.webmanifest"
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(ASSET_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        });
      }),
    );
  }
});
