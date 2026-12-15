// Agent configuration — resolved from (in priority order):
//   1. environment variables (useful for CI tests)
//   2. install-config.json shipped in the installer (per-customer, baked in)
//   3. a persisted store at %APPDATA%/CloudWorks Agent/config.json (first-run registration result)
import path from 'node:path';
import fs from 'node:fs';
import { app } from 'electron';
import Store from 'electron-store';

export interface AgentConfig {
  portalUrl: string;
  customerId?: string;        // optional, used only for first-run registration via invite
  enrollmentToken?: string;   // one-time enrollment token baked into installer (or entered on first run)
  agentId?: string;           // assigned by portal after enrollment
  agentKey?: string;          // secret used for WS auth after enrollment
  unattended?: boolean;
  silentUpdates?: boolean;
}

const store = new Store<AgentConfig>({
  name: 'config',
  defaults: {
    portalUrl: process.env.CW_PORTAL_URL ?? 'https://portal.example.com',
    silentUpdates: true,
  },
});

function readInstallConfig(): Partial<AgentConfig> | null {
  const candidates = [
    path.join(process.resourcesPath ?? '', 'install-config.json'),
    path.join(app.getPath('userData'), 'install-config.json'),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) {
        return JSON.parse(fs.readFileSync(p, 'utf8'));
      }
    } catch {}
  }
  return null;
}

export function getConfig(): AgentConfig {
  const installed = readInstallConfig() ?? {};
  const persisted = {
    portalUrl: store.get('portalUrl'),
    customerId: store.get('customerId'),
    enrollmentToken: store.get('enrollmentToken'),
    agentId: store.get('agentId'),
    agentKey: store.get('agentKey'),
    unattended: store.get('unattended'),
    silentUpdates: store.get('silentUpdates'),
  };
  return {
    portalUrl: process.env.CW_PORTAL_URL ?? installed.portalUrl ?? persisted.portalUrl,
    customerId: process.env.CW_CUSTOMER_ID ?? installed.customerId ?? persisted.customerId,
    enrollmentToken: process.env.CW_ENROLLMENT_TOKEN ?? installed.enrollmentToken ?? persisted.enrollmentToken,
    agentId: persisted.agentId,
    agentKey: persisted.agentKey,
    unattended: installed.unattended ?? persisted.unattended ?? false,
    silentUpdates: installed.silentUpdates ?? persisted.silentUpdates ?? true,
  };
}

export function setConfig(patch: Partial<AgentConfig>) {
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    (store as unknown as { set: (k: string, v: unknown) => void }).set(k, v);
  }
}
