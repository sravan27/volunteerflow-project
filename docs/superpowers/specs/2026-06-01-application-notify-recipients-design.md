# Application Notify Recipients — Design

**Date:** 2026-06-01
**Status:** Approved (ready for implementation plan)

## Problem

When a volunteer applies through an application form, nobody is emailed. The
public submit handler (`POST /api/form-submissions/public`) inserts the
submission and returns 201 with no notification. (Separately, the legacy
`application_received` job-notif rule declares `adminChannel: 'email'`, but
`dispatchJobNotif` has no admin branch — that path is dead and is not used
here.)

Admins want to choose, **per application form**, which email addresses get
notified when someone applies through that form.

## Goal

When an admin builds/edits an application form, they set a list of email
addresses to notify. When a volunteer submits that form, each address is
emailed. Empty list falls back to the org owner.

## Non-Goals

- No change to the legacy `dispatchJobNotif` admin path.
- No SMS notification for this feature (email only).
- No per-recipient digest/batching — one email per recipient per submission.
- No change to the authenticated `applications` table flow
  (`POST /api/applications`); this is scoped to the public form path.

## Architecture

Per-template recipient list stored on `application_templates`. The existing
public submit handler already loads the template row, so notification is a
small addition there.

### Data

Add to `application_templates`:

```
notify_emails  JSONB  NOT NULL DEFAULT '[]'
```

- Update `SCHEMA_SQL` in `db.js`.
- Add a **paired `ALTER TABLE`** migration (`ALTER TABLE application_templates
  ADD COLUMN IF NOT EXISTS notify_emails JSONB NOT NULL DEFAULT '[]'`). Schema
  changes alone do not migrate production — the migration is required.

### Backend

**`application-templates` POST + PUT** (template create/update)
- Accept `notifyEmails` from body.
- Validate: array of strings; each trimmed, lowercased, email-shaped
  (`/^[^\s@]+@[^\s@]+\.[^\s@]+$/`); drop blanks; dedup; cap at 20. Reject with
  400 if a provided value is a non-empty non-email string.
- Persist to `notify_emails`.
- Template mapper returns `notifyEmails: string[]`.

**`POST /api/form-submissions/public`** (`index.js:1509`)
- Extend the template SELECT to also read `notify_emails` (and keep `org_id`).
- After the submission insert, resolve recipients:
  - If `notify_emails` non-empty → use it.
  - Else → look up org owner email (`SELECT email FROM users WHERE id =
    submissionOrgId`) and use that if present.
- For each recipient, fire-and-forget `sendEmail(recipient, subject, body,
  emailFrom)`:
  - subject: `New application: <applicant name>`
  - body: applicant name, email, phone, form name, and a link to review.
  - `emailFrom` via `buildFrom(org_settings row)` (same pattern as
    `dispatchJobNotif`).
- Wrap the whole notify step in `.catch()` — mail failure must never change the
  applicant's 201 response. Errors logged server-side.

### Frontend (builder)

`applications.tsx`:
- `ApplicationTemplate` type gains `notifyEmails: string[]`.
- Builder view adds a **"Notify on new application"** field — add/remove email
  chips (enter email, validate shape on add, show as removable chips). Empty
  state shows helper text: "Defaults to org owner."
- Save payload (POST + PUT `/application-templates`) includes `notifyEmails`.
- Invalid email is blocked at add-time in the UI (not surfaced at submit time).

## Data Flow

1. Admin opens form builder → adds emails to notify list → saves.
   → `notifyEmails` persisted on the template.
2. Volunteer visits `/apply?form=<id>` → submits.
   → handler inserts `form_submissions`, returns 201.
   → async: resolve recipients (form list, else org owner) → email each.

## Error Handling

- **Mail failure:** isolated from submit; applicant still gets 201; logged.
- **Invalid email at save:** 400 from template POST/PUT; UI blocks add.
- **No recipients and no owner email:** no email sent; submission still
  succeeds; logged.
- **Template not found / no template:** existing fallback (`org_id =
  'admin-1'`) unchanged; owner-email lookup may yield nothing → no email.

## Testing

Backend:
- Submit with template `notify_emails` set → email dispatched to each listed
  address.
- Submit with empty `notify_emails` → email dispatched to org owner's email.
- Submit when owner email also missing → no email, submission still 201.
- Template POST/PUT with a malformed email in `notifyEmails` → 400.
- Template POST/PUT with valid mixed-case/dupe list → stored lowercased + deduped.

Frontend:
- Add/remove chips; invalid email rejected on add.
- Save round-trips `notifyEmails`; reopening builder shows saved list.

## Affected Files

- `volunteerflow/backend/src/db.js` — schema + migration.
- `volunteerflow/backend/src/index.js` — template POST/PUT validation +
  mapper; public submit notify step.
- `volunteerflow/backend/src/mailer.js` — reuse `sendEmail`/`buildFrom` (no
  change expected; confirm exports).
- `volunteerflow/frontend/src/pages/applications.tsx` — type, builder field,
  save payload.
