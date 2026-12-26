# Server sync — work progress

Resume note for the implementation of `docs/server-sync-plan.md`.

Last updated: 2026-12-26

## Completed

- **Lint fix**: `biome.json` now uses `"lineEnding": "auto"`; working-tree files
  normalized to CRLF matching `core.autocrlf=true`. `pnpm run lint` passes.
- **Step 0**: live API checks (already recorded in the plan).
- **Step 1**: characterization tests added in `test/lib/collection.test.ts` and
  `test/lib/storage.test.ts` (legacy JSON/CSV import, card/variant ownership,
  storage fallbacks). Baseline 110 tests passing.
- **Step 2**: local data model, migration, export/import, rule 12.
  - `src/lib/collectionModel.ts`: local types, entry keys, pure rule 12 state
    transitions (pokemon, card quantity, card dex completion, wishlist).
  - `src/lib/collectionTransfer.ts`: v2 export/import, legacy v1/CSV parsing
    wrapper, legacy-to-collection conversion (variant dedup, incomplete dex ids).
  - `src/lib/collectionDb.ts`: IndexedDB schema (version 2), CRUD, mutation
    persistence, `replaceAllData`, `migrateLegacyData` (atomic, marker only on
    success, old localStorage keys untouched).
  - Tests: `test/lib/collectionModel.test.ts`,
    `test/lib/collectionTransfer.test.ts`, `test/lib/collectionDb.test.ts`.
  - Checks passed: `pnpm test` (137 tests), `pnpm run lint`,
    `pnpm run build`, `cargo check --locked`.
  - New devDependency: `fake-indexeddb` for IndexedDB tests in jsdom; announced
    to the owner.
  - Note: the app UI still uses the old localStorage flow; wiring to the new
    data layer is Step 3.

## Step 3 — local UI, collections, forms, quantities, wishlist, Settings, offline

- [x] PokeAPI additive fields: shiny artwork fallback (`official-artwork`
      `front_shiny`, fallback `front_shiny`), species varieties
      (alola/galar/hisui/paldea only, totem/cap/zen excluded), localized form
      names in `it.json`/`en.json` (`form_region_*`, `form_breed_*`).
- [x] Offline IndexedDB cache (schema v3, `cache` store): generation lists,
      species index and names, shared per-Pokémon types and language-specific
      type translations; offline fallbacks in `src/services/pokeapi.ts`.
- [x] App wired to IndexedDB: startup migration from localStorage, active
      collection, multiple collections (create/rename/delete confirmation/
      switcher) via `useCollections` and `CollectionSwitcher`.
- [x] Rule 12 UI: card quantities, card/dex completion from TCGdex details,
      Pokémon/shiny/regional forms owned-missing, wishlist filter/indicator.
- [x] Settings UI (`SettingsSheet` replaces old `DataPanel`): Data & backup
      (v2 JSON export/import, CSV active collection, legacy JSON/CSV import
      with warning, confirmation, automatic JSON backup before replacement and
      undo toast), Language, Info, placeholders for Server/Sync until Step 5.
- [x] `PRODUCT.md` updated: constraints, decisions 2 and 18, real server scope,
      roadmap without GitHub Pages. `README.md` user-facing privacy/features
      updated.
- [x] i18n keys in `it.json`/`en.json` + `pnpm exec i18next-cli extract`
      (113 keys, both locales in sync, CRLF preserved).
- [x] Step 3 tests added: `pokemonForms`, `offlineCache` (fake-indexeddb),
      PokeAPI shiny/forms/offline fallbacks, `useCollections`,
      `SettingsSheet`, `PokemonDetailSheet`, `PokemonCards` quantities/wishlist,
      grid wishlist filter, search/collection wishlist filter,
      imported language/condition card aggregation.
- [x] Review fixes: shared Pokémon types cache, atomic multi-row card
      mutations, partial type cache skipped on failure, base card stepper for
      variant-only ownership, base-only wishlist key, rule 12 re-applied on v2
      import, tested import backup/undo flow (`collectionImport.ts`), README
      guide wording and Settings screenshot.
- [x] Four checks after Step 3 (see latest run below).

