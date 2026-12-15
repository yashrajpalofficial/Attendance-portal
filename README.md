# CloudWorks Support Portal

A fully-owned, from-scratch multi-tenant customer support, remote desktop, and collaboration platform.

## Features

- **Customer management** — admin dashboard to add/manage customers, generate temporary invite URLs with one-time keys, promote to permanent accounts.
- **Remote desktop** — custom WebRTC-based screen view/control with a native Electron agent. Unattended-access mode for permanent customers.
- **Chat** — real-time WebSocket chat between admin ↔ customer, customer ↔ customer, and group rooms.
- **Support tickets** — customers raise requests, admin triages and resolves; threaded messages; attachments.
- **File storage** — per-customer storage with folders, sharing, and quotas.
- **Notifications** — in-app notification panel, Web Push for browsers, silent push to the desktop agent (no popups unless the admin designs one), custom notification designer.
- **Downloadable native agent** — per-customer signed Windows/macOS/Linux installer; permanent customers get an unattended-install flag.

## Stack

- **Portal** — Next.js 16 (App Router, React 19), TypeScript, Tailwind CSS, Prisma + Postgres, Vercel Blob for files, Web Push.
- **Signaling** — WebSockets via `upgradeWebSocket()` on Vercel Functions.
- **Agent** — Electron + TypeScript; screen capture via `desktopCapturer`; input injection via `@nut-tree-fork/nut-js`; built and signed in GitHub Actions.

## Project layout

```
.
├── portal/                 # Next.js 16 web application
├── agent/                  # Electron desktop agent source
└── .github/workflows/      # CI pipeline that builds signed installers
```

## Local development

```bash
cd portal
npm install
cp .env.example .env.local
# fill in DATABASE_URL, JWT_SECRET, etc.
npx prisma migrate dev
npm run dev
```

## Deployment

Portal deploys to Vercel. Agent installers are built on GitHub Actions and published as release artifacts that the portal's `/download/[token]` endpoint serves.
