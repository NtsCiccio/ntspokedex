# Server changelog

Server releases use their own version and git tag (`server-vX.Y.Z`), independent from the app
version. The image is published as `ghcr.io/ntsciccio/ntspokedex-server:X.Y.Z`.

## 0.1.0

- Initial self-hosted server: invite-only username/password accounts, sessions, admin panel,
  sync API with epoch and idempotency, read-only sharing and comparison, SQLite backups with
  daily automatic snapshots and restore CLI, CLI emergency password reset.
- Serves the browser PWA from the same image and origin.
- Docker image for `linux/amd64` and `linux/arm64` with `/data` volume and `/healthz` healthcheck.
