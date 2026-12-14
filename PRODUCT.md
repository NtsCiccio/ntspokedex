# Product

<!-- impeccable:product-schema 1 -->

## Platform

desktop + android (Tauri 2)

## Users

Primary user: a collector (the maintainer included) who wants to track their Pokémon collection
while playing. The app is open source and publicly downloadable: anyone can use it, without an
account.

Contexts of use:

- Desktop (Windows, Linux, macOS): gaming or inventory session, quick lookups.
- Android (phone): checking on the go while playing, without opening the PC.

Out of scope: people looking for a social network, online trading or an encyclopedic Pokédex with
every game mechanic.

## Product Purpose

NTS Pokédex is a fast personal tracker for knowing which Pokémon are owned and which are missing,
organised by generation. Success means marking or checking the state of the collection in a few
seconds, with no accounts and no proprietary services. It differs from a generic Pokémon site
because personal progress is the centre of the app and the data stays local, under the user's
control.

## Positioning

A lightweight, local-first, open source Pokédex focused on tracking a collection rather than just
looking things up.

## Operating Context

- Tauri 2 app with a React/Vite UI; the same code for desktop and Android.
- Pokémon data and sprites from PokeAPI, TCG cards and prices from TCGdex, at runtime: browsing needs
  network, viewing the collection does not.
- Collection stored on the device (`localStorage`, keys `ownedPokemon` and `ownedCards`).
- Backup and manual transfer through JSON and CSV export/import.
- UI in Italian and English (i18next, source language: Italian).

## Capabilities and Constraints

Current features:

- Browsing by generation, with a progress bar and an `owned/total` count.
- Searching by name or number and filtering all / owned / missing, inside the active generation.
- Searching outside the active generation too: results in other generations are proposed with their
  generation, and one click takes you there.
- Undoing the last bulk action ("Complete the set", import) from a toast.
- Marking or removing a Pokémon from the collection (card or detail view).
- Detail view with types, base stats and previous/next navigation, in a large modal.
- Card scans open at full size: the lightbox loads the 600px image from TCGdex, not the thumbnail.
- Downloading the missing Pokémon of a generation as `.txt`, with localised names.
- "Complete the set": marks every missing Pokémon of the active generation as owned, after
  confirmation.
- Collection export/import as JSON and CSV, with a folder picker.
- New release notice: a button in the header that opens the GitHub Releases page.
- Distributed builds: Windows portable, Linux AppImage, macOS universal app, signed Android APK.

Constraints:

- No accounts, no backend.
- Local persistence in `localStorage`: deleting the app profile deletes the collection.
- PokeAPI and TCGdex as runtime sources: no offline cache of the data.
- Unsigned binaries (Windows, macOS): SmartScreen and Gatekeeper warn.
- Android has no auto-update: the APK is reinstalled by hand.
- Dark UI only, no theme switcher.

## Brand Commitments

- Product name: "NTS Pokédex" / `ntspokedex` (technical name).
- Open source, public repository, code under GPL-3.0-or-later.
- No brand assets, tone or visual constraints beyond the above.

## Evidence on Hand

- Code in this repository (Tauri + React + TypeScript + Tailwind + shadcn).
- Data and images from PokeAPI.
- Translations: `src/locales/it.json`, `src/locales/en.json`.
- No testimonials, user metrics, pricing or marketing material: never invent numbers or claims.

## Product Principles

1. **Local first**: the collection belongs to the user and stays under their control.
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

