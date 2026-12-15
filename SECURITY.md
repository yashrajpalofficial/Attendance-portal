# Security model

## Roles

Three roles live on the `User` record and are read fresh from the DB on
every request. A JWT cookie carries only a session id; the real
authorization data is never trusted from the cookie.

| Role | Access |
|---|---|
| `ADMIN` | Everything — all tenants, all data, mail config, settings |
| `AGENT` | Support staff — same operational surface as ADMIN, minus certain settings |
| `CUSTOMER` | Scoped to their own `customerId` tenant |

Helpers in `portal/lib/auth.ts`:

- `requireUser()` — any signed-in user
- `requireAdmin()` — ADMIN or AGENT
- `requireCustomer()` — CUSTOMER only

Every `/api/admin/*` route calls `requireAdmin()`. Every customer-facing
route cross-checks `customerId` against the user's own tenant before
returning data. Admin pages are mounted under `/admin/` with their
layout calling `requireAdmin()` server-side.

## Session

- JWT signed with `JWT_SECRET` (32+ chars, rotate anytime — all sessions
  invalidate) plus an opaque token appended after a `.`.
- The token is hashed with SHA-256 before being stored in the DB. The
  cookie carries the token in plain; the DB only ever sees the hash.
- Sessions have an expiry and a `revokedAt` column. Logout sets
  `revokedAt`. A revoked session fails even with a valid JWT.

## File storage

- Vercel Blob is written under a per-customer namespace:
  `customers/<customerId>/<random>/<safe-name>`
- The raw Blob URL is **never** returned to the client. The files API
  explicitly omits `blobUrl` / `blobPath` from its projection.
- Downloads go through `/api/files/[id]/download` which:
  - Confirms the caller's tenant matches the file's tenant, **or**
  - Confirms a non-expired `FileShare` row for `(fileId, recipientId)`.
  - Streams the content through the server; the client never learns the
    underlying Blob URL.
- Folder create/delete and file delete verify tenant ownership of every
  referenced row (parent folder, target folder, target file).

## Chat + WebSocket

- `/api/ws` requires a valid session cookie.
- `chat.subscribe` and `chat.send` check `ChatMember` for membership.
- `rtc.subscribe` and `rtc.signal` check that the caller is the
  `operatorId` of the remote session (or ADMIN). Agents subscribe via
  the separate `/api/agent/ws` with their enrollment-exchanged key.

## Remote desktop

- The browser-side viewer talks to `/api/ws` with the user cookie.
- The Electron agent talks to `/api/agent/ws` with its per-install
  secret (`agentKey`), which is stored only as its SHA-256 hash
  (`agentKeyHash`) in Postgres.
- Operators can request VIEW / CONTROL / FILE. The agent shows a
  consent dialog unless the customer opted into unattended mode.

## Secrets

Every secret value lives in **server-only** env vars. None of them are
prefixed with `NEXT_PUBLIC_`. The admin Settings page shows only
"✓ set" / "✗ unset" — never the values themselves.

- `JWT_SECRET`
- `DATABASE_URL`
- `VAPID_PRIVATE_KEY`
- `BLOB_READ_WRITE_TOKEN`
- `TURN_SERVER_CREDENTIAL`
- `GITHUB_MAIL_TOKEN`

Only `NEXT_PUBLIC_VAPID_PUBLIC_KEY` and `NEXT_PUBLIC_PORTAL_URL` are
intentionally exposed to the browser. Both are safe to publish.

## Mail transport

Mail is sent via the GitHub Issues API. The access token
(`GITHUB_MAIL_TOKEN`) is read only inside `portal/lib/mail.ts` on the
server, is never returned by any route, never serialized to a cookie,
and never logged in full. Audit rows record only a correlation id and
the status code, never the token or the body.

## Rate limiting

In-memory token bucket at `portal/lib/rate-limit.ts`:

- Per-IP + per-email on `/api/auth/login`
- Per-IP + per-token on `/api/auth/accept-invite`
- Per-IP + per-token on `/api/agent/enroll`

For multi-instance deployments, migrate this to Vercel KV / Runtime
Cache — same interface, same keys.

## Security headers (middleware)

`portal/middleware.ts` applies to every response:

- `Strict-Transport-Security: max-age=63072000; includeSubDomains`
- `Content-Security-Policy` — `default-src 'self'`, no inline scripts,
  `frame-ancestors 'none'`, same-origin WebSocket
- `X-Frame-Options: DENY`
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: camera=(), microphone=(), geolocation=()`

It also strips client-provided pseudo-auth headers (`x-cw-admin`,
`x-forwarded-user`, etc) before any downstream handler runs, so no route
can be tricked into trusting them.

## Audit log

Every state change — auth events, ticket updates, invite issuance,
file deletions, mail sends, remote sessions — writes to `AuditLog` with
`userId`, `customerId`, action, target, payload summary, and IP.
