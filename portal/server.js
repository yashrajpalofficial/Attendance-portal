// Portable Node server.
//
// - Starts Next.js in production (or dev) mode.
// - Attaches a ws WebSocketServer that handles /api/ws (authenticated by
//   session cookie) and /api/agent/ws (authenticated by agent key).
// - Ensures the ./data directory exists for SQLite + uploads.
// - Locks data-dir permissions so the SQLite DB and uploaded files are
//   readable only by the user running the server (owner-only, 0700).
//
// Run after extracting the ZIP on a VPS:
//   cd app && JWT_SECRET=$(openssl rand -hex 32) npm start
// Or under pm2:
//   pm2 start server.js --name cloudworks
'use strict';

const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const next = require('next');
const { WebSocketServer } = require('ws');

// ---- data directory with restrictive permissions ----
// ALWAYS resolve to an absolute path. Prisma reads DATABASE_URL at
// process start and does not re-resolve relative file: paths against
// the cwd, so a relative CW_DATA_DIR from systemd/pm2 would make the
// DB unreadable from the running server.
const DATA_DIR = path.resolve(process.env.CW_DATA_DIR || path.join(__dirname, 'data'));
fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
fs.mkdirSync(path.join(DATA_DIR, 'uploads'), { recursive: true, mode: 0o700 });
try {
  // Tighten even if the directory existed from a prior install with laxer perms.
  fs.chmodSync(DATA_DIR, 0o700);
  fs.chmodSync(path.join(DATA_DIR, 'uploads'), 0o700);
} catch { /* permissions change not supported here (e.g. Windows) */ }

// ALWAYS force DATABASE_URL to the absolute SQLite path under DATA_DIR.
// A relative `file:./data/database.db` the caller may have exported is
// resolved by Prisma Client against whatever cwd the process happens to
// have, which has bitten us on Render (the DB file ended up in a
// different place than `prisma db push` wrote to, so every read showed
// an empty table).
process.env.DATABASE_URL = `file:${path.join(DATA_DIR, 'database.db')}`;
process.env.CW_DATA_DIR = DATA_DIR;
process.env.DATA_DIR = DATA_DIR;
console.log(`[cloudworks] DATA_DIR=${DATA_DIR}`);
console.log(`[cloudworks] DATABASE_URL=${process.env.DATABASE_URL}`);

// ---- fail fast on misconfig ----
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  console.error('FATAL: JWT_SECRET must be set to a 32+ character random string.');
  console.error('Generate one with: openssl rand -hex 32');
  process.exit(1);
}

const dev = process.env.NODE_ENV !== 'production';
const port = Number(process.env.PORT) || 3000;
const hostname = process.env.HOSTNAME || '0.0.0.0';

// ---- ensure DB schema is in sync on every boot ----
// A fresh container (Render free tier, Fly.io redeploy, Docker spin-up)
// gets an empty data dir. Run prisma db push synchronously before Next
// starts, so the first request never hits a table-less SQLite file.
// Using spawnSync keeps the whole boot sequential.
try {
  const { spawnSync } = require('node:child_process');
  console.log('[cloudworks] syncing database schema…');
  const r = spawnSync('npx', ['prisma', 'db', 'push', '--skip-generate', '--accept-data-loss'], {
    cwd: __dirname,
    env: process.env,
    stdio: 'inherit',
  });
  if (r.status !== 0) {
    console.error('[cloudworks] prisma db push failed, exiting.');
    process.exit(1);
  }
} catch (e) {
  console.error('[cloudworks] prisma db push threw:', e);
  process.exit(1);
}

const app = next({ dev });
const handle = app.getRequestHandler();

app.prepare().then(async () => {
  const { handlePortalWs, handleAgentWs } = require('./lib/ws-handlers.js');

  // ---- lock down SQLite file perms ONCE Prisma has created it ----
  setTimeout(() => {
    const dbFile = path.join(DATA_DIR, 'database.db');
    for (const f of [dbFile, `${dbFile}-wal`, `${dbFile}-shm`]) {
      try { fs.chmodSync(f, 0o600); } catch { /* not there yet */ }
    }
  }, 2000);

  const server = http.createServer((req, res) => {
    // Never let an HTTP request see an unhandled exception stack.
    handle(req, res).catch((err) => {
      // Log to stderr only — never to the client.
      console.error('[http]', err?.message || err);
      if (!res.headersSent) {
        res.statusCode = 500;
        res.setHeader('content-type', 'text/plain');
        res.end('Internal server error');
      } else {
        try { res.end(); } catch {}
      }
    });
  });

  const wss = new WebSocketServer({
    noServer: true,
    // Cap incoming messages to a reasonable size. Chat bodies clamp
    // further at the handler level; this is the socket-level bound.
    maxPayload: 1 * 1024 * 1024,
  });

  server.on('upgrade', (req, socket, head) => {
    const rawUrl = req.url;
    if (!rawUrl) { socket.destroy(); return; }
    const url = new URL(rawUrl, `http://${req.headers.host || hostname}`);
    if (url.pathname === '/api/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => handlePortalWs(ws, req));
    } else if (url.pathname === '/api/agent/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => handleAgentWs(ws, req, url));
    } else {
      socket.destroy();
    }
  });

  server.listen(port, hostname, () => {
    console.log(`✓ CloudWorks Portal ready on http://${hostname}:${port}`);
    console.log(`  Data directory: ${DATA_DIR} (perms: 0700)`);
    console.log(`  Visit /setup on first run to create the admin account.`);
  });

  // Graceful shutdown: close new connections, drain in-flight requests.
  for (const sig of ['SIGTERM', 'SIGINT']) {
    process.on(sig, () => {
      console.log(`\n→ received ${sig}, shutting down…`);
      server.close(() => process.exit(0));
      setTimeout(() => process.exit(0), 10_000).unref();
    });
  }
});
