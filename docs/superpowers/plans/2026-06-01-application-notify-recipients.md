# Application Notify Recipients Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let an admin set, per application form, which email addresses get notified when a volunteer applies through that form; fall back to the org owner when the list is empty.

**Architecture:** Store a `notify_emails` JSON array on `application_templates`. A small pure module (`src/lib/notifyRecipients.js`) normalizes/validates the list and resolves recipients. The template POST/PUT routes validate and persist it; the public form-submission handler resolves recipients and fires fire-and-forget emails via the existing `sendEmail`/`buildFrom` helpers. The builder UI gains an email-chip field.

**Tech Stack:** Node/Express, Postgres (`pg`), Jest (pure-function unit tests under `src/__tests__`), React + TypeScript frontend.

---

## File Structure

- Create: `volunteerflow/backend/src/lib/notifyRecipients.js` — pure helpers: `normalizeNotifyEmails`, `resolveNotifyRecipients`. One responsibility: turn raw input + owner email into a clean recipient list. Unit-testable with no DB.
- Create: `volunteerflow/backend/src/__tests__/notifyRecipients.test.js` — unit tests for the lib.
- Modify: `volunteerflow/backend/src/db.js` — `application_templates` schema column + paired `ALTER TABLE` migration.
- Modify: `volunteerflow/backend/src/index.js` — template POST/PUT validation + mapper; public submit notify step.
- Modify: `volunteerflow/frontend/src/pages/applications.tsx` — type, builder field, save/default/duplicate payloads.

---

## Task 1: Pure recipient helpers (`notifyRecipients.js`)

**Files:**
- Create: `volunteerflow/backend/src/lib/notifyRecipients.js`
- Test: `volunteerflow/backend/src/__tests__/notifyRecipients.test.js`

- [ ] **Step 1: Write the failing test**

Create `volunteerflow/backend/src/__tests__/notifyRecipients.test.js`:

```js
'use strict';
const { normalizeNotifyEmails, resolveNotifyRecipients } = require('../lib/notifyRecipients');

describe('normalizeNotifyEmails', () => {
  test('returns empty + no invalid for empty/undefined input', () => {
    expect(normalizeNotifyEmails(undefined)).toEqual({ emails: [], hadInvalid: false });
    expect(normalizeNotifyEmails([])).toEqual({ emails: [], hadInvalid: false });
    expect(normalizeNotifyEmails('not-an-array')).toEqual({ emails: [], hadInvalid: false });
  });

  test('trims, lowercases, and dedupes valid emails', () => {
    const out = normalizeNotifyEmails(['  Admin@Example.com ', 'admin@example.com', 'b@x.org']);
    expect(out.emails).toEqual(['admin@example.com', 'b@x.org']);
    expect(out.hadInvalid).toBe(false);
  });

  test('drops blank entries without flagging invalid', () => {
    const out = normalizeNotifyEmails(['a@b.com', '   ', '']);
    expect(out.emails).toEqual(['a@b.com']);
    expect(out.hadInvalid).toBe(false);
  });

  test('flags hadInvalid when a non-blank value is not email-shaped', () => {
    const out = normalizeNotifyEmails(['a@b.com', 'nope']);
    expect(out.emails).toEqual(['a@b.com']);
    expect(out.hadInvalid).toBe(true);
  });

  test('ignores non-string entries as invalid', () => {
    const out = normalizeNotifyEmails(['a@b.com', 123, null]);
    expect(out.emails).toEqual(['a@b.com']);
    expect(out.hadInvalid).toBe(true);
  });

  test('caps the list at 20 entries', () => {
    const many = Array.from({ length: 25 }, (_, i) => `u${i}@x.com`);
    const out = normalizeNotifyEmails(many);
    expect(out.emails).toHaveLength(20);
  });
});

describe('resolveNotifyRecipients', () => {
  test('uses the form list when non-empty', () => {
    expect(resolveNotifyRecipients(['a@b.com', 'c@d.com'], 'owner@x.com'))
      .toEqual(['a@b.com', 'c@d.com']);
  });

  test('falls back to owner email when list empty', () => {
    expect(resolveNotifyRecipients([], 'owner@x.com')).toEqual(['owner@x.com']);
  });

  test('returns empty when list empty and no owner email', () => {
    expect(resolveNotifyRecipients([], '')).toEqual([]);
    expect(resolveNotifyRecipients([], null)).toEqual([]);
    expect(resolveNotifyRecipients([], undefined)).toEqual([]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd volunteerflow/backend && npx jest notifyRecipients -v`
