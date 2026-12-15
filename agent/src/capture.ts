// Screen capture helper. Electron's main process doesn't expose
// getDisplayMedia directly — the clean way is to open a hidden renderer
// window that captures via `navigator.mediaDevices.getDisplayMedia` (or
// `getUserMedia` with chromeMediaSource:desktop), then establishes an
// RTCPeerConnection *loopback* back to the main process over
// @roamhq/wrtc. For brevity in this scaffold, we use the simpler
// chromeMediaSource approach and build a MediaStream in the renderer,
// handing off its track to the WebRTC peer with `pc.addTrack`.
//
// The hidden window is implemented in `capture-window.html` and exchanges
// SDP with the main process over IPC. See docs/remote-architecture.md for
// the end-to-end flow.
export function captureHint() {
  return 'screen capture runs in a hidden renderer; see capture-window.html';
}
