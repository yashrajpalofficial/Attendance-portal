// Health + state check. Safe to hit from any browser — exposes only
// counts and booleans, nothing identifying.

import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { recentErrors } from '@/lib/error-log';
import fs from 'node:fs';
import path from 'node:path';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const dataDir = process.env.CW_DATA_DIR || '(unset)';
  const dbFile = dataDir !== '(unset)' ? path.join(dataDir, 'database.db') : null;
  let dbFileStat: { exists: boolean; sizeBytes: number; mtime: string } | null = null;
  if (dbFile) {
    try {
      const st = fs.statSync(dbFile);
      dbFileStat = { exists: true, sizeBytes: st.size, mtime: st.mtime.toISOString() };
    } catch {
      dbFileStat = { exists: false, sizeBytes: 0, mtime: '' };
    }
  }

  try {
    const [users, customers, sessions] = await Promise.all([
      db.user.count(),
      db.customer.count(),
      db.session.count(),
    ]);
    return NextResponse.json({
      ok: true,
      users,
      customers,
      sessions,
      setupDone: users > 0,
      env: {
        nodeEnv: process.env.NODE_ENV,
        hasJwtSecret: !!process.env.JWT_SECRET,
        dataDir,
        dbUrl: (process.env.DATABASE_URL || '').replace(/[^:/]*$/, '***'),
        pid: process.pid,
        uptimeSec: Math.round(process.uptime()),
        rssMB: Math.round(process.memoryUsage().rss / 1024 / 1024),
      },
      dbFile: dbFileStat,
      recentErrors: recentErrors(),
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: (err as Error).message,
        dataDir,
        dbFile: dbFileStat,
        recentErrors: recentErrors(),
      },
      { status: 500 },
    );
  }
}
