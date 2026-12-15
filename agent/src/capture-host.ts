// CaptureHost owns the hidden renderer window where WebRTC lives.
// Lifecycle is lazy: the window boots the first time a session starts
// and stays alive across sessions for faster re-use. All IPC between
// the main process (WebSocket + robotjs) and the renderer (peer
// connection + getUserMedia) is routed here.

import { BrowserWindow, desktopCapturer, ipcMain, screen, systemPreferences } from 'electron';
import { EventEmitter } from 'node:events';
import path from 'node:path';

// Lazy-require robotjs so an environment without the native binding
// (e.g. a fresh Linux CI runner) does not crash the whole agent.
let robot: typeof import('robotjs') | null = null;
try { robot = require('robotjs'); } catch { /* optional */ }

export interface StartOptions {
  sessionId: string;
  iceServers: RTCIceServer[];
  kind: 'VIEW' | 'CONTROL' | 'FILE';
  maxFps?: number;
  maxWidth?: number;
}

export type Signal = { sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit };

/** Events the host emits — consumed by SessionClient to relay to the portal. */
export interface CaptureHostEvents {
  signal: [sessionId: string, data: Signal];
  ready: [sessionId: string];
  closed: [sessionId: string, reason: string];
  stats: [sessionId: string, stats: { fps: number; kbps: number; framesSent: number }];
}

export class CaptureHost extends EventEmitter {
  private win: BrowserWindow | null = null;
  private ready = false;
  private pending: Array<() => void> = [];
  private activeKinds = new Map<string, 'VIEW' | 'CONTROL' | 'FILE'>();
  private wired = false;

  /** Idempotent. Spawn the hidden window if we haven't yet. */
  private async ensureWindow() {
    if (this.win && !this.win.isDestroyed()) return;
    this.win = new BrowserWindow({
      show: false,
      width: 1, height: 1,
      // Keep it off-screen but attached — fully headless on some Linux
      // graphics stacks starves the WebGL / GPU stream, so leave the
      // window attached and merely hidden.
      webPreferences: {
        preload: path.join(__dirname, 'preload-capture.js'),
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: false,
        offscreen: false,
      },
      skipTaskbar: true,
    });
    await this.win.loadFile(path.join(__dirname, 'renderer', 'capture.html'));
    this.ready = true;
    for (const p of this.pending.splice(0)) p();
    this.wireIpc();
  }

  private wireIpc() {
    if (this.wired) return;
    this.wired = true;

    ipcMain.on('rtc:ready', (_e, m: { sessionId: string }) =>
      this.emit('ready', m.sessionId));

    ipcMain.on('rtc:signal', (_e, m: { sessionId: string; data: Signal }) =>
      this.emit('signal', m.sessionId, m.data));

    ipcMain.on('rtc:closed', (_e, m: { sessionId: string; reason: string }) => {
      this.activeKinds.delete(m.sessionId);
      this.emit('closed', m.sessionId, m.reason);
    });

    ipcMain.on('rtc:stats', (_e, m: { sessionId: string; stats: { fps: number; kbps: number; framesSent: number } }) =>
      this.emit('stats', m.sessionId, m.stats));

    ipcMain.on('rtc:diag', (_e, m: { msg: string }) => {
      if (process.env.CW_DEBUG) console.log('[capture]', m.msg);
    });

    ipcMain.on('rtc:control', (_e, m: { sessionId: string; event: Record<string, unknown> }) => {
      const kind = this.activeKinds.get(m.sessionId);
      if (kind !== 'CONTROL') return;
      this.handleControl(m.event);
    });
  }

