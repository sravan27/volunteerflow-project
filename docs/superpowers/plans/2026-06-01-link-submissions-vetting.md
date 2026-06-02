# Link Submissions and Vetting Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the Vetting board a second view of the `form_submissions` table so an approve/reject/stage action in Submissions or Vetting updates the one shared row.

**Architecture:** `form_submissions` becomes the single source of truth for applicant intake + vetting. Add vetting columns to it (migration v19). The form-submissions PUT route gains vetting-field patching with a stage→status coupling, and stamps `volunteer_id` onto the row at approval. The Vetting page switches its data source from `/applications` to `/form-submissions`. The `applications` table reverts to event/shift signups only (the earlier `approvalInvite` patch on it is removed).

**Tech Stack:** Node/Express backend, PostgreSQL (`pg`), Jest (mock-pool unit tests), Next.js/React + TypeScript frontend.

Spec: [docs/superpowers/specs/2026-06-01-link-submissions-vetting-design.md](../specs/2026-06-01-link-submissions-vetting-design.md)

---

## File Structure

- `volunteerflow/backend/src/db.js` — add migration v19 (vetting columns on `form_submissions`).
- `volunteerflow/backend/src/lib/vettingPatch.js` — **new** pure helper: validate + normalize a vetting/status patch, apply the stage→status coupling. Mirrors the `lib/notifyRecipients.js` / `lib/approvalInvite.js` pattern.
- `volunteerflow/backend/src/__tests__/vettingPatch.test.js` — **new** unit tests for the helper.
- `volunteerflow/backend/src/helpers.js` — extend `mapFormSubmission` with the new fields.
- `volunteerflow/backend/src/index.js` — extend the duplicate `mapFormSubmission`; rewrite `PUT /api/form-submissions/:id` to use the helper + stamp `volunteer_id`.
- `volunteerflow/backend/src/routes/applications.js` — revert the `sendApprovalInvite` call + its import.
- `volunteerflow/frontend/src/pages/vetting.tsx` — load + write `/form-submissions`; new mapper.

`lib/approvalInvite.js` and `__tests__/approvalInvite.test.js` are retained unchanged (helper kept per spec; only the call site in `applications.js` is reverted).

---

## Task 1: Migration v19 — vetting columns on `form_submissions`

**Files:**
- Modify: `volunteerflow/backend/src/db.js:1992` (append after the v18 entry, before the closing `];` at line 1993)

- [ ] **Step 1: Add the migration entry**

In `volunteerflow/backend/src/db.js`, insert this object immediately after the v18 entry (after the `},` on line 1992, before `];`):

```js
  {
    version: 19,
    name: 'form_submissions_vetting_fields',
    description: 'Adds vetting workflow columns to form_submissions so the Vetting board and Submissions list share one row. vetting_stage/rating/flagged/notes mirror the (now-legacy) columns on applications; volunteer_id links the submission to the volunteer created at approval.',
    up: async (client) => {
      await client.query(`ALTER TABLE form_submissions ADD COLUMN IF NOT EXISTS vetting_stage TEXT    NOT NULL DEFAULT 'applied'`);
      await client.query(`ALTER TABLE form_submissions ADD COLUMN IF NOT EXISTS rating        INTEGER`);
      await client.query(`ALTER TABLE form_submissions ADD COLUMN IF NOT EXISTS flagged       BOOLEAN NOT NULL DEFAULT FALSE`);
      await client.query(`ALTER TABLE form_submissions ADD COLUMN IF NOT EXISTS notes         JSONB   NOT NULL DEFAULT '[]'`);
      await client.query(`ALTER TABLE form_submissions ADD COLUMN IF NOT EXISTS volunteer_id  TEXT    REFERENCES volunteers(id) ON DELETE SET NULL`);
    },
  },
```

- [ ] **Step 2: Verify migrations run clean**

Run: `cd volunteerflow/backend && npx jest reports 2>&1 | tail -5`
(Any test that boots `initDb` exercises the migration. `reports.test.js` does.)
Expected: PASS, console shows `[DB] Schema up to date (19 migrations applied).`

- [ ] **Step 3: Commit**

```bash
git add volunteerflow/backend/src/db.js
git commit -m "feat(vetting): migration v19 adds vetting columns to form_submissions"
```

---

## Task 2: `vettingPatch` helper — validate + couple stage→status

