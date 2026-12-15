#!/usr/bin/env node
// Build + zip a self-contained deploy bundle.
//
// Usage from inside portal/:
//   npm run package
//
// Produces  dist/cloudworks-portal-<version>.zip  — the ZIP a VPS needs.
// Extract on the server, run:
//   npm install --omit=dev --ignore-scripts
//   npx prisma generate
//   npm start
//
// The ZIP has:
//   package.json, package-lock.json, server.js, next.config.js, prisma/
//   .next/ (the built Next app), node_modules IS NOT shipped — it's
//   rebuilt on the VPS with `npm install --omit=dev`. That keeps the
//   ZIP small and avoids native-module version mismatches.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execSync, spawnSync } = require('node:child_process');

const PORTAL = path.resolve(__dirname, '..');
const DIST = path.join(PORTAL, 'dist');
const pkg = JSON.parse(fs.readFileSync(path.join(PORTAL, 'package.json'), 'utf8'));
const version = pkg.version || '0.0.0';
const zipName = `cloudworks-portal-${version}.zip`;
const zipPath = path.join(DIST, zipName);

function run(cmd, args) {
  const r = spawnSync(cmd, args, {
    cwd: PORTAL,
    stdio: 'inherit',
    env: {
      ...process.env,
      // Build-time only: Prisma just needs a valid URL to parse; the file
      // is never touched because the runtime overrides DATABASE_URL to
      // CW_DATA_DIR/database.db in server.js.
      DATABASE_URL: process.env.DATABASE_URL || 'file:/tmp/cw-build-ignore.db',
      JWT_SECRET: process.env.JWT_SECRET || 'build-placeholder-ignore-this-not-a-real-secret-x',
    },
  });
  if (r.status !== 0) {
    process.exit(r.status ?? 1);
  }
}

fs.mkdirSync(DIST, { recursive: true });
if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);

console.log('→ prisma generate');
run('npx', ['prisma', 'generate']);

console.log('→ next build');
run('npx', ['next', 'build']);

console.log('→ zip');
// Files and folders that MUST ship.
const include = [
  'package.json',
  'package-lock.json',
  'server.js',
  'next.config.js',
  'next.config.mjs',
  'next.config.ts',
  '.next',
  'prisma',
  'public',
  'lib/ws-handlers.js', // required by server.js at runtime
];
const existing = include.filter((p) => fs.existsSync(path.join(PORTAL, p)));

// Use system zip (always present on Linux/macOS; on Windows, use PowerShell).
try {
  execSync(`zip -rq "${zipPath}" ${existing.map((p) => `"${p}"`).join(' ')} -x "*/.DS_Store" "*.log" "data/*" "node_modules/*"`, {
    cwd: PORTAL,
    stdio: 'inherit',
  });
} catch {
  // Fallback: PowerShell Compress-Archive.
  console.log('zip not found, using PowerShell Compress-Archive…');
  execSync(`powershell -Command "Compress-Archive -Force -Path ${existing.join(',')} -DestinationPath '${zipPath}'"`, {
    cwd: PORTAL, stdio: 'inherit',
  });
}

const size = fs.statSync(zipPath).size;
console.log(`\n✓ ${zipPath}  (${(size / 1024 / 1024).toFixed(1)} MB)`);
console.log(`
Upload to your VPS, then run:

  unzip ${zipName} -d cloudworks-portal
  cd cloudworks-portal
  npm install --omit=dev --ignore-scripts
  npx prisma generate
  JWT_SECRET=$(openssl rand -hex 32) PORT=3000 npm start
  # First visit → opens /setup to create the admin.
`);
