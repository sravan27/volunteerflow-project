import { describe, it, expect } from 'vitest';
import { groupEventsBySeries, type GroupableEvent } from './eventGrouping';

const ev = (id: string, opts: Partial<GroupableEvent> = {}): GroupableEvent => ({
  id,
  title: opts.title ?? id,
  startDate: opts.startDate ?? null,
  recurrenceSeriesId: opts.recurrenceSeriesId ?? null,
});

describe('groupEventsBySeries', () => {
  it('returns empty for empty input', () => {
    expect(groupEventsBySeries([])).toEqual([]);
  });

  it('leaves one-off events as singles, in order', () => {
    const input = [ev('a'), ev('b')];
    const out = groupEventsBySeries(input);
    expect(out).toEqual([
      { type: 'single', event: input[0] },
      { type: 'single', event: input[1] },
    ]);
  });

  it('collapses a multi-occurrence series into one group, date-sorted', () => {
    const e1 = ev('k1', { title: 'Kennel', startDate: '2026-06-02', recurrenceSeriesId: 's1' });
    const e2 = ev('k2', { title: 'Kennel', startDate: '2026-06-03', recurrenceSeriesId: 's1' });
    const out = groupEventsBySeries([e2, e1]); // intentionally out of date order
    expect(out).toHaveLength(1);
    expect(out[0]).toEqual({
      type: 'series',
      seriesId: 's1',
      title: 'Kennel',
      occurrences: [e1, e2],
    });
  });

  it('treats a single-occurrence series as a single', () => {
    const e1 = ev('k1', { startDate: '2026-06-02', recurrenceSeriesId: 's1' });
    expect(groupEventsBySeries([e1])).toEqual([{ type: 'single', event: e1 }]);
  });

  it('anchors each series at its first-seen occurrence and preserves surrounding order', () => {
    const a = ev('a', { startDate: '2026-06-01' });
    const s1 = ev('s1a', { startDate: '2026-06-02', recurrenceSeriesId: 'S' });
    const b = ev('b', { startDate: '2026-06-03' });
    const s2 = ev('s1b', { startDate: '2026-06-04', recurrenceSeriesId: 'S' });
    const out = groupEventsBySeries([a, s1, b, s2]);
    expect(out.map(g => g.type === 'single' ? g.event.id : g.seriesId)).toEqual(['a', 'S', 'b']);
    const series = out.find(g => g.type === 'series');
    expect(series).toBeDefined();
    if (series && series.type === 'series') {
      expect(series.occurrences.map(o => o.id)).toEqual(['s1a', 's1b']);
    }
  });

  it('sorts null startDates last within a series', () => {
    const e1 = ev('k1', { startDate: null, recurrenceSeriesId: 's1' });
    const e2 = ev('k2', { startDate: '2026-06-03', recurrenceSeriesId: 's1' });
    const out = groupEventsBySeries([e1, e2]);
    expect(out[0].type).toBe('series');
    if (out[0].type === 'series') {
      expect(out[0].occurrences.map(o => o.id)).toEqual(['k2', 'k1']);
    }
  });

  it('keeps two interleaved series separate', () => {
    const a1 = ev('a1', { startDate: '2026-06-01', recurrenceSeriesId: 'A' });
    const b1 = ev('b1', { startDate: '2026-06-02', recurrenceSeriesId: 'B' });
    const a2 = ev('a2', { startDate: '2026-06-03', recurrenceSeriesId: 'A' });
    const b2 = ev('b2', { startDate: '2026-06-04', recurrenceSeriesId: 'B' });
    const out = groupEventsBySeries([a1, b1, a2, b2]);
    expect(out.map(g => g.type === 'series' ? g.seriesId : g.event.id)).toEqual(['A', 'B']);
    const a = out.find(g => g.type === 'series' && g.seriesId === 'A');
    const b = out.find(g => g.type === 'series' && g.seriesId === 'B');
    expect(a).toBeDefined();
    if (a && a.type === 'series') {
      expect(a.occurrences.map(o => o.id)).toEqual(['a1', 'a2']);
    }
    expect(b).toBeDefined();
    if (b && b.type === 'series') {
      expect(b.occurrences.map(o => o.id)).toEqual(['b1', 'b2']);
    }
  });
});
