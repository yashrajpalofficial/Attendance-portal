import WebSocket from 'ws';
import { desktopCapturer, screen } from 'electron';
import { EventEmitter } from 'node:events';

// Lazy requires so builds don't fail on platforms where native modules
// aren't present (dev on Linux CI, for example).
let robot: typeof import('robotjs') | null = null;
let wrtc: typeof import('@roamhq/wrtc') | null = null;
try { robot = require('robotjs'); } catch { /* optional */ }
try { wrtc = require('@roamhq/wrtc'); } catch { /* optional */ }

export interface SessionClientOptions {
  portalUrl: string;
  agentId: string;
  agentKey: string;
  onConsentRequest: (req: { operatorName: string; kind: string; sessionId: string }) => Promise<boolean>;
  onNotification: (n: { title: string; body: string; silent?: boolean; icon?: string }) => void;
  onStatus: () => void;
}

interface ActiveSession {
  id: string;
  pc: RTCPeerConnection;
  stream: MediaStream;
  control: RTCDataChannel | null;
  paused: boolean;
}

export class SessionClient extends EventEmitter {
  private ws: WebSocket | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private sessions = new Map<string, ActiveSession>();
  public isConnected = false;

  constructor(private opts: SessionClientOptions) {
    super();
  }

  connect() {
    const url = new URL('/api/agent/ws', this.opts.portalUrl.replace(/^http/, 'ws'));
    url.searchParams.set('id', this.opts.agentId);
    url.searchParams.set('k', this.opts.agentKey);

    this.ws = new WebSocket(url.toString());

    this.ws.on('open', () => {
      this.isConnected = true;
      this.opts.onStatus();
      this.send({
        type: 'hello',
        version: process.env.npm_package_version ?? '0.1.0',
        hostname: require('os').hostname(),
        osName: `${require('os').type()} ${require('os').release()}`,
        arch: require('os').arch(),
      });
      this.heartbeatTimer = setInterval(() => this.send({ type: 'heartbeat' }), 30_000);
    });

    this.ws.on('message', (data) => this.onMessage(JSON.parse(String(data))));

    const scheduleReconnect = () => {
      this.isConnected = false;
      this.opts.onStatus();
      if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
      if (this.reconnectTimer) return;
      this.reconnectTimer = setTimeout(() => {
        this.reconnectTimer = null;
        this.connect();
      }, 3_000 + Math.random() * 3_000);
    };

    this.ws.on('close', scheduleReconnect);
    this.ws.on('error', scheduleReconnect);
  }

