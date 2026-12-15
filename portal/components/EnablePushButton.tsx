'use client';
import { useEffect, useState } from 'react';

function urlB64ToUint8(base64: string) {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export function EnablePushButton() {
  const [state, setState] = useState<'unsupported' | 'granted' | 'default' | 'denied'>('default');

  useEffect(() => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      setState('unsupported');
      return;
    }
    setState(Notification.permission as typeof state);
  }, []);

  if (state === 'unsupported') {
    return <div className="text-xs text-slate-500">Push notifications not supported in this browser.</div>;
  }
  if (state === 'granted') {
    return <div className="text-xs text-emerald-600">Browser notifications enabled.</div>;
  }
  if (state === 'denied') {
    return <div className="text-xs text-rose-600">Notifications blocked in browser settings.</div>;
  }

  async function enable() {
    const perm = await Notification.requestPermission();
    setState(perm as typeof state);
    if (perm !== 'granted') return;
    const reg = await navigator.serviceWorker.register('/sw.js');
    const vapid = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!vapid) return;
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlB64ToUint8(vapid),
    });
    await fetch('/api/push/subscribe', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(sub.toJSON()),
    });
  }

  return <button className="btn-secondary" onClick={enable}>Enable desktop alerts</button>;
}
