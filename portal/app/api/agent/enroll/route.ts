// Agent enrollment. The installer presents an enrollmentToken, which we
// match to an InviteToken (same table — the token slug is reused). On
// success we return durable credentials.
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { randomId, sha256 } from '@/lib/ids';
import { audit } from '@/lib/audit';
import { rateLimit, rateLimitResponse, ipFromHeaders } from '@/lib/rate-limit';

const Body = z.object({
  enrollmentToken: z.string().min(4),
  hostname: z.string().max(200),
  osName: z.string().max(200),
  arch: z.string().max(40),
  unattended: z.boolean().default(false),
});

export async function POST(req: Request) {
  const ip = ipFromHeaders(req.headers);
  const rl = rateLimit(`enroll:${ip}`, { max: 10, windowMs: 60_000 });
  if (!rl.ok) return rateLimitResponse(rl.retryAfterMs);

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid' }, { status: 400 });
  const { enrollmentToken, hostname, osName, arch, unattended } = parsed.data;

  const tokenRl = rateLimit(`enroll:token:${enrollmentToken}`, { max: 5, windowMs: 10 * 60_000 });
  if (!tokenRl.ok) return rateLimitResponse(tokenRl.retryAfterMs);

  const invite = await db.inviteToken.findUnique({
    where: { token: enrollmentToken },
    include: { customer: true },
  });
  if (!invite) return NextResponse.json({ error: 'Invalid enrollment token' }, { status: 404 });

  const agentKey = randomId(32);
  const agent = await db.desktopAgent.create({
    data: {
      customerId: invite.customerId,
      hostname,
      osName,
      arch,
      agentKeyHash: sha256(agentKey),
      unattended: unattended || invite.permanent,
      status: 'OFFLINE',
    },
  });

  await audit({
    customerId: invite.customerId,
    action: 'agent.enrolled',
    targetType: 'DesktopAgent',
    targetId: agent.id,
    payload: { hostname, osName, unattended: agent.unattended },
    ip: req.headers.get('x-forwarded-for') ?? undefined,
  });

  return NextResponse.json({ agentId: agent.id, agentKey });
}
