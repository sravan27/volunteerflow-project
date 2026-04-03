/**
 * useChat — manages a Socket.IO connection to the real-time chat server.
 *
 * Usage:
 *   const chat = useChat({ roomId, token });
 *
 * token:
 *   Admin users  → short-lived token from GET /api/chat/token
 *   Volunteers   → vp_token from sessionStorage
 */

import { useEffect, useRef, useState, useCallback } from 'react';
import { io, Socket } from 'socket.io-client';

export interface ChatMessage {
  id:         string;
  roomId:     string;
  senderId:   string;
  senderName: string;
  senderRole: 'volunteer' | 'admin' | 'staff';
  content:    string;
  createdAt:  string;
}

export interface TypingUser {
  userId: string;
  name:   string;
}

interface UseChatOptions {
  /** The chat room ID to join. Leave undefined to skip connecting. */
  roomId:     string | undefined;
  /** JWT token for socket auth (admin chat-token or volunteer vp_token). */
  token:      string | null | undefined;
  /** Initial messages loaded from REST API (older history). */
  initialMessages?: ChatMessage[];
}

interface UseChatReturn {
  messages:       ChatMessage[];
  typingUsers:    TypingUser[];
  connected:      boolean;
  sendMessage:    (content: string) => void;
  sendTyping:     (isTyping: boolean) => void;
  deleteMessage:  (msgId: string) => void;
  loadMore:       () => Promise<void>;
  hasMore:        boolean;
  loadingMore:    boolean;
}

// Derive the base WebSocket URL from the API URL env var
const SOCKET_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api')
  .replace(/\/api\/?$/, '');

const API_BASE = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api').replace(/\/$/, '');

export function useChat({ roomId, token, initialMessages = [] }: UseChatOptions): UseChatReturn {
  const socketRef  = useRef<Socket | null>(null);
  const [messages, setMessages]     = useState<ChatMessage[]>(initialMessages);
  const [typingUsers, setTypingUsers] = useState<TypingUser[]>([]);
  const [connected, setConnected]   = useState(false);
  const [hasMore, setHasMore]       = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  // cursor for pagination (ISO timestamp of oldest loaded message)
  const cursorRef = useRef<string | null>(null);

  useEffect(() => {
    setMessages(initialMessages);
    if (initialMessages.length > 0) {
      cursorRef.current = initialMessages[0].createdAt;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId]);

  useEffect(() => {
    if (!roomId || !token) return;

    // Create or reuse socket
    const socket = io(SOCKET_URL, {
      auth:       { token },
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 5,
      reconnectionDelay:    2000,
    });
    socketRef.current = socket;

    socket.on('connect',       () => setConnected(true));
    socket.on('disconnect',    () => setConnected(false));
    socket.on('connect_error', (err) => {
      console.error('[chat] connection error:', err.message);
      setConnected(false);
    });

    // Join the room after connecting
    socket.on('connect', () => {
      socket.emit('chat:join', { roomId });
    });
    // Also join immediately if already connected (re-mount)
    if (socket.connected) {
      socket.emit('chat:join', { roomId });
    }

    socket.on('chat:message', (msg: ChatMessage) => {
      setMessages((prev) => [...prev, msg]);
    });

    socket.on('chat:delete', ({ msgId }: { msgId: string }) => {
      setMessages((prev) => prev.filter((m) => m.id !== msgId));
    });

    socket.on('chat:typing', (payload: { userId: string; name: string; isTyping: boolean }) => {
      setTypingUsers((prev) => {
        if (payload.isTyping) {
          const exists = prev.find((u) => u.userId === payload.userId);
          return exists ? prev : [...prev, { userId: payload.userId, name: payload.name }];
        }
        return prev.filter((u) => u.userId !== payload.userId);
      });
    });

    return () => {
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
      // Determine endpoint prefix (volunteer vs admin)
      const isVolunteer = token && (() => {
        try {
          const payload = JSON.parse(atob(token.split('.')[1]));
          return payload.role === 'volunteer';
        } catch { return false; }
      })();
      const prefix = isVolunteer ? '/portal/chat' : '/chat';
      const res = await fetch(`${API_BASE}${prefix}/rooms/${roomId}/messages${params}`, {
        headers: { Authorization: `Bearer ${token}` },
        credentials: 'include',
      });
      if (!res.ok) return;
      const json = await res.json();
      const older: ChatMessage[] = json?.data?.messages ?? [];
      setHasMore(json?.data?.hasMore ?? false);
      if (older.length > 0) {
        cursorRef.current = older[0].createdAt;
        setMessages((prev) => [...older, ...prev]);
      }
    } catch { /* ignore load-more errors */ }
    finally  { setLoadingMore(false); }
  }, [roomId, token, loadingMore, hasMore]);

  return { messages, typingUsers, connected, sendMessage, sendTyping, deleteMessage, loadMore, hasMore, loadingMore };
}
