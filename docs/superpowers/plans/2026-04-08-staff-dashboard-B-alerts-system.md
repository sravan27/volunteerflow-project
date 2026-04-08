# Staff Dashboard B: Internal Alerts System — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a real-time internal alert system that notifies staff of critical org events via a WebSocket bell and a grouped `/staff/alerts` page.

**Architecture:** A shared `alertService.js` handles all alert creation (INSERT + socket emit). Instant hooks fire fire-and-forget from auth, billing, and data routes. A 15-minute cron handles periodic checks (trial ending, inactive, stuck onboarding). A `/staff` socket.io namespace authenticates staff via the `vf_staff_token` cookie and broadcasts `staff:alert:new` to the `staff` room. Frontend `AlertBell.tsx` connects to this namespace and increments an unread badge on each event.

**Tech Stack:** Express.js, PostgreSQL (`pg` Pool), `node-cron`, `socket.io` (existing), `socket.io-client` (existing in frontend), Next.js 14 Pages Router, TypeScript (frontend), Tailwind CSS.

**Codebase notes for subagents (READ THIS FIRST):**
- Backend is plain JavaScript (`'use strict'`). No TypeScript on the backend.
- `staff_users.id` is `TEXT` (not UUID). The `read_by` column on `staff_alerts` must be `TEXT`.
- The feedback submission route that fires the `negative_feedback` alert is in `backend/src/routes/data.js` (not `staff/feedback.js`).
- The `invoice.paid` Stripe hook is in `backend/src/routes/billing.js` (not `index.js`).
- The retention setting lives in the `system_settings` table (key `alert_retention_days`), not a `staff_settings` table (which doesn't exist).
- Socket.io uses a separate `/staff` namespace (not the default namespace — that's used by chat). Staff auth reads `vf_staff_token` from the cookie header in the socket handshake.
- `jwt` is already `require`d in `backend/src/index.js` as `const jwt = require('jsonwebtoken')`.
- Frontend env var for backend URL: `process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001'`.
- Run TypeScript checks from the frontend directory: `../../node_modules/.bin/tsc --noEmit` or use the monorepo tsc at `g:/volunteerflow-project/volunteerflow/node_modules/.bin/tsc --noEmit`.
- Run backend tests from `backend/`: `npx jest src/__tests__/alertService.test.js --no-coverage`.

---

## File Map

### Backend — new files
```
backend/src/staff/alertService.js           createAlert, runPeriodicAlerts, runAlertCleanup
backend/src/staff/alerts.js                 Express router for /api/staff/alerts
backend/src/staff/schema_v4.sql             staff_alerts table + indexes + permission seeds
backend/src/__tests__/alertService.test.js  unit tests for createAlert + dedup logic
```

### Backend — modified files
```
backend/src/staff/cron.js           add runPeriodicAlerts (15 min) + runAlertCleanup (3am)
backend/src/staff/index.js          accept io param, mount alerts router
backend/src/staff/settings.js       add GET/POST /alerts retention routes
backend/src/routes/auth.js          accept io, fire new_signup hook after INSERT
backend/src/routes/billing.js       accept io, fire payment_received hook in invoice.paid case
backend/src/routes/data.js          accept io, fire negative_feedback hook in POST /feedback
backend/src/index.js                create /staff namespace, add auth middleware, pass io to routers
```

### Frontend — new files
```
frontend/src/components/staff/AlertBell.tsx   bell icon with unread badge + WS listener
frontend/src/pages/staff/alerts.tsx           /staff/alerts grouped page
```

### Frontend — modified files
```
frontend/src/components/staff/StaffHeader.tsx   add AlertBell to header
frontend/src/lib/staffPermissions.ts            add ALERTS_VIEW, ALERTS_MANAGE
```

---

### Task 1: DB Migration

**Files:**
- Create: `backend/src/staff/schema_v4.sql`

- [ ] **Step 1: Write schema_v4.sql**

```sql
-- backend/src/staff/schema_v4.sql
-- Run once. Safe to re-run (IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS staff_alerts (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type        TEXT NOT NULL,
  org_id      UUID REFERENCES users(id) ON DELETE CASCADE,
  org_name    TEXT,
  message     TEXT NOT NULL,
  metadata    JSONB DEFAULT '{}',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  read_at     TIMESTAMPTZ,
  read_by     TEXT REFERENCES staff_users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_staff_alerts_type       ON staff_alerts(type);
CREATE INDEX IF NOT EXISTS idx_staff_alerts_org_id     ON staff_alerts(org_id);
CREATE INDEX IF NOT EXISTS idx_staff_alerts_created_at ON staff_alerts(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_staff_alerts_read_at    ON staff_alerts(read_at);

-- alerts.view: bell + /staff/alerts page (Owner, Super Admin, Admin, Manager)
-- alerts.manage: mark/delete alerts + change retention (Owner, Super Admin, Admin)
UPDATE staff_roles
  SET permissions = permissions || '{"alerts.view": true, "alerts.manage": true}'::jsonb
  WHERE id IN ('role_owner', 'role_super_admin', 'role_admin');

UPDATE staff_roles
  SET permissions = permissions || '{"alerts.view": true}'::jsonb
  WHERE id = 'role_manager';
```

- [ ] **Step 2: Run the migration against the database**

```bash
# From the project root or using psql directly:
psql "$DATABASE_URL" -f volunteerflow/backend/src/staff/schema_v4.sql
```

Expected: `CREATE TABLE`, `CREATE INDEX` (×4), `UPDATE 3`, `UPDATE 1`

- [ ] **Step 3: Commit**

```bash
git add volunteerflow/backend/src/staff/schema_v4.sql
git commit -m "feat: add staff_alerts table and alerts permissions (migration v4)"
```

---

### Task 2: alertService.js — createAlert

**Files:**
- Create: `backend/src/staff/alertService.js`
- Create: `backend/src/__tests__/alertService.test.js`

- [ ] **Step 1: Write failing test for createAlert**

Create `backend/src/__tests__/alertService.test.js`:

```js
'use strict';

const { createAlert } = require('../staff/alertService');

function makeMockPool(rows = []) {
  return { query: jest.fn().mockResolvedValue({ rows }) };
}

function makeMockIo() {
  const emit = jest.fn();
  const to = jest.fn().mockReturnValue({ emit });
  return { to, emit };
}

describe('createAlert', () => {
  it('inserts an alert row and emits staff:alert:new', async () => {
    const fakeRow = {
      id: 'uuid-1',
      type: 'new_signup',
      org_id: 'org-uuid-1',
      org_name: 'Acme Corp',
      message: 'Acme Corp just signed up',
      metadata: {},
      created_at: new Date().toISOString(),
      read_at: null,
      read_by: null,
    };
    const pool = makeMockPool([fakeRow]);
    const io = makeMockIo();

    const result = await createAlert(pool, io, {
      type: 'new_signup',
      orgId: 'org-uuid-1',
      orgName: 'Acme Corp',
      message: 'Acme Corp just signed up',
      metadata: { email: 'admin@acme.com' },
    });

    expect(pool.query).toHaveBeenCalledTimes(1);
    const [sql, params] = pool.query.mock.calls[0];
    expect(sql).toMatch(/INSERT INTO staff_alerts/i);
    expect(params).toContain('new_signup');
    expect(params).toContain('Acme Corp just signed up');

    expect(io.to).toHaveBeenCalledWith('staff');
    expect(io.to('staff').emit).toHaveBeenCalledWith(
      'staff:alert:new',
      expect.objectContaining({ type: 'new_signup', orgName: 'Acme Corp' })
    );

    expect(result).toEqual(fakeRow);
  });

  it('skips emit when io is null', async () => {
    const fakeRow = { id: 'uuid-2', type: 'inactive', org_id: null, org_name: null, message: 'test', metadata: {}, created_at: new Date().toISOString(), read_at: null, read_by: null };
    const pool = makeMockPool([fakeRow]);

    // Should not throw
    const result = await createAlert(pool, null, { type: 'inactive', orgId: null, orgName: null, message: 'test' });
    expect(result).toEqual(fakeRow);
  });

  it('returns undefined and does not throw on db error', async () => {
    const pool = { query: jest.fn().mockRejectedValue(new Error('db down')) };
    const io = makeMockIo();

    const result = await createAlert(pool, io, { type: 'new_signup', orgId: 'org-1', orgName: 'X', message: 'y' });
    expect(result).toBeUndefined();
    expect(io.to).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd volunteerflow/backend && npx jest src/__tests__/alertService.test.js --no-coverage
```

Expected: FAIL — `Cannot find module '../staff/alertService'`

- [ ] **Step 3: Create alertService.js with createAlert**

Create `backend/src/staff/alertService.js`:

```js
'use strict';

const crypto = require('crypto');

/**
 * createAlert — insert a staff alert and emit to the /staff socket room.
 * Never throws: errors are caught and logged internally.
 *
 * @param {import('pg').Pool} pool
 * @param {import('socket.io').Namespace|null} io  The /staff socket.io namespace
 * @param {{ type: string, orgId?: string|null, orgName?: string|null, message: string, metadata?: object }} opts
 * @returns {Promise<object|undefined>} the inserted row, or undefined on error
 */
async function createAlert(pool, io, { type, orgId = null, orgName = null, message, metadata = {} }) {
  try {
    const id = crypto.randomUUID();
    const { rows } = await pool.query(
      `INSERT INTO staff_alerts (id, type, org_id, org_name, message, metadata)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [id, type, orgId || null, orgName || null, message, JSON.stringify(metadata)]
    );
    const alert = rows[0];
    if (io) {
      io.to('staff').emit('staff:alert:new', {
        id: alert.id,
        type: alert.type,
        orgName: alert.org_name,
        message: alert.message,
        created_at: alert.created_at,
      });
    }
    return alert;
  } catch (err) {
    console.error('[alertService] createAlert error:', err.message);
    return undefined;
  }
}