Expected: FAIL — `Cannot find module '../lib/notifyRecipients'`.

- [ ] **Step 3: Write minimal implementation**

Create `volunteerflow/backend/src/lib/notifyRecipients.js`:

```js
'use strict';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_RECIPIENTS = 20;

/**
 * Normalize a raw notify-emails input into a clean list.
 * Trims, lowercases, dedupes, drops blanks, caps at 20.
 * Blank entries are ignored silently; non-blank non-email values set hadInvalid.
 *
 * @param {unknown} input
 * @returns {{ emails: string[], hadInvalid: boolean }}
 */
function normalizeNotifyEmails(input) {
  if (!Array.isArray(input)) return { emails: [], hadInvalid: false };
  const seen = new Set();
  const emails = [];
  let hadInvalid = false;
  for (const raw of input) {
    if (typeof raw !== 'string') {
      if (raw !== null && raw !== undefined) hadInvalid = true;
      else hadInvalid = true;
      continue;
    }
    const v = raw.trim().toLowerCase();
    if (!v) continue;
    if (!EMAIL_RE.test(v)) { hadInvalid = true; continue; }
    if (seen.has(v)) continue;
    seen.add(v);
    emails.push(v);
  }
  return { emails: emails.slice(0, MAX_RECIPIENTS), hadInvalid };
}

/**
 * Resolve who to notify: the form list if non-empty, else the org owner.
 *
 * @param {string[]} notifyEmails  already-normalized list
 * @param {string|null|undefined} ownerEmail
 * @returns {string[]}
 */
function resolveNotifyRecipients(notifyEmails, ownerEmail) {
  if (Array.isArray(notifyEmails) && notifyEmails.length) return notifyEmails;
  if (ownerEmail && typeof ownerEmail === 'string') return [ownerEmail];
  return [];
}

module.exports = { normalizeNotifyEmails, resolveNotifyRecipients, MAX_RECIPIENTS };
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd volunteerflow/backend && npx jest notifyRecipients -v`
Expected: PASS — all tests green.

- [ ] **Step 5: Commit**

```bash
git add volunteerflow/backend/src/lib/notifyRecipients.js volunteerflow/backend/src/__tests__/notifyRecipients.test.js
git commit -m "feat(notify): pure helpers to normalize + resolve application notify recipients"
```

---

## Task 2: Schema column + migration

**Files:**
- Modify: `volunteerflow/backend/src/db.js` — `application_templates` block (`db.js:500-509`) and the migration section near `db.js:156-176`.

- [ ] **Step 1: Add the column to the CREATE TABLE**

In `db.js`, the `application_templates` definition (currently ends at `updated_at` ~line 508). Add the column before the closing paren:

Find:
```js
    status      TEXT        NOT NULL DEFAULT 'active',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
```
Replace with:
```js
    status        TEXT        NOT NULL DEFAULT 'active',
    notify_emails JSONB       NOT NULL DEFAULT '[]',
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
```

- [ ] **Step 2: Add the paired migration**

In the migration block (the run of `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` statements, e.g. near `db.js:165`), add a new line alongside the others:

```sql
  ALTER TABLE application_templates ADD COLUMN IF NOT EXISTS notify_emails JSONB NOT NULL DEFAULT '[]';
```

(Place it with the other `ALTER TABLE` statements inside the same SQL string. SCHEMA_SQL changes alone do not migrate existing prod tables — this migration is required.)

- [ ] **Step 3: Verify the SQL parses by booting db init**

Run: `cd volunteerflow/backend && node -e "require('./src/db.js'); console.log('db.js loaded')"`
Expected: prints `db.js loaded` with no syntax error. (No DB connection needed to require the module; if requiring triggers a connection, instead run `node --check src/db.js` and expect no output / exit 0.)

- [ ] **Step 4: Commit**

```bash
git add volunteerflow/backend/src/db.js
git commit -m "feat(notify): add notify_emails column + migration to application_templates"
```

---

## Task 3: Persist + validate notifyEmails in template routes

**Files:**
- Modify: `volunteerflow/backend/src/index.js` — `mapApplicationTemplate` (`index.js:1348`), POST (`index.js:1397`), PUT (`index.js:1423`).

Note: `sendEmail`, `buildFrom`, and `dispatchJobNotif` are already imported at `index.js:35`. Add `normalizeNotifyEmails`/`resolveNotifyRecipients` import in this task (used here and in Task 4).

- [ ] **Step 1: Import the helpers**

