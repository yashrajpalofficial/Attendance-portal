import webpush from 'web-push';
import { db } from './db';
import { sendToUser } from './ws-registry';
import type { NotificationChannel, NotificationSeverity } from '@prisma/client';

let configured = false;

function ensureConfigured() {
  if (configured) return;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  const subj = process.env.VAPID_SUBJECT ?? 'mailto:admin@example.com';
  if (pub && priv) {
    webpush.setVapidDetails(subj, pub, priv);
    configured = true;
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

  // Fan out: if a customer is targeted but no userId, deliver to every user of that customer.
  const recipients = input.userId
    ? [input.userId]
    : input.customerId
      ? (await db.user.findMany({
          where: { customerId: input.customerId },
          select: { id: true },
        })).map((u) => u.id)
      : [];

  if (recipients.length === 0) return { delivered: 0 };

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
          style: input.style as object | undefined,
          linkUrl: input.linkUrl,
        },
      }),
    ),
  );

  // In-app via WebSocket
  for (const row of rows) {
    sendToUser(row.userId!, {
      type: 'notification',
      id: row.id,
      title: row.title,
      body: row.body,
      severity: row.severity,
      channel: row.channel,
      style: row.style,
      linkUrl: row.linkUrl,
      createdAt: row.createdAt,
    });
  }

  // Web Push
  if (channel === 'PUSH') {
    ensureConfigured();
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
          ).catch(async (err) => {
            if (err?.statusCode === 410 || err?.statusCode === 404) {
              await db.pushSubscription.delete({ where: { id: s.id } });
            }
          }),
        ),
      );
    }
  }

  // Agent channel delivery handled by lib/agent-ws.ts.
  return { delivered: rows.length };
}
