// Portal WebSocket client.
//
// Owns the long-lived connection to /api/agent/ws. The actual WebRTC
// lives in CaptureHost (hidden renderer); this class is the signaling
// relay between the portal and the host, plus heartbeats and consent.

import WebSocket from 'ws';
import os from 'node:os';
import { EventEmitter } from 'node:events';
import { CaptureHost, type Signal } from './capture-host';

export interface SessionClientOptions {
  portalUrl: string;
  agentId: string;
  agentKey: string;
  version: string;
  onConsentRequest: (req: { operatorName: string; kind: string; sessionId: string }) => Promise<boolean>;
  onNotification: (n: { title: string; body: string; silent?: boolean; icon?: string }) => void;
  onStatus: () => void;
}

export class SessionClient extends EventEmitter {
  private ws: WebSocket | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private backoffMs = 3_000;
  public isConnected = false;
  private host = new CaptureHost();

  constructor(private opts: SessionClientOptions) {
    super();
    // Wire CaptureHost → portal.
    this.host.on('signal', (sessionId, data) => {
      this.send({ type: 'rtc.signal', sessionId, data });
    });
    this.host.on('ready', (sessionId) => {
      this.send({ type: 'rtc.ready', sessionId });
    });
    this.host.on('closed', (sessionId, reason) => {
      this.send({ type: 'rtc.rejected', sessionId, reason });
    });
    this.host.on('stats', (sessionId, stats) => {
      this.send({ type: 'rtc.stats', sessionId, stats });
    });
  }

  connect() {
    const url = new URL('/api/agent/ws', this.opts.portalUrl.replace(/^http/, 'ws'));
    url.searchParams.set('id', this.opts.agentId);
    url.searchParams.set('k', this.opts.agentKey);

    this.ws = new WebSocket(url.toString());

    this.ws.on('open', () => {
      this.isConnected = true;
      this.backoffMs = 3_000;
      this.opts.onStatus();
      this.send({
        type: 'hello',
        version: this.opts.version,
        hostname: os.hostname(),
        osName: `${os.type()} ${os.release()}`,
        arch: os.arch(),
      });
      this.heartbeatTimer = setInterval(() => this.send({ type: 'heartbeat' }), 30_000);
    });

    this.ws.on('message', (data) => {
      let msg: { type: string; [k: string]: unknown };
      try { msg = JSON.parse(String(data)); } catch { return; }
      this.onMessage(msg).catch(() => {});
    });

    const scheduleReconnect = () => {
      this.isConnected = false;
      this.opts.onStatus();
      if (this.heartbeatTimer) {
        clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = null;
      }
      if (this.reconnectTimer) return;
      const delay = this.backoffMs + Math.random() * 2_000;
      this.backoffMs = Math.min(this.backoffMs * 2, 60_000);
      this.reconnectTimer = setTimeout(() => {
        this.reconnectTimer = null;
        this.connect();
      }, delay);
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
      case 'rtc.request': {
        const req = msg as unknown as {
          sessionId: string; operatorName: string; kind: 'VIEW' | 'CONTROL' | 'FILE'; unattended: boolean;
          iceServers?: RTCIceServer[];
        };
        const accepted = req.unattended
          ? true
          : await this.opts.onConsentRequest({
              operatorName: req.operatorName,
              kind: req.kind,
              sessionId: req.sessionId,
            });
        if (!accepted) {
          this.send({ type: 'rtc.rejected', sessionId: req.sessionId, reason: 'user_declined' });
          return;
        }
        await this.host.start({
          sessionId: req.sessionId,
          iceServers: req.iceServers ?? [{ urls: ['stun:stun.l.google.com:19302'] }],
          kind: req.kind,
        });
        break;
      }
      case 'rtc.signal': {
        this.host.signal(String(msg.sessionId), msg.data as Signal);
        break;
      }
      case 'rtc.end': {
        this.host.end(String(msg.sessionId));
        break;
      }
      case 'notification': {
        this.opts.onNotification(msg as unknown as { title: string; body: string });
        break;
      }
    }
  }

  pause() { this.host.pauseAll(true); }
  resume() { this.host.pauseAll(false); }
}