Near the other `require` calls at the top of `index.js` (the mailer import is around `index.js:35`), add:

```js
const { normalizeNotifyEmails, resolveNotifyRecipients } = require('./lib/notifyRecipients');
```

- [ ] **Step 2: Return notifyEmails from the mapper**

Find `mapApplicationTemplate` (`index.js:1348`):
```js
function mapApplicationTemplate(r) {
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    questions: typeof r.questions === 'string' ? JSON.parse(r.questions) : (r.questions ?? []),
    status: r.status,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    submissionCount: 0,
  };
}
```
Replace with:
```js
function mapApplicationTemplate(r) {
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    questions: typeof r.questions === 'string' ? JSON.parse(r.questions) : (r.questions ?? []),
    status: r.status,
    notifyEmails: typeof r.notify_emails === 'string' ? JSON.parse(r.notify_emails) : (r.notify_emails ?? []),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    submissionCount: 0,
  };
}
```

- [ ] **Step 3: Validate + persist in POST**

Find the POST handler body (`index.js:1397-1416`):
```js
app.post('/api/application-templates', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { name, description, questions, status } = req.body;
    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ success: false, error: 'name is required' });
    }
    const id = generateId();
    const { rows } = await pool.query(
      'INSERT INTO application_templates (id, org_id, name, description, questions, status) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
      [
        id,
        req.orgId,
        name.trim().slice(0, 200),
        typeof description === 'string' ? description.trim().slice(0, 1000) : '',
        JSON.stringify(Array.isArray(questions) ? questions : []),
        ['active', 'draft', 'archived'].includes(status) ? status : 'active',
      ]
    );
```
Replace with:
```js
app.post('/api/application-templates', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { name, description, questions, status, notifyEmails } = req.body;
    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ success: false, error: 'name is required' });
    }
    const notify = normalizeNotifyEmails(notifyEmails);
    if (notify.hadInvalid) {
      return res.status(400).json({ success: false, error: 'notifyEmails contains an invalid email address' });
    }
    const id = generateId();
    const { rows } = await pool.query(
      'INSERT INTO application_templates (id, org_id, name, description, questions, status, notify_emails) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *',
      [
        id,
        req.orgId,
        name.trim().slice(0, 200),
        typeof description === 'string' ? description.trim().slice(0, 1000) : '',
        JSON.stringify(Array.isArray(questions) ? questions : []),
        ['active', 'draft', 'archived'].includes(status) ? status : 'active',
        JSON.stringify(notify.emails),
      ]
    );
```

- [ ] **Step 4: Validate + persist in PUT**

Find the PUT handler body (`index.js:1423-1439`):
```js
app.put('/api/application-templates/:id', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { name, description, questions, status } = req.body;
    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ success: false, error: 'name is required' });
    }
    const { rows } = await pool.query(
      'UPDATE application_templates SET name=$1, description=$2, questions=$3, status=$4, updated_at=NOW() WHERE id=$5 AND org_id=$6 RETURNING *',
      [
        name.trim().slice(0, 200),
        typeof description === 'string' ? description.trim().slice(0, 1000) : '',
        JSON.stringify(Array.isArray(questions) ? questions : []),
        ['active', 'draft', 'archived'].includes(status) ? status : 'active',
        req.params.id,
        req.orgId,
      ]
    );
```
Replace with:
```js
app.put('/api/application-templates/:id', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { name, description, questions, status, notifyEmails } = req.body;
    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ success: false, error: 'name is required' });
    }
    const notify = normalizeNotifyEmails(notifyEmails);
    if (notify.hadInvalid) {
      return res.status(400).json({ success: false, error: 'notifyEmails contains an invalid email address' });
    }
    const { rows } = await pool.query(
      'UPDATE application_templates SET name=$1, description=$2, questions=$3, status=$4, notify_emails=$5, updated_at=NOW() WHERE id=$6 AND org_id=$7 RETURNING *',
      [
        name.trim().slice(0, 200),
        typeof description === 'string' ? description.trim().slice(0, 1000) : '',
        JSON.stringify(Array.isArray(questions) ? questions : []),
        ['active', 'draft', 'archived'].includes(status) ? status : 'active',
        JSON.stringify(notify.emails),
        req.params.id,
        req.orgId,
      ]
    );
```

- [ ] **Step 5: Syntax-check the file**

Run: `cd volunteerflow/backend && node --check src/index.js`
Expected: exit 0, no output.

- [ ] **Step 6: Commit**

