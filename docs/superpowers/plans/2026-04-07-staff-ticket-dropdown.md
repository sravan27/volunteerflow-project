# Staff Ticket Dropdown Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a support ticket button to the org dashboard header that opens a dropdown panel showing the org's active tickets and allowing them to create new ones.

**Architecture:** A new `TicketsDropdown.tsx` component handles all state (fetch, view switching, form submission). `Header.tsx` dynamically imports it (same pattern as `FeedbackModal`) and provides a `LifeBuoy` icon button with a red badge dot when active tickets exist. The dropdown fetches from the existing `/tickets` org API — no backend changes needed.

**Tech Stack:** Next.js 14 Pages Router, React 18, TypeScript, Tailwind CSS, lucide-react, `api` client from `@/lib/api`

---

## File Map

| File | Action | Responsibility |
|------|--------|----------------|
| `src/components/TicketsDropdown.tsx` | **Create** | Dropdown panel — list view, empty state, new ticket form, click-outside/Escape dismiss |
| `src/components/Header.tsx` | **Modify** | Add `LifeBuoy` button + badge, dynamic import TicketsDropdown, wire open state |

---

## Task 1: Create `TicketsDropdown.tsx`

**Files:**
- Create: `volunteerflow/frontend/src/components/TicketsDropdown.tsx`

- [ ] **Step 1: Create the file with the full component**