  private send(obj: unknown) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(obj));
    }
  }

  private async onMessage(msg: { type: string; [k: string]: unknown }) {
    switch (msg.type) {
      case 'rtc.request':
        await this.handleRequest(msg as unknown as {
          sessionId: string; operatorName: string; kind: string; unattended: boolean;
        });
        break;
      case 'rtc.signal':
        await this.handleSignal(String(msg.sessionId), msg.data as { sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit });
        break;
      case 'rtc.end':
        this.endSession(String(msg.sessionId));
        break;
      case 'notification':
        this.opts.onNotification(msg as unknown as { title: string; body: string });
        break;
    }
  }

  private async handleRequest(req: { sessionId: string; operatorName: string; kind: string; unattended: boolean }) {
    const accepted = req.unattended
      ? true
      : await this.opts.onConsentRequest({
          operatorName: req.operatorName,
          kind: req.kind,
          sessionId: req.sessionId,
        });
    if (!accepted) {
      this.send({ type: 'rtc.rejected', sessionId: req.sessionId });
      return;
    }
    if (!wrtc) {
      this.send({ type: 'rtc.rejected', sessionId: req.sessionId, reason: 'wrtc not available' });
      return;
    }

    // Build the local screen stream.
    const stream = await this.captureScreen();

    const pc = new wrtc.RTCPeerConnection({
      iceServers: [{ urls: ['stun:stun.l.google.com:19302'] }],
    }) as unknown as RTCPeerConnection;
    stream.getTracks().forEach((t) => pc.addTrack(t, stream));

    const control = pc.createDataChannel('control', { ordered: true });
    control.onmessage = (ev) => this.handleControlEvent(ev.data, req.kind);

    pc.onicecandidate = (e) => {
      if (e.candidate) this.send({ type: 'rtc.signal', sessionId: req.sessionId, data: { candidate: e.candidate.toJSON() } });
    };

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    this.send({ type: 'rtc.signal', sessionId: req.sessionId, data: { sdp: offer } });
    this.send({ type: 'rtc.ready', sessionId: req.sessionId });

    this.sessions.set(req.sessionId, { id: req.sessionId, pc, stream, control, paused: false });
  }

  private async handleSignal(id: string, data: { sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit }) {
    const s = this.sessions.get(id);
    if (!s) return;
    if (data.sdp) {
      await s.pc.setRemoteDescription(new (wrtc!).RTCSessionDescription(data.sdp));
    } else if (data.candidate) {
      await s.pc.addIceCandidate(new (wrtc!).RTCIceCandidate(data.candidate));
    }
  }

  private async captureScreen(): Promise<MediaStream> {
    // Use Electron's desktopCapturer to get the primary display as a MediaStream.
    // The renderer-process getDisplayMedia equivalent, but we need it in the main
    // process — we use the lower-level path: desktopCapturer gives us sourceId,
    // then @roamhq/wrtc's nonstandard helper creates a track from ffmpeg-ish
    // frame feed.  Easiest/most portable approach: open a hidden BrowserWindow
    // whose renderer calls getDisplayMedia and relays frames via RTCPeerConnection
    // "add-track". For brevity here we delegate to a helper window.
    throw new Error('captureScreen() is implemented in capture.ts via the hidden renderer');
  }

  private handleControlEvent(raw: unknown, kind: string) {
    if (kind !== 'CONTROL' || !robot) return;
    let ev: { t: string; [k: string]: unknown };
    try { ev = JSON.parse(String(raw)); } catch { return; }
    switch (ev.t) {
      case 'mm': {
        const sz = screen.getPrimaryDisplay().size;
        robot.moveMouse(Math.round(Number(ev.x) * sz.width), Math.round(Number(ev.y) * sz.height));
        break;
      }
      case 'md': robot.mouseToggle('down', ev.b === 2 ? 'right' : ev.b === 1 ? 'middle' : 'left'); break;
      case 'mu': robot.mouseToggle('up', ev.b === 2 ? 'right' : ev.b === 1 ? 'middle' : 'left'); break;
      case 'wh': robot.scrollMouse(Math.round(Number(ev.dx) / 10), Math.round(Number(ev.dy) / 10)); break;
      case 'kd': {
        try { robot.keyToggle(String(ev.k).toLowerCase(), 'down', modList(Number(ev.m))); } catch {}
        break;
      }
      case 'ku': {
        try { robot.keyToggle(String(ev.k).toLowerCase(), 'up', modList(Number(ev.m))); } catch {}
        break;
      }
    }
  }

  private endSession(id: string) {
    const s = this.sessions.get(id);
    if (!s) return;
    try { s.pc.close(); } catch {}
    this.sessions.delete(id);
  }

  pause() {
    this.sessions.forEach((s) => {
      s.stream.getTracks().forEach((t) => (t.enabled = false));
      s.paused = true;
    });
  }

  resume() {
    this.sessions.forEach((s) => {
      s.stream.getTracks().forEach((t) => (t.enabled = true));
      s.paused = false;
    });
  }
}

function modList(mask: number): ('control' | 'shift' | 'alt' | 'command')[] {
  const out: ('control' | 'shift' | 'alt' | 'command')[] = [];
  if (mask & 1) out.push('control');
  if (mask & 2) out.push('shift');
  if (mask & 4) out.push('alt');
  if (mask & 8) out.push('command');
  return out;
}
