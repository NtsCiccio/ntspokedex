# Server changelog

Server releases use their own version and git tag (`server-vX.Y.Z`), independent from the app
version. The image is published as `ghcr.io/ntsciccio/ntspokedex-server:X.Y.Z`.

## 0.1.0

- Initial self-hosted server: invite-only username/password accounts, sessions, admin panel,
  sync API with epoch and idempotency, read-only sharing and comparison, SQLite backups with
  daily automatic snapshots and restore CLI, CLI emergency password reset.
- Serves the browser PWA from the same image and origin.
- Client IP detection that cannot be spoofed through `X-Forwarded-For`, 1 MB API body limit, Content
  Security Policy, and rejection of weak `BETTER_AUTH_SECRET` values in production.
- Offline edits to a collection deleted on another device are dropped instead of blocking sync.
- Plain HTTP for private networks with `ALLOW_HTTP=true`; HTTPS stays the default.
- Password change from Settings, which signs out the other devices.
- Invite links next to invite codes, and backup download from the admin panel.
- Local copy of Pokémon data, cards and images for the PWA, with prices refreshed after 12 hours.
- Rate limits per account after signing in and per /64 network with IPv6; sign-in takes the same time
  for unknown and disabled users; expired sessions are deleted; database and backups are readable
  only by the server's user; the password reset command asks for the password.
- Docker image for `linux/amd64` and `linux/arm64` with `/data` volume and `/healthz` healthcheck.
