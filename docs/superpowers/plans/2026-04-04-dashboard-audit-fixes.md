# Dashboard Audit Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix all critical, major, minor, performance, code-quality, and security issues identified in the /dashboard full audit.

**Architecture:** 14 sequential tasks grouped by impact tier — crashes first, then data integrity, then UX/accessibility, then polish. Each task is self-contained and independently committable. No new dependencies needed. One new shared utility file (`lib/dateUtils.ts`) is added to eliminate duplicated date-safety logic.

**Tech Stack:** Next.js 14 (App Router), React 18, TanStack Query v5, Zustand v4, date-fns v3, Tailwind CSS, TypeScript 5, PWA service worker

---

## Files Modified / Created

| File | Action | Reason |
|------|--------|--------|
| `volunteerflow-pwa/components/ShiftCard.tsx` | Modify | C-1: `shiftEnd!` crash; C-3: `parseISO('')` crash |
| `volunteerflow-pwa/lib/dateUtils.ts` | **Create** | Shared `safeFormatDistance` to eliminate duplicate invalid-date logic |
| `volunteerflow-pwa/components/NotificationCenter.tsx` | Modify | C-2: date crash; M-3: keyboard/ARIA accessibility |
| `volunteerflow-pwa/app/(app)/dashboard/page.tsx` | Modify | C-2: date crash; C-6: error states; M-2: date filter guard; Mi-2/3: polish; P-1: useMemo |
| `volunteerflow-pwa/hooks/useMessages.ts` | Modify | C-4: remove `readIds` from query key; M-5: refetchIntervalInBackground |
| `volunteerflow-pwa/app/providers.tsx` | Modify | C-5: remove `AuthHydrator`; Q-4: fix `OfflineQueueFlusher` stale closure |
| `volunteerflow-pwa/app/(app)/layout.tsx` | Modify | M-1: blank screen flash between hydration and redirect |
| `volunteerflow-pwa/hooks/useProfile.ts` | Modify | Q-1: replace `useStore.setState` with `setUser` |
| `volunteerflow-pwa/app/layout.tsx` | Modify | Mi-4: remove `userScalable: false` (WCAG 1.4.4) |
| `volunteerflow-pwa/public/offline.html` | **Create** | M-4: SW precache fails if file is missing |

---

### Task 1: Fix ShiftCard Runtime Crashes

**Addresses:** C-1 (`shiftEnd!` crash), C-3 (`parseISO('')` crash)

**Files:**
- Modify: `volunteerflow-pwa/components/ShiftCard.tsx`

- [ ] **Step 1: Fix both crash sites**

Replace the entire content of `volunteerflow-pwa/components/ShiftCard.tsx`:

