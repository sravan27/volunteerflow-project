'use client';

import { useAnnouncements, useMarkRead } from '@/hooks/useMessages';
import { Skeleton } from '@/components/Skeleton';
import { formatDistanceToNow, parseISO } from 'date-fns';
import { Megaphone } from 'lucide-react';
import clsx from 'clsx';

export default function MessagesPage() {
  const { data: announcements, isLoading } = useAnnouncements();
  const { mutate: markRead } = useMarkRead();

  return (
    <div className="min-h-full px-4 py-6">
      <div className="mb-5 flex items-center gap-2">
        <Megaphone className="h-5 w-5 text-blue-600" />
        <h1 className="text-xl font-bold text-gray-900">Announcements</h1>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {[...Array(5)].map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-2xl" />
          ))}
        </div>
      ) : !announcements?.length ? (
        <div className="rounded-2xl bg-white p-10 text-center text-sm text-gray-400 shadow-sm ring-1 ring-gray-100">
          No announcements yet.
        </div>
      ) : (
        <div className="space-y-3">
          {announcements.map((a) => (
            <button
              key={a.id}
              onClick={() => {
                if (!a.isRead) markRead(a.id);
              }}
              className={clsx(
                'w-full rounded-2xl bg-white p-4 text-left shadow-sm ring-1 ring-gray-100 transition active:scale-[0.99]',
                !a.isRead && 'ring-blue-200',
              )}
            >
              <div className="flex items-start gap-3">
                {!a.isRead && (
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-blue-500" />
                )}
                <div className={clsx('flex-1', a.isRead && 'pl-5')}>
                  <div className="flex items-start justify-between gap-2">
                    <p
                      className={clsx(
                        'text-sm',
                        !a.isRead
                          ? 'font-semibold text-gray-900'
                          : 'font-medium text-gray-700',
                      )}
                    >
                      {a.title}
                    </p>
                    {a.category && (
                      <span className="shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] text-gray-500">
                        {a.category}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 line-clamp-2 text-sm text-gray-600">
                    {a.body}
                  </p>
                  <p className="mt-2 text-xs text-gray-400">
                    {a.authorName && `${a.authorName} · `}
                    {formatDistanceToNow(parseISO(a.postedAt), {
                      addSuffix: true,
                    })}
                  </p>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
