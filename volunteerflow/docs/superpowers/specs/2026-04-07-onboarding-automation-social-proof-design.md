# Onboarding Automation + Internal Social Proof System — Design Spec

**Date:** 2026-04-07  
**Status:** Approved  
**Approach:** Option A — Extend everything in-place (monolith, follows existing patterns)

---

## Overview

Build 4 integrated sub-systems on top of the existing VolunteerFlow codebase:

1. **Onboarding drip email sequence** — automated Day 0/1/2/4/7 emails wired through the existing automation engine, auto-seeded for every new org on signup.
2. **Testimonial collection** — org-facing submission modal, triggered after a configurable number of days active (default 14). Staff approve/reject on `/staff/feedback`.
3. **Email Template Editor** — rich text editor on `/staff/templates` for staff to edit all onboarding/feedback email templates with variable chips and live preview.
4. **Onboarding analytics** — staff-only metrics section on `/staff` showing completion rates, avg time, and drop-off points.

---

## 1. Database Schema

### New tables (added via `ALTER TABLE IF NOT EXISTS` in `db.js` `initDb()`)

#### `email_templates`
```sql
CREATE TABLE IF NOT EXISTS email_templates (
  id              TEXT PRIMARY KEY DEFAULT gen_random_uuid(),
  name            TEXT NOT NULL,
  category        TEXT NOT NULL CHECK (category IN ('onboarding', 'feedback', 'testimonial')),
  subject         TEXT NOT NULL,
  body_html       TEXT NOT NULL,
  variables       JSONB NOT NULL DEFAULT '[]',
  last_modified   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_modified_by TEXT
);
```
Seeded on first `initDb()` run with 5 onboarding templates (Welcome, Day 1, Day 2, Day 4, Day 7) + 1 feedback request template.

#### `testimonials`
```sql
CREATE TABLE IF NOT EXISTS testimonials (
  id           TEXT PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  org_name     TEXT NOT NULL,
  rating       INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  message      TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at  TIMESTAMPTZ,
  reviewed_by  TEXT
);
CREATE INDEX IF NOT EXISTS idx_testimonials_org_id ON testimonials(org_id);
CREATE INDEX IF NOT EXISTS idx_testimonials_status ON testimonials(status);
```

#### `feedback_requests`
```sql
CREATE TABLE IF NOT EXISTS feedback_requests (
  id           TEXT PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'completed')),
  trigger_day  INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_feedback_requests_org ON feedback_requests(org_id);
```

#### `onboarding_settings`
```sql
CREATE TABLE IF NOT EXISTS onboarding_settings (
  id                        TEXT PRIMARY KEY DEFAULT 'global',
  testimonial_request_days  INTEGER NOT NULL DEFAULT 14,
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by                TEXT
);
INSERT INTO onboarding_settings (id) VALUES ('global') ON CONFLICT DO NOTHING;
```

### Existing table changes

**`users` table:**
```sql
ALTER TABLE users ADD COLUMN IF NOT EXISTS onboarding_status TEXT
  NOT NULL DEFAULT 'setup_in_progress'
  CHECK (onboarding_status IN ('setup_in_progress', 'fully_onboarded', 'feedback_requested', 'testimonial_submitted'));
```

---

## 2. Backend

### 2a. Automation engine — new triggers

**File:** `backend/src/services/automationEngine.js`

Add to `VALID_TRIGGERS`:
- `org_signup` — fired in `auth.js` register endpoint immediately after user row created
- `onboarding_complete` — fired in `routes/onboarding.js` when all 5 steps reach 100%
- `onboarding_step_overdue` — fired by cron, carries `{ stepId, daysSinceSignup }`

### 2b. New service: `onboardingDrip.js`

**File:** `backend/src/services/onboardingDrip.js`

Three exported functions:

**`seedDripWorkflows(pool, orgId)`**
- Called from `auth.js` register, fire-and-forget after user creation
- Reads `email_templates` rows where `category = 'onboarding'`
- Creates 5 automation workflows for the org using those templates, each with a specific `trigger_config`:

| # | Name | `trigger_type` | `trigger_config` |
|---|---|---|---|
| 1 | Welcome | `org_signup` | `{}` (fires immediately) |
| 2 | Day 1 — Add volunteers | `onboarding_step_overdue` | `{ stepId: 'volunteers', dayThreshold: 1 }` |
| 3 | Day 2 — Create event | `onboarding_step_overdue` | `{ stepId: 'event', dayThreshold: 2 }` |
| 4 | Day 4 — Assign roles | `onboarding_step_overdue` | `{ stepId: 'roles', dayThreshold: 4 }` |
| 5 | Day 7 — Explore reports | `onboarding_step_overdue` | `{ stepId: 'reports', dayThreshold: 7 }` |

