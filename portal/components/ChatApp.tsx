'use client';
import { useEffect, useRef, useState, useCallback } from 'react';
import { cn } from '@/lib/cn';

interface ChatUser { id: string; displayName: string; role: string }
interface ChatRoom {
  id: string;
  kind: string;
  name: string | null;
  customerId: string | null;
  members: ChatUser[];
  lastMessage: { body: string; createdAt: string } | null;
  lastReadAt: string | null;
}
interface ChatMessage {
  id: string;
  body: string;
  senderId: string;
  sender?: ChatUser;
  createdAt: string;
}

export function ChatApp({ me }: { me: { id: string; displayName: string; role: string } }) {
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [typingUsers, setTypingUsers] = useState<Record<string, number>>({});
  const [ready, setReady] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);

  // Load rooms
  useEffect(() => {
    fetch('/api/chat/rooms').then((r) => r.json()).then((d) => {
      setRooms(d.rooms);
      if (d.rooms[0] && !activeId) setActiveId(d.rooms[0].id);
    });
  }, [activeId]);

  // Open WebSocket
  useEffect(() => {
    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${window.location.host}/api/ws`);
    wsRef.current = ws;
    ws.onopen = () => setReady(true);
    ws.onclose = () => setReady(false);
    ws.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      if (msg.type === 'chat.message') {
        if (msg.roomId === activeId) {
          setMessages((m) => [...m, msg]);
        }
        setRooms((rs) =>
          rs.map((r) =>
            r.id === msg.roomId
              ? { ...r, lastMessage: { body: msg.body, createdAt: msg.createdAt } }
              : r,
          ),
        );
      } else if (msg.type === 'chat.typing') {
        setTypingUsers((t) => ({ ...t, [msg.userId]: Date.now() + 3000 }));
      }
    };
    return () => ws.close();
  }, [activeId]);

  // Load messages + subscribe on room change
  useEffect(() => {
    if (!activeId) return;
    fetch(`/api/chat/rooms/${activeId}/messages`)
      .then((r) => r.json())
      .then((d) => setMessages(d.messages));

    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'chat.subscribe', roomId: activeId }));
    } else if (ws) {
      ws.addEventListener('open', () => {
        ws.send(JSON.stringify({ type: 'chat.subscribe', roomId: activeId }));
      }, { once: true });
    }
  }, [activeId]);

  // Clean up stale typing indicators
  useEffect(() => {
    const t = setInterval(() => {
      setTypingUsers((cur) => {
        const now = Date.now();
        const next: Record<string, number> = {};
        for (const [k, v] of Object.entries(cur)) if (v > now) next[k] = v;
        return next;
      });
    }, 1000);
    return () => clearInterval(t);
  }, []);

  const send = useCallback((body: string) => {
    if (!activeId || !body.trim()) return;
    wsRef.current?.send(JSON.stringify({ type: 'chat.send', roomId: activeId, body }));
  }, [activeId]);

  const typing = useCallback(() => {
    if (!activeId) return;
    wsRef.current?.send(JSON.stringify({ type: 'chat.typing', roomId: activeId }));
  }, [activeId]);

  const activeRoom = rooms.find((r) => r.id === activeId);

  return (
    <div className="flex h-full min-h-0">
      <aside className="w-72 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="text-sm font-semibold">Conversations</div>
          <div className={cn('text-xs flex items-center gap-1', ready ? 'text-emerald-600' : 'text-slate-400')}>
            <span className={cn('w-1.5 h-1.5 rounded-full', ready ? 'bg-emerald-500' : 'bg-slate-400')} />
            {ready ? 'Live' : 'Connecting…'}
          </div>
        </div>
        <div className="flex-1 overflow-y-auto">
          {rooms.length === 0 && (
            <div className="p-4 text-xs text-slate-500">No conversations yet.</div>
          )}
          {rooms.map((r) => (
            <button
              key={r.id}
              onClick={() => setActiveId(r.id)}
              className={cn(
                'w-full text-left px-4 py-3 border-b border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60',
                activeId === r.id && 'bg-brand-50 dark:bg-brand-950/40',
              )}
            >
              <div className="text-sm font-medium truncate">
                {r.name ?? r.members.filter((m) => m.id !== me.id).map((m) => m.displayName).join(', ') || 'Note to self'}
              </div>
              {r.lastMessage && (
                <div className="text-xs text-slate-500 truncate mt-0.5">{r.lastMessage.body}</div>
              )}
            </button>
          ))}
        </div>
      </aside>
      <section className="flex-1 min-w-0 flex flex-col bg-slate-50 dark:bg-slate-950">
        {!activeRoom ? (
          <div className="flex-1 grid place-items-center text-sm text-slate-500">
            Pick a conversation to start chatting.
          </div>
        ) : (
          <>
            <div className="h-14 shrink-0 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-5 flex items-center">
              <div>
                <div className="text-sm font-semibold">
                  {activeRoom.name ?? activeRoom.members.filter((m) => m.id !== me.id).map((m) => m.displayName).join(', ')}
                </div>
                <div className="text-xs text-slate-500">{activeRoom.members.length} members</div>
              </div>
            </div>
            <MessageList messages={messages} meId={me.id} />
            <TypingLine
              users={Object.keys(typingUsers).filter((u) => u !== me.id).map((id) => activeRoom.members.find((m) => m.id === id)?.displayName ?? '').filter(Boolean)}
            />
            <Composer onSend={send} onTyping={typing} />
          </>
        )}
      </section>
    </div>
  );
}

function MessageList({ messages, meId }: { messages: ChatMessage[]; meId: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollTo({ top: ref.current.scrollHeight });
  }, [messages.length]);
  return (
    <div ref={ref} className="flex-1 overflow-y-auto p-5 space-y-3">
      {messages.map((m) => {
        const mine = m.senderId === meId;
        return (
          <div key={m.id} className={cn('flex', mine && 'justify-end')}>
            <div className={cn(
              'max-w-[70%] rounded-2xl px-4 py-2 text-sm whitespace-pre-wrap',
              mine ? 'bg-brand-600 text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800',
            )}>
              {!mine && m.sender && (
                <div className="text-[10px] uppercase tracking-wider opacity-70 mb-0.5">
                  {m.sender.displayName}
                </div>
              )}
              <div>{m.body}</div>
              <div className={cn('text-[10px] mt-1 opacity-60', mine ? 'text-white' : '')}>
                {new Date(m.createdAt).toLocaleTimeString()}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function TypingLine({ users }: { users: string[] }) {
  if (users.length === 0) return <div className="h-5" />;
  return (
    <div className="h-5 px-5 text-xs text-slate-500 italic">
      {users.join(', ')} {users.length === 1 ? 'is' : 'are'} typing…
    </div>
  );
}

function Composer({ onSend, onTyping }: { onSend: (body: string) => void; onTyping: () => void }) {
  const [v, setV] = useState('');
  const lastTypeRef = useRef(0);
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!v.trim()) return;
    onSend(v);
    setV('');
  }
  return (
    <form onSubmit={submit} className="p-4 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex gap-2">
      <input
        className="input flex-1"
        value={v}
        placeholder="Type a message…"
        onChange={(e) => {
          setV(e.target.value);
          const now = Date.now();
          if (now - lastTypeRef.current > 1500) {
            onTyping();
            lastTypeRef.current = now;
          }
        }}
      />
      <button className="btn-primary" type="submit">Send</button>
    </form>
  );
}