## Step 4 — server base, auth, invites, sessions, backups

- [x] `server/` package in workspace: Hono, Better Auth 1.7.32
      (drizzle adapter, username + bearer plugins), Drizzle + better-sqlite3,
      Zod; scripts `dev`, `start`, `build`, `typecheck`, `test`, `restore`,
      `db:generate`.
- [x] Schema + Drizzle migration `server/drizzle/0000_*.sql`: Better Auth
      tables (`user` with role/disabled, `session`, `account`, `verification`)
      and app tables (`app_settings`, `backup_runs`, `invites`,
      `user_sync_state`, `sync_mutations`, `collections`, `pokemon_entries`,
      `card_entries`, `wishlist_entries`, `collection_shares`).
- [x] Config: `PUBLIC_URL` validation (HTTPS in production, localhost HTTP
      allowed in dev), `BETTER_AUTH_SECRET` required in production, data/backup
      paths, retention, rate limits, SMTP/OIDC env fields (wired later).
- [x] Auth + endpoints: `/healthz`, `/api/v1/info`, `/setup` + one-time
      `/api/v1/setup` code from logs, username login/register with synthetic
      `<uuid>@users.invalid` email, `/api/v1/me`, own sessions list/revoke,
      logout; native Better Auth sign-up/sign-in paths disabled; invite-only
      registration by default, open registration flag, invite create/list/
      revoke; admin users list, disable (last-admin/self protected), session
      list/revoke, settings, manual backups list/create; uniform
      `{ code, message }` errors; CSRF origin check on mutating `/api/v1/*`;
      CORS allowlist; security headers; in-memory rate limiter with
      `TRUSTED_PROXIES` for `X-Forwarded-For`.
- [x] Backups/migrations: `VACUUM INTO` snapshots, rotation, integrity check,
      restore CLI rotating `server_epoch`, pre-migration backup blocks
      migrations if backup fails.
- [x] Server tests: 4 files / 24 tests (`test/setup-auth.test.ts`,
      `invites-admin.test.ts`, `backup.test.ts`, `security.test.ts`).
- [x] Optional CLI emergency password reset implemented in Step 8
      (`server/src/recovery.ts`, `server/src/resetPassword.ts`, `reset-password` script,
      `test/recovery.test.ts`). SMTP password reset remains out of scope by owner decision
      (env vars accepted and shown as configured); OIDC login implemented in Step 9.
- [x] Step 5 server side: `POST /api/v1/sync` (epoch check 409, transactional
      batch, idempotency via `sync_mutations`, tombstones, LWW per item,
      revisions per row, server rule 12 implication, batch limit 200,
      pagination 200, `GET /api/v1/collections`); sync mutation cleanup on
      startup/hourly by `SYNC_MUTATION_RETENTION_DAYS` (default 30).
      Server tests now 5 files / 33 tests (`test/sync.test.ts` added).
- [x] Step 5 client sync: IndexedDB sync state + atomic pending queue,
      pure model/diff/overlay helpers, sync engine with epoch full resync
      (backup first, pending overlaid, pushed after), conflict choices and
      backups, `syncApi` client with HTTPS validation and compatibility check,
      `useSync` hook (auto sync ready/online/debounced local changes, manual
      sync, sessions, logout choices), Settings Server/Sync/conflict/logout
      UI, import server warning, locale parity.
- [x] Step 5 verification: client tests 30 files / 205 tests, server tests
      5 files / 33 tests, lint, build, server typecheck/build,
      `cargo check --locked` all passed.

## Step 6 — sharing and comparison

- [x] Server `sharing.ts`: minimal member list, owner-only share list/add/
      revoke, shared-with-me list and read-only contents, comparison with
      card aggregation across language/condition and duplicate flags
      (`total >= 2`), share cleanup on collection delete.
- [x] Server routes: `GET /api/v1/users`, `GET/PUT/DELETE
      /api/v1/collections/:id/shares[/:userId]`, `GET /api/v1/shared`,
      `GET /api/v1/shared/collections/:id`,
      `GET /api/v1/collections/:id/compare/:otherId`.