```tsx
'use client';

import { format, parseISO, isValid } from 'date-fns';
import { MapPin, Clock, CheckCircle } from 'lucide-react';
import { useCancelSignup } from '@/hooks/useEvents';
import type { MySignup } from '@/hooks/useEvents';
import clsx from 'clsx';

interface Props {
  signup: MySignup;
  showCancel?: boolean;
}

export default function ShiftCard({ signup, showCancel }: Props) {
  const { mutate: cancel, isPending } = useCancelSignup();

  const shiftDate = signup.date ? parseISO(signup.date) : null;
  const validDate = shiftDate && isValid(shiftDate);

  const startTime =
    signup.shiftStart ? new Date(signup.shiftStart) : null;
  const endTime =
    signup.shiftEnd ? new Date(signup.shiftEnd) : null;
  const validTimes =
    startTime && endTime && isValid(startTime) && isValid(endTime);

  return (
    <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-gray-100">
      <div className={clsx('h-1.5', signup.checkedIn ? 'bg-green-400' : 'bg-blue-500')} />
      <div className="p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 min-w-0">
            <p className="truncate font-semibold text-gray-900">{signup.eventTitle}</p>
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-gray-500">
              <span className="flex items-center gap-1">
                <Clock className="h-3 w-3 shrink-0" />
                {validDate ? format(shiftDate, 'EEE, MMM d') : 'Date TBD'}
                {validTimes && (
                  <>
                    {' · '}
                    {format(startTime, 'h:mm a')}–{format(endTime, 'h:mm a')}
                  </>
                )}
              </span>
              {signup.location && (
                <span className="flex items-center gap-1">
                  <MapPin className="h-3 w-3 shrink-0" />
                  {signup.location}
                </span>
              )}
            </div>
          </div>

          {signup.checkedIn ? (
            <div className="flex shrink-0 items-center gap-1 rounded-full bg-green-100 px-2.5 py-1 text-xs font-semibold text-green-700">
              <CheckCircle className="h-3.5 w-3.5" />
              In
            </div>
          ) : showCancel ? (
            <button
              onClick={() =>
                cancel({ eventId: signup.eventId, shiftId: signup.shiftId })
              }
              disabled={isPending}
              className="shrink-0 rounded-xl border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-50"
            >
              Cancel
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Verify**

Open the app and navigate to `/dashboard`. Confirm:
- Shifts with valid dates display correctly
- No console errors about `Invalid Date`
- Shifts where `shiftStart`/`shiftEnd` are missing show date only (no time range)

- [ ] **Step 3: Commit**

```bash
cd g:/volunteerflow-project/volunteerflow-pwa
git add components/ShiftCard.tsx
git commit -m "fix: guard ShiftCard against empty date and missing shiftEnd"
```

---

### Task 2: Create Shared Date Utility + Fix Announcement Date Crashes

**Addresses:** C-2 (`formatDistanceToNow` crash on empty `postedAt`), Q-3 (inconsistent `new Date` vs `parseISO`)

**Files:**
- Create: `volunteerflow-pwa/lib/dateUtils.ts`
- Modify: `volunteerflow-pwa/app/(app)/dashboard/page.tsx` (announcement render)
- Modify: `volunteerflow-pwa/components/NotificationCenter.tsx`

- [ ] **Step 1: Create shared safe date utility**

Create `volunteerflow-pwa/lib/dateUtils.ts`:

```ts
import { formatDistanceToNow, parseISO, isValid } from 'date-fns';

/**
 * Safely format a date string as "X ago / in X".
 * Returns `fallback` if the input is missing or invalid.
 */
export function safeFormatDistance(
  dateStr: string | null | undefined,
  fallback = 'Unknown date',
): string {
  if (!dateStr) return fallback;
  const parsed = parseISO(dateStr);
  if (!isValid(parsed)) return fallback;
  return formatDistanceToNow(parsed, { addSuffix: true });
}
```

- [ ] **Step 2: Update dashboard page announcement rendering**

In `volunteerflow-pwa/app/(app)/dashboard/page.tsx`, replace:
```tsx
import { formatDistanceToNow } from 'date-fns';
```
with:
```tsx
import { safeFormatDistance } from '@/lib/dateUtils';
```

And replace the `formatDistanceToNow` call in the announcements section (line ~123):
```tsx
// REMOVE:
{formatDistanceToNow(new Date(a.postedAt), {
  addSuffix: true,
})}

// REPLACE WITH:
{safeFormatDistance(a.postedAt)}
```

- [ ] **Step 3: Update NotificationCenter**

In `volunteerflow-pwa/components/NotificationCenter.tsx`, replace:
```tsx
import { formatDistanceToNow, parseISO } from 'date-fns';
```
with:
```tsx
import { safeFormatDistance } from '@/lib/dateUtils';
```

And replace the `formatDistanceToNow` call (line ~89):
```tsx
// REMOVE:
{formatDistanceToNow(parseISO(a.postedAt), {
  addSuffix: true,
})}

