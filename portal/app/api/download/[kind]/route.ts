// /api/download/win | mac | linux
// Mints a fresh enrollment token for the signed-in customer, then redirects
// to the matching installer on GitHub Releases. The customer runs the
// installer, which pulls its baked-in token from install-config.json (which
// the installer wrote at install time using /TOKEN=…).
//
// For Windows, we hand the browser back an install helper via a small
// shell/batch script that runs the EXE with /S /TOKEN=… /PORTAL=… so the
// customer never has to type the token. For mac/linux we return the raw
// installer URL and show them the one-liner to paste.

import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { randomId, readableKey } from '@/lib/ids';
import { audit } from '@/lib/audit';

const OWNER = process.env.AGENT_RELEASES_OWNER || '';
const REPO = process.env.AGENT_RELEASES_REPO || '';
const LATEST_TAG = process.env.AGENT_RELEASES_LATEST_TAG || 'latest';

export async function GET(req: Request, { params }: { params: Promise<{ kind: string }> }) {
  const user = await requireUser();
  if (!user.customerId) return NextResponse.json({ error: 'No tenant' }, { status: 400 });
  const { kind } = await params;

  // Issue a fresh enrollment token good for a few hours.
  const token = randomId(24);
  const oneTimeKey = readableKey(4, 4);
  await db.inviteToken.create({
    data: {
      token,
      oneTimeKey,
      customerId: user.customerId,
      createdById: user.id,
      permanent: false,
      expiresAt: new Date(Date.now() + 6 * 3600_000),
    },
  });

  await audit({
    userId: user.id,
    customerId: user.customerId,
    action: 'agent.download.requested',
    payload: { kind },
  });

  const portalBase = process.env.NEXT_PUBLIC_PORTAL_URL ?? new URL(req.url).origin;

  const assetName =
    kind === 'win' ? 'CloudWorksAgent-Setup-' :
    kind === 'mac' ? 'CloudWorksAgent-' :
    kind === 'linux' ? 'CloudWorksAgent-' : null;
  if (!assetName) return NextResponse.json({ error: 'Unknown platform' }, { status: 400 });

  if (!OWNER || !REPO) {
    // CI pipeline hasn't published yet. Return a stub ZIP with instructions.
    const body = buildStubReadme(portalBase, token, kind);
    return new Response(body, {
      headers: {
        'content-type': 'text/plain',
        'content-disposition': `attachment; filename="cloudworks-agent-${kind}-installer-pending.txt"`,
      },
    });
  }

  // Build a direct GitHub Releases link. We assume a conventional naming scheme
  // produced by electron-builder (see build-agent.yml / agent/package.json).
  const extByKind: Record<string, string> = { win: 'exe', mac: 'dmg', linux: 'AppImage' };
  const ext = extByKind[kind];
  const installerUrl = `https://github.com/${OWNER}/${REPO}/releases/download/${LATEST_TAG}/${assetName}${LATEST_TAG.replace(/^agent-v/, '')}.${ext}`;

  if (kind === 'win') {
    // Return a tiny Windows batch script that downloads and runs the installer
    // with the enrollment token. This saves the user from entering it manually.
    const bat = `@echo off
setlocal
set TMPDIR=%TEMP%\\cloudworks-install
if not exist "%TMPDIR%" mkdir "%TMPDIR%"
set INSTALLER=%TMPDIR%\\CloudWorksAgent-Setup.exe
echo Downloading CloudWorks Agent...
powershell -Command "Invoke-WebRequest -Uri '${installerUrl}' -OutFile '%INSTALLER%'"
echo Installing...
"%INSTALLER%" /S /TOKEN=${token} /PORTAL=${portalBase}
echo Done. The CloudWorks Agent is now running in your system tray.
`;
    return new Response(bat, {
      headers: {
        'content-type': 'application/octet-stream',
        'content-disposition': `attachment; filename="cloudworks-agent-install.bat"`,
      },
    });
  }

  // mac / linux — return a small README with the installer URL + token so the
  // customer pastes one command. Signing / notarisation makes this fine.
  const body = `CloudWorks Agent — ${kind === 'mac' ? 'macOS' : 'Linux'} installation

1. Download:
   ${installerUrl}

2. Run with your enrollment token:
   ${kind === 'mac'
     ? `open the .dmg, drag CloudWorks Agent to /Applications, then launch:
      /Applications/CloudWorks\\ Agent.app/Contents/MacOS/CloudWorks\\ Agent --token=${token} --portal=${portalBase}`
     : `chmod +x CloudWorksAgent-*.AppImage
      ./CloudWorksAgent-*.AppImage --token=${token} --portal=${portalBase}`}

This token is valid for 6 hours. Treat it like a password.
`;
  return new Response(body, {
    headers: {
      'content-type': 'text/plain',
      'content-disposition': `attachment; filename="cloudworks-agent-${kind}-install.txt"`,
    },
  });
}

function buildStubReadme(portal: string, token: string, kind: string) {
  return `CloudWorks Agent — installer coming soon

The CI pipeline that builds signed installers hasn't run yet. Once it has:

  1. Tag a release in GitHub:   git tag agent-v0.1.0 && git push --tags
  2. Wait for the Actions run to publish a Release.
  3. Set these env vars in your Vercel project:
       AGENT_RELEASES_OWNER=<github owner>
       AGENT_RELEASES_REPO=<github repo>
       AGENT_RELEASES_LATEST_TAG=agent-v0.1.0

Your enrollment token (valid 6 hours):   ${token}
Portal URL:                              ${portal}
Target platform:                         ${kind}

Once the installer is available, re-download from the portal.
`;
}