```bash
git add volunteerflow/backend/src/index.js
git commit -m "feat(notify): persist + validate notifyEmails on application templates"
```

---

## Task 4: Send notifications on public form submission

**Files:**
- Modify: `volunteerflow/backend/src/index.js` — public submit handler (`index.js:1509-1555`).

- [ ] **Step 1: Read notify_emails with the template lookup**

Find (`index.js:1520-1531`):
```js
    let templateName = '';
    let submissionOrgId = 'admin-1'; // fallback for public submissions
    if (templateId && typeof templateId === 'string') {
      const tRes = await pool.query(
        "SELECT name, org_id FROM application_templates WHERE id = $1 AND status = 'active'",
        [templateId]
      );
      if (tRes.rows.length) {
        templateName = tRes.rows[0].name;
        submissionOrgId = tRes.rows[0].org_id || submissionOrgId;
      }
    }
```
Replace with:
```js
    let templateName = '';
    let submissionOrgId = 'admin-1'; // fallback for public submissions
    let templateNotifyEmails = [];
    if (templateId && typeof templateId === 'string') {
      const tRes = await pool.query(
        "SELECT name, org_id, notify_emails FROM application_templates WHERE id = $1 AND status = 'active'",
        [templateId]
      );
      if (tRes.rows.length) {
        templateName = tRes.rows[0].name;
        submissionOrgId = tRes.rows[0].org_id || submissionOrgId;
        const rawNotify = tRes.rows[0].notify_emails;
        templateNotifyEmails = typeof rawNotify === 'string' ? JSON.parse(rawNotify) : (rawNotify ?? []);
      }
    }
```

- [ ] **Step 2: Fire notifications after insert, before responding**

Find (`index.js:1549-1550`), the end of the handler's happy path:
```js
    );
    res.status(201).json({ success: true, data: mapFormSubmission(rows[0]) });
```
Replace with:
```js
    );

    // Notify configured recipients (fall back to org owner). Fire-and-forget —
    // a mail failure must never affect the applicant's submission response.
    notifyOnApplication(submissionOrgId, templateName, rows[0], templateNotifyEmails)
      .catch((e) => console.error('[Notify] application notify failed:', e.message));

    res.status(201).json({ success: true, data: mapFormSubmission(rows[0]) });
```

- [ ] **Step 3: Add the notify helper function**

Immediately above the public submit handler (just before `app.post('/api/form-submissions/public'`, at `index.js:1509`), insert:

```js
// Resolve recipients (form list, else org owner) and email each on a new application.
async function notifyOnApplication(orgId, templateName, submission, notifyEmails) {
  try {
    let ownerEmail = '';
    const ownerRes = await pool.query('SELECT email FROM users WHERE id = $1', [orgId]);
    if (ownerRes.rows.length) ownerEmail = ownerRes.rows[0].email || '';

    const recipients = resolveNotifyRecipients(
      Array.isArray(notifyEmails) ? notifyEmails : [],
      ownerEmail
    );
    if (!recipients.length) return;

    const settingsRes = await pool.query('SELECT * FROM org_settings WHERE id = $1', [orgId]);
    const emailFrom = buildFrom(settingsRes.rows[0] || null);

    const formLabel = templateName || 'application form';
    const subject = `New application: ${submission.name}`;
    const body =
      `A new application was submitted via "${formLabel}".\n\n` +
      `Name:  ${submission.name}\n` +
      `Email: ${submission.email}\n` +
      `Phone: ${submission.phone || '—'}\n\n` +
      `Review it in VolunteerFlow under Applications → Submissions.`;

    for (const to of recipients) {
      try {
        await sendEmail(to, subject, body, emailFrom);
      } catch (err) {
        console.error(`[Notify] failed to email ${to}:`, err.message);
      }
    }
  } catch (err) {
    console.error('[Notify] notifyOnApplication error:', err.message);
  }
}
```

- [ ] **Step 4: Syntax-check the file**

Run: `cd volunteerflow/backend && node --check src/index.js`
Expected: exit 0, no output.

- [ ] **Step 5: Run the full backend test suite (no regressions)**

Run: `cd volunteerflow/backend && npx jest --runInBand`
Expected: all suites pass, including `notifyRecipients`.

- [ ] **Step 6: Commit**

```bash
git add volunteerflow/backend/src/index.js
git commit -m "feat(notify): email configured recipients on new application submission"
```

---

## Task 5: Builder UI — notify-emails chip field

