import { ChatMessage } from '@/hooks/useChat';
import { Trash2 } from 'lucide-react';

interface MessageListProps {
  messages:  ChatMessage[];
  /** Map of senderId → profile picture src. Falls back to coloured initials when absent. */
  senderAvatars?: Record<string, string>;
  isAdmin?:  boolean;
  onDelete?: (msgId: string) => void;
  /** The current user's ID — used to highlight own messages */
  currentUserId?: string;
}

function formatTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function formatDate(iso: string): string {
  try {
    const d = new Date(iso);
    const today = new Date();
    if (d.toDateString() === today.toDateString()) return 'Today';
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
}

/** Colour band based on sender name (stable across renders) */
function avatarColor(name: string | null | undefined): string {
  const colours = [
    'bg-purple-500', 'bg-blue-500', 'bg-emerald-500', 'bg-amber-500',
    'bg-rose-500',   'bg-indigo-500', 'bg-teal-500',  'bg-orange-500',
  ];
  if (!name) return colours[0];
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return colours[Math.abs(hash) % colours.length];
}

function initials(name: string | null | undefined): string {
  if (!name) return '';
  const parts = name.trim().split(/\s+/);
  return (parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '');
}

export default function MessageList({ messages = [], senderAvatars = {}, isAdmin, onDelete, currentUserId }: MessageListProps) {
  if (messages.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 gap-2">
        <span className="text-3xl">💬</span>
        <p className="text-sm text-neutral-400 dark:text-neutral-500">No messages yet. Say hello!</p>
      </div>
    );
  }

  // Insert date separators between messages from different days
  const items: Array<ChatMessage | { type: 'separator'; label: string; key: string }> = [];
  let lastDate = '';
  for (const msg of messages) {
    const dateLabel = formatDate(msg.createdAt);
    if (dateLabel !== lastDate) {
      items.push({ type: 'separator', label: dateLabel, key: `sep-${msg.createdAt}` });
      lastDate = dateLabel;
    }
    items.push(msg);
  }

  return (
    <div className="flex flex-col gap-1">
      {items.map((item) => {
        if ('type' in item && item.type === 'separator') {
          return (
            <div key={item.key} className="flex items-center gap-2 my-2">
              <div className="flex-1 border-t border-neutral-200 dark:border-neutral-700" />
              <span className="text-xs text-neutral-400 dark:text-neutral-500 shrink-0">{item.label}</span>
              <div className="flex-1 border-t border-neutral-200 dark:border-neutral-700" />
            </div>
          );
        }

        const msg       = item as ChatMessage;
        const isSelf    = msg.senderId === currentUserId;
        const isAdminMsg = msg.senderRole !== 'volunteer';
        const avatarSrc = senderAvatars[msg.senderId] || msg.senderAvatar;

        return (
          <div
            key={msg.id}
            className={`group flex items-start gap-2.5 px-1 py-0.5 rounded-lg hover:bg-neutral-50 dark:hover:bg-neutral-800/50 ${isSelf ? 'flex-row-reverse' : ''}`}
          >
            {/* Avatar — profile picture if the sender has one, else coloured initials */}
            {avatarSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={avatarSrc}
                alt={msg.senderName || 'User'}
                className="w-7 h-7 rounded-full object-cover shrink-0 bg-neutral-200 dark:bg-neutral-700"
              />
            ) : (
              <div className={`w-7 h-7 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0 ${avatarColor(msg.senderName)}`}>
                {initials(msg.senderName) || '?'}
              </div>
            )}

            {/* Bubble */}
            <div className={`flex flex-col max-w-[75%] ${isSelf ? 'items-end' : 'items-start'}`}>
              <div className="flex items-center gap-1.5 mb-0.5">
                <span className="text-xs font-medium text-neutral-700 dark:text-neutral-300 truncate max-w-[140px]">
                  {msg.senderName || 'Unknown'}
                </span>
                {isAdminMsg && (
                  <span className="text-[10px] bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300 px-1 rounded">
                    Staff
                  </span>
                )}
                <span className="text-[10px] text-neutral-400 dark:text-neutral-500 shrink-0">
                  {formatTime(msg.createdAt)}
                </span>
              </div>
              <div className={`relative px-3 py-2 rounded-2xl text-sm leading-snug break-words whitespace-pre-wrap ${
                isSelf
                  ? 'bg-primary-600 text-white rounded-tr-sm'
                  : 'bg-neutral-100 dark:bg-neutral-700/60 text-neutral-800 dark:text-neutral-100 rounded-tl-sm'
              }`}>
                {msg.content}
              </div>
            </div>

            {/* Delete button (admin only, shown on hover) */}
            {isAdmin && onDelete && (
              <button
                onClick={() => onDelete(msg.id)}
                title="Delete message"
                className="opacity-0 group-hover:opacity-100 self-center p-1 rounded hover:bg-red-50 dark:hover:bg-red-900/30 text-neutral-400 hover:text-red-500 transition-opacity shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
