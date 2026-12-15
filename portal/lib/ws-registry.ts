// Thin TS shim over the plain-JS registry in ws-handlers.js so Next.js
// route handlers can broadcast to live sockets held by the custom server.
// Importing the JS module (not a separate copy) is what lets a REST route
// and a WS handler share the SAME in-memory connection map at runtime.

// eslint-disable-next-line @typescript-eslint/no-require-imports
const wsh = require('./ws-handlers.js') as {
  broadcastToChannel: (channel: string, payload: unknown, exceptConnId?: string) => number;
  sendToUser: (userId: string, payload: unknown) => number;
};

export const broadcastToChannel = wsh.broadcastToChannel;
export const sendToUser = wsh.sendToUser;

// Kept as a no-op for any legacy import sites: the custom server now owns
// connection lifecycle, so routes can't register/subscribe directly.
export function subscribe(_connId: string, _channel: string) { /* no-op */ }
export function unsubscribe(_connId: string, _channel: string) { /* no-op */ }
export function register() { /* no-op */ }
export function unregister() { /* no-op */ }