```tsx
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { api, ApiError } from '@/lib/api';

interface Ticket {
  id: string;
  subject: string;
  status: 'open' | 'pending' | 'in_progress' | 'resolved' | 'closed';
  priority: 'low' | 'normal' | 'high' | 'urgent';
  category: string;
  message_count: number;
  updated_at: string;
}

const STATUS_COLOR: Record<string, string> = {
  open:        'bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-400',
  pending:     'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400',
  in_progress: 'bg-purple-100 text-purple-700 dark:bg-purple-500/15 dark:text-purple-400',
  resolved:    'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400',
  closed:      'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-500',
};

const STATUS_LABEL: Record<string, string> = {
  open: 'Open',
  pending: 'Pending reply',
  in_progress: 'In progress',
  resolved: 'Resolved',
  closed: 'Closed',
};

function relTime(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 2) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

interface TicketsDropdownProps {
  isOpen: boolean;
  onClose: () => void;
  onActiveCountChange: (count: number) => void;
}

export default function TicketsDropdown({ isOpen, onClose, onActiveCountChange }: TicketsDropdownProps) {
  const [view, setView] = useState<'list' | 'form'>('list');
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Form state
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('general');
  const [priority, setPriority] = useState('normal');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const panelRef = useRef<HTMLDivElement>(null);

  const fetchTickets = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.get<{ tickets: Ticket[]; total: number }>('/tickets?limit=10');
      const active = (data.tickets ?? []).filter(t => t.status !== 'closed' && t.status !== 'resolved');
      setTickets(active);
      onActiveCountChange(active.length);
    } catch {
      setError('Failed to load tickets');
    } finally {
      setLoading(false);
    }
  }, [onActiveCountChange]);

  useEffect(() => {
    if (isOpen) {
      setView('list');
      fetchTickets();
    }
  }, [isOpen, fetchTickets]);

  // Dismiss on click outside
  useEffect(() => {
    if (!isOpen) return;
    function handleMouseDown(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        onClose();
      }
    }
    document.addEventListener('mousedown', handleMouseDown);
    return () => document.removeEventListener('mousedown', handleMouseDown);
  }, [isOpen, onClose]);

  // Dismiss on Escape
  useEffect(() => {
    if (!isOpen) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  function openForm() {
    setSubject('');
    setDescription('');
    setCategory('general');
    setPriority('normal');
    setFormError('');
    setView('form');
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!subject.trim() || !description.trim()) return;
    setSaving(true);
    setFormError('');
    try {
      await api.post('/tickets', {
        subject: subject.trim(),
        description: description.trim(),
        priority,
        category,
      });
      setSubject('');
      setDescription('');
      setCategory('general');
      setPriority('normal');
      setView('list');
      await fetchTickets();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Failed to create ticket');
    } finally {
      setSaving(false);
    }
  }

  if (!isOpen) return null;

  return (
    <div
      ref={panelRef}
      className="absolute right-0 top-full mt-2 w-[380px] bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-xl z-50 overflow-hidden"
    >
      {/* Panel header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-neutral-100 dark:border-neutral-800">
        <span className="text-sm font-semibold text-neutral-900 dark:text-white">
          {view === 'list' ? 'Support Tickets' : 'New Ticket'}
        </span>
        {view === 'form' && (
          <button
            type="button"
            onClick={() => setView('list')}
            className="text-xs text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300"
          >
            ← Back
          </button>
        )}
      </div>

      {view === 'list' ? (
        <>
          <div className="max-h-[340px] overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800">
            {loading && (
              <div className="px-4 py-8 text-center text-sm text-neutral-400">Loading…</div>
            )}
            {!loading && error && (
              <div className="px-4 py-4 text-sm text-red-500">{error}</div>
            )}
            {!loading && !error && tickets.length === 0 && (
              <div className="px-4 py-10 text-center">
                <p className="text-sm text-neutral-500 mb-3">No open tickets</p>
                <button
                  type="button"
                  onClick={openForm}
                  className="px-4 py-2 text-sm bg-primary-600 hover:bg-primary-500 text-white rounded-lg font-medium"
                >
                  Open a ticket
                </button>
              </div>
            )}
            {!loading && !error && tickets.map(t => (
              <Link
                key={t.id}
                href={`/support/${t.id}`}
                onClick={onClose}
                className="flex items-start gap-3 px-4 py-3 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition group"
              >
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-neutral-900 dark:text-white truncate group-hover:text-primary-600 dark:group-hover:text-primary-400">
                    {t.subject}
                  </p>
                  <p className="text-xs text-neutral-400 mt-0.5">{relTime(t.updated_at)}</p>
                </div>
                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium shrink-0 mt-0.5 ${STATUS_COLOR[t.status] ?? STATUS_COLOR.closed}`}>
                  {STATUS_LABEL[t.status] ?? t.status}
                </span>
              </Link>
            ))}
          </div>

          {tickets.length > 0 && (
            <div className="flex items-center justify-between px-4 py-2.5 border-t border-neutral-100 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/80">
              <Link
                href="/support"
                onClick={onClose}
                className="text-xs text-neutral-500 hover:text-primary-600 dark:hover:text-primary-400"
              >
                View all tickets →
              </Link>
              <button
                type="button"
                onClick={openForm}
                className="text-xs font-medium text-primary-600 dark:text-primary-400 hover:underline"
              >
                + New Ticket
              </button>
            </div>
          )}
        </>
      ) : (
        <form onSubmit={handleSubmit} className="p-4 space-y-3">
          <div>
            <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400 block mb-1">
              Subject
            </label>
            <input
              required
              className="w-full border border-neutral-200 dark:border-neutral-700 bg-transparent rounded-lg px-3 py-2 text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500"
              placeholder="Brief summary of your issue"
              value={subject}
              onChange={e => setSubject(e.target.value)}
            />
          </div>
          <div>
            <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400 block mb-1">
              Description
            </label>
            <textarea
              required
              rows={4}
              className="w-full border border-neutral-200 dark:border-neutral-700 bg-transparent rounded-lg px-3 py-2 text-sm text-neutral-900 dark:text-white resize-none focus:outline-none focus:ring-2 focus:ring-primary-500"
              placeholder="Describe your issue in detail"
              value={description}
              onChange={e => setDescription(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400 block mb-1">
                Category
              </label>
              <select
                className="w-full border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 rounded-lg px-3 py-2 text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500"
                value={category}
                onChange={e => setCategory(e.target.value)}
              >
                <option value="general">General</option>
                <option value="billing">Billing</option>
                <option value="technical">Technical</option>
                <option value="account">Account</option>
                <option value="feature_request">Feature Request</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400 block mb-1">
                Priority
              </label>
              <select
                className="w-full border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 rounded-lg px-3 py-2 text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500"
                value={priority}
                onChange={e => setPriority(e.target.value)}
              >
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
          </div>
          {formError && <p className="text-xs text-red-500">{formError}</p>}
          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => setView('list')}
              className="flex-1 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 text-sm hover:bg-neutral-50 dark:hover:bg-neutral-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !subject.trim() || !description.trim()}
              className="flex-1 py-2 rounded-lg bg-primary-600 hover:bg-primary-500 text-white font-semibold text-sm disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {saving ? 'Creating…' : 'Create Ticket'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
cd volunteerflow/frontend && npx tsc --noEmit 2>&1 | grep TicketsDropdown
```

Expected: no output (no errors for the new file).

- [ ] **Step 3: Commit**

```bash
cd volunteerflow/frontend && git add src/components/TicketsDropdown.tsx
git commit -m "feat: add TicketsDropdown component for header ticket panel"
```

---

## Task 2: Wire `TicketsDropdown` into `Header.tsx`

**Files:**
- Modify: `volunteerflow/frontend/src/components/Header.tsx`

- [ ] **Step 1: Update imports — add `LifeBuoy` and dynamic import**

Replace the existing import block at the top of `Header.tsx`:

```tsx
'use client';

import { Bell, Search, User, Moon, Sun, LogOut, MessageSquare, LifeBuoy } from 'lucide-react';
import { useTheme } from '@/context/ThemeContext';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import dynamic from 'next/dynamic';

const FeedbackModal = dynamic(() => import('./FeedbackModal'), { ssr: false });
const TicketsDropdown = dynamic(() => import('./TicketsDropdown'), { ssr: false });
```

- [ ] **Step 2: Add state for the tickets panel**

In the `Header` function body, after the existing `isFeedbackOpen` state line, add:

```tsx
const [isTicketsOpen, setIsTicketsOpen] = useState(false);
const [activeTicketCount, setActiveTicketCount] = useState(0);
```

- [ ] **Step 3: Add the ticket button with badge and dropdown**

In the JSX, replace the `{/* Feedback */}` button block with the following (Feedback button stays, Tickets button is added after it):

```tsx
          {/* Feedback */}
          <button
            onClick={() => setIsFeedbackOpen(true)}
            className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full transition-colors"
            aria-label="Send feedback"
          >
            <MessageSquare className="w-[18px] h-[18px] text-neutral-500 dark:text-neutral-400" />
          </button>

          {/* Support tickets */}
          <div className="relative">
            <button
              onClick={() => setIsTicketsOpen(o => !o)}
              className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full transition-colors relative"
              aria-label="Support tickets"
            >
              <LifeBuoy className="w-[18px] h-[18px] text-neutral-500 dark:text-neutral-400" />
              {activeTicketCount > 0 && (
                <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-red-500" aria-hidden="true" />
              )}
            </button>
            <TicketsDropdown
              isOpen={isTicketsOpen}
              onClose={() => setIsTicketsOpen(false)}
              onActiveCountChange={setActiveTicketCount}
            />
          </div>
```

- [ ] **Step 4: Verify the full updated `Header.tsx` JSX section looks correct**

The `<div className="flex items-center gap-1">` should now contain buttons in this order:
1. Dark mode toggle
2. Feedback (`MessageSquare`)
3. Tickets (`LifeBuoy`) — wrapped in `relative` div with dropdown
4. Notifications (`Bell`)
5. Logout (`LogOut`)
6. User avatar

The bottom of the return (after `</header>`) should have both modals:
```tsx
    <FeedbackModal isOpen={isFeedbackOpen} onClose={() => setIsFeedbackOpen(false)} />
    </>
```
(TicketsDropdown renders inside the relative wrapper, not here)

- [ ] **Step 5: Verify TypeScript compiles clean**

```bash
cd volunteerflow/frontend && npx tsc --noEmit 2>&1 | grep -E "Header|TicketsDropdown"
```

Expected: no output.

- [ ] **Step 6: Run the dev server and verify manually**

```bash
cd volunteerflow/frontend && npm run dev
```

Manual checklist:
- [ ] `LifeBuoy` icon appears in the header between the feedback and notifications buttons
- [ ] Clicking the icon toggles the dropdown open/closed
- [ ] Red dot badge appears when active tickets exist (or is absent when none)
- [ ] List view shows open/pending/in-progress tickets with status badges and timestamps
- [ ] Empty state shows "No open tickets" + "Open a ticket" button
- [ ] "Open a ticket" / "+ New Ticket" switches to the form view
- [ ] "← Back" and "Cancel" both return to the list view without fetching
- [ ] Form submits and creates a ticket, then refreshes the list
- [ ] Form shows inline error on API failure
- [ ] Clicking a ticket row navigates to `/support/[id]` and closes the dropdown
- [ ] "View all tickets →" navigates to `/support` and closes the dropdown
- [ ] Clicking outside the panel closes it
- [ ] Pressing Escape closes it
- [ ] Dark mode looks correct throughout

- [ ] **Step 7: Commit**

```bash
cd volunteerflow/frontend && git add src/components/Header.tsx
git commit -m "feat: add support ticket button and dropdown to dashboard header"
```
