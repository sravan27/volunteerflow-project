# Onboarding Checklist Dashboard — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a persistent onboarding checklist banner to the main dashboard that auto-detects completion of 5 setup steps and permanently collapses when an org reaches 100%.

**Architecture:** A new `GET /api/onboarding/checklist` endpoint detects step completion by querying existing tables, upserts `org_onboarding_progress` rows with timestamps, and returns step statuses to the `OnboardingChecklist` React component rendered at the top of `/dashboard`. Two supporting endpoints handle the "visited reports" signal and permanent dismissal. The frontend component manages its own fetch — no prop drilling.

**Tech Stack:** Express.js (backend route factory pattern), PostgreSQL (`pg` pool, `ON CONFLICT` upserts), Jest + Supertest (integration tests), React + TypeScript (Next.js Pages Router), Tailwind CSS.

---

## File Map

| Action | Path | Responsibility |
|--------|------|---------------|
| Modify | `backend/src/db.js` | Add `org_onboarding_progress` table + `onboarding_dismissed` column to `initDb()` |
| Create | `backend/src/routes/onboarding.js` | 3 endpoints: checklist, visited-reports, dismiss |
| Modify | `backend/src/index.js` | Require + mount `createOnboardingRouter` at `/api/onboarding` |
| Create | `backend/src/__tests__/onboarding.test.js` | Integration tests for all 3 endpoints |
| Create | `frontend/src/components/OnboardingChecklist.tsx` | Self-contained checklist banner component |
| Modify | `frontend/src/pages/dashboard.tsx` | Import + render `<OnboardingChecklist />` above stat cards |
| Modify | `frontend/src/pages/analytics/index.tsx` | Fire `POST /api/onboarding/visited-reports` on first mount |

---

## Task 1: DB Schema

**Files:**
- Modify: `backend/src/db.js`

- [ ] **Step 1: Write a failing test to anchor the schema requirement**

Create `backend/src/__tests__/onboarding.test.js` with just enough to confirm the table doesn't exist yet:

```js
'use strict';
const request = require('supertest');
const jwt     = require('jsonwebtoken');
const { Pool } = require('pg');

const USER_SECRET = process.env.JWT_SECRET || 'test-user-secret';

function mintUserToken(orgId) {
  return jwt.sign(
    { sub: orgId, orgId, role: 'admin', email: 'org@test.com', fullName: 'Test Org' },
    USER_SECRET,
    { expiresIn: '1h' },
  );
}

function mockRequireAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header) return res.status(401).json({ error: 'No token' });
  try {
    const payload = jwt.verify(header.split(' ')[1], USER_SECRET);
    req.user  = { sub: payload.sub, orgId: payload.orgId, role: payload.role };
    req.orgId = payload.orgId;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid token' });
  }
}

let pool;
let app;

beforeAll(async () => {
  pool = new Pool({ connectionString: process.env.DATABASE_URL });

  const express      = require('express');
  const cookieParser = require('cookie-parser');
  const createOnboardingRouter = require('../routes/onboarding');

  const a = express();
  a.use(express.json());
  a.use(cookieParser());
  a.use('/api/onboarding', createOnboardingRouter({ pool, requireAuth: mockRequireAuth }));
  app = a;
});

afterAll(async () => { await pool.end(); });

// ── helpers ──────────────────────────────────────────────────────────────────

async function seedOrg(client, orgId) {
  await client.query(`
    INSERT INTO users (id, email, password_hash, full_name, org_name, org_id, role, plan, status, email_verified)
    VALUES ($1, $2, 'hash', 'Test Org', 'Test Org Name', $1, 'admin', 'grow', 'active', true)
    ON CONFLICT (id) DO NOTHING
  `, [orgId, `org_${orgId}@test.com`]);
}

// ── Schema smoke test ─────────────────────────────────────────────────────────

test('org_onboarding_progress table exists', async () => {
  const { rows } = await pool.query(`
    SELECT 1 FROM information_schema.tables
    WHERE table_name = 'org_onboarding_progress'
  `);
  expect(rows).toHaveLength(1);
});

test('users.onboarding_dismissed column exists', async () => {
  const { rows } = await pool.query(`
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'users' AND column_name = 'onboarding_dismissed'
  `);
  expect(rows).toHaveLength(1);
});
```