// REPLACE WITH:
{safeFormatDistance(a.postedAt)}
```

- [ ] **Step 4: Verify**

Run TypeScript check:
```bash
cd g:/volunteerflow-project/volunteerflow-pwa
npx tsc --noEmit
```
Expected: 0 errors.

Navigate to `/dashboard` with a mocked or real announcement that has `createdAt: null`. Confirm no crash.

- [ ] **Step 5: Commit**

```bash
git add lib/dateUtils.ts app/\(app\)/dashboard/page.tsx components/NotificationCenter.tsx
git commit -m "fix: create safeFormatDistance utility, prevent Invalid Date crash in announcements"
```

---

### Task 3: Fix `useAnnouncements` Query Key

**Addresses:** C-4 (`readIds` in queryKey causes refetch on every mark-as-read), M-5 (`refetchIntervalInBackground` missing)

**Files:**
- Modify: `volunteerflow-pwa/hooks/useMessages.ts`

- [ ] **Step 1: Rewrite `useMessages.ts`**

Replace the entire file content:

```ts
'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useStore } from '@/store';

export interface Announcement {
  id: number;
  title: string;
  body: string;
  pinned?: boolean;
  postedAt: string;     // mapped from createdAt
  authorName?: string;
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
```

Key changes:
- `queryKey` is now just `['announcements']` — stable, never causes an extra fetch
- `select` computes `isRead` from `readIds` without changing the cached raw data
- `refetchIntervalInBackground: false` stops polling when the tab is hidden

- [ ] **Step 2: Verify TypeScript**

```bash
cd g:/volunteerflow-project/volunteerflow-pwa
npx tsc --noEmit
```
Expected: 0 errors.

- [ ] **Step 3: Manual verification**

Open the app → NotificationCenter → mark an announcement as read. Open the network tab. Confirm **no new API call** to `/portal/announcements` fires on mark-as-read.

- [ ] **Step 4: Commit**

```bash
git add hooks/useMessages.ts
git commit -m "fix: remove readIds from announcements queryKey, use select for isRead derivation"
```

---

### Task 4: Remove Redundant `AuthHydrator` (Fix Dual Auth Storage Drift)

**Addresses:** C-5 (profile name reverts after update on page reload)

**Background:** Zustand's `persist` middleware already restores `user` from `vf-pwa-store` on every page load and calls `setHydrated()` via `onRehydrateStorage`. The `AuthHydrator` component redundantly reads from a _separate_ key (`vf_portal_user`) and can overwrite an up-to-date Zustand-persisted user with stale login-time data (e.g., after a profile name update).

**Files:**
- Modify: `volunteerflow-pwa/app/providers.tsx`

- [ ] **Step 1: Remove `AuthHydrator` from providers.tsx**

Replace the entire file content:

```tsx
'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { useEffect, useRef } from 'react';
import { useStore } from '@/store';
import { useFlushOfflineQueue } from '@/hooks/useCheckin';

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 1000 * 60,
        retry: (count, err) => {
          if (
            err instanceof Error &&
            'status' in err &&
            typeof (err as { status?: number }).status === 'number' &&
            [401, 403, 404].includes((err as { status: number }).status)
          )
            return false;
          return count < 2;
        },
      },
    },
  });
}

let browserQueryClient: QueryClient | undefined;
function getQueryClient() {
  if (typeof window === 'undefined') return makeQueryClient();
  browserQueryClient ??= makeQueryClient();
  return browserQueryClient;
}

// Flush offline check-in queue when back online.
// flush reference is stable via useRef to avoid re-registering the listener.
function OfflineQueueFlusher() {
  const flush = useFlushOfflineQueue();
  const flushRef = useRef(flush);
  flushRef.current = flush;

  useEffect(() => {
    const handler = () => flushRef.current();
    window.addEventListener('online', handler);
    return () => window.removeEventListener('online', handler);
  }, []); // empty dep array — handler always calls the latest flush via ref

  return null;
}

