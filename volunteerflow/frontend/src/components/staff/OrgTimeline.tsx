import React, { useEffect, useState, useCallback } from 'react';
import { staffApi } from '@/lib/staffApi';

interface TimelineEvent {
  event_type: string;
  title: string;
  description?: string;
  actor_type: 'staff' | 'org' | 'system';
  actor_name?: string;
  metadata?: Record<string, unknown>;
  created_at: string;
}

interface ApiResponse {
  events: TimelineEvent[];
  total: number;
  page: number;
  pages: number;
}

const TYPE_FILTERS = [
  { value: 'all',          label: 'All' },
  { value: 'staff_action', label: 'Staff Actions' },
  { value: 'org_activity', label: 'Org Activity' },
  { value: 'ticket',       label: 'Tickets' },
];

const EVENT_ICONS: Record<string, string> = {
  signup:       '🏢',
  staff_action: '👤',
  org_activity: '📊',
  ticket:       '🎫',
};

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1)  return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(iso).toLocaleDateString();
}

interface Props {
  orgId: string;
}

export function OrgTimeline({ orgId }: Props) {
  const [events, setEvents] = useState<TimelineEvent[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [type, setType] = useState('all');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fetchEvents = useCallback(async (p: number, t: string, append: boolean) => {
    setLoading(true);
    setError('');
    try {
      const res = await staffApi.get(`/crm/${orgId}/timeline?page=${p}&type=${t}`) as ApiResponse;
      setEvents(prev => append ? [...prev, ...res.events] : res.events);
      setTotal(res.total);
    } catch {
      setError('Failed to load timeline.');
    } finally {
      setLoading(false);
    }
  }, [orgId]);

  useEffect(() => {
    setPage(1);
    setEvents([]);
    fetchEvents(1, type, false);
  }, [type, fetchEvents]);

  function loadMore() {
    const next = page + 1;
    setPage(next);
    fetchEvents(next, type, true);
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-1 flex-wrap">
        {TYPE_FILTERS.map(f => (
          <button
            key={f.value}
            onClick={() => setType(f.value)}
            className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
              type === f.value
                ? 'bg-amber-500 text-gray-900'
                : 'bg-gray-800 text-gray-400 hover:bg-gray-700'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error && <p className="text-sm text-red-400">{error}</p>}

      <div className="space-y-1">
        {events.map((evt, i) => (
          <div key={i} className="flex items-start gap-3 p-3 rounded-lg hover:bg-gray-800/50 transition-colors">
            <span className="text-lg shrink-0 mt-0.5">
              {EVENT_ICONS[evt.event_type] ?? '•'}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm text-gray-200">{evt.title}</p>
              {evt.description && (
                <p className="text-xs text-gray-500 truncate">{evt.description}</p>
              )}
              {evt.actor_name && (
                <p className="text-xs text-gray-600">{evt.actor_name}</p>
              )}
            </div>
            <span className="text-xs text-gray-600 whitespace-nowrap shrink-0">
              {relativeTime(evt.created_at)}
            </span>
          </div>
        ))}

        {events.length === 0 && !loading && (
          <p className="text-sm text-gray-600 text-center py-6">No events to show.</p>
        )}
      </div>

      {loading && (
        <p className="text-sm text-gray-500 text-center py-2">Loading…</p>
      )}

      {!loading && events.length < total && (
        <button
          onClick={loadMore}
          className="w-full py-2 text-xs text-gray-500 hover:text-amber-400 transition-colors"
        >
          Load more ({total - events.length} remaining)
        </button>
      )}
    </div>
  );
}