- [ ] **Step 2: Run the test to confirm it fails**

```bash
cd volunteerflow/backend
DATABASE_URL=postgresql://localhost:5432/volunteerflow JWT_SECRET=test-user-secret npx jest src/__tests__/onboarding.test.js --forceExit 2>&1 | tail -20
```

Expected: Both schema tests FAIL — `expect(rows).toHaveLength(1)` fails with length 0.

- [ ] **Step 3: Add the schema to `backend/src/db.js`**

Inside the `initDb()` async function, after the existing `CREATE TABLE IF NOT EXISTS` blocks, add:

```js
  // ── Onboarding checklist progress ────────────────────────────────────────
  await pool.query(`
    CREATE TABLE IF NOT EXISTS org_onboarding_progress (
      org_id       TEXT        NOT NULL,
      step_id      TEXT        NOT NULL,
      completed    BOOLEAN     NOT NULL DEFAULT FALSE,
      completed_at TIMESTAMPTZ,
      PRIMARY KEY (org_id, step_id)
    )
  `);

  await pool.query(`
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS onboarding_dismissed BOOLEAN NOT NULL DEFAULT FALSE
  `);
```

- [ ] **Step 4: Apply the schema to the running DB**

If the backend is already running (Docker or `npm run dev`), restart it so `initDb()` re-runs:

```bash
cd volunteerflow/backend
node -e "
  require('dotenv').config();
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  require('./src/db').initDb(pool).then(() => { console.log('done'); pool.end(); });
"
```

Expected output: `done` (no errors).

- [ ] **Step 5: Run the schema tests — expect PASS**

```bash
DATABASE_URL=postgresql://localhost:5432/volunteerflow JWT_SECRET=test-user-secret npx jest src/__tests__/onboarding.test.js --testNamePattern="table exists|column exists" --forceExit 2>&1 | tail -10
```

Expected: Both tests PASS.

- [ ] **Step 6: Commit**

```bash
cd volunteerflow
git add backend/src/db.js backend/src/__tests__/onboarding.test.js
git commit -m "feat: add org_onboarding_progress table and onboarding_dismissed column"
```

---

## Task 2: Backend Onboarding Route

**Files:**
- Create: `backend/src/routes/onboarding.js`
- Modify: `backend/src/__tests__/onboarding.test.js`

- [ ] **Step 1: Expand the test file with endpoint tests**

Append the following tests to `backend/src/__tests__/onboarding.test.js` (after the existing schema tests):

