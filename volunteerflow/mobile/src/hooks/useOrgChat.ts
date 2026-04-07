// src/hooks/useOrgChat.ts
import { useEffect, useRef, useState, useCallback } from 'react';
import { io, Socket } from 'socket.io-client';
import * as SecureStore from 'expo-secure-store';
import { mobileFetcher } from '@/lib/fetcher';

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  body: string;
  createdAt: string;
}

const BASE_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3001/api').replace(/\/api$/, '');

export function useOrgChat() {
  const [roomId, setRoomId] = useState<string | null>(null);
  const [isArchived, setIsArchived] = useState(false);
  const [chatEnabled, setChatEnabled] = useState<boolean | null>(null); // null = loading
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [connected, setConnected] = useState(false);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    mobileFetcher.get<{ room: { id: string; is_active: boolean } }>('/portal/chat/org')
      .then(r => {
        setChatEnabled(true);
        setRoomId(r?.room?.id ?? null);
        setIsArchived(r?.room?.is_active === false);
      })
      .catch(() => setChatEnabled(false));
  }, []);

  useEffect(() => {
    if (!roomId) return;
    let active = true;

    (async () => {
      const token = await SecureStore.getItemAsync('vf_token');
      if (!active) return;
      const socket = io(BASE_URL, { auth: { token }, transports: ['websocket'] });
      if (!active) {
        socket.disconnect();
        return;
      }
      socketRef.current = socket;

      socket.on('connect', () => { if (active) setConnected(true); });
      socket.on('disconnect', () => { if (active) setConnected(false); });
      socket.on('message', (msg: ChatMessage) => {
        if (active) setMessages(prev => [msg, ...prev]);
      });

      socket.emit('join', { roomId });
    })();

    return () => {
      active = false;
      socketRef.current?.disconnect();
      socketRef.current = null;
      setConnected(false);
    };
  }, [roomId]);

  const sendMessage = useCallback((body: string) => {
    if (!socketRef.current || !connected || !roomId || !body.trim()) return;
    socketRef.current.emit('message', { roomId, body: body.trim() });
  }, [roomId, connected]);

  return { chatEnabled, roomId, isArchived, messages, connected, sendMessage };
}
