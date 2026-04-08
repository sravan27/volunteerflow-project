# Staff Dashboard — Sub-project B: Internal Alerts System
**Date:** 2026-04-08  
**Status:** Approved  
**Scope:** Staff alert table, alert triggers (instant + periodic), WebSocket bell, `/staff/alerts` page grouped by type, configurable retention, role-scoped visibility

This is sub-project B of four (A: CRM → **B: Alerts** → C: Metrics → D: PDF Reports).

---

## 1. Database Schema

### New table: `staff_alerts`
```sql
CREATE TABLE IF NOT EXISTS staff_alerts (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type            TEXT NOT NULL,
  org_id          UUID REFERENCES users(id) ON DELETE CASCADE,
  org_name        TEXT,
  message         TEXT NOT NULL,
  metadata        JSONB DEFAULT '{}',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  read_at         TIMESTAMPTZ,
  read_by         UUID REFERENCES staff_users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_staff_alerts_type       ON staff_alerts(type);
CREATE INDEX IF NOT EXISTS idx_staff_alerts_org_id     ON staff_alerts(org_id);
CREATE INDEX IF NOT EXISTS idx_staff_alerts_created_at ON staff_alerts(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_staff_alerts_read_at    ON staff_alerts(read_at);
```

### Alert types
| Value | Description |
|---|---|
| `new_signup` | New org registered |
| `trial_ending` | Trial expires within 3 days |
| `payment_received` | Stripe `invoice.paid` webhook |
| `inactive` | Org score < 20 + last login > 14 days |
| `stuck_onboarding` | Signed up 7+ days ago, onboarding < 50% complete |
| `negative_feedback` | Negative feedback submitted by org |

### Settings
Alert retention uses the existing `staff_settings` table (key/value store):
- Key: `alert_retention_days`, default value: `'30'`

### New permission keys (added to role seed data)
- `alerts.view` — see bell + `/staff/alerts` page (Owner, Super Admin, Admin, Manager)
- `alerts.manage` — mark/delete alerts + change retention setting (Owner, Super Admin, Admin)

---

## 2. Alert Service (`alertService.js`)

Single shared module at `backend/src/staff/alertService.js`. Two exports:

### `createAlert(pool, io, { type, orgId, orgName, message, metadata })`
1. INSERT into `staff_alerts`
2. Emit `staff:alert:new` on socket.io to the `staff` room with `{ id, type, orgName, message, created_at }`
3. Returns inserted row (or void on error — never throws)

### `runPeriodicAlerts(pool, io)`
Called by cron every 15 minutes. Checks all periodic trigger conditions with deduplication:

| Alert | Rule | Dedup window |
|---|---|---|
| `trial_ending` | `status='trial'` AND `trial_end_date` between NOW() and NOW()+3d | 3 days |
| `inactive` | `activity_score < 20` AND `last_login < NOW() - 14d` | 7 days |
| `stuck_onboarding` | `created_at < NOW() - 7d` AND onboarding < 50% | 14 days |

**Deduplication**: Before inserting, check:
```sql
SELECT 1 FROM staff_alerts
WHERE type = $1 AND org_id = $2 AND created_at > NOW() - $3 * INTERVAL '1 day'
LIMIT 1
```
Skip insert if a recent alert of that type already exists for the org.

### Nightly cleanup (called from cron)
```sql
DELETE FROM staff_alerts
WHERE read_at IS NOT NULL
  AND read_at < NOW() - (
    SELECT COALESCE(value::int, 30) FROM staff_settings WHERE key = 'alert_retention_days'
  ) * INTERVAL '1 day'
```

---

## 3. Instant Trigger Hooks

Fire-and-forget calls to `createAlert()` added to existing routes:

| Route file | Event | Trigger point |
|---|---|---|
| `backend/src/routes/auth.js` | `new_signup` | After successful user INSERT on register |
| `backend/src/index.js` (Stripe webhook) | `payment_received` | On `invoice.paid` event |
| `backend/src/staff/feedback.js` | `negative_feedback` | On feedback submission |

Pattern:
```js
createAlert(pool, io, {
  type: 'new_signup',
  orgId: newUser.id,
  orgName: newUser.org_name,
  message: `${newUser.org_name} just signed up`,
  metadata: { email: newUser.email, plan: newUser.plan },
}).catch(() => {});
```

The `io` (socket.io) instance must be passed into the staff router and alert service from `index.js`.

---

## 4. Cron Schedule

Added to `backend/src/staff/cron.js` (existing file):
- Every 15 minutes: `runPeriodicAlerts(pool, io)`
- Nightly at 3am: `runAlertCleanup(pool)` (separate export from alertService)

---

## 5. Backend Routes

