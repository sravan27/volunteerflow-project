# Owner Dashboard — Design Spec
**Date:** 2026-04-15
**Status:** Approved

---

## Summary

A private, owner-only command center at `/staff/owner` that consolidates revenue intelligence, org health, acquisition tracking, financial snapshots, and platform vitals in one place. Supplements (does not replace) the existing `/staff/metrics` page. Accessible exclusively to `staff_users.is_system_owner = true` users.

---

## Decisions Made

| Question | Decision |
|----------|----------|
| Route | `/staff/owner` — inside existing staff section |
| Auth | Existing staff httpOnly cookie + `is_system_owner` check |
| Scope | Supplement `/staff/metrics`, not replace it |
| Acquisition | Full UTM capture added to signup flow |
| Health score | `health_score` + `health_status` columns on `users` table |
| Layout | Tabbed sections, shared KPI strip at top |

---

## Architecture

### Route & Layout

- **File:** `frontend/src/pages/staff/owner.tsx`
- **Layout:** `StaffLayout` + `StaffSidebar` (no new layout code)
- **Sidebar entry:** "Owner Dashboard" link rendered only when `staffUser.isSystemOwner === true`
- **Time range filter:** sticky below KPI strip, shared across all tabs via React state. Options: `7d | 30d | 90d | 12m`
- **Tabs:** `Overview | Revenue | Health | Acquisition | Financial | Platform`
- **Deep linking:** active tab persisted via `?tab=revenue` query param

### Frontend Auth Guard

Three-state pattern (matches existing staff pages):

```
isLoading          → full-page spinner
!isAuthenticated   → redirect /staff/login
!isSystemOwner     → redirect /staff
isSystemOwner      → render dashboard
```

`isSystemOwner` read from `staffUser` in `StaffAuthContext`. The context already stores this from the JWT/session.

### Backend Auth Middleware

New `requireSystemOwner(pool)` middleware in `backend/src/staff/middleware.js`:

1. Calls `requireStaffAuth(pool)` — validates httpOnly cookie + session (existing)
2. Checks `req.staffUser.isSystemOwner === true` — returns 403 if not

~10 lines, zero new session logic.

### Backend Endpoints

All prefixed `/api/staff/owner/*`, mounted in `backend/src/staff/index.js`:

| Tab | Endpoint | Notes |
|-----|----------|-------|
| KPI strip + Overview | `GET /api/staff/owner/overview?range=` | Loaded on page mount |
| Revenue | `GET /api/staff/owner/revenue?range=` | Loaded on tab activate |
| Health | `GET /api/staff/owner/health?range=` | Loaded on tab activate |
| Acquisition | `GET /api/staff/owner/acquisition?range=` | Loaded on tab activate |
| Financial | `GET /api/staff/owner/financial?range=` | Loaded on tab activate |
| Platform | `GET /api/staff/owner/platform` | No range — live state |
| Health recompute | `POST /api/staff/owner/health/recompute` | Manual trigger |

Valid ranges: `7d`, `30d`, `90d`, `12m`. Backend validates against an allowlist (same pattern as `staff/metrics.js`).

Each endpoint uses CTEs for all aggregations in a single query. No mega-query shared across endpoints.

---

## Data Layer

### schema_v6.sql (new file)

Safe to re-run. Follows existing naming conventions.

#### Acquisition attribution columns on `users`

```sql
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS utm_source   TEXT,
  ADD COLUMN IF NOT EXISTS utm_medium   TEXT,
  ADD COLUMN IF NOT EXISTS utm_campaign TEXT,
  ADD COLUMN IF NOT EXISTS utm_term     TEXT,
  ADD COLUMN IF NOT EXISTS utm_content  TEXT,
  ADD COLUMN IF NOT EXISTS referrer     TEXT;
```

#### Health score columns on `users`

```sql
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS health_score      INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS health_status     TEXT NOT NULL DEFAULT 'Healthy'
    CHECK (health_status IN ('Healthy','Watch','At Risk','Critical')),
  ADD COLUMN IF NOT EXISTS health_updated_at TIMESTAMPTZ;
```

