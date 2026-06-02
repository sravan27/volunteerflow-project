/**
 * ChatWindow — self-contained chat UI.
 *
 * Works in two contexts:
 *   1. Admin dashboard (org chat, event chat)
 *   2. Volunteer portal (org chat, event chat)
 *
 * Props:
 *   roomId      — chat room ID from the REST API
 *   token       — WS auth token (admin: /api/chat/token; volunteer: /api/portal/chat/token)
 *   roomName    — display name shown in the header
 *   isArchived  — if true, shows read-only banner, hides input
 *   isAdmin     — enables message-delete button
 *   className   — extra Tailwind classes for the outer container
 */

import { useEffect, useRef, useState, useCallback } from 'react';
import { useChat } from '@/hooks/useChat';
import MessageList from './MessageList';
import ChatInput from './ChatInput';
import { MessageCircle, Wifi, WifiOff, Archive } from 'lucide-react';

interface ChatWindowProps {
  roomId:     string | undefined;
  token:      string | null | undefined;
  roomName?:  string;
  isArchived?: boolean;
  isAdmin?:   boolean;
  className?: string;
}

/** Decode the `sub` claim from a JWT without verification (client-side only). */
function jwtSub(token: string | null | undefined): string {
  if (!token) return '';
  try {
    return JSON.parse(atob(token.split('.')[1])).sub ?? '';
  } catch {
    return '';
  }
}

export default function ChatWindow({
  roomId,
  token,
  roomName = 'Chat',
  isArchived = false,
  isAdmin = false,
  className = '',
}: ChatWindowProps) {
  const bottomRef  = useRef<HTMLDivElement>(null);
  const [autoScroll, setAutoScroll] = useState(true);
  const currentUserId = jwtSub(token);

  const {
    messages,
    senderAvatars,
    typingUsers,
    connected,
    error,
    sendMessage,
    sendTyping,
    deleteMessage,
    loadMore,
    hasMore,
    loadingMore,
  } = useChat({ roomId, token });

  // Auto-scroll to bottom on new messages (only if user hasn't scrolled up)
  useEffect(() => {
    if (autoScroll) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, autoScroll]);

  const handleScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
    setAutoScroll(atBottom);
    // Load more when scrolled near top
    if (el.scrollTop < 80 && hasMore && !loadingMore) {
      loadMore();
    }
  }, [hasMore, loadingMore, loadMore]);

  const handleSend = useCallback((content: string) => {
    if (!isArchived) sendMessage(content);
  }, [isArchived, sendMessage]);

  return (
    <div className={`flex flex-col bg-white dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-700 overflow-hidden ${className}`}>
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800">
        <div className="flex items-center gap-2">
          <MessageCircle className="w-4 h-4 text-primary-600 dark:text-primary-400" />
          <span className="text-sm font-semibold text-neutral-800 dark:text-neutral-200 truncate max-w-[200px]">
            {roomName}
          </span>
          {isArchived && (
            <span className="flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/30 px-2 py-0.5 rounded-full">
              <Archive className="w-3 h-3" /> Archived
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          {connected
            ? <Wifi   className="w-3.5 h-3.5 text-emerald-500" />
            : <WifiOff className="w-3.5 h-3.5 text-neutral-400" />}
          <span className="text-xs text-neutral-400 dark:text-neutral-500">
            {connected ? 'Live' : 'Connecting…'}
          </span>
        </div>
      </div>

      {/* Message list */}
      <div
        className="flex-1 overflow-y-auto p-3 space-y-1 min-h-0"
        onScroll={handleScroll}
      >
        {loadingMore && (
          <div className="text-center py-2">
            <span className="text-xs text-neutral-400 dark:text-neutral-500 animate-pulse">Loading…</span>
          </div>
        )}
        {hasMore && !loadingMore && (
          <button
            onClick={loadMore}
            className="w-full text-xs text-primary-600 dark:text-primary-400 hover:underline py-1"
          >
            Load earlier messages
          </button>
        )}
        {error && (
          <div className="mx-2 px-3 py-2 rounded-lg bg-red-50 dark:bg-red-900/30 text-xs text-red-600 dark:text-red-400">
            {error}
          </div>
        )}
        <MessageList
          messages={messages}
          senderAvatars={senderAvatars}
          isAdmin={isAdmin}
          onDelete={deleteMessage}
          currentUserId={currentUserId}
        />
        {typingUsers.length > 0 && (
          <div className="flex items-center gap-1.5 px-2 py-1">
            <span className="flex gap-0.5">
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="w-1.5 h-1.5 rounded-full bg-neutral-400 dark:bg-neutral-500 animate-bounce"
                  style={{ animationDelay: `${i * 0.15}s` }}
                />
              ))}
            </span>
            <span className="text-xs text-neutral-400 dark:text-neutral-500">
              {typingUsers.map((u) => u.name).join(', ')} {typingUsers.length === 1 ? 'is' : 'are'} typing…
            </span>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      {!isArchived ? (
        <ChatInput
          onSend={handleSend}
          onTyping={sendTyping}
          disabled={!connected || !roomId}
        />
      ) : (
        <div className="px-4 py-3 border-t border-neutral-200 dark:border-neutral-700 bg-amber-50 dark:bg-amber-900/20 text-center">
          <p className="text-xs text-amber-700 dark:text-amber-400">
            This chat is archived — messages are read-only.
          </p>
        </div>
      )}
    </div>
  );
}
