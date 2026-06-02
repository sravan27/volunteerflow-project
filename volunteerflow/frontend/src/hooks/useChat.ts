/**
 * useChat — manages a Socket.IO connection to the real-time chat server.
 *
 * Usage:
 *   const chat = useChat({ roomId, token });
 *
 * token:
 *   Admin users  → short-lived token from GET /api/chat/token
 *   Volunteers   → short-lived token from GET /api/portal/chat/token
 */

import { useEffect, useRef, useState, useCallback } from 'react';
import { io, Socket } from 'socket.io-client';

export interface ChatMessage {
  id:           string;
  roomId:       string;
  senderId:     string;
  senderName:   string;
  senderRole:   'volunteer' | 'admin' | 'staff';
  /** Sender profile picture (data URI for staff, signed URL for volunteers). Realtime only. */
  senderAvatar?: string;
  content:      string;
  createdAt:    string;
}

export interface TypingUser {
  userId: string;
  name:   string;
}

interface UseChatOptions {
  /** The chat room ID to join. Leave undefined to skip connecting. */
  roomId:     string | undefined;
  /** JWT token for socket auth (admin or volunteer chat token). */
  token:      string | null | undefined;
}

interface UseChatReturn {
  messages:       ChatMessage[];
  /** Map of senderId → profile picture src. Used to render avatars in bubbles. */
  senderAvatars:  Record<string, string>;
  typingUsers:    TypingUser[];
  connected:      boolean;
  error:          string | null;
  sendMessage:    (content: string) => void;
  sendTyping:     (isTyping: boolean) => void;
  deleteMessage:  (msgId: string) => void;
  loadMore:       () => Promise<void>;
  hasMore:        boolean;
  loadingMore:    boolean;
}

import { apiBase } from '@/lib/apiBase';

// WebSockets can't go through the Next.js rewrite proxy — connect directly to the backend origin.
const SOCKET_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001').replace(/\/api\/?$/, '').replace(/\/$/, '');

const API_BASE = apiBase;

/** Decode JWT payload (no verification — client side only). */
function jwtRole(token: string): string {
  try {
    return JSON.parse(atob(token.split('.')[1])).role ?? '';
  } catch {
    return '';
  }
}

