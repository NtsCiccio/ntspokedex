# Self-hosting NTS Pokédex

NTS Pokédex works without a server. This guide is for people who want to run the optional
self-hosted server for multi-device sync, read-only sharing between chosen users, collection
comparison and the browser PWA.

## Deployment contract

Any setup that satisfies this contract is supported:

1. A Docker host (`linux/amd64` or `linux/arm64`) with a persistent volume.
2. An HTTPS hostname (or [plain HTTP on a home network](configuration.md#http-on-a-home-network)) with a publicly trusted certificate, at the root of the hostname (no
   sub-path).
3. A reverse proxy that forwards to the container, preserves `Host` and sets `X-Forwarded-For` and
   `X-Forwarded-Proto`.
4. The public URL and trusted proxy address configured through environment variables.
5. Client devices can reach that hostname (Internet, LAN or VPN; the server does not care).

The container speaks HTTP only to the reverse proxy. It never terminates TLS itself. Data lives
on one volume (`/data` by default): the SQLite database, its backups and a disposable copy of Pokémon
data and images.

```
PWA (browser, same origin) ─┐
Desktop / Android app sync ─┼─ HTTPS ─ Reverse proxy ─ HTTP ─ Container (Node 24 + SQLite)
                            │                     (any proxy)
                   invite-only small group
```

## Choose your setup

- **Public domain, simplest:** [docker-compose.caddy.yml](docker-compose.caddy.yml) — server and
  HTTPS in one file, see the [quick start](#quick-start).
- **Private, recommended for family and friends:** [Caddy + Tailscale](caddy-tailscale.md) — automatic HTTPS for a private
  tailnet hostname, nothing exposed to the Internet. Every device, PWA included, needs Tailscale.
- **Home network without a domain:** [plain HTTP](configuration.md#http-on-a-home-network), browser only.
- **Other proxies or a public server:** [Nginx, Traefik and public exposure](other-proxies.md).
- **Every setting:** [configuration.md](configuration.md).
- **Day-to-day tasks:** [operations.md](operations.md) — first admin, invites, upgrades,
  backups and restore.
- **Exposing the server:** [security.md](security.md).

## Quick start

You need Docker with the Compose plugin. Pick **A** if nothing else uses ports 80 and 443 on the
host, **B** if you already run a reverse proxy.

1. Create an empty directory and save one of these files in it as `docker-compose.yml`:
   - **A.** [docker-compose.caddy.yml](docker-compose.caddy.yml): server plus Caddy, which requests
     and renews the HTTPS certificate. The domain must point to the host and ports 80 and 443 must
     be reachable from the Internet.
   - **B.** [docker-compose.yml](docker-compose.yml): server only, on `127.0.0.1:3000`.
2. Create `.env` next to it. `POKEDEX_VERSION` is a server release from the
   [changelog](../../server/CHANGELOG.md):

   ```bash
   # A
   cat > .env <<EOF
   POKEDEX_VERSION=X.Y.Z
   POKEDEX_DOMAIN=pokedex.example.com
   BETTER_AUTH_SECRET=$(openssl rand -hex 32)
   GROUP_NAME=My Pokédex
   EOF
   ```

   ```bash
   # B
   cat > .env <<EOF
   POKEDEX_VERSION=X.Y.Z
   PUBLIC_URL=https://pokedex.example.com
   BETTER_AUTH_SECRET=$(openssl rand -hex 32)
   TRUSTED_PROXIES=172.16.0.0/12
   GROUP_NAME=My Pokédex
   EOF
   ```

   The secret is generated for you. Keep it private and stable: changing it signs everyone out. In
   **B**, `TRUSTED_PROXIES` is the source address of your proxy; `172.16.0.0/12` covers the default
   Docker bridge network (see [configuration.md](configuration.md)).
3. Protect the file: `chmod 600 .env`.
4. Start it:

   ```bash
   docker compose up -d
   ```

5. **B only:** point your reverse proxy at `http://127.0.0.1:3000`
   ([examples](other-proxies.md)).
6. Read the first-start setup code from the logs:

   ```bash
   docker compose logs pokedex
   ```

   Look for `First admin setup code: ...`, open `PUBLIC_URL/setup` and create the first admin
   account. The code is valid only until the first admin exists.

   ![The first admin setup page](../screenshots/setup.jpg)

7. Sign in from the PWA at `PUBLIC_URL` or from the desktop/Android app in **Settings → Server &
   account**. In the PWA the server URL is already the page origin; only username and password
   are needed.
8. In **Settings → Administration**, create an invite for each person who should use the
   server and send them the link. Registration is invite-only unless you enable open registration.

   ![Users, invites and backups in the administration panel](../screenshots/admin.jpg)

### Build the image yourself

To run a version that is not published, build it from the repository and use its tag:

```bash
docker build -t ghcr.io/ntsciccio/ntspokedex-server:local .
```

Then set `POKEDEX_VERSION=local` in `.env`.

## Updating

Change `POKEDEX_VERSION` in `.env`, then pull and recreate the container:

```bash
docker compose pull
docker compose up -d
```

Pending database migrations run at startup after taking a pre-migration backup. If the backup or a
migration fails, the server stops instead of starting on a broken database. See
[operations.md](operations.md) for backup and restore details.

## What the server stores

The server stores accounts, collections, wishlists and shares in SQLite, plus backup snapshots on
the same volume. It also keeps a copy of public Pokémon data, card prices and images, see
[configuration.md](configuration.md#pokémon-data-cards-and-prices). There is no end-to-end encryption: the server
administrator can read the database, as documented in [security.md](security.md). Keep the volume
and its backups private.
