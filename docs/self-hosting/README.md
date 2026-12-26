# Self-hosting NTS Pokédex

NTS Pokédex works without a server. This guide is for people who want to run the optional
self-hosted server for multi-device sync, read-only sharing between chosen users, collection
comparison and the browser PWA.

## Deployment contract

Any setup that satisfies this contract is supported:

1. A Docker host (`linux/amd64` or `linux/arm64`) with a persistent volume.
2. An HTTPS hostname with a publicly trusted certificate, at the root of the hostname (no
   sub-path).
3. A reverse proxy that forwards to the container, preserves `Host` and sets `X-Forwarded-For` and
   `X-Forwarded-Proto`.
4. The public URL and trusted proxy address configured through environment variables.
5. Client devices can reach that hostname (Internet, LAN or VPN; the server does not care).

The container speaks HTTP only to the reverse proxy. It never terminates TLS itself. Data lives
in SQLite on one volume (`/data` by default): the database, backups and nothing else.

```
PWA (browser, same origin) ─┐
Desktop / Android app sync ─┼─ HTTPS ─ Reverse proxy ─ HTTP ─ Container (Node 24 + SQLite)
                            │                     (any proxy)
                   invite-only small group
```

## Choose your setup

- **Recommended:** [Caddy + Tailscale](caddy-tailscale.md) — automatic HTTPS for a private
  tailnet hostname, nothing exposed to the Internet. Every device, PWA included, needs Tailscale.
- **Other proxies or a public server:** [Nginx, Traefik and public exposure](other-proxies.md).
- **Every setting:** [configuration.md](configuration.md).
- **Day-to-day tasks:** [operations.md](operations.md) — first admin, invites, upgrades,
  backups and restore.
- **Exposing the server:** [security.md](security.md).

## Quick start

You need Docker with the Compose plugin and a reverse proxy with HTTPS already configured for
your hostname.

1. Create a directory for the deployment and copy
   [docker-compose.yml](docker-compose.yml) into it.
2. Create the environment file next to it:

   ```bash
   cat > .env <<'EOF'
   PUBLIC_URL=https://pokedex.example.com
   BETTER_AUTH_SECRET=replace-with-a-long-random-string
   TRUSTED_PROXIES=172.16.0.0/12
   GROUP_NAME=My Pokédex
   EOF
   ```

   Generate the secret with `openssl rand -hex 32` (or any password manager). Keep it private and
   stable: changing it invalidates all sessions. Set `TRUSTED_PROXIES` to the source address of
   your reverse proxy (see [configuration.md](configuration.md)); `172.16.0.0/12` covers the
   default Docker bridge network.
3. Replace `X.Y.Z` in `docker-compose.yml` with the server release version you want to run.
4. Start it:

   ```bash
   docker compose up -d
   ```

5. Point your reverse proxy at `http://127.0.0.1:3000` and open `PUBLIC_URL` in a browser.
6. Read the first-start setup code from the logs:

   ```bash
   docker compose logs pokedex
   ```

   Look for `First admin setup code: ...`, open `PUBLIC_URL/setup` and create the first admin
   account. The code is valid only until the first admin exists.
7. Sign in from the PWA at `PUBLIC_URL` or from the desktop/Android app in **Settings → Server &
   account**. In the PWA the server URL is already the page origin; only username and password
   are needed.
8. In **Settings → Administration**, create an invite code for each person who should use the
   server. Registration is invite-only unless you enable open registration.

## Updating

Pull the new image tag and recreate the container:

```bash
docker compose pull
docker compose up -d
```

Pending database migrations run at startup after taking a pre-migration backup. If the backup or a
migration fails, the server stops instead of starting on a broken database. See
[operations.md](operations.md) for backup and restore details.

## What the server stores

The server stores accounts, collections, wishlists and shares in SQLite, plus backup snapshots on
the same volume. It stores no sprites or card images. There is no end-to-end encryption: the server
administrator can read the database, as documented in [security.md](security.md). Keep the volume
and its backups private.
