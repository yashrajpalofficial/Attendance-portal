'use client';
import { useEffect, useRef, useState } from 'react';

export function RemoteViewer({
  sessionId,
  canControl,
  iceServers,
}: {
  sessionId: string;
  canControl: boolean;
  iceServers: RTCIceServer[];
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState('Connecting to agent…');
  const [stats, setStats] = useState<{ fps: number; kbps: number } | null>(null);

  useEffect(() => {
    const pc = new RTCPeerConnection({ iceServers });
    let ctrlChan: RTCDataChannel | null = null;

    pc.ontrack = (ev) => {
      if (videoRef.current && ev.streams[0]) {
        videoRef.current.srcObject = ev.streams[0];
        setStatus('Streaming');
      }
    };

    pc.ondatachannel = (ev) => {
      // Agent opens a datachannel for control messages / shared clipboard / file transfer.
      if (ev.channel.label === 'control') ctrlChan = ev.channel;
    };

    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${window.location.host}/api/ws`);
    let ready = false;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'rtc.subscribe', sessionId }));
      ready = true;
    };

    ws.onmessage = async (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.type === 'rtc.signal' && msg.sessionId === sessionId) {
        const data = msg.data as { sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit };
        if (data.sdp) {
          await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
          if (data.sdp.type === 'offer') {
            const ans = await pc.createAnswer();
            await pc.setLocalDescription(ans);
            ws.send(JSON.stringify({
              type: 'rtc.signal', sessionId, data: { sdp: ans },
            }));
          }
        } else if (data.candidate) {
          await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
        }
      } else if (msg.type === 'rtc.ready') {
        setStatus('Agent ready');
      } else if (msg.type === 'rtc.rejected') {
        setStatus('Rejected by customer');
      } else if (msg.type === 'rtc.end') {
        setStatus('Session ended');
        pc.close();
      }
    };

    pc.onicecandidate = (ev) => {
      if (ev.candidate && ready) {
        ws.send(JSON.stringify({
          type: 'rtc.signal', sessionId, data: { candidate: ev.candidate.toJSON() },
        }));
      }
    };

    // Stats polling (lightweight)
    const statsTimer = setInterval(async () => {
      const report = await pc.getStats();
      let fps = 0, kbps = 0;
      report.forEach((r) => {
        if (r.type === 'inbound-rtp' && r.kind === 'video') {
          fps = (r as unknown as { framesPerSecond?: number }).framesPerSecond ?? 0;
          const bytes = (r as unknown as { bytesReceived?: number }).bytesReceived ?? 0;
          kbps = Math.round((bytes * 8) / 1024);
        }
      });
      setStats({ fps, kbps });
    }, 2000);

    // Control events
    function sendCtrl(ev: unknown) {
      if (!canControl || !ctrlChan || ctrlChan.readyState !== 'open') return;
      ctrlChan.send(JSON.stringify(ev));
    }
    function kd(e: KeyboardEvent) { sendCtrl({ t: 'kd', k: e.key, c: e.code, m: modMask(e) }); e.preventDefault(); }
    function ku(e: KeyboardEvent) { sendCtrl({ t: 'ku', k: e.key, c: e.code, m: modMask(e) }); e.preventDefault(); }
    function mm(e: MouseEvent) {
      const v = videoRef.current; if (!v) return;
      const r = v.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width;
      const y = (e.clientY - r.top) / r.height;
      sendCtrl({ t: 'mm', x, y });
    }
    function md(e: MouseEvent) { sendCtrl({ t: 'md', b: e.button }); e.preventDefault(); }
    function mu(e: MouseEvent) { sendCtrl({ t: 'mu', b: e.button }); e.preventDefault(); }
    function wh(e: WheelEvent) { sendCtrl({ t: 'wh', dy: e.deltaY, dx: e.deltaX }); e.preventDefault(); }

    const v = videoRef.current;
    if (v && canControl) {
      v.addEventListener('mousemove', mm);
      v.addEventListener('mousedown', md);
      v.addEventListener('mouseup', mu);
      v.addEventListener('wheel', wh, { passive: false });
      window.addEventListener('keydown', kd);
      window.addEventListener('keyup', ku);
    }

    return () => {
      clearInterval(statsTimer);
      try { pc.close(); } catch {}
      try { ws.close(); } catch {}
      if (v && canControl) {
        v.removeEventListener('mousemove', mm);
        v.removeEventListener('mousedown', md);
        v.removeEventListener('mouseup', mu);
        v.removeEventListener('wheel', wh);
        window.removeEventListener('keydown', kd);
        window.removeEventListener('keyup', ku);
      }
    };
  }, [sessionId, canControl, iceServers]);

  return (
    <div className="flex-1 bg-black grid place-items-center relative">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className="max-w-full max-h-full"
        style={{ cursor: canControl ? 'crosshair' : 'default' }}
      />
      <div className="absolute top-3 left-3 bg-black/60 text-white text-xs px-3 py-1 rounded-full">
        {status}
      </div>
      {stats && (
        <div className="absolute top-3 right-3 bg-black/60 text-white text-xs px-3 py-1 rounded-full font-mono">
          {stats.fps} fps · {stats.kbps} kbps
        </div>
      )}
    </div>
  );
}

function modMask(e: KeyboardEvent) {
  return (e.ctrlKey ? 1 : 0) | (e.shiftKey ? 2 : 0) | (e.altKey ? 4 : 0) | (e.metaKey ? 8 : 0);
}
