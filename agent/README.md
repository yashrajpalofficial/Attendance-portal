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

## Architecture

Main process runs the tray, WebSocket to the portal, consent prompts, and `robotjs` input injection. WebRTC itself (screen capture via `getUserMedia(chromeMediaSource:'desktop')`, `RTCPeerConnection`, data channels) lives in a hidden renderer window owned by `CaptureHost`. The two talk over IPC:

```
Portal ⇄ WebSocket (main) ⇄ IPC ⇄ Hidden renderer (RTCPeerConnection, MediaStream)
                                                 ↑
                           control events → main → robotjs → OS
```

We do not bundle `@roamhq/wrtc` — Chromium's built-in WebRTC in the renderer process is simpler and better supported.

## Screen-recording permission (macOS)

macOS requires explicit permission before any app can call `desktopCapturer`. On first session, the OS will prompt once; after that, the switch lives in **System Settings → Privacy & Security → Screen Recording**. If a user revokes it, the agent reports `macos_permission:denied` back to the portal and the session is rejected.

Windows and Linux need no OS-level permission for screen capture.

## Dev build

```
cd agent
npm install
npm run dev
```

`robotjs` compiles a native binding on install — on Linux CI, run
`sudo apt-get install -y libxtst-dev libxss-dev libpng-dev libxkbfile-dev` first (the CI workflow already does this).