  async start(opts: StartOptions) {
    await this.ensureWindow();
    // Permission-gate: on macOS, screen recording requires explicit
    // consent that we cannot programmatically grant. We can only ask.
    if (process.platform === 'darwin') {
      const status = systemPreferences.getMediaAccessStatus('screen');
      if (status !== 'granted') {
        // Opening the pref pane is the only path forward.
        systemPreferences.subscribeWorkspaceNotification?.(
          'NSWorkspaceAccessibilityDisplayOptionsDidChangeNotification',
          () => void 0,
        );
        this.emit('closed', opts.sessionId, `macos_permission:${status}`);
        return;
      }
    }

    // Choose the primary display and translate to a desktopCapturer id.
    const primary = screen.getPrimaryDisplay();
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: 0, height: 0 },
      fetchWindowIcons: false,
    });
    const match =
      sources.find((s) => s.display_id && s.display_id === String(primary.id))
        ?? sources[0];
    if (!match) {
      this.emit('closed', opts.sessionId, 'no_display');
      return;
    }

    this.activeKinds.set(opts.sessionId, opts.kind);
    this.win!.webContents.send('rtc:start', {
      sessionId: opts.sessionId,
      sourceId: match.id,
      iceServers: opts.iceServers,
      kind: opts.kind,
      maxFps: opts.maxFps ?? 30,
      maxWidth: opts.maxWidth ?? 1920,
    });
  }

  signal(sessionId: string, data: Signal) {
    if (!this.win || this.win.isDestroyed()) return;
    this.win.webContents.send('rtc:signal', { sessionId, data });
  }

  end(sessionId: string) {
    if (!this.win || this.win.isDestroyed()) return;
    this.win.webContents.send('rtc:end', { sessionId });
    this.activeKinds.delete(sessionId);
  }

  pause(sessionId: string, paused: boolean) {
    if (!this.win || this.win.isDestroyed()) return;
    this.win.webContents.send('rtc:pause', { sessionId, paused });
  }

  pauseAll(paused: boolean) {
    for (const sid of this.activeKinds.keys()) this.pause(sid, paused);
  }

  /** The screen we picked is the one input-injection is scaled against. */
  private handleControl(ev: Record<string, unknown>) {
    if (!robot) return;
    try {
      switch (ev.t) {
        case 'mm': {
          const sz = screen.getPrimaryDisplay().size;
          const x = Math.max(0, Math.min(1, Number(ev.x) || 0));
          const y = Math.max(0, Math.min(1, Number(ev.y) || 0));
          robot.moveMouse(Math.round(x * sz.width), Math.round(y * sz.height));
          break;
        }
        case 'md':
          robot.mouseToggle('down', mouseButton(Number(ev.b))); break;
        case 'mu':
          robot.mouseToggle('up', mouseButton(Number(ev.b))); break;
        case 'wh':
          robot.scrollMouse(Math.round(Number(ev.dx) / 10), Math.round(Number(ev.dy) / 10));
          break;
        case 'kd': {
          const key = normalizeKey(String(ev.k), String(ev.c));
          if (key) robot.keyToggle(key, 'down', modList(Number(ev.m)));
          break;
        }
        case 'ku': {
          const key = normalizeKey(String(ev.k), String(ev.c));
          if (key) robot.keyToggle(key, 'up', modList(Number(ev.m)));
          break;
        }
        case 'type':
          if (typeof ev.s === 'string') robot.typeString(ev.s);
          break;
      }
    } catch {
      // Swallow robotjs errors (invalid key names etc) — never crash the agent.
    }
  }
}

function mouseButton(b: number): 'left' | 'middle' | 'right' {
  if (b === 1) return 'middle';
  if (b === 2) return 'right';
  return 'left';
}

function modList(mask: number): ('control' | 'shift' | 'alt' | 'command')[] {
  const out: ('control' | 'shift' | 'alt' | 'command')[] = [];
  if (mask & 1) out.push('control');
  if (mask & 2) out.push('shift');
  if (mask & 4) out.push('alt');
  if (mask & 8) out.push('command');
  return out;
}

// Chrome's `KeyboardEvent.key` ("Enter", "ArrowLeft", "a") → robotjs name.
function normalizeKey(key: string, code: string): string | null {
  const map: Record<string, string> = {
    Enter: 'enter', Tab: 'tab', Backspace: 'backspace', Escape: 'escape',
    ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down',
    Home: 'home', End: 'end', PageUp: 'pageup', PageDown: 'pagedown',
    Delete: 'delete', ' ': 'space',
    Shift: 'shift', Control: 'control', Alt: 'alt', Meta: 'command',
    F1: 'f1', F2: 'f2', F3: 'f3', F4: 'f4', F5: 'f5', F6: 'f6',
    F7: 'f7', F8: 'f8', F9: 'f9', F10: 'f10', F11: 'f11', F12: 'f12',
  };
  if (map[key]) return map[key];
  if (key.length === 1) return key.toLowerCase();
  // Fallback: KeyA, Digit1 → a, 1
  const m = code.match(/^Key([A-Z])$/);
  if (m) return m[1].toLowerCase();
  const d = code.match(/^Digit(\d)$/);
  if (d) return d[1];
  return null;
}
