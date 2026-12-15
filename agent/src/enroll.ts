import os from 'node:os';
import { getConfig, setConfig } from './config';

// First-run enrollment. The installer bakes in portalUrl and either:
//  - an enrollmentToken (one-shot, assigned to a specific customer), or
//  - a customerId (the admin UI gave the customer a per-tenant installer).
//
// This exchange returns a durable agentId + agentKey that the agent uses
// for its WebSocket connection to /api/agent/ws.

export async function ensureEnrolled(): Promise<{ agentId: string; agentKey: string }> {
  const cfg = getConfig();
  if (cfg.agentId && cfg.agentKey) {
    return { agentId: cfg.agentId, agentKey: cfg.agentKey };
  }
  if (!cfg.portalUrl || !cfg.enrollmentToken) {
    throw new Error('Agent is not configured. Re-install using the invite link from your portal.');
  }
  const res = await fetch(new URL('/api/agent/enroll', cfg.portalUrl).toString(), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      enrollmentToken: cfg.enrollmentToken,
      hostname: os.hostname(),
      osName: `${os.type()} ${os.release()}`,
      arch: os.arch(),
      unattended: cfg.unattended ?? false,
    }),
  });
  if (!res.ok) {
    throw new Error(`Enrollment failed: ${res.status} ${await res.text()}`);
  }
  const data = (await res.json()) as { agentId: string; agentKey: string };
  setConfig({ agentId: data.agentId, agentKey: data.agentKey });
  return data;
}
