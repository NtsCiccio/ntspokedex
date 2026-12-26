# Operations

## First admin and setup code

On first start the server prints a one-time setup code in the logs:

```bash
docker compose logs pokedex | grep "First admin setup code"
```

Open `PUBLIC_URL/setup`, enter the code and create the admin username and password. The setup code
is invalid once an admin exists. If you lose the admin password, use the
[emergency password reset](#emergency-password-reset) below.

## Users and invites

- Registration is invite-only by default. In **Settings → Administration**, create an invite and
  send the link or the code to the person who should register. The link opens the web app with the code
  filled in. Invites work once, expire after 7 days and can be revoked before use.
- Open registration can be toggled in the admin panel; keep it off unless the server is private
  and you intend to let anyone register.
- Admins can disable a user (which revokes their sessions) and enable them again, inspect a
  user's sessions and revoke individual sessions. The last active admin cannot be disabled.
- Users manage their own sessions and change their password in **Settings → Server and account**.
  Changing it signs out their other devices.

## Upgrades

Set the new `POKEDEX_VERSION` in `.env`, then:

```bash
docker compose pull
docker compose up -d
```

At startup the server:

1. takes a backup before applying any pending migrations;
2. applies Drizzle migrations;
3. fails fast if the backup or a migration fails, leaving the old database untouched.

Check the logs after upgrading:

```bash
docker compose logs --tail=100 pokedex
```

The PWA is served from the same image (`WEB_DIR=/app/web`). Desktop and Android clients check
`/api/v1/info` and warn or refuse if the server API is incompatible or the app is older than
`MIN_APP_VERSION`.

## Backups

- The database and backups live on the `/data` volume.
- On startup and then hourly, the server creates a daily automatic backup (`VACUUM INTO`) if the
  last successful automatic backup is at least 24 hours old.
- Backups are rotated to the retention count stored in app settings (default from
  `BACKUP_RETENTION`, 14).
- Admins can create, inspect and download backups in **Settings → Administration**. Download one now and
  then: the others are on the same disk as the server and are lost with it.
- Backups are SQLite snapshots of the full database, including accounts, collections, shares and
  sessions. They are not encrypted by the server: protect the volume and any copy you take off the
  host. Never copy the live database file; use the backup files created by the server.

## Restore and epoch rotation

Restoring an older backup rotates the server epoch. Clients detect the epoch change and perform a
full resync, preserving local queued changes.

To restore a backup you downloaded, copy it into the volume first:

```bash
docker compose cp <backup-file>.sqlite pokedex:/data/backups/
```

1. Find the backup to restore in the volume:

   ```bash
   docker compose run --rm pokedex ls -l /data/backups
   ```

2. Stop the server:

   ```bash
   docker compose stop pokedex
   ```

3. Run the restore command with the backup path inside the container:

   ```bash
   docker compose run --rm pokedex node dist/restore.js /data/backups/<backup-file>.sqlite
   ```

   The command verifies the backup, saves a pre-restore copy of the current database, replaces the
   database and writes a new server epoch. It prints the new epoch.

4. Start the server:

   ```bash
   docker compose start pokedex
   ```

5. Have every client sync. The app detects the epoch mismatch, downloads the restored state after
   saving a local backup, keeps pending local changes overlaid and pushes them back.

## Emergency password reset

Use this from the server host when a user (including the admin) cannot sign in:

```bash
docker compose run --rm pokedex node dist/resetPassword.js <username>
```

The command asks for the new password, so it does not end up in the shell history. It updates the password and revokes all sessions for that username. The password must be at
least 8 characters.

## Troubleshooting

- **Container exits at startup:** check `docker compose logs pokedex`. Common causes are a missing
  `PUBLIC_URL` in production, a `PUBLIC_URL` that is not HTTPS without `ALLOW_HTTP=true`, or a `BETTER_AUTH_SECRET` that is
  missing, shorter than 32 characters or still the documentation placeholder.
- **Login works in the browser but not from the app:** the desktop/Android app requires an HTTPS
  URL without a path, reachable from the device, even when the server has `ALLOW_HTTP=true`.
- **"Origin not allowed":** open the server at exactly the address in `PUBLIC_URL`.
- **Pokémon or images do not load in the browser:** the server could not reach PokeAPI or TCGdex; the
  logs show `catalog request failed`.
- **Rate limits hit immediately:** configure `TRUSTED_PROXIES` with your proxy address so the
  server reads the client IP from `X-Forwarded-For`.
- **PWA opens but is not installable:** check that `/manifest.webmanifest` and `/sw.js` are served
  over HTTPS at the root of the hostname and that `WEB_DIR` points to the built web files.
- **After restore, clients show an old collection:** let clients sync once; the epoch change forces
  a full resync. Check that the container can write to `/data`.

For hardening and reporting a vulnerability, see [security.md](security.md) and
[../../SECURITY.md](../../SECURITY.md).
