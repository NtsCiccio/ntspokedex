# Product

<!-- impeccable:product-schema 1 -->

## Platform

desktop + android (Tauri 2), plus an installable PWA served by the optional self-hosted server

## Users

Primary user: a collector (the maintainer included) who wants to track their Pokémon collection
while playing. The app is open source and publicly downloadable: anyone can use it without an
account.

A single user or a small group (club, family, friends) can optionally run their own self-hosted
server for multi-device sync, read-only sharing and collection comparison.

Contexts of use:

- Desktop (Windows, Linux, macOS): gaming or inventory session, quick lookups.
- Android (phone): checking on the go while playing, without opening the PC.
- Browser (PWA): same collection from any device where the self-hosted server is reachable.

Out of scope: people looking for a social network, online trading or an encyclopedic Pokédex with
every game mechanic.

## Product Purpose

NTS Pokédex is a fast personal tracker for knowing which Pokémon are owned and which are missing,
organised by generation. Success means marking or checking the state of the collection in a few
seconds, with no mandatory account and no proprietary services. It differs from a generic Pokémon
site because personal progress is the centre of the app, the data stays local by default, and any
server is optional and self-hosted.

## Positioning

A lightweight, local-first, open source Pokédex focused on tracking a collection rather than just
looking things up, with an optional self-hosted server for sync, sharing and comparison.

## Operating Context

- Tauri 2 app with a React/Vite UI for desktop and Android; the same code builds the PWA served by
  the optional self-hosted server.
- Pokémon data and sprites from PokeAPI, TCG cards and prices from TCGdex, at runtime. Names, types
  and generation lists are cached in IndexedDB for offline browsing; sprites and cards need network.
- Local collection in IndexedDB: multiple collections, Pokémon entries (dex id, regional form,
  shiny; owned/missing only), card entries (card id, variant, language, condition, quantity, dex
  ids), wishlist, per-device settings, sync queue and offline cache. Legacy `localStorage` keys
  (`ownedPokemon`, `ownedCards`, `ownedCardDex`) stay intact for migration and are never deleted by
  the app.
- Backup and manual transfer through versioned JSON export (all collections) and CSV/legacy JSON
  import. Import merges with or replaces the local data after a preview, with an automatic JSON
  backup of the current data first.
- Optional self-hosted server (Node 24, Hono, Better Auth, Drizzle, SQLite in Docker, HTTPS behind
  any reverse proxy): invite-only accounts by default, sync, read-only per-collection sharing,
  comparison and PWA. No hosted service and no proxy/VPN/domain dependency.
- UI in Italian and English (i18next, source language: Italian).

## Capabilities and Constraints

Current features:

- Browsing by generation, with a progress bar and an `owned/total` count.
- Multiple collections: create, rename, delete (with confirmation) and switcher; active collection
  persisted.
- Searching by name or number and filtering all / owned / missing / wishlist, inside the active
  generation.
- Searching outside the active generation too: results in other generations are proposed with their
  generation, and one click takes you there.
- Marking or removing a Pokémon from the collection (card or detail view), with shiny and regional
  forms as separate owned/missing entries. Shiny and forms do not increase base-generation progress.
- Regional forms in the detail view only (Alola, Galar, Hisui, Paldea; totem, cap and zen forms
  excluded), with localized names and shiny artwork with fallback.
- TCG cards with variants, card quantities, wishlist and rule 12 ownership: an owned card marks all
  its Pokémon; removing the last card unmarks them; removing a Pokémon removes its cards and
  cascades to other Pokémon of those cards.
- Wishlist per Pokémon and per card, with a filter and an indicator in the grid.
- Undoing the last bulk action ("Complete the set", import) from a toast.
- Detail view with types, base stats and previous/next navigation, in a large modal.
- Card scans open at full size: the lightbox loads the 600px image from TCGdex, not the thumbnail.
- Downloading the missing Pokémon of a generation as `.txt` or `.csv`, with localised names.
- "Complete the set": marks every missing Pokémon of the active generation as owned, after
  confirmation.