- Workflows are active by default; staff can disable via the automations UI

**`checkAndFireOverdueSteps(pool)`**
- Called by cron every hour
- Queries orgs where signup was >N days ago and the corresponding step is still incomplete
- Fires `onboarding_step_overdue` trigger for each stalled step
- Deduplicates: only fires once per (org, step) per day using `automation_logs`

**`checkAndRequestTestimonials(pool)`**
- Called by cron daily at 09:00
- Reads `onboarding_settings.testimonial_request_days`
- Finds orgs where `created_at + X days <= NOW()` and no `feedback_requests` row exists (uses `users.created_at` as signup date)
- Inserts a `feedback_requests` row (status = `sent`)
- Updates `users.onboarding_status = 'feedback_requested'`
- Sends testimonial request email directly via `sendEmail()` using the `feedback` category email template (does NOT go through the automation engine — this is a platform-to-org email, not a volunteer-facing workflow)

### 2c. New cron file: `backend/src/jobs/onboardingCron.js`

- Uses `node-cron` (already in project) or `setInterval` matching existing scheduler pattern
- `checkAndFireOverdueSteps` — every hour
- `checkAndRequestTestimonials` — daily at 09:00
- Exported as `startOnboardingCron(pool)`, called from `index.js`

### 2d. Route changes

**`routes/onboarding.js` — new endpoints:**
- `GET /api/onboarding/checklist` — existing, add `feedbackPending: bool` to response (checks `feedback_requests` for pending row)
- `POST /api/onboarding/testimonial` — org submits `{ rating, message }`. Inserts to `testimonials`. Updates `feedback_requests.status = 'completed'`. Updates `users.onboarding_status = 'testimonial_submitted'`. Requires `requireAuth`.

**New staff endpoints (in existing staff route file or new `routes/staff/onboarding.js`):**
- `GET  /api/staff/onboarding/settings` — returns `onboarding_settings` row
- `PATCH /api/staff/onboarding/settings` — updates `testimonial_request_days`. Staff-JWT guarded. Validates: integer, 1–365.
- `GET  /api/staff/onboarding/analytics` — see Section 2e
- `GET  /api/staff/testimonials` — paginated list, filterable by `status`
- `PATCH /api/staff/testimonials/:id/status` — body: `{ status: 'approved'|'rejected' }`. Updates `reviewed_at`, `reviewed_by`.
- `GET  /api/staff/email-templates` — list all templates, optionally filtered by `category`
- `PUT  /api/staff/email-templates/:id` — update `subject`, `body_html`, `last_modified`, `last_modified_by`

### 2e. Analytics query (`GET /api/staff/onboarding/analytics`)

Returns:
```json
{
  "totalOrgs": 120,
  "fullyOnboarded": 84,
  "percentOnboarded": 70,
  "avgDaysToComplete": 4.2,
  "inProgress": 36,
  "dropOffByStep": {
    "profile": 2,
    "volunteers": 8,
    "event": 14,
    "roles": 20,
    "reports": 30
  }
}
```
- `dropOffByStep`: count of orgs where this step is the **last incomplete** step (i.e. stalled here)
- `avgDaysToComplete`: average of `(MAX(completed_at) - users.created_at)` for fully onboarded orgs

---

## 3. Frontend

### 3a. `/staff/feedback.tsx` — extended to 3 tabs

Current page becomes tabbed:
1. **Feedback** — existing content, unchanged
2. **Testimonials** — new tab:
   - Table columns: Org Name, Rating (star display), Message preview, Submitted, Status badge
   - Inline approve/reject buttons on `pending` rows
   - Filter by status (All / Pending / Approved / Rejected)
   - Approved rows: green left border. Rejected: greyed out.

### 3b. New page: `/staff/templates.tsx`

- Sidebar link added under Staff nav
- Lists `email_templates` grouped by category (Onboarding / Feedback / Testimonial)
- Clicking a template opens an inline editor panel (right side or below on mobile):
  - **Subject** — plain text `<input>`
  - **Body** — TipTap rich text editor (bold, italic, bullet list, links)
  - **Variable chip bar** — chips for `{{organization_name}}`, `{{admin_name}}`, `{{first_event}}`, `{{checklist_url}}`, `{{feedback_url}}`. Click inserts at cursor.
  - **Live preview pane** — rendered HTML output on the right, updates on change
  - **Save button** — `PUT /api/staff/email-templates/:id`. Shows "Saved ✓" confirmation.
  - **Last modified** — shows who edited and when (below editor)

