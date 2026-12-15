// Email transport via the GitHub Issues API.
//
// Strategy
// --------
// GitHub emails any user who is "assignee" of an Issue, and any user
// subscribed to the repo. By creating one Issue per outbound message
// in a dedicated PRIVATE mailer repo and assigning the GitHub login of
// the recipient, we get a free, reliable outbound channel without any
// SMTP, domain, or email-service account.
//
// Scope of this transport
// -----------------------
//   - Works ONLY for people with a GitHub account who are members or
//     outside collaborators of the mailer repo.
//   - Perfect for internal staff: ticket assignments, agent
//     online/offline, security alerts, build notifications.
//   - Cannot reach a random customer without a GitHub account. Customer
//     notifications stay in-app + Web Push + desktop agent (which this
//     portal already supports natively).
//
// Required env
// ------------
//   GITHUB_MAIL_REPO    "owner/repo" of a private repo you own
//   GITHUB_MAIL_TOKEN   fine-grained PAT with Issues:write on that repo
//                       (NEVER prefix with NEXT_PUBLIC_)
//
// The token is only read in server code, from process.env. It is never
// returned by any route, never serialized into a page, never placed in
// a cookie, and never logged in full.

import { db } from './db';
import { audit } from './audit';

export interface MailMessage {
  /** GitHub usernames to notify (become assignees, so each gets a mail). */
  to: string[];
  /** Short subject — used as the Issue title. */
  subject: string;
  /** Markdown body. */
  body: string;
  /** Optional labels on the Issue (for routing in the mailer repo). */
  labels?: string[];
  /** Internal correlation id — stored in a hidden HTML comment. */
  correlationId?: string;
}

export interface MailResult {
  ok: boolean;
  issueNumber?: number;
  issueUrl?: string;
  error?: string;
  skipped?: 'not_configured' | 'no_recipients';
}

interface Config { owner: string; repo: string; token: string }

let cached: { at: number; value: Config | null } | null = null;

async function readConfig(): Promise<Config | null> {
  // Check env first, then SiteConfig DB. Cache for 30s so repeated sends
  // during a burst don't hit the DB each time.
  if (cached && Date.now() - cached.at < 30_000) return cached.value;

  let raw = process.env.GITHUB_MAIL_REPO || '';
  let token = process.env.GITHUB_MAIL_TOKEN || '';
  if (!raw || !token || token.length < 10) {
    const cfg = await db.siteConfig.findUnique({ where: { id: 'default' } }).catch(() => null);
    if (cfg?.githubMailRepo) raw = raw || cfg.githubMailRepo;
    if (cfg?.githubMailToken) token = token || cfg.githubMailToken;
  }
  const m = raw.match(/^([^/]+)\/([^/]+)$/);
  const value: Config | null = (m && token && token.length > 10)
    ? { owner: m[1], repo: m[2], token }
    : null;
  cached = { at: Date.now(), value };
  return value;
}

export async function mailConfigured(): Promise<boolean> {
  return (await readConfig()) !== null;
}

/**
 * Send a message by creating an issue in the mailer repo.
 * Returns a structured result — never throws, never leaks the token.
 */
export async function sendMail(msg: MailMessage): Promise<MailResult> {
  const cfg = await readConfig();
  if (!cfg) return { ok: false, skipped: 'not_configured' };
  const repo = { owner: cfg.owner, repo: cfg.repo };
  const token = cfg.token;
  const to = (msg.to ?? []).filter(Boolean).map((u) => u.replace(/^@/, '').trim());
  if (to.length === 0) return { ok: false, skipped: 'no_recipients' };

  // Clamp title / body to sane sizes.
  const title = truncate(msg.subject || '(no subject)', 180);
  const bodyMd = [
    msg.correlationId ? `<!-- cw:cid:${msg.correlationId} -->` : '',
    msg.body || '',
    '',
    '---',
    '_Sent by CloudWorks Support Portal. Do not reply here — reply in the portal._',
  ].filter(Boolean).join('\n');

  // GitHub REST: POST /repos/{owner}/{repo}/issues
  const url = `https://api.github.com/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}/issues`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Accept': 'application/vnd.github+json',
        'Authorization': `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/json',
        'User-Agent': 'cloudworks-portal',
      },
      body: JSON.stringify({
        title,
        body: bodyMd,
        assignees: to,
        labels: dedupe(['mail', ...(msg.labels ?? [])]),
      }),
    });
  } catch (err) {
    await audit({ action: 'mail.send.failed', payload: { reason: 'network' } });
    return { ok: false, error: 'network' };
  }

  if (!res.ok) {
    // Never echo back the raw GitHub error (might carry metadata); keep it
    // generic in the API response and only record a coarse reason in audit.
    await audit({ action: 'mail.send.failed', payload: { status: res.status } });
    return { ok: false, error: `github:${res.status}` };
  }

  const data = (await res.json()) as { number: number; html_url: string };
  await audit({
    action: 'mail.sent',
    targetType: 'Issue',
    targetId: String(data.number),
    payload: { correlationId: msg.correlationId, subject: title, recipients: to.length },
  });
  return { ok: true, issueNumber: data.number, issueUrl: data.html_url };
}

// --- Common mail templates ---

export async function mailTicketUpdate(opts: {
  assigneeGitHubLogin: string;
  ticketNumber: number;
  subject: string;
  customerName: string;
  authorName: string;
  body: string;
  ticketUrl: string;
}) {
  return sendMail({
    to: [opts.assigneeGitHubLogin],
    subject: `[Ticket #${opts.ticketNumber}] ${opts.subject}`,
    labels: ['ticket-update'],
    correlationId: `ticket:${opts.ticketNumber}`,
    body: [
      `**${opts.authorName}** replied on ticket **#${opts.ticketNumber}** for **${opts.customerName}**:`,
      '',
      `> ${opts.body.split('\n').slice(0, 20).join('\n> ')}`,
      '',
      `**[Open ticket in portal →](${opts.ticketUrl})**`,
    ].join('\n'),
  });
}

export async function mailAgentOnline(opts: {
  staffGitHubLogin: string;
  customerName: string;
  hostname: string;
  agentUrl: string;
}) {
  return sendMail({
    to: [opts.staffGitHubLogin],
    subject: `Agent online: ${opts.customerName} / ${opts.hostname}`,
    labels: ['agent-online'],
    body: [
      `A desktop agent for **${opts.customerName}** came online.`,
      '',
      `- Host: \`${opts.hostname}\``,
      `- Open: ${opts.agentUrl}`,
    ].join('\n'),
  });
}

export async function mailSecurityEvent(opts: {
  staffGitHubLogins: string[];
  event: string;
  details: Record<string, unknown>;
}) {
  return sendMail({
    to: opts.staffGitHubLogins,
    subject: `[SECURITY] ${opts.event}`,
    labels: ['security'],
    body: [
      `Security event: **${opts.event}**`,
      '',
      '```json',
      JSON.stringify(opts.details, null, 2),
      '```',
    ].join('\n'),
  });
}

// --- utilities ---

function truncate(s: string, n: number) {
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

function dedupe<T>(xs: T[]): T[] {
  return [...new Set(xs)];
}