module.exports = { createAlert };
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd volunteerflow/backend && npx jest src/__tests__/alertService.test.js --no-coverage
```

Expected: PASS (3 tests)

---

### Task 3: alertService.js — runPeriodicAlerts (dedup logic)

**Files:**
- Modify: `backend/src/staff/alertService.js`
- Modify: `backend/src/__tests__/alertService.test.js`

- [ ] **Step 1: Write failing tests for dedup logic**

Append to `backend/src/__tests__/alertService.test.js`:

```js
const { runPeriodicAlerts } = require('../staff/alertService');

describe('runPeriodicAlerts dedup', () => {
  it('skips insert when a recent alert of same type+org already exists', async () => {
    // First query = orgs eligible for trial_ending
    // Second query = dedup check returns a row (already alerted)
    const pool = {
      query: jest.fn()
        .mockResolvedValueOnce({ rows: [{ org_id: 'org-1', org_name: 'TestOrg', trial_end_date: new Date(Date.now() + 2 * 86400000).toISOString() }] })
        .mockResolvedValueOnce({ rows: [{ '?column?': 1 }] })  // dedup hit
        .mockResolvedValue({ rows: [] }),                        // subsequent calls
    };
    const io = makeMockIo();

    await runPeriodicAlerts(pool, io);

    // INSERT should NOT have been called (dedup prevented it)
    const insertCalls = pool.query.mock.calls.filter(([sql]) => /INSERT INTO staff_alerts/i.test(sql));
    expect(insertCalls).toHaveLength(0);
  });

  it('inserts when no recent alert exists for that type+org', async () => {
    const trialEndDate = new Date(Date.now() + 2 * 86400000).toISOString();
    const fakeRow = { id: 'uuid-x', type: 'trial_ending', org_id: 'org-2', org_name: 'NewOrg', message: 'trial ending', metadata: {}, created_at: new Date().toISOString(), read_at: null, read_by: null };
    const pool = {
      query: jest.fn()
        // trial_ending orgs query
        .mockResolvedValueOnce({ rows: [{ org_id: 'org-2', org_name: 'NewOrg', trial_end_date: trialEndDate }] })
        // dedup check — no rows (not alerted recently)
        .mockResolvedValueOnce({ rows: [] })
        // INSERT (from createAlert)
        .mockResolvedValueOnce({ rows: [fakeRow] })
        // remaining periodic checks return empty
        .mockResolvedValue({ rows: [] }),
    };
    const io = makeMockIo();

    await runPeriodicAlerts(pool, io);

    const insertCalls = pool.query.mock.calls.filter(([sql]) => /INSERT INTO staff_alerts/i.test(sql));
    expect(insertCalls).toHaveLength(1);
    expect(io.to).toHaveBeenCalledWith('staff');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd volunteerflow/backend && npx jest src/__tests__/alertService.test.js --no-coverage
```

Expected: FAIL — `runPeriodicAlerts is not a function`

- [ ] **Step 3: Implement runPeriodicAlerts in alertService.js**

Append to `backend/src/staff/alertService.js` (before `module.exports`):

```js
/**
 * checkTrialEnding — alert when an org's trial ends within 3 days.
 * Dedup window: 3 days.
 */
async function checkTrialEnding(pool, io) {
  const DEDUP_DAYS = 3;
  const { rows } = await pool.query(`
    SELECT id AS org_id, org_name, trial_end_date
    FROM users
    WHERE role = 'admin'
      AND status = 'trial'
      AND trial_end_date IS NOT NULL
      AND trial_end_date > NOW()
      AND trial_end_date <= NOW() + INTERVAL '3 days'
  `);

  for (const org of rows) {
    const { rows: dup } = await pool.query(
      `SELECT 1 FROM staff_alerts
       WHERE type = 'trial_ending' AND org_id = $1
         AND created_at > NOW() - $2 * INTERVAL '1 day'
       LIMIT 1`,
      [org.org_id, DEDUP_DAYS]
    );
    if (dup.length) continue;

    const endDate = new Date(org.trial_end_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    await createAlert(pool, io, {
      type: 'trial_ending',
      orgId: org.org_id,
      orgName: org.org_name,
      message: `${org.org_name} trial ends on ${endDate}`,
      metadata: { trial_end_date: org.trial_end_date },
    });
  }
}

/**
 * checkInactive — alert when an org has activity_score < 20 and last login > 14 days ago.
 * Dedup window: 7 days.
 */
async function checkInactive(pool, io) {
  const DEDUP_DAYS = 7;
  const { rows } = await pool.query(`
    SELECT id AS org_id, org_name, activity_score, last_login
    FROM users
    WHERE role = 'admin'
      AND activity_score < 20
      AND last_login IS NOT NULL
      AND last_login < NOW() - INTERVAL '14 days'
  `);

  for (const org of rows) {
    const { rows: dup } = await pool.query(
      `SELECT 1 FROM staff_alerts
       WHERE type = 'inactive' AND org_id = $1
         AND created_at > NOW() - $2 * INTERVAL '1 day'
       LIMIT 1`,
      [org.org_id, DEDUP_DAYS]
    );
    if (dup.length) continue;

    const lastLogin = new Date(org.last_login).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    await createAlert(pool, io, {
      type: 'inactive',
      orgId: org.org_id,
      orgName: org.org_name,
      message: `${org.org_name} is inactive (score: ${org.activity_score}, last login: ${lastLogin})`,
      metadata: { activity_score: org.activity_score, last_login: org.last_login },
    });
  }
}

/**
 * checkStuckOnboarding — alert when an org is 7+ days old with < 3 of 5 onboarding steps done.
 * Dedup window: 14 days.
 */
async function checkStuckOnboarding(pool, io) {
  const DEDUP_DAYS = 14;
  const { rows } = await pool.query(`
    SELECT u.id AS org_id, u.org_name,
      (SELECT COUNT(*)::int FROM org_onboarding_progress op
       WHERE op.org_id = u.id AND op.completed = true) AS steps_done
    FROM users u
    WHERE u.role = 'admin'
      AND u.created_at < NOW() - INTERVAL '7 days'
      AND u.onboarding_status = 'setup_in_progress'
      AND (
        SELECT COUNT(*) FROM org_onboarding_progress
        WHERE org_id = u.id AND completed = true
      ) < 3
  `);

  for (const org of rows) {
    const { rows: dup } = await pool.query(
      `SELECT 1 FROM staff_alerts
       WHERE type = 'stuck_onboarding' AND org_id = $1
         AND created_at > NOW() - $2 * INTERVAL '1 day'
       LIMIT 1`,
      [org.org_id, DEDUP_DAYS]
    );
    if (dup.length) continue;

    await createAlert(pool, io, {
      type: 'stuck_onboarding',
      orgId: org.org_id,
      orgName: org.org_name,
      message: `${org.org_name} has completed only ${org.steps_done}/5 onboarding steps after 7+ days`,
      metadata: { steps_done: org.steps_done },
    });
  }
}

/**
 * runPeriodicAlerts — called by cron every 15 minutes.
 * Checks all periodic trigger conditions with deduplication.
 */
async function runPeriodicAlerts(pool, io) {
  await Promise.allSettled([
    checkTrialEnding(pool, io).catch(err => console.error('[alertService] checkTrialEnding error:', err.message)),
    checkInactive(pool, io).catch(err => console.error('[alertService] checkInactive error:', err.message)),
    checkStuckOnboarding(pool, io).catch(err => console.error('[alertService] checkStuckOnboarding error:', err.message)),
  ]);
}
```

Update `module.exports` at the bottom of `alertService.js`:

```js
module.exports = { createAlert, runPeriodicAlerts };
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd volunteerflow/backend && npx jest src/__tests__/alertService.test.js --no-coverage
```

Expected: PASS (all tests)

---

### Task 4: alertService.js — runAlertCleanup

**Files:**
- Modify: `backend/src/staff/alertService.js`
- Modify: `backend/src/__tests__/alertService.test.js`

- [ ] **Step 1: Write failing test for runAlertCleanup**

Append to `backend/src/__tests__/alertService.test.js`:

```js
const { runAlertCleanup } = require('../staff/alertService');

describe('runAlertCleanup', () => {
  it('deletes read alerts older than retention days from system_settings', async () => {
    const pool = {
      query: jest.fn()
        // First call: read retention setting
        .mockResolvedValueOnce({ rows: [{ value: 30 }] })
        // Second call: DELETE
        .mockResolvedValueOnce({ rows: [] }),
    };

    await runAlertCleanup(pool);

    expect(pool.query).toHaveBeenCalledTimes(2);
    const [deleteSql, deleteParams] = pool.query.mock.calls[1];
    expect(deleteSql).toMatch(/DELETE FROM staff_alerts/i);
    expect(deleteParams[0]).toBe(30);
  });

  it('defaults to 30 days when no setting exists', async () => {
    const pool = {
      query: jest.fn()
        .mockResolvedValueOnce({ rows: [] })  // no setting row
        .mockResolvedValueOnce({ rows: [] }),
    };

    await runAlertCleanup(pool);

    const [, params] = pool.query.mock.calls[1];
    expect(params[0]).toBe(30);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd volunteerflow/backend && npx jest src/__tests__/alertService.test.js --no-coverage
```

Expected: FAIL — `runAlertCleanup is not a function`

- [ ] **Step 3: Implement runAlertCleanup in alertService.js**

Append to `backend/src/staff/alertService.js` (before module.exports):

```js
/**
 * runAlertCleanup — called nightly. Deletes read alerts older than the retention setting.
 * Retention is read from system_settings key 'alert_retention_days' (default: 30).
 */
async function runAlertCleanup(pool) {
  const { rows } = await pool.query(
    `SELECT value FROM system_settings WHERE key = 'alert_retention_days'`
  );
  const val = rows[0]?.value;
  const retentionDays = (typeof val === 'number' ? val : parseInt(String(val ?? ''), 10)) || 30;

  await pool.query(
    `DELETE FROM staff_alerts
     WHERE read_at IS NOT NULL
       AND read_at < NOW() - ($1::int) * INTERVAL '1 day'`,
    [retentionDays]
  );
}
```

Update `module.exports`:

```js
module.exports = { createAlert, runPeriodicAlerts, runAlertCleanup };
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd volunteerflow/backend && npx jest src/__tests__/alertService.test.js --no-coverage
```

Expected: PASS (all tests)

- [ ] **Step 5: Commit**

```bash
git add volunteerflow/backend/src/staff/alertService.js volunteerflow/backend/src/__tests__/alertService.test.js
git commit -m "feat: add alertService (createAlert, runPeriodicAlerts, runAlertCleanup)"
```

---

### Task 5: alerts.js backend router

**Files:**
- Create: `backend/src/staff/alerts.js`

- [ ] **Step 1: Create alerts.js router**

Create `backend/src/staff/alerts.js`:

```js
'use strict';

const { requireStaffAuth, requirePermission } = require('./middleware');
const { createAlert } = require('./alertService');

const ALERT_TYPES = ['new_signup', 'trial_ending', 'payment_received', 'inactive', 'stuck_onboarding', 'negative_feedback'];
const ALERT_LABELS = {
  new_signup:        'New Signups',
  trial_ending:      'Trial Ending Soon',
  payment_received:  'Payment Received',
  inactive:          'Inactive Orgs',
  stuck_onboarding:  'Stuck in Onboarding',
  negative_feedback: 'Negative Feedback',
};

module.exports = function createAlertsRouter(pool) {
  const router = require('express').Router();
  const auth   = requireStaffAuth(pool);
  const canView   = requirePermission('alerts.view', pool);
  const canManage = requirePermission('alerts.manage', pool);

  // GET /api/staff/alerts — list alerts grouped by type
  // Query: ?unread=true  ?type=<type>  ?page=1  ?limit=50
  router.get('/', auth, canView, async (req, res) => {
    try {
      const page  = Math.max(1, parseInt(req.query.page  || '1',  10));
      const limit = Math.min(200, Math.max(1, parseInt(req.query.limit || '50', 10)));
      const offset = (page - 1) * limit;

      const conditions = [];
      const params     = [];

      if (req.query.unread === 'true') {
        conditions.push('read_at IS NULL');
      }
      if (req.query.type && ALERT_TYPES.includes(req.query.type)) {
        params.push(req.query.type);
        conditions.push(`type = $${params.length}`);
      }

      const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
      params.push(limit, offset);
      const { rows: alerts } = await pool.query(
        `SELECT id, type, org_id, org_name, message, metadata, created_at, read_at, read_by
         FROM staff_alerts
         ${where}
         ORDER BY created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params
      );

      // Group by type — always return all 6 categories
      const grouped = {};
      for (const type of ALERT_TYPES) {
        const typeAlerts = alerts.filter(a => a.type === type);
        grouped[type] = {
          label:  ALERT_LABELS[type],
          unread: typeAlerts.filter(a => !a.read_at).length,
          alerts: typeAlerts,
        };
      }
      const total_unread = alerts.filter(a => !a.read_at).length;

      res.json({ grouped, total_unread });
    } catch (err) {
      console.error('[staff/alerts] GET / error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // GET /api/staff/alerts/count — { unread: N }
  // NOTE: must be defined before /:id to avoid Express matching 'count' as an id param.
  router.get('/count', auth, canView, async (req, res) => {
    try {
      const { rows } = await pool.query(
        'SELECT COUNT(*)::int AS cnt FROM staff_alerts WHERE read_at IS NULL'
      );
      res.json({ unread: rows[0].cnt });
    } catch (err) {
      console.error('[staff/alerts] GET /count error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // POST /api/staff/alerts/read-all — mark all (optionally of a type) as read
  // NOTE: must be defined before /:id to avoid Express matching 'read-all' as an id param.
  router.post('/read-all', auth, canManage, async (req, res) => {
    try {
      const { type } = req.body;
      const params = [req.staff.staffId];
      let sql = `UPDATE staff_alerts SET read_at = NOW(), read_by = $1 WHERE read_at IS NULL`;
      if (type && ALERT_TYPES.includes(type)) {
        params.push(type);
        sql += ` AND type = $${params.length}`;
      }
      await pool.query(sql, params);
      res.json({ success: true });
    } catch (err) {
      console.error('[staff/alerts] POST /read-all error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // POST /api/staff/alerts/:id/read — mark single alert as read
  router.post('/:id/read', auth, canManage, async (req, res) => {
    try {
      const { rows } = await pool.query(
        `UPDATE staff_alerts SET read_at = NOW(), read_by = $1
         WHERE id = $2 AND read_at IS NULL
         RETURNING id`,
        [req.staff.staffId, req.params.id]
      );
      if (!rows.length) return res.status(404).json({ error: 'Alert not found or already read' });
      res.json({ success: true });
    } catch (err) {
      console.error('[staff/alerts] POST /:id/read error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // DELETE /api/staff/alerts/:id
  router.delete('/:id', auth, canManage, async (req, res) => {
    try {
      const { rows } = await pool.query(
        'DELETE FROM staff_alerts WHERE id = $1 RETURNING id',
        [req.params.id]
      );
      if (!rows.length) return res.status(404).json({ error: 'Alert not found' });
      res.json({ success: true });
    } catch (err) {
      console.error('[staff/alerts] DELETE /:id error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return router;
};
```

- [ ] **Step 2: Verify the file has no syntax errors**

```bash
cd volunteerflow/backend && node -e "require('./src/staff/alerts')"
```

Expected: no output (no errors)

- [ ] **Step 3: Commit**

```bash
git add volunteerflow/backend/src/staff/alerts.js
git commit -m "feat: add staff alerts router (GET/POST/DELETE)"
```

---

### Task 6: settings.js — alert retention routes

**Files:**
- Modify: `backend/src/staff/settings.js`

- [ ] **Step 1: Read current settings.js**

Read `backend/src/staff/settings.js` to find the correct insertion point (before `return router`).

- [ ] **Step 2: Add GET /alerts and POST /alerts routes**

In `backend/src/staff/settings.js`, insert these two routes immediately before `return router;`:

```js
  // GET /api/staff/settings/alerts — { retention_days: 30 }
  router.get('/alerts', requireStaffAuth(pool), async (req, res) => {
    if (!req.staff.permissions.includes('alerts.view')) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    try {
      const { rows } = await pool.query(
        `SELECT value FROM system_settings WHERE key = 'alert_retention_days'`
      );
      const val = rows[0]?.value;
      const retention_days = (typeof val === 'number' ? val : parseInt(String(val ?? ''), 10)) || 30;
      res.json({ retention_days });
    } catch (err) {
      console.error('[staff/settings] GET /alerts error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // POST /api/staff/settings/alerts — { retention_days: N }
  router.post('/alerts', requireStaffAuth(pool), async (req, res) => {
    if (!req.staff.permissions.includes('alerts.manage')) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const days = parseInt(req.body.retention_days, 10);
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      return res.status(400).json({ error: 'retention_days must be an integer 1–365' });
    }
    try {
      await pool.query(
        `INSERT INTO system_settings (key, value, updated_by, updated_at)
         VALUES ('alert_retention_days', $1::jsonb, $2, NOW())
         ON CONFLICT (key) DO UPDATE
           SET value = $1::jsonb, updated_by = $2, updated_at = NOW()`,
        [String(days), req.staff.staffId]
      );
      res.json({ success: true, retention_days: days });
    } catch (err) {
      console.error('[staff/settings] POST /alerts error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });
```

- [ ] **Step 3: Verify no syntax errors**

```bash
cd volunteerflow/backend && node -e "require('./src/staff/settings')"
```

Expected: no output

- [ ] **Step 4: Commit**

```bash
git add volunteerflow/backend/src/staff/settings.js
git commit -m "feat: add alert retention settings routes to staff/settings"
```

---

### Task 7: Wire the /staff socket.io namespace and mount alerts router

**Files:**
- Modify: `backend/src/index.js`
- Modify: `backend/src/staff/index.js`

- [ ] **Step 1: Add /staff socket namespace in index.js**

In `backend/src/index.js`, find the line `setupChatSocket(io, pool);` (line ~901). Insert the following immediately after it:

```js
// ── Staff alert socket namespace ───────────────────────────────────────────────
// Uses a separate namespace to avoid conflicting with the chat socket middleware.
const staffNs = io.of('/staff');
staffNs.use((socket, next) => {
  const cookieHeader = socket.handshake.headers.cookie || '';
  const match = /vf_staff_token=([^;]+)/.exec(cookieHeader);
  const rawToken = match?.[1];
  const token = rawToken ? decodeURIComponent(rawToken) : null;
  if (!token) return next(new Error('Staff authentication required'));
  try {
    const payload = jwt.verify(token, process.env.STAFF_JWT_SECRET);
    socket.staffId = payload.staffId;
    socket.permissions = payload.permissions || [];
    next();
  } catch {
    next(new Error('Invalid or expired staff token'));
  }
});
staffNs.on('connection', (socket) => {
  socket.join('staff');
});
```

- [ ] **Step 2: Pass staffNs to createStaffRouter in index.js**

In `backend/src/index.js`, find:
```js
app.use('/api/staff', createStaffRouter(pool));
```
Change to:
```js
app.use('/api/staff', createStaffRouter(pool, staffNs));
```

- [ ] **Step 3: Pass staffNs to createAuthRouter in index.js**

Find:
```js
app.use('/api/auth', createAuthRouter({ pool, requireAuth, writeLimiter, seedOrgMessageTemplates }));
```
Change to:
```js
app.use('/api/auth', createAuthRouter({ pool, requireAuth, writeLimiter, seedOrgMessageTemplates, io: staffNs }));
```

- [ ] **Step 4: Pass staffNs to createBillingRouter in index.js**

Find:
```js
app.use('/api/billing',      createBillingRouter({ pool, requireAuth, requirePaymentProvider, stripe, STRIPE_PRICE_IDS, STRIPE_WEBHOOK_SECRET, PAYPAL_PLAN_IDS, PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET, getPayPalAccessToken, verifyPayPalSubscription, PAYPAL_API_BASE }));
```
Change to:
```js
app.use('/api/billing',      createBillingRouter({ pool, requireAuth, requirePaymentProvider, stripe, STRIPE_PRICE_IDS, STRIPE_WEBHOOK_SECRET, PAYPAL_PLAN_IDS, PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET, getPayPalAccessToken, verifyPayPalSubscription, PAYPAL_API_BASE, io: staffNs }));
```

- [ ] **Step 5: Pass staffNs to createDataRouter in index.js**

Find:
```js
app.use('/api',                  createDataRouter({ pool, requireAuth, generateId, logAudit }));
```
Change to:
```js
app.use('/api',                  createDataRouter({ pool, requireAuth, generateId, logAudit, io: staffNs }));
```

- [ ] **Step 6: Update staff/index.js to accept io and mount alerts router**

Replace the entire contents of `backend/src/staff/index.js` with:

```js
'use strict';
const express = require('express');

module.exports = function createStaffRouter(pool, io) {
  const router = express.Router();
  const { startCronJobs } = require('./cron');
  startCronJobs(pool, io);
  router.use('/auth',            require('./auth')(pool));
  router.use('/orgs',            require('./orgs')(pool));
  router.use('/support',         require('./support')(pool));
  router.use('/audit',           require('./audit')(pool));
  router.use('/feedback',        require('./feedback')(pool));
  router.use('/employees',       require('./employees')(pool));
  router.use('/roles',           require('./roles')(pool));
  router.use('/help',            require('./help')(pool));
  router.use('/settings',        require('./settings')(pool));
  router.use('/tickets',         require('./tickets')(pool));
  router.use('/onboarding',      require('./onboarding')(pool));
  router.use('/email-templates', require('./templates')(pool));
  router.use('/crm',             require('./crm')(pool));
  router.use('/tags',            require('./tags')(pool));
  router.use('/alerts',          require('./alerts')(pool));
  return router;
};
```

- [ ] **Step 7: Verify no syntax errors in index.js and staff/index.js**

```bash
cd volunteerflow/backend && node -e "require('./src/staff/index')"
```

Expected: no errors (cron will warn about pool not being real, which is OK for a require check)

- [ ] **Step 8: Commit**

```bash
git add volunteerflow/backend/src/index.js volunteerflow/backend/src/staff/index.js
git commit -m "feat: create /staff socket.io namespace and mount alerts router"
```

---

### Task 8: Instant hook — new_signup (auth.js)

**Files:**
- Modify: `backend/src/routes/auth.js`

- [ ] **Step 1: Add io to auth router factory signature**

In `backend/src/routes/auth.js`, find:
```js
module.exports = function createAuthRouter({ pool, requireAuth, writeLimiter, seedOrgMessageTemplates }) {
```
Change to:
```js
module.exports = function createAuthRouter({ pool, requireAuth, writeLimiter, seedOrgMessageTemplates, io }) {
```

- [ ] **Step 2: Import createAlert at the top of auth.js**

After the existing `require` statements (e.g., after `const { validate, schemas } = require('../middleware/validate');`), add:

```js
const { createAlert } = require('../staff/alertService');
```

- [ ] **Step 3: Add new_signup hook after user INSERT**

In `backend/src/routes/auth.js`, find this block (around line 73–80):
```js
      const user = rows[0];
      pool.query('INSERT INTO org_settings (id) VALUES ($1) ON CONFLICT (id) DO NOTHING', [user.id]).catch(() => {});
      seedOrgMessageTemplates(user.id).catch(() => {});
```
After `seedOrgMessageTemplates(user.id).catch(() => {});`, add:

```js
      // Fire staff alert: new org signed up
      createAlert(pool, io, {
        type: 'new_signup',
        orgId: user.id,
        orgName: user.org_name,
        message: `${user.org_name} just signed up`,
        metadata: { email: user.email },
      }).catch(() => {});
```

- [ ] **Step 4: Verify no syntax errors**

```bash
cd volunteerflow/backend && node -e "require('./src/routes/auth')"
```

Expected: no output

- [ ] **Step 5: Commit**

```bash
git add volunteerflow/backend/src/routes/auth.js
git commit -m "feat: fire new_signup staff alert on org registration"
```

---

### Task 9: Instant hook — payment_received (billing.js)

**Files:**
- Modify: `backend/src/routes/billing.js`

- [ ] **Step 1: Add io to billing router factory signature**

In `backend/src/routes/billing.js`, find:
```js
module.exports = function createBillingRouter({
```
Add `io` to the destructured params. The function signature will have many params — just add `io` to the list. For example, find the closing `})` of the destructuring and add `io` as one of the params:

```js
module.exports = function createBillingRouter({
  pool, requireAuth, requirePaymentProvider, stripe, STRIPE_PRICE_IDS,
  STRIPE_WEBHOOK_SECRET, PAYPAL_PLAN_IDS, PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET,
  getPayPalAccessToken, verifyPayPalSubscription, PAYPAL_API_BASE,
  io,
}) {
```

- [ ] **Step 2: Import createAlert at the top of billing.js**

After the existing `require` statements at the top of `billing.js`, add:

```js
const { createAlert } = require('../staff/alertService');
```

- [ ] **Step 3: Add payment_received hook in the invoice.paid case**

In `backend/src/routes/billing.js`, find the `invoice.paid` case (around line 297). The existing code looks like:

```js
        case 'invoice.paid': {
          const inv = event.data.object;
          if (!inv.subscription) break;
          const { rows } = await pool.query('SELECT id FROM users WHERE stripe_customer_id = $1', [inv.customer]);
          if (!rows.length) break;
```

Change the SELECT to also fetch `org_name`:
```js
          const { rows } = await pool.query('SELECT id, org_name FROM users WHERE stripe_customer_id = $1', [inv.customer]);
```

Then after the existing `await pool.query(INSERT INTO invoices ...)` call and before `break;`, add:

```js
          // Fire staff alert: payment received
          const amountDollars = ((inv.amount_paid || 0) / 100).toFixed(2);
          createAlert(pool, io, {
            type: 'payment_received',
            orgId: rows[0].id,
            orgName: rows[0].org_name,
            message: `${rows[0].org_name} paid $${amountDollars}`,
            metadata: { invoice_id: inv.id, amount_cents: inv.amount_paid, currency: inv.currency },
          }).catch(() => {});
```

- [ ] **Step 4: Verify no syntax errors**

```bash
cd volunteerflow/backend && node -e "require('./src/routes/billing')"
```

Expected: no output

- [ ] **Step 5: Commit**

```bash
git add volunteerflow/backend/src/routes/billing.js
git commit -m "feat: fire payment_received staff alert on Stripe invoice.paid"
```

---

### Task 10: Instant hook — negative_feedback (data.js)

**Files:**
- Modify: `backend/src/routes/data.js`

- [ ] **Step 1: Add io to data router factory signature**

In `backend/src/routes/data.js`, find:
```js
module.exports = function createDataRouter({ pool, requireAuth, generateId, logAudit }) {
```
Change to:
```js
module.exports = function createDataRouter({ pool, requireAuth, generateId, logAudit, io }) {
```

- [ ] **Step 2: Import createAlert at the top of data.js**

After the existing `require` statements, add:

```js
const { createAlert } = require('../staff/alertService');
```

- [ ] **Step 3: Add negative_feedback hook in POST /feedback**

In `backend/src/routes/data.js`, find the POST /feedback handler. After the `await pool.query('INSERT INTO feedback ...')` call and before `res.json({ success: true })`, add:

```js
      // Fire staff alert: negative feedback submitted
      createAlert(pool, io, {
        type: 'negative_feedback',
        orgId: req.orgId,
        orgName: orgName,
        message: `${orgName} submitted ${type}: "${message.trim().slice(0, 80)}${message.trim().length > 80 ? '…' : ''}"`,
        metadata: { type, feedback_id: generateId() },
      }).catch(() => {});
```

- [ ] **Step 4: Verify no syntax errors**

```bash
cd volunteerflow/backend && node -e "require('./src/routes/data')"
```

Expected: no output

- [ ] **Step 5: Commit**

```bash
git add volunteerflow/backend/src/routes/data.js
git commit -m "feat: fire negative_feedback staff alert on feedback submission"
```

---

### Task 11: cron.js — periodic alerts + nightly cleanup

**Files:**
- Modify: `backend/src/staff/cron.js`

- [ ] **Step 1: Rewrite cron.js to accept io and add new schedules**

Replace the entire contents of `backend/src/staff/cron.js` with:

```js
'use strict';

const cron = require('node-cron');
const { refreshAllScores } = require('./crmScore');
const { runPeriodicAlerts, runAlertCleanup } = require('./alertService');

function startCronJobs(pool, io) {
  // Nightly at 2am: refresh all org activity scores
  cron.schedule('0 2 * * *', async () => {
    const start = Date.now();
    console.log('[cron] Starting nightly activity score refresh...');
    try {
      const count = await refreshAllScores(pool);
      console.log(`[cron] Activity score refresh complete — ${count} orgs updated in ${Date.now() - start}ms`);
    } catch (err) {
      console.error('[cron] Activity score refresh failed:', err.message);
    }
  });

  // Every 15 minutes: check periodic alert conditions (trial ending, inactive, stuck onboarding)
  cron.schedule('*/15 * * * *', async () => {
    console.log('[cron] Running periodic alert checks...');
    try {
      await runPeriodicAlerts(pool, io);
      console.log('[cron] Periodic alert checks complete');
    } catch (err) {
      console.error('[cron] Periodic alerts failed:', err.message);
    }
  });

  // Nightly at 3am: delete old read alerts based on retention setting
  cron.schedule('0 3 * * *', async () => {
    console.log('[cron] Running alert cleanup...');
    try {
      await runAlertCleanup(pool);
      console.log('[cron] Alert cleanup complete');
    } catch (err) {
      console.error('[cron] Alert cleanup failed:', err.message);
    }
  });

  console.log('[cron] Scheduled: nightly score refresh (02:00), periodic alerts (*/15 min), alert cleanup (03:00)');
}

module.exports = { startCronJobs };
```

- [ ] **Step 2: Verify no syntax errors**

```bash
cd volunteerflow/backend && node -e "require('./src/staff/cron')"
```

Expected: no output (cron schedules are registered but don't fire immediately)

- [ ] **Step 3: Commit**

```bash
git add volunteerflow/backend/src/staff/cron.js
git commit -m "feat: add periodic alert checks and nightly cleanup to cron"
```

---

### Task 12: Frontend permissions

**Files:**
- Modify: `frontend/src/lib/staffPermissions.ts`

- [ ] **Step 1: Add ALERTS_VIEW and ALERTS_MANAGE to the PERMISSIONS object**

In `frontend/src/lib/staffPermissions.ts`, find the closing of the PERMISSIONS const:
```ts
  CRM_VIEW:               'crm.view',
  CRM_MANAGE:             'crm.manage',
} as const;
```
Change to:
```ts
  CRM_VIEW:               'crm.view',
  CRM_MANAGE:             'crm.manage',
  ALERTS_VIEW:            'alerts.view',
  ALERTS_MANAGE:          'alerts.manage',
} as const;
```

- [ ] **Step 2: Run TypeScript check**

```bash
cd volunteerflow && node_modules/.bin/tsc --noEmit -p frontend/tsconfig.json
```

Expected: no errors

- [ ] **Step 3: Commit**

```bash
git add volunteerflow/frontend/src/lib/staffPermissions.ts
git commit -m "feat: add alerts.view and alerts.manage permissions to staffPermissions"
```

---

### Task 13: AlertBell.tsx + StaffHeader

**Files:**
- Create: `frontend/src/components/staff/AlertBell.tsx`
- Modify: `frontend/src/components/staff/StaffHeader.tsx`

- [ ] **Step 1: Create AlertBell.tsx**

Create `frontend/src/components/staff/AlertBell.tsx`:

```tsx
import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { io, Socket } from 'socket.io-client';
import { staffApi } from '@/lib/staffApi';

interface CountResponse {
  unread: number;
}

const SOCKET_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001').replace(/\/api\/?$/, '').replace(/\/$/, '');

export function AlertBell() {
  const router = useRouter();
  const [unread, setUnread] = useState(0);
  const socketRef = useRef<Socket | null>(null);

  // Fetch initial unread count
  useEffect(() => {
    let cancelled = false;
    (staffApi.get('/alerts/count') as Promise<CountResponse>)
      .then(data => { if (!cancelled) setUnread(data.unread ?? 0); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  // Connect to /staff socket namespace — cookie is sent automatically with withCredentials
  useEffect(() => {
    const socket = io(`${SOCKET_URL}/staff`, {
      withCredentials: true,
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 5,
      reconnectionDelay: 2000,
    });
    socketRef.current = socket;

    socket.on('staff:alert:new', () => {
      setUnread(prev => prev + 1);
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, []);

  return (
    <button
      onClick={() => router.push('/staff/alerts')}
      className="relative p-2 rounded-lg text-gray-400 hover:text-gray-200 hover:bg-gray-800 transition-colors"
      aria-label={`Alerts${unread > 0 ? ` (${unread} unread)` : ''}`}
    >
      {/* Bell icon */}
      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
      </svg>

      {/* Unread badge */}
      {unread > 0 && (
        <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] flex items-center justify-center rounded-full bg-amber-500 text-gray-900 text-[10px] font-bold px-1 leading-none">
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </button>
  );
}
```

- [ ] **Step 2: Add AlertBell to StaffHeader**

Replace the entire contents of `frontend/src/components/staff/StaffHeader.tsx` with:

```tsx
import React from 'react';
import { useStaffAuth } from '../../context/StaffAuthContext';
import { AlertBell } from './AlertBell';

export function StaffHeader() {
  const { staffUser, logout, canDo } = useStaffAuth();
  if (!staffUser) return null;

  return (
    <header className="h-14 bg-gray-900 border-b border-gray-800 px-6 flex items-center justify-between">
      <div className="text-sm text-gray-400">
        Internal Staff Dashboard
      </div>
      <div className="flex items-center gap-3">
        {canDo('alerts.view') && <AlertBell />}
        <div className="text-right">
          <p className="text-sm text-gray-200 font-medium">{staffUser.name}</p>
          <p className="text-xs text-gray-500">{staffUser.roleId.replace('role_', '').replace('_', ' ')}</p>
        </div>
        <button
          onClick={logout}
          className="text-xs text-gray-400 hover:text-white border border-gray-700 hover:border-gray-500 rounded px-3 py-1.5 transition"
        >
          Sign out
        </button>
      </div>
    </header>
  );
}
```

- [ ] **Step 3: Run TypeScript check**

```bash
cd volunteerflow && node_modules/.bin/tsc --noEmit -p frontend/tsconfig.json
```

Expected: no errors

- [ ] **Step 4: Commit**

```bash
git add volunteerflow/frontend/src/components/staff/AlertBell.tsx volunteerflow/frontend/src/components/staff/StaffHeader.tsx
git commit -m "feat: add AlertBell component with WebSocket listener to staff header"
```

---

### Task 14: /staff/alerts page

**Files:**
- Create: `frontend/src/pages/staff/alerts.tsx`

- [ ] **Step 1: Create alerts.tsx**

Create `frontend/src/pages/staff/alerts.tsx`:

```tsx
import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { StaffLayout } from '@/components/staff/StaffLayout';
import { useStaffAuth } from '@/context/StaffAuthContext';
import { staffApi } from '@/lib/staffApi';

interface AlertItem {
  id: string;
  type: string;
  org_id: string | null;
  org_name: string | null;
  message: string;
  metadata: Record<string, unknown>;
  created_at: string;
  read_at: string | null;
  read_by: string | null;
}

interface AlertGroup {
  label: string;
  unread: number;
  alerts: AlertItem[];
}

interface AlertsResponse {
  grouped: Record<string, AlertGroup>;
  total_unread: number;
}

const ALERT_TYPE_ORDER = [
  'new_signup',
  'trial_ending',
  'payment_received',
  'negative_feedback',
  'inactive',
  'stuck_onboarding',
];

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export default function StaffAlertsPage() {
  const { canDo } = useStaffAuth();
  const canManage = canDo('alerts.manage');

  const [data, setData] = useState<AlertsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [retentionDays, setRetentionDays] = useState(30);
  const [savingRetention, setSavingRetention] = useState(false);
  const [retentionSaved, setRetentionSaved] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    (staffApi.get('/alerts') as Promise<AlertsResponse>)
      .then(res => setData(res))
      .catch(() => setError('Failed to load alerts.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
    if (canManage) {
      (staffApi.get('/settings/alerts') as Promise<{ retention_days: number }>)
        .then(res => setRetentionDays(res.retention_days ?? 30))
        .catch(() => {});
    }
  }, [load, canManage]);

  async function markRead(alertId: string) {
    await staffApi.post(`/alerts/${alertId}/read`, {}).catch(() => {});
    load();
  }

  async function markAllRead(type?: string) {
    await staffApi.post('/alerts/read-all', type ? { type } : {}).catch(() => {});
    load();
  }

  async function deleteAlert(alertId: string) {
    await staffApi.delete(`/alerts/${alertId}`).catch(() => {});
    load();
  }

  async function saveRetention() {
    setSavingRetention(true);
    try {
      await staffApi.post('/settings/alerts', { retention_days: retentionDays });
      setRetentionSaved(true);
      setTimeout(() => setRetentionSaved(false), 3000);
    } catch { /* non-critical */ } finally {
      setSavingRetention(false);
    }
  }

  return (
    <StaffLayout requiredPerm="alerts.view">
      <div className="max-w-4xl mx-auto space-y-6">

        {/* Header bar */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-gray-100">Alerts</h1>
            {data && (
              <p className="text-sm text-gray-500 mt-0.5">
                {data.total_unread > 0 ? `${data.total_unread} unread` : 'All caught up'}
              </p>
            )}
          </div>
          {canManage && data && data.total_unread > 0 && (
            <button
              onClick={() => markAllRead()}
              className="text-sm text-amber-400 hover:text-amber-300 border border-amber-800 hover:border-amber-600 rounded-lg px-3 py-1.5 transition-colors"
            >
              Mark all read
            </button>
          )}
        </div>

        {/* Error */}
        {error && (
          <p className="text-sm text-red-400 bg-red-900/20 border border-red-800 rounded-lg px-4 py-2">{error}</p>
        )}

        {/* Loading */}
        {loading && (
          <div className="text-sm text-gray-600 py-8 text-center">Loading alerts…</div>
        )}

        {/* Grouped sections */}
        {!loading && data && ALERT_TYPE_ORDER.map(type => {
          const group = data.grouped[type];
          if (!group || group.alerts.length === 0) return null;
          return (
            <section key={type} className="rounded-xl border border-gray-800 bg-gray-900 overflow-hidden">
              {/* Section header */}
              <div className="flex items-center justify-between px-4 py-3 border-b border-gray-800">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-semibold text-gray-200">{group.label}</h2>
                  {group.unread > 0 && (
                    <span className="rounded-full bg-amber-500 text-gray-900 text-xs font-bold px-2 py-0.5">
                      {group.unread}
                    </span>
                  )}
                </div>
                {canManage && group.unread > 0 && (
                  <button
                    onClick={() => markAllRead(type)}
                    className="text-xs text-gray-500 hover:text-gray-300 transition-colors"
                  >
                    Mark all read
                  </button>
                )}
              </div>

              {/* Alert cards */}
              <ul className="divide-y divide-gray-800">
                {group.alerts.map(alert => (
                  <li key={alert.id} className="flex items-start gap-3 px-4 py-3">
                    {/* Unread indicator */}
                    <div className="mt-1.5 w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: alert.read_at ? 'transparent' : '#f59e0b' }} />

                    <div className="flex-1 min-w-0 space-y-0.5">
                      <p className="text-sm text-gray-200">{alert.message}</p>
                      <div className="flex items-center gap-2 text-xs text-gray-600">
                        {alert.org_id && (
                          <Link href={`/staff/orgs/${alert.org_id}`} className="text-amber-600 hover:text-amber-400 transition-colors">
                            {alert.org_name ?? alert.org_id}
                          </Link>
                        )}
                        <span>{relativeTime(alert.created_at)}</span>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-1 flex-shrink-0">
                      {canManage && !alert.read_at && (
                        <button
                          onClick={() => markRead(alert.id)}
                          className="text-xs text-gray-600 hover:text-gray-300 px-2 py-1 rounded hover:bg-gray-800 transition-colors"
                          title="Mark as read"
                        >
                          ✓
                        </button>
                      )}
                      {canManage && (
                        <button
                          onClick={() => deleteAlert(alert.id)}
                          className="text-xs text-gray-700 hover:text-red-400 px-2 py-1 rounded hover:bg-gray-800 transition-colors"
                          title="Delete alert"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}

        {/* Empty state */}
        {!loading && data && ALERT_TYPE_ORDER.every(t => !data.grouped[t]?.alerts.length) && (
          <div className="text-center py-16 text-gray-600">
            <p className="text-4xl mb-3">🔔</p>
            <p className="text-sm">No alerts yet.</p>
          </div>
        )}

        {/* Alert retention setting */}
        {canManage && (
          <div className="rounded-xl border border-gray-800 bg-gray-900 p-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500 mb-3">
              Alert Retention
            </h3>
            <div className="flex items-center gap-3">
              <label className="text-sm text-gray-300">Delete read alerts after</label>
              <input
                type="number"
                min={1}
                max={365}
                value={retentionDays}
                onChange={e => setRetentionDays(Math.max(1, Math.min(365, parseInt(e.target.value, 10) || 30)))}
                className="w-20 px-2 py-1.5 text-sm border border-gray-700 rounded-lg bg-gray-800 text-gray-100 focus:ring-2 focus:ring-amber-500 outline-none text-center"
              />
              <label className="text-sm text-gray-300">days</label>
              <button
                onClick={saveRetention}
                disabled={savingRetention}
                className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 disabled:bg-amber-800 text-gray-900 text-xs font-semibold rounded-lg transition-colors"
              >
                {savingRetention ? 'Saving…' : retentionSaved ? 'Saved ✓' : 'Save'}
              </button>
            </div>
          </div>
        )}

      </div>
    </StaffLayout>
  );
}
```

- [ ] **Step 2: Run TypeScript check**

```bash
cd volunteerflow && node_modules/.bin/tsc --noEmit -p frontend/tsconfig.json
```

Expected: no errors

- [ ] **Step 3: Commit**

```bash
git add volunteerflow/frontend/src/pages/staff/alerts.tsx
git commit -m "feat: add /staff/alerts grouped page with mark-read, delete, retention setting"
```

---

## Self-Review Checklist

After all tasks are complete, verify:

- [ ] `schema_v4.sql` has been run and `staff_alerts` table exists in the database
- [ ] `GET /api/staff/alerts/count` returns `{ unread: N }` (test with curl or browser)
- [ ] Registering a new org triggers a `new_signup` alert visible on `/staff/alerts`
- [ ] The bell in the staff header shows an amber badge when there are unread alerts
- [ ] Clicking the bell navigates to `/staff/alerts`
- [ ] Marking an alert read via the ✓ button updates the unread count
- [ ] Alert retention setting saves and persists across page reloads
- [ ] Staff with only `alerts.view` cannot see delete/mark buttons (no `alerts.manage`)
- [ ] TypeScript has no errors: `node_modules/.bin/tsc --noEmit -p frontend/tsconfig.json`
- [ ] All backend jest tests pass: `cd backend && npx jest --no-coverage`