```js
// ── GET /api/onboarding/checklist ────────────────────────────────────────────

describe('GET /api/onboarding/checklist', () => {
  let client;
  let orgId;
  let token;

  beforeEach(async () => {
    orgId  = `org_checklist_${Date.now()}`;
    token  = mintUserToken(orgId);
    client = await pool.connect();
    await client.query('BEGIN');
    await seedOrg(client, orgId);
    // Commit so the main pool can see the row (tests share connection pool)
    await client.query('COMMIT');
  });

  afterEach(async () => {
    await pool.query('DELETE FROM org_onboarding_progress WHERE org_id = $1', [orgId]);
    await pool.query('DELETE FROM users WHERE id = $1', [orgId]);
    client.release();
  });

  test('returns 401 without token', async () => {
    const res = await request(app).get('/api/onboarding/checklist');
    expect(res.status).toBe(401);
  });

  test('returns all 5 steps with percentComplete', async () => {
    const res = await request(app)
      .get('/api/onboarding/checklist')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    const { steps, percentComplete, dismissed } = res.body.data;
    expect(steps).toHaveLength(5);
    expect(steps.map(s => s.id)).toEqual(['profile', 'volunteers', 'event', 'roles', 'reports']);
    expect(typeof percentComplete).toBe('number');
    expect(typeof dismissed).toBe('boolean');
  });

  test('profile step is complete when org_name is set', async () => {
    // org already seeded with org_name = 'Test Org Name'
    const res = await request(app)
      .get('/api/onboarding/checklist')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    const profileStep = res.body.data.steps.find(s => s.id === 'profile');
    expect(profileStep.completed).toBe(true);
    expect(profileStep.completedAt).toBeTruthy();
  });

  test('volunteers step is incomplete when no volunteers exist', async () => {
    const res = await request(app)
      .get('/api/onboarding/checklist')
      .set('Authorization', `Bearer ${token}`);

    const volStep = res.body.data.steps.find(s => s.id === 'volunteers');
    expect(volStep.completed).toBe(false);
    expect(volStep.completedAt).toBeNull();
  });

  test('upserts progress rows so completedAt is stable across calls', async () => {
    await request(app)
      .get('/api/onboarding/checklist')
      .set('Authorization', `Bearer ${token}`);

    const { rows: first } = await pool.query(
      `SELECT completed_at FROM org_onboarding_progress WHERE org_id = $1 AND step_id = 'profile'`,
      [orgId]
    );

    // Second call should not overwrite completed_at
    await request(app)
      .get('/api/onboarding/checklist')
      .set('Authorization', `Bearer ${token}`);

    const { rows: second } = await pool.query(
      `SELECT completed_at FROM org_onboarding_progress WHERE org_id = $1 AND step_id = 'profile'`,
      [orgId]
    );

    expect(first[0].completed_at.toISOString()).toBe(second[0].completed_at.toISOString());
  });

  test('dismissed flag reflects users.onboarding_dismissed', async () => {
    await pool.query('UPDATE users SET onboarding_dismissed = true WHERE id = $1', [orgId]);

    const res = await request(app)
      .get('/api/onboarding/checklist')
      .set('Authorization', `Bearer ${token}`);

    expect(res.body.data.dismissed).toBe(true);
  });
});

// ── POST /api/onboarding/visited-reports ─────────────────────────────────────

describe('POST /api/onboarding/visited-reports', () => {
  let orgId;
  let token;

  beforeEach(async () => {
    orgId  = `org_reports_${Date.now()}`;
    token  = mintUserToken(orgId);
    await pool.query(`
      INSERT INTO users (id, email, password_hash, full_name, org_name, org_id, role, plan, status, email_verified)
      VALUES ($1, $2, 'hash', 'Test', 'Test', $1, 'admin', 'grow', 'active', true)
      ON CONFLICT (id) DO NOTHING
    `, [orgId, `reports_${orgId}@test.com`]);
  });

  afterEach(async () => {
    await pool.query('DELETE FROM org_onboarding_progress WHERE org_id = $1', [orgId]);
    await pool.query('DELETE FROM users WHERE id = $1', [orgId]);
  });

  test('marks reports step as complete', async () => {
    const res = await request(app)
      .post('/api/onboarding/visited-reports')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const { rows } = await pool.query(
      `SELECT completed FROM org_onboarding_progress WHERE org_id = $1 AND step_id = 'reports'`,
      [orgId]
    );
    expect(rows[0].completed).toBe(true);
  });

  test('is idempotent — second call does not error', async () => {
    await request(app)
      .post('/api/onboarding/visited-reports')
      .set('Authorization', `Bearer ${token}`);

    const res2 = await request(app)
      .post('/api/onboarding/visited-reports')
      .set('Authorization', `Bearer ${token}`);

    expect(res2.status).toBe(200);
  });
});

// ── POST /api/onboarding/dismiss ─────────────────────────────────────────────

describe('POST /api/onboarding/dismiss', () => {
  let orgId;
  let token;

  beforeEach(async () => {
    orgId  = `org_dismiss_${Date.now()}`;
    token  = mintUserToken(orgId);
    await pool.query(`
      INSERT INTO users (id, email, password_hash, full_name, org_name, org_id, role, plan, status, email_verified)
      VALUES ($1, $2, 'hash', 'Test', 'Test', $1, 'admin', 'grow', 'active', true)
      ON CONFLICT (id) DO NOTHING
    `, [orgId, `dismiss_${orgId}@test.com`]);
  });

  afterEach(async () => {
    await pool.query('DELETE FROM users WHERE id = $1', [orgId]);
  });

  test('sets onboarding_dismissed = true on users row', async () => {
    const res = await request(app)
      .post('/api/onboarding/dismiss')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const { rows } = await pool.query(
      'SELECT onboarding_dismissed FROM users WHERE id = $1',
      [orgId]
    );
    expect(rows[0].onboarding_dismissed).toBe(true);
  });

  test('is idempotent — calling twice does not error', async () => {
    await request(app)
      .post('/api/onboarding/dismiss')
      .set('Authorization', `Bearer ${token}`);

    const res2 = await request(app)
      .post('/api/onboarding/dismiss')
      .set('Authorization', `Bearer ${token}`);

    expect(res2.status).toBe(200);
  });
});
```