/**
 * Normalize a raw message row from the REST API.
 * The DB returns snake_case column names; Socket.IO emits camelCase.
 * This handles both so history and real-time messages are consistent.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function normalizeMessage(m: any): ChatMessage {
  return {
    id:           m.id         ?? '',
    roomId:       m.roomId     ?? m.room_id    ?? '',
    senderId:     m.senderId   ?? m.sender_id  ?? '',
    senderName:   m.senderName ?? m.sender_name ?? '',
    senderRole:   m.senderRole ?? m.sender_role ?? 'volunteer',
    senderAvatar: m.senderAvatar ?? m.sender_avatar ?? undefined,
    content:      m.content    ?? '',
    createdAt:    m.createdAt  ?? m.created_at ?? '',
  };
}

export function useChat({ roomId, token }: UseChatOptions): UseChatReturn {
  const socketRef  = useRef<Socket | null>(null);
  const [messages, setMessages]         = useState<ChatMessage[]>([]);
  const [senderAvatars, setSenderAvatars] = useState<Record<string, string>>({});
  const [typingUsers, setTypingUsers]   = useState<TypingUser[]>([]);
  const [connected, setConnected]       = useState(false);
  const [error, setError]               = useState<string | null>(null);
  const [hasMore, setHasMore]           = useState(false);
  const [loadingMore, setLoadingMore]   = useState(false);
  // cursor for pagination (ISO timestamp of oldest loaded message)
  const cursorRef = useRef<string | null>(null);

  // Reset when room changes
  useEffect(() => {
    setMessages([]);
    setSenderAvatars({});
    setHasMore(false);
    cursorRef.current = null;
  }, [roomId]);

  // Load initial message history from REST + create Socket.IO connection
  useEffect(() => {
    if (!roomId || !token) return;

    let cancelled = false;
    const prefix = jwtRole(token) === 'volunteer' ? '/portal/chat' : '/chat';

    // Fetch recent history before the socket connects
    setLoadingMore(true);
    fetch(`${API_BASE}${prefix}/rooms/${roomId}/messages`, {
      headers: { Authorization: `Bearer ${token}` },
      credentials: 'include',
    })
      .then(r => r.ok ? r.json() : null)
      .then(json => {
        if (cancelled) return;
        const msgs: ChatMessage[] = (json?.data?.messages ?? []).map(normalizeMessage);
        setMessages(msgs);
        const avatars = json?.data?.senderAvatars ?? {};
        if (avatars && typeof avatars === 'object') setSenderAvatars((prev) => ({ ...prev, ...avatars }));
        setHasMore(json?.data?.hasMore ?? false);
        if (msgs.length > 0) cursorRef.current = msgs[0].createdAt;
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoadingMore(false); });

    // Create socket
    const socket = io(SOCKET_URL, {
      auth:       { token },
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 5,
      reconnectionDelay:    2000,
    });
    socketRef.current = socket;

    const joinRoom = () => socket.emit('chat:join', { roomId });

    socket.on('connect',       () => { setConnected(true); setError(null); joinRoom(); });
    socket.on('disconnect',    () => setConnected(false));
    socket.on('connect_error', (err) => {
      console.error('[chat] connection error:', err.message);
      setConnected(false);
    });

    // Re-join on reconnect (connect fires again after reconnection)
    if (socket.connected) joinRoom();

    socket.on('chat:message', (msg: ChatMessage) => {
      if (cancelled) return;
      // Remember the sender's avatar so their other (history) bubbles can use it too.
      if (msg.senderAvatar && msg.senderId) {
        setSenderAvatars((prev) => prev[msg.senderId] === msg.senderAvatar ? prev : { ...prev, [msg.senderId]: msg.senderAvatar! });
      }
      setMessages((prev) => {
        // Deduplicate: ignore if already present (e.g. arrived via REST initial load)
        if (prev.some(m => m.id === msg.id)) return prev;
        return [...prev, msg];
      });
    });

    socket.on('chat:delete', ({ msgId }: { msgId: string }) => {
      if (cancelled) return;
      setMessages((prev) => prev.filter((m) => m.id !== msgId));
    });

    socket.on('chat:typing', (payload: { userId: string; name: string; isTyping: boolean }) => {
      if (cancelled) return;
      setTypingUsers((prev) => {
        if (payload.isTyping) {
          const exists = prev.find((u) => u.userId === payload.userId);
          return exists ? prev : [...prev, { userId: payload.userId, name: payload.name }];
        }
        return prev.filter((u) => u.userId !== payload.userId);
      });
    });

    socket.on('chat:error', ({ message }: { message: string }) => {
      if (cancelled) return;
      setError(message);
      // Auto-clear after 5 seconds
      setTimeout(() => { if (!cancelled) setError(null); }, 5000);
    });

    return () => {
      cancelled = true;
      socket.emit('chat:leave', { roomId });
      socket.disconnect();
      socketRef.current = null;
      setConnected(false);
      setTypingUsers([]);
    };
  }, [roomId, token]); // reconnect whenever room or token changes

  const sendMessage = useCallback((content: string) => {
    socketRef.current?.emit('chat:message', { roomId, content });
  }, [roomId]);

  const sendTyping = useCallback((isTyping: boolean) => {
    socketRef.current?.emit('chat:typing', { roomId, isTyping });
  }, [roomId]);

  const deleteMessage = useCallback((msgId: string) => {
    socketRef.current?.emit('chat:delete', { roomId, msgId });
  }, [roomId]);

  /** Load older messages (pagination). Uses the REST endpoint with cursor. */
  const loadMore = useCallback(async () => {
    if (!roomId || !token || loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const params = cursorRef.current ? `?before=${encodeURIComponent(cursorRef.current)}` : '';
      const prefix = jwtRole(token) === 'volunteer' ? '/portal/chat' : '/chat';
      const res = await fetch(`${API_BASE}${prefix}/rooms/${roomId}/messages${params}`, {
        headers: { Authorization: `Bearer ${token}` },
        credentials: 'include',
      });
      if (!res.ok) return;
      const json = await res.json();
      const older: ChatMessage[] = (json?.data?.messages ?? []).map(normalizeMessage);
      const avatars = json?.data?.senderAvatars ?? {};
      if (avatars && typeof avatars === 'object') setSenderAvatars((prev) => ({ ...prev, ...avatars }));
      setHasMore(json?.data?.hasMore ?? false);
      if (older.length > 0) {
        cursorRef.current = older[0].createdAt;
        setMessages((prev) => [...older, ...prev]);
      }
    } catch { /* ignore load-more errors */ }
    finally  { setLoadingMore(false); }
  }, [roomId, token, loadingMore, hasMore]);

  return { messages, senderAvatars, typingUsers, connected, error, sendMessage, sendTyping, deleteMessage, loadMore, hasMore, loadingMore };
}
