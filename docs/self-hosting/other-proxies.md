# Other proxies and public servers

The contract is always the same: the reverse proxy terminates HTTPS at the root of a public
hostname and forwards to `http://127.0.0.1:3000`, preserving `Host` and setting
`X-Forwarded-For` and `X-Forwarded-Proto`. The examples use `pokedex.example.com`: replace it with
your hostname.

## Certificates

The certificate must be publicly trusted by clients and valid for the exact hostname. Pick the
challenge that fits your setup:

- **Public hostname:** HTTP-01 or TLS-ALPN-01 with any ACME client (Caddy, Certbot, Traefik).
- **Private hostname on a VPN/LAN:** DNS-01 with a DNS provider supported by your ACME client.
- **Tailscale hostname (`*.ts.net`):** `tailscale cert` or Caddy's Tailscale plugin, as shown in
  [caddy-tailscale.md](caddy-tailscale.md).

Self-signed certificates are rejected by the desktop and Android apps and are not supported.

## Nginx

Use a certificate from your ACME client (for example Certbot) and ensure the `Host` and forwarding
headers are passed through:

```nginx
server {
    listen 80;
    server_name pokedex.example.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;
    http2 on;
    server_name pokedex.example.com;

    ssl_certificate     /etc/letsencrypt/live/pokedex.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/pokedex.example.com/privkey.pem;

    client_max_body_size 2m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Configuration in `.env`:

```bash
PUBLIC_URL=https://pokedex.example.com
POKEDEX_VERSION=X.Y.Z
BETTER_AUTH_SECRET=<output of openssl rand -hex 32>
TRUSTED_PROXIES=172.16.0.0/12
```

## Traefik

With Traefik and a certificate resolver already configured, add labels to the `pokedex` service
in your compose file (and attach it to the Traefik network):

```yaml
services:
  pokedex:
    # ... image, environment and volumes as in docker-compose.yml
    labels:
      - "traefik.enable=true"
      - "traefik.http.routers.pokedex.rule=Host(`pokedex.example.com`)"
      - "traefik.http.routers.pokedex.entrypoints=websecure"
      - "traefik.http.routers.pokedex.tls.certresolver=le"
      - "traefik.http.services.pokedex.loadbalancer.server.port=3000"
```

Set `PUBLIC_URL=https://pokedex.example.com` and `TRUSTED_PROXIES` to the source address of the
Traefik container (the Docker network CIDR, for example `172.16.0.0/12`).

## Public server without a VPN

Publishing the proxy on the Internet works with the same container and contract. Before opening
the port, read the [security checklist](security.md). The minimum:

- Only ports `80/443` are reachable from outside; port `3000` stays bound to `127.0.0.1`.
- HTTPS with a publicly trusted certificate, valid for the exact hostname.
- A long random `BETTER_AUTH_SECRET`, kept out of backups and shell history.
- Registration stays invite-only unless you really want open registration.
- Keep the host, Docker image and reverse proxy updated.
- Keep backups outside the public host or at least in a private, access-controlled directory.

Configure `.env` with `PUBLIC_URL=https://pokedex.example.com` and set `TRUSTED_PROXIES` to the
proxy source address. If the proxy runs on the same host and reaches the container through the
Docker bridge, `172.16.0.0/12` is usually right; verify that the server logs show client IPs
instead of the proxy IP if you rely on per-client rate limits.