- [ ] **Step 2: Run the tests — expect failure (module not found)**

```bash
cd volunteerflow/backend
DATABASE_URL=postgresql://localhost:5432/volunteerflow JWT_SECRET=test-user-secret npx jest src/__tests__/onboarding.test.js --forceExit 2>&1 | tail -20
```

Expected: `Cannot find module '../routes/onboarding'`

- [ ] **Step 3: Create `backend/src/routes/onboarding.js`**

```js
'use strict';
/**
 * Onboarding checklist routes.
 * Mounted at /api/onboarding in index.js.
 */
const express = require('express');

const STEPS = ['profile', 'volunteers', 'event', 'roles', 'reports'];

/**
 * Detect completion state for each step by querying existing tables.
 * Returns { profile: bool, volunteers: bool, event: bool, roles: bool, reports: bool }.
 * The `reports` step is managed via POST /visited-reports, not auto-detected here.
 */
async function detectSteps(pool, orgId) {
  const [profileRes, volsRes, eventsRes, rolesRes, reportsRes] = await Promise.all([
    pool.query('SELECT org_name FROM users WHERE id = $1', [orgId]),
    pool.query('SELECT COUNT(*) AS cnt FROM volunteers WHERE org_id = $1', [orgId]),
    pool.query('SELECT COUNT(*) AS cnt FROM events WHERE org_id = $1', [orgId]),
    pool.query(
      'SELECT COUNT(*) AS cnt FROM users WHERE org_id = $1 AND id != $1',
      [orgId]
    ),
    pool.query(
      `SELECT completed FROM org_onboarding_progress
       WHERE org_id = $1 AND step_id = 'reports'`,
      [orgId]
    ),
  ]);

  return {
    profile:    (profileRes.rows[0]?.org_name ?? '').trim().length > 0,
    volunteers: parseInt(volsRes.rows[0]?.cnt  ?? '0', 10) >= 1,
    event:      parseInt(eventsRes.rows[0]?.cnt ?? '0', 10) >= 1,
    roles:      parseInt(rolesRes.rows[0]?.cnt  ?? '0', 10) >= 1,
    reports:    reportsRes.rows[0]?.completed === true,
  };
}

module.exports = function createOnboardingRouter({ pool, requireAuth }) {
  const router = express.Router();

  // GET /api/onboarding/checklist
  router.get('/checklist', requireAuth, async (req, res) => {
    const orgId = req.orgId;
    if (!orgId) return res.status(400).json({ success: false, error: 'Missing org context' });

    try {
      const { rows: userRows } = await pool.query(
        'SELECT onboarding_dismissed FROM users WHERE id = $1',
        [orgId]
      );
      const dismissed = userRows[0]?.onboarding_dismissed ?? false;

      const detected = await detectSteps(pool, orgId);

      // Upsert: set completed_at on first completion, preserve existing timestamps
      for (const stepId of STEPS) {
        if (detected[stepId]) {
          await pool.query(
            `INSERT INTO org_onboarding_progress (org_id, step_id, completed, completed_at)
             VALUES ($1, $2, true, NOW())
             ON CONFLICT (org_id, step_id) DO UPDATE
               SET completed    = true,
                   completed_at = COALESCE(org_onboarding_progress.completed_at, NOW())`,
            [orgId, stepId]
          );
        } else {
          await pool.query(
            `INSERT INTO org_onboarding_progress (org_id, step_id, completed)
             VALUES ($1, $2, false)
             ON CONFLICT (org_id, step_id) DO NOTHING`,
            [orgId, stepId]
          );
        }
      }

      const { rows: fresh } = await pool.query(
        `SELECT step_id, completed, completed_at
         FROM org_onboarding_progress
         WHERE org_id = $1`,
        [orgId]
      );
      const freshMap = Object.fromEntries(fresh.map(r => [r.step_id, r]));

      const steps = STEPS.map(id => ({
        id,
        completed:   freshMap[id]?.completed   ?? false,
        completedAt: freshMap[id]?.completed_at ?? null,
      }));

      const completedCount = steps.filter(s => s.completed).length;
      const percentComplete = Math.round((completedCount / STEPS.length) * 100);

      res.json({ success: true, data: { percentComplete, dismissed, steps } });
    } catch (err) {
      console.error('[onboarding] checklist error:', err.message);
      res.status(500).json({ success: false, error: 'Server error' });
    }
  });

  // POST /api/onboarding/visited-reports
  router.post('/visited-reports', requireAuth, async (req, res) => {
    const orgId = req.orgId;
    if (!orgId) return res.status(400).json({ success: false, error: 'Missing org context' });

    try {
      await pool.query(
        `INSERT INTO org_onboarding_progress (org_id, step_id, completed, completed_at)
         VALUES ($1, 'reports', true, NOW())
         ON CONFLICT (org_id, step_id) DO UPDATE
           SET completed    = true,
               completed_at = COALESCE(org_onboarding_progress.completed_at, NOW())`,
        [orgId]
      );
      res.json({ success: true });
    } catch (err) {
      console.error('[onboarding] visited-reports error:', err.message);
      res.status(500).json({ success: false, error: 'Server error' });
    }
  });

  // POST /api/onboarding/dismiss
  router.post('/dismiss', requireAuth, async (req, res) => {
    const orgId = req.orgId;
    if (!orgId) return res.status(400).json({ success: false, error: 'Missing org context' });

    try {
      await pool.query(
        'UPDATE users SET onboarding_dismissed = true WHERE id = $1',
        [orgId]
      );
      res.json({ success: true });
    } catch (err) {
      console.error('[onboarding] dismiss error:', err.message);
      res.status(500).json({ success: false, error: 'Server error' });
    }
  });

  return router;
};
```

