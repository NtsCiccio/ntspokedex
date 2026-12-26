# Development

Rules for code, commits and releases are in [AGENTS.md](../AGENTS.md).

## Requirements

- Node 24 and pnpm (`corepack enable`)
- Rust stable, plus the [Tauri prerequisites](https://tauri.app/start/prerequisites/), for the desktop
  and Android apps only
- Docker, to build the server image

## Run

```bash
pnpm install
pnpm dev                 # web UI on http://localhost:1420
pnpm tauri dev           # desktop app
pnpm --dir server dev    # server on http://localhost:3000
```

A browser on `localhost:1420` can use the local server: enter `http://localhost:3000` in **Settings →
Server and account**. Plain HTTP is accepted only for localhost and only in development builds.

## Check

These do not depend on each other and can run in parallel:

```bash
pnpm test
pnpm run lint
pnpm run build
pnpm --dir server typecheck
pnpm --dir server test
(cd src-tauri && cargo check --locked)
```

After changing `t()` keys, also run `pnpm exec i18next-cli extract`.

## Try a real deployment

```bash
docker build -t ghcr.io/ntsciccio/ntspokedex-server:local .
```

In an empty folder, follow the [quick start](self-hosting/README.md#quick-start), option A, with
`POKEDEX_VERSION=local` and `POKEDEX_DOMAIN=localhost`. Caddy uses its own certificate for `localhost`,
so the browser shows a warning.

## How it fits together

- `src/`: one React app for desktop, Android and PWA. Data lives in IndexedDB
  (`src/lib/collectionDb.ts`); every write goes through `exclusive()` so edits and sync cannot
  overwrite each other.
- `src/lib/syncEngine.ts`: pushes queued changes, pulls server changes, then reapplies what is still
  queued.
- `src/lib/catalog.ts`: the PWA reads Pokémon data from `/catalog` on its own server, the native apps read
  the public sources directly.
- `server/`: Hono, Better Auth and SQLite. See [server/README.md](../server/README.md).
- `src-tauri/`: the native shell.
