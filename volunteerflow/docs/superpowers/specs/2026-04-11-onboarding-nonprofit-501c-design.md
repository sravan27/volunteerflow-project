# Onboarding — Nonprofit 501(c) Disclosure — Design Spec

**Date:** 2026-04-11  
**Status:** Approved

---

## Overview

When a new customer selects "Nonprofit" as their org type during onboarding Step 1, two additional fields animate in inline: their EIN / 501(c) number and an IRS Determination Letter upload. Both fields are optional — the wizard proceeds regardless — but the data is persisted to the database for tax purposes.

---

## Frontend

**File:** `volunteerflow/frontend/src/pages/onboarding.tsx`  
**Component:** `OrgStep`

### Behavior

- The org type grid already exists with six cards (Nonprofit, Community group, Corporate, Government, Educational, Other).
- When `orgType === 'nonprofit'`, a section animates in below the grid containing:
  - **EIN / 501(c) number** — `<input type="text">`, placeholder `e.g. 12-3456789`, state: `einNumber`
  - **IRS Determination Letter** — `<input type="file">` accepting `.pdf,.jpg,.jpeg,.png`; shows selected filename; state: `taxFile` (`File | null`)
  - Helper text: *"You can also upload this later in Settings."*
- When any other org type is selected, the section hides and `einNumber`/`taxFile` reset to empty/null.
- The "Continue →" button remains enabled regardless of whether these fields are filled.

### Data flow

`onNext` signature updated:

```ts
onNext: (orgName: string, orgType: string, einNumber: string, taxFile: File | null) => void
```

### API calls on Continue (inside `handleNext`)

Runs after the existing `PUT /api/settings` call. Only fires if `orgType === 'nonprofit'` AND at least one of `einNumber` or `taxFile` is provided.

```ts
if (orgType === 'nonprofit' && (einNumber.trim() || taxFile)) {
  const fd = new FormData();
  if (einNumber.trim()) fd.append('einNumber', einNumber.trim());
  if (taxFile)          fd.append('taxForm', taxFile);
  await api.postForm('/settings/nonprofit-docs', fd);
}
```

Wrapped in try/catch — failure is non-blocking (does not prevent wizard from advancing).

---

## Backend

### 1. Database — new columns on `users`

Added in `initDb()` in `backend/src/db.js`:

```sql
ALTER TABLE users ADD COLUMN IF NOT EXISTS ein_number   TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS tax_form_path TEXT;
```

Auto-applied on next server startup via `IF NOT EXISTS`.

### 2. File storage

- Library: `multer` (disk storage)
- Upload directory: `backend/uploads/tax-forms/` (created if not present)
- Filename pattern: `{orgId}-{Date.now()}.{ext}`
- Accepted MIME types: `application/pdf`, `image/jpeg`, `image/png`
- Size limit: 10 MB

### 3. New endpoint — `POST /api/settings/nonprofit-docs`

Mounted in the existing settings router at `backend/src/routes/settings.js`.

- Auth: `requireAuth` (existing middleware)
- Body: `multipart/form-data`
  - `einNumber` — optional text field
  - `taxForm` — optional file field
- Validation:
  - If `taxForm` present: reject non-PDF/image MIME types with `400`
  - If `taxForm` present: reject files over 10 MB (multer `limits.fileSize`)
- On success: `UPDATE users SET ein_number = $1, tax_form_path = $2 WHERE id = $3`
  - Only updates columns that were provided (i.e. don't overwrite existing `tax_form_path` if no new file uploaded)
- Response: `{ success: true }`

---

## Scope / Out of Scope

**In scope:**
- OrgStep inline reveal
- Multer upload endpoint
- DB persistence

**Out of scope (future):**
- Staff dashboard view of uploaded tax forms
- Settings page re-upload UI
- Cloud storage migration (current: local disk)
- EIN format validation (enforced client-side only, if at all)
