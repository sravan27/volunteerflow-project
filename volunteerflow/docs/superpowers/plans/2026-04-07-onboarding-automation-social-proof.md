# Onboarding Automation + Internal Social Proof Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add org-onboarding drip email automation, testimonial collection with staff review, a rich-text email template editor, and onboarding analytics to the VolunteerFlow staff dashboard.

**Architecture:** Extends the existing automation engine with 3 new org-level triggers (`org_signup`, `onboarding_step_overdue`, `onboarding_complete`). Five drip-email workflows are auto-seeded per org on registration. Testimonials and email templates get dedicated DB tables and staff-only CRUD routes. Frontend adds a TipTap editor page at `/staff/templates`, a Testimonials tab on `/staff/feedback`, and an analytics section on `/staff`.

**Tech Stack:** Node.js/Express backend (existing), PostgreSQL via `pg` Pool (existing), Resend email API (existing), Jest + Supertest tests (existing), React/Next.js 14 Pages Router frontend (existing), TipTap rich-text editor (new frontend dep), recharts (already installed).

---

## File Map

### New backend files
- `backend/src/services/onboardingDrip.js` — seedDripWorkflows, checkAndFireOverdueSteps, checkAndRequestTestimonials
- `backend/src/staff/onboarding.js` — staff routes: settings GET/PATCH, analytics GET, testimonials GET/PATCH
- `backend/src/staff/templates.js` — staff routes: email templates GET/PUT

### Modified backend files
- `backend/src/db.js` — 4 new tables + `onboarding_status` column on users + seed data
- `backend/src/mailer.js` — extend `sendEmail` to accept optional `html` param
- `backend/src/services/automationEngine.js` — 3 new trigger types, org-admin vars in `buildVars`, `template_id` lookup in `send_email` action
- `backend/src/routes/onboarding.js` — add `feedbackPending` to checklist response + `POST /testimonial`
- `backend/src/routes/auth.js` — call `seedDripWorkflows` fire-and-forget after register
- `backend/src/staff/index.js` — mount `/onboarding` and `/templates` staff sub-routers
- `backend/src/index.js` — add `makeGuardedInterval` calls for onboarding cron jobs

### New frontend files
- `frontend/src/components/FeedbackRequestModal.tsx` — star selector + textarea modal, shown from dashboard
- `frontend/src/pages/staff/templates.tsx` — TipTap editor page with variable chips + live preview

### Modified frontend files
- `frontend/src/pages/dashboard.tsx` — detect `feedbackPending` from checklist, render `FeedbackRequestModal`
- `frontend/src/pages/staff/feedback.tsx` — add Testimonials tab
- `frontend/src/pages/staff/index.tsx` — add onboarding analytics section + testimonial_request_days setting
- `frontend/src/components/Sidebar.tsx` — add Templates nav link under staff section

---

## Task 1: Database Schema

**Files:**
- Modify: `backend/src/db.js`
- Test: `backend/src/db.js` schema tables (verified by test in Task 7)

- [ ] **Step 1: Add 4 new tables and 1 column to `initDb()` in `db.js`**

Open `backend/src/db.js`. Inside the `initDb` function, after the existing `ALTER TABLE` block for users (the block that adds `password_reset_token` etc.), add:

```js
  // ── Onboarding automation tables ─────────────────────────────────────────────
  await pool.query(`
    CREATE TABLE IF NOT EXISTS email_templates (
      id               TEXT PRIMARY KEY DEFAULT gen_random_uuid(),
      name             TEXT NOT NULL,
      category         TEXT NOT NULL CHECK (category IN ('onboarding','feedback','testimonial')),
      subject          TEXT NOT NULL,
      body_html        TEXT NOT NULL DEFAULT '',
      variables        JSONB NOT NULL DEFAULT '[]',
      last_modified    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_modified_by TEXT
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS testimonials (
      id           TEXT PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      org_name     TEXT NOT NULL,
      rating       INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
      message      TEXT NOT NULL,
      status       TEXT NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending','approved','rejected')),
      submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      reviewed_at  TIMESTAMPTZ,
      reviewed_by  TEXT
    )
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_testimonials_org_id ON testimonials(org_id)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_testimonials_status  ON testimonials(status)`);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS feedback_requests (
      id           TEXT PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      request_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      status       TEXT NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending','sent','completed')),
      trigger_day  INTEGER NOT NULL DEFAULT 14
    )
  `);
  await pool.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_feedback_requests_org
    ON feedback_requests(org_id)
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS onboarding_settings (
      id                       TEXT PRIMARY KEY DEFAULT 'global',
      testimonial_request_days INTEGER NOT NULL DEFAULT 14,
      updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_by               TEXT
    )
  `);
  await pool.query(`
    INSERT INTO onboarding_settings (id) VALUES ('global') ON CONFLICT DO NOTHING
  `);

  await pool.query(`
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS onboarding_status TEXT
        NOT NULL DEFAULT 'setup_in_progress'
        CHECK (onboarding_status IN
          ('setup_in_progress','fully_onboarded','feedback_requested','testimonial_submitted'))
  `);
```

- [ ] **Step 2: Seed 6 email templates on first `initDb()` run**

In `db.js`, find the block that seeds `message_templates`. After that block add:

```js
  // Seed onboarding + feedback email templates (idempotent — skip if any already exist)
  const { rows: tmplRows } = await pool.query(`SELECT COUNT(*) AS cnt FROM email_templates`);
  if (parseInt(tmplRows[0].cnt, 10) === 0) {
    const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:3000';
    const templates = [
      {
        name: 'Welcome — Day 0',
        category: 'onboarding',
        subject: 'Welcome to VolunteerFlow, {{organization_name}}!',
        body_html: `<p>Hi {{admin_name}},</p>
<p>Welcome to VolunteerFlow! Your organization <strong>{{organization_name}}</strong> is all set up.</p>
<p>To get the most out of VolunteerFlow, complete your setup checklist:</p>
<p><a href="${FRONTEND_URL}/dashboard">View your checklist →</a></p>
<p>— The VolunteerFlow Team</p>`,
        variables: JSON.stringify(['organization_name','admin_name']),
      },
      {
        name: 'Onboarding Day 1 — Add Volunteers',
        category: 'onboarding',
        subject: '{{organization_name}}: Add your first volunteers',
        body_html: `<p>Hi {{admin_name}},</p>
<p>Your organization is off to a great start! The next step is to <strong>add your first volunteers</strong>.</p>
<p><a href="${FRONTEND_URL}/volunteers">Add volunteers →</a></p>
<p>— The VolunteerFlow Team</p>`,
        variables: JSON.stringify(['organization_name','admin_name']),
      },
      {
        name: 'Onboarding Day 2 — Create Event',
        category: 'onboarding',
        subject: '{{organization_name}}: Create your first event',
        body_html: `<p>Hi {{admin_name}},</p>
<p>Ready for the next step? <strong>Create your first event</strong> so volunteers can sign up.</p>
<p><a href="${FRONTEND_URL}/events">Create event →</a></p>
<p>— The VolunteerFlow Team</p>`,
        variables: JSON.stringify(['organization_name','admin_name']),
      },
      {
        name: 'Onboarding Day 4 — Assign Roles',
        category: 'onboarding',
        subject: '{{organization_name}}: Assign roles & permissions',
        body_html: `<p>Hi {{admin_name}},</p>
<p>Invite your team and <strong>assign roles and permissions</strong> so everyone has the right access.</p>
<p><a href="${FRONTEND_URL}/settings?tab=roles">Manage roles →</a></p>
<p>— The VolunteerFlow Team</p>`,
        variables: JSON.stringify(['organization_name','admin_name']),
      },
      {
        name: 'Onboarding Day 7 — Explore Reports',
        category: 'onboarding',
        subject: '{{organization_name}}: See your volunteer impact',
        body_html: `<p>Hi {{admin_name}},</p>
<p>You're almost fully set up! <strong>Explore your reporting dashboard</strong> to see volunteer hours and activity.</p>
<p><a href="${FRONTEND_URL}/analytics">View reports →</a></p>
<p>— The VolunteerFlow Team</p>`,
        variables: JSON.stringify(['organization_name','admin_name']),
      },
      {
        name: 'Feedback Request',
        category: 'feedback',
        subject: 'How is VolunteerFlow working for {{organization_name}}?',
        body_html: `<p>Hi {{admin_name}},</p>
<p>You've been using VolunteerFlow for {{days_active}} days — we'd love to hear how it's going!</p>
<p>It only takes 30 seconds:</p>
<p><a href="${FRONTEND_URL}/dashboard">Share your feedback →</a></p>
<p>— The VolunteerFlow Team</p>`,
        variables: JSON.stringify(['organization_name','admin_name','days_active']),
      },
    ];

    for (const t of templates) {
      await pool.query(
        `INSERT INTO email_templates (name, category, subject, body_html, variables)
         VALUES ($1, $2, $3, $4, $5::jsonb)`,
        [t.name, t.category, t.subject, t.body_html, t.variables],
      );
    }
    console.log('[DB] Email templates seeded.');
  }
```

- [ ] **Step 3: Restart backend and verify tables exist**

```bash
cd volunteerflow/backend
node -e "
require('dotenv').config();
const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
pool.query(\`SELECT table_name FROM information_schema.tables
  WHERE table_schema='public'
  AND table_name IN ('email_templates','testimonials','feedback_requests','onboarding_settings')\`)
  .then(r => { console.log(r.rows); pool.end(); })
"
```

Expected: 4 rows, one for each table name.

- [ ] **Step 4: Commit**

```bash
git add volunteerflow/backend/src/db.js
git commit -m "feat: add email_templates, testimonials, feedback_requests, onboarding_settings tables"
```

