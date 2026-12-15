// Preload for the hidden capture renderer. Narrow surface — exposes
// only what capture.js needs to talk to the main process via IPC.
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('cw', {
  // Inbound (main → renderer):
  onStart: (fn: (opts: unknown) => void) =>
    ipcRenderer.on('rtc:start', (_e, opts) => fn(opts)),
  onSignal: (fn: (opts: unknown) => void) =>
    ipcRenderer.on('rtc:signal', (_e, opts) => fn(opts)),
  onEnd: (fn: (opts: unknown) => void) =>
    ipcRenderer.on('rtc:end', (_e, opts) => fn(opts)),
  onPause: (fn: (opts: unknown) => void) =>
    ipcRenderer.on('rtc:pause', (_e, opts) => fn(opts)),

  // Outbound (renderer → main):
  ready: (sessionId: string) => ipcRenderer.send('rtc:ready', { sessionId }),
  sendSignal: (sessionId: string, data: unknown) =>
    ipcRenderer.send('rtc:signal', { sessionId, data }),
  closed: (sessionId: string, reason: string) =>
    ipcRenderer.send('rtc:closed', { sessionId, reason }),
  sendControl: (sessionId: string, event: unknown) =>
    ipcRenderer.send('rtc:control', { sessionId, event }),
  sendStats: (sessionId: string, stats: unknown) =>
    ipcRenderer.send('rtc:stats', { sessionId, stats }),
  diag: (msg: string) => ipcRenderer.send('rtc:diag', { msg }),
});
