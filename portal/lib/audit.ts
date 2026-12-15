import { db } from './db';

export async function audit(opts: {
  userId?: string | null;
  customerId?: string | null;
  action: string;
  targetType?: string;
  targetId?: string;
  payload?: unknown;
  ip?: string;
}) {
  try {
    await db.auditLog.create({
      data: {
        userId: opts.userId ?? undefined,
        customerId: opts.customerId ?? undefined,
        action: opts.action,
        targetType: opts.targetType,
        targetId: opts.targetId,
        payload: opts.payload === undefined ? undefined : (opts.payload as object),
        ip: opts.ip,
      },
    });
  } catch {
    // Never let audit failure break the parent request.
  }
}