---

## Task 2: Extend mailer.js for HTML emails

**Files:**
- Modify: `backend/src/mailer.js`

The Resend API accepts a `html` field alongside `text`. Currently `sendEmail` only sends `text`. Drip emails use `body_html` stored in `email_templates`, so we need HTML support.

- [ ] **Step 1: Add optional `html` parameter to `sendEmail`**

In `backend/src/mailer.js`, find the `sendEmail` function signature and body. Replace the entire function:

```js
async function sendEmail(to, subject, body, from, html) {
  if (!to) return;
  const sender = from || RESEND_FROM;
  if (!RESEND_API_KEY) {
    if (process.env.NODE_ENV !== 'production') {
      console.log(`[Mailer] Email (no RESEND_API_KEY) from="${sender}" → ${to} | ${subject}`);
    }
    return;
  }
  const payload = { from: sender, to: [to], subject, text: body };
  if (html) payload.html = html;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Resend ${res.status}: ${text}`);
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add volunteerflow/backend/src/mailer.js
git commit -m "feat: extend sendEmail to support optional html body for Resend"
```

---

## Task 3: Extend automationEngine.js — new triggers, org-admin vars, template_id lookup

**Files:**
- Modify: `backend/src/services/automationEngine.js`

Three changes: (1) add 3 new triggers to `VALID_TRIGGERS`, (2) extend `buildVars` with org-admin variables, (3) make the `send_email` action look up `template_id` from `email_templates` at send time so staff edits take effect immediately.

- [ ] **Step 1: Add 3 new triggers to `VALID_TRIGGERS`**

Find:
```js
const VALID_TRIGGERS = new Set([
  'volunteer_signup',
```

Replace the entire Set definition:
```js
const VALID_TRIGGERS = new Set([
  'volunteer_signup',
  'volunteer_cancel',
  'shift_checkin',
  'volunteer_no_show',
  'event_created',
  'event_updated',
  'hours_threshold',
  // Org-level onboarding triggers
  'org_signup',
  'onboarding_step_overdue',
  'onboarding_complete',
]);
```

- [ ] **Step 2: Extend `buildVars` with org-admin variables**

Find `function buildVars(ctx)`. The existing return object ends with `org_email`. Add these keys to the returned object:

```js
    // Org-admin variables (populated when ctx.orgAdmin is set)
    organization_name: o.org_name         || ctx.orgAdmin?.org_name     || 'Your Organization',
    admin_name:        ctx.orgAdmin?.full_name                           || '',
    admin_email:       ctx.orgAdmin?.email                               || o.contact_email || '',
    incomplete_step:   ctx.raw?.stepLabel                                || '',
    days_active:       ctx.raw?.daysActive != null
                         ? String(ctx.raw.daysActive)
                         : '',
    first_event:       ctx.firstEvent?.title                             || '',
    checklist_url:     ctx.raw?.checklistUrl                             || '',
    feedback_url:      ctx.raw?.feedbackUrl                              || '',
```

- [ ] **Step 3: Add orgAdmin + firstEvent hydration to `hydrateContext`**

Inside `hydrateContext`, after the existing `org_settings` query block, add:

```js
  // Org admin user row (for org-level triggers)
  if (triggerData.orgAdminId || orgId) {
    const adminId = triggerData.orgAdminId || orgId;
    const { rows: adminRows } = await pool.query(
      `SELECT id, full_name, email, org_name, created_at FROM users WHERE id = $1 LIMIT 1`,
      [adminId],
    );
    ctx.orgAdmin = adminRows[0] || null;

    // First event created by this org (for template variable)
    const { rows: evRows } = await pool.query(
      `SELECT title FROM events WHERE org_id = $1 ORDER BY created_at ASC LIMIT 1`,
      [orgId],
    );
    ctx.firstEvent = evRows[0] || null;
  }
```

- [ ] **Step 4: Make `send_email` action fetch template by `template_id` at runtime**

Find the `case 'send_email':` block inside the action executor (around line 258). Replace it:

```js
    case 'send_email': {
      let subject  = config.subject || 'Message from {{org_name}}';
      let bodyText = config.body    || '';
      let bodyHtml = config.body_html || null;

      // If a template_id is set, fetch the current template from DB so staff edits
      // take effect immediately without needing to update workflow action configs.
      if (config.template_id) {
        const { rows: tmpl } = await pool.query(
          `SELECT subject, body_html FROM email_templates WHERE id = $1 LIMIT 1`,
          [config.template_id],
        );
        if (tmpl[0]) {
          subject  = tmpl[0].subject;
          bodyHtml = tmpl[0].body_html;
          bodyText = bodyHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        }
      }

      const toAddress = resolveRecipientEmail(config.to, config.custom_email, vol, ctx.adminEmails);
      if (!toAddress) throw new Error('No recipient email resolved');
      const finalSubject = interpolate(subject, vars);
      const finalText    = interpolate(bodyText, vars);
      const finalHtml    = bodyHtml ? interpolate(bodyHtml, vars) : null;
      await sendEmail(toAddress, finalSubject, finalText, undefined, finalHtml);
      break;
    }
```

- [ ] **Step 5: Commit**

```bash
git add volunteerflow/backend/src/services/automationEngine.js
git commit -m "feat: add org_signup/onboarding_step_overdue/onboarding_complete triggers and template_id email lookup"
```

---

## Task 4: onboardingDrip.js — seedDripWorkflows

**Files:**
- Create: `backend/src/services/onboardingDrip.js`

- [ ] **Step 1: Create the file with `seedDripWorkflows`**

```js
'use strict';
/**
 * Onboarding drip service.
 *
 * seedDripWorkflows  — called on org register, creates 5 automation workflows
 * checkAndFireOverdueSteps   — called hourly by cron
 * checkAndRequestTestimonials — called daily by cron
 */

const crypto    = require('crypto');
const { fireAutomation } = require('./automationEngine');
const { sendEmail }      = require('../mailer');

const DRIP_STEPS = [
  { name: 'Welcome — Day 0',            triggerType: 'org_signup',              triggerConfig: {},                                      templateCategory: 'onboarding', templateIndex: 0 },
  { name: 'Onboarding Day 1 — Add Volunteers', triggerType: 'onboarding_step_overdue', triggerConfig: { stepId: 'volunteers', dayThreshold: 1 }, templateCategory: 'onboarding', templateIndex: 1 },
  { name: 'Onboarding Day 2 — Create Event',   triggerType: 'onboarding_step_overdue', triggerConfig: { stepId: 'event',      dayThreshold: 2 }, templateCategory: 'onboarding', templateIndex: 2 },
  { name: 'Onboarding Day 4 — Assign Roles',   triggerType: 'onboarding_step_overdue', triggerConfig: { stepId: 'roles',      dayThreshold: 4 }, templateCategory: 'onboarding', templateIndex: 3 },
  { name: 'Onboarding Day 7 — Explore Reports',triggerType: 'onboarding_step_overdue', triggerConfig: { stepId: 'reports',    dayThreshold: 7 }, templateCategory: 'onboarding', templateIndex: 4 },
];

/**
 * Fetch seeded email templates ordered by creation time for a given category.
 * Returns rows in insertion order (matches DRIP_STEPS templateIndex).
 */
async function getTemplatesByCategory(pool, category) {
  const { rows } = await pool.query(
    `SELECT id, name FROM email_templates WHERE category = $1 ORDER BY last_modified ASC`,
    [category],
  );
  return rows;
}

/**
 * Create 5 automation workflows for a new org — one per drip step.
 * Called fire-and-forget from auth.js register.
 *
 * @param {import('pg').Pool} pool
 * @param {string} orgId
 */
async function seedDripWorkflows(pool, orgId) {
  // Check if drip workflows already seeded for this org
  const { rows: existing } = await pool.query(
    `SELECT COUNT(*) AS cnt FROM automation_workflows
     WHERE org_id = $1 AND trigger_type IN ('org_signup','onboarding_step_overdue')`,
    [orgId],
  );
  if (parseInt(existing[0].cnt, 10) >= DRIP_STEPS.length) {
    return; // already seeded — idempotent
  }

  const templates = await getTemplatesByCategory(pool, 'onboarding');

  for (let i = 0; i < DRIP_STEPS.length; i++) {
    const step    = DRIP_STEPS[i];
    const tmpl    = templates[step.templateIndex] || templates[i] || null;
    const id      = crypto.randomUUID();

    // send_email action references template_id so staff edits take effect immediately
    const actions = [
      {
        id:     crypto.randomUUID(),
        type:   'send_email',
        order:  1,
        config: {
          to:          'org_admin',
          template_id: tmpl?.id || null,
          subject:     tmpl ? undefined : `[${step.name}]`,
          body:        '',
        },
      },
    ];

    await pool.query(
      `INSERT INTO automation_workflows
         (id, org_id, name, trigger_type, trigger_config, conditions, actions, is_active, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,true,'system')
       ON CONFLICT DO NOTHING`,
      [
        id, orgId, step.name, step.triggerType,
        JSON.stringify(step.triggerConfig),
        JSON.stringify([]),
        JSON.stringify(actions),
      ],
    );
  }

  // Fire org_signup trigger immediately for Day 0 welcome email
  fireAutomation(pool, 'org_signup', { orgId, orgAdminId: orgId }).catch((err) =>
    console.error('[onboardingDrip] org_signup fire error:', err.message),
  );

  console.log(`[onboardingDrip] Seeded drip workflows for org ${orgId}`);
}

module.exports = { seedDripWorkflows, getTemplatesByCategory };
```

- [ ] **Step 2: Wire `seedDripWorkflows` into `auth.js` register**

Open `backend/src/routes/auth.js`. At the top, add:

```js
const { seedDripWorkflows } = require('../services/onboardingDrip');
```

Find the line:
```js
      sendEmail(
        user.email,
        'Verify your VolunteerFlow email address',
```

Immediately before that `sendEmail` call (but after the user row is created), add:

```js
      // Seed onboarding drip workflows — fire-and-forget
      seedDripWorkflows(pool, user.id).catch((err) =>
        console.error('[auth] seedDripWorkflows error:', err.message),
      );
```

- [ ] **Step 3: Commit**

```bash
git add volunteerflow/backend/src/services/onboardingDrip.js volunteerflow/backend/src/routes/auth.js
git commit -m "feat: seed onboarding drip workflows on org register"
```

---

## Task 5: onboardingDrip.js — checkAndFireOverdueSteps + checkAndRequestTestimonials

**Files:**
- Modify: `backend/src/services/onboardingDrip.js`

- [ ] **Step 1: Add `checkAndFireOverdueSteps`**

Append to `backend/src/services/onboardingDrip.js` (before `module.exports`):

```js
const STEP_LABELS = {
  volunteers: 'Add volunteers',
  event:      'Create your first event',
  roles:      'Assign roles & permissions',
  reports:    'Explore reporting dashboard',
};

/**
 * For each overdue step workflow, fire the trigger if:
 *   - The org signed up >= dayThreshold days ago
 *   - The step is still incomplete
 *   - We haven't already fired this trigger today (deduplication via automation_logs)
 *
 * Called hourly.
 */
async function checkAndFireOverdueSteps(pool) {
  // Fetch all active onboarding_step_overdue workflows with their trigger_config
  const { rows: workflows } = await pool.query(
    `SELECT id, org_id, trigger_config
     FROM automation_workflows
     WHERE trigger_type = 'onboarding_step_overdue'
       AND is_active = true`,
  );

  for (const wf of workflows) {
    const config = wf.trigger_config || {};
    const { stepId, dayThreshold } = config;
    if (!stepId || dayThreshold == null) continue;

    try {
      // Check signup age
      const { rows: userRows } = await pool.query(
        `SELECT id, created_at FROM users WHERE id = $1 LIMIT 1`,
        [wf.org_id],
      );
      if (!userRows[0]) continue;

      const daysSinceSignup = (Date.now() - new Date(userRows[0].created_at).getTime()) / (1000 * 60 * 60 * 24);
      if (daysSinceSignup < dayThreshold) continue;

      // Check step is still incomplete
      const { rows: progressRows } = await pool.query(
        `SELECT completed FROM org_onboarding_progress
         WHERE org_id = $1 AND step_id = $2 LIMIT 1`,
        [wf.org_id, stepId],
      );
      if (progressRows[0]?.completed) continue;

      // Deduplicate: only fire once per (org, stepId) per calendar day
      const { rows: logRows } = await pool.query(
        `SELECT id FROM automation_logs
         WHERE org_id = $1
           AND trigger_type = 'onboarding_step_overdue'
           AND trigger_data->>'stepId' = $2
           AND started_at > NOW() - INTERVAL '24 hours'
         LIMIT 1`,
        [wf.org_id, stepId],
      );
      if (logRows.length) continue;

      // Fire trigger
      await fireAutomation(pool, 'onboarding_step_overdue', {
        orgId:        wf.org_id,
        orgAdminId:   wf.org_id,
        stepId,
        stepLabel:    STEP_LABELS[stepId] || stepId,
        daysActive:   Math.floor(daysSinceSignup),
      });
    } catch (err) {
      console.error(`[onboardingDrip] checkOverdue wf=${wf.id} error:`, err.message);
    }
  }
}

/**
 * Find orgs past the testimonial_request_days threshold with no feedback_requests row.
 * Insert a feedback_requests row, update org status, send the feedback email directly.
 *
 * Called daily.
 */
async function checkAndRequestTestimonials(pool) {
  const { rows: settings } = await pool.query(
    `SELECT testimonial_request_days FROM onboarding_settings WHERE id = 'global' LIMIT 1`,
  );
  const days = settings[0]?.testimonial_request_days ?? 14;

  // Fetch orgs past threshold with no pending/sent feedback request
  const { rows: orgs } = await pool.query(
    `SELECT u.id, u.email, u.full_name, u.org_name, u.created_at
     FROM users u
     WHERE u.role = 'admin'
       AND u.created_at <= NOW() - ($1 || ' days')::INTERVAL
       AND u.onboarding_status NOT IN ('feedback_requested','testimonial_submitted')
       AND NOT EXISTS (
         SELECT 1 FROM feedback_requests fr WHERE fr.org_id = u.id
       )`,
    [days],
  );

  if (!orgs.length) return;

  // Fetch the feedback email template
  const { rows: tmplRows } = await pool.query(
    `SELECT subject, body_html FROM email_templates
     WHERE category = 'feedback' ORDER BY last_modified ASC LIMIT 1`,
  );
  const tmpl = tmplRows[0];

  const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:3000';

  function interpolate(str, vars) {
    return str.replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] ?? '');
  }

  for (const org of orgs) {
    try {
      const daysActive = Math.floor(
        (Date.now() - new Date(org.created_at).getTime()) / (1000 * 60 * 60 * 24),
      );
      const vars = {
        organization_name: org.org_name  || '',
        admin_name:        org.full_name || '',
        days_active:       String(daysActive),
        feedback_url:      `${FRONTEND_URL}/dashboard`,
      };

      // Insert feedback_requests row
      await pool.query(
        `INSERT INTO feedback_requests (org_id, status, trigger_day)
         VALUES ($1, 'sent', $2)
         ON CONFLICT (org_id) DO NOTHING`,
        [org.id, days],
      );

      // Update org status
      await pool.query(
        `UPDATE users SET onboarding_status = 'feedback_requested' WHERE id = $1`,
        [org.id],
      );

      // Send testimonial request email directly via mailer (not automation engine)
      if (tmpl) {
        const subject  = interpolate(tmpl.subject,   vars);
        const bodyHtml = interpolate(tmpl.body_html, vars);
        const bodyText = bodyHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        await sendEmail(org.email, subject, bodyText, undefined, bodyHtml);
      }
    } catch (err) {
      console.error(`[onboardingDrip] testimonial request org=${org.id} error:`, err.message);
    }
  }

  console.log(`[onboardingDrip] Testimonial requests sent to ${orgs.length} orgs`);
}
```

- [ ] **Step 2: Update `module.exports`**

Replace the existing `module.exports` line at the bottom:

```js
module.exports = { seedDripWorkflows, getTemplatesByCategory, checkAndFireOverdueSteps, checkAndRequestTestimonials };
```

- [ ] **Step 3: Wire cron jobs in `index.js`**

Open `backend/src/index.js`. At the top with other `require` statements, add:

```js
const { checkAndFireOverdueSteps, checkAndRequestTestimonials } = require('./services/onboardingDrip');
```

Find the block that starts `// ── Certification alerts (runs every 6 hours)`. After that block add:

```js
// ── Onboarding: overdue step emails (runs every hour) ─────────────────────────
makeGuardedInterval(
  () => withRetry(() => checkAndFireOverdueSteps(pool), { retries: 2, delayMs: 30_000, label: 'OnboardingOverdue' }),
  60 * 60 * 1000,
  'OnboardingOverdue'
);

// ── Onboarding: testimonial requests (runs every 24 hours) ────────────────────
makeGuardedInterval(
  () => withRetry(() => checkAndRequestTestimonials(pool), { retries: 2, delayMs: 60_000, label: 'TestimonialRequests' }),
  24 * 60 * 60 * 1000,
  'TestimonialRequests'
);
```

- [ ] **Step 4: Commit**

```bash
git add volunteerflow/backend/src/services/onboardingDrip.js volunteerflow/backend/src/index.js
git commit -m "feat: add checkAndFireOverdueSteps and checkAndRequestTestimonials cron jobs"
```

---

## Task 6: Extend onboarding.js routes — feedbackPending + POST testimonial

**Files:**
- Modify: `backend/src/routes/onboarding.js`
- Test: `backend/src/db.js` (verified via existing onboarding test suite)

- [ ] **Step 1: Add `feedbackPending` to `GET /checklist` response**

Open `backend/src/routes/onboarding.js`. At the top, the file already has `const express = require('express');` and the `STEPS` array.

Inside `router.get('/checklist', ...)`, find the line:
```js
      res.json({ success: true, data: { percentComplete, dismissed, steps } });
```

Replace with:
```js
      // Check if org has a pending feedback request (for FeedbackRequestModal)
      const { rows: frRows } = await pool.query(
        `SELECT id FROM feedback_requests WHERE org_id = $1 AND status = 'pending' LIMIT 1`,
        [orgId],
      );
      const feedbackPending = frRows.length > 0;

      res.json({ success: true, data: { percentComplete, dismissed, steps, feedbackPending } });
```

- [ ] **Step 2: Add `POST /testimonial` endpoint**

At the end of the router, before `return router;`, add:

```js
  // POST /api/onboarding/testimonial
  router.post('/testimonial', requireAuth, async (req, res) => {
    const orgId = req.orgId;
    if (!orgId) return res.status(400).json({ success: false, error: 'Missing org context' });

    const { rating, message } = req.body;
    if (!rating || rating < 1 || rating > 5) {
      return res.status(400).json({ success: false, error: 'rating must be 1–5' });
    }
    if (!message || typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({ success: false, error: 'message is required' });
    }

    try {
      // Fetch org name for denormalized storage
      const { rows: userRows } = await pool.query(
        `SELECT org_name FROM users WHERE id = $1 LIMIT 1`, [orgId],
      );
      const orgName = userRows[0]?.org_name || '';

      await pool.query(
        `INSERT INTO testimonials (org_id, org_name, rating, message)
         VALUES ($1, $2, $3, $4)`,
        [orgId, orgName, parseInt(rating, 10), message.trim()],
      );

      // Mark feedback request as completed
      await pool.query(
        `UPDATE feedback_requests SET status = 'completed' WHERE org_id = $1`,
        [orgId],
      );

      // Update org status
      await pool.query(
        `UPDATE users SET onboarding_status = 'testimonial_submitted' WHERE id = $1`,
        [orgId],
      );

      res.json({ success: true });
    } catch (err) {
      console.error('[onboarding] POST /testimonial error:', err.message);
      res.status(500).json({ success: false, error: 'Server error' });
    }
  });
```

- [ ] **Step 3: Write tests**

Open `backend/src/db.js` test file at `backend/src/__tests__/onboarding.test.js`. Append the following test block:

```js
// ── feedbackPending + testimonial submission ──────────────────────────────────

describe('GET /api/onboarding/checklist feedbackPending', () => {
  const orgId = 'test-fbpending-org';

  beforeAll(async () => {
    await pool.query(`
      INSERT INTO users (id, email, password_hash, full_name, org_name, org_id, role, plan, status, email_verified)
      VALUES ($1, $2, 'hash', 'FB Org', 'FB Org Name', $1, 'admin', 'grow', 'active', true)
      ON CONFLICT (id) DO NOTHING
    `, [orgId, `fbpending_${orgId}@test.com`]);
  });

  afterAll(async () => {
    await pool.query(`DELETE FROM feedback_requests WHERE org_id = $1`, [orgId]);
    await pool.query(`DELETE FROM org_onboarding_progress WHERE org_id = $1`, [orgId]);
    await pool.query(`DELETE FROM users WHERE id = $1`, [orgId]);
  });

  it('returns feedbackPending=false when no feedback_requests row', async () => {
    if (!app) return;
    const token = mintUserToken(orgId);
    const res = await request(app)
      .get('/api/onboarding/checklist')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.feedbackPending).toBe(false);
  });

  it('returns feedbackPending=true when pending feedback_requests row exists', async () => {
    if (!app) return;
    await pool.query(
      `INSERT INTO feedback_requests (org_id, status, trigger_day) VALUES ($1, 'pending', 14)
       ON CONFLICT DO NOTHING`,
      [orgId],
    );
    const token = mintUserToken(orgId);
    const res = await request(app)
      .get('/api/onboarding/checklist')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.feedbackPending).toBe(true);
  });
});

describe('POST /api/onboarding/testimonial', () => {
  const orgId = 'test-testimonial-org';

  beforeAll(async () => {
    await pool.query(`
      INSERT INTO users (id, email, password_hash, full_name, org_name, org_id, role, plan, status, email_verified)
      VALUES ($1, $2, 'hash', 'Tmsl Org', 'Tmsl Org Name', $1, 'admin', 'grow', 'active', true)
      ON CONFLICT (id) DO NOTHING
    `, [orgId, `tmsl_${orgId}@test.com`]);
    await pool.query(
      `INSERT INTO feedback_requests (org_id, status, trigger_day) VALUES ($1, 'sent', 14)
       ON CONFLICT DO NOTHING`,
      [orgId],
    );
  });

  afterAll(async () => {
    await pool.query(`DELETE FROM testimonials WHERE org_id = $1`, [orgId]);
    await pool.query(`DELETE FROM feedback_requests WHERE org_id = $1`, [orgId]);
    await pool.query(`DELETE FROM users WHERE id = $1`, [orgId]);
  });

  it('rejects missing rating', async () => {
    if (!app) return;
    const token = mintUserToken(orgId);
    const res = await request(app)
      .post('/api/onboarding/testimonial')
      .set('Authorization', `Bearer ${token}`)
      .send({ message: 'Great product' });
    expect(res.status).toBe(400);
  });

  it('rejects rating out of range', async () => {
    if (!app) return;
    const token = mintUserToken(orgId);
    const res = await request(app)
      .post('/api/onboarding/testimonial')
      .set('Authorization', `Bearer ${token}`)
      .send({ rating: 6, message: 'Great product' });
    expect(res.status).toBe(400);
  });

  it('creates testimonial and marks feedback_request completed', async () => {
    if (!app) return;
    const token = mintUserToken(orgId);
    const res = await request(app)
      .post('/api/onboarding/testimonial')
      .set('Authorization', `Bearer ${token}`)
      .send({ rating: 5, message: 'Excellent tool!' });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const { rows } = await pool.query(
      `SELECT * FROM testimonials WHERE org_id = $1`, [orgId],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].rating).toBe(5);
    expect(rows[0].status).toBe('pending');

    const { rows: frRows } = await pool.query(
      `SELECT status FROM feedback_requests WHERE org_id = $1`, [orgId],
    );
    expect(frRows[0]?.status).toBe('completed');
  });
});
```

- [ ] **Step 4: Run tests**

```bash
cd volunteerflow/backend
npm test -- --testPathPattern=onboarding
```

Expected: all existing tests pass + new feedbackPending and testimonial tests pass.

- [ ] **Step 5: Commit**

```bash
git add volunteerflow/backend/src/routes/onboarding.js volunteerflow/backend/src/__tests__/onboarding.test.js
git commit -m "feat: add feedbackPending to checklist response and POST /onboarding/testimonial"
```

---

## Task 7: Staff backend — onboarding settings, analytics, testimonials

**Files:**
- Create: `backend/src/staff/onboarding.js`
- Modify: `backend/src/staff/index.js`

- [ ] **Step 1: Create `backend/src/staff/onboarding.js`**

```js
'use strict';
const { requireStaffAuth } = require('./middleware');

function staffOnboardingRouter(pool) {
  const router = require('express').Router();

  // GET /api/staff/onboarding/settings
  router.get('/settings', requireStaffAuth(pool), async (req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT testimonial_request_days, updated_at, updated_by
         FROM onboarding_settings WHERE id = 'global' LIMIT 1`,
      );
      res.json({ success: true, data: rows[0] || { testimonial_request_days: 14 } });
    } catch (err) {
      console.error('[staff/onboarding] GET settings error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // PATCH /api/staff/onboarding/settings
  router.patch('/settings', requireStaffAuth(pool), async (req, res) => {
    const { testimonialRequestDays } = req.body;
    const days = parseInt(testimonialRequestDays, 10);
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      return res.status(400).json({ error: 'testimonialRequestDays must be an integer 1–365' });
    }
    try {
      await pool.query(
        `UPDATE onboarding_settings
         SET testimonial_request_days = $1,
             updated_at = NOW(),
             updated_by = $2
         WHERE id = 'global'`,
        [days, req.staffUser?.name || 'staff'],
      );
      res.json({ success: true, data: { testimonialRequestDays: days } });
    } catch (err) {
      console.error('[staff/onboarding] PATCH settings error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // GET /api/staff/onboarding/analytics
  router.get('/analytics', requireStaffAuth(pool), async (req, res) => {
    try {
      const STEPS = ['profile', 'volunteers', 'event', 'roles', 'reports'];

      // Total orgs (admin role only — one row per org)
      const { rows: totalRows } = await pool.query(
        `SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'`,
      );
      const totalOrgs = parseInt(totalRows[0].cnt, 10);

      // Fully onboarded orgs
      const { rows: onboardedRows } = await pool.query(
        `SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin' AND onboarding_status = 'fully_onboarded'`,
      );
      const fullyOnboarded = parseInt(onboardedRows[0].cnt, 10);

      // Avg days to complete (only for fully onboarded orgs that have progress rows)
      const { rows: avgRows } = await pool.query(
        `SELECT AVG(EXTRACT(EPOCH FROM (max_completed - u.created_at)) / 86400)::NUMERIC(5,1) AS avg_days
         FROM users u
         JOIN (
           SELECT org_id, MAX(completed_at) AS max_completed
           FROM org_onboarding_progress
           WHERE completed = true
           GROUP BY org_id
         ) p ON p.org_id = u.id
         WHERE u.onboarding_status = 'fully_onboarded'`,
      );
      const avgDaysToComplete = parseFloat(avgRows[0]?.avg_days ?? 0);

      // Drop-off: for each step, count orgs where this is the last incomplete step
      const dropOffByStep = {};
      for (const step of STEPS) {
        const { rows: dropRows } = await pool.query(
          `SELECT COUNT(*) AS cnt
           FROM users u
           WHERE u.role = 'admin'
             AND u.onboarding_status = 'setup_in_progress'
             AND EXISTS (
               SELECT 1 FROM org_onboarding_progress op
               WHERE op.org_id = u.id AND op.step_id = $1 AND op.completed = false
             )
             AND NOT EXISTS (
               SELECT 1 FROM org_onboarding_progress op2
               WHERE op2.org_id = u.id AND op2.completed = false
                 AND ARRAY_POSITION($2::text[], op2.step_id) < ARRAY_POSITION($2::text[], $1)
             )`,
          [step, STEPS],
        );
        dropOffByStep[step] = parseInt(dropRows[0].cnt, 10);
      }

      // Testimonials pending review
      const { rows: tmslRows } = await pool.query(
        `SELECT COUNT(*) AS cnt FROM testimonials WHERE status = 'pending'`,
      );
      const testimonialsPending = parseInt(tmslRows[0].cnt, 10);

      res.json({
        success: true,
        data: {
          totalOrgs,
          fullyOnboarded,
          percentOnboarded: totalOrgs > 0 ? Math.round((fullyOnboarded / totalOrgs) * 100) : 0,
          inProgress:        totalOrgs - fullyOnboarded,
          avgDaysToComplete,
          dropOffByStep,
          testimonialsPending,
        },
      });
    } catch (err) {
      console.error('[staff/onboarding] GET analytics error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // GET /api/staff/onboarding/testimonials?status=pending&limit=50&offset=0
  router.get('/testimonials', requireStaffAuth(pool), async (req, res) => {
    const { status, limit = 50, offset = 0 } = req.query;
    try {
      let query  = `SELECT * FROM testimonials`;
      const params = [];
      if (status && ['pending','approved','rejected'].includes(status)) {
        query += ` WHERE status = $1`;
        params.push(status);
      }
      query += ` ORDER BY submitted_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
      params.push(Number(limit), Number(offset));

      const { rows } = await pool.query(query, params);

      const countQuery = status
        ? `SELECT COUNT(*) AS cnt FROM testimonials WHERE status = $1`
        : `SELECT COUNT(*) AS cnt FROM testimonials`;
      const { rows: countRows } = await pool.query(countQuery, status ? [status] : []);

      res.json({ success: true, data: rows, total: parseInt(countRows[0].cnt, 10) });
    } catch (err) {
      console.error('[staff/onboarding] GET testimonials error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // PATCH /api/staff/onboarding/testimonials/:id/status
  router.patch('/testimonials/:id/status', requireStaffAuth(pool), async (req, res) => {
    const { status } = req.body;
    if (!['approved','rejected'].includes(status)) {
      return res.status(400).json({ error: "status must be 'approved' or 'rejected'" });
    }
    try {
      const { rowCount } = await pool.query(
        `UPDATE testimonials
         SET status = $1, reviewed_at = NOW(), reviewed_by = $2
         WHERE id = $3`,
        [status, req.staffUser?.name || 'staff', req.params.id],
      );
      if (!rowCount) return res.status(404).json({ error: 'Not found' });
      res.json({ success: true });
    } catch (err) {
      console.error('[staff/onboarding] PATCH testimonial status error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return router;
}

module.exports = staffOnboardingRouter;
```

- [ ] **Step 2: Mount in `staff/index.js`**

Open `backend/src/staff/index.js`. Add:

```js
  router.use('/onboarding', require('./onboarding')(pool));
```

After the existing `router.use('/tickets', ...)` line.

- [ ] **Step 3: Commit**

```bash
git add volunteerflow/backend/src/staff/onboarding.js volunteerflow/backend/src/staff/index.js
git commit -m "feat: add staff onboarding settings, analytics, and testimonials routes"
```

---

## Task 8: Staff backend — email template CRUD

**Files:**
- Create: `backend/src/staff/templates.js`
- Modify: `backend/src/staff/index.js`

- [ ] **Step 1: Create `backend/src/staff/templates.js`**

```js
'use strict';
const { requireStaffAuth } = require('./middleware');

function staffTemplatesRouter(pool) {
  const router = require('express').Router();

  // GET /api/staff/email-templates?category=onboarding
  router.get('/', requireStaffAuth(pool), async (req, res) => {
    const { category } = req.query;
    try {
      let query  = `SELECT id, name, category, subject, body_html, variables, last_modified, last_modified_by
                    FROM email_templates`;
      const params = [];
      if (category && ['onboarding','feedback','testimonial'].includes(category)) {
        query += ` WHERE category = $1`;
        params.push(category);
      }
      query += ` ORDER BY category ASC, last_modified ASC`;
      const { rows } = await pool.query(query, params);
      res.json({ success: true, data: rows });
    } catch (err) {
      console.error('[staff/templates] GET error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // PUT /api/staff/email-templates/:id
  router.put('/:id', requireStaffAuth(pool), async (req, res) => {
    const { subject, bodyHtml } = req.body;
    if (!subject || typeof subject !== 'string' || !subject.trim()) {
      return res.status(400).json({ error: 'subject is required' });
    }
    if (bodyHtml !== undefined && typeof bodyHtml !== 'string') {
      return res.status(400).json({ error: 'bodyHtml must be a string' });
    }
    try {
      const { rows, rowCount } = await pool.query(
        `UPDATE email_templates
         SET subject          = $1,
             body_html        = $2,
             last_modified    = NOW(),
             last_modified_by = $3
         WHERE id = $4
         RETURNING id, name, category, subject, body_html, last_modified, last_modified_by`,
        [
          subject.trim(),
          bodyHtml ?? '',
          req.staffUser?.name || 'staff',
          req.params.id,
        ],
      );
      if (!rowCount) return res.status(404).json({ error: 'Template not found' });
      res.json({ success: true, data: rows[0] });
    } catch (err) {
      console.error('[staff/templates] PUT error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return router;
}

module.exports = staffTemplatesRouter;
```

- [ ] **Step 2: Mount in `staff/index.js`**

Add after the `/onboarding` mount from Task 7:

```js
  router.use('/email-templates', require('./templates')(pool));
```

- [ ] **Step 3: Commit**

```bash
git add volunteerflow/backend/src/staff/templates.js volunteerflow/backend/src/staff/index.js
git commit -m "feat: add staff email template GET/PUT routes"
```

---

## Task 9: Frontend — install TipTap

**Files:**
- Modify: `frontend/package.json` (via npm install)

- [ ] **Step 1: Install TipTap packages**

```bash
cd volunteerflow/frontend
npm install @tiptap/react @tiptap/pm @tiptap/starter-kit @tiptap/extension-link
```

- [ ] **Step 2: Verify install**

```bash
node -e "require('@tiptap/react'); console.log('TipTap OK')"
```

Expected: `TipTap OK`

- [ ] **Step 3: Commit**

```bash
git add volunteerflow/frontend/package.json volunteerflow/frontend/package-lock.json
git commit -m "chore: add TipTap rich text editor dependencies"
```

---

## Task 10: Frontend — FeedbackRequestModal + dashboard integration

**Files:**
- Create: `frontend/src/components/FeedbackRequestModal.tsx`
- Modify: `frontend/src/pages/dashboard.tsx`

- [ ] **Step 1: Create `FeedbackRequestModal.tsx`**

```tsx
import { useState } from 'react';
import { api } from '@/lib/api';

interface Props {
  onClose: () => void;
}

function StarSelector({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [hovered, setHovered] = useState(0);
  return (
    <div className="flex gap-1" role="group" aria-label="Star rating">
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          aria-label={`${star} star${star > 1 ? 's' : ''}`}
          className={`text-3xl transition-colors ${
            star <= (hovered || value) ? 'text-yellow-400' : 'text-neutral-300 dark:text-neutral-600'
          }`}
          onMouseEnter={() => setHovered(star)}
          onMouseLeave={() => setHovered(0)}
          onClick={() => onChange(star)}
        >
          ★
        </button>
      ))}
    </div>
  );
}

export default function FeedbackRequestModal({ onClose }: Props) {
  const [rating,    setRating]    = useState(0);
  const [message,   setMessage]   = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error,     setError]     = useState('');

  // Suppress for this browser session after interaction
  function dismiss() {
    sessionStorage.setItem('vf_feedback_dismissed', '1');
    onClose();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (rating === 0) { setError('Please select a star rating.'); return; }
    setSubmitting(true);
    setError('');
    try {
      await api.post('/onboarding/testimonial', { rating, message: message.trim() || '(no comment)' });
      sessionStorage.setItem('vf_feedback_dismissed', '1');
      onClose();
    } catch {
      setError('Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-xl w-full max-w-md p-6">
        <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100 mb-1">
          How's VolunteerFlow working for you?
        </h2>
        <p className="text-sm text-neutral-500 mb-5">
          Your feedback helps us improve. Takes 30 seconds.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-neutral-500 mb-2">
              Overall rating
            </label>
            <StarSelector value={rating} onChange={setRating} />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-neutral-500 mb-1">
              Tell us more <span className="font-normal normal-case">(optional)</span>
            </label>
            <textarea
              value={message}
              onChange={e => setMessage(e.target.value)}
              rows={3}
              placeholder="What's working well? What could be better?"
              className="w-full px-3 py-2 text-sm border border-neutral-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none resize-none"
            />
          </div>

          {error && <p className="text-sm text-red-500">{error}</p>}

          <div className="flex gap-3 pt-1">
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-sm font-semibold rounded-lg transition-colors"
            >
              {submitting ? 'Sending…' : 'Submit Feedback'}
            </button>
            <button
              type="button"
              onClick={dismiss}
              className="px-4 py-2 text-sm text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300 transition-colors"
            >
              Maybe Later
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Integrate into `dashboard.tsx`**

Open `frontend/src/pages/dashboard.tsx`. Add the import near the top with other component imports:

```tsx
import dynamic from 'next/dynamic';
const FeedbackRequestModal = dynamic(() => import('@/components/FeedbackRequestModal'), { ssr: false });
```

Find where `OnboardingChecklist` is imported (line ~34). After it add:

```tsx
import { useEffect, useState } from 'react';
```

(If `useEffect`/`useState` are already imported, skip adding duplicates — just add `FeedbackRequestModal` import.)

Inside the dashboard component, add state and effect to check `feedbackPending`:

```tsx
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);

  useEffect(() => {
    // Only show if not already dismissed this session
    if (sessionStorage.getItem('vf_feedback_dismissed')) return;
    api.get<{ feedbackPending?: boolean }>('/onboarding/checklist')
      .then(res => { if (res.feedbackPending) setShowFeedbackModal(true); })
      .catch(() => {});
  }, []);
```

At the bottom of the JSX return, before the closing `</Layout>` or outermost closing tag, add:

```tsx
      {showFeedbackModal && (
        <FeedbackRequestModal onClose={() => setShowFeedbackModal(false)} />
      )}
```

- [ ] **Step 3: Build check**

```bash
cd volunteerflow/frontend
npm run build 2>&1 | tail -20
```

Expected: build completes with no TypeScript errors.

- [ ] **Step 4: Commit**

```bash
git add volunteerflow/frontend/src/components/FeedbackRequestModal.tsx volunteerflow/frontend/src/pages/dashboard.tsx
git commit -m "feat: add FeedbackRequestModal triggered by feedbackPending checklist flag"
```

---

## Task 11: Frontend — /staff/feedback.tsx Testimonials tab

**Files:**
- Modify: `frontend/src/pages/staff/feedback.tsx`

- [ ] **Step 1: Read the current file to understand its exact structure before editing**

Run: `cat volunteerflow/frontend/src/pages/staff/feedback.tsx`

The file currently renders a list of `FeedbackItem` objects fetched from `GET /api/staff/feedback`.

- [ ] **Step 2: Rewrite to add Testimonials tab**

Replace the entire file content:

```tsx
import { useCallback, useEffect, useState } from 'react';
import { StaffLayout } from '@/components/staff/StaffLayout';
import { staffApi } from '@/lib/staffApi';

// ─── Types ────────────────────────────────────────────────────────────────────

interface FeedbackItem {
  id: string;
  org_id: string;
  org_name: string;
  type: 'suggestion' | 'feedback';
  message: string;
  status: 'new' | 'reviewed';
  created_at: string;
}

interface Testimonial {
  id: string;
  org_id: string;
  org_name: string;
  rating: number;
  message: string;
  status: 'pending' | 'approved' | 'rejected';
  submitted_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
}

type Tab = 'feedback' | 'testimonials';
type TmslFilter = 'all' | 'pending' | 'approved' | 'rejected';

// ─── Star display ─────────────────────────────────────────────────────────────

function Stars({ rating }: { rating: number }) {
  return (
    <span className="text-yellow-400 text-sm tracking-tight">
      {'★'.repeat(rating)}{'☆'.repeat(5 - rating)}
    </span>
  );
}

// ─── Status badge ─────────────────────────────────────────────────────────────

function Badge({ status }: { status: string }) {
  const map: Record<string, string> = {
    pending:  'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300',
    approved: 'bg-green-100  text-green-800  dark:bg-green-900/30  dark:text-green-300',
    rejected: 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400',
    new:      'bg-blue-100   text-blue-800   dark:bg-blue-900/30   dark:text-blue-300',
    reviewed: 'bg-neutral-100 text-neutral-500 dark:bg-neutral-700 dark:text-neutral-400',
  };
  return (
    <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium capitalize ${map[status] ?? ''}`}>
      {status}
    </span>
  );
}

// ─── Feedback tab ─────────────────────────────────────────────────────────────

function FeedbackTab() {
  const [items, setItems]         = useState<FeedbackItem[]>([]);
  const [loading, setLoading]     = useState(true);
  const [error, setError]         = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const loadItems = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await staffApi.get('/feedback') as { data: FeedbackItem[] };
      setItems(res.data ?? []);
    } catch {
      setError('Failed to load feedback.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadItems(); }, [loadItems]);

  async function toggleStatus(item: FeedbackItem) {
    const newStatus = item.status === 'new' ? 'reviewed' : 'new';
    setTogglingId(item.id);
    try {
      await staffApi.patch(`/feedback/${item.id}/status`, { status: newStatus });
      await loadItems();
    } catch {
      await loadItems();
    } finally {
      setTogglingId(null);
    }
  }

  if (loading) return <p className="text-sm text-neutral-400 py-8 text-center">Loading…</p>;
  if (error)   return <p className="text-sm text-red-500 py-4">{error}</p>;
  if (!items.length) return <p className="text-sm text-neutral-400 py-8 text-center">No feedback yet.</p>;

  return (
    <div className="space-y-2">
      {items.map(item => (
        <div
          key={item.id}
          className="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 overflow-hidden"
        >
          <button
            className="w-full flex items-center justify-between px-5 py-3 text-left hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors"
            onClick={() => setExpandedId(expandedId === item.id ? null : item.id)}
          >
            <div className="flex items-center gap-3 min-w-0">
              <Badge status={item.status} />
              <span className="text-sm font-medium text-neutral-800 dark:text-neutral-200 truncate">
                {item.org_name || item.org_id}
              </span>
              <span className="text-xs text-neutral-400 hidden sm:block">
                {item.type}
              </span>
            </div>
            <span className="text-xs text-neutral-400 shrink-0 ml-4">
              {new Date(item.created_at).toLocaleDateString()}
            </span>
          </button>
          {expandedId === item.id && (
            <div className="px-5 pb-4 border-t border-neutral-100 dark:border-neutral-700 pt-3 space-y-3">
              <p className="text-sm text-neutral-700 dark:text-neutral-300 whitespace-pre-wrap">{item.message}</p>
              <button
                onClick={() => toggleStatus(item)}
                disabled={togglingId === item.id}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-50"
              >
                {togglingId === item.id ? 'Saving…' : item.status === 'new' ? 'Mark reviewed' : 'Mark as new'}
              </button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

// ─── Testimonials tab ─────────────────────────────────────────────────────────

function TestimonialsTab() {
  const [items, setItems]       = useState<Testimonial[]>([]);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState('');
  const [filter, setFilter]     = useState<TmslFilter>('all');
  const [actingId, setActingId] = useState<string | null>(null);

  const loadItems = useCallback(async (f: TmslFilter) => {
    setLoading(true);
    setError('');
    try {
      const query = f !== 'all' ? `?status=${f}` : '';
      const res = await staffApi.get(`/onboarding/testimonials${query}`) as { data: Testimonial[] };
      setItems(res.data ?? []);
    } catch {
      setError('Failed to load testimonials.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadItems(filter); }, [loadItems, filter]);

  async function setStatus(id: string, status: 'approved' | 'rejected') {
    setActingId(id);
    try {
      await staffApi.patch(`/onboarding/testimonials/${id}/status`, { status });
      await loadItems(filter);
    } catch {
      await loadItems(filter);
    } finally {
      setActingId(null);
    }
  }

  return (
    <div className="space-y-4">
      {/* Filter bar */}
      <div className="flex gap-2 flex-wrap">
        {(['all','pending','approved','rejected'] as TmslFilter[]).map(f => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-3 py-1 rounded-full text-xs font-medium capitalize transition-colors ${
              filter === f
                ? 'bg-blue-600 text-white'
                : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700'
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      {loading && <p className="text-sm text-neutral-400 py-8 text-center">Loading…</p>}
      {error   && <p className="text-sm text-red-500 py-4">{error}</p>}
      {!loading && !error && !items.length && (
        <p className="text-sm text-neutral-400 py-8 text-center">No testimonials yet.</p>
      )}

      {!loading && !error && items.map(t => (
        <div
          key={t.id}
          className={`rounded-xl border p-5 space-y-2 transition-opacity ${
            t.status === 'rejected'
              ? 'border-neutral-200 dark:border-neutral-700 opacity-50'
              : t.status === 'approved'
              ? 'border-green-200 dark:border-green-800 border-l-4 border-l-green-500'
              : 'border-neutral-200 dark:border-neutral-700'
          } bg-white dark:bg-neutral-900`}
        >
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3">
              <span className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">{t.org_name}</span>
              <Stars rating={t.rating} />
              <Badge status={t.status} />
            </div>
            <span className="text-xs text-neutral-400">{new Date(t.submitted_at).toLocaleDateString()}</span>
          </div>

          <p className="text-sm text-neutral-700 dark:text-neutral-300 whitespace-pre-wrap">{t.message}</p>

          {t.status === 'pending' && (
            <div className="flex gap-3 pt-1">
              <button
                onClick={() => setStatus(t.id, 'approved')}
                disabled={actingId === t.id}
                className="text-xs font-semibold text-green-600 dark:text-green-400 hover:underline disabled:opacity-50"
              >
                {actingId === t.id ? '…' : 'Approve'}
              </button>
              <button
                onClick={() => setStatus(t.id, 'rejected')}
                disabled={actingId === t.id}
                className="text-xs font-semibold text-red-500 dark:text-red-400 hover:underline disabled:opacity-50"
              >
                {actingId === t.id ? '…' : 'Reject'}
              </button>
            </div>
          )}

          {t.reviewed_by && (
            <p className="text-xs text-neutral-400">
              Reviewed by {t.reviewed_by} · {t.reviewed_at ? new Date(t.reviewed_at).toLocaleDateString() : ''}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function StaffFeedbackPage() {
  const [tab, setTab] = useState<Tab>('feedback');

  return (
    <StaffLayout>
      <div className="max-w-3xl mx-auto px-4 py-8">
        <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100 mb-6">
          Feedback & Testimonials
        </h1>

        {/* Tab bar */}
        <div className="flex gap-1 mb-6 border-b border-neutral-200 dark:border-neutral-700">
          {(['feedback','testimonials'] as Tab[]).map(t => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-4 py-2 text-sm font-medium capitalize border-b-2 transition-colors -mb-px ${
                tab === t
                  ? 'border-blue-500 text-blue-600 dark:text-blue-400'
                  : 'border-transparent text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        {tab === 'feedback'      && <FeedbackTab />}
        {tab === 'testimonials'  && <TestimonialsTab />}
      </div>
    </StaffLayout>
  );
}
```

- [ ] **Step 3: Build check**

```bash
cd volunteerflow/frontend
npm run build 2>&1 | grep -E "error|Error|✓" | head -20
```

Expected: no TypeScript errors for this file.

- [ ] **Step 4: Commit**

```bash
git add volunteerflow/frontend/src/pages/staff/feedback.tsx
git commit -m "feat: add Testimonials tab to /staff/feedback with approve/reject"
```

---

## Task 12: Frontend — /staff/templates.tsx (TipTap editor)

**Files:**
- Create: `frontend/src/pages/staff/templates.tsx`

TipTap uses browser APIs — the editor component must be loaded with `dynamic(..., { ssr: false })`.

- [ ] **Step 1: Create `frontend/src/pages/staff/templates.tsx`**

```tsx
import { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Head from 'next/head';
import { StaffLayout } from '@/components/staff/StaffLayout';
import { staffApi } from '@/lib/staffApi';

// TipTap must be client-only (uses browser DOM APIs)
const RichEditor = dynamic(() => import('@/components/staff/RichEditor'), { ssr: false });

// ─── Types ────────────────────────────────────────────────────────────────────

interface EmailTemplate {
  id: string;
  name: string;
  category: string;
  subject: string;
  body_html: string;
  variables: string[];
  last_modified: string;
  last_modified_by: string | null;
}

// ─── Variable chips ───────────────────────────────────────────────────────────

const VARIABLES = [
  '{{organization_name}}',
  '{{admin_name}}',
  '{{admin_email}}',
  '{{first_event}}',
  '{{checklist_url}}',
  '{{feedback_url}}',
  '{{days_active}}',
  '{{incomplete_step}}',
];

// ─── Category label map ───────────────────────────────────────────────────────

const CATEGORY_LABELS: Record<string, string> = {
  onboarding:  'Onboarding',
  feedback:    'Feedback Request',
  testimonial: 'Testimonial',
};

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function StaffTemplatesPage() {
  const [templates, setTemplates]   = useState<EmailTemplate[]>([]);
  const [loading, setLoading]       = useState(true);
  const [error, setError]           = useState('');
  const [selected, setSelected]     = useState<EmailTemplate | null>(null);
  const [subject, setSubject]       = useState('');
  const [bodyHtml, setBodyHtml]     = useState('');
  const [saving, setSaving]         = useState(false);
  const [saveMsg, setSaveMsg]       = useState('');
  const insertVarRef                = useRef<((v: string) => void) | null>(null);

  const loadTemplates = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await staffApi.get('/email-templates') as { data: EmailTemplate[] };
      setTemplates(res.data ?? []);
    } catch {
      setError('Failed to load templates.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadTemplates(); }, [loadTemplates]);

  function selectTemplate(t: EmailTemplate) {
    setSelected(t);
    setSubject(t.subject);
    setBodyHtml(t.body_html);
    setSaveMsg('');
  }

  async function handleSave() {
    if (!selected) return;
    setSaving(true);
    setSaveMsg('');
    try {
      const res = await staffApi.put(`/email-templates/${selected.id}`, {
        subject,
        bodyHtml,
      }) as { data: EmailTemplate };
      // Update local list
      setTemplates(prev => prev.map(t => t.id === res.data.id ? res.data : t));
      setSelected(res.data);
      setSaveMsg('Saved ✓');
      setTimeout(() => setSaveMsg(''), 3000);
    } catch {
      setSaveMsg('Save failed — try again.');
    } finally {
      setSaving(false);
    }
  }

  // Group templates by category
  const grouped = templates.reduce<Record<string, EmailTemplate[]>>((acc, t) => {
    acc[t.category] = acc[t.category] || [];
    acc[t.category].push(t);
    return acc;
  }, {});

  return (
    <StaffLayout>
      <Head><title>Email Templates · Staff</title></Head>
      <div className="flex h-[calc(100vh-64px)] overflow-hidden">

        {/* ── Template list sidebar ── */}
        <aside className="w-64 shrink-0 border-r border-neutral-200 dark:border-neutral-700 overflow-y-auto py-4 px-3 bg-white dark:bg-neutral-900">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-500 mb-3 px-2">
            Email Templates
          </h2>

          {loading && <p className="text-sm text-neutral-400 px-2">Loading…</p>}
          {error   && <p className="text-sm text-red-500 px-2">{error}</p>}

          {Object.entries(grouped).map(([category, list]) => (
            <div key={category} className="mb-4">
              <p className="text-xs font-semibold text-neutral-400 uppercase tracking-wide px-2 mb-1">
                {CATEGORY_LABELS[category] ?? category}
              </p>
              {list.map(t => (
                <button
                  key={t.id}
                  onClick={() => selectTemplate(t)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-sm transition-colors mb-0.5 ${
                    selected?.id === t.id
                      ? 'bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 font-medium'
                      : 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                  }`}
                >
                  {t.name}
                </button>
              ))}
            </div>
          ))}
        </aside>

        {/* ── Editor area ── */}
        <main className="flex-1 overflow-y-auto">
          {!selected ? (
            <div className="flex items-center justify-center h-full text-neutral-400 text-sm">
              Select a template to edit
            </div>
          ) : (
            <div className="flex flex-col lg:flex-row h-full">

              {/* Editor panel */}
              <div className="flex-1 p-6 space-y-4 overflow-y-auto">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">
                    {selected.name}
                  </h2>
                  <div className="flex items-center gap-3">
                    {saveMsg && (
                      <span className={`text-xs font-medium ${saveMsg.includes('✓') ? 'text-green-500' : 'text-red-500'}`}>
                        {saveMsg}
                      </span>
                    )}
                    <button
                      onClick={handleSave}
                      disabled={saving}
                      className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-sm font-semibold rounded-lg transition-colors"
                    >
                      {saving ? 'Saving…' : 'Save'}
                    </button>
                  </div>
                </div>

                {/* Subject */}
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-neutral-500 mb-1">
                    Subject
                  </label>
                  <input
                    value={subject}
                    onChange={e => setSubject(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-neutral-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
                  />
                </div>

                {/* Variable chips */}
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-neutral-500 mb-2">
                    Variables — click to insert at cursor
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {VARIABLES.map(v => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => insertVarRef.current?.(v)}
                        className="px-2 py-1 bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 text-xs rounded-md font-mono hover:bg-blue-100 dark:hover:bg-blue-900 hover:text-blue-700 dark:hover:text-blue-300 transition-colors"
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </div>

                {/* TipTap editor */}
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-neutral-500 mb-2">
                    Body
                  </label>
                  <RichEditor
                    content={bodyHtml}
                    onChange={setBodyHtml}
                    onInsertVar={(fn) => { insertVarRef.current = fn; }}
                  />
                </div>

                {/* Last modified */}
                {selected.last_modified_by && (
                  <p className="text-xs text-neutral-400">
                    Last edited by {selected.last_modified_by} ·{' '}
                    {new Date(selected.last_modified).toLocaleString()}
                  </p>
                )}
              </div>

              {/* Live preview panel */}
              <div className="w-full lg:w-80 shrink-0 border-t lg:border-t-0 lg:border-l border-neutral-200 dark:border-neutral-700 p-6 overflow-y-auto">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-500 mb-3">
                  Preview
                </h3>
                <p className="text-xs text-neutral-500 mb-2 font-medium truncate">
                  Subject: {subject}
                </p>
                <div
                  className="prose prose-sm dark:prose-invert max-w-none border border-neutral-200 dark:border-neutral-700 rounded-lg p-4 bg-white dark:bg-neutral-900 text-sm"
                  dangerouslySetInnerHTML={{ __html: bodyHtml }}
                />
              </div>
            </div>
          )}
        </main>
      </div>
    </StaffLayout>
  );
}
```

- [ ] **Step 2: Create `frontend/src/components/staff/RichEditor.tsx`**

This is the TipTap component loaded client-side only.

```tsx
import { useEffect, useCallback } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';

interface Props {
  content: string;
  onChange: (html: string) => void;
  onInsertVar: (fn: (variable: string) => void) => void;
}

export default function RichEditor({ content, onChange, onInsertVar }: Props) {
  const editor = useEditor({
    extensions: [
      StarterKit,
      Link.configure({ openOnClick: false }),
    ],
    content,
    onUpdate({ editor }) {
      onChange(editor.getHTML());
    },
  });

  // Expose insertVariable function to parent via callback
  const insertVariable = useCallback((variable: string) => {
    if (!editor) return;
    editor.chain().focus().insertContent(variable).run();
  }, [editor]);

  useEffect(() => {
    onInsertVar(insertVariable);
  }, [insertVariable, onInsertVar]);

  // Sync content when parent switches templates
  useEffect(() => {
    if (editor && content !== editor.getHTML()) {
      editor.commands.setContent(content, false);
    }
  }, [content, editor]);

  if (!editor) return null;

  const btn = (active: boolean) =>
    `px-2 py-1 rounded text-xs font-medium transition-colors ${
      active
        ? 'bg-neutral-800 text-white dark:bg-neutral-200 dark:text-neutral-900'
        : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
    }`;

  return (
    <div className="border border-neutral-300 dark:border-neutral-600 rounded-lg overflow-hidden">
      {/* Toolbar */}
      <div className="flex items-center gap-1 px-2 py-1.5 border-b border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 flex-wrap">
        <button type="button" onClick={() => editor.chain().focus().toggleBold().run()}
          className={btn(editor.isActive('bold'))}>B</button>
        <button type="button" onClick={() => editor.chain().focus().toggleItalic().run()}
          className={btn(editor.isActive('italic'))}>I</button>
        <button type="button" onClick={() => editor.chain().focus().toggleBulletList().run()}
          className={btn(editor.isActive('bulletList'))}>• List</button>
        <button type="button" onClick={() => editor.chain().focus().toggleOrderedList().run()}
          className={btn(editor.isActive('orderedList'))}>1. List</button>
        <button type="button" onClick={() => {
          const url = window.prompt('URL');
          if (url) editor.chain().focus().setLink({ href: url }).run();
        }} className={btn(editor.isActive('link'))}>Link</button>
        <button type="button" onClick={() => editor.chain().focus().unsetLink().run()}
          className="px-2 py-1 rounded text-xs text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300 transition-colors">
          Unlink
        </button>
      </div>

      {/* Editor content */}
      <EditorContent
        editor={editor}
        className="prose prose-sm dark:prose-invert max-w-none px-4 py-3 min-h-[200px] bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:outline-none"
      />
    </div>
  );
}
```

- [ ] **Step 3: Build check**

```bash
cd volunteerflow/frontend
npm run build 2>&1 | grep -E "error TS|Failed" | head -20
```

Expected: no TypeScript errors.

- [ ] **Step 4: Commit**

```bash
git add volunteerflow/frontend/src/pages/staff/templates.tsx volunteerflow/frontend/src/components/staff/RichEditor.tsx
git commit -m "feat: add /staff/templates email template editor with TipTap rich text"
```

---

## Task 13: Frontend — /staff/index.tsx analytics section

**Files:**
- Modify: `frontend/src/pages/staff/index.tsx`

- [ ] **Step 1: Add analytics data fetching to `staff/index.tsx`**

Open `frontend/src/pages/staff/index.tsx`. Add a new interface and fetching hook near the top of the file (after existing interfaces):

```tsx
interface OnboardingAnalytics {
  totalOrgs: number;
  fullyOnboarded: number;
  percentOnboarded: number;
  inProgress: number;
  avgDaysToComplete: number;
  dropOffByStep: Record<string, number>;
  testimonialsPending: number;
}
```

Inside the page component, add state and effect to load analytics:

```tsx
  const [analytics, setAnalytics]       = useState<OnboardingAnalytics | null>(null);
  const [analyticsError, setAnalyticsError] = useState(false);
  const [testimonialDays, setTestimonialDays] = useState(14);
  const [savingDays, setSavingDays]     = useState(false);
  const [daysSaved, setDaysSaved]       = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.allSettled([
      staffApi.get('/onboarding/analytics') as Promise<{ data: OnboardingAnalytics }>,
      staffApi.get('/onboarding/settings')  as Promise<{ data: { testimonial_request_days: number } }>,
    ]).then(([analyticsResult, settingsResult]) => {
      if (cancelled) return;
      if (analyticsResult.status === 'fulfilled') setAnalytics(analyticsResult.value.data);
      else setAnalyticsError(true);
      if (settingsResult.status === 'fulfilled') {
        setTestimonialDays(settingsResult.value.data.testimonial_request_days ?? 14);
      }
    });
    return () => { cancelled = true; };
  }, []);

  async function saveTestimonialDays() {
    setSavingDays(true);
    try {
      await staffApi.patch('/onboarding/settings', { testimonialRequestDays: testimonialDays });
      setDaysSaved(true);
      setTimeout(() => setDaysSaved(false), 3000);
    } catch { /* non-critical */ } finally {
      setSavingDays(false);
    }
  }
```

- [ ] **Step 2: Add analytics UI section to the JSX**

Find a natural place to append the analytics section inside the page's JSX return — after the existing `ManagementMetrics` component or at the end of the main content area. Add:

```tsx
        {/* ── Onboarding Analytics ─────────────────────────────────────────── */}
        <section className="mt-10">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-gray-500 mb-4">
            Onboarding Analytics
          </h2>

          {analyticsError && (
            <p className="text-sm text-red-400 mb-4">Failed to load onboarding analytics.</p>
          )}

          {analytics && (
            <>
              {/* Metric cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
                {[
                  { label: '% Fully Onboarded',        value: `${analytics.percentOnboarded}%` },
                  { label: 'Avg Days to Complete',      value: analytics.avgDaysToComplete > 0 ? `${analytics.avgDaysToComplete}d` : '—' },
                  { label: 'Orgs In Progress',          value: analytics.inProgress },
                  { label: 'Testimonials Pending',      value: analytics.testimonialsPending },
                ].map(({ label, value }) => (
                  <div key={label} className="rounded-xl border border-gray-800 bg-gray-900 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">{label}</p>
                    <p className="text-2xl font-bold text-amber-400 mt-2">{value}</p>
                  </div>
                ))}
              </div>

              {/* Drop-off chart */}
              <div className="rounded-xl border border-gray-800 bg-gray-900 p-5 mb-6">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500 mb-4">
                  Where orgs get stuck
                </h3>
                {Object.entries(analytics.dropOffByStep).map(([step, count]) => {
                  const max = Math.max(...Object.values(analytics.dropOffByStep), 1);
                  const pct = Math.round((count / max) * 100);
                  return (
                    <div key={step} className="flex items-center gap-3 mb-2">
                      <span className="text-xs text-gray-400 w-24 capitalize shrink-0">{step}</span>
                      <div className="flex-1 h-2 bg-gray-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-amber-500 rounded-full transition-all duration-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="text-xs text-gray-400 w-6 text-right">{count}</span>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {/* Testimonial days setting */}
          <div className="rounded-xl border border-gray-800 bg-gray-900 p-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500 mb-3">
              Testimonial Request Timing
            </h3>
            <div className="flex items-center gap-3">
              <label className="text-sm text-gray-300">
                Request testimonial after
              </label>
              <input
                type="number"
                min={1}
                max={365}
                value={testimonialDays}
                onChange={e => setTestimonialDays(Math.max(1, Math.min(365, parseInt(e.target.value, 10) || 14)))}
                className="w-20 px-2 py-1.5 text-sm border border-gray-700 rounded-lg bg-gray-800 text-gray-100 focus:ring-2 focus:ring-amber-500 outline-none text-center"
              />
              <label className="text-sm text-gray-300">days active</label>
              <button
                onClick={saveTestimonialDays}
                disabled={savingDays}
                className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 disabled:bg-amber-800 text-gray-900 text-xs font-semibold rounded-lg transition-colors"
              >
                {savingDays ? 'Saving…' : daysSaved ? 'Saved ✓' : 'Save'}
              </button>
            </div>
          </div>
        </section>
```

- [ ] **Step 3: Build check**

```bash
cd volunteerflow/frontend
npm run build 2>&1 | grep -E "error TS|Failed" | head -20
```

Expected: no TypeScript errors.

- [ ] **Step 4: Commit**

```bash
git add volunteerflow/frontend/src/pages/staff/index.tsx
git commit -m "feat: add onboarding analytics section and testimonial timing setting to /staff"
```

---

## Task 14: Frontend — add Templates nav link + final wiring

**Files:**
- Modify: `frontend/src/components/Sidebar.tsx`

- [ ] **Step 1: Add Templates link to the staff sidebar**

Open `frontend/src/components/Sidebar.tsx`. Find where the staff section nav links are defined (look for `href="/staff"` or `href="/staff/feedback"` or similar staff-only items).

Add a Templates entry alongside the other staff links:

```tsx
{ href: '/staff/templates', label: 'Email Templates', icon: '✉', staffOnly: true },
```

(Match the exact format used by surrounding nav items — use whatever `icon`, `label`, or `href` fields the existing items use.)

- [ ] **Step 2: Build and verify no TypeScript errors**

```bash
cd volunteerflow/frontend
npm run build 2>&1 | grep -E "error TS|Failed" | head -20
```

Expected: clean build.

- [ ] **Step 3: Full smoke test — start both servers**

```bash
# Terminal 1
cd volunteerflow/backend && npm run dev

# Terminal 2
cd volunteerflow/frontend && npm run dev
```

Manual checks:
1. Register a new org account → check backend logs for `[onboardingDrip] Seeded drip workflows`
2. Visit `/dashboard` — `OnboardingChecklist` should appear
3. Visit `/staff/feedback` — two tabs: Feedback and Testimonials
4. Visit `/staff/templates` — template list sidebar + TipTap editor loads
5. Visit `/staff` — Onboarding Analytics section visible at bottom with testimonial days input

- [ ] **Step 4: Final commit**

```bash
git add volunteerflow/frontend/src/components/Sidebar.tsx
git commit -m "feat: add Email Templates nav link to staff sidebar"
```

---

## Self-Review Checklist

All spec requirements covered:

| Spec requirement | Task |
|---|---|
| 4 new DB tables + onboarding_status column | Task 1 |
| 6 seeded email templates | Task 1 |
| HTML email support in mailer | Task 2 |
| 3 new automation triggers | Task 3 |
| org-admin vars in buildVars | Task 3 |
| template_id runtime lookup in send_email | Task 3 |
| seedDripWorkflows on register | Task 4 |
| checkAndFireOverdueSteps hourly cron | Task 5 |
| checkAndRequestTestimonials daily cron | Task 5 |
| feedbackPending in checklist response | Task 6 |
| POST /onboarding/testimonial | Task 6 |
| Staff onboarding settings GET/PATCH | Task 7 |
| Staff analytics endpoint | Task 7 |
| Staff testimonials GET/PATCH status | Task 7 |
| Staff email templates GET/PUT | Task 8 |
| TipTap installation | Task 9 |
| FeedbackRequestModal component | Task 10 |
| Dashboard integration for modal | Task 10 |
| /staff/feedback Testimonials tab | Task 11 |
| /staff/templates page + RichEditor | Task 12 |
| /staff analytics section + setting | Task 13 |
| Templates nav link in Sidebar | Task 14 |
