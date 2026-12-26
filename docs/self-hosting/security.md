# Security and exposure checklist

The server is designed for a small invited group (family, friends, a club). Anyone with access to
the server database can read every collection and share stored on it. There is no end-to-end
encryption.

## Threat model in one paragraph

The server protects data in transit with HTTPS and protects accounts with invite-only
registration, password hashing, hashed session tokens, CSRF origin checks and rate limits. It
does not protect against a compromised host, a malicious administrator or someone who obtains the
database volume or backups. Treat the host and the `/data` volume as sensitive, and keep secrets
in environment variables, never in the database.

## Checklist before exposing the server

- [ ] The hostname resolves to your server and has a publicly trusted HTTPS certificate at the root
      of the hostname (no sub-path).
- [ ] Only `80/443` (or only `443` on a VPN/tailnet) are reachable from untrusted networks. Port
      `3000` is bound to `127.0.0.1` and never published directly.
- [ ] `NODE_ENV=production`, `PUBLIC_URL=https://...` and a long random `BETTER_AUTH_SECRET` are set.
      The secret is not reused for anything else and not committed.
- [ ] `TRUSTED_PROXIES` contains only the reverse proxy source address, so `X-Forwarded-For` cannot
      be spoofed by clients.
- [ ] Registration is invite-only unless you deliberately enabled open registration.
- [ ] The first admin account uses a strong password and the one-time setup code has been consumed
      (the setup page no longer creates accounts once an admin exists).
- [ ] The admin panel shows only the users, invites and sessions you expect. Review active sessions
      and disable accounts you no longer trust; removing a share revokes access immediately.
- [ ] Backups are kept on a private volume. Copies taken off the host are protected and encrypted at
      rest by you; backups contain the full database and sessions.
- [ ] The host, Docker, the container image, Caddy/Traefik/Nginx and Tailscale are kept updated.
- [ ] Logs are monitored for repeated login failures and unexpected admin activity.
- [ ] If using Tailscale, guests are restricted by ACLs to the HTTPS port of this host only.

## What is protected

- **Transport:** production refuses `PUBLIC_URL` without HTTPS; desktop and Android clients reject
  non-HTTPS servers (except localhost development). HSTS is sent when `PUBLIC_URL` is HTTPS.
- **Passwords:** hashed by Better Auth; never stored in plain text or returned by admin APIs.
- **OIDC:** authorization code flow with PKCE, state and ID token nonce/JWKS verification; the
  client secret stays in the environment. Desktop/Android handoff flows expire after 10 minutes,
  require the one-time poll secret and consume the session handoff once. Disabled users and new
  users without an invite (when registration is closed) are rejected.
- **Sessions:** bearer tokens or secure HTTP-only same-site cookies; session tokens are stored
  hashed in SQLite. Users and admins can revoke sessions; disabling a user revokes all of them.
- **Authorization:** every sync write checks collection ownership; shared collections are
  read-only; sharing management is owner-only; admin routes require the admin role.
- **Inputs:** every JSON body is validated with Zod; sync mutations are validated and bounded in
  batches.
- **Cross-site requests:** CORS allows only same-origin/PWA and the packaged Tauri origins; mutating
  cookie-authenticated `/api/v1/*` requests must have an allowed `Origin`.
- **Headers:** `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`,
  `Permissions-Policy` and `Cache-Control: no-store` on API routes.
- **Setup:** first-admin setup code is random, single-use, rate-limited and cleared once used.
- **Rate limits:** login, registration, setup, invites/admin backups and sync are rate-limited per
  client IP.

## Secrets and backups

`BETTER_AUTH_SECRET` is the root secret for sessions and tokens. Rotating it logs everyone out
without touching collection data. Keep it in `.env` with restrictive file permissions
(`chmod 600 .env`) and out of any backup you share. Backups contain the same data as the live
database, including session rows and shares; treat them with the same care.

## Reporting a vulnerability

Please report security issues privately through the repository's GitHub Security Advisories tab
("Report a vulnerability") rather than opening a public issue. Include the affected version, the
setup (for example Docker + Caddy/Tailscale) and steps to reproduce. Do not include real user
data or server secrets in the report.
