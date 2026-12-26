# Configuration

All settings are environment variables. In the Docker setup put them in `.env` next to
`docker-compose.yml`. Never put secrets in the repository or in the SQLite database.

`POKEDEX_VERSION`, `POKEDEX_DOMAIN` and `POKEDEX_BIND` are read by the example compose files, not by
the server: they choose the image tag, the hostname used by Caddy, and the host address that port 3000
listens on (`127.0.0.1` unless changed).

## Core settings

| Variable                       | Default                                                                                        | Meaning                                                                                                                                                                                            |
| ------------------------------ | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                     | `development`                                                                                  | Set to `production` in the Docker image. Production requires HTTPS `PUBLIC_URL` (unless `ALLOW_HTTP=true`) and `BETTER_AUTH_SECRET`.                                                               |
| `PUBLIC_URL`                   | `http://localhost:<PORT>` in development; required in production                               | Public HTTPS origin of the server, at the root of the hostname (for example `https://pokedex.example.com`). No path, query or hash.                                                                |
| `ALLOW_HTTP`                   | `false`                                                                                        | `true` accepts an `http://` `PUBLIC_URL` in production. Only for a private network, see [HTTP on a home network](#http-on-a-home-network).                                                         |
| `CATALOG_CACHE_MB`             | `1024`                                                                                         | Disk space for the copy of Pokémon data, cards and images. The oldest files are deleted beyond this size.                                                                                          |
| `HOST`                         | `127.0.0.1`                                                                                    | Listen address inside the container. The Docker image sets `0.0.0.0`.                                                                                                                              |
| `PORT`                         | `3000`                                                                                         | HTTP listen port.                                                                                                                                                                                  |
| `BETTER_AUTH_SECRET`           | random per start in development; required in production                                        | Random secret of at least 32 characters used to sign sessions and tokens. Keep it stable: changing it logs everyone out. `AUTH_SECRET` is accepted as a legacy fallback.                           |
| `DATABASE_PATH`                | `data/pokedex.sqlite` (relative to the working directory); `/data/pokedex.sqlite` in the image | SQLite database file.                                                                                                                                                                              |
| `BACKUP_DIR`                   | `backups` beside the database; `/data/backups` in the image                                    | Directory for backup snapshots and pre-migration backups. Use a persistent volume.                                                                                                                 |
| `BACKUP_RETENTION`             | `14`                                                                                           | Initial number of backups to keep when the database is created. After first start the admin can change it in the admin panel.                                                                      |
| `TRUSTED_PROXIES`              | empty                                                                                          | Comma-separated source IPs or IPv4 CIDRs of reverse proxies allowed to set `X-Forwarded-For` (for example `172.16.0.0/12`). Leave empty if no proxy is trusted.                                    |
| `WEB_DIR`                      | unset; `/app/web` in the image                                                                 | Directory containing the built PWA (`index.html`, `assets`, `icons`, `sw.js`, `manifest.webmanifest`). When set, the server serves the app shell and falls back to `index.html` for client routes. |
| `MIGRATIONS_DIR`               | `../drizzle` next to the compiled server; baked into the image                                 | Drizzle migration files. Usually leave untouched.                                                                                                                                                  |
| `GROUP_NAME`                   | `NTS Pokédex`                                                                                  | Initial display name shown by the server. After first start it can be changed in the admin panel.                                                                                                  |
| `MIN_APP_VERSION`              | current app version (`0.10.3` in this release)                                                 | Minimum app version accepted by `/api/v1/info` on first database creation. Clients older than this are told to update.                                                                             |
| `SYNC_MUTATION_RETENTION_DAYS` | `30`                                                                                           | How long processed sync mutation ids are kept for idempotency. Tombstones are kept separately.                                                                                                     |

## HTTP on a home network

HTTPS is required by default. On a network you trust, without a domain, you can turn it off:

```bash
PUBLIC_URL=http://192.168.1.10:3000
ALLOW_HTTP=true
POKEDEX_BIND=0.0.0.0
```

Use the exact address people type in the browser. What you give up:

- passwords and data travel unencrypted, so never do this on a server reachable from the Internet;
- browsers do not install the app or open it offline over HTTP;
- the desktop and Android apps still accept only HTTPS servers: use the browser.

[Caddy + Tailscale](caddy-tailscale.md) gives you HTTPS on a private network without these limits.

## Pokémon data, cards and prices

The web app asks your server, which asks PokeAPI and TCGdex and keeps a copy in `/data/catalog`:

| Data                                    | Checked again                                   |
| --------------------------------------- | ----------------------------------------------- |
| Card details and prices, lists of cards | when opened, if the copy is older than 12 hours |
| Pokémon, species, types, generations    | when opened, if the copy is older than 30 days  |
| Images                                  | never, they do not change                       |

If a source is down, the server answers with its last copy. The folder is not part of backups and can be
deleted at any time. The desktop and Android apps ask PokeAPI and TCGdex directly.

The server needs outgoing HTTPS access to `pokeapi.co`, `raw.githubusercontent.com`, `api.tcgdex.net`
and `assets.tcgdex.net`.

## Rate limits

Limits used by the server (counts per window). Requests made after signing in count per account, so a
family behind one router does not share them; the others count per client address, and for IPv6 per
/64 network:

| Variable               | Default | Applies to                                          |
| ---------------------- | ------- | --------------------------------------------------- |
| `RATE_LIMIT_WINDOW_MS` | `60000` | Window length in milliseconds for all limits below. |
| `RATE_LIMIT_LOGIN`     | `10`    | Login attempts.                                     |
| `RATE_LIMIT_REGISTER`  | `10`    | Registration attempts.                              |
| `RATE_LIMIT_SETUP`     | `5`     | First-admin setup attempts.                         |
| `RATE_LIMIT_INVITES`   | `30`    | Invite creation and admin backups.                  |
| `RATE_LIMIT_SYNC`      | `600`   | Sync requests, each with up to 200 changes.         |

The client IP is the last address in `X-Forwarded-For` that is not a trusted proxy, so a client cannot
escape the limits by sending its own header. With several proxies in a row, list all of them.

`/catalog` allows 1200 downloads from the sources per window and client; copies already saved do not
count.

If the proxy does not set a trusted client address, all clients through that proxy share one
bucket. Configure `TRUSTED_PROXIES` so limits apply per person.

## Settings changed at first start

`GROUP_NAME`, `BACKUP_RETENTION` and `MIN_APP_VERSION` are stored in the database when it is
created for the first time. Changing their environment variables later does not overwrite existing
settings. Change group name, open registration and backup retention from **Settings →
Administration** after first start.
