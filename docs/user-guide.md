# User guide

## Mark what you own

Click the circle on a card in the grid, or open the Pokémon and use **Add to collection**. The
sidebar shows the progress of every generation; the button at the top left collapses it, and opens it
on a phone.

![The Pokédex grid with collection progress](screenshots/pokedex.jpg)

- **Search** matches a name or number, and also lists results from other generations.
- **All / Owned / Missing / Wishlist** filter the grid.
- **Complete set** marks every missing Pokémon of the generation, after a confirmation.
- **Download missing** saves the missing list as `.txt` or `.csv`.
- The detail view also tracks the **shiny** and the **regional forms** (Alola, Galar, Hisui, Paldea).

![Pokémon details with base stats and shiny](screenshots/detail.jpg)

## Cards

Open a Pokémon and choose **Cards**. Each row is one printing, with set, number, rarity and an
indicative price.

![The cards tab](screenshots/cards.jpg)

- Mark the card itself, or one of its variants (normal, reverse, holo…). An owned variant counts as an
  owned card.
- `−` and `+` set how many copies you have. The star adds the card to the wishlist.
- An owned card marks all of its Pokémon as owned. Removing the last card of a Pokémon makes it missing
  again, and removing a Pokémon removes its cards.
- Click a scan to enlarge it.

## Collections

The menu at the top of the sidebar creates, renames, deletes and switches collections. Each has its own
Pokémon, cards and wishlist.

## Backups

**Settings → Data** exports a **full backup** (JSON, every collection) or the active collection's
**Pokémon list** (CSV).

![Export and import in Settings](screenshots/data.jpg)

**Import** shows what the file contains and lets you choose:

- **Merge** adds what is missing and removes nothing. Collections with the same name are joined; for cards
  you have on both sides the higher count is kept.
- **Replace** deletes the current data and uses only the file.

Either way the app saves a backup of the current data first. If you use a server, the import is synced to
it too.

## Sync with a server

You need the address of a server run by you or someone you know
([how to run one](self-hosting/README.md)) and, normally, an invite. If you received an **invite link**,
open it: the sign-up form is ready, with the code filled in.

1. Open **Settings → Server and account**. In the browser version the server is already set.
2. Choose **Sign up** and enter the invite code or link, or **Sign in** if you have an account.
3. Choose how to merge. When both sides have data you can add yours as separate collections, use the
   server's, or replace the server's with yours. Data about to be replaced is exported first.

Changes then sync by themselves. Offline changes wait on the device and are sent when the server is
reachable. If two devices change the same item, the last change to reach the server wins; if a
collection was deleted on one device, later offline changes to it on another are dropped.

To change your password, use **Change password** in the same section. Your other devices will have to sign
in again. If you forgot it, ask whoever runs the server to reset it.

## Share and compare

Collection menu → **Share and compare**. Choose who can see the active collection: they can read it, not
change it, and you can revoke access at any time. **Compare** shows what you are missing, what you have
extra and what you have in common, by name.

## Install from the browser

Open the server address, then use **Install app** (Chrome, Edge) or **Share → Add to Home Screen**
(Safari). It opens offline after the first visit, with the Pokémon, images and cards you have already seen. This
needs an HTTPS server.

![The app on a phone](screenshots/mobile.jpg)