// Register service worker
function ServiceWorkerRegistrar() {
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js')
        .catch((err) => console.error('[SW] registration failed', err));
    }
  }, []);
  return null;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const qc = getQueryClient();
  return (
    <QueryClientProvider client={qc}>
      <OfflineQueueFlusher />
      <ServiceWorkerRegistrar />
      {children}
      {process.env.NODE_ENV === 'development' && (
        <ReactQueryDevtools initialIsOpen={false} />
      )}
    </QueryClientProvider>
  );
}
```

Changes:
- `AuthHydrator` removed entirely — Zustand `persist` middleware's `onRehydrateStorage` already calls `setHydrated()` and restores `user` from `vf-pwa-store`
- `OfflineQueueFlusher` now uses a `useRef` to hold the latest `flush` reference, so the `online` listener is registered once (empty dep array) but always calls the up-to-date function
- `getStoredUser` import removed (no longer needed)

- [ ] **Step 2: Verify TypeScript**

```bash
cd g:/volunteerflow-project/volunteerflow-pwa
npx tsc --noEmit
```
Expected: 0 errors.

- [ ] **Step 3: Manual verification**

1. Log in → navigate to dashboard → confirm it loads normally
2. Update profile name → refresh the page → confirm the updated name persists and is not reverted
3. Log out → log back in → confirm name is still correct

- [ ] **Step 4: Commit**

```bash
git add app/providers.tsx
git commit -m "fix: remove AuthHydrator — rely on zustand persist for user hydration; fix OfflineQueueFlusher stale closure"
```

---

### Task 5: Add Error States to All Dashboard Queries

**Addresses:** C-6 (silent failures show misleading zeros and empty states)

**Files:**
- Modify: `volunteerflow-pwa/app/(app)/dashboard/page.tsx`

- [ ] **Step 1: Add error destructuring and inline error UI**

Replace the entire content of `volunteerflow-pwa/app/(app)/dashboard/page.tsx`:

```tsx
'use client';

import { useMemo } from 'react';
import { useStore } from '@/store';
import { useMySignups } from '@/hooks/useEvents';
import { useProfile, useBadges } from '@/hooks/useProfile';
import { useAnnouncements } from '@/hooks/useMessages';
import ShiftCard from '@/components/ShiftCard';
import { Skeleton } from '@/components/Skeleton';
import NotificationCenter from '@/components/NotificationCenter';
import { safeFormatDistance } from '@/lib/dateUtils';
import { Bell, Calendar, Clock, Star, AlertCircle } from 'lucide-react';
import { useState } from 'react';
import Link from 'next/link';

