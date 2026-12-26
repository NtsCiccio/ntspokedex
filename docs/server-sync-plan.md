# NTS Pokédex — Self-Hosted Server, Users, PWA & Data Model Plan

Status: **draft v3 for owner approval** (plan mode, no code yet)
Date: 2026-12-23
Baseline: current repository on GitHub, React 19 + Tauri 2 + TypeScript + Vite, local-only collection.

---

## 1. Goal

Keep the app local-first and usable without any account, while adding a **final, self-hostable server** for any small group (club, family, single person):

- invite-only users by default (up to ~50 users per server, any Docker amd64/arm64 host),
- multi-device sync,
- PWA served by the same server,
- read-only sharing of individual collections with chosen people, revocable, off by default,
- collection comparison (“a me manca, tu ce l'hai doppio”),
- works behind any HTTPS reverse proxy, on any network setup, and is safe to publish on the Internet through one.

`PRODUCT.md` currently states “No accounts, no backend” and discards cloud sync. That must change: local-first remains the default, the server is optional, and accounts/sync/sharing are part of the product.

---

## 2. Hard requirements

### Network and security

- **HTTPS only**: apps reject `http://` server URLs, invalid certificates, unreachable hosts and incompatible servers; no cleartext Android traffic. Only exception: `localhost` during development.
- The server must work behind **any HTTPS reverse proxy**, with or without a VPN, and must be safe when that proxy is reachable from the Internet. No code, default or env var may depend on a specific proxy, VPN, DNS provider or domain.
- Container speaks **HTTP only to the proxy**, published on `127.0.0.1` by default (configurable if the proxy runs on another host or Docker network). It never terminates TLS itself.
- **Recommended setup in the docs: Caddy (reverse proxy) + Tailscale (VPN)**. It is a recommendation, not a requirement; see §9.
- Client IP for rate limiting and logs comes from forwarded headers only when the request arrives from a configured trusted proxy (env var); otherwise headers are ignored.
- The certificate must be publicly trusted: apps do not accept self-signed or private-CA certificates.
- Tauri CSP: adapt `connect-src` to allow user-configured HTTPS servers (existing API hosts stay allowed).
- CORS only for Tauri app origins: `tauri://localhost` and `http://tauri.localhost`, to be verified on each platform; in development also `http://localhost:1420`. No wildcard origins.
- Tauri desktop/APK use **bearer tokens** + explicit CORS; cookie sessions only for the PWA (same origin).
- No sprites or card images stored in the server/container.
- Security defaults: invite-only registration, no default passwords, one-time admin setup code, rate limiting on auth/setup/sync, secure cookies, CSRF protection on cookie routes, validation of every input, explicit authorization checks, secure headers. Secrets (session secret, SMTP, OIDC) only via environment, never stored in the DB or in backups.

### Platforms and releases

- Keep desktop: Linux, Windows, macOS. macOS build stays a **separate manual workflow** (minutes cost), never triggered by normal release tags.
- Keep Android APK.
- Add installable **PWA** with offline app shell (no push, no GitHub Pages, served only by the server). Remove “Web version published on GitHub Pages” from the roadmap.
- Server image: separate image `ghcr.io/ntsciccio/ntspokedex-server:X.Y.Z`; git tag remains `server-vX.Y.Z`; amd64 + arm64; PWA included in the image. GitHub Actions image builds only on `server-vX.Y.Z` tags; public repo; Linux runner only.
- Server has independent semver and `/api/v1`; app/server compatibility check; server changelog.
- No release bump/tag/push unless the owner explicitly asks.
- Respect `AGENTS.md`: no state-changing git commands.

### Server stack and hosting

- Node 24, TypeScript, Hono, Better Auth, Drizzle, SQLite, Zod validation; stable versions only.
- Same repository, `server/` folder, GPL-3.0-or-later.
- Any Docker host amd64/arm64, up to ~50 users; only SQLite on a volume.
- Daily automatic backup with rotation; configurable backup folder (can be on another disk); manual backup also from admin UI (step 7); restore instructions.
- Backups use SQLite backup API or `VACUUM INTO`, never copying the open DB file.
- Migrations run automatically on startup **after** a backup; backup failure blocks migration.

### Product/auth scope (final product)

- Login with **username + password**; email optional.
- Better Auth username plugin verified (docs checked 2026-12-23): it adds `username`/`displayUsername` but `signUp.email` still requires an `email`. When the user gives no email, store an internal synthetic address such as `<uuid>@users.invalid` (`.invalid` TLD, never used for sending). If the user adds a real email later, replace it.
- First admin created at step 4 from a **first-start page** with a one-time code printed in the server logs. CLI remains available for emergency recovery.
- Session list and revocation are included (not optional).
- SMTP and OIDC are **optional features inside the project** (not out of scope, not required for basic running).
- Invite-only by default; the admin can enable open registration (off by default). Roles `admin` and `member`; admin can read the server DB (documented and shown to the user at login; no client-side encryption).
- One active account per device. Logout asks whether to keep or remove local data.
- Sharing: read-only per collection, chosen people, revocable, off by default.
- Comparison: “a me manca, tu ce l'hai doppio”.

### Data and API additions

- Multiple collections per user.
- Shiny, regional forms, card quantities, wishlist.
- Quantity applies **only to cards**. Pokémon, shiny and forms are only owned/missing; no quantity on `pokemon_entries`.
- PokeAPI shiny: `sprites.other["official-artwork"].front_shiny`, fallback `sprites.front_shiny`.
- Forms: from `varieties` of `/pokemon-species/{id}`, loaded only in the detail view. Only `-alola`, `-galar`, `-hisui`, `-paldea`; exclude totem, cap and zen forms. Italian names for Hisui/Paldea forms live in locale files.
- Existing PokeAPI/TCGdex calls are not changed; only additive fields/behavior. Data access stays in `src/services/pokeapi.ts` and `src/services/tcgdex.ts`.
- New local data and the sync queue live in **IndexedDB**, not `localStorage`. Write errors are shown to the user, never swallowed silently.
- Old `localStorage` keys (`ownedPokemon`, `ownedCards`, `ownedCardDex`) stay intact. Update `PRODUCT.md` decision 2.
- Migration without loss into a first collection; default name `Collezione principale` / `Main collection`.
- New versioned JSON export format; keeps importing old JSON exports and CSV.
- **Rule 12** (update `PRODUCT.md` decision 18): a possessed card marks all its Pokémon; removing the last card of a Pokémon removes the mark; removing a Pokémon removes its cards, and other Pokémon of those cards follow the same rule. Only tests on this behaviour may change.
- Offline must also work for **Pokémon names and types**, saved on the device (IndexedDB cache, language-aware), without one request per Pokémon (see §5.1).
- Characterisation/safety tests before changes: migration, old export import, card/variant ownership.
- Existing 99 tests stay green; only tests touched by rule 12 may change.

### Documentation

- `PRODUCT.md`: remove “No accounts, no backend” and the cloud-sync discard; update decision 2 (IndexedDB), decision 18 (rule 12), constraints, decisions and roadmap. Remove GitHub Pages web version from roadmap.
- `README.md`: update only user-facing/privacy parts.
- `docs/self-hosting/`: dedicated, generic self-hosting guide in English (see §12). `server/README.md` is a short developer page that links to it.
- Add `SECURITY.md`.

---

## 3. Step 0 — live API checks (done)

Checked live on 2026-12-22:

- PokeAPI `GET /api/v2/pokemon/6` → 200.
  - `sprites.other["official-artwork"].front_shiny`: present.
  - `sprites.front_shiny`: present.
- PokeAPI species varieties:
  - #37 Vulpix → `vulpix`, `vulpix-alola`
  - #157 Typhlosion → `typhlosion`, `typhlosion-hisui`
  - #724 Decidueye → `decidueye`, `decidueye-hisui`
  - #503 Samurott → `samurott`, `samurott-hisui`
  - #128 Tauros → `tauros-paldea-combat-breed`, `tauros-paldea-blaze-breed`, `tauros-paldea-aqua-breed`
  - Filter must match `-(alola|galar|hisui|paldea)(-|$)`, not only an exact suffix.
- TCGdex `GET /v2/it/cards?dexId=eq:6` → 200, 88 cards, first `2024sv-1` (Charizard).
- Detail view already fetches `/pokemon-species/{id}` for the localized name; `varieties` can be read from that same response (no extra request for the detail, nothing loaded in the grid).
- Better Auth check (2026-12-23): username plugin requires email in core `signUp.email`; synthetic internal email needed when owner gives no real email.

---

## 4. Architecture

```
Tauri desktop/APK ── HTTPS + bearer token ──┐
PWA (same origin as server) ── HTTPS + cookie ──┼──► Reverse proxy (any, HTTPS) ──► Docker container (Node 24)
                                                │                                      Hono API /api/v1
                                                │                                      Better Auth + Drizzle
                                                │                                      SQLite on /data volume
                                                └────────────────────────────────────► PWA static files
```

- Single server container serves `/api/v1`, Better Auth endpoints and the built PWA. It only speaks HTTP to the proxy, bound to `127.0.0.1` by default.
- The server is agnostic to proxy, VPN, DNS and domain. Deployment choices live only in the self-hosting guide.
- Static app shell cached by service worker; local data stays in browser/Tauri IndexedDB. API responses and PokeAPI/TCGdex images are not stored by the server.
- App onboarding (native apps): HTTPS URL → `GET /api/v1/info` (reachability, TLS, group name, API/server compatibility, server epoch) → login. PWA skips this step because it is served from the same origin.
- Settings (sidebar and mobile, accessible also logged out): Server & account, Sync, Data & backup, Language, Info.
- Local-first without server or offline; sync runs when reachable. Changing server or logging out must not silently destroy local data.

---

## 5. Data model

### 5.1 Local client state

- Old keys remain untouched: `ownedPokemon`, `ownedCards`, `ownedCardDex`.
- New local storage in **IndexedDB** (versioned schema v2):
  - collections: id, name, order, active collection id;
  - Pokémon entries: dex id, form, shiny flag (owned/missing only, no quantity);
  - card entries: card id, variant, language, condition, quantity, dex ids list;
  - wishlist entries: kind + item key;
  - per-device settings: server URL (native), last sync cursor, server epoch, pending mutation queue;
  - offline cache: names from the single species-index request plus the existing `pokemonNames` table; types from the `pokemon` list in the `/type/{id}` responses the app already fetches (about 20 requests instead of 1025). Generation lists are cached too.
- IndexedDB write failures are surfaced to the user via toast/StateMessage; migration must not mark as completed if writing fails.
- First migration: old localStorage data → first collection (`Collezione principale` / `Main collection`); old keys stay.
- Export JSON v2: versioned document with all collections/entries; import accepts v2, old v1 JSON and CSV.
- With sync active, import warns that it replaces the active collection **also on the server**; replacement is applied as sync mutations (queued if offline).
- First login when both sides have data (three choices):
  - **default**: add local collections as separate collections (server collections kept);
  - use server (replace local);
  - overwrite server (replace server with local).
    An automatic JSON export is made before every replacement (local or server).
- If the server has data and the device is empty → use server; if the server is empty → upload local data after confirmation.
- Logout: ask “keep local data” or “remove from this device”; warn if unsynced changes are still queued.

### 5.2 Server database (SQLite + Drizzle)

Auth/system:

- Better Auth tables: `user` (+ `role`: `admin` | `member`, `username`, `displayUsername`; email may be synthetic/internal), `session`, `account`, `verification`.
- `invites`: id, token hash, created_by, expires_at, used_by, used_at, created_at.
- `app_settings`: group name, open-registration flag, backup retention, server epoch, compatibility values. No secrets: SMTP/OIDC configuration comes from environment.
- `backup_runs`: id, started_at, finished_at, status, filename, size, trigger (`auto` | `admin`), error.
- `user_sync_state`: user_id, current revision.
- `sync_mutations`: user_id, mutation_id (UUID), applied_at — idempotency; periodic cleanup by age (tombstones are never deleted).

User data:

- `collections`: id (client-generated UUID), user_id, name, sort_order, created_at, updated_at, deleted_at, rev.
- `pokemon_entries`: collection_id, dex_id, form (empty string for base), shiny (0/1), deleted_at, rev.
  - unique key: `(collection_id, dex_id, form, shiny)`.
  - **no quantity**.
- `card_entries`: collection_id, card_id, variant, language, condition, quantity (> 0), dex_ids (JSON integer list), deleted_at, rev.
  - unique key: `(collection_id, card_id, variant, language, condition)`.
  - “not specified” is the empty string `''`, never `NULL`: in SQLite multiple NULLs do not violate UNIQUE.
  - `dex_ids` is the list of all Pokémon the card belongs to; used by rule 12.
  - quantity applies to cards only (copies).
- `wishlist_entries`: collection_id, kind (`pokemon` | `card`), item_key, deleted_at, rev.
  - unique key: `(collection_id, kind, item_key)`; card item keys use the same identity fields (card id, variant, language, condition).
- `collection_shares`: collection_id, user_id, created_at.
  - primary key: `(collection_id, user_id)`; read-only share; owner-managed; revocable; off by default.

### 5.3 Rule 12 and migration specifics

- Rule 12 (replaces PRODUCT.md decision 18):
  - owning a card marks all its Pokémon (`dex_ids`);
  - removing the last card of a Pokémon unmarks that Pokémon;
  - removing a Pokémon removes its cards, and other Pokémon belonging to those cards follow the same rule.
- Client applies rule 12 in the mutation batch; only tests on this behaviour may change.
- Server re-applies “possessed card ⇒ its Pokémon are possessed” in the same transaction. It never removes a Pokémon on its own: removal only comes from an explicit user action.
- Migration from old localStorage:
  - if both `cardId` and `cardId|variant` exist, keep only the variants (drop the base key) to avoid false duplicates; dedicated test;
  - old `ownedCardDex` (card id → single dex id) becomes a one-element `dex_ids` list (empty if unknown), flagged locally as incomplete. Multi-Pokémon cards (e.g. TAG TEAM) are incomplete after migration: complete the list from the `dexId` field of the TCGdex card detail, already fetched when the Cards tab opens, then re-apply rule 12;
  - new fields `language` and `condition` default to `''`; variant from key suffix or `''`;
  - quantity defaults to 1 for legacy entries.

### 5.4 Sync protocol

- Server is authoritative for ordering, not truth; each user has a monotonic server revision.
- **Server epoch**: generated on first start and regenerated on every backup restore. Client stores epoch; if epoch differs it performs a full resync **without losing queued local changes** (keep pending mutations, pull all server state, overlay pending, then push pending).
- **Restore safety**: a restore can bring back data older than what devices hold. Before the full resync the client automatically exports its local collections to JSON and tells the user the server was restored and what to do if recent changes are missing.
- Client sends `since` + mutation batch; server applies batch in one transaction, assigns new revisions, returns rows (including tombstones) with `rev > since`.
- Each changed row receives its own unique monotonic per-user revision, allowing stable pagination.
- Mutation types:
  - `collection.upsert` / `collection.delete`
  - `pokemon.set` (owned/missing; form + shiny)
  - `card.set` (quantity 0 = tombstone; card identity + dex_ids)
  - `wishlist.set` (present/absent)
- **Batch limit**: maximum mutations per batch (constant, tested; server rejects larger batches). **Paginated responses**: `{ rev, changes, hasMore, nextSince }`; client loops until `hasMore` is false.
- Idempotency: mutations carry client UUIDs; duplicates ignored via `sync_mutations`.
- `sync_mutations` cleanup runs periodically by age (default configurable, e.g. 30 days); tombstones stay.
- Incoming changes never overwrite items that still have a pending local mutation in the queue; pending local edits win locally and are pushed later.
- Every mutation verifies that the collection belongs to the authenticated user, even when the UUID came from the client. Failures reject the transaction.
- Conflicts: last mutation received by the server wins per item (LWW), including offline concurrent edits; tombstones prevent deleted items from returning.
- Sync triggers: app open, after local edits (debounced), manual “Sync now”; no real-time, no Android background sync.
- Server never stores sprites/card images.

---

## 6. API (proposed)

Public:

- `GET /healthz` — container liveness.
- `GET /api/v1/info` — no auth: `{ apiVersion, serverVersion, groupName, minAppVersion, serverEpoch }`; used by onboarding, compatibility check and epoch check.

Authenticated:

- Better Auth under `/api/auth/*`; PWA uses cookie session; Tauri/APK use bearer token. Username + password login; optional email; optional OIDC.
- `GET /api/v1/me` — current user/role.
- `GET /api/v1/users` — minimal member list (id, username, display name) for choosing who to share with.
- `GET /api/v1/collections` — own collections metadata.
- `POST /api/v1/sync` — body `{ since, epoch, mutations[] }` → `{ rev, epoch, changes[], hasMore, nextSince }`; batch limit and paginated response; full resync when epoch differs.
- `GET /api/v1/collections/:id/shares` — owner lists shares.
- `PUT /api/v1/collections/:id/shares/:userId` — owner shares collection read-only with a chosen user.
- `DELETE /api/v1/collections/:id/shares/:userId` — owner revokes share.
- `GET /api/v1/shared` — collections shared with the current user (read-only).
- `GET /api/v1/shared/collections/:id` — read-only contents of a shared collection.
- `GET /api/v1/collections/:id/compare/:otherId` — always one of my collections vs one collection I own or that is shared with me. Returns: missing for me and present there, the reverse, and common items. Cards are compared by card id + variant, summing quantities across language and condition; “doppio” = total ≥ 2. Pokémon, shiny and forms compare only owned/missing.
- Admin (CLI earlier, UI at step 7): users, invites, disable user, session list/revoke, open-registration flag, backup trigger/list, SMTP/OIDC status (read-only).
- Sessions: authenticated user can list and revoke their own sessions.

Conventions:

- Zod validation on every input; uniform error body `{ code, message }`.
- Rate limit login, setup, invites and sync; CSRF protection on cookie routes; role checks on admin routes; CORS allowlist only for Tauri origins (verified per platform) + dev localhost.
- API version compatibility checked by the app; incompatible server shows clear blocking message with update instructions.

---

## 7. Auth, users, admin, onboarding

- Invite-only by default: admin creates invite link/code; user registers with username + password (email optional). Open registration can be enabled by the admin.
- Better Auth username plugin: username required, password; synthetic internal email `<uuid>@users.invalid` when no real email, never used for sending; real email can be added later and replaces internal one.
- First admin: step 4 first-start page using a one-time code printed in server logs; code invalid once an admin exists; rate-limited; CLI only for emergency recovery/password reset.
- Roles: `admin`, `member`. Admin manages users/invites/backups, can read DB (documented; no E2EE).
- Session management: users see and revoke their active sessions in Settings (step 3 UI wired once server endpoints exist); admin can revoke any session.
- Password reset: via admin (CLI/UI) or optional SMTP flow if configured.
- SMTP and OIDC: optional, inside project scope; configured via environment; when absent, local password auth works unchanged.
- Native onboarding: HTTPS URL → `/api/v1/info` check (reachable, HTTPS, compatible, epoch) → login; URL saved and editable in Settings.
- PWA onboarding: same origin, skips URL step → login.
- Offline/session expiry: local collection remains readable; sync shows offline/expired state and retries.
- Sharing off by default; server enforces read-only on shared collections and owner check on every write.

---

## 8. Client features (steps 2–3)

- Multiple collections: create, rename, delete (confirmation), switcher; active collection persisted.
- Quantities: only cards; owned card when quantity > 0; decrementing to 0 removes/ tombstones the card and applies rule 12.
- Pokémon ownership: owned/missing only; shiny and regional forms are separate owned/missing entries; shiny/forms do not increase base-generation progress.
- Shiny: from PokeAPI official artwork shiny with fallback; no changes to existing fetch calls.
- Regional forms: only in detail view, from species `varieties`; filter alola/galar/hisui/paldea; exclude totem/cap/zen; localized names for Hisui/Paldea in `src/locales/` (keys lower_snake_case; fallback species name).
- Wishlist: separate synced list per collection with filter/indicator.
- Settings: Server & account (server URL, login/logout, sessions list/revoke), Sync (status, last sync, epoch, sync now), Data & backup (existing Data panel moved here, v2 export/import, legacy import warning), Language, Info. Accessible without login; mobile/320px; dark palette only; all strings via `t()`.
- Offline: all local features work offline; names and types cached as in §5.1; pending mutations persisted and retried.
- Import/export: v2 JSON, legacy JSON/CSV; import confirmation includes server replacement warning when sync active; automatic JSON export before any replacement.
- First login conflict flow as in §5.1, including automatic export before replacement.

---

## 9. PWA and self-hosting

### 9.1 PWA

- Manifest, icons from `docs/logo.svg`, service worker for shell/static assets only; installable; offline shell; no push; iPhone via PWA only.
- Served from the server image at `/`; API at `/api/v1` same origin; cookie session; HTTPS required.

### 9.2 Deployment contract (what every setup must provide)

The guide documents this contract first; any setup that meets it is supported:

1. Docker host amd64/arm64 with a persistent volume.
2. An HTTPS hostname with a publicly trusted certificate, at the root of the hostname (no sub-path).
3. A reverse proxy that forwards to the container, preserves `Host` and sets `X-Forwarded-For` / `X-Forwarded-Proto`.
4. Public URL and trusted proxy set via environment.
5. Client devices can reach that hostname (Internet, LAN or VPN: the server does not care).

### 9.3 Recommended setup

- **Caddy** as reverse proxy (automatic HTTPS, short configuration) and **Tailscale** as VPN (nothing exposed to the Internet).
- Explain the trade-off plainly: every device must have Tailscale installed and active, PWA included. Who does not want that can publish the proxy on the Internet, following the exposure checklist.
- Certificate options, generic: `*.ts.net` certificate through Tailscale (no domain needed), DNS-01 with any supported DNS provider for a private hostname, HTTP-01/TLS-ALPN-01 for a public one.
- When sharing the server with others over a VPN, restrict guests to the HTTPS port only.

### 9.4 Alternatives

- Short, tested examples for other common proxies (at least Nginx and Traefik), and a “public server, no VPN” path with the exposure checklist.
- All examples use placeholders (`pokedex.example.com`, `100.x.y.z`). No real domain, provider account, IP or personal setup anywhere in the repository.

---

## 10. Docker, migrations, backups, CI/releases

- Dockerfile multi-stage; non-root; healthcheck `/healthz`; volume `/data` for SQLite and backups; multi-arch `linux/amd64` + `linux/arm64`.
- Separate image: `ghcr.io/ntsciccio/ntspokedex-server:X.Y.Z`; built only on git tag `server-vX.Y.Z`; PWA included; repo public; Linux runner only.
- Migrations: startup lock, pre-migration SQLite backup, apply Drizzle migrations, fail fast if backup or migration fails.
- Backups: SQLite backup API or `VACUUM INTO` (never copy open file); configurable backup directory via environment (can be another disk/volume); daily schedule with retention; admin-triggered backup in step 7; list/status; restore instructions. The backup routine itself is built in step 4, because migrations depend on it.
- **Restore and epoch**: restore procedure creates a new server epoch (restored DB alone must not keep old epoch); clients detect epoch change and do full resync preserving queued changes.
- Server changelog; app/server compatibility via `/api/v1/info`.
- Existing desktop/Android release workflow unchanged; macOS manual workflow remains separate and untouched.

---

## 11. Tests and regression policy

Baseline: 99 existing tests must stay green; only tests touched by rule 12 may change.

- Step 1 characterisation tests (before code changes): old JSON/CSV import, card/variant ownership rules, storage fallbacks.
- Client: migration old localStorage → IndexedDB without deleting old keys; error shown on IndexedDB write failure; variant dedup migration (`cardId` + `cardId|variant` keeps only variants); v2 export/import + legacy imports; multiple collections; card quantities; shiny/forms owned/missing; wishlist; offline names/types cache; rule 12 cases; sync queue/idempotency/LWW/pending-overlay/epoch full resync preserving queue with JSON export first; logout keep/remove; `dex_ids` completion for multi-Pokémon cards; PokeAPI shiny/forms parsing (mock module boundary); locale parity.
- Server: username login + synthetic email; first-admin one-time code; invites/roles; authorization isolation (user cannot read/write another user’s collection, share checks); sync transaction/tombstone/idempotency/LWW; batch limit + pagination; server epoch rotation on restore; periodic cleanup of sync_mutations (tombstones preserved); server rule 12 implication; backup create/rotate/restore; forwarded headers ignored from untrusted sources; open registration off by default; migrations with pre-backup; CORS origins; rate limits.
- CI checks: existing four checks (`pnpm test`, lint, build, `cargo check --locked`) + server tests/typecheck/lint; Docker image smoke test (health, info, PWA, sync round-trip) where cheap. The recommended setup and each proxy example are tried once by hand before release.

---

## 12. Documentation

- `PRODUCT.md`: local-first + optional self-hosted server; remove “no accounts/backend” constraint and cloud-sync discard; update decision 2 (IndexedDB local data + sync queue, legacy localStorage retained), decision 18 (rule 12); add decisions for server, username auth, shares/compare, final scope; roadmap remove GitHub Pages web version.
- `README.md`: user-facing install/privacy notes only; mention optional server/PWA and offline names/types.
- `docs/self-hosting/` (English), written for people who install, not for developers:
  - `README.md`: deployment contract (§9.2), choose your setup, quick start with `docker-compose.yml`;
  - `caddy-tailscale.md`: recommended setup, step by step;
  - `other-proxies.md`: Nginx, Traefik, public server without VPN;
  - `configuration.md`: every env var with default;
  - `operations.md`: first admin code, invites, upgrades, backup/restore with epoch rotation, troubleshooting;
  - `security.md`: exposure checklist.
- `server/README.md`: short developer page (run, test, structure) linking to the guide.
- The main `README.md` only links to the guide in one line.
- `SECURITY.md`: threat model, HTTPS requirement, token/cookie handling, CORS, admin responsibilities, backup security, report contact.

---

## 13. Decisions recorded (answers to v1 questions)

1. Rule 12 = update `PRODUCT.md` decision 18: possessed card marks all its Pokémon; removing last card removes mark; removing Pokémon removes its cards and other Pokémon of those cards follow same rule. Only tests on this behaviour may change.
2. Sharing & comparison = both: read-only per-collection share to chosen users, revocable, off by default; comparison “a me manca, tu ce l'hai doppio”. `collection_shares(collection_id, user_id, created_at)` and APIs included now.
3. Defaults confirmed except quantity only on cards; no quantity on `pokemon_entries`.
4. Deployment is generic: any HTTPS reverse proxy, with or without VPN. The docs recommend Caddy + Tailscale. No reference to the owner’s own domain, DNS provider or server.
5. Comparison: my collection vs one shared collection; “doppio” = total quantity ≥ 2 for the same card and variant, across languages and conditions.
6. Offline names/types after the first online session are enough.

## 14. Remaining doubts

1. **Tauri CORS origins**: exact origins to verify per platform during implementation (`tauri://localhost`, `http://tauri.localhost`; dev `http://localhost:1420`); only verified origins added to allowlist.

---

## 15. Work order

0. **Done / waiting approval**: live PokeAPI + TCGdex check and Better Auth email check; present architecture, DB schema and API; wait for owner OK.
1. Safety/characterisation tests on current behaviour (before touching code).
2. New local data model in IndexedDB, migration, export/import and rule 12.
3. Local UI: multiple collections, shiny and forms, card quantities, wishlist, Settings, offline names/types.
4. Server: base, DB, auth (username + optional email, optional OIDC/SMTP), first-start admin page with one-time log code, invites, sessions, backup routine used by migrations.
5. Sync API, then app sync (epoch, pagination, batch limit, pending overlay, cleanup, authorization, rule-12 transaction).
6. Sharing and comparison (`collection_shares` and APIs already defined; implement and UI).
7. Admin UI and backups (daily schedule, rotation, manual trigger, restore with epoch rotation).
8. PWA, Docker image (`ghcr.io/ntsciccio/ntspokedex-server:X.Y.Z`), CI, and the self-hosting guide in `docs/self-hosting/`.

Each step: small, testable, app working at the end.

---

## 16. Working method

- At the start of every backend step ask: **“lo scrivi tu o lo scrivo io?”**
- If the owner writes it: explain the concept, give objective and tests, then review/correct their code without rewriting it.
- Smallest complete change; no extra abstractions or dependencies without asking; keep existing conventions.
- No state-changing git commands; no release/version bump/tag/push without explicit owner request.
- After every step run and report:

```
pnpm test
pnpm run lint
pnpm run build
cd src-tauri && cargo check --locked
```

Plus server checks when server code exists, and `pnpm exec i18next-cli extract` when `t()` keys change.

---

## 17. Out of scope (for now)

Public hosted instance operated by the project, passkeys, magic links, end-to-end encryption, real-time sync, push notifications, GitHub Pages web version, native iOS app, image caching/proxy in server, theme switcher, trading/social features, automatic releases. SMTP and OIDC are **not** out of scope: they are optional in-project features.
