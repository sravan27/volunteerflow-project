# Onboarding Checklist Dashboard — Design Spec

**Date:** 2026-04-07  
**Subsystem:** 1 of 4 — Organization Onboarding + Internal Social Proof Automation System  
**Status:** Approved

---

## Overview

A persistent banner/card at the top of the main `/dashboard` that tracks an org's setup
completion across 5 steps. Auto-detects completion by querying the database. Permanently
collapses once the org reaches 100%. Zero changes to the existing `onboarding.tsx` wizard —
the checklist reads DB state independently.

---

## Database Schema

### New table: `org_onboarding_progress`

```sql
CREATE TABLE org_onboarding_progress (
  org_id       TEXT NOT NULL,         -- matches users.org_id (owner's user id, TEXT)
  step_id      TEXT NOT NULL,
  completed    BOOLEAN DEFAULT FALSE,
  completed_at TIMESTAMPTZ,
  PRIMARY KEY (org_id, step_id)
);
```

### New column on `users`

```sql
ALTER TABLE users ADD COLUMN onboarding_dismissed BOOLEAN DEFAULT FALSE;
```

### Step definitions and auto-detection logic

| step_id      | Label                        | Completed when                                                           | Action button        | Links to              |
|--------------|------------------------------|--------------------------------------------------------------------------|----------------------|-----------------------|
| `profile`    | Complete organization profile | `org_settings.org_name IS NOT NULL`                                     | Go to Settings       | `/settings`           |
| `volunteers` | Add volunteers               | `COUNT(*) FROM volunteers WHERE org_id = ?` ≥ 1                          | Add Volunteers       | `/volunteers`         |
| `event`      | Create first event           | `COUNT(*) FROM events WHERE org_id = ?` ≥ 1                              | Create Event         | `/events`             |
| `roles`      | Assign roles & permissions   | `COUNT(*) FROM users WHERE org_id = ? AND role != 'admin'` ≥ 1           | Manage Roles         | `/settings?tab=roles` |
| `reports`    | Explore reporting dashboard  | `POST /api/onboarding/visited-reports` called from `/analytics` on load  | Go to Reports        | `/analytics`          |

---

## Backend API

Mounted at `/api/onboarding`. All routes use existing `requireAuth` middleware. No plan gating.

### `GET /api/onboarding/checklist`

Called on every dashboard load.

- Runs all 5 detection queries for the requesting org's `id`
- Upserts rows into `org_onboarding_progress` (sets `completed_at` on first completion only)
- Returns step statuses + `percentComplete` + `dismissed` flag

**Response:**
```json
{
  "percentComplete": 60,
  "dismissed": false,
  "steps": [
    { "id": "profile",    "completed": true,  "completedAt": "2026-04-07T10:00:00Z" },
    { "id": "volunteers", "completed": true,  "completedAt": "2026-04-07T10:05:00Z" },
    { "id": "event",      "completed": true,  "completedAt": "2026-04-07T10:10:00Z" },
    { "id": "roles",      "completed": false, "completedAt": null },
    { "id": "reports",    "completed": false, "completedAt": null }
  ]
}
```

### `POST /api/onboarding/visited-reports`

Called once when an org user loads `/analytics`.

- Upserts `reports` step as complete for the requesting org
- No-ops if already marked complete

### `POST /api/onboarding/dismiss`

Called when banner animates out at 100% complete.

- Sets `users.onboarding_dismissed = true` for the requesting user
- After this point, `GET /api/onboarding/checklist` returns `{ dismissed: true }` and the
  frontend renders nothing

---

## Frontend

### New file: `frontend/src/components/OnboardingChecklist.tsx`

**Behavior:**
- Fetches `GET /api/onboarding/checklist` on mount
- If `dismissed: true` → renders `null` immediately
- If `percentComplete === 100` → calls `POST /api/onboarding/dismiss`, animates out, then renders `null`
- Otherwise → renders banner at the top of the dashboard

**Banner layout:**
```
┌─────────────────────────────────────────────────────────────┐
│  Get started with VolunteerFlow          [60% complete]     │
│  ████████████░░░░░░░░░░░░░░░░░  60%                         │
│                                                             │
│  ✅ Complete organization profile       Done                │
│  ✅ Add volunteers                      Done                │
│  ✅ Create first event                  Done                │
│  ○  Assign roles & permissions    → Go to Settings          │
│  ○  Explore reporting dashboard   → Go to Reports           │
└─────────────────────────────────────────────────────────────┘
```

**Props:** none — self-contained, manages its own fetch.

### Modified file: `frontend/src/pages/dashboard.tsx`

Insert `<OnboardingChecklist />` at the top of the page body, before the stat cards grid.

### Modified file: `frontend/src/pages/analytics/index.tsx`

On first load, fire `POST /api/onboarding/visited-reports` once (guarded by a `useRef` so it
only runs once per mount, not on re-renders).

---

## Wizard Integration

**Zero changes to `onboarding.tsx`.** The checklist is fully decoupled from the wizard.

When the wizard completes and redirects to `/dashboard`, `OnboardingChecklist` mounts and calls
`GET /api/onboarding/checklist`. At that point it reads current DB state and reflects any steps
already completed during the wizard (profile, event, invited users).

---

## Scope

This spec covers **subsystem 1 only**. The remaining subsystems to be designed separately:

- Subsystem 2: Onboarding Email Automation Sequences (day 0/1/2/4/7)
- Subsystem 3: Feedback & Testimonials System
- Subsystem 4: Staff Onboarding Analytics
