# CloudWorks Agent

The native desktop agent that runs on customer machines. Provides:

- Screen capture + WebRTC streaming to the portal (view / control / file transfer)
- Consent prompts (attended) or silent unattended mode
- Native OS notifications (optionally silent)
- Background auto-updates
- Tray icon with pause/resume/quit
- Single-instance enforcement + launch at login

## Install flags (Windows NSIS)

```
CloudWorksAgent-Setup-x.y.z.exe /S /TOKEN=<enrollmentToken> /PORTAL=https://your.portal /UNATTENDED=1
```

`/S` is silent-install. `/TOKEN` and `/PORTAL` write `install-config.json` into the resources folder; on first run the agent exchanges that token for a durable `agentId` + `agentKey` at `/api/agent/enroll`.

## Dev build

```
cd agent
npm install
npm run dev
```

Native modules (`robotjs`, `@roamhq/wrtc`, `node-global-key-listener`) take a long time to compile the first time. If you're on Linux or in CI, they're best built via `electron-builder`, which also packages them for the target OS.
