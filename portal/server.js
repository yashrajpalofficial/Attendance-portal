// Portable Node server.
//
// - Starts Next.js in production (or dev) mode.
// - Attaches a ws WebSocketServer that handles /api/ws (authenticated by
//   session cookie) and /api/agent/ws (authenticated by agent key).
// - Ensures the ./data directory exists for SQLite + uploads.
//
// To run after extracting the ZIP on a VPS:
//   cd portal && npm start
// Or under pm2:
//   pm2 start server.js --name cloudworks

const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const next = require('next');
const { WebSocketServer } = require('ws');

const DATA_DIR = process.env.CW_DATA_DIR || path.join(__dirname, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(path.join(DATA_DIR, 'uploads'), { recursive: true });

if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = `file:${path.join(DATA_DIR, 'database.db')}`;
}
process.env.CW_DATA_DIR = DATA_DIR;
process.env.DATA_DIR = DATA_DIR;

const dev = process.env.NODE_ENV !== 'production';
const port = Number(process.env.PORT) || 3000;
const hostname = process.env.HOSTNAME || '0.0.0.0';
const app = next({ dev });
const handle = app.getRequestHandler();

app.prepare().then(async () => {
  // Plain-JS handlers so no build step is needed to start the server.
  const { handlePortalWs, handleAgentWs } = require('./lib/ws-handlers.js');

  const server = http.createServer((req, res) => handle(req, res));

  const wss = new WebSocketServer({ noServer: true });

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
    console.log(`  Data directory: ${DATA_DIR}`);
    console.log(`  Visit /setup on first run to create the admin account.`);
  });
});