**Files:**
- Create: `volunteerflow/backend/src/lib/vettingPatch.js`
- Test: `volunteerflow/backend/src/__tests__/vettingPatch.test.js`

- [ ] **Step 1: Write the failing test**

Create `volunteerflow/backend/src/__tests__/vettingPatch.test.js`:

```js
'use strict';
const { buildVettingPatch } = require('../lib/vettingPatch');

describe('buildVettingPatch', () => {
  test('empty body yields no columns and no error', () => {
    const out = buildVettingPatch({});
    expect(out.error).toBeUndefined();
    expect(out.columns).toEqual({});
  });

  test('plain status update passes through', () => {
    const out = buildVettingPatch({ status: 'APPROVED' });
    expect(out.columns).toEqual({ status: 'APPROVED' });
  });

  test('vettingStage approved coerces status to APPROVED', () => {
    const out = buildVettingPatch({ vettingStage: 'approved' });
    expect(out.columns.vetting_stage).toBe('approved');
    expect(out.columns.status).toBe('APPROVED');
  });

  test('vettingStage rejected coerces status to REJECTED', () => {
    const out = buildVettingPatch({ vettingStage: 'rejected' });
    expect(out.columns.status).toBe('REJECTED');
  });

  test('non-terminal stage leaves status untouched', () => {
    const out = buildVettingPatch({ vettingStage: 'screening' });
    expect(out.columns.vetting_stage).toBe('screening');
    expect(out.columns.status).toBeUndefined();
  });

  test('rating is clamped to 1..5 and coerced to int', () => {
    expect(buildVettingPatch({ rating: 9 }).columns.rating).toBe(5);
    expect(buildVettingPatch({ rating: 0 }).columns.rating).toBe(1);
    expect(buildVettingPatch({ rating: '3' }).columns.rating).toBe(3);
  });

  test('rating null clears the column', () => {
    expect(buildVettingPatch({ rating: null }).columns.rating).toBeNull();
  });

  test('flagged coerced to boolean', () => {
    expect(buildVettingPatch({ flagged: true }).columns.flagged).toBe(true);
  });

  test('notes serialized to a JSON string, capped at 200', () => {
    const many = Array.from({ length: 250 }, (_, i) => ({ id: `n${i}`, author: 'a', body: 'b', createdAt: 'd' }));
    const out = buildVettingPatch({ notes: many });
    const parsed = JSON.parse(out.columns.notes);
    expect(parsed).toHaveLength(200);
  });

  test('invalid status -> error', () => {
    expect(buildVettingPatch({ status: 'MAYBE' }).error).toMatch(/status/);
  });

  test('invalid vettingStage -> error', () => {
    expect(buildVettingPatch({ vettingStage: 'pondering' }).error).toMatch(/stage/i);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd volunteerflow/backend && npx jest vettingPatch`
Expected: FAIL — `Cannot find module '../lib/vettingPatch'`.

- [ ] **Step 3: Write the helper**

Create `volunteerflow/backend/src/lib/vettingPatch.js`:

```js
'use strict';

const { APPLICATION_STATUSES, VETTING_STAGES } = require('../helpers');

const MAX_NOTES = 200;

/**
 * Validate + normalize a Submissions/Vetting patch into a column->value map for
 * form_submissions. Applies the stage->status coupling:
 *   vettingStage 'approved'  => status 'APPROVED'
 *   vettingStage 'rejected'  => status 'REJECTED'
 * Any field may be omitted (partial patch). Returns { columns } on success or
 * { error } on the first validation failure.
 *
 * @param {object} body  raw req.body
 * @returns {{ columns?: Record<string, any>, error?: string }}
 */
function buildVettingPatch(body = {}) {
  const columns = {};

  if (body.vettingStage !== undefined) {
    if (!VETTING_STAGES.includes(body.vettingStage)) {
      return { error: `vettingStage must be one of: ${VETTING_STAGES.join(', ')}` };
    }
    columns.vetting_stage = body.vettingStage;
    if (body.vettingStage === 'approved') columns.status = 'APPROVED';
    else if (body.vettingStage === 'rejected') columns.status = 'REJECTED';
  }

  if (body.status !== undefined) {
    if (!APPLICATION_STATUSES.includes(body.status)) {
      return { error: `status must be one of: ${APPLICATION_STATUSES.join(', ')}` };
    }
    columns.status = body.status; // explicit status wins over the coupled default
  }

  if (body.rating !== undefined) {
    if (body.rating === null) {
      columns.rating = null;
    } else {
      const n = parseInt(body.rating, 10);
      if (Number.isNaN(n)) return { error: 'rating must be an integer 1-5 or null' };
      columns.rating = Math.max(1, Math.min(5, n));
    }
  }

  if (body.flagged !== undefined) {
    columns.flagged = Boolean(body.flagged);
  }

  if (body.notes !== undefined) {
    if (!Array.isArray(body.notes)) return { error: 'notes must be an array' };
    columns.notes = JSON.stringify(body.notes.slice(0, MAX_NOTES));
  }

  return { columns };
}

module.exports = { buildVettingPatch, MAX_NOTES };
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd volunteerflow/backend && npx jest vettingPatch`
Expected: PASS — 11 tests.

