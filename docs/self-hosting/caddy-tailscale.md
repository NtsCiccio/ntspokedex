# Recommended setup: Caddy + Tailscale

This setup keeps the server inside your Tailscale network. Nothing is published to the Internet,
and every device that uses the app (desktop, Android and PWA) must have Tailscale installed and
active. Certificate and DNS are handled by Tailscale for the `*.ts.net` hostname.

If you do not want to install Tailscale on every device, use the
[public server path](other-proxies.md#public-server-without-a-vpn) instead.

## 1. Prepare Tailscale

1. Install Tailscale on the server host and sign in.
2. In the Tailscale admin console, enable **MagicDNS** and **HTTPS Certificates** for the tailnet.
3. Give the server a short device name, for example `pokedex`. Its HTTPS hostname will look like
   `pokedex.<tailnet>.ts.net`.

## 2. Start the container

In a directory on the server, copy [docker-compose.yml](docker-compose.yml) and create `.env`:

```bash
cat > .env <<'EOF'
PUBLIC_URL=https://pokedex.<tailnet>.ts.net
BETTER_AUTH_SECRET=replace-with-a-long-random-string
TRUSTED_PROXIES=172.16.0.0/12
GROUP_NAME=My Pokédex
EOF
```

Replace `pokedex.<tailnet>.ts.net` with your real Tailscale hostname and generate
`BETTER_AUTH_SECRET` with `openssl rand -hex 32`. Set the image version in `docker-compose.yml`,
then run:

```bash
docker compose up -d
docker compose logs pokedex
```

The container listens on `127.0.0.1:3000` only. `TRUSTED_PROXIES=172.16.0.0/12` trusts the Docker
bridge network where Caddy connects from; if Caddy runs in the host network namespace, use
`TRUSTED_PROXIES=127.0.0.1` instead.

## 3. Get the certificate and run Caddy

Install [Caddy](https://caddyserver.com/docs/install) on the host, then obtain a certificate for
the tailnet hostname:

```bash
sudo mkdir -p /etc/caddy/certs
sudo tailscale cert \
  --cert-file /etc/caddy/certs/pokedex.crt \
  --key-file /etc/caddy/certs/pokedex.key \
  pokedex.<tailnet>.ts.net
```

Create `/etc/caddy/Caddyfile`:

```caddyfile
pokedex.<tailnet>.ts.net {
    tls /etc/caddy/certs/pokedex.crt /etc/caddy/certs/pokedex.key
    reverse_proxy 127.0.0.1:3000
}
```

Start or reload Caddy:

```bash
sudo systemctl reload caddy
```

Caddy preserves `Host` and sets `X-Forwarded-For` and `X-Forwarded-Proto` automatically. The
`*.ts.net` certificate is short-lived: renew it by running the same `tailscale cert` command and
reloading Caddy before it expires (or use a Caddy build with the Tailscale certificate plugin to
renew it automatically).

## 4. Create the first admin

Open `https://pokedex.<tailnet>.ts.net` from a device connected to Tailscale. Read the setup code
from `docker compose logs pokedex` and open `/setup` to create the first admin. Then create invite
codes in **Settings → Administration** for the other people in your group.

## 5. Restrict the tailnet

When you share the server with guests, use Tailscale ACLs to allow guests only to the HTTPS port
of this host (`443/tcp`). The container port `3000` stays bound to `127.0.0.1` and is never
reachable directly.

## 6. Connect clients

- **PWA:** open the HTTPS URL in a browser and install it as an app. Login uses the same origin,
  no server URL is needed.
- **Desktop / Android:** open **Settings → Server & account**, enter
  `https://pokedex.<tailnet>.ts.net`, check the server and sign in.

Tailscale must be active on every device when using the app. Offline local use still works; sync
resumes when the server is reachable again.
