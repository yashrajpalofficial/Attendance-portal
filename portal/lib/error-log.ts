// Small in-memory ring buffer of recent server-side errors.
// Exposed via /api/health so the user can diagnose from the browser
// without cracking open the host's log stream.
// Nothing sensitive goes in — only short labels + the error message.

interface Entry { at: string; where: string; msg: string }
const BUF: Entry[] = [];
const MAX = 20;

export function logError(where: string, err: unknown): void {
  const msg = err instanceof Error ? err.message : String(err);
  BUF.push({ at: new Date().toISOString(), where, msg });
  if (BUF.length > MAX) BUF.shift();
  console.error(`[${where}]`, err);
}

export function recentErrors(): Entry[] {
  return [...BUF];
}
