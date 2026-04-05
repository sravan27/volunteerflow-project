'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useStore } from '@/store';

// Backend announcement shape (after mapAnnouncement):
// { id, title, body, pinned, expiresAt, createdBy, createdAt, updatedAt }
export interface Announcement {
  id: number;
  title: string;
  body: string;
  pinned?: boolean;
  postedAt: string;     // mapped from createdAt
  authorName?: string;  // from createdBy (user id — may not be a display name)
  isRead: boolean;      // client-side only (derived via select)
  category?: string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapRawAnnouncement(row: Record<string, any>) {
  return {
    id:       row.id as number,
    title:    row.title ?? '',
    body:     row.body ?? '',
    pinned:   row.pinned ?? false,
    postedAt: row.createdAt ?? row.created_at ?? '',
    category: undefined as undefined,
  };
}

type RawAnnouncement = ReturnType<typeof mapRawAnnouncement>;

function withReadState(raw: RawAnnouncement, readIds: number[]): Announcement {
  return { ...raw, isRead: readIds.includes(raw.id) };
}

export function useAnnouncements() {
  const readIds = useStore((s) => s.readAnnouncementIds);

  return useQuery<RawAnnouncement[], Error, Announcement[]>({
    queryKey: ['announcements'],
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const rows = await api.get<Record<string, any>[]>('/portal/announcements');
      return rows.map(mapRawAnnouncement);
    },
    select: (rows) => rows.map((r) => withReadState(r, readIds)),
    staleTime: 1000 * 60 * 2,
    refetchInterval: 1000 * 60 * 5,
    refetchIntervalInBackground: false,
  });
}

// Mark read client-side — no server call (endpoint doesn't exist)
export function useMarkRead() {
  const markRead = useStore((s) => s.markAnnouncementRead);
  return {
    mutate: (id: number) => markRead(id),
  };
}
