// Capture renderer.
//
// Runs inside a hidden BrowserWindow. Owns one RTCPeerConnection per
// active remote-support session. Chrome inside Electron has native
// WebRTC; we use getUserMedia with chromeMediaSource=desktop (with a
// source id the main process gave us via desktopCapturer).
//
// IPC messages from main:
//   rtc:start   { sessionId, sourceId, iceServers, kind, maxFps, maxWidth }
//   rtc:signal  { sessionId, data }       // SDP answer, or ICE from browser
//   rtc:end     { sessionId }
//   rtc:pause   { sessionId, paused }
//
// IPC messages to main:
//   rtc:ready   { sessionId }             // consent accepted, peer live
//   rtc:signal  { sessionId, data }       // our SDP offer / ICE
//   rtc:closed  { sessionId, reason }
//   rtc:control { sessionId, event }      // user-input events from the browser's data channel
//   rtc:stats   { sessionId, fps, kbps, framesSent }
//   rtc:diag    { msg }

/* global cw */
const diag = document.getElementById('diag');
function say(m) {
  diag.textContent = `cw-capture: ${m}`;
  try { cw.diag(m); } catch {}
}

/** @type {Map<string, {pc: RTCPeerConnection, stream: MediaStream, control: RTCDataChannel|null, statsTimer: number|null }>} */
const sessions = new Map();

cw.onStart(async (opts) => {
  const { sessionId, sourceId, iceServers, kind, maxFps, maxWidth } = opts;
  say(`start session ${sessionId.slice(0, 8)} src=${sourceId.slice(0, 20)}`);
  try {
    // Chromium's non-standard constraints for desktop capture.
    const constraints = {
      audio: false,
      video: {
        mandatory: {
          chromeMediaSource: 'desktop',
          chromeMediaSourceId: sourceId,
          minFrameRate: 5,
          maxFrameRate: maxFps || 30,
          maxWidth: maxWidth || 1920,
          maxHeight: Math.round((maxWidth || 1920) * 9 / 16),
        },
      },
    };
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    const video = document.getElementById('src');
    video.srcObject = stream;

    const pc = new RTCPeerConnection({ iceServers });
    for (const track of stream.getTracks()) pc.addTrack(track, stream);

    // Open the control channel ourselves so we always know its label.
    const control = pc.createDataChannel('control', { ordered: true });
    control.binaryType = 'arraybuffer';
    control.onmessage = (e) => {
      try {
        const ev = typeof e.data === 'string' ? JSON.parse(e.data) : null;
        if (ev) cw.sendControl(sessionId, ev);
      } catch {}
    };

    pc.onicecandidate = (e) => {
      if (e.candidate) cw.sendSignal(sessionId, { candidate: e.candidate.toJSON() });
    };
    pc.oniceconnectionstatechange = () => {
      say(`ice ${pc.iceConnectionState}`);
      if (pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'closed') {
        cleanup(sessionId, `ice:${pc.iceConnectionState}`);
      }
    };

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    cw.sendSignal(sessionId, { sdp: offer });

    const statsTimer = setInterval(async () => {
      const report = await pc.getStats();
      let fps = 0, kbps = 0, frames = 0;
      report.forEach((r) => {
        if (r.type === 'outbound-rtp' && r.kind === 'video') {
          fps = r.framesPerSecond ?? 0;
          frames = r.framesSent ?? 0;
          const bytes = r.bytesSent ?? 0;
          kbps = Math.round((bytes * 8) / 1024);
        }
      });
      cw.sendStats(sessionId, { fps, kbps, framesSent: frames });
    }, 2000);

    sessions.set(sessionId, { pc, stream, control, statsTimer });
    cw.ready(sessionId);
    say(`ready ${sessionId.slice(0, 8)}`);
  } catch (err) {
    say(`start failed: ${err && err.message ? err.message : err}`);
    cw.closed(sessionId, 'capture_failed');
  }
});

cw.onSignal(async ({ sessionId, data }) => {
  const s = sessions.get(sessionId);
  if (!s) return;
  try {
    if (data.sdp) {
      await s.pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
      if (data.sdp.type === 'offer') {
        const ans = await s.pc.createAnswer();
        await s.pc.setLocalDescription(ans);
        cw.sendSignal(sessionId, { sdp: ans });
      }
    } else if (data.candidate) {
      await s.pc.addIceCandidate(new RTCIceCandidate(data.candidate));
    }
  } catch (err) {
    say(`signal error: ${err && err.message ? err.message : err}`);
  }
});

cw.onEnd(({ sessionId }) => cleanup(sessionId, 'ended_by_server'));

cw.onPause(({ sessionId, paused }) => {
  const s = sessions.get(sessionId);
  if (!s) return;
  for (const t of s.stream.getTracks()) t.enabled = !paused;
});

function cleanup(sessionId, reason) {
  const s = sessions.get(sessionId);
  if (!s) return;
  if (s.statsTimer) clearInterval(s.statsTimer);
  try { s.control?.close(); } catch {}
  try { s.stream.getTracks().forEach((t) => t.stop()); } catch {}
  try { s.pc.close(); } catch {}
  sessions.delete(sessionId);
  cw.closed(sessionId, reason);
  say(`closed ${sessionId.slice(0, 8)} (${reason})`);
}
