import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAdmin } from '@/lib/auth';
import { sendMail, mailConfigured } from '@/lib/mail';

const Body = z.object({
  to: z.string().min(1).max(100), // GitHub login
  subject: z.string().min(1).max(200).default('CloudWorks test email'),
});

export async function POST(req: Request) {
  await requireAdmin();
  if (!(await mailConfigured())) {
    return NextResponse.json({
      ok: false,
      error: 'Mail transport not configured. Set GITHUB_MAIL_REPO and GITHUB_MAIL_TOKEN in your server env.',
    }, { status: 400 });
  }
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });

  const result = await sendMail({
    to: [parsed.data.to],
    subject: parsed.data.subject,
    labels: ['test'],
    body: [
      'This is a test email from CloudWorks Support Portal.',
      '',
      'If you received this, your GitHub-Issues mail transport is working.',
      'You will need to be a member or outside collaborator of the mailer',
      'repo for GitHub to send notification emails to you.',
    ].join('\n'),
  });

  // Never echo back the token or repo in the response. Issue URL is public info from GitHub's response.
  return NextResponse.json({
    ok: result.ok,
    issueNumber: result.issueNumber,
    issueUrl: result.issueUrl,
    error: result.error ? 'send_failed' : undefined,
  });
}