- [ ] **Step 4: Run the tests — expect all green**

```bash
cd volunteerflow/backend
DATABASE_URL=postgresql://localhost:5432/volunteerflow JWT_SECRET=test-user-secret npx jest src/__tests__/onboarding.test.js --forceExit --verbose 2>&1 | tail -30
```

Expected: All 11 tests PASS. If any fail, read the error — likely a column name mismatch or missing `ON CONFLICT` target. Fix and re-run before committing.

- [ ] **Step 5: Commit**

```bash
cd volunteerflow
git add backend/src/routes/onboarding.js backend/src/__tests__/onboarding.test.js
git commit -m "feat: add onboarding checklist backend route with tests"
```

---

## Task 3: Mount the Router in index.js

**Files:**
- Modify: `backend/src/index.js`

- [ ] **Step 1: Add the require near the other route requires**

In `backend/src/index.js`, find the block of `const create*Router = require(...)` declarations (around line 377–390). Add:

```js
const createOnboardingRouter = require('./routes/onboarding');
```

- [ ] **Step 2: Mount the router near the dashboard mount**

Find the line:
```js
app.use('/api/dashboard',    dashboardLimiter, createDashboardRouter({ pool, requireAuth }));
```

Add immediately after it:
```js
app.use('/api/onboarding', createOnboardingRouter({ pool, requireAuth }));
```

- [ ] **Step 3: Verify the full test suite still passes**

