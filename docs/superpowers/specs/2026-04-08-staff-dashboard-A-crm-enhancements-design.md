# Staff Dashboard — Sub-project A: CRM Enhancements
**Date:** 2026-04-08  
**Status:** Approved  
**Scope:** Activity score, org tags (auto + manual), managed tag registry, dedicated CRM org profile page, timeline, org list enhancements

---

## Overview

Enrich the existing `/staff/orgs` CRM with a cached activity score (0–100), auto-computed tags driven by rules, staff-applied manual tags from a managed registry, and a dedicated CRM org profile page with a full activity timeline.

This is sub-project A of four (A: CRM → B: Alerts → C: Metrics → D: PDF Reports).

---

## 1. Database Schema

### New columns on `users` table
```sql
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS activity_score INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS activity_score_updated_at TIMESTAMPTZ;
```

### New table: `org_tags` (managed tag registry)
```sql
CREATE TABLE IF NOT EXISTS org_tags (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL UNIQUE,
  color       TEXT NOT NULL,           -- hex color string e.g. '#f59e0b'
  created_by  UUID REFERENCES staff_users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);
```

### New table: `org_tag_assignments`
```sql
CREATE TABLE IF NOT EXISTS org_tag_assignments (
  org_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tag_id      UUID NOT NULL REFERENCES org_tags(id) ON DELETE CASCADE,
  assigned_by UUID REFERENCES staff_users(id) ON DELETE SET NULL,
  assigned_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (org_id, tag_id)
);
```

**No separate timeline events table.** The timeline is assembled at query time by UNIONing existing data sources (see Section 4).

**Auto-tags are not stored** — they are computed from rules at read time using existing columns and the cached `activity_score`.

---

## 2. Activity Score Algorithm

Score range: **0–100**. Computed from org activity in the **last 30 days**. Stored in `users.activity_score`, refreshed nightly by cron and on-demand when a CRM profile opens.

| Factor | Max pts | Formula |
|---|---|---|
| Volunteers added (30d) | 25 | `min(count, 10) / 10 * 25` |
| Events created (30d) | 25 | `min(count, 5) / 5 * 25` |
| Applications processed (30d) | 20 | `min(count, 20) / 20 * 20` |
| Login recency | 20 | 20 if <3d, 15 if <7d, 10 if <14d, 5 if <30d, 0 if >30d |
| Hours logged (30d) | 10 | `min(count, 10) / 10 * 10` |

Score = sum of all factors, clamped to [0, 100].

### Score refresh logic
- **Nightly cron** at 2am: recomputes score for all orgs in batches
- **On profile open**: `POST /api/staff/crm/score/:orgId` called by frontend on mount, updates DB in background and returns fresh score
- **List view** reads cached `activity_score` from `users` table — no extra queries

---

## 3. Auto-Tag Rules

Auto-tags are computed at read time from existing DB columns. They are returned alongside manual tags. The frontend displays an "auto" indicator on them and does not show a remove button.

| Tag | Rule |
|---|---|
| `Trial Ending Soon` | `trial_end_date <= NOW() + INTERVAL '3 days'` AND `status = 'trial'` |
| `Inactive` | `activity_score < 20` AND `last_login < NOW() - INTERVAL '14 days'` |
| `High Value` | `paid_status = true` AND `activity_score >= 70` |
| `Hot Lead` | `status = 'trial'` AND `activity_score >= 50` |

---

## 4. Timeline Data Sources

`GET /api/staff/crm/:orgId/timeline` returns a merged, paginated feed assembled by UNIONing:

| Source | Events |
|---|---|
| `users` row | Signup event (`created_at`) |
| `staff_audit_logs` | Staff actions on this org (plan changes, status changes, notes, support access) |
| `support_tickets` | Ticket opened, ticket closed/resolved |
| `volunteers` | Volunteer added (batched by day — "3 volunteers added on Apr 5") |
| `events` | Event created (batched by day) |
| `applications` | Application approved/rejected (batched by day) |
| Future (sub-project B) | Alerts triggered for this org |

Each entry shape:
```ts
{
  id: string,
  event_type: string,         // 'signup' | 'staff_action' | 'ticket' | 'volunteer_batch' | ...
  title: string,
  description?: string,
  actor_type: 'staff' | 'org' | 'system',
  actor_name?: string,
  metadata?: Record<string, unknown>,
  created_at: string          // ISO timestamp
}
```