- [ ] **Step 5: Commit**

```bash
git add volunteerflow/backend/src/lib/vettingPatch.js volunteerflow/backend/src/__tests__/vettingPatch.test.js
git commit -m "feat(vetting): buildVettingPatch helper with stage->status coupling"
```

---

## Task 3: Extend `mapFormSubmission` (both copies) with vetting fields

**Files:**
- Modify: `volunteerflow/backend/src/helpers.js:257-270`
- Modify: `volunteerflow/backend/src/index.js:713-726`

- [ ] **Step 1: Update the helpers.js mapper**

Replace the body of `mapFormSubmission` in `volunteerflow/backend/src/helpers.js` (lines 257-270) with:

```js
function mapFormSubmission(r) {
  return {
    id: r.id,
    templateId: r.template_id,
    templateName: r.template_name,
    applicantType: r.applicant_type,
    name: r.name,
    email: r.email,
    phone: r.phone,
    answers: r.answers ?? {},
    status: r.status,
    vettingStage: r.vetting_stage ?? 'applied',
    rating: r.rating ?? null,
    flagged: r.flagged ?? false,
    notes: Array.isArray(r.notes) ? r.notes : [],
    volunteerId: r.volunteer_id ?? null,
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
  };
}
```

- [ ] **Step 2: Update the index.js duplicate mapper**

Apply the identical change to `mapFormSubmission` in `volunteerflow/backend/src/index.js` (lines 713-726) — add the same five lines (`vettingStage`, `rating`, `flagged`, `notes`, `volunteerId`) before `createdAt`.

- [ ] **Step 3: Verify no regression**

Run: `cd volunteerflow/backend && npx jest 2>&1 | tail -6`
Expected: all suites pass (mapper change is additive).

- [ ] **Step 4: Commit**

```bash
git add volunteerflow/backend/src/helpers.js volunteerflow/backend/src/index.js
git commit -m "feat(vetting): expose vetting fields from mapFormSubmission"
```

---

## Task 4: Rewrite `PUT /api/form-submissions/:id` to patch vetting fields + stamp volunteer_id

**Files:**
- Modify: `volunteerflow/backend/src/index.js:1643-1752`

- [ ] **Step 1: Add the helper import**

Near the other `require('./lib/...')` lines at the top of `volunteerflow/backend/src/index.js`, add:

```js
const { buildVettingPatch } = require('./lib/vettingPatch');
```

- [ ] **Step 2: Replace the route head (validation + UPDATE) — lines 1643-1655**

Replace from `app.put('/api/form-submissions/:id', ...` down to and including `const sub = rows[0];` with:

```js
app.put('/api/form-submissions/:id', requireAuth, async (req, res) => {
  try {
    const { columns, error } = buildVettingPatch(req.body);
    if (error) return res.status(400).json({ success: false, error });
    if (!Object.keys(columns).length) {
      return res.status(400).json({ success: false, error: 'No valid fields to update' });
    }

    const cols = Object.keys(columns);
    const sets = cols.map((c, i) => `${c} = $${i + 1}`);
    const params = cols.map((c) => columns[c]);
    params.push(req.params.id);   // $n+1
    params.push(req.orgId);       // $n+2
    const { rows } = await pool.query(
      `UPDATE form_submissions SET ${sets.join(', ')}
         WHERE id = $${cols.length + 1} AND org_id = $${cols.length + 2} RETURNING *`,
      params
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Submission not found' });

    const sub = rows[0];
    const status = columns.status; // undefined for vetting-only patches
```

Note: the existing approval block below begins `if (status === 'APPROVED' && sub.applicant_type === 'volunteer' && sub.email) {`. It now references the new `status` const — when a stage move to `approved` coerced `columns.status='APPROVED'`, the block fires exactly as before. Leave that block intact except for Step 3.