```bash
cd volunteerflow/backend
DATABASE_URL=postgresql://localhost:5432/volunteerflow JWT_SECRET=test-user-secret npx jest --forceExit 2>&1 | tail -15
```

Expected: All existing tests pass plus the 11 new onboarding tests.

- [ ] **Step 4: Commit**

```bash
cd volunteerflow
git add backend/src/index.js
git commit -m "feat: mount /api/onboarding router"
```

---

## Task 4: OnboardingChecklist React Component

**Files:**
- Create: `frontend/src/components/OnboardingChecklist.tsx`

- [ ] **Step 1: Create the component**

```tsx
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';

interface OnboardingStep {
  id: string;
  completed: boolean;
  completedAt: string | null;
}

interface ChecklistData {
  percentComplete: number;
  dismissed: boolean;
  steps: OnboardingStep[];
}

const STEP_META: Record<string, { label: string; actionLabel: string; href: string }> = {
  profile:    { label: 'Complete organization profile', actionLabel: 'Go to Settings',  href: '/settings' },
  volunteers: { label: 'Add volunteers',                actionLabel: 'Add Volunteers',  href: '/volunteers' },
  event:      { label: 'Create first event',            actionLabel: 'Create Event',    href: '/events' },
  roles:      { label: 'Assign roles & permissions',   actionLabel: 'Manage Roles',    href: '/settings?tab=roles' },
  reports:    { label: 'Explore reporting dashboard',  actionLabel: 'Go to Reports',   href: '/analytics' },
};

export default function OnboardingChecklist() {
  const [data, setData]       = useState<ChecklistData | null>(null);
  const [visible, setVisible] = useState(true);
  const dismissFired          = useRef(false);

  useEffect(() => {
    api.get<ChecklistData>('/onboarding/checklist')
      .then(setData)
      .catch(() => {}); // non-blocking: checklist is progressive enhancement
  }, []);

  useEffect(() => {
    if (!data || dismissFired.current) return;
    if (data.percentComplete === 100) {
      dismissFired.current = true;
      api.post('/onboarding/dismiss', {}).catch(() => {});
      // Brief delay so the user sees 100% before it disappears
      const t = setTimeout(() => setVisible(false), 800);
      return () => clearTimeout(t);
    }
  }, [data]);

  if (!data || data.dismissed || !visible) return null;

  return (
    <div className="mb-6 rounded-xl border border-blue-100 bg-blue-50 dark:bg-blue-950/30 dark:border-blue-900 p-5 transition-all duration-300">
      {/* Header row */}
      <div className="flex items-center justify-between mb-2">
        <h2 className="text-sm font-semibold text-blue-900 dark:text-blue-200">
          Get started with VolunteerFlow
        </h2>
        <span className="text-xs font-medium text-blue-700 dark:text-blue-300 tabular-nums">
          {data.percentComplete}% complete
        </span>
      </div>

      {/* Progress bar */}
      <div className="w-full h-1.5 bg-blue-200 dark:bg-blue-800 rounded-full overflow-hidden mb-4">
        <div
          className="h-full bg-blue-500 rounded-full transition-all duration-500"
          style={{ width: `${data.percentComplete}%` }}
        />
      </div>

      {/* Steps list */}
      <ul className="space-y-2">
        {data.steps.map((step) => {
          const meta = STEP_META[step.id];
          return (
            <li key={step.id} className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5 min-w-0">
                {step.completed ? (
                  <span className="text-green-500 shrink-0 text-base leading-none">✓</span>
                ) : (
                  <span className="w-3.5 h-3.5 rounded-full border-2 border-neutral-300 dark:border-neutral-600 shrink-0" />
                )}
                <span
                  className={`text-sm truncate ${
                    step.completed
                      ? 'text-neutral-400 dark:text-neutral-500 line-through'
                      : 'text-neutral-800 dark:text-neutral-200'
                  }`}
                >
                  {meta?.label ?? step.id}
                </span>
              </div>

              {!step.completed && meta && (
                <Link
                  href={meta.href}
                  className="shrink-0 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                >
                  {meta.actionLabel} →
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
```