export default function DashboardPage() {
  const user = useStore((s) => s.user);
  const { data: profile, isLoading: profileLoading, isError: profileError } = useProfile();
  const { data: badges } = useBadges();
  const { data: signups, isLoading: signupsLoading, isError: signupsError } = useMySignups();
  const { data: announcements } = useAnnouncements();
  const [showNotifs, setShowNotifs] = useState(false);

  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const allUpcomingShifts = useMemo(
    () =>
      (signups ?? []).filter(
        (s) => !s.checkedIn && s.date >= today,
      ),
    [signups, today],
  );

  const upcomingShifts = useMemo(() => allUpcomingShifts.slice(0, 3), [allUpcomingShifts]);

  const unreadCount = useMemo(
    () => (announcements ?? []).filter((a) => !a.isRead).length,
    [announcements],
  );

  return (
    <div className="min-h-full px-4 py-6">
      {/* Header */}
      <div className="mb-6 flex items-start justify-between">
        <div>
          <p className="text-sm text-gray-500">Good to see you,</p>
          <h1 className="text-xl font-bold text-gray-900">
            {user?.name?.split(' ')[0] ?? 'Volunteer'}
          </h1>
        </div>
        <button
          onClick={() => setShowNotifs(true)}
          className="relative rounded-xl bg-white p-2.5 shadow-sm ring-1 ring-gray-100"
          aria-label="Notifications"
        >
          <Bell className="h-5 w-5 text-gray-600" />
          {unreadCount > 0 && (
            <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>
      </div>

      {/* Stats row */}
      <div className="mb-6 grid grid-cols-3 gap-3">
        {profileLoading ? (
          <>
            <Skeleton className="h-20 rounded-2xl" />
            <Skeleton className="h-20 rounded-2xl" />
            <Skeleton className="h-20 rounded-2xl" />
          </>
        ) : profileError ? (
          <div className="col-span-3 flex items-center gap-2 rounded-2xl bg-red-50 p-3 text-xs text-red-600 ring-1 ring-red-100">
            <AlertCircle className="h-4 w-4 shrink-0" />
            Could not load your stats — pull to refresh.
          </div>
        ) : (
          <>
            <StatCard
              icon={<Clock className="h-4 w-4 text-blue-600" />}
              label="Hours"
              value={profile?.totalHours ?? 0}
            />
            <StatCard
              icon={<Star className="h-4 w-4 text-yellow-500" />}
              label="Badges"
              value={badges?.length ?? 0}
            />
            <StatCard
              icon={<Calendar className="h-4 w-4 text-green-600" />}
              label="Upcoming"
              value={allUpcomingShifts.length}
            />
          </>
        )}
      </div>

      {/* Upcoming shifts */}
      <section className="mb-6">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-500">
          Upcoming shifts
        </h2>
        {signupsLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-24 rounded-2xl" />
            <Skeleton className="h-24 rounded-2xl" />
            <Skeleton className="h-24 rounded-2xl" />
          </div>
        ) : signupsError ? (
          <div className="flex items-center gap-2 rounded-2xl bg-red-50 p-4 text-sm text-red-600 ring-1 ring-red-100">
            <AlertCircle className="h-4 w-4 shrink-0" />
            Could not load your shifts — check your connection.
          </div>
        ) : upcomingShifts.length === 0 ? (
          <div className="rounded-2xl bg-white p-5 text-center text-sm text-gray-400 shadow-sm ring-1 ring-gray-100">
            No upcoming shifts — browse the schedule to sign up!
          </div>
        ) : (
          <div className="space-y-3">
            {upcomingShifts.map((s) => (
              <ShiftCard key={s.id} signup={s} />
            ))}
          </div>
        )}
      </section>

      {/* Recent announcements */}
      {announcements && announcements.length > 0 && (
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500">
              Recent updates
            </h2>
            {announcements.length > 2 && (
              <Link
                href="/messages"
                className="text-xs font-medium text-blue-600 hover:underline"
              >
                View all
              </Link>
            )}
          </div>
          <div className="space-y-2">
            {announcements.slice(0, 2).map((a) => (
              <div
                key={a.id}
                className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-100"
              >
                <div className="flex items-start gap-3">
                  {!a.isRead && (
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-blue-500" />
                  )}
                  <div className={!a.isRead ? '' : 'pl-5'}>
                    <p className="text-sm font-medium text-gray-900">{a.title}</p>
                    <p className="mt-0.5 text-xs text-gray-500">
                      {safeFormatDistance(a.postedAt)}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {showNotifs && (
        <NotificationCenter onClose={() => setShowNotifs(false)} />
      )}
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl bg-white p-3 shadow-sm ring-1 ring-gray-100">
      {icon}
      <p className="mt-1 text-xl font-bold text-gray-900">{value}</p>
      <p className="text-[11px] text-gray-500">{label}</p>
    </div>
  );
}
```

Key changes in this file:
- `isError` checks for `profile` and `signups` — shows `AlertCircle` error banners
- `allUpcomingShifts` computed separately from `upcomingShifts` (slice of 3) — stat card now shows `allUpcomingShifts.length` (actual count, not max-3)
- Date filter uses ISO string comparison (`s.date >= today`) — timezone-safe
- `useMemo` on `allUpcomingShifts`, `upcomingShifts`, `unreadCount`, and `today`
- Skeleton count changed from 2 to 3 (matches max display count)
- "View all" link appears when there are more than 2 announcements
- `formatDistanceToNow` replaced with `safeFormatDistance` (from Task 2)
- `date-fns` direct import removed from this file
- `AlertCircle` icon imported

- [ ] **Step 2: Verify TypeScript**

```bash
cd g:/volunteerflow-project/volunteerflow-pwa
npx tsc --noEmit
```
Expected: 0 errors.

- [ ] **Step 3: Commit**

```bash
git add app/\(app\)/dashboard/page.tsx
git commit -m "fix: add error states, fix Upcoming stat count, add View All link, skeleton count, useMemo, timezone-safe date filter"
```

---

### Task 6: Create `public/offline.html`

**Addresses:** M-4 (SW `cache.addAll()` fails if `/offline.html` doesn't exist — service worker never installs)

**Files:**
- Create: `volunteerflow-pwa/public/offline.html`

- [ ] **Step 1: Create the offline page**

Create `volunteerflow-pwa/public/offline.html`:

```html
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>You're offline — VolunteerFlow</title>
    <style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body {
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
        background: #f9fafb;
        color: #111827;
        display: flex;
        align-items: center;
        justify-content: center;
        min-height: 100vh;
        padding: 1.5rem;
      }
      .card {
        background: #fff;
        border-radius: 1rem;
        box-shadow: 0 1px 3px rgba(0,0,0,.1);
        padding: 2rem 2.5rem;
        text-align: center;
        max-width: 360px;
        width: 100%;
      }
      .icon { font-size: 2.5rem; margin-bottom: 1rem; }
      h1 { font-size: 1.125rem; font-weight: 700; margin-bottom: 0.5rem; }
      p { font-size: 0.875rem; color: #6b7280; line-height: 1.5; }
      button {
        margin-top: 1.25rem;
        background: #2563eb;
        color: #fff;
        border: none;
        border-radius: 0.75rem;
        padding: 0.625rem 1.5rem;
        font-size: 0.875rem;
        font-weight: 600;
        cursor: pointer;
      }
      button:active { opacity: 0.85; }
    </style>
  </head>
  <body>
    <div class="card">
      <div class="icon">📶</div>
      <h1>You're offline</h1>
      <p>Check your connection and try again. Your sign-ups and check-ins will sync when you're back online.</p>
      <button onclick="window.location.reload()">Try again</button>
    </div>
  </body>
</html>
```

- [ ] **Step 2: Verify SW install**

Build the PWA and open the Network tab in DevTools. Reload the page and confirm the service worker installs without errors (no failed `cache.addAll` in the SW console).

- [ ] **Step 3: Commit**

```bash
git add public/offline.html
git commit -m "fix: create offline.html so service worker install doesn't fail"
```

---

### Task 7: Fix AppLayout Blank Screen Flash

**Addresses:** M-1 (brief blank white screen after hydration while redirect fires)

**Files:**
- Modify: `volunteerflow-pwa/app/(app)/layout.tsx`

- [ ] **Step 1: Replace `return null` with spinner**

Replace the entire file content:

```tsx
'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useStore } from '@/store';
import BottomNav from '@/components/BottomNav';
import InstallPrompt from '@/components/InstallPrompt';

function Spinner() {
  return (
    <div className="flex h-screen items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
    </div>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const user = useStore((s) => s.user);
  const isHydrated = useStore((s) => s.isHydrated);
  const router = useRouter();

  useEffect(() => {
    if (isHydrated && !user) {
      router.replace('/login');
    }
  }, [isHydrated, user, router]);

  // Show spinner while Zustand is hydrating from localStorage
  if (!isHydrated) return <Spinner />;

  // Show spinner while redirect is in-flight (prevents blank screen)
  if (!user) return <Spinner />;

  return (
    <div className="flex min-h-screen flex-col">
      <main className="flex-1 pb-safe overflow-auto">{children}</main>
      <BottomNav />
      <InstallPrompt />
    </div>
  );
}
```

- [ ] **Step 2: Verify**

Open the app while logged out, navigate directly to `/dashboard`. Confirm you see a spinner and are then redirected to `/login` with no white flash.

- [ ] **Step 3: Commit**

```bash
git add app/\(app\)/layout.tsx
git commit -m "fix: show spinner instead of null during redirect to prevent blank screen flash"
```

---

### Task 8: Add NotificationCenter Keyboard Accessibility

**Addresses:** M-3 (no Escape key, no focus trap, missing ARIA roles)

**Files:**
- Modify: `volunteerflow-pwa/components/NotificationCenter.tsx`

- [ ] **Step 1: Add Escape handler and ARIA attributes**

Replace the entire file content:

```tsx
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
```

Changes:
- Escape key closes the sheet (`keydown` listener)
- Focus moves to Close button on open (`useEffect` + `ref`)
- `role="dialog"` + `aria-modal="true"` + `aria-label="Notifications"` on the sheet
- `aria-hidden="true"` (string, not bare attribute) on backdrop and unread dot
- `safeFormatDistance` replaces `formatDistanceToNow(parseISO(...))` (Task 2)
- `date-fns` imports removed

- [ ] **Step 2: Verify TypeScript**

```bash
cd g:/volunteerflow-project/volunteerflow-pwa
npx tsc --noEmit
```
Expected: 0 errors.

- [ ] **Step 3: Commit**

```bash
git add components/NotificationCenter.tsx
git commit -m "fix: add Escape key, focus management, and ARIA dialog role to NotificationCenter"
```

---

### Task 9: Fix Viewport Accessibility (`userScalable: false`)

**Addresses:** Mi-4 (WCAG 1.4.4 — disabling user scaling is an accessibility violation)

**Files:**
- Modify: `volunteerflow-pwa/app/layout.tsx`

- [ ] **Step 1: Remove `userScalable: false` and `maximumScale: 1`**

In `volunteerflow-pwa/app/layout.tsx`, replace:
```ts
export const viewport: Viewport = {
  themeColor: '#2563eb',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};
```
with:
```ts
export const viewport: Viewport = {
  themeColor: '#2563eb',
  width: 'device-width',
  initialScale: 1,
};
```

Note: iOS input zoom (font-size < 16px) is already prevented by the `font-size: 16px` rule in `globals.css`, so removing `maximumScale` does not re-introduce that issue.

- [ ] **Step 2: Verify TypeScript**

```bash
cd g:/volunteerflow-project/volunteerflow-pwa
npx tsc --noEmit
```
Expected: 0 errors.

- [ ] **Step 3: Commit**

```bash
git add app/layout.tsx
git commit -m "fix: remove userScalable:false — accessibility violation per WCAG 1.4.4"
```

---

### Task 10: Fix `useUpdateProfile` Store Mutation

**Addresses:** Q-1 (`useStore.setState` called directly in mutation callback instead of using the bound action)

**Files:**
- Modify: `volunteerflow-pwa/hooks/useProfile.ts`

- [ ] **Step 1: Replace `useStore.setState` with `setUser`**

In `volunteerflow-pwa/hooks/useProfile.ts`, replace the `useUpdateProfile` function:

```ts
export function useUpdateProfile() {
  const qc = useQueryClient();
  const setUser = useStore((s) => s.setUser);
  const currentUser = useStore((s) => s.user);

  return useMutation<ProfileData, Error, ProfileUpdatePayload>({
    mutationFn: async (data) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const raw = await api.put<Record<string, any>>('/portal/profile', data);
      return mapProfile(raw);
    },
    onSuccess: (updated) => {
      qc.setQueryData(['profile'], updated);
      // Use the store action instead of reaching into useStore.setState directly
      if (currentUser) {
        setUser({ ...currentUser, name: updated.name });
      }
    },
  });
}
```

- [ ] **Step 2: Verify TypeScript**

```bash
cd g:/volunteerflow-project/volunteerflow-pwa
npx tsc --noEmit
```
Expected: 0 errors.

- [ ] **Step 3: Commit**

```bash
git add hooks/useProfile.ts
git commit -m "refactor: use setUser action instead of useStore.setState in useUpdateProfile"
```

---

### Task 11: Dynamic Import for NotificationCenter

**Addresses:** P-2 (NotificationCenter statically imported, only used on demand)

**Files:**
- Modify: `volunteerflow-pwa/app/(app)/dashboard/page.tsx`

- [ ] **Step 1: Convert to dynamic import**

In `volunteerflow-pwa/app/(app)/dashboard/page.tsx`, replace:
```tsx
import NotificationCenter from '@/components/NotificationCenter';
```
with:
```tsx
import dynamic from 'next/dynamic';

const NotificationCenter = dynamic(
  () => import('@/components/NotificationCenter'),
  { ssr: false },
);
```

The `ssr: false` is required because `NotificationCenter` uses `useEffect` with `document.body.style` manipulation and must not render server-side.

- [ ] **Step 2: Verify TypeScript + build**

```bash
cd g:/volunteerflow-project/volunteerflow-pwa
npx tsc --noEmit
npm run build
```
Expected: 0 TypeScript errors, clean build.

- [ ] **Step 3: Commit**

```bash
git add app/\(app\)/dashboard/page.tsx
git commit -m "perf: lazy-load NotificationCenter with next/dynamic"
```

---

## Self-Review Checklist

### Spec Coverage
- [x] C-1: `shiftEnd!` crash → Task 1
- [x] C-2: `formatDistanceToNow` crash → Task 2
- [x] C-3: `parseISO('')` crash → Task 1
- [x] C-4: `readIds` in query key → Task 3
- [x] C-5: Dual auth storage drift → Task 4
- [x] C-6: No error states → Task 5
- [x] M-1: Blank screen flash → Task 7
- [x] M-3: NotificationCenter keyboard accessibility → Task 8
- [x] M-4: Missing `offline.html` → Task 6
- [x] M-5: `refetchIntervalInBackground` → Task 3
- [x] Mi-2: No "View all" link → Task 5
- [x] Mi-3: Skeleton count mismatch → Task 5
- [x] Mi-4: `userScalable: false` → Task 9
- [x] P-1: `useMemo` for derived values → Task 5
- [x] P-2: Dynamic import NotificationCenter → Task 11
- [x] Q-1: `useStore.setState` in mutation → Task 10
- [x] Q-3: Inconsistent date parsing → Task 2 (shared utility)
- [x] Q-4: `OfflineQueueFlusher` stale closure → Task 4
- [x] M-2: Date filter timezone bug → Task 5 (ISO string comparison)

### Items not included (by design)
- **P-3 (SW cache versioning):** Requires a build pipeline change (inject hash into sw.js). Deferred — not a runtime crash, requires CI integration beyond scope of this fix pass.
- **S-1 (JWT in localStorage):** Systemic architectural decision; requires backend changes (httpOnly cookies). Out of scope for a single audit fix pass.
- **S-2/S-3 (CSP, SW caches auth pages):** S-2 is not applicable (Bearer token, not cookies). S-3 is low-risk for App Router (HTML shell only). Out of scope.
- **Mi-5 (no user shape validation):** After Task 4 (removing `AuthHydrator`), `vf_portal_user` is no longer read, eliminating this risk entirely.

### Placeholder Scan
- No TBD / TODO / "implement later" present
- All code blocks contain complete, runnable code
- All file paths are exact and consistent across tasks

### Type Consistency
- `safeFormatDistance` signature: `(dateStr: string | null | undefined, fallback?: string) => string` — consistent across Tasks 2, 5, 8
- `Announcement` type in `useMessages.ts`: `isRead` field retained — consistent with Task 5 usage in dashboard
- `RawAnnouncement` type is internal to `useMessages.ts` — not exposed

---

**Plan complete and saved to `docs/superpowers/plans/2026-04-04-dashboard-audit-fixes.md`.**

**Two execution options:**

**1. Subagent-Driven (recommended)** — fresh subagent per task, review between tasks, fast iteration

**2. Inline Execution** — execute tasks in this session using `superpowers:executing-plans`

**Which approach?**
