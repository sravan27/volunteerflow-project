# Staff Ticket Dropdown — Design Spec
**Date:** 2026-04-07

## Overview

Add a support ticket button to the org dashboard header bar, next to the existing feedback button. Clicking it opens a dropdown panel where org users can view their current open tickets and create new ones — without leaving the dashboard.

## Architecture

- **New component:** `src/components/TicketsDropdown.tsx`
  - Self-contained: manages its own data fetching, view state (list / form), and dismiss logic
  - Loaded via `dynamic()` in `Header.tsx` (same pattern as `FeedbackModal`)
- **Modified:** `src/components/Header.tsx`
  - Adds a `LifeBuoy` icon button between the feedback button and the notifications button
  - Manages `isTicketsOpen` boolean state, passes to `TicketsDropdown`
  - Shows a red dot badge on the icon when there are active tickets (open / pending / in_progress)

## Header Button

- Icon: `LifeBuoy` from lucide-react
- Positioned between the existing `MessageSquare` (feedback) and `Bell` (notifications) buttons
- Same styling: `p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full transition-colors`
- Badge: small red dot (`absolute top-1 right-1 w-2 h-2 rounded-full bg-red-500`) shown when `activeCount > 0`
- `activeCount` is fetched once on mount by `Header.tsx` via `api.get('/tickets?limit=1&status=open')` — just enough to know if a badge is needed; the full list is loaded by the dropdown itself

## Dropdown Panel

Anchored below the button, right-aligned to the button. Width: 380px. Max-height: 480px with overflow-y scroll on the ticket list. Styled consistent with the rest of the header area (white / dark:neutral-900, border, shadow).

### View states

**1. List view (default)**

- Fetches `GET /tickets?limit=10` filtered to statuses: `open`, `pending`, `in_progress`
- Shows tickets sorted by most-recently-updated
- Each row:
  - Subject (truncated, links to `/support/[id]`)
  - Status badge using the same `STATUS_COLOR` map from `/support.tsx`
  - `relTime(updated_at)` timestamp
- Loading skeleton while fetching
- Footer row: "View all →" link to `/support` | "+ New Ticket" button (switches to form view)

**2. Empty state**

- Shown when ticket list is empty
- Message: "No open tickets"
- Prominent "Open a ticket" button that switches to the form view

**3. New ticket form view**

- Replaces the list (no modal, same panel)
- Fields: Subject (text input), Description (textarea, 4 rows), Category (select), Priority (select)
- Same options as the existing `NewTicketForm` in `support.tsx`
- Cancel button → back to list view (no refetch)
- Submit → `POST /tickets` → on success: refetch list, switch to list view, update badge count
- Error message shown inline on failure

### Dismiss behaviour

- Click outside the panel → close
- Escape key → close
- Navigating via a ticket link → panel stays open (navigation handles itself); no special close needed

## Data / API

No backend changes required. Reuses existing endpoints:

| Action | Endpoint |
|--------|----------|
| Fetch active tickets | `GET /tickets?limit=10` (org-authenticated via `api`) |
| Badge count check | `GET /tickets?limit=1&status=open` |
| Create ticket | `POST /tickets` with `{ subject, description, priority, category }` |

The `api` client in `src/lib/api.ts` already handles org authentication.

## Files Changed

| File | Change |
|------|--------|
| `src/components/TicketsDropdown.tsx` | New component |
| `src/components/Header.tsx` | Add button + badge + dynamic import of TicketsDropdown |

## Out of Scope

- Closing, replying to, or updating tickets from the dropdown (users go to `/support/[id]` for that)
- Staff-side changes (staff already have `/staff/tickets`)
- Closed tickets are not shown in the dropdown
