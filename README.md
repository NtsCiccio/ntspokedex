<p align="center">
  <img src="docs/logo.svg" width="104" height="104" alt="NTS Pokédex logo">
</p>

<h1 align="center">NTS Pokédex</h1>

<p align="center">
  Your Pokémon collection, TCG cards included. On Windows, Linux, macOS and Android.<br>
  No account, no cloud, no ads: the collection stays on your device.<br>
  Sync, sharing and a browser PWA are optional, through a server you host yourself.
</p>

<p align="center">
  <a href="https://github.com/NtsCiccio/ntspokedex/releases/latest">Download the latest version</a>
</p>

![The Pokédex grid with the generation sidebar and collection progress](docs/screenshots/pokedex.jpg)

## What it is

A Pokédex that keeps track of what you actually own: which Pokémon you have marked, which are
still missing, and how far along you are generation by generation. For each Pokémon you also get
its Italian TCG printings, with variants and an indicative price.

Pokémon data and sprites come from [PokeAPI](https://pokeapi.co), cards come from
[TCGdex](https://tcgdex.dev). After the first online session, generation lists, Pokémon names and
types are saved on your device, so browsing works offline too; sprites, cards and details still
need a connection. Your collection always works offline.

## What you can do

- **Browse by generation** — from the first to the ninth, with progress and an `owned/total` count
  always in view.
- **Search and filter** — by name or number, and switch between all, owned, missing and wishlist.
- **Keep multiple collections** — create, rename, delete and switch between collections; each one
  has its own Pokémon, cards and wishlist.
- **Mark what you own** — one click on a card, or from the detail view, to add or remove a Pokémon,
  its shiny or a regional form (Alola, Galar, Hisui, Paldea).
- **See the details** — types, base stats, and quick previous/next navigation.
- **Collect the cards** — every Italian printing of a Pokémon, with set, rarity, variants you can
  mark one by one, card quantities, an optional wishlist and an indicative price in euro.
- **Finish a generation** — one button marks every missing Pokémon; another downloads the missing
  list as numbered `.txt` or `.csv` with number and name, already in your interface language.
- **Back up your data** — **Settings → Data & backup** exports everything (all collections) as JSON
  or the active collection's Pokémon alone as CSV, and imports a file back with preview and
  confirmation. Old JSON and CSV exports are imported too.
- **Sync, share and use it in the browser** — connect the optional self-hosted server to sync
  devices, share a collection read-only with chosen people, compare collections and install it as a
  PWA.
- **Switch language** — Italian and English, remembered after a restart.

## Cards

Open a Pokémon and switch to the **Cards** tab: each row is a printing, with set, number, rarity,
the available variants (normal, reverse, holo…), a quantity stepper and a wishlist star. You can
mark the card itself or a single variant: an owned variant counts as an owned card, and an owned
card marks all its Pokémon automatically. Removing the last printing of a Pokémon makes that
Pokémon missing again. Click a scan to open it at full size.

![A Pokémon detail view with the cards tab, variants and indicative prices](docs/screenshots/cards.jpg)

Prices are indicative: they come from Cardmarket through TCGdex and may not reflect a card's real
value. The app is not a price list and is not affiliated with Nintendo, Creatures Inc. or GAME
FREAK.

## Your data

- The collection is stored **only on your device**, in the app's local database (IndexedDB).
- Nothing is sent to our servers or anyone else's: the app needs no account. A self-hosted server
  is optional and only used if you connect the app to one.
- Saving a Pokémon, a card or a wishlist entry is immediate: every change is written locally.
- To avoid losing the collection, open **Settings → Data & backup**, export a backup and keep it.
  **Import** restores it or moves it to another device: importing replaces all local data, so the
  app shows what the file contains, asks for confirmation and saves a backup of the current data
  first.
- Self-hosting the optional server (sync, read-only sharing, comparison and the browser PWA):
  see the [self-hosting guide](docs/self-hosting/README.md).

![The Data & backup section with the full JSON backup, the CSV list and import](docs/screenshots/data.jpg)

## Download and install

Ready-to-use builds are on the [Releases](https://github.com/NtsCiccio/ntspokedex/releases) page.
They are portable: nothing to install.

| Platform | File                                         | How to use                                                                                                                                                            |
| -------- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Windows  | `ntspokedex-<version>-windows-x64.exe`       | single exe; needs WebView2, already included in Windows 10/11. SmartScreen may warn because the executable is not signed                                              |
| Linux    | `ntspokedex-<version>-linux-x86_64.AppImage` | `chmod +x` and run; needs `webkit2gtk-4.1` and, on some distros, `libfuse2`                                                                                           |
| macOS    | `ntspokedex-<version>-macos-universal.zip`   | universal Intel + Apple Silicon app. Ad-hoc signature, not notarized: on first launch right-click → Open, or `xattr -dr com.apple.quarantine /path/to/ntspokedex.app` |
| Android  | `ntspokedex-<version>-android-universal.apk` | arm64 phone or tablet (Android 7 or newer). Allow installs from this source when the system asks                                                                      |

Every release also ships `SHA256SUMS.txt` so you can verify the downloaded files.

## Data and credits

- Pokémon data, sprites and information: [PokeAPI](https://pokeapi.co), open source at
  [PokeAPI/pokeapi](https://github.com/PokeAPI/pokeapi).
- TCG cards and indicative prices: [TCGdex](https://tcgdex.dev), open source at
  [tcgdex/api](https://github.com/tcgdex/api), with data from Cardmarket and TCGplayer.
- Pokémon and related names are trademarks of Nintendo, Creatures Inc. and GAME FREAK Inc. This is
  a free, fan-made project, not affiliated with or endorsed by Nintendo or The Pokémon Company.
- The app contains no ROMs, no game saves and no copyrighted game material: it only shows public
  API data and card images loaded from TCGdex.

Found a problem or missing something?
[Open an issue](https://github.com/NtsCiccio/ntspokedex/issues).

## License

Copyright (C) 2026 NTS (NtsCiccio).

This app's code is released under the [GNU General Public License v3.0 or later](LICENSE)
(`GPL-3.0-or-later`): you can use, study, change and redistribute it, and any distributed derivative
must stay under the same license. The license covers the code only: Pokémon names, sprites and card
images remain the property of their respective owners.
