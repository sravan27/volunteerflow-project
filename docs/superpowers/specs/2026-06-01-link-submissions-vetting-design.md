# Design: Link Submissions and Vetting onto one source of truth

**Date:** 2026-06-01
**Status:** Approved (design), pending implementation plan

## Problem

The Submissions page and the Vetting board operate on two unrelated tables, so an
action in one is invisible in the other. Approving an applicant in one place does
not reflect in the other, and a freshly-approved volunteer was not receiving their
account-setup link (the immediate bug that surfaced this).

Current reality:

- **`form_submissions`** — the real public applicant intake. Written by the public
  apply form (`POST /api/form-submissions/public`). Columns: name, email, phone,
  `answers` (JSONB), `status`, `template_*`. No `volunteer_id`, no vetting fields.
- **`applications`** — the **event/shift signup** table. Written by the scheduling
  engine, swap-requests, and portal shift signups. Every row has `event_id` (NOT
  NULL) and usually `shift_id`. Vetting-only columns (`vetting_stage`, `rating`,
  `flagged`, `notes`) were bolted onto it.
- The **Submissions page** reads/writes `form_submissions`.
- The **Vetting board** reads/writes `applications` — i.e. it shows **event-shift
  signups**, not applicants. Nothing converts a `form_submission` into an
  `application`, so the funnel is broken end to end.

## Decision

**Single source of truth = `form_submissions`.** The Vetting board becomes a second
view of the same applicant-intake rows. `applications` reverts to being purely the
event/shift signup table (its vetting columns are left in place but unused — no
data migration, out of scope to drop them now).

Rejected alternative (sync two tables): would require making `applications.event_id`
nullable, auto-creating an application per submission, and bidirectional status sync
— more moving parts and a weaker guarantee (sync drift, races) than one shared row.

### Supersedes prior patch

A previous fix added a `sendApprovalInvite` call to the `PUT /api/applications/:id`
APPROVED branch. That layer is the wrong one: approving an event-shift signup for an
already-active volunteer would email them a bogus "create your account" link with a
fresh token. **This redesign reverts that call.** The portal invite fires only from
the `form_submissions` approval path (`PUT /api/form-submissions/:id`), which already
creates the volunteer and sends the link correctly. The `lib/approvalInvite.js`
helper and its tests are retained — the form-submissions path already issues the
invite inline today, so the helper becomes optional; keep it only if the
form-submissions path is refactored to call it (see Open Items).

## Design

### 1. Schema — migration v19 (next entry in `db.js` MIGRATIONS[])

Add to `form_submissions`:

| Column          | Type      | Default | Notes                                  |
|-----------------|-----------|---------|----------------------------------------|
| `vetting_stage` | TEXT      | `'applied'` NOT NULL | applied/screening/background/interview/approved/rejected |
| `rating`        | INTEGER   | null    | 1–5                                    |
| `flagged`       | BOOLEAN   | `false` NOT NULL |                               |
| `notes`         | JSONB     | `'[]'` NOT NULL | `[{id, author, body, createdAt}]` |
| `volunteer_id`  | TEXT      | null    | `REFERENCES volunteers(id) ON DELETE SET NULL`; filled at approval |

Per [[project_migrations_framework]] this goes in the versioned `MIGRATIONS[]`
array as the v19 entry, **not** as an inline `SCHEMA_SQL` ALTER.

### 2. Backend

**`PUT /api/form-submissions/:id`** (index.js ~1643)
- Accept optional `vettingStage`, `rating`, `flagged`, `notes` in the body alongside
  `status`. Validate `vettingStage` against the stage enum; clamp `rating` to 1–5;
  cap `notes`. Build a dynamic UPDATE so any subset can be patched.
- **Coupling rule:** moving `vettingStage` to `approved` sets `status = APPROVED`;
  `rejected` sets `status = REJECTED`. `status` stays the coarse trigger that drives
  volunteer creation + the approval email. The existing APPROVED block is unchanged
  except: after creating/upserting the volunteer, stamp `volunteer_id` back onto the
  submission row.
- Status validation must still allow a vetting-only update (no status change).

**`GET /api/form-submissions`** — returns the new fields via `mapFormSubmission`.

**`mapFormSubmission`** — update **both copies**: [helpers.js:257](volunteerflow/backend/src/helpers.js#L257)
and [index.js:713](volunteerflow/backend/src/index.js#L713). Add `vettingStage`,
`rating`, `flagged`, `notes`, `volunteerId`.

**`applications` routes** — revert the `sendApprovalInvite` call added to the
APPROVED branch of `PUT /api/applications/:id`. Otherwise untouched.

### 3. Frontend

**Vetting page** (`vetting.tsx`)
- Load from `GET /form-submissions` filtered to `applicantType === 'volunteer'`
  instead of `/applications?limit=100`.
- Replace `mapApiApplication(ApiApplication)` with a mapper from `ApiFormSubmission`
  (+ the new vetting fields) → `VettingApplicant`:
  - `name` ← `name`; `email` ← `email`; `phone` ← `phone`.
  - `appliedFor` ← `templateName` (was the event title).
  - `appliedAt` ← `createdAt`.
  - `stage` ← `vettingStage ?? 'applied'`; `rating`, `flagged`, `notes` direct.
  - `answers` ← transform `answers` JSONB object `{key: value}` into
    `{question, answer}[]` (key as question label, stringified value).
  - `volunteerId` ← `volunteerId ?? ''` (empty until approved).
- All writes (`updateApplicant`) go to `PUT /form-submissions/:id` sending
  `{ status, vettingStage, rating, flagged, notes }` (status derived from stage).
- Background-check fetch already keys on `volunteerId` and already guards on it being
  present — works once a submission is approved and linked. Unapproved applicants
  simply have no bg-check data, which is correct.

**Submissions page** (`applications.tsx`) — data source unchanged. Because both pages
now read/write the same `form_submissions` row, a status or stage change in either is
reflected in the other on reload. The existing post-approve invite-link surface stays.

## Data flow (after)

```
Public apply form ──POST /form-submissions/public──► form_submissions (status PENDING, stage applied)
                                                          │
                  ┌───────────────────────────────────────┴───────────────────────────────┐
        Submissions page (list view)                                   Vetting board (stage view)
        PUT /form-submissions/:id {status}                 PUT /form-submissions/:id {vettingStage,...}
                  └───────────────────────────► SAME ROW ◄──────────────────────────────────┘
                                                          │
                                          status → APPROVED (from either)
                                                          │
                              create/upsert volunteer + stamp volunteer_id + send portal invite email
```

## Testing

- **Backend unit** (jest, mock pool):
  - `PUT /form-submissions/:id` patches vetting fields without a status change.
  - Setting `vettingStage='approved'` coerces `status='APPROVED'` and triggers the
    volunteer-create + `volunteer_id` stamp.
  - `vettingStage` enum + `rating` clamp validation.
  - `mapFormSubmission` includes the new fields (both copies).
- **Regression:** full backend suite stays green; `applications` routes behave as
  before minus the reverted invite call.
- **Manual:** approve from Submissions → appears approved in Vetting and vice versa;
  approved applicant receives the setup-link email exactly once.

## Out of scope / open items

- Dropping the unused vetting columns from `applications` (separate cleanup).
- Backfilling/migrating any existing `applications` rows into Vetting — they were
  event signups, intentionally left out.
- Optional: refactor the index.js approval block to call `lib/approvalInvite.js` for
  dedupe. Not required for this change.
