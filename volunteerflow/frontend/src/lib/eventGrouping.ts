export interface GroupableEvent {
  id: string;
  title: string;
  startDate: string | null;
  recurrenceSeriesId?: string | null;
}

export type EventGroup<T extends GroupableEvent> =
  | { type: 'single'; event: T }
  | { type: 'series'; seriesId: string; title: string; occurrences: T[] };

function byStartDate(a: GroupableEvent, b: GroupableEvent): number {
  if (a.startDate === b.startDate) return 0;
  if (a.startDate == null) return 1;  // nulls last
  if (b.startDate == null) return -1;
  return a.startDate < b.startDate ? -1 : 1;  // ISO date strings sort lexically
}

/**
 * Collapse events sharing a non-null recurrenceSeriesId into one `series` group.
 * One-off events and single-occurrence series become `single` groups. Each series
 * is anchored at the position of its first-seen occurrence; occurrences are sorted
 * ascending by startDate (nulls last). Pure — no React, no I/O.
 */
export function groupEventsBySeries<T extends GroupableEvent>(events: T[]): EventGroup<T>[] {
  const buckets = new Map<string, T[]>();
  const result: EventGroup<T>[] = [];

  for (const ev of events) {
    const sid = ev.recurrenceSeriesId;
    if (!sid) {
      result.push({ type: 'single', event: ev });
      continue;
    }
    let bucket = buckets.get(sid);
    if (!bucket) {
      bucket = [];
      buckets.set(sid, bucket);
      result.push({ type: 'series', seriesId: sid, title: ev.title, occurrences: bucket });
    }
    bucket.push(ev);
  }

  return result.map((item) => {
    if (item.type !== 'series') return item;
    const occurrences = [...item.occurrences].sort(byStartDate);
    if (occurrences.length === 1) return { type: 'single', event: occurrences[0] };
    return { type: 'series', seriesId: item.seriesId, title: occurrences[0].title, occurrences };
  });
}