- Settings with Server & account (login, sessions, logout), Sync (status, epoch, manual sync),
  Administration for admins (users, invites, settings, backups), Data & backup (v2 JSON export,
  CSV Pokémon list, v2/legacy JSON/CSV import), Language and Info, plus sharing/comparison from
  the collection switcher.
- Offline local features after the first online session, using cached species names, types and
  generation lists (no per-Pokémon name/type requests). IndexedDB write failures are surfaced to
  the user.
- New release notice: a button in the header that opens the GitHub Releases page.
- Distributed builds: Windows portable, Linux AppImage, macOS universal app, signed Android APK.

With the optional self-hosted server (final scope):

- Invite-only username + password accounts, joined through a link or a code, with password change,
  session list and revocation, admin and member roles.
- Backups created daily or on demand, downloadable from the admin panel.
- Multi-device sync with offline queue, idempotent mutations, pagination, server epoch and full
  resync after restore without losing queued local changes.
- Read-only per-collection sharing with chosen users, revocable and off by default, and collection
  comparison ("what am I missing that you have, what do you have double").
- Installable PWA served by the server; no push notifications.

Constraints:

- Local-first: no account and no backend are required to use the app. The server is optional and
  self-hosted; the project operates no public hosted instance.
- Local persistence in IndexedDB: deleting the app profile deletes the local collection; export is
  the backup. Legacy `localStorage` keys stay untouched.
- Server requires HTTPS with a publicly trusted certificate unless `ALLOW_HTTP=true`; native apps reject `http://` (except
  `localhost` development), invalid certificates and incompatible servers. No cleartext Android
  traffic.
- Server container speaks HTTP only to a reverse proxy, bound to `127.0.0.1` by default. No specific
  reverse proxy, VPN, DNS provider or domain is required or assumed.
- Server stores SQLite, its backups and a disposable copy of public data and images on one volume. Backups use SQLite backup API
  or `VACUUM INTO`, never a copy of the open file.
- No end-to-end encryption: the server admin can read the server database (documented and shown at
  login).
- PokeAPI and TCGdex are runtime sources. In the native apps the offline cache covers names, types and
  generation lists only; the PWA also keeps the images, cards and details already seen.
- No GitHub Pages web version: the PWA is served only by the self-hosted server.
- Unsigned binaries (Windows, macOS): SmartScreen and Gatekeeper warn.
- Android has no auto-update: the APK is reinstalled by hand.
- Dark UI only, no theme switcher.

## Brand Commitments

- Product name: "NTS Pokédex" / `ntspokedex` (technical name).
- Open source, public repository, code under GPL-3.0-or-later; server code in the same repository
  under the same license.
- No brand assets, tone or visual constraints beyond the above.

## Evidence on Hand

- Code in this repository (Tauri + React + TypeScript + Tailwind + shadcn).
- Data and images from PokeAPI.
- Translations: `src/locales/it.json`, `src/locales/en.json`.
- No testimonials, user metrics, pricing or marketing material: never invent numbers or claims.

## Product Principles

1. **Local first**: the collection belongs to the user and stays under their control; any server is
   optional and self-hosted.
2. **Fast tracking**: marking and checking must cost the fewest possible clicks.
3. **Readable progress**: the state per generation must be clear at a glance.
4. **Reliable and portable**: export/import avoids lock-in and keeps data recoverable.
5. **Open source, no frills**: real features before superfluous ones.

## Accessibility & Inclusion

- UI in Italian and English.
- Basic good practices: `aria-label` on icon buttons, visible focus, touch targets of at least 40px
  on mobile.
- No formal requirement (WCAG) declared. To be confirmed if needed.

## Decisions

Decisions taken and why. Change one, update this table in the same commit.

