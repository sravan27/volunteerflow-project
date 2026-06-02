# Recurring Event Grouping Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Collapse events that share a `recurrenceSeriesId` into one expandable entry (inline accordion of occurrence dates) in the volunteer portal and the admin events page.

**Architecture:** A pure, framework-free util `groupEventsBySeries` turns a flat event array into an ordered list of `single` / `series` groups. Both pages call it and render single groups as today, series groups as a summary card that expands to a date list. Picking a date reuses each page's existing per-occurrence flow (portal: `ShiftListView`; admin: `openBuilder`). No backend change — `mapEvent` already returns `recurrenceSeriesId`.

**Tech Stack:** Next.js 14 + React 18 + TypeScript, Tailwind. New test runner: Vitest (frontend currently has none).

---

## File Structure

- Create: `volunteerflow/frontend/src/lib/eventGrouping.ts` — pure grouping util + types.
- Create: `volunteerflow/frontend/src/lib/eventGrouping.test.ts` — Vitest unit tests.
- Create: `volunteerflow/frontend/vitest.config.ts` — Vitest config (node env).
- Modify: `volunteerflow/frontend/package.json` — add `vitest` devDep + `test` script.
- Modify: `volunteerflow/frontend/src/pages/volunteerportal.tsx` — add field to `PortalEvent`; render grouped list with series accordion.
- Modify: `volunteerflow/frontend/src/pages/events.tsx` — group before pagination; series accordion card.

---

## Task 1: Add Vitest test infrastructure

**Files:**
- Modify: `volunteerflow/frontend/package.json:8-14` (scripts), `:37-48` (devDependencies)
- Create: `volunteerflow/frontend/vitest.config.ts`

- [ ] **Step 1: Add the test script**

In `package.json`, add to the `"scripts"` block:

```json
    "test": "vitest run",
    "test:watch": "vitest"
```

- [ ] **Step 2: Add the devDependency**

In `package.json` `"devDependencies"`, add:

```json
    "vitest": "^2.1.9"
```

- [ ] **Step 3: Create the Vitest config**

