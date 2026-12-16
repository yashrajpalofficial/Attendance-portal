// Health + state check. Safe to hit from any browser — exposes only
// counts and booleans, nothing identifying.

import { NextResponse } from 'next/server';
import { db } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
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
        dataDir: process.env.CW_DATA_DIR || '(unset)',
        dbUrl: (process.env.DATABASE_URL || '').replace(/[^:/]*$/, '***'),
      },
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: (err as Error).message },
      { status: 500 },
    );
  }
}