- [ ] **Step 3: Stamp volunteer_id onto the submission after the volunteer upsert**

Inside the approval block, the volunteer upsert is the `INSERT INTO volunteers ... ON CONFLICT (email, org_id) DO UPDATE ...` at index.js:1675. Append `RETURNING id` to that query and capture it, then write it back. Change the end of the `await pool.query( ... )` upsert from:

```js
          portalInviteToken, portalInviteExpires]
        );
```

to:

```js
          portalInviteToken, portalInviteExpires]
        );
        const realVolId = (upsertRes.rows[0] && upsertRes.rows[0].id) || volId;
        await pool.query(
          'UPDATE form_submissions SET volunteer_id = $1 WHERE id = $2 AND org_id = $3',
          [realVolId, sub.id, req.orgId]
        );
```

and change the upsert call to capture its result + return the id — i.e. the line `await pool.query(` (index.js:1675) becomes `const upsertRes = await pool.query(`, and append `\n           RETURNING id` to the SQL string immediately before the closing backtick of that query (after the `portal_invite_expires         = EXCLUDED.portal_invite_expires` line).

- [ ] **Step 4: Verify the whole suite + syntax**

Run: `cd volunteerflow/backend && node -c src/index.js && npx jest 2>&1 | tail -6`
Expected: `node -c` silent (valid); all jest suites pass.

- [ ] **Step 5: Manual smoke (optional but recommended)**

With the backend running, approve a pending submission via stage move:
Run: `curl -X PUT localhost:4000/api/form-submissions/<id> -H 'Authorization: Bearer <tok>' -H 'Content-Type: application/json' -d '{"vettingStage":"approved"}'`
Expected: `success:true`; the returned row has `status:"APPROVED"`; a volunteer row exists with `portal_invite_token`; `form_submissions.volunteer_id` is populated.

- [ ] **Step 6: Commit**

```bash
git add volunteerflow/backend/src/index.js
git commit -m "feat(vetting): form-submissions PUT patches vetting fields + links volunteer_id"
```

---

## Task 5: Revert the `approvalInvite` call on the applications route

**Files:**
- Modify: `volunteerflow/backend/src/routes/applications.js`

- [ ] **Step 1: Remove the import**

Delete this line near the top of `volunteerflow/backend/src/routes/applications.js`:

```js
const { sendApprovalInvite } = require('../lib/approvalInvite');
```

- [ ] **Step 2: Remove the call in the APPROVED branch**

Delete the block added inside the `if (notifEvent) {` body:

```js
          // Approved via the Vetting board: issue the portal-setup invite + email
          // the account-creation link (parity with the form-submissions path).
          if (updates.status === 'APPROVED') {
            sendApprovalInvite({
              pool,
              orgId: req.orgId,
              volunteerId: existing.rows[0].volunteer_id,
            }).catch(() => {});
          }
```

(The `dispatchJobNotif` / `fireWebhooks` / `fireChatNotifications` calls in that branch stay.)

- [ ] **Step 3: Verify**

Run: `cd volunteerflow/backend && node -c src/routes/applications.js && npx jest 2>&1 | tail -6`
Expected: `node -c` silent; all suites pass (`approvalInvite.test.js` still green — helper retained).

- [ ] **Step 4: Commit**

```bash
git add volunteerflow/backend/src/routes/applications.js
git commit -m "revert(vetting): drop approvalInvite from applications route; invite lives on form-submissions"
```

---

## Task 6: Point the Vetting page at `/form-submissions`

**Files:**
- Modify: `volunteerflow/frontend/src/pages/vetting.tsx` (types ~69-110, loader ~385, writer ~434)

- [ ] **Step 1: Replace the API type + mapper (lines 67-110)**

Replace the `ApiApplication` interface and `mapApiApplication` function with a form-submission mapper:

