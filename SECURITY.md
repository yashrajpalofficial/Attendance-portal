# Security Model

Goal: a customer or an unauthenticated visitor can never read, modify, or
exfiltrate another tenant's data, API credentials, uploaded files, or
agent keys through any public route (HTTP or WebSocket).

This document lists the controls that make that true.

---

## Roles

Three roles live on the `User` record and are read fresh from the DB on
every request. A JWT cookie carries only a session id; the real
authorization data is never trusted from the cookie.

| Role | Access |
|---|---|
| `ADMIN` | Everything — all tenants, all data, mail config, settings |
| `AGENT` | Support staff — same operational surface as ADMIN |
| `CUSTOMER` | Scoped to their own `customerId` tenant |

Helpers in `portal/lib/auth.ts`:

- `requireUser()` — any signed-in user
- `requireAdmin()` — ADMIN or AGENT
- `requireCustomer()` — CUSTOMER only

Every `/api/admin/*` route calls `requireAdmin()`. Every customer-facing
route cross-checks `customerId` against the user's own tenant before
returning data.

## Authentication

- JWT (`jose`, HS256) signed with `JWT_SECRET` (**32+ chars** — enforced
  at server boot, otherwise the process refuses to start) plus a 32-byte
  opaque token appended after a `.`.
- The token is hashed with SHA-256 before being stored. The DB holds
  only the hash, so a DB leak cannot forge sessions.
- Cookie flags: `HttpOnly`, `SameSite=Lax`, `Secure` in production.
- Sessions live 30 days and can be revoked (`Session.revokedAt`); every
  request checks revocation + expiry against the DB.
- Password check is **constant-time against user enumeration**: when the
  email is unknown, the login path still runs bcrypt against a dummy
  hash so timing doesn't leak which emails exist.
- bcrypt cost factor 12.
- Rate limits: 10 logins per IP per minute **and** 10 per email per 10
  minutes — stops both IP-spray and email-spray.

## Cross-site request forgery

- Cookies are `SameSite=Lax`, so browsers never attach them to POSTs
  from other origins.
- The edge middleware **also refuses** any mutating request (POST, PUT,
  PATCH, DELETE) whose `Origin` (or fallback `Referer`) doesn't match
  the request's `Host`. A legitimate browser always sends one or the
  other on a mutation; a cross-site attempt fails both checks and gets
  `403 Forbidden`.

## Headers

Set by `portal/middleware.ts`:

- `Content-Security-Policy`:
  - `default-src 'self'`
  - `script-src 'self'` — **no inline or remote scripts**
  - `connect-src 'self'` — WebSocket + fetch scoped to same origin
  - `frame-ancestors 'none'`
  - `object-src 'none'`
  - `upgrade-insecure-requests`
- `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`
- `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: camera=(), microphone=(), geolocation=()`
- `Cross-Origin-Opener-Policy: same-origin`
- `Cross-Origin-Resource-Policy: same-origin`

The middleware also **strips** any inbound header that could be mistaken
for an internal trust signal: `x-cw-admin`, `x-cw-role`, `x-cw-user`,
`x-cw-customer`, `x-real-user`, `x-forwarded-user`, `x-remote-user`,
`x-admin`, `x-role`.

## File storage (local filesystem)

Files are stored under `CW_DATA_DIR/uploads/<customerId>/<yyyy>/<mm>/<rand><ext>`.

- The relative `storagePath` is generated server-side from a safe
  `customerId` prefix + 16 random bytes. The client's filename is only
  kept in the `FileItem.name` column, never used on disk.
- `/api/files/upload` enforces:
  - Caller must be signed in.
  - Customers can only upload into their own `customerId`.
  - Staff must pass an explicit `customerId` that the server checks
    exists.
  - Content-Length pre-check at 5 GiB before the body is read into
    memory.
  - Rate limits: 100 uploads per user per 5 minutes, 300 per IP per 5
    minutes.
- `/api/files/[id]/download` enforces:
  - Caller is signed in.
  - Customers: the file must be in their own tenant **or** have a
    non-expired `FileShare` row for their user id.
  - `storagePath` is **never** returned in any API response. Bytes are
    streamed through the authenticated route; the client only ever sees
    the public `/api/files/<id>/download` URL.
- Path traversal guard: `resolveStoragePath` refuses any relative path
  that resolves outside `CW_DATA_DIR/uploads`.

## Database on disk

Everything is in a single SQLite file at `CW_DATA_DIR/database.db`.