Mounted at `/api/staff/alerts`. All gated by `requireStaffAuth(pool)` + `requirePermission('alerts.view', pool)`.

```
GET    /api/staff/alerts              -- list alerts grouped by type
                                      -- query: ?unread=true&type=<type>&page=1&limit=50
GET    /api/staff/alerts/count        -- { unread: N } — for bell initial load
POST   /api/staff/alerts/:id/read     -- mark single read, requires alerts.manage
POST   /api/staff/alerts/read-all     -- body: { type? } mark all (of type) read, requires alerts.manage
DELETE /api/staff/alerts/:id          -- delete single, requires alerts.manage
```

**Settings** (extend existing `/api/staff/settings`):
```
GET  /api/staff/settings/alerts       -- { retention_days: 30 }
POST /api/staff/settings/alerts       -- { retention_days: N }, requires alerts.manage
```

**GET /alerts response shape:**
```json
{
  "grouped": {
    "new_signup":         { "label": "New Signups",         "unread": 2, "alerts": [...] },
    "trial_ending":       { "label": "Trial Ending Soon",   "unread": 1, "alerts": [...] },
    "payment_received":   { "label": "Payment Received",    "unread": 0, "alerts": [...] },
    "inactive":           { "label": "Inactive Orgs",       "unread": 3, "alerts": [...] },
    "stuck_onboarding":   { "label": "Stuck in Onboarding", "unread": 0, "alerts": [...] },
    "negative_feedback":  { "label": "Negative Feedback",   "unread": 1, "alerts": [...] }
  },
  "total_unread": 7
}
```

Each alert object:
```json
{
  "id": "uuid",
  "type": "new_signup",
  "org_id": "uuid",
  "org_name": "Acme Corp",
  "message": "Acme Corp just signed up",
  "metadata": {},
  "created_at": "2026-04-08T12:00:00Z",
  "read_at": null,
  "read_by": null
}
```

---

## 6. WebSocket

Uses existing `socket.io` instance in `backend/src/index.js`.

- Staff clients join room `staff` on connect (authenticated via `vf_staff_token` cookie on handshake)
- `createAlert()` emits `staff:alert:new` to room `staff`
- Frontend bell listener increments unread count on receive

Socket.io room join in existing staff auth middleware or a dedicated namespace middleware — check and join `staff` room after session validation.

---

## 7. Frontend

### Bell (in `StaffLayout` header)
- Fetches `GET /api/staff/alerts/count` on mount → sets initial unread count
- Joins socket.io on mount, listens for `staff:alert:new`, increments count
- Shows amber badge with count (hidden when 0)
- Click navigates to `/staff/alerts`
- Only rendered for roles with `alerts.view`

### `/staff/alerts` page
- Sections grouped by type — only renders non-empty sections
- Section header: type label + unread count badge + "Mark all read" button
- Each alert card:
  - Org name (link to `/staff/orgs/<org_id>`)
  - Message text
  - Relative timestamp
  - Unread indicator (amber dot)
  - Delete button (if `alerts.manage`)
- Top bar: total unread count + global "Mark all read" button
- Alert retention setting row (number input, saves to API, visible to `alerts.manage`)
- Permission gate: redirect if no `alerts.view`

---

## 8. File Map

### Backend — new files
```
backend/src/staff/alertService.js     -- createAlert, runPeriodicAlerts, runAlertCleanup
backend/src/staff/alerts.js           -- Express router for /api/staff/alerts
backend/src/staff/schema_v4.sql       -- staff_alerts table + indexes
backend/src/__tests__/alertService.test.js  -- unit tests for createAlert + dedup logic
```

### Backend — modified files
```
backend/src/staff/cron.js             -- add periodic alerts + nightly cleanup schedule
backend/src/staff/index.js            -- mount alerts router; pass io to alertService
backend/src/staff/schema.sql          -- add alerts.view/manage to role seed data
backend/src/routes/auth.js            -- instant hook: new_signup
backend/src/index.js                  -- instant hook: payment_received (Stripe webhook)
backend/src/staff/feedback.js         -- instant hook: negative_feedback
```

### Frontend — new files
```
frontend/src/components/staff/AlertBell.tsx     -- bell with unread count + WS listener
frontend/src/pages/staff/alerts.tsx             -- /staff/alerts grouped page
```

### Frontend — modified files
```
frontend/src/components/staff/StaffLayout.tsx   -- add AlertBell to header
frontend/src/lib/staffPermissions.ts            -- add alerts.view, alerts.manage
```

---

## 9. Out of Scope for This Sub-Project
- Email/Slack delivery (→ future enhancement)
- Per-staff individual read state (shared read state is sufficient for role-scoped model)
- Alert assignment to specific staff members
- Alert snoozing or escalation
