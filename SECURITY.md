# Security policy

NTS Pokédex is local-first. A self-hosted server is optional and is operated by whoever runs it.
The project operates no public hosted instance.

## Supported versions

Security fixes are released for the latest released app version and the latest released server
image. Older tags are not maintained.

## Threat model

- **Local app:** collection data lives in IndexedDB on the device. Anyone with access to the device
  profile can read it. Export is the backup; deleting the profile deletes local data.
- **Self-hosted server:** the server stores accounts, collections, wishlists, shares and backups
  in SQLite on a volume. The server administrator can read everything. There is no end-to-end
  encryption. Protect the host, the `/data` volume and backups.
- **Network:** clients require HTTPS with a valid certificate (HTTP is allowed only for localhost
  development). The container speaks HTTP only to a reverse proxy; publish it on `127.0.0.1` and
  let the proxy terminate TLS.
- **Accounts:** invite-only by default; passwords are hashed; session tokens are stored hashed;
  optional OIDC uses PKCE, state and ID token verification, and one-time short-lived desktop/APK
  handoff flows; users and admins can revoke sessions; disabling a user revokes all their sessions.
- **Tokens and cookies:** the app stores the server session token in its local app storage; the
  PWA uses a secure HTTP-only same-site cookie. Sessions are sent as `Authorization: Bearer` or
  cookie. Never share a session token or copy a browser profile.
- **CORS and CSRF:** API CORS is restricted to the server origin and packaged Tauri origins.
  Mutating cookie-authenticated API requests require an allowed `Origin`; `SameSite=Lax` cookies
  are used, with `Secure` on HTTPS.
- **Sharing:** read-only, per collection, owner-managed and revocable. Shared collections cannot
  be written by the recipient.
- **Admin responsibilities:** choose a strong admin password, keep registration invite-only unless
  intended, keep the server and reverse proxy updated, set `TRUSTED_PROXIES` only to real proxy
  addresses, keep `BETTER_AUTH_SECRET` and the OIDC client secret secret and stable, and
  protect/rotate backups. Admin backups and the database itself are not encrypted by the server.

## Deployment checklist

See [docs/self-hosting/security.md](docs/self-hosting/security.md) for the exposure checklist and
deployment contract.

## Reporting a vulnerability

Please use GitHub Security Advisories in this repository ("Report a vulnerability") for private
reporting. Include the version, deployment setup and reproduction steps. Do not include real
user data, passwords, session tokens or server secrets in the report.
