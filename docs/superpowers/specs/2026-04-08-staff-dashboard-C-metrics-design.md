# Staff Dashboard — Sub-project C: Metrics Page
**Date:** 2026-04-08  
**Status:** Approved  
**Scope:** `/staff/metrics` page with snapshot KPI cards and trend charts, single backend endpoint, user-selectable time range, Recharts, new `metrics.view` permission

This is sub-project C of four (A: CRM → B: Alerts → **C: Metrics** → D: PDF Reports).

---

## 1. Permission

### New permission key
- `metrics.view` — access to `/staff/metrics` page and `GET /api/staff/metrics`

### Seeded roles (via `schema_v5.sql` migration)
| Role | `metrics.view` |
|---|---|
| Owner | ✓ |
| Super Admin | ✓ |
| Admin | ✓ |
| Manager | — |

Add to `staffPermissions.ts` frontend constant: `METRICS_VIEW: 'metrics.view'`

The existing `dashboard.view_management_metrics` permission and the homepage's `ManagementMetrics` component are **not changed** by this sub-project.

---

## 2. Database Schema

**No new tables.** All data comes from existing tables:

| Table | Columns used |
|---|---|
| `users` | `id`, `plan`, `status`, `created_at`, `activity_score`, `plan_updated_at` |
| `invoices` | `amount_cents`, `currency`, `created_at`, `status` (filter to `'paid'`), `provider` (both `stripe` and `paypal` included) |

Migration file `backend/src/staff/schema_v5.sql` adds only the permission seed:
```sql
UPDATE staff_roles
  SET permissions = permissions || '{"metrics.view": true}'::jsonb
  WHERE id IN ('role_owner', 'role_super_admin', 'role_admin');
```

---

## 3. Backend

### New file: `backend/src/staff/metrics.js`

Express router factory: `module.exports = function createMetricsRouter(pool) { ... }`

Mounted at `/api/staff/metrics` in `backend/src/staff/index.js`.

#### `GET /api/staff/metrics?range=30d|90d|12m`

**Auth:** `requireStaffAuth(pool)` + `requirePermission('metrics.view', pool)`

**Range parameter:**
| `range` | Period start | Bucket size | Label format |
|---|---|---|---|
| `30d` | NOW() − 30 days | 1 day | `YYYY-MM-DD` |
| `90d` | NOW() − 90 days | 1 week (ISO week) | `YYYY-WXX` |
| `12m` | NOW() − 12 months | 1 month | `YYYY-MM` |

Default: `30d`. Invalid values return 400.

**Query strategy:** Single `pool.query` call using CTEs for all snapshot and series data.

**Snapshot CTEs:**
```sql
-- total_active: orgs with status='active'
-- total_trials: orgs with status='trial'  
-- new_signups:  orgs created within the period
-- churned:      orgs with status='cancelled' AND plan_updated_at >= period_start
-- mrr_cents:    SUM(amount_cents) from invoices WHERE status='paid' AND created_at in current calendar month (both providers)
-- avg_score:    AVG(activity_score) from users WHERE status='active'
```

**Series CTEs (bucketed by range):**
- `signups_series` — COUNT of `users.created_at` per bucket
- `mrr_series` — SUM of `invoices.amount_cents` (status='paid', both providers) per bucket
- `plan_series` — COUNT of users per bucket grouped by `plan` (discover / grow), using `created_at` as the bucket key (cumulative running count is not needed — new orgs per period by plan is sufficient)
- `org_health_snapshot` — single-row COUNT grouped by `status` (not time-series; used for the snapshot bar chart)

**Response shape:**
```json
{
  "range": "30d",
  "snapshot": {
    "total_active": 142,
    "total_trials": 18,
    "new_signups": 12,
    "churned": 3,
    "mrr_cents": 485000,
    "avg_activity_score": 61
  },
  "series": {
    "signups": [
      { "period": "2026-03-10", "value": 3 }
    ],
    "mrr_trend": [
      { "period": "2026-03-10", "value": 48500 }
    ],
    "plan_distribution": [
      { "period": "2026-03-10", "discover": 8, "grow": 3 }
    ]
  },
  "org_health": {
    "active": 142,
    "trial": 18,
    "suspended": 2,
    "cancelled": 11
  }
}
```

**Error handling:** 400 on invalid range, 403 on missing permission, 500 with generic message on DB error (never expose query details).

---

## 4. Frontend

### New file: `frontend/src/pages/staff/metrics.tsx`

Page component. Fetches `GET /api/staff/metrics?range=<range>` on mount and on range change.

**States:** `range` (default `'30d'`), `data` (response), `loading`, `error`

**Layout (top to bottom):**

