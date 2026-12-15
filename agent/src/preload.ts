import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('cw', {
  consent: (sessionId: string, decision: 'accept' | 'reject') =>
    ipcRenderer.send(`consent:${sessionId}`, decision),
  onSilentNotification: (cb: (n: { title: string; body: string }) => void) =>
    ipcRenderer.on('silent-notification', (_e, n) => cb(n)),
});