### 3c. New component: `FeedbackRequestModal.tsx`

**File:** `frontend/src/components/FeedbackRequestModal.tsx`

- Checked on dashboard load: `GET /api/onboarding/checklist` returns `feedbackPending: true`
- Modal shown once per session (suppressed in localStorage after dismiss/submit)
- UI: heading "How's VolunteerFlow working for you?", 5-star selector, textarea ("Tell us more (optional)"), Submit and Maybe Later buttons
- On submit: `POST /api/onboarding/testimonial`, closes modal, shows toast "Thank you for your feedback!"
- On "Maybe Later": dismisses for the session only (re-appears next login)

### 3d. `/staff/index.tsx` — Onboarding Analytics section

New section added below existing metrics:

**Metric cards row:**
- % Orgs Fully Onboarded
- Avg Days to Complete
- Orgs In Progress
- Testimonials Pending Review

**Drop-off chart:**
- Horizontal bar chart using existing `charts/` components
- Shows count of orgs stalled at each step (profile → volunteers → event → roles → reports)
- Labelled "Where orgs get stuck"

**Settings row (below chart):**
- "Request testimonial after [  14  ] days active" — inline number input
- Save button → `PATCH /api/staff/onboarding/settings`
- Validation: 1–365, integers only

---

## 4. Data Flow Summary

```
Org registers
  → auth.js fires org_signup trigger
  → seedDripWorkflows() creates 5 workflows for org
  → Day 0 welcome email sent immediately

Cron (hourly)
  → checkAndFireOverdueSteps()
  → fires onboarding_step_overdue for each stalled step
  → automation engine sends Day 1/2/4/7 reminder emails

All 5 steps complete
  → onboarding.js fires onboarding_complete trigger
  → users.onboarding_status = 'fully_onboarded'

Cron (daily 09:00)
  → checkAndRequestTestimonials()
  → orgs past X days active get feedback_requests row
  → users.onboarding_status = 'feedback_requested'
  → FeedbackRequestModal shown on next dashboard load

Org submits testimonial
  → POST /api/onboarding/testimonial
  → testimonials row inserted (status: pending)
  → users.onboarding_status = 'testimonial_submitted'

Staff reviews on /staff/feedback → Testimonials tab
  → PATCH /api/staff/testimonials/:id/status → approved/rejected

Staff edits email templates on /staff/templates
  → PUT /api/staff/email-templates/:id
  → automation engine uses updated body_html on next send
```

---

## 5. Key Variables Supported in Templates

| Variable | Description |
|---|---|
| `{{organization_name}}` | Org's display name |
| `{{admin_name}}` | Admin user's full name |
| `{{first_event}}` | Name of first created event (if any) |
| `{{checklist_url}}` | Direct link to onboarding checklist |
| `{{feedback_url}}` | Direct link to feedback submission |
| `{{days_active}}` | Days since signup |
| `{{incomplete_step}}` | Name of the next incomplete step |

---

## 6. Files Created / Modified

### New files
- `backend/src/services/onboardingDrip.js`
- `backend/src/jobs/onboardingCron.js`
- `frontend/src/pages/staff/templates.tsx`
- `frontend/src/components/FeedbackRequestModal.tsx`

### Modified files
- `backend/src/services/automationEngine.js` — add 3 triggers
- `backend/src/db.js` — 4 new tables + 1 column on users
- `backend/src/routes/onboarding.js` — 2 new endpoints
- `backend/src/routes/auth.js` — call `seedDripWorkflows` on register
- `backend/src/index.js` — mount new staff routes, start `onboardingCron`
- `frontend/src/pages/staff/feedback.tsx` — add Testimonials tab
- `frontend/src/pages/staff/index.tsx` — add analytics section + settings row
- `frontend/src/pages/dashboard.tsx` — check `feedbackPending`, render `FeedbackRequestModal`
- `frontend/src/components/Sidebar.tsx` — add Templates nav link under Staff

### Seed data (in `db.js`)
- 5 onboarding email templates (Welcome, Day 1, Day 2, Day 4, Day 7)
- 1 feedback request template
- 1 `onboarding_settings` row (14-day default)