| #   | Decision                                                                                                                                                         | Why                                                                                                                                  | Accepted consequence                                                                                                                                   |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Tauri 2 instead of Electron or a website                                                                                                                         | small binaries, low memory, one codebase for desktop and Android                                                                     | smaller plugin ecosystem; some APIs have to be added as plugins                                                                                        |
| 2   | IndexedDB for local data (collections, entries, sync queue, offline cache); legacy `localStorage` keys kept                                                      | multiple collections, card quantities and sync need a versioned local database; local-first still works with no server               | deleting the app profile still deletes local data, export is the backup; schema migrations to maintain; old keys stay untouched for migration/fallback |
| 3   | PokeAPI and TCGdex at runtime, no bundled dataset; IndexedDB cache for names, types and generations                                                              | data always current and a light app                                                                                                  | the native apps need a network for details, cards and images; the PWA goes through its server, see 29                                                  |
| 4   | Dark UI only                                                                                                                                                     | one palette to maintain, contrast already verified                                                                                   | no light theme for those who prefer it                                                                                                                 |
| 5   | shadcn/ui components instead of ad-hoc widgets                                                                                                                   | visual consistency, accessibility already handled                                                                                    | no one-off CSS for new controls                                                                                                                        |
| 6   | i18next with Italian as the source language                                                                                                                      | new strings are born in Italian, English follows                                                                                     | every visible string goes through `t()`                                                                                                                |
| 7   | Versioned JSON and CSV as exchange formats                                                                                                                       | one machine-readable backup of everything, one opens in a spreadsheet                                                                | v2/legacy parsers and import conversion to maintain, all tested                                                                                        |
| 8   | Destructive actions ask for confirmation (import, complete the set, delete collection)                                                                           | they avoid overwriting the collection with a wrong click                                                                             | one extra click in bulk actions                                                                                                                        |
| 9   | Tag-driven releases with GitHub Actions                                                                                                                          | one release per `vX.Y.Z` tag, artifacts always identical                                                                             | the tag must match the version (CI verifies it)                                                                                                        |
| 10  | No auto-update: notice + GitHub link                                                                                                                             | the Windows portable cannot update itself and Android requires a manual install                                                      | the user downloads by hand; no signing key for updates to guard                                                                                        |
| 11  | Windows portable `.exe` instead of an installer                                                                                                                  | starts without installation, no UAC                                                                                                  | SmartScreen warns; no auto-update and no system integration                                                                                            |
| 12  | Android `aarch64` only                                                                                                                                           | much shorter CI builds, modern phones are arm64                                                                                      | no APK for arm32/x86 devices                                                                                                                           |
| 13  | Version in 4 files, aligned by hand                                                                                                                              | a single number verified by CI                                                                                                       | bump to remember in `package.json`, `tauri.conf.json`, `Cargo.toml`, `Cargo.lock`                                                                      |
| 14  | TCG cards from TCGdex, free and keyless                                                                                                                          | Italian printings and variants with no backend and no keys                                                                           | coverage limited to the sets on TCGdex; prices come from Cardmarket                                                                                    |
| 15  | Ownership on two levels: card and variant, with quantities on cards only                                                                                         | you can say "I have the card" without choosing a variant, and track copies                                                           | card identities include variant, language and condition; an owned variant implies the card; Pokémon, shiny and forms have no quantity                  |
| 16  | Indicative prices in EUR, no external links                                                                                                                      | the app promises no valuations and takes no market responsibility                                                                    | the user checks elsewhere; switching currency is only a preference to add                                                                              |
| 17  | Detail in a large modal, full screen on phones                                                                                                                   | the same content must stay readable on desktop and below the mobile safe area                                                        | on desktop the grid is no longer visible next to the modal                                                                                             |
| 18  | Rule 12: an owned card marks all its Pokémon; removing the last card unmarks them; removing a Pokémon removes its cards and other Pokémon of those cards cascade | marking printings must not require marking the Pokémon as well                                                                       | removing a Pokémon can unmark other Pokémon of its cards; shiny and regional forms stay separate and do not touch cards or base ownership              |
| 19  | A single **Data & backup** section in Settings, with labels and counts                                                                                           | backup and restore are the same mental operation; export/import belongs with preferences                                             | one extra click to export; the section is the only place to know counts                                                                                |
| 20  | Import merges (default) or replaces, with preview and an automatic JSON backup first                                                                             | merging two devices or an old backup must not cost data; the backup covers a wrong choice                                            | merge never removes and keeps the higher card count, so it cannot undo a deletion; backup failure or cancel aborts the import                          |
| 21  | Missing Pokémon downloadable as numbered TXT or CSV with number + name                                                                                           | TXT is read at a glance, CSV opens in Excel and sorts                                                                                | two formats to maintain, same content                                                                                                                  |
| 22  | Optional self-hosted server, never a project-hosted service                                                                                                      | friends/family/club can sync and share without giving up ownership of their data                                                     | users who want sync run a container and HTTPS reverse proxy; guide covers Caddy + Tailscale and alternatives                                           |
| 23  | Username and password are the only way to sign in; invite-only by default, admin/member roles                                                                    | family and friends need nothing else, and every other method is setup and attack surface                                             | no email, SMTP or OIDC; a forgotten password is reset by the admin from the command line; admin can read the server DB                                 |
| 24  | Read-only per-collection sharing and comparison, off by default                                                                                                  | sharing must be revocable and limited to chosen people; comparison answers "what am I missing"                                       | no public links or editing of shared collections; comparison sums quantities across language and condition, "double" means total >= 2                  |
| 25  | PWA served by the self-hosted server; no GitHub Pages version                                                                                                    | one origin, cookie session and offline shell; no second deployment target                                                            | no browser version without a server; no push notifications                                                                                             |
| 26  | No end-to-end encryption; server admin can read the server database                                                                                              | small self-hosted group with an invited admin and simple recovery                                                                    | documented and shown at login; secrets stay in environment, never in DB or backups                                                                     |
| 27  | Deleting a collection wins over offline edits made to it on other devices                                                                                        | a queued edit to a deleted collection must never block sync of everything else                                                       | those offline edits are dropped                                                                                                                        |
| 28  | Connecting an empty device to a server does not ask for a backup                                                                                                 | there is nothing to lose, and an empty backup file only confuses                                                                     | none: a device with any data still exports it first                                                                                                    |
| 29  | The server keeps a copy of PokeAPI and TCGdex data and images for its PWA                                                                                        | the sources stay the origin of all data, but an outage or a slow answer no longer stops the app, and they receive far fewer requests | prices checked after 12 hours, Pokémon data after 30 days, images never; up to 1 GB of disk, configurable; native apps still ask the sources directly  |
| 30  | HTTPS by default; `ALLOW_HTTP=true` for a private network                                                                                                        | some home servers have no domain                                                                                                     | browser only, no installation and no offline start over HTTP; native apps accept only HTTPS                                                            |
| 31  | The server is sized for family and friends: one container, one SQLite file                                                                                       | nothing else to install, back up or repair                                                                                           | not meant for hundreds of active users; no external database, no replicas                                                                              |
| 32  | Invites are sent as a link or as a code; backups can be downloaded by the admin                                                                                  | joining takes one tap; a copy outside the host survives the loss of its disk                                                         | a downloaded backup contains every user's data and must be protected by whoever keeps it                                                               |

## Roadmap

Ordered by value against cost. Not a commitment: a list to pick from.

**Later (high value, medium cost)**

1. **Offline sprites and card images in the native apps**, as the PWA already does.
2. **Real auto-update** with an NSIS installer on Windows.

**After (high cost or niche value)**

3. **Collection tools** such as richer comparison views.

Done: undo on bulk actions, search beyond the active generation, summary with percentage and almost
complete generations (0.6.x); TCG cards with variants and indicative prices (0.8.0); local data
model in IndexedDB, multiple collections, shiny and regional forms, card quantities, wishlist,
Settings, offline names/types cache; optional self-hosted server with sync, invites/accounts,
read-only sharing, comparison, admin panel/backups, PWA, Docker image and
self-hosting guide.

Discarded for now: public hosted instance, trading or social features, game mechanics, competitive
stats, theme switcher, passkeys, magic links, end-to-end encryption, real-time sync, push
notifications, GitHub Pages web version, native iOS app, email and
external sign-in providers, public share links, UI languages beyond Italian and English.