- [ ] **Step 2: Verify the frontend build compiles cleanly**

```bash
cd volunteerflow/frontend
npx tsc --noEmit 2>&1 | tail -20
```

Expected: No TypeScript errors.

- [ ] **Step 3: Commit**

```bash
cd volunteerflow
git add frontend/src/components/OnboardingChecklist.tsx
git commit -m "feat: add OnboardingChecklist banner component"
```

---

## Task 5: Dashboard Integration

**Files:**
- Modify: `frontend/src/pages/dashboard.tsx`

- [ ] **Step 1: Add the import at the top of `dashboard.tsx`**

Near the top of the file, after the existing component imports (around line 20–30), add:

```tsx
import OnboardingChecklist from '@/components/OnboardingChecklist';
```

- [ ] **Step 2: Render the component inside the main content div**

Find this block in the JSX (around line 371):

```tsx
      <div className="max-w-7xl mx-auto space-y-4">

        {/* Welcome Header */}
        <div className="flex items-start justify-between">
```

Insert `<OnboardingChecklist />` between the opening div and the welcome header comment:

```tsx
      <div className="max-w-7xl mx-auto space-y-4">

        <OnboardingChecklist />

        {/* Welcome Header */}
        <div className="flex items-start justify-between">
```

- [ ] **Step 3: Verify the build**

```bash
cd volunteerflow/frontend
npx tsc --noEmit 2>&1 | tail -10
```

Expected: No TypeScript errors.

- [ ] **Step 4: Manually test in browser**

Start both servers (`npm run dev` in backend + frontend). Log in as `admin@volunteerflow.com`. Navigate to `/dashboard`. Confirm:
- The onboarding banner appears at the top
- Already-completed steps show ✓ with strikethrough
- Incomplete steps show action links
- Progress bar reflects % completion
- Refreshing the page shows the same state

- [ ] **Step 5: Commit**

```bash
cd volunteerflow
git add frontend/src/pages/dashboard.tsx
git commit -m "feat: render OnboardingChecklist on dashboard"
```

---

## Task 6: Analytics Page Integration

**Files:**
- Modify: `frontend/src/pages/analytics/index.tsx`

- [ ] **Step 1: Add the `visited-reports` call**

In `frontend/src/pages/analytics/index.tsx`, find the existing imports at the top of the file. Add `useRef` to the existing React import if it isn't already there:

```tsx
import { useState, useEffect, useRef } from 'react';
```

Then, inside the page component function body, add this effect after the existing `useEffect` calls:

```tsx
  // Signal the onboarding checklist that the user has visited reports
  const reportedVisit = useRef(false);
  useEffect(() => {
    if (reportedVisit.current) return;
    reportedVisit.current = true;
    api.post('/onboarding/visited-reports', {}).catch(() => {});
  }, []);
```

- [ ] **Step 2: Verify the build**

```bash
cd volunteerflow/frontend
npx tsc --noEmit 2>&1 | tail -10
```

Expected: No TypeScript errors.

- [ ] **Step 3: Manually verify end-to-end**

With both servers running:
1. Log in, go to `/dashboard` — confirm reports step shows incomplete
2. Navigate to `/analytics`
3. Go back to `/dashboard` — confirm reports step is now checked ✓ and % increased

- [ ] **Step 4: Commit**

```bash
cd volunteerflow
git add frontend/src/pages/analytics/index.tsx
git commit -m "feat: signal onboarding visited-reports when analytics page loads"
```

---

## Done

All 6 tasks complete. The onboarding checklist is now live:

- **Backend:** `GET /api/onboarding/checklist`, `POST /api/onboarding/visited-reports`, `POST /api/onboarding/dismiss` — all mounted at `/api/onboarding`
- **DB:** `org_onboarding_progress` table + `users.onboarding_dismissed` column
- **Frontend:** `OnboardingChecklist` renders at the top of `/dashboard`, auto-dismisses permanently at 100%
- **Analytics:** Fires the reports-visited signal on first load
- **Tests:** 11 integration tests covering all 3 endpoints