Pagination: `?page=1&limit=20&type=all` — `type` filters to a specific event category.

---

## 5. Backend Routes

All routes under `/api/staff`, gated by `requireStaffAuth(pool)`.

### Score
```
POST /api/staff/crm/score/refresh-all    requirePermission('crm.view')  -- bulk nightly refresh
POST /api/staff/crm/score/:orgId         requirePermission('crm.view')  -- single org refresh
```

### Tag registry (settings)
```
GET    /api/staff/tags                   requirePermission('crm.view')
POST   /api/staff/tags                   requirePermission('crm.manage') -- { name, color }
PATCH  /api/staff/tags/:id               requirePermission('crm.manage') -- { name?, color? }
DELETE /api/staff/tags/:id               requirePermission('crm.manage') -- cascades assignments
```

### Org tag assignments
```
GET    /api/staff/crm/:orgId/tags        requirePermission('crm.view')   -- manual + auto tags
POST   /api/staff/crm/:orgId/tags        requirePermission('crm.manage') -- { tagId }
DELETE /api/staff/crm/:orgId/tags/:tagId requirePermission('crm.manage')
```

### Timeline
```
GET /api/staff/crm/:orgId/timeline       requirePermission('crm.view')
  Query: page, limit, type
```

### Cron
- File: `backend/src/staff/cron.js`
- Uses `node-cron`: schedule `'0 2 * * *'`
- Calls score refresh logic directly (not via HTTP) for efficiency
- Registered in `backend/src/index.js` on startup

### New permission keys
Added to role permission objects in `schema.sql`:
- `crm.view` — Owner, Super Admin, Admin, Manager
- `crm.manage` — Owner, Super Admin, Admin

---

## 6. Frontend

### New page: `/staff/crm/[orgId]`
Dedicated CRM org profile. Linked from org list row and from the existing `/staff/orgs/[id]` page (button/tab).

**Sections:**
1. **Header** — org name, plan badge, status badge, activity score ring (CSS arc, colored: green ≥70 / amber 40–69 / red <40), last updated timestamp
2. **Tags row** — auto-tags (amber, non-removable, labeled "auto") + manual tags (colored per tag, ✕ to remove) + "Add tag" dropdown listing unassigned managed tags
3. **Timeline** — paginated feed with type filter tabs (All / Staff Actions / Org Activity / Billing / Tickets). Each entry: icon + title + actor + relative timestamp. "Load more" button at bottom.

### New page/tab: `/staff/settings/tags`
Tag registry management. Accessible from staff settings nav.

- Table: tag name, color swatch, assigned count, delete button
- "New tag" inline form: name input + color picker (6 preset hex colors)
- Delete warns: "This tag is assigned to N orgs. Deleting will remove it from all of them."

### Enhancements to `/staff/orgs` list
- **Score column** added to org table: colored number (green/amber/red thresholds)
- **Tag filter** dropdown: filter orgs by auto-tag (Hot Lead / Trial Ending Soon / Inactive / High Value)
- **Sort by score** (asc/desc) on score column header click

---

## 7. File Map

### Backend (new files)
```
backend/src/staff/crm.js        -- score + tag + timeline routes
backend/src/staff/tags.js       -- tag registry routes
backend/src/staff/cron.js       -- nightly score refresh cron
```

### Backend (modified files)
```
backend/src/staff/index.js      -- mount crm.js, tags.js; register cron
backend/src/staff/schema.sql    -- add org_tags, org_tag_assignments tables, activity_score columns
backend/src/staff/schema_v3.sql -- new migration file (schema_v2.sql is already deployed for BMS)
```

### Frontend (new files)
```
frontend/src/pages/staff/crm/[orgId].tsx
frontend/src/pages/staff/settings/tags.tsx
frontend/src/components/staff/ActivityScoreRing.tsx
frontend/src/components/staff/OrgTagsRow.tsx
frontend/src/components/staff/OrgTimeline.tsx
```

### Frontend (modified files)
```
frontend/src/pages/staff/orgs/index.tsx   -- score column, tag filter, sort
frontend/src/pages/staff/orgs/[id].tsx    -- add "View CRM Profile" link
```

---

## 8. Out of Scope for This Sub-Project

- Alert triggers on tag changes (→ Sub-project B)
- Tag filtering in metrics/reports (→ Sub-projects C & D)
- Email notifications when auto-tags fire (→ Sub-project B)