1. **Header row** — `h1` "Metrics" + range selector `<select>` (30 Days / 90 Days / 12 Months). Changing range triggers refetch.

2. **Snapshot cards** — 6 cards in responsive grid (`grid-cols-2 sm:grid-cols-3 xl:grid-cols-6`):
   - Total Active Orgs (`snapshot.total_active`)
   - Active Trials (`snapshot.total_trials`)
   - New Signups — labeled with period (e.g. "New Signups (30d)") (`snapshot.new_signups`)
   - Churned — labeled with period (`snapshot.churned`)
   - MRR — formatted as `$4,850` from `snapshot.mrr_cents / 100` (`snapshot.mrr_cents`)
   - Avg Activity Score — formatted as integer (`snapshot.avg_activity_score`)

3. **Charts section** — 2×2 grid (`grid-cols-1 lg:grid-cols-2 gap-6`):
   - Signups over time (LineChart)
   - MRR trend (LineChart, Y-axis in dollars)
   - Plan distribution (BarChart, stacked: discover=gray, grow=blue)
   - Org health snapshot (BarChart, single set of bars: active=green, trial=amber, suspended=red, cancelled=gray)

4. **Permission gate:** `<StaffLayout requiredPerm="metrics.view">`

### New file: `frontend/src/components/staff/MetricsCharts.tsx`

Four exported chart components. Each wraps its Recharts chart in a `<ResponsiveContainer width="100%" height={250}>` inside a card div (`rounded-xl border border-gray-800 bg-gray-900 p-4`).

```tsx
export function SignupsChart({ data }: { data: { period: string; value: number }[] })
export function MrrTrendChart({ data }: { data: { period: string; value: number }[] })
export function PlanDistributionChart({ data }: { data: { period: string; discover: number; grow: number }[] })
export function OrgHealthChart({ data }: { data: { active: number; trial: number; suspended: number; cancelled: number } })
```

**Recharts components used:** `LineChart`, `BarChart`, `Line`, `Bar`, `XAxis`, `YAxis`, `CartesianGrid`, `Tooltip`, `Legend`, `ResponsiveContainer` — all from the installed `recharts` package.

**Styling:**
- Chart lines/bars use amber (`#f59e0b`) as primary, with blue (`#3b82f6`), green (`#22c55e`), red (`#ef4444`), gray (`#6b7280`) for multi-series
- Grid: `stroke="#374151"` (gray-700), `strokeDasharray="3 3"`
- Axis tick color: `#9ca3af` (gray-400)
- Background: transparent (card provides bg)

**Empty state:** Each chart renders a centered `<p className="text-sm text-gray-500">No data</p>` when its data array is empty.

### Modified file: `frontend/src/components/staff/StaffSidebar.tsx`

Add to `NAV_ITEMS` array:
```ts
{ href: '/staff/metrics', label: 'Metrics', icon: '📊', perm: PERMISSIONS.METRICS_VIEW },
```
Position: after `'Audit Log'` entry.

### Modified file: `frontend/src/lib/staffPermissions.ts`

Add:
```ts
METRICS_VIEW: 'metrics.view',
```

---

## 5. Testing

### New file: `backend/src/__tests__/staffMetrics.test.js`

Unit tests with a mock pool (same pattern as `alertService.test.js`). Tests cover:

1. **Valid range `30d`** — returns correct snapshot shape and series arrays
2. **Valid range `90d`** — returns correct bucket label format (`YYYY-WXX`)
3. **Valid range `12m`** — returns correct bucket label format (`YYYY-MM`)
4. **Invalid range** — returns 400
5. **Missing permission** — returns 403
6. **DB error** — returns 500, does not expose error details
7. **Both invoice providers counted in MRR** — mock returns stripe + paypal rows; both summed

---

## 6. File Map

### Backend — new files
```
backend/src/staff/metrics.js                    -- GET /api/staff/metrics
backend/src/staff/schema_v5.sql                 -- metrics.view permission seed
backend/src/__tests__/staffMetrics.test.js      -- unit tests
```

### Backend — modified files
```
backend/src/staff/index.js                      -- mount metrics router
```

### Frontend — new files
```
frontend/src/pages/staff/metrics.tsx            -- /staff/metrics page
frontend/src/components/staff/MetricsCharts.tsx -- chart components
```

### Frontend — modified files
```
frontend/src/components/staff/StaffSidebar.tsx  -- add Metrics nav link
frontend/src/lib/staffPermissions.ts            -- add METRICS_VIEW
```

---

## 7. Out of Scope
- Export to CSV/PDF (→ Sub-project D)
- Real-time metric updates via WebSocket
- Per-staff or per-rep metric breakdowns
- Cohort analysis or funnel visualisation
- Caching/memoisation of metric queries (future optimisation if queries become slow)
