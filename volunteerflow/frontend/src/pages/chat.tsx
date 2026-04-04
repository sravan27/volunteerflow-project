import { useState, useEffect, useRef, useCallback } from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import Layout from '@/components/Layout';
import { api } from '@/lib/api';
import { MessageCircle, Calendar, Archive, RefreshCw } from 'lucide-react';

const ChatWindow = dynamic(() => import('@/components/chat/ChatWindow'), { ssr: false });

// ─── Types ────────────────────────────────────────────────────────────────────

interface ChatRoom {
  id: string;
  is_active: boolean;
  archive_at: string | null;
}

interface EventChatRoom extends ChatRoom {
  event_id: string;
  event_title: string;
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function ChatPage() {
  const [token,        setToken]        = useState<string | null>(null);
  const [orgRoom,      setOrgRoom]      = useState<ChatRoom | null>(null);
  const [orgEnabled,   setOrgEnabled]   = useState(false);
  const [eventRooms,   setEventRooms]   = useState<EventChatRoom[]>([]);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [loading,      setLoading]      = useState(true);
  const refreshRef     = useRef<ReturnType<typeof setInterval> | null>(null);

  const refreshToken = useCallback(async () => {
    try {
      const data = await api.get<{ token: string }>('/chat/token');
      if (data?.token) setToken(data.token);
    } catch { /* non-fatal */ }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        // Always fetch a chat token first
        const tokenData = await api.get<{ token: string }>('/chat/token');
        if (cancelled) return;
        setToken(tokenData.token ?? null);

        // Refresh token every 90 min before the 2h expiry
        if (refreshRef.current) clearInterval(refreshRef.current);
        refreshRef.current = setInterval(refreshToken, 90 * 60 * 1000);

        // Org chat room (may 403 if disabled)
        const featuresData = await api.get<{ chatEnabled: boolean }>('/settings/features');
        if (cancelled) return;
        const enabled = featuresData?.chatEnabled === true;
        setOrgEnabled(enabled);

        if (enabled) {
          const orgData = await api.get<{ room: ChatRoom }>('/chat/org');
          if (!cancelled && orgData?.room) {
            setOrgRoom(orgData.room);
            setActiveRoomId(orgData.room.id);
          }
        }

        // Event chat rooms — fetch events with chat enabled and get their rooms
        const eventsData = await api.get<{ id: string; title: string; chatEnabled?: boolean; chat_enabled?: boolean }[]>('/events?limit=100');
        if (cancelled) return;
        const chatEvents = (eventsData ?? []).filter(e => e.chatEnabled || e.chat_enabled);

        const rooms: EventChatRoom[] = [];
        await Promise.allSettled(
          chatEvents.map(async (ev) => {
            try {
              const r = await api.get<{ room: ChatRoom }>(`/chat/event/${ev.id}`);
              if (r?.room) rooms.push({ ...r.room, event_id: ev.id, event_title: ev.title });
            } catch { /* event may not have room yet */ }
          })
        );
        if (!cancelled) setEventRooms(rooms);
      } catch {
        // token fetch failed — user may not have permission
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
      if (refreshRef.current) clearInterval(refreshRef.current);
    };
  }, [refreshToken]);

  const activeRoom = activeRoomId === orgRoom?.id
    ? orgRoom
    : eventRooms.find(r => r.id === activeRoomId) ?? null;

  const activeRoomName = activeRoomId === orgRoom?.id
    ? 'Organization Chat'
    : eventRooms.find(r => r.id === activeRoomId)?.event_title ?? 'Chat';

  return (
    <Layout>
      <Head><title>Chat · VolunteerFlow</title></Head>

      <div className="flex gap-6 h-[calc(100vh-112px)]">
        {/* ── Sidebar ──────────────────────────────────────────────────────── */}
        <div className="w-64 flex-shrink-0 flex flex-col gap-2">
          <h1 className="text-lg font-bold text-neutral-900 dark:text-neutral-100 mb-1">Chat</h1>

          {loading ? (
            <div className="text-sm text-neutral-400 dark:text-neutral-500 animate-pulse py-4">Loading…</div>
          ) : (
            <>
              {/* Org chat */}
              {orgEnabled && orgRoom && (
                <button
                  onClick={() => setActiveRoomId(orgRoom.id)}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-colors ${
                    activeRoomId === orgRoom.id
                      ? 'bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300'
                      : 'hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-700 dark:text-neutral-300'
                  }`}
                >
                  <div className="w-8 h-8 rounded-lg bg-primary-100 dark:bg-primary-900/40 flex items-center justify-center flex-shrink-0">
                    <MessageCircle className="w-4 h-4 text-primary-600 dark:text-primary-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate">Organization Chat</p>
                    {!orgRoom.is_active && (
                      <p className="text-xs text-amber-500 dark:text-amber-400">Archived</p>
                    )}
                  </div>
                </button>
              )}

              {/* Event chats */}
              {eventRooms.length > 0 && (
                <>
                  <p className="text-xs font-semibold text-neutral-400 dark:text-neutral-500 uppercase tracking-wider px-1 mt-2">Event Chats</p>
                  {eventRooms.map(r => (
                    <button
                      key={r.id}
                      onClick={() => setActiveRoomId(r.id)}
                      className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-colors ${
                        activeRoomId === r.id
                          ? 'bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300'
                          : 'hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-700 dark:text-neutral-300'
                      }`}
                    >
                      <div className="w-8 h-8 rounded-lg bg-blue-100 dark:bg-blue-900/40 flex items-center justify-center flex-shrink-0">
                        {r.is_active
                          ? <Calendar className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                          : <Archive className="w-4 h-4 text-neutral-400" />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold truncate">{r.event_title}</p>
                        {!r.is_active && (
                          <p className="text-xs text-amber-500 dark:text-amber-400">Archived</p>
                        )}
                      </div>
                    </button>
                  ))}
                </>
              )}

              {!orgEnabled && eventRooms.length === 0 && (
                <div className="text-sm text-neutral-400 dark:text-neutral-500 py-4 px-1">
                  No active chats. Enable Organization Chat in Settings, or create events with chat enabled.
                </div>
              )}
            </>
          )}
        </div>

        {/* ── Chat panel ───────────────────────────────────────────────────── */}
        <div className="flex-1 min-w-0 flex flex-col">
          {activeRoom && token ? (
            <ChatWindow
              roomId={activeRoom.id}
              token={token}
              roomName={activeRoomName}
              isArchived={!activeRoom.is_active}
              isAdmin
              className="flex-1 min-h-0"
            />
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center gap-3 text-neutral-400 dark:text-neutral-500">
              <MessageCircle className="w-10 h-10 opacity-30" />
              <p className="text-sm">
                {loading ? 'Loading…' : 'Select a chat from the list'}
              </p>
              {!loading && !token && (
                <button
                  onClick={refreshToken}
                  className="flex items-center gap-1.5 text-xs text-primary-600 dark:text-primary-400 hover:underline mt-1"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Reconnect
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
}
