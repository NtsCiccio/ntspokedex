# Configuration

All settings are environment variables. In the Docker setup put them in `.env` next to
`docker-compose.yml`. Never put secrets in the repository or in the SQLite database.

## Core settings

| Variable                       | Default                                                                                        | Meaning                                                                                                                                                                                            |
| ------------------------------ | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                     | `development`                                                                                  | Set to `production` in the Docker image. Production requires HTTPS `PUBLIC_URL` and `BETTER_AUTH_SECRET`.                                                                                          |
| `PUBLIC_URL`                   | `http://localhost:<PORT>` in development; required in production                               | Public HTTPS origin of the server, at the root of the hostname (for example `https://pokedex.example.com`). No path, query or hash.                                                                |
| `HOST`                         | `127.0.0.1`                                                                                    | Listen address inside the container. The Docker image sets `0.0.0.0`.                                                                                                                              |
| `PORT`                         | `3000`                                                                                         | HTTP listen port.                                                                                                                                                                                  |
| `BETTER_AUTH_SECRET`           | random per start in development; required in production                                        | Long random secret used to sign sessions and tokens. Keep it stable: changing it logs everyone out. `AUTH_SECRET` is accepted as a legacy fallback.                                                |
| `DATABASE_PATH`                | `data/pokedex.sqlite` (relative to the working directory); `/data/pokedex.sqlite` in the image | SQLite database file.                                                                                                                                                                              |
| `BACKUP_DIR`                   | `backups` beside the database; `/data/backups` in the image                                    | Directory for backup snapshots and pre-migration backups. Use a persistent volume.                                                                                                                 |
| `BACKUP_RETENTION`             | `14`                                                                                           | Initial number of backups to keep when the database is created. After first start the admin can change it in the admin panel.                                                                      |
| `TRUSTED_PROXIES`              | empty                                                                                          | Comma-separated source IPs or IPv4 CIDRs of reverse proxies allowed to set `X-Forwarded-For` (for example `172.16.0.0/12`). Leave empty if no proxy is trusted.                                    |
| `WEB_DIR`                      | unset; `/app/web` in the image                                                                 | Directory containing the built PWA (`index.html`, `assets`, `icons`, `sw.js`, `manifest.webmanifest`). When set, the server serves the app shell and falls back to `index.html` for client routes. |
| `MIGRATIONS_DIR`               | `../drizzle` next to the compiled server; baked into the image                                 | Drizzle migration files. Usually leave untouched.                                                                                                                                                  |
| `GROUP_NAME`                   | `NTS Pokédex`                                                                                  | Initial display name shown by the server. After first start it can be changed in the admin panel.                                                                                                  |
| `MIN_APP_VERSION`              | current app version (`0.10.3` in this release)                                                 | Minimum app version accepted by `/api/v1/info` on first database creation. Clients older than this are told to update.                                                                             |
| `SYNC_MUTATION_RETENTION_DAYS` | `30`                                                                                           | How long processed sync mutation ids are kept for idempotency. Tombstones are kept separately.                                                                                                     |

## Rate limits

Per-client limits used by the server (counts per window, keyed by client IP):

| Variable               | Default | Applies to                                          |
| ---------------------- | ------- | --------------------------------------------------- |
| `RATE_LIMIT_WINDOW_MS` | `60000` | Window length in milliseconds for all limits below. |
| `RATE_LIMIT_LOGIN`     | `10`    | Login attempts.                                     |
| `RATE_LIMIT_REGISTER`  | `10`    | Registration attempts.                              |
| `RATE_LIMIT_SETUP`     | `5`     | First-admin setup attempts.                         |
| `RATE_LIMIT_INVITES`   | `30`    | Invite creation and admin backups.                  |
| `RATE_LIMIT_SYNC`      | `60`    | Sync requests.                                      |

If the proxy does not set a trusted client address, all clients through that proxy share one
bucket. Configure `TRUSTED_PROXIES` so limits apply per person.

## Optional integrations

These variables are read from the environment and shown as configured/not configured in the admin
panel; local username/password authentication works without them.

| Variable             | Default             | Meaning                       |
| -------------------- | ------------------- | ----------------------------- |
| `SMTP_HOST`          | unset               | SMTP server hostname.         |
| `SMTP_PORT`          | `587`               | SMTP server port.             |
| `SMTP_USER`          | empty               | SMTP username.                |
| `SMTP_PASS`          | empty               | SMTP password.                |
| `SMTP_FROM`          | `noreply@localhost` | Sender address.               |
| `OIDC_ISSUER`        | unset               | OIDC issuer URL.              |
| `OIDC_CLIENT_ID`     | unset               | OIDC client id.               |
| `OIDC_CLIENT_SECRET` | unset               | OIDC client secret.           |
| `OIDC_DISPLAY_NAME`  | `OIDC`              | Label shown for the provider. |

OIDC sign-in is enabled only when `OIDC_ISSUER`, `OIDC_CLIENT_ID` and `OIDC_CLIENT_SECRET` are all
set. Register this exact redirect URI in the identity provider:

```text
<PUBLIC_URL>/api/auth/callback/oidc
```

The server reads discovery at `<OIDC_ISSUER>/.well-known/openid-configuration`, requests the
`openid profile email` scopes, and uses PKCE, state and ID token nonce/JWKS verification. Sign-in
works from the PWA (same-tab redirect) and from the desktop/Android app (opens the system browser
and waits for completion). The first OIDC sign-in creates an account only with a valid invite or
when open registration is enabled; accounts are matched afterwards by the provider subject.
Existing username/password accounts are not linked automatically by email; keep signing in with
the username and password, or create a new account through OIDC and move data with sync choices.
Disabled users cannot complete OIDC sign-in.

SMTP variables are accepted and reported in the admin panel, but no SMTP mail flow (including
password reset) is implemented in this release. Use the `reset-password` administration command
described in [operations.md](operations.md) for local accounts; OIDC users recover access through
the identity provider.

## Settings changed at first start

`GROUP_NAME`, `BACKUP_RETENTION` and `MIN_APP_VERSION` are stored in the database when it is
created for the first time. Changing their environment variables later does not overwrite existing
settings. Change group name, open registration and backup retention from **Settings →
Administration** after first start.