- `server.js` creates `CW_DATA_DIR` and `uploads/` with mode `0700` and
  `chmod`s them on every start (defending against a prior install with
  looser perms).
- Once Prisma creates `database.db`, `database.db-wal`, and
  `database.db-shm`, `server.js` `chmod`s them to `0600`. Only the user
  running the server can open them.
- `JWT_SECRET` is required at boot, checked with `length >= 32` — the
  server refuses to start without it.

## Secrets handling

- All sensitive env vars are server-only (**no `NEXT_PUBLIC_` prefix**):
  `JWT_SECRET`, `VAPID_PRIVATE_KEY`, `GITHUB_MAIL_TOKEN`,
  `TURN_SERVER_CREDENTIAL`.
- `SiteConfig` singleton in SQLite also holds VAPID keys and GitHub
  mail token (so Admin → Settings can rotate them without SSH). It is
  readable only via admin-authenticated routes — never projected in
  customer-facing APIs.
- The settings page shows **"✓ set" / "✗ unset" only** — never the
  actual values.
- The mail transport never echoes GitHub API error details back to the
  caller; only a coarse status code is recorded in audit.
- Prisma query logging is `error`-only in production, so parameters
  (like bcrypt hashes mid-insert) never reach the logs.

## WebSockets

Two endpoints, both over WSS when behind nginx+Let's Encrypt:

- `/api/ws` — browser clients. Authenticated by the `cw_session` cookie
  parsed from the upgrade request; refused with `1008` close code when
  the cookie is missing or invalid.
- `/api/agent/ws` — native agents. Authenticated by `?id=<agentId>&k=<agentKey>`
  compared against SHA-256 of the stored `agentKeyHash`.

Per-message enforcement:

- `chat.send` — caller must be in the `ChatMember` table for the room.
- `chat.subscribe` — same membership check before joining the channel.
- `rtc.subscribe` / `rtc.signal` — caller must be the session's
  operator or an ADMIN.
- Socket payload cap: `maxPayload: 1 MiB` at the `ws` level.

## Remote desktop

- `/api/remote/sessions` requires `requireAdmin()`.
- The agent initiates the SDP offer only after the user clicks consent
  in the agent's UI (unless the agent is permanently unattended for
  that customer).
- ICE servers (STUN + optional TURN with credentials) are sent from the
  portal to the agent at session start, so the browser never sees the
  TURN credential.
- Session kind is checked inside the agent: input injection only runs
  when `kind === 'CONTROL'`. `VIEW` sessions silently drop keyboard
  and mouse events.

## Rate limits

Token bucket in memory (`lib/rate-limit.ts`). All auth-adjacent and
high-volume endpoints are rate-limited:

| Endpoint | Limit |
|---|---|
| `/api/auth/login` | 10/min per IP, 10/10 min per email |
| `/api/auth/accept-invite` | 10/min per IP |
| `/api/agent/enroll` | 10/min per IP, 5/10 min per token |
| `/api/setup` | 5/10 min per IP |
| `/api/files/upload` | 100/5 min per user, 300/5 min per IP |

## Audit log

`AuditLog` records every security-relevant action:

- `auth.login.success`, `auth.login.failed`
- `invite.created`, `invite.consumed`
- `agent.enrolled`, `agent.downloaded`
- `remote.session.requested`, `remote.session.started`,
  `remote.session.ended`
- `file.deleted`, `mail.sent`, `mail.send.failed`

Payload is JSON-serialized into a `String?` column; no credentials are
ever stored there.

## First-run setup

`/api/setup`:

- The **only** gate is "no `User` row exists yet." As soon as the admin
  account is created, both GET and POST on this endpoint refuse.
- The user-count check and the create run in the **same transaction**,
  so two concurrent POSTs can never both succeed.
- Password strength (≥ 10 chars, must contain letters and digits) is
  enforced on the server, not just the form.
- Rate-limited (5 per IP per 10 minutes).
- The former `/api/bootstrap` env-var-driven admin creator has been
  removed — nothing in the deployment surface requires raw env secrets
  after the first browser visit.

## What's deliberately out of scope

- Multi-region replication of the SQLite file (the design assumes a
  single VPS; backup/restore is the whole-folder `tar` in SETUP.md).
- Hardware-backed secrets (TPM, HSM) — all secrets live in `.env` on
  the box and in the `SiteConfig` row.
- Transport encryption from browser to portal: that's nginx + Let's
  Encrypt territory, documented in SETUP.md, not the app's concern.

## Reporting issues

Email the maintainer with reproduction steps. Don't file public issues
for anything that could be exploited.
