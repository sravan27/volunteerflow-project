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
  isRead: boolean;      // client-side only (no backend endpoint)
  category?: string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapAnnouncement(row: Record<string, any>, readIds: number[]): Announcement {
  return {
    id:         row.id,
    title:      row.title ?? '',
    body:       row.body ?? '',
    pinned:     row.pinned ?? false,
    postedAt:   row.createdAt ?? row.created_at ?? '',
    isRead:     readIds.includes(row.id),
    category:   undefined,
  };
}

export function useAnnouncements() {
  const readIds = useStore((s) => s.readAnnouncementIds);

  return useQuery<Announcement[]>({
    queryKey: ['announcements', readIds],
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const rows = await api.get<Record<string, any>[]>('/portal/announcements');
      return rows.map((r) => mapAnnouncement(r, readIds));
    },
    staleTime: 1000 * 60 * 2,
    refetchInterval: 1000 * 60 * 5,
  });
}

// Mark read client-side — no server call (endpoint doesn't exist)
export function useMarkRead() {
  const markRead = useStore((s) => s.markAnnouncementRead);
  return {
    mutate: (id: number) => markRead(id),
  };
}
