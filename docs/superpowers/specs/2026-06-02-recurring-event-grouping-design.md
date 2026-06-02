# Recurring Event Grouping — Design

**Date:** 2026-06-02
**Status:** Approved

## Problem

A recurring event (e.g. a daily "Kennel" series with 52 occurrences) renders as 52
separate cards in both the volunteer portal "Upcoming Events" list and the admin
events page. This floods the list and obscures one-off events. Occurrences of one
series should collapse into a single expandable entry.

## Goal

Group events that belong to the same recurrence series into one entry that expands
(inline accordion) to a list of occurrence dates. Picking a date leads to that
occurrence's existing shift / signup (portal) or edit (admin) flow.

## Grouping rule

- **Key:** `recurrenceSeriesId`. Events with the same non-null `recurrenceSeriesId`
  form one group.
- One-off events (`recurrenceSeriesId == null`) render exactly as today.
- A series with only **one** event in the current list renders as a normal single
  card (nothing to collapse).
- Occurrences within a group are sorted ascending by `startDate`.
- Group order in the list follows the earliest occurrence's position (stable —
  preserves the incoming sort).

## No backend change

The backend already returns `recurrenceSeriesId` for every event via
`helpers.mapEvent` (used by both `/api/events` and `/api/portal/events`). This is a
frontend-only feature. The only data-model gap is that the portal's `PortalEvent`
TypeScript interface omits the field; it must be added.

## Shared utility

New file: `frontend/src/lib/eventGrouping.ts`

```ts
export type EventGroup<T> =
  | { type: 'single'; event: T }
  | { type: 'series'; seriesId: string; title: string; occurrences: T[] };

export function groupEventsBySeries<
  T extends { id: string; title: string; startDate: string | null; recurrenceSeriesId?: string | null }
>(events: T[]): EventGroup<T>[];
```

Behavior:
- Walk `events` in order. The first time a non-null `recurrenceSeriesId` is seen,
  emit a `series` placeholder at that position; later occurrences of the same series
  attach to it (do not emit again).
- Null-series events and single-occurrence series emit `{ type: 'single' }`.
- `occurrences` sorted by `startDate` (nulls last). `title` taken from the first
  occurrence.
- Pure function, no React, no I/O — independently unit-testable.

Generic over the minimal shape so both `PortalEvent` and the admin `VolunteerEvent`
satisfy it.

## Volunteer portal

File: `frontend/src/pages/volunteerportal.tsx`, `EventsBrowser`, list view (~line 1908).

- Add `recurrenceSeriesId?: string | null` to the `PortalEvent` interface (line 50).
- Compute `groupEventsBySeries(events)` and render the result instead of
  `events.map`.
  - `single` → existing event card (unchanged markup).
  - `series` → a card showing: title, category, location, date range
    (first–last occurrence), "N dates", and a signed-up summary (e.g. "signed up for
    3 of 52"). A chevron toggles an inline accordion. Expanded: a scrollable list of
    occurrence rows — date · time · spots remaining · ✓ when the volunteer is signed
    up for that occurrence. Tapping a row calls the existing
    `setSelectedEvent(occurrence)`, which renders the existing `ShiftListView` for
    shifts and signup.
- Month / week calendar views are unchanged — they already place individual events
  per day.

## Admin events page

File: `frontend/src/pages/events.tsx`, card grid (~line 701).

- Group the **filtered list before pagination** so a series counts as one item
  toward the page size. (Today `paginatedEvents` slices raw events; instead group
  `filtered`, then paginate the groups.)
  - `single` → existing card (unchanged).
  - `series` → one card with the existing "Recurring" badge + "N dates" + date
    range. A chevron expands an inline list of occurrence dates; each row links to
    edit that occurrence via the existing `openBuilder(ev)`. Per-occurrence
    edit/delete remain reachable from the expanded rows.

## Testing

**Unit** (`eventGrouping.test.ts`):
- Series of N collapses to one `series` group with N date-sorted occurrences.
- Single-occurrence series → `single`.
- One-off (null series) events → `single`, untouched.
- Mixed list preserves incoming order by earliest occurrence.
- Empty input → empty output.

**Manual:**
- Portal: one "Kennel" entry → expand → 52 dates → pick a date → shifts → sign up;
  signed-up indicator reflects on the group summary.
- Admin: one "Kennel" card with "52 dates"; expand → occurrence list → edit one.

## Out of scope

- Bulk actions across a whole series (sign up for all, edit all) — future.
- Changing how recurring series are created/edited in `EventBuilder`.
- Any backend / query change.