**Files:**
- Modify: `volunteerflow/frontend/src/pages/applications.tsx` — type (`:79`), `openBuilder` default (`:583`), `saveTemplate` payload (`:618`), `duplicateTemplate` payload (`:648`), `handleUseDefault` payload (`:601`), builder JSX (after the description block, `:1210`).

- [ ] **Step 1: Add notifyEmails to the type**

Find (`applications.tsx:79`):
```tsx
interface ApplicationTemplate {
  id: string;
  name: string;
  description: string;
  questions: Question[];
  createdAt: string;
  updatedAt: string;
  status: 'active' | 'draft' | 'archived';
  submissionCount: number;
}
```
Replace with:
```tsx
interface ApplicationTemplate {
  id: string;
  name: string;
  description: string;
  questions: Question[];
  notifyEmails: string[];
  createdAt: string;
  updatedAt: string;
  status: 'active' | 'draft' | 'archived';
  submissionCount: number;
}
```

- [ ] **Step 2: Default notifyEmails on new templates + normalize loaded ones**

Find (`applications.tsx:580-592`) inside `openBuilder`:
```tsx
    if (template) {
      setEditingTemplate({ ...template, questions: template.questions.map((q) => ({ ...q })) });
    } else {
      setEditingTemplate({
        id: generateId(),
        name: '',
        description: '',
        questions: [],
        createdAt: new Date().toISOString().split('T')[0],
        updatedAt: new Date().toISOString().split('T')[0],
        status: 'draft',
        submissionCount: 0,
      });
    }
```
Replace with:
```tsx
    if (template) {
      setEditingTemplate({
        ...template,
        notifyEmails: template.notifyEmails ?? [],
        questions: template.questions.map((q) => ({ ...q })),
      });
    } else {
      setEditingTemplate({
        id: generateId(),
        name: '',
        description: '',
        questions: [],
        notifyEmails: [],
        createdAt: new Date().toISOString().split('T')[0],
        updatedAt: new Date().toISOString().split('T')[0],
        status: 'draft',
        submissionCount: 0,
      });
    }
```

- [ ] **Step 3: Include notifyEmails in save payload**

Find (`applications.tsx:618-623`):
```tsx
    const payload = {
      name: editingTemplate.name,
      description: editingTemplate.description,
      questions: editingTemplate.questions,
      status: editingTemplate.status,
    };
```
Replace with:
```tsx
    const payload = {
      name: editingTemplate.name,
      description: editingTemplate.description,
      questions: editingTemplate.questions,
      status: editingTemplate.status,
      notifyEmails: editingTemplate.notifyEmails,
    };
```

- [ ] **Step 4: Include notifyEmails in duplicate + use-default payloads**

Find (`applications.tsx:648-653`) in `duplicateTemplate`:
```tsx
    const payload = {
      name: `${t.name} (Copy)`,
      description: t.description,
      questions: t.questions.map((q) => ({ ...q, id: generateId(), options: q.options?.map((o) => ({ ...o, id: generateId() })) })),
      status: 'draft' as const,
    };
```
Replace with:
```tsx
    const payload = {
      name: `${t.name} (Copy)`,
      description: t.description,
      questions: t.questions.map((q) => ({ ...q, id: generateId(), options: q.options?.map((o) => ({ ...o, id: generateId() })) })),
      status: 'draft' as const,
      notifyEmails: t.notifyEmails ?? [],
    };
```

Find (`applications.tsx:601-606`) in `handleUseDefault`:
```tsx
      const saved = await api.post<ApplicationTemplate>('/application-templates', {
        name: 'Volunteer Application',
        description: 'Standard volunteer application form — customize to match your organization\'s needs.',
        questions: DEFAULT_APPLICATION_QUESTIONS,
        status: 'active',
      });
```
Replace with:
```tsx
      const saved = await api.post<ApplicationTemplate>('/application-templates', {
        name: 'Volunteer Application',
        description: 'Standard volunteer application form — customize to match your organization\'s needs.',
        questions: DEFAULT_APPLICATION_QUESTIONS,
        status: 'active',
        notifyEmails: [],
      });
```

- [ ] **Step 5: Add local state for the chip input**

The builder is rendered inside the page component. Find the `duplicate`-handling area is the component body; add a state hook alongside the other `useState` calls near the top of the component (e.g. just after `const [view, setView] = useState<PageView>('templates');` at `applications.tsx:492`):

```tsx
  const [notifyInput, setNotifyInput] = useState('');
```

- [ ] **Step 6: Add the chip field to the builder JSX**

