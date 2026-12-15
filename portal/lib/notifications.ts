import webpush from 'web-push';
import { db } from './db';
import { sendToUser } from './ws-registry';

// String-typed in SQLite; kept as unions for the TS surface.
export type NotificationSeverity = 'INFO' | 'SUCCESS' | 'WARNING' | 'ERROR' | 'CRITICAL';
export type NotificationChannel = 'IN_APP' | 'EMAIL' | 'PUSH' | 'DESKTOP' | 'ALL';

let configured = false;
let configuredAt = 0;

async function ensureConfigured() {
  // Re-check every 60s so a config save from /admin/settings is picked up
  // without a server restart.
  if (configured && Date.now() - configuredAt < 60_000) return;

  const envPub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const envPriv = process.env.VAPID_PRIVATE_KEY;
  const envSubj = process.env.VAPID_SUBJECT;

  let pub = envPub, priv = envPriv, subj = envSubj;
  if (!pub || !priv) {
    const cfg = await db.siteConfig.findUnique({ where: { id: 'default' } }).catch(() => null);
    if (cfg?.vapidPublicKey && cfg?.vapidPrivateKey) {
      pub = cfg.vapidPublicKey;
      priv = cfg.vapidPrivateKey;
      subj = subj || cfg.vapidSubject || undefined;
    }
  }
  if (pub && priv) {
    webpush.setVapidDetails(subj || 'mailto:admin@example.com', pub, priv);
    configured = true;
    configuredAt = Date.now();
  } else {
    configured = false;
  }
}

export interface NotificationStyle {
  icon?: string;
  accentColor?: string;
  badgeText?: string;
  durationMs?: number;
  actions?: { label: string; href?: string; action?: string }[];
  silent?: boolean;
  requireInteraction?: boolean;
}

export interface SendNotificationInput {
  userId?: string;
  customerId?: string;
  title: string;
  body: string;
  severity?: NotificationSeverity;
  channel?: NotificationChannel;
  style?: NotificationStyle;
  linkUrl?: string;
}

export async function sendNotification(input: SendNotificationInput) {
  const severity = input.severity ?? 'INFO';
  const channel = input.channel ?? 'IN_APP';

  const recipients = input.userId
    ? [input.userId]
    : input.customerId
      ? (await db.user.findMany({
          where: { customerId: input.customerId },
          select: { id: true },
        })).map((u) => u.id)
      : [];

  if (recipients.length === 0) return { delivered: 0 };

  // style is a String? column (JSON-encoded) under SQLite.
  const styleJson = input.style ? JSON.stringify(input.style) : null;

  const rows = await db.$transaction(
    recipients.map((uid) =>
      db.notification.create({
        data: {
          userId: uid,
          customerId: input.customerId,
          title: input.title,
          body: input.body,
          severity,
          channel,
          style: styleJson,
          linkUrl: input.linkUrl,
        },
      }),
    ),
  );

  for (const row of rows) {
    sendToUser(row.userId!, {
      type: 'notification',
      id: row.id,
      title: row.title,
      body: row.body,
      severity: row.severity,
      channel: row.channel,
      style: row.style ? safeJsonParse(row.style) : null,
      linkUrl: row.linkUrl,
      createdAt: row.createdAt,
    });
  }

  if (channel === 'PUSH' || channel === 'ALL') {
    await ensureConfigured();
    if (configured) {
      const subs = await db.pushSubscription.findMany({
        where: { userId: { in: recipients } },
      });
      await Promise.allSettled(
        subs.map((s) =>
          webpush.sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            JSON.stringify({
              title: input.title,
              body: input.body,
              icon: input.style?.icon,
              badge: input.style?.badgeText,
              url: input.linkUrl,
              actions: input.style?.actions?.filter((a) => a.action).map((a) => ({
                action: a.action!, title: a.label,
              })),
              requireInteraction: input.style?.requireInteraction,
              silent: input.style?.silent,
              data: { style: input.style },
            }),
          ).catch(async (err: { statusCode?: number }) => {
            if (err?.statusCode === 410 || err?.statusCode === 404) {
              await db.pushSubscription.delete({ where: { id: s.id } });
            }
          }),
        ),
      );
    }
  }

  return { delivered: rows.length };
}

function safeJsonParse(s: string): unknown {
  try { return JSON.parse(s); } catch { return null; }
}