- [x] Server tests: `test/shares.test.ts` (3 tests); server total 6 files /
      36 tests.
- [x] Client API helpers in `syncApi.ts`; `SharingDialog` UI from collection
      switcher: manage shares, view shared contents, compare with shared or
      own collections (missing/extra/common, duplicate badge); i18n keys
      added in it/en.
- [x] Client tests: `test/components/SharingDialog.test.tsx` (3 tests);
      total 31 files / 208 tests.
- [x] Step 6 verification: `pnpm test`, lint, build, server test/typecheck/
      build, `cargo check --locked` all passed.

## Step 7 — admin UI and backups

- [x] Server `backupService.ts`: manual/admin backup helper shared by route
      and scheduled daily auto backup (at most one success per day, retention
      from app settings), wired into server startup/timer in `index.ts`;
      failure recorded in `backup_runs`.
- [x] Server tests: daily auto backup test added in `backup.test.ts` (server
      total 6 files / 37 tests).
- [x] Client admin API helpers in `syncApi.ts` (users, disable, sessions,
      revoke session, invites create/list/revoke, settings get/update,
      backups list/create).
- [x] `AdminPanel` in Settings for admin users: group name/open registration
      and retention settings, user list with disable/enable confirmation,
      per-user sessions list/revoke, invite create with one-time token and
      revoke confirmation, backup history and manual backup trigger.
- [x] Admin i18n keys in `it.json`/`en.json` (200 keys extracted, parity
      maintained).
- [x] Client tests: `test/components/AdminPanel.test.tsx` (2 tests).
- [x] Step 7 verification: `pnpm test`, lint, build, server test/typecheck/
      build, `cargo check --locked` all passed.

## Step 8 — PWA, Docker, CI, self-hosting guide, CLI recovery

- [x] PWA assets: `public/manifest.webmanifest`, `public/icons/icon-{180,192,512}.png`
      from `src-tauri/icons/icon.png`, `public/sw.js` (shell/static assets only, no API
      caching, navigation fallback to `/`), manifest/icon links in `index.html`,
      service worker registration only in browser production builds (not Tauri).
- [x] PWA onboarding: `src/lib/pwa.ts` (`isBrowserPwa`); Settings shows the same-origin
      server when served by the server and hides the server URL field; added
      `settings_pwa_hint`, `settings_pwa_server_hint` in both locales (232 keys extracted,
      en 100%).
- [x] Server static PWA serving: `WEB_DIR` config; `/assets/*`, `/icons/*`,
      `/manifest.webmanifest`, `/sw.js` and SPA fallback to `index.html` without hiding
      `/api/*` or `/healthz` 404s or returning HTML for missing static assets;
      `server/test/pwa.test.ts`.
- [x] Docker: multi-stage `Dockerfile` (Node 24, non-root, `/data` volume, `/healthz`
      healthcheck, PWA + server dist + drizzle migrations), `.dockerignore`, and example
      `docs/self-hosting/docker-compose.yml`.
- [x] CI: `server` job (typecheck, test, build) and `server-image` job (image build,
      health/info/PWA checks and sync round-trip) in `ci.yml`; new `server-release.yml`
      building `ghcr.io/ntsciccio/ntspokedex-server:X.Y.Z` for `linux/amd64` +
      `linux/arm64` only on tag `server-vX.Y.Z`, validating `server/package.json`.
      Desktop/Android/macOS workflows untouched.
- [x] CLI emergency password recovery (`reset-password` script / compiled
      `dist/resetPassword.js`, revokes sessions) with `server/test/recovery.test.ts`.
- [x] Docs: `docs/self-hosting/{README,caddy-tailscale,other-proxies,configuration,operations,security}.md`,
      `server/README.md`, `server/CHANGELOG.md`, `SECURITY.md`; main `README.md` feature line
      and one-line guide link; `PRODUCT.md` current settings/roadmap updates.
- [x] Verification: client tests 32 files / 210 tests; server tests 8 files / 49 tests;
      server typecheck/build, root lint/build, `cargo check --locked` passed;
      `i18next-cli status` en 100% (229/229).
