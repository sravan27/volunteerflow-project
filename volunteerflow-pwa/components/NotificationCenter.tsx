'use client';

import { useAnnouncements, useMarkRead } from '@/hooks/useMessages';
import { safeFormatDistance } from '@/lib/dateUtils';
import { X, Bell } from 'lucide-react';
import { useEffect, useRef } from 'react';

interface Props {
  onClose: () => void;
}

export default function NotificationCenter({ onClose }: Props) {
  const { data: announcements } = useAnnouncements();
  const { mutate: markRead } = useMarkRead();
  const closeRef = useRef<HTMLButtonElement>(null);

  // Trap scroll
  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; };
  }, []);

  // Close on Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [onClose]);

  // Move focus into the panel when it opens
  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  const unread = (announcements ?? []).filter((a) => !a.isRead);

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-50 bg-black/30 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />
      {/* Sheet */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Notifications"
        className="fixed bottom-0 left-0 right-0 z-50 max-h-[80vh] overflow-hidden rounded-t-3xl bg-white shadow-2xl"
      >
        {/* Handle */}
        <div className="flex justify-center pt-3 pb-1">
          <div className="h-1 w-10 rounded-full bg-gray-200" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-5 pb-3">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-blue-600" />
            <h2 className="text-base font-semibold text-gray-900">
              Notifications
            </h2>
            {unread.length > 0 && (
              <span className="rounded-full bg-blue-600 px-2 py-0.5 text-[11px] font-bold text-white">
                {unread.length}
              </span>
            )}
          </div>
          <button
            ref={closeRef}
            onClick={onClose}
            className="rounded-full p-1.5 text-gray-400 hover:bg-gray-100"
            aria-label="Close notifications"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* List */}
        <div className="overflow-y-auto px-4 pb-8" style={{ maxHeight: 'calc(80vh - 80px)' }}>
          {!announcements?.length ? (
            <p className="py-10 text-center text-sm text-gray-400">
              No notifications
            </p>
          ) : (
            <div className="space-y-2">
              {announcements.map((a) => (
                <button
                  key={a.id}
                  onClick={() => {
                    if (!a.isRead) markRead(a.id);
                  }}
                  className="w-full rounded-2xl bg-gray-50 p-4 text-left transition active:bg-gray-100"
                >
                  <div className="flex items-start gap-3">
                    {!a.isRead && (
                      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-blue-500" aria-hidden="true" />
                    )}
                    <div className={!a.isRead ? '' : 'pl-5'}>
                      <p className="text-sm font-medium text-gray-900">
                        {a.title}
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-xs text-gray-500">
                        {a.body}
                      </p>
                      <p className="mt-1 text-[11px] text-gray-400">
                        {safeFormatDistance(a.postedAt)}
                      </p>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