#### `analytics_events` table

```sql
CREATE TABLE IF NOT EXISTS analytics_events (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_id     TEXT,
  event_type  TEXT NOT NULL,
  metadata    JSONB DEFAULT '{}',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_analytics_events_org_id     ON analytics_events(org_id);
CREATE INDEX IF NOT EXISTS idx_analytics_events_event_type ON analytics_events(event_type);
CREATE INDEX IF NOT EXISTS idx_analytics_events_created_at ON analytics_events(created_at DESC);
```

### Analytics Events Tracked

Inserted via a lightweight `trackEvent(pool, orgId, userId, eventType, metadata)` helper:

| Event | Where inserted |
|-------|---------------|
| `organization_created` | `POST /api/auth/register` |
| `user_login` | `POST /api/auth/login` |
| `event_created` | `POST /api/events` |
| `volunteer_created` | `POST /api/volunteers` |
| `application_submitted` | `POST /api/applications` |
| `hours_logged` | `POST /api/hours` |
| `subscription_started` | Stripe/PayPal webhook handlers |
| `subscription_upgraded` | Stripe/PayPal webhook handlers |
| `subscription_canceled` | Stripe/PayPal webhook handlers |
| `support_ticket_created` | `POST /api/tickets` |

The helper uses `setImmediate` so event inserts never block the response.

### Acquisition Capture — Signup Flow

**Backend:** `POST /api/auth/register` accepts optional fields: `utmSource`, `utmMedium`, `utmCampaign`, `utmTerm`, `utmContent`, `referrer`. All sanitized (string, max 255 chars, null if absent). Stored snake_case in DB.

**Frontend:** `signup.tsx` reads UTM params from `window.location.search` on mount, falls back to `sessionStorage` (set by landing page). Passes to register API call.

### Health Score Formula

Computed server-side by `POST /api/staff/owner/health/recompute` and on a scheduled basis (manual cron or background job trigger). Stored in `users.health_score` and `users.health_status`.

| Signal | Max pts | Logic |
|--------|---------|-------|
| Login recency | 30 | Last user login: ≤7d=30, ≤30d=20, ≤90d=10, older=0 |
| Feature usage | 30 | `analytics_events` count in last 30d, capped at 30 |
| Support issues | 20 | Start at 20, deduct 5 per open/pending ticket (floor 0) |
| Subscription state | 20 | active=20, trial=10, suspended=5, cancelled=0 |

**Status thresholds:**
- 75–100 → Healthy
- 50–74 → Watch
- 25–49 → At Risk
- 0–24 → Critical

No new views. All revenue/churn/feature queries computed inline via CTEs.

---

## Security

### What is protected

- Frontend: `owner.tsx` redirects non-owners immediately
- Sidebar: link not rendered for non-owners
- Backend: `requireSystemOwner` middleware on every `/api/staff/owner/*` route
- No org admin or regular staff user can access any owner endpoint

### What is NOT done (intentionally)

- No separate auth system — reuses existing staff session infrastructure
- No additional rate limiting beyond what `requireStaffAuth` already enforces

---

## UI Design

### KPI Strip (always visible)

Six stat cards above the tab strip. Data from Overview endpoint, loaded on page mount:

| Card | Value |
|------|-------|
| MRR | Current calendar-month paid invoices |
| Active Orgs | `status = 'active'` count |
| Trial Orgs | `status = 'trial'` count |
| Churned (period) | Cancelled in selected range |
| Avg Health Score | Mean across active orgs |
| New Signups (period) | New orgs in selected range |

### Tab: Overview

- MRR trend line (reuses `MrrTrendChart`)
- Signups trend bar (reuses `SignupsChart`)
- Plan distribution donut (reuses `PlanDistributionChart`)
- Org health breakdown ring (reuses `OrgHealthChart`)
- Recent activity feed: last 10 `analytics_events` across all orgs (event type + org name + timestamp)

### Tab: Revenue

