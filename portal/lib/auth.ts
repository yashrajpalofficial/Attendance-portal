import { cookies } from 'next/headers';
import { SignJWT, jwtVerify } from 'jose';
import bcrypt from 'bcryptjs';
import { db } from './db';
import { randomId, sha256 } from './ids';
import type { User } from '@prisma/client';

const SESSION_COOKIE = 'cw_session';
const SESSION_DAYS = 30;

function secret(): Uint8Array {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 32) {
    throw new Error('JWT_SECRET must be set to a 32+ character string');
  }
  return new TextEncoder().encode(s);
}

export interface SessionPayload {
  sub: string;      // user id
  sid: string;      // session id (for revocation)
  role: string;
  customerId?: string;
}

export async function hashPassword(pw: string): Promise<string> {
  // Cost 10: ~60ms on a typical CPU, ~500ms on Render's 0.1-CPU free tier.
  // Cost 12 was pushing the free tier over its 512 MB RAM budget during
  // the setup POST and getting OOM-killed, which wiped the SQLite file on
  // the restart. Cost 10 is still well above bcrypt best-practice minimum.
  return bcrypt.hash(pw, 10);
}

export async function verifyPassword(pw: string, hash: string): Promise<boolean> {
  return bcrypt.compare(pw, hash);
}

export async function createSession(user: User, req?: { ip?: string; userAgent?: string }) {
  const sid = randomId(16);
  const token = randomId(32);
  const tokenHash = sha256(token);
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000);

  await db.session.create({
    data: {
      id: sid,
      userId: user.id,
      tokenHash,
      ip: req?.ip,
      userAgent: req?.userAgent,
      expiresAt,
    },
  });

  const jwt = await new SignJWT({
    sub: user.id,
    sid,
    role: user.role,
    customerId: user.customerId ?? undefined,
  } satisfies SessionPayload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(secret());

  const jar = await cookies();
  jar.set(SESSION_COOKIE, `${jwt}.${token}`, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_DAYS * 86400,
  });

  return { sid, token };
}

export async function clearSession() {
  const jar = await cookies();
  const raw = jar.get(SESSION_COOKIE)?.value;
  if (raw) {
    const [jwt] = raw.split('.');
    try {
      const { payload } = await jwtVerify(jwt, secret());
      await db.session.update({
        where: { id: (payload as unknown as SessionPayload).sid },
        data: { revokedAt: new Date() },
      });
    } catch {}
  }
  jar.delete(SESSION_COOKIE);
}

export async function currentUser(): Promise<User | null> {
  const jar = await cookies();
  const raw = jar.get(SESSION_COOKIE)?.value;
  if (!raw) return null;

  const idx = raw.lastIndexOf('.');
  if (idx < 0) return null;
  const jwt = raw.slice(0, idx);
  const token = raw.slice(idx + 1);

  let payload: SessionPayload;
  try {
    const result = await jwtVerify(jwt, secret());
    payload = result.payload as unknown as SessionPayload;
  } catch {
    return null;
  }

  const session = await db.session.findUnique({
    where: { id: payload.sid },
    include: { user: true },
  });
  if (!session || session.revokedAt || session.expiresAt < new Date()) return null;
  if (session.tokenHash !== sha256(token)) return null;
  if (session.user.disabled) return null;

  // Update lastSeen (fire-and-forget; no await needed for correctness)
  db.user
    .update({ where: { id: session.userId }, data: { lastSeenAt: new Date() } })
    .catch(() => {});

  return session.user;
}

export async function requireUser(): Promise<User> {
  const u = await currentUser();
  if (!u) throw new Response('Unauthorized', { status: 401 });
  return u;
}

export async function requireAdmin(): Promise<User> {
  const u = await requireUser();
  if (u.role !== 'ADMIN' && u.role !== 'AGENT') {
    throw new Response('Forbidden', { status: 403 });
  }
  return u;
}

export async function requireCustomer(): Promise<User> {
  const u = await requireUser();
  if (u.role !== 'CUSTOMER') {
    throw new Response('Forbidden', { status: 403 });
  }
  return u;
}