Find the end of the description block and start of the status block (`applications.tsx:1209-1211`):
```tsx
            />
          </div>
          <div>
```
This appears multiple times; anchor on the description `<textarea>` immediately above it. Replace the FIRST occurrence that follows the description textarea (the `placeholder="Brief description shown to applicants..."` textarea) — i.e. the block at lines 1203-1211:
```tsx
            <textarea
              value={editingTemplate.description}
              onChange={(e) => setEditingTemplate({ ...editingTemplate, description: e.target.value })}
              placeholder="Brief description shown to applicants..."
              rows={2}
              className="w-full px-3 py-2 border border-neutral-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none resize-none placeholder-neutral-400 dark:placeholder-neutral-500"
            />
          </div>
          <div>
```
Replace with:
```tsx
            <textarea
              value={editingTemplate.description}
              onChange={(e) => setEditingTemplate({ ...editingTemplate, description: e.target.value })}
              placeholder="Brief description shown to applicants..."
              rows={2}
              className="w-full px-3 py-2 border border-neutral-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none resize-none placeholder-neutral-400 dark:placeholder-neutral-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
              Notify on new application
            </label>
            <div className="flex flex-wrap gap-2 mb-2">
              {editingTemplate.notifyEmails.map((addr) => (
                <span
                  key={addr}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-primary-100 dark:bg-primary-900/40 text-primary-800 dark:text-primary-200 text-sm"
                >
                  {addr}
                  <button
                    type="button"
                    aria-label={`Remove ${addr}`}
                    onClick={() =>
                      setEditingTemplate({
                        ...editingTemplate,
                        notifyEmails: editingTemplate.notifyEmails.filter((e) => e !== addr),
                      })
                    }
                    className="ml-1 text-primary-600 dark:text-primary-300 hover:text-primary-900 dark:hover:text-primary-100"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="email"
                value={notifyInput}
                onChange={(e) => setNotifyInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const v = notifyInput.trim().toLowerCase();
                    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && !editingTemplate.notifyEmails.includes(v)) {
                      setEditingTemplate({ ...editingTemplate, notifyEmails: [...editingTemplate.notifyEmails, v] });
                      setNotifyInput('');
                    }
                  }
                }}
                placeholder="email@example.org, then Enter"
                className="flex-1 px-3 py-2 border border-neutral-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none placeholder-neutral-400 dark:placeholder-neutral-500"
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  const v = notifyInput.trim().toLowerCase();
                  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && !editingTemplate.notifyEmails.includes(v)) {
                    setEditingTemplate({ ...editingTemplate, notifyEmails: [...editingTemplate.notifyEmails, v] });
                    setNotifyInput('');
                  }
                }}
              >
                Add
              </Button>
            </div>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
              These addresses get an email when someone applies through this form. Leave empty to default to the org owner.
            </p>
          </div>
          <div>
```

- [ ] **Step 7: Typecheck + build the frontend**

Run: `cd volunteerflow/frontend && npx tsc --noEmit`
Expected: no errors. (If the project uses a different typecheck script, e.g. `npm run build`, run that and expect success.)

- [ ] **Step 8: Commit**

```bash
git add volunteerflow/frontend/src/pages/applications.tsx
git commit -m "feat(notify): builder field to set per-form application notify recipients"
```

---

## Manual Verification (after all tasks)

1. Start backend + frontend. Open Applications → create/edit a form. Add two notify emails, save, reopen — both chips persist.
2. Submit the public form at `/apply?form=<id>`. Confirm both addresses receive `New application: <name>`.
3. Clear the notify list, save, submit again. Confirm the org owner's account email receives it.
4. In the builder, try adding `not-an-email` — it should not become a chip.
5. Hit the API directly: `PUT /api/application-templates/:id` with `notifyEmails: ["bad"]` → expect 400.

---

## Self-Review Notes

- **Spec coverage:** data column + migration (Task 2) ✔; backend validate/persist + mapper (Task 3) ✔; public-submit resolve + send with owner fallback (Task 4) ✔; frontend type/builder/payload (Task 5) ✔; testing — unit tests for pure logic (Task 1) + manual verification list ✔. Non-goals respected (no `dispatchJobNotif` change, email-only, public path only).
- **Type consistency:** API field is `notifyEmails` (camel) everywhere on the wire; DB column `notify_emails`; mapper converts. `normalizeNotifyEmails` returns `{ emails, hadInvalid }`; `resolveNotifyRecipients(list, ownerEmail)` returns `string[]`. Names match across tasks.
- **No placeholders:** every code step shows full code and exact commands.
