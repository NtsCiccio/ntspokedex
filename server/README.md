# NTS Pokédex server

Optional self-hosted backend for sync, read-only sharing, comparison and the browser PWA.

For installing and operating a server, follow the [self-hosting guide](../docs/self-hosting/README.md)
instead of this page. This page is for development.

## Requirements

- Node 24 (the package targets Node 24; better-sqlite3 ships its own binaries)
- pnpm from the repository root

## Commands

Run from the repository root:

```bash
pnpm --dir server dev          # start with tsx watch using local env
pnpm --dir server test         # vitest server tests
pnpm --dir server typecheck    # tsc --noEmit
pnpm --dir server build        # compile to server/dist
pnpm --dir server restore <backup.sqlite>
pnpm --dir server reset-password <username>   # asks for the new password
pnpm --dir server db:generate  # generate a Drizzle migration after schema changes
```

In the Docker image the compiled commands are available as:

```bash
node dist/restore.js <backup.sqlite>
node dist/resetPassword.js <username>
```

## Structure

- `src/index.ts` — process entry, cleanup and daily backup timers, graceful shutdown
- `src/app.ts` — startup, middleware shared by all routes, error handling, mounts the routes
- `src/routes/` — `auth` (setup, accounts, own sessions), `collections` (sync, sharing), `admin`, `web`
  (catalog and PWA files)
- `src/http.ts` — helpers shared by the routes: body validation, rate limit key, user view
- `src/sessions.ts` — session list and removal of expired sessions
- `src/auth.ts` — Better Auth setup (username + bearer)
- `src/catalog.ts` — allow-listed copy of PokeAPI and TCGdex data and images for the PWA
- `src/db/` — Drizzle schema, client, migrations and settings helpers
- `src/sync.ts` — sync batch handler, pagination, tombstones and server rule 12
- `src/sharing.ts` — member list, shares, shared contents and comparison
- `src/backup.ts`, `src/backupService.ts` — SQLite snapshots, rotation, restore, daily auto backup
- `src/recovery.ts`, `src/resetPassword.ts` — CLI password reset
- `src/config.ts` — all environment variables (see
  [configuration.md](../docs/self-hosting/configuration.md))
- `drizzle/` — generated SQL migrations (must stay in sync with `src/db/schema.ts`)
- `test/` — Vitest tests using temporary databases and the full Hono app

## Environment

See [docs/self-hosting/configuration.md](../docs/self-hosting/configuration.md) for every variable
and default. For local development a minimal setup is:

```bash
NODE_ENV=development PUBLIC_URL=http://localhost:3000 pnpm --dir server dev
```

The first-start setup code is printed in the logs; open `http://localhost:3000/setup`.
