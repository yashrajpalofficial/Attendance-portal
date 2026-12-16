import { app, Tray, Menu, BrowserWindow, Notification, ipcMain, nativeImage } from 'electron';
import { autoUpdater } from 'electron-updater';
import path from 'node:path';
import { getConfig } from './config';
import { ensureEnrolled } from './enroll';
import { SessionClient } from './session';

let tray: Tray | null = null;
let consentWin: BrowserWindow | null = null;
let settingsWin: BrowserWindow | null = null;
let client: SessionClient | null = null;

// Single-instance: a second launch brings the tray / settings to focus.
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => openSettings());
}

app.setLoginItemSettings({ openAtLogin: true, path: process.execPath });
if (process.platform === 'win32') app.setAppUserModelId('io.cloudworks.agent');

app.whenReady().then(async () => {
  tray = new Tray(trayIcon());
  updateTrayMenu();
  tray.setToolTip('CloudWorks Agent');

  try {
    const creds = await ensureEnrolled();
    client = new SessionClient({
      portalUrl: getConfig().portalUrl,
      agentId: creds.agentId,
      agentKey: creds.agentKey,
      version: app.getVersion(),
      onConsentRequest: showConsent,
      onNotification: showNotification,
      onStatus: updateTrayMenu,
    });
    client.connect();
  } catch (err) {
    console.error('Enrollment failed', err);
    openSettings();
  }

  // Silent updates.
  if (getConfig().silentUpdates) {
    try {
      autoUpdater.autoDownload = true;
      autoUpdater.autoInstallOnAppQuit = true;
      autoUpdater.on('update-downloaded', () => {
        setTimeout(() => autoUpdater.quitAndInstall(true, false), 30_000);
      });
      autoUpdater.checkForUpdates().catch(() => {});
      setInterval(() => autoUpdater.checkForUpdates().catch(() => {}), 6 * 3600_000);
    } catch (e) {
      console.warn('Updater disabled:', e);
    }
  }
});

// Never fully quit when visible windows close — agent stays in the tray.
// Electron's typing on this event changed between major versions; avoid the
// overload drama by just not listening (no listener == default behavior
// on macOS; on Win/Linux we also want the app to stay in the tray, so we
// keep a BrowserWindow reference alive elsewhere).
app.on('window-all-closed', () => { /* stay in tray */ });

function trayIcon() {
  const p = path.join(__dirname, 'renderer', 'tray-icon.png');
  const img = nativeImage.createFromPath(p);
  if (!img.isEmpty()) return img;
  return nativeImage.createFromDataURL(
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNgAAIAAAUAAen63NgAAAAASUVORK5CYII=',
  );
}

function updateTrayMenu() {
  if (!tray) return;
  const cfg = getConfig();
  const status = client?.isConnected ? 'Online' : 'Connecting…';
  const menu = Menu.buildFromTemplate([
    { label: `CloudWorks Agent — ${status}`, enabled: false },
    { type: 'separator' },
    { label: cfg.unattended ? 'Unattended mode: ON' : 'Unattended mode: OFF', enabled: false },
    { label: 'Open settings…', click: openSettings },
    { type: 'separator' },
    { label: 'Pause screen sharing', click: () => client?.pause() },
    { label: 'Resume screen sharing', click: () => client?.resume() },
    { type: 'separator' },
    { label: `Version ${app.getVersion()}`, enabled: false },
    { label: 'Check for updates', click: () => autoUpdater.checkForUpdates() },
    { type: 'separator' },
    { label: 'Quit', click: () => app.exit(0) },
  ]);
  tray.setContextMenu(menu);
}

function openSettings() {
  if (settingsWin && !settingsWin.isDestroyed()) {
    settingsWin.focus();
    return;
  }
  settingsWin = new BrowserWindow({
    width: 520, height: 520, title: 'CloudWorks Agent',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
    autoHideMenuBar: true,
  });
  settingsWin.loadFile(path.join(__dirname, 'renderer', 'settings.html'));
  settingsWin.on('closed', () => (settingsWin = null));
}

async function showConsent(req: { operatorName: string; kind: string; sessionId: string }): Promise<boolean> {
  if (getConfig().unattended) return true;
  return new Promise<boolean>((resolve) => {
    consentWin = new BrowserWindow({
      width: 480, height: 320,
      resizable: false, minimizable: false, maximizable: false, fullscreenable: false,
      alwaysOnTop: true,
      title: 'Remote support request',
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
      },
    });
    consentWin.loadFile(path.join(__dirname, 'renderer', 'consent.html'), {
      query: {
        operator: req.operatorName,
        kind: req.kind,
        sessionId: req.sessionId,
      },
    });
    ipcMain.once(`consent:${req.sessionId}`, (_e, decision: 'accept' | 'reject') => {
      if (consentWin) { consentWin.close(); consentWin = null; }
      resolve(decision === 'accept');
    });
    consentWin.on('closed', () => resolve(false));
  });
}

function showNotification(n: {
  title: string; body: string; silent?: boolean; icon?: string;
}) {
  if (n.silent) {
    settingsWin?.webContents.send('silent-notification', n);
    return;
  }
  try {
    const notif = new Notification({
      title: n.title,
      body: n.body,
      silent: false,
    });
    notif.show();
  } catch {}
}

export { showNotification };