- [x] Added adversarial/proof tests for: cross-type sync revision ordering,
      collection delete tombstoning live card/wishlist/pokemon rows, revive of
      tombstoned collection and rule-12 implied Pokémon, auto backup using admin
      retention, failed backup recorded with error, corrupt restore rejected
      without touching live DB, cross-user session revoke denial, disabled user
      excluded from members/shares, variant-separated comparison, sync rate limit,
      `/setup` not masked by PWA fallback, settings validation and info reflection.
- [x] Docker image and `docker-compose.caddy.yml` verified locally in production mode: setup, login,
      invites, sync between devices, sharing, comparison, offline start, restore, password reset.

## Step 9 — OIDC login on PWA, desktop and Android

- [x] Server: `genericOAuth` provider `oidc` from `OIDC_ISSUER`/`OIDC_CLIENT_ID`/
      `OIDC_CLIENT_SECRET` (discovery, PKCE, state, ID token nonce/JWKS verification, required
      verified ID token); `server/src/oidc.ts` flow records (10 minute expiry, hashed poll
      secret, one-time session handoff), invite claim/release, disabled-user rejection, safe
      profile mapping and username generation.
- [x] Server routes: `GET /api/v1/auth/oidc/config`, `POST /api/v1/auth/oidc/start`,
      `GET /api/v1/auth/oidc/launch` (system browser state replay),
      `GET /api/v1/auth/oidc/finish`, `GET /api/v1/auth/oidc/error`,
      `POST /api/v1/auth/oidc/poll`; direct Better Auth `/sign-in/social` remains disabled.
- [x] Server tests: `server/test/oidc.test.ts` with a local fake OIDC provider covering native
      and browser login, invite consumption, open registration, account reuse by subject,
      invite-required rejection, disabled users, unverified local email non-linking, provider
      errors, bad poll secrets, invalid invites, expiry and direct-HTTP closure.
- [x] Client: OIDC config/start/poll API helpers in `src/services/syncApi.ts`, flow helpers and
      polling in `src/lib/oidc.ts`, `oidcAndFetchContext` in `src/lib/syncEngine.ts`, native
      system-browser open (Tauri opener) with polling and cancel, PWA same-tab redirect with
      sessionStorage resume, Settings OIDC button with provider name and invite, error mappings,
      locale keys in it/en.
- [x] Tauri: opener URL scope for HTTPS servers and localhost dev; CSP `connect-src` allows
      user-configured HTTPS servers and localhost dev (also required for sync).
- [x] Docs: configuration/operations/security self-hosting pages, `server/README.md`,
      `SECURITY.md`, `PRODUCT.md` updated; OIDC documented, SMTP explicitly out of scope.

## Step 10 — changes after the first version

- [x] Owner decision: username and password only. OIDC (Step 9), the SMTP settings and the optional email
      are removed from server, clients and docs; the plan document describes them as history.
- [x] `ALLOW_HTTP`, invite links, backup download, import merge, names in comparison.
- [x] `/catalog`: the PWA reads PokeAPI and TCGdex through the server, which keeps a copy.

## Verification log

- Step 2: `pnpm test` (137 tests), lint, build, `cargo check --locked` passed.
- Step 3: `pnpm test` (26 files / 174 tests), `pnpm run lint`,
  `pnpm run build`, `cd src-tauri && cargo check --locked` all passed.
  `pnpm exec i18next-cli status`: 113 keys found, en 100% (112/112).
- Review fixes: `pnpm test` (27 files / 182 tests), `pnpm run lint`,
  `pnpm run build`, `cd src-tauri && cargo check --locked` all passed.
- Step 4: `pnpm --dir server test` (24 tests), `pnpm --dir server typecheck`,
  `pnpm --dir server build`, `pnpm test` (182), `pnpm run lint`,
  `pnpm run build`, `cd src-tauri && cargo check --locked` all passed.

## Remaining

- All planned steps are implemented and verified on the local checks.
- The Tailscale, Nginx and Traefik examples still need one manual try before a server release; server
  release workflow was not run (owner-owned).
- New `server/CHANGELOG.md` uses server version `0.1.0`; tag/release/push is owner-owned.
- No uncommitted state-changing git commands were run.