```tsx
// ─── API adapter ──────────────────────────────────────────────────────────────

interface ApiFormSubmission {
  id: string;
  templateName: string;
  applicantType: string;
  name: string;
  email: string;
  phone: string;
  answers: Record<string, unknown>;
  status: string;
  vettingStage?: string;
  rating?: number | null;
  flagged?: boolean;
  notes?: VettingNote[];
  volunteerId?: string | null;
  createdAt: string;
}

function mapSubmissionToApplicant(s: ApiFormSubmission): VettingApplicant {
  const answers = Object.entries(s.answers ?? {}).map(([question, value]) => ({
    question,
    answer: Array.isArray(value) ? value.join(', ') : String(value ?? ''),
  }));
  return {
    id: s.id,
    volunteerId: s.volunteerId ?? '',
    name: s.name || s.email,
    email: s.email,
    phone: s.phone,
    appliedFor: s.templateName || 'General Application',
    appliedAt: s.createdAt.split('T')[0],
    stage: (s.vettingStage as VettingStage) ?? 'applied',
    rating: s.rating ?? null,
    flagged: s.flagged ?? false,
    notes: Array.isArray(s.notes) ? s.notes : [],
    answers,
  };
}
```

- [ ] **Step 2: Update the loader (lines 385-388)**

Replace:

```tsx
    api.get<ApiApplication[]>('/applications?limit=100')
      .then((data) => {
        if (!cancelled) {
          setApplicants(data.map(mapApiApplication));
```

with:

```tsx
    api.get<ApiFormSubmission[]>('/form-submissions')
      .then((data) => {
        if (!cancelled) {
          setApplicants(
            data.filter((s) => s.applicantType === 'volunteer').map(mapSubmissionToApplicant)
          );
```

- [ ] **Step 3: Update the writer (lines 428-441)**

Replace the `api.put` call inside `updateApplicant`:

```tsx
        await api.put(`/applications/${updated.id}`, {
          status: statusFromStage,
          vettingStage: updated.stage,
          rating: updated.rating,
          flagged: updated.flagged,
          // Exclude the synthetic applicant message note from stored notes
          notes: updated.notes.filter((n) => n.id !== 'msg-applicant'),
        });
```

with:

```tsx
        await api.put(`/form-submissions/${updated.id}`, {
          status: statusFromStage,
          vettingStage: updated.stage,
          rating: updated.rating,
          flagged: updated.flagged,
          notes: updated.notes.filter((n) => n.id !== 'msg-applicant'),
        });
```

(The `statusFromStage` derivation just above it stays. Backend re-derives status from stage anyway, so sending both is harmless and explicit.)

- [ ] **Step 4: Typecheck the frontend**

Run: `cd volunteerflow/frontend && npx tsc --noEmit 2>&1 | tail -20`
Expected: no errors referencing `vetting.tsx` (no more `ApiApplication` / `mapApiApplication` references; confirm none remain).

- [ ] **Step 5: Commit**

```bash
git add volunteerflow/frontend/src/pages/vetting.tsx
git commit -m "feat(vetting): Vetting board reads/writes form_submissions (shared with Submissions)"
```

---

## Task 7: End-to-end manual verification

- [ ] **Step 1: Cross-reflection**

Start backend + frontend. Submit a test application via the public apply form. Confirm it appears in **both** the Submissions tab and the Vetting board (stage `Applied`).

- [ ] **Step 2: Approve from Vetting → reflects in Submissions + sends invite**

Drag/advance the applicant to `Approved` on the Vetting board. Confirm:
- Submissions tab shows the same applicant as `Approved` after reload.
- A volunteer record was created with a `portal_invite_token`.
- The applicant received the approval email containing `/volunteerportal?setup_token=...` (check the mail provider log / dev console `Approval email error` absence).

- [ ] **Step 3: Approve from Submissions → reflects in Vetting**

Submit another applicant; approve via the Submissions tab. Confirm it shows as `Approved` stage on the Vetting board after reload.

- [ ] **Step 4: Confirm event signups no longer pollute Vetting**

Confirm the Vetting board now lists only volunteer applicants (form submissions), not event/shift signups.

---

## Self-Review Notes

- **Spec coverage:** schema (Task 1), backend PUT + coupling + volunteer_id stamp (Tasks 2,4), mapFormSubmission both copies (Task 3), revert prior patch (Task 5), Vetting frontend source switch (Task 6), manual cross-reflection (Task 7). All spec sections mapped.
- **Type consistency:** `buildVettingPatch` returns `{ columns, error }` — used identically in Task 4. `VettingApplicant` fields (`stage`, `rating`, `flagged`, `notes`, `volunteerId`, `answers`) match the existing interface (vetting.tsx:44-57). `mapFormSubmission` adds `vettingStage/rating/flagged/notes/volunteerId`, consumed by `ApiFormSubmission` in Task 6.
- **No placeholders:** every code step shows full code.