- MRR vs prior period (% delta badge)
- ARR projection (MRR × 12)
- Revenue by plan table (Discover / Grow / Enterprise: count, MRR, % of total)
- Revenue by billing cycle (monthly vs annual)
- Invoice volume chart (paid / failed / pending) over time
- Top 10 highest-value orgs table (org name, plan, MRR contribution)

### Tab: Health

- Health status distribution (counts: Healthy / Watch / At Risk / Critical)
- At-risk orgs table sorted by `health_score ASC` — columns: org name, plan badge, health status badge, score, last login, open tickets. Row links to `/staff/orgs/[id]`
- "Recompute Scores" button → `POST /api/staff/owner/health/recompute`

### Tab: Acquisition

- Signup funnel: Visited (not tracked) → Signed up → Trial → Converted
- Source breakdown table: `utm_source` → signups, trials, conversions, conversion rate %
- Channel chart: `utm_medium` distribution
- Campaign table: `utm_campaign` → signups, conversions
- Top referrers list (top 10 `referrer` values)
- Orgs with no attribution shown as "Direct / Unknown"

### Tab: Financial

- Monthly revenue table (last 12 months): period, invoices paid, total revenue, new MRR, churned MRR, net MRR delta
- Lifetime value estimate: avg revenue per org × avg months active
- Outstanding / failed invoices: count + total amount owed
- Lifetime access orgs list (from `users.lifetime_access = true`)
- Trial conversion rate: trials started vs converted in period

### Tab: Platform

- Staff active sessions count (from `staff_sessions WHERE is_active = true`)
- Recent staff audit log (last 20 rows) — reuses `AuditLogTable` component
- Open support tickets count, urgents highlighted — links to `/staff/tickets`
- Unread alerts count — links to `/staff/alerts`
- DB ping latency (simple `SELECT 1` timing)

### UI Conventions

- Dark theme: `bg-gray-900`, `border-gray-800`, `text-amber-400` for key values
- Loading skeleton per tab (not full-page spinner)
- Empty state per section when no data exists
- Tables capped at 25 rows with "View all →" link to relevant staff page
- Tab state persisted in URL query param `?tab=`

---

## Files Created / Modified

### New files

| File | Purpose |
|------|---------|
| `backend/src/staff/schema_v6.sql` | UTM columns, health score columns, analytics_events table |
| `backend/src/staff/owner.js` | All `/api/staff/owner/*` route handlers |
| `backend/src/services/analyticsTracker.js` | `trackEvent()` helper used by existing routes |
| `frontend/src/pages/staff/owner.tsx` | Owner dashboard page |

### Modified files

| File | Change |
|------|--------|
| `backend/src/staff/middleware.js` | Add `requireSystemOwner()` |
| `backend/src/staff/index.js` | Mount `owner.js` routes |
| `backend/src/db.js` (or `initDb`) | Run schema_v6 on startup |
| `backend/src/routes/auth.js` | Capture UTM fields at register; insert `organization_created` event |
| `backend/src/routes/events.js` | Insert `event_created` analytics event |
| `backend/src/routes/volunteers.js` | Insert `volunteer_created` analytics event |
| `backend/src/routes/applications.js` | Insert `application_submitted` analytics event |
| `backend/src/routes/hours.js` | Insert `hours_logged` analytics event |
| `backend/src/routes/billing.js` | Insert subscription events from webhook handlers |
| `backend/src/routes/tickets.js` | Insert `support_ticket_created` analytics event |
| `frontend/src/pages/signup.tsx` | Read + store UTM params, pass to register API |
| `frontend/src/components/staff/StaffSidebar.tsx` | Add owner dashboard link (owner-only) |
| `frontend/src/context/StaffAuthContext.tsx` | Expose `isSystemOwner` flag |

---

## Out of Scope

- Sales pipeline / CRM: existing `/staff/crm` covers this; no duplication
- Custom date range picker: fixed presets (7d/30d/90d/12m) are sufficient
- Real-time updates / WebSockets: refresh on tab activate is sufficient
- Export to CSV/PDF: out of scope for this version
- Automated health score cron job: `recompute` button is sufficient for now