| #   | Decision                                                                                   | Why                                                                                               | Accepted consequence                                                                                                                                    |
| --- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Tauri 2 instead of Electron or a website                                                   | small binaries, low memory, one codebase for desktop and Android                                  | smaller plugin ecosystem; some APIs have to be added as plugins                                                                                         |
| 2   | `localStorage` instead of files or a database                                              | zero backend, zero migrations, trivially automatic saving                                         | data lost when the app profile is deleted; the export is the backup                                                                                     |
| 3   | PokeAPI at runtime, no bundled dataset                                                     | data always current and a light app                                                               | network needed to browse; no offline use of the data                                                                                                    |
| 4   | Dark UI only                                                                               | one palette to maintain, contrast already verified                                                | no light theme for those who prefer it                                                                                                                  |
| 5   | shadcn/ui components instead of ad-hoc widgets                                             | visual consistency, accessibility already handled                                                 | no one-off CSS for new controls                                                                                                                         |
| 6   | i18next with Italian as the source language                                                | new strings are born in Italian, English follows                                                  | every visible string goes through `t()`                                                                                                                 |
| 7   | JSON and CSV as exchange formats                                                           | one machine-readable, one opens in a spreadsheet                                                  | two parsers to maintain, both tested                                                                                                                    |
| 8   | Destructive actions ask for confirmation (import, complete the set)                        | they avoid overwriting the collection with a wrong click                                          | one extra click in bulk actions                                                                                                                         |
| 9   | Tag-driven releases with GitHub Actions                                                    | one release per `vX.Y.Z` tag, artifacts always identical                                          | the tag must match the version (CI verifies it)                                                                                                         |
| 10  | No auto-update: notice + GitHub link                                                       | the Windows portable cannot update itself and Android requires a manual install                   | the user downloads by hand; no signing key for updates to guard                                                                                         |
| 11  | Windows portable `.exe` instead of an installer                                            | starts without installation, no UAC                                                               | SmartScreen warns; no auto-update and no system integration                                                                                             |
| 12  | Android `aarch64` only                                                                     | much shorter CI builds, modern phones are arm64                                                   | no APK for arm32/x86 devices                                                                                                                            |
| 13  | Version in 4 files, aligned by hand                                                        | a single number verified by CI                                                                    | bump to remember in `package.json`, `tauri.conf.json`, `Cargo.toml`, `Cargo.lock`                                                                       |
| 14  | TCG cards from TCGdex, free and keyless                                                    | Italian printings and variants with no backend and no keys                                        | coverage limited to the sets on TCGdex; prices come from Cardmarket                                                                                     |
| 15  | Ownership on two levels: card and variant                                                  | you can say "I have the card" without choosing a variant                                          | two lists (`ownedPokemon`, `ownedCards`); an owned variant implies the card                                                                             |
| 16  | Indicative prices in EUR, no external links                                                | the app promises no valuations and takes no market responsibility                                 | the user checks elsewhere; switching currency is only a preference to add                                                                               |
| 17  | Detail in a large modal, full screen on phones                                             | the same content must stay readable on desktop and below the mobile safe area                     | on desktop the grid is no longer visible next to the modal                                                                                              |
| 18  | An owned card implies the Pokémon; removing the last card (or the Pokémon) clears the flag | marking printings must not require marking the Pokémon as well                                    | removing the last printing makes the Pokémon missing even if it was marked by hand; removing the Pokémon removes its printings (local card → dex index) |
| 19  | A single **Data** panel for export and import, with labels and counts                      | backup and restore are the same mental operation; the dropdown did not explain what the file held | one extra click to export; the panel is the only place to know                                                                                          |
| 20  | Import is "replace" only, with preview and confirmation inside the panel                   | the preview avoids overwriting the collection with a wrong click                                  | no "merge": merging two collections by hand stays manual                                                                                                |
| 21  | Missing Pokémon downloadable as numbered TXT or CSV with number + name                     | TXT is read at a glance, CSV opens in Excel and sorts                                             | two formats to maintain, same content                                                                                                                   |

## Roadmap

Ordered by value against cost. Not a commitment: a list to pick from.

**Next (high value, low cost)**

1. **Multiple collections** (one per game or per person) with a name and a switcher.
2. **File storage** alongside `localStorage`, so deleting the profile does not destroy the
   collection.
3. **Web version** published on GitHub Pages: usable from the browser with nothing to install.

**Later (high value, medium cost)**

4. **More UI languages** (ES, DE, FR): Pokémon names are already localised by PokeAPI.
5. **Offline dataset** (names, types, sprites cached) for use without network.

**After (high cost or niche value)**

6. **Real auto-update** with an NSIS installer on Windows.
7. **Variants** (shiny, regional forms) as a state separate from owned.

Done: undo on bulk actions, search beyond the active generation, summary with percentage and almost
complete generations (0.6.x); TCG cards with variants and indicative prices (0.8.0).

Discarded for now: accounts and cloud sync, trading or social features, game mechanics, competitive
stats.