Create `volunteerflow/frontend/vitest.config.ts`:

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
```

- [ ] **Step 4: Install**

Run: `cd volunteerflow/frontend && npm install`
Expected: `vitest` added, no peer-dependency errors.

- [ ] **Step 5: Commit**

```bash
git add volunteerflow/frontend/package.json volunteerflow/frontend/package-lock.json volunteerflow/frontend/vitest.config.ts
git commit -m "chore(frontend): add vitest test runner"
```

---

## Task 2: `groupEventsBySeries` util (TDD)

**Files:**
- Create: `volunteerflow/frontend/src/lib/eventGrouping.ts`
- Test: `volunteerflow/frontend/src/lib/eventGrouping.test.ts`

- [ ] **Step 1: Write the failing test**

Create `volunteerflow/frontend/src/lib/eventGrouping.test.ts`:

```ts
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
    expect(series && series.type === 'series' && series.occurrences.map(o => o.id)).toEqual(['s1a', 's1b']);
  });

  it('sorts null startDates last within a series', () => {
    const e1 = ev('k1', { startDate: null, recurrenceSeriesId: 's1' });
    const e2 = ev('k2', { startDate: '2026-06-03', recurrenceSeriesId: 's1' });
    const out = groupEventsBySeries([e1, e2]);
    expect(out[0].type === 'series' && out[0].occurrences.map(o => o.id)).toEqual(['k2', 'k1']);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd volunteerflow/frontend && npx vitest run src/lib/eventGrouping.test.ts`
Expected: FAIL — `Failed to resolve import './eventGrouping'` / module not found.

- [ ] **Step 3: Write the implementation**

Create `volunteerflow/frontend/src/lib/eventGrouping.ts`:

```ts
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
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd volunteerflow/frontend && npx vitest run src/lib/eventGrouping.test.ts`
Expected: PASS — 6 tests green.

- [ ] **Step 5: Commit**

```bash
git add volunteerflow/frontend/src/lib/eventGrouping.ts volunteerflow/frontend/src/lib/eventGrouping.test.ts
git commit -m "feat(events): add groupEventsBySeries util"
```

---

## Task 3: Volunteer portal — grouped list with series accordion

**Files:**
- Modify: `volunteerflow/frontend/src/pages/volunteerportal.tsx:50-61` (interface), `:1908` (list render)

- [ ] **Step 1: Add `recurrenceSeriesId` to the `PortalEvent` interface**

In the `PortalEvent` interface (line 50), add the field:

```ts
interface PortalEvent {
  id: string;
  title: string;
  description: string;
  category: string;
  location: string;
  startDate: string | null;
  endDate: string | null;
  spotsAvailable: number;
  participantCount: number;
  shifts: EventShift[];
  recurrenceSeriesId?: string | null;
}
```

- [ ] **Step 2: Import the util**

Near the top imports of `volunteerportal.tsx`, add:

```ts
import { groupEventsBySeries } from '../lib/eventGrouping';
```

- [ ] **Step 3: Add the `PortalSeriesCard` component**

Add this component in `volunteerportal.tsx` (above `EventsBrowser`, near the other card components). It reuses the existing `parseEventDate`, `formatEventTime`, and `DateBlock` helpers already defined in this file:

```tsx
function PortalSeriesCard({
  title,
  occurrences,
  signups,
  onPick,
}: {
  title: string;
  occurrences: PortalEvent[];
  signups: PortalSignup[];
  onPick: (ev: PortalEvent) => void;
}) {
  const [open, setOpen] = useState(false);
  const first = occurrences[0];
  const last = occurrences[occurrences.length - 1];
  const signedUpCount = occurrences.filter(o => signups.some(s => s.event_id === o.id)).length;
  const { month: m1, day: d1 } = parseEventDate(first.startDate);
  const { month: m2, day: d2 } = parseEventDate(last.startDate);

  return (
    <div className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl mb-3 shadow-sm overflow-hidden">
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full text-left p-5 flex gap-3 items-start hover:bg-neutral-50 dark:hover:bg-neutral-700/40 transition-colors"
      >
        <DateBlock month={m1} day={d1} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <p className="font-semibold text-sm text-neutral-900 dark:text-neutral-100 truncate">{title}</p>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-violet-50 dark:bg-violet-900/30 text-violet-600 dark:text-violet-400 border border-violet-200 dark:border-violet-700">
              🔁 {occurrences.length} dates
            </span>
          </div>
          <div className="flex flex-wrap gap-2 mt-1.5">
            <span className="text-xs text-neutral-500 dark:text-neutral-400">{m1} {d1} – {m2} {d2}</span>
            {first.location && <span className="text-xs text-neutral-500 dark:text-neutral-400">📍 {first.location}</span>}
            {signedUpCount > 0 && (
              <span className="text-xs font-medium text-success-600 dark:text-success-400">✓ signed up for {signedUpCount}</span>
            )}
          </div>
        </div>
        <div className="flex-shrink-0 text-neutral-400 dark:text-neutral-500 text-sm self-center">{open ? '▾' : '›'}</div>
      </button>

      {open && (
        <div className="border-t border-neutral-100 dark:border-neutral-700 max-h-80 overflow-y-auto">
          {occurrences.map(o => {
            const { month, day } = parseEventDate(o.startDate);
            const time = formatEventTime(o.startDate, o.endDate);
            const remaining = o.spotsAvailable - o.participantCount;
            const mine = signups.some(s => s.event_id === o.id);
            return (
              <button
                key={o.id}
                onClick={() => onPick(o)}
                className="w-full text-left px-5 py-3 flex items-center gap-3 border-b border-neutral-100 dark:border-neutral-700 last:border-b-0 hover:bg-neutral-50 dark:hover:bg-neutral-700/40 transition-colors"
              >
                <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 w-16 flex-shrink-0">{month} {day}</span>
                {time && <span className="text-xs text-neutral-500 dark:text-neutral-400 flex-1">⏰ {time}</span>}
                <span className="text-xs text-neutral-500 dark:text-neutral-400">{remaining > 0 ? `${remaining} spots` : 'Full'}</span>
                {mine && <span className="text-xs text-success-600 dark:text-success-400">✓</span>}
                <span className="text-neutral-400 dark:text-neutral-500 text-sm">›</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Render groups in the list view**

Replace the list-view body (the `events.map(ev => { ... })` block starting at line 1908, inside the `) : (` branch of the `viewMode !== 'list'` ternary) with a grouped render. Keep the existing single-event card markup for the `single` case — extract it verbatim into a local `renderSingle(ev: PortalEvent)` returning the existing `<button …>…</button>` JSX (the block currently at lines ~1916-1985). Then:

```tsx
) : (
  groupEventsBySeries(events).map(group =>
    group.type === 'single'
      ? renderSingle(group.event)
      : <PortalSeriesCard
          key={`series-${group.seriesId}`}
          title={group.title}
          occurrences={group.occurrences}
          signups={signups}
          onPick={setSelectedEvent}
        />
  )
)
```

Note: `renderSingle` must keep `key={ev.id}` on the returned root `<button>`.

- [ ] **Step 5: Typecheck**

Run: `cd volunteerflow/frontend && npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 6: Manual verification**

Run the app, log in to the volunteer portal as a volunteer in an org with a recurring series (org `d8459fdd`, volunteer `ppppowers@yahoo.com`). Expected: one "Kennel · 52 dates" entry in Upcoming Events; clicking it expands the date list; clicking a date opens that occurrence's shifts; signing up reflects in the "✓ signed up for N" summary after reload.

- [ ] **Step 7: Commit**

```bash
git add volunteerflow/frontend/src/pages/volunteerportal.tsx
git commit -m "feat(portal): group recurring events into expandable entry"
```

---

## Task 4: Admin events page — group before pagination + series card

**Files:**
- Modify: `volunteerflow/frontend/src/pages/events.tsx:569-571` (pagination), `:701` (render)

- [ ] **Step 1: Import the util**

Near the top imports of `events.tsx`, add:

```ts
import { groupEventsBySeries } from '../lib/eventGrouping';
```

- [ ] **Step 2: Group before pagination**

Replace lines 569-571:

```ts
  const eventTotalPages = Math.max(1, Math.ceil(filtered.length / EVENT_PAGE_SIZE));
  const eventSafePage = Math.min(page, eventTotalPages);
  const paginatedEvents = filtered.slice((eventSafePage - 1) * EVENT_PAGE_SIZE, eventSafePage * EVENT_PAGE_SIZE);
```

with group-based pagination:

```ts
  const eventGroups = groupEventsBySeries(filtered);
  const eventTotalPages = Math.max(1, Math.ceil(eventGroups.length / EVENT_PAGE_SIZE));
  const eventSafePage = Math.min(page, eventTotalPages);
  const paginatedGroups = eventGroups.slice((eventSafePage - 1) * EVENT_PAGE_SIZE, eventSafePage * EVENT_PAGE_SIZE);
```

- [ ] **Step 3: Update the pagination footer counts**

At line ~850-853 the footer reads `filtered.length`. Change the three `filtered.length` references in that footer to `eventGroups.length`, and the range math denominator likewise, so the "Showing X–Y of Z events" line counts groups:

```tsx
            {!loading && eventGroups.length > EVENT_PAGE_SIZE && (
```
```tsx
                  Showing {(eventSafePage - 1) * EVENT_PAGE_SIZE + 1}–{Math.min(eventSafePage * EVENT_PAGE_SIZE, eventGroups.length)} of {eventGroups.length} events
```

- [ ] **Step 4: Add the `AdminSeriesCard` component**

Add this component in `events.tsx` (above the page component's return, or as a module-level function below the main component). It takes the occurrences and an `onEdit` callback wired to the existing `openBuilder`. Reuses the existing `formatDate` helper and `Card`, `Badge`, `RefreshCw`, `CalendarDays` already imported in this file:

```tsx
function AdminSeriesCard({
  title,
  occurrences,
  onEdit,
}: {
  title: string;
  occurrences: VolunteerEvent[];
  onEdit: (ev: VolunteerEvent) => void;
}) {
  const [open, setOpen] = useState(false);
  const first = occurrences[0];
  const last = occurrences[occurrences.length - 1];

  return (
    <Card className="overflow-hidden flex flex-col">
      <button
        onClick={() => setOpen(o => !o)}
        className="p-5 text-left hover:bg-neutral-50 dark:hover:bg-neutral-800/60 transition-colors"
      >
        <div className="flex items-start justify-between gap-2 mb-2">
          <h3 className="text-base font-bold text-neutral-900 dark:text-neutral-100 leading-snug">{title || 'Untitled Event'}</h3>
          <span title="Recurring event" className="inline-flex items-center gap-1 text-xs font-medium text-violet-600 dark:text-violet-400 bg-violet-50 dark:bg-violet-900/30 px-2 py-0.5 rounded flex-shrink-0">
            <RefreshCw className="w-3 h-3" />
            {occurrences.length} dates
          </span>
        </div>
        <div className="flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
          <CalendarDays className="w-3.5 h-3.5 flex-shrink-0" />
          <span>{formatDate(first.startDate)} – {formatDate(last.startDate)}</span>
          <span className="ml-auto text-neutral-400 dark:text-neutral-500">{open ? '▾' : '▸'}</span>
        </div>
      </button>

      {open && (
        <div className="border-t border-neutral-100 dark:border-neutral-700 max-h-80 overflow-y-auto">
          {occurrences.map(o => (
            <button
              key={o.id}
              onClick={() => onEdit(o)}
              className="w-full text-left px-5 py-3 flex items-center gap-3 border-b border-neutral-100 dark:border-neutral-700 last:border-b-0 hover:bg-neutral-50 dark:hover:bg-neutral-800/60 transition-colors text-sm"
            >
              <CalendarDays className="w-3.5 h-3.5 flex-shrink-0 text-neutral-400" />
              <span className="text-neutral-700 dark:text-neutral-300">{formatDate(o.startDate)}</span>
              <span className="ml-auto text-xs text-neutral-400 dark:text-neutral-500">{o.shifts.length} shift{o.shifts.length !== 1 ? 's' : ''}</span>
              <span className="text-neutral-400 dark:text-neutral-500">›</span>
            </button>
          ))}
        </div>
      )}
    </Card>
  );
}
```

- [ ] **Step 5: Render grouped cards**

Replace `paginatedEvents.map((ev) => { … })` (line 701) with a grouped render. Keep the existing single-card JSX for the `single` case — extract the current `paginatedEvents.map` body verbatim into a local `renderEventCard(ev: VolunteerEvent)` returning the existing `<Card key={ev.id}>…</Card>`. Then:

```tsx
                {paginatedGroups.map(group =>
                  group.type === 'single'
                    ? renderEventCard(group.event)
                    : <AdminSeriesCard
                        key={`series-${group.seriesId}`}
                        title={group.title}
                        occurrences={group.occurrences}
                        onEdit={openBuilder}
                      />
                )}
```

Note: `renderEventCard` must keep `key={ev.id}` on the returned `<Card>`. Confirm `openBuilder` accepts a `VolunteerEvent` (it is called as `openBuilder(ev)` elsewhere in this file).

- [ ] **Step 6: Typecheck**

Run: `cd volunteerflow/frontend && npx tsc --noEmit`
Expected: no errors. If `VolunteerEvent` lacks `recurrenceSeriesId`, it is already declared in `components/events/types.ts:96` — confirm `events.tsx` uses that type for its events array.

- [ ] **Step 7: Manual verification**

Run the app, open the admin Events page for "Paws of War". Expected: the 52 "Kennel" occurrences appear as one card labeled "52 dates" with a date range and Recurring badge; expanding lists each date; clicking a date opens the event builder for that occurrence. One-off events still render as normal cards. Pagination counts the series as one item.

- [ ] **Step 8: Commit**

```bash
git add volunteerflow/frontend/src/pages/events.tsx
git commit -m "feat(events): group recurring series into one admin card"
```

---

## Self-Review notes

- **Spec coverage:** grouping rule → Task 2; portal accordion + `recurrenceSeriesId` field → Task 3; admin group-before-pagination + accordion → Task 4; shared util → Task 2; tests → Task 2 (unit) + manual steps. No backend task (spec: no backend change). ✓
- **Type consistency:** `groupEventsBySeries`, `EventGroup`, `GroupableEvent`, `type: 'single' | 'series'`, `occurrences`, `seriesId` used identically across util, tests, and both pages. ✓
- **Edge cases:** single-occurrence series → single (Task 2 test); null startDate sort (Task 2 test); empty input (Task 2 test). ✓
