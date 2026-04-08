# Staff Dashboard — Sub-project A: CRM Enhancements — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add cached activity scores (0–100), auto + manual org tags with a managed tag registry, a dedicated CRM org profile page, and a full activity timeline to the existing staff dashboard.

**Architecture:** Hybrid pre-computed scoring — a nightly cron job (plus on-demand refresh on profile open) stores scores in `users.activity_score`. Auto-tags are rule-derived at read time from existing columns; manual tags live in two new tables (`org_tags` registry, `org_tag_assignments`). The timeline is a paginated UNION across existing data sources (no new event table).

**Tech Stack:** Express.js (plain JS) backend, PostgreSQL via `pg` Pool, `node-cron` for scheduling, Next.js 14 Pages Router + TypeScript frontend, existing `staffApi` client, existing dark theme (gray-900/amber-400).

---

## File Map

### Backend — new files
| File | Responsibility |
|---|---|
| `backend/src/staff/crmScore.js` | Score computation logic; `computeScore`, `refreshOrgScore`, `refreshAllScores` |
| `backend/src/staff/crmAutoTags.js` | Auto-tag rules; pure `computeAutoTags(org)` function |
| `backend/src/staff/crm.js` | Express router: score routes, org-tag assignment routes, timeline route |
| `backend/src/staff/tags.js` | Express router: managed tag registry CRUD |
| `backend/src/staff/cron.js` | `node-cron` nightly score refresh, exported `startCronJobs(pool)` |
| `backend/src/staff/schema_v3.sql` | DB migration: new columns + new tables |
| `backend/src/__tests__/crmScore.test.js` | Unit tests for score computation |
| `backend/src/__tests__/crmAutoTags.test.js` | Unit tests for auto-tag rules |
| `backend/src/__tests__/tags.test.js` | Integration tests for tag registry routes |

### Backend — modified files
| File | Change |
|---|---|
| `backend/src/staff/index.js` | Mount `crm.js`, `tags.js`; call `startCronJobs` |
| `backend/src/staff/schema.sql` | Add `crm.view`/`crm.manage` to role seed data (for new installs) |

### Frontend — new files
| File | Responsibility |
|---|---|
| `frontend/src/components/staff/ActivityScoreRing.tsx` | SVG score ring (0–100, color-coded) |
| `frontend/src/components/staff/OrgTagsRow.tsx` | Tag display + add/remove UI |
| `frontend/src/components/staff/OrgTimeline.tsx` | Paginated timeline feed with type filter |
| `frontend/src/pages/staff/crm/[orgId].tsx` | CRM org profile page |
| `frontend/src/pages/staff/settings/tags.tsx` | Managed tag registry settings page |

### Frontend — modified files
| File | Change |
|---|---|
| `frontend/src/pages/staff/orgs/index.tsx` | Add score column, tag filter dropdown, sort by score |
| `frontend/src/pages/staff/orgs/[id].tsx` | Add "View CRM Profile" button |

---

## Task 1: DB Migration

**Files:**
- Create: `backend/src/staff/schema_v3.sql`

- [ ] **Step 1: Create the migration file**

```sql
-- backend/src/staff/schema_v3.sql
-- Run once against the production database. Safe to re-run (IF NOT EXISTS / IF NOT COLUMN).

-- Activity score cache on the users (orgs) table
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS activity_score INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS activity_score_updated_at TIMESTAMPTZ;

-- Managed tag registry (staff create tags here in settings)
CREATE TABLE IF NOT EXISTS org_tags (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL UNIQUE,
  color       TEXT NOT NULL DEFAULT '#f59e0b',
  created_by  TEXT REFERENCES staff_users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Org ↔ tag assignments (manual tags applied to orgs)
CREATE TABLE IF NOT EXISTS org_tag_assignments (
  org_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tag_id      UUID NOT NULL REFERENCES org_tags(id) ON DELETE CASCADE,
  assigned_by TEXT REFERENCES staff_users(id) ON DELETE SET NULL,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (org_id, tag_id)
);

CREATE INDEX IF NOT EXISTS idx_org_tag_assignments_org_id ON org_tag_assignments(org_id);
CREATE INDEX IF NOT EXISTS idx_org_tag_assignments_tag_id ON org_tag_assignments(tag_id);

-- Add crm.view + crm.manage to existing roles
-- Owner, Super Admin, Admin get both; Manager gets crm.view only.
UPDATE staff_roles
  SET permissions = permissions || '{"crm.view": true, "crm.manage": true}'::jsonb
  WHERE id IN ('role_owner', 'role_super_admin', 'role_admin');

UPDATE staff_roles
  SET permissions = permissions || '{"crm.view": true}'::jsonb
  WHERE id = 'role_manager';
```

- [ ] **Step 2: Apply the migration**

```bash
# From repo root — replace credentials if needed
psql "$DATABASE_URL" -f volunteerflow/backend/src/staff/schema_v3.sql
```

Expected: `ALTER TABLE`, `CREATE TABLE`, `CREATE TABLE`, `CREATE INDEX`, `CREATE INDEX`, `UPDATE 3`, `UPDATE 1`

- [ ] **Step 3: Update schema.sql seed data so new installs get the permissions**

In `backend/src/staff/schema.sql`, find the `INSERT INTO staff_roles` block. In the permissions JSON for each role, add `"crm.view": true` (Owner, Super Admin, Admin, Manager) and `"crm.manage": true` (Owner, Super Admin, Admin). The existing JSON format is a string literal inside the INSERT — add the keys before the closing `}`.

- [ ] **Step 4: Commit**

```bash
git add volunteerflow/backend/src/staff/schema_v3.sql volunteerflow/backend/src/staff/schema.sql
git commit -m "feat(crm): add schema_v3 migration for activity_score, org_tags, org_tag_assignments"
```

---

## Task 2: Install node-cron

**Files:**
- Modify: `backend/package.json` (via npm install)

- [ ] **Step 1: Install**

```bash
cd volunteerflow/backend && npm install node-cron
```

Expected: `added 1 package` (or similar), no errors.

- [ ] **Step 2: Commit**

```bash
git add volunteerflow/backend/package.json volunteerflow/backend/package-lock.json
git commit -m "chore(backend): install node-cron for scheduled score refresh"
```

---

## Task 3: Score Computation Module (TDD)

**Files:**
- Create: `backend/src/staff/crmScore.js`
- Create: `backend/src/__tests__/crmScore.test.js`

- [ ] **Step 1: Write the failing test**

```js
// backend/src/__tests__/crmScore.test.js
'use strict';

const { computeScore } = require('../staff/crmScore');

function makeMockPool(responses) {
  let i = 0;
  return { query: jest.fn().mockImplementation(() => Promise.resolve(responses[i++])) };
}

describe('computeScore', () => {
  it('calculates correct score from known inputs', async () => {
    // 2 days ago for last_login → loginScore = 20
    const lastLoginDate = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
    const mockPool = makeMockPool([
      { rows: [{ count: '5' }] },             // volunteers (5 → 12.5 pts)
      { rows: [{ count: '3' }] },             // events (3 → 15 pts)
      { rows: [{ count: '10' }] },            // applications (10 → 10 pts)
      { rows: [{ last_login: lastLoginDate }] }, // login (2d ago → 20 pts)
      { rows: [{ count: '7' }] },             // hours (7 → 7 pts)
    ]);

    // 12.5 + 15 + 10 + 20 + 7 = 64.5 → rounds to 65
    const score = await computeScore(mockPool, 'org-uuid-1');
    expect(score).toBe(65);
  });

  it('caps score at 100 when all factors are maxed', async () => {
    const lastLoginDate = new Date(Date.now() - 1 * 60 * 60 * 1000).toISOString(); // 1 hour ago → 20 pts
    const mockPool = makeMockPool([
      { rows: [{ count: '100' }] }, // volunteers capped at 10 → 25 pts
      { rows: [{ count: '100' }] }, // events capped at 5 → 25 pts
      { rows: [{ count: '100' }] }, // applications capped at 20 → 20 pts
      { rows: [{ last_login: lastLoginDate }] }, // → 20 pts
      { rows: [{ count: '100' }] }, // hours capped at 10 → 10 pts
    ]);
    const score = await computeScore(mockPool, 'org-uuid-2');
    expect(score).toBe(100);
  });

  it('returns 0 when org has no activity and never logged in', async () => {
    const mockPool = makeMockPool([
      { rows: [{ count: '0' }] },
      { rows: [{ count: '0' }] },
      { rows: [{ count: '0' }] },
      { rows: [{ last_login: null }] },
      { rows: [{ count: '0' }] },
    ]);
    const score = await computeScore(mockPool, 'org-uuid-3');
    expect(score).toBe(0);
  });

  it('scores login recency correctly', async () => {
    async function scoreWithLogin(daysAgo) {
      const loginDate = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000).toISOString();
      const pool = makeMockPool([
        { rows: [{ count: '0' }] },
        { rows: [{ count: '0' }] },
        { rows: [{ count: '0' }] },
        { rows: [{ last_login: loginDate }] },
        { rows: [{ count: '0' }] },
      ]);
      return computeScore(pool, 'org');
    }

    expect(await scoreWithLogin(1)).toBe(20);   // < 3 days
    expect(await scoreWithLogin(5)).toBe(15);   // < 7 days
    expect(await scoreWithLogin(10)).toBe(10);  // < 14 days
    expect(await scoreWithLogin(20)).toBe(5);   // < 30 days
    expect(await scoreWithLogin(40)).toBe(0);   // > 30 days
  });
});
```

- [ ] **Step 2: Run test — verify it fails**

```bash
cd volunteerflow/backend && npm test -- --testPathPattern=crmScore
```

Expected: `Cannot find module '../staff/crmScore'`

- [ ] **Step 3: Create the implementation**

```js
// backend/src/staff/crmScore.js
'use strict';

/**
 * Compute a 0–100 activity score for a single org.
 * Queries activity from the last 30 days.
 */
async function computeScore(pool, orgId) {
  const windowStart = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  const [volunteersRes, eventsRes, applicationsRes, orgRes, hoursRes] = await Promise.all([
    pool.query(
      `SELECT COUNT(*) FROM volunteers WHERE org_id = $1 AND created_at >= $2`,
      [orgId, windowStart]
    ),
    pool.query(
      `SELECT COUNT(*) FROM events WHERE org_id = $1 AND created_at >= $2`,
      [orgId, windowStart]
    ),
    pool.query(
      `SELECT COUNT(*) FROM applications a
       JOIN events e ON a.event_id = e.id
       WHERE e.org_id = $1
         AND a.status IN ('approved', 'rejected')
         AND a.updated_at >= $2`,
      [orgId, windowStart]
    ),
    pool.query(
      `SELECT last_login FROM users WHERE id = $1`,
      [orgId]
    ),
    pool.query(
      `SELECT COUNT(*) FROM volunteer_hours_log WHERE org_id = $1 AND date >= $2`,
      [orgId, windowStart]
    ),
  ]);

  const volunteersAdded      = parseInt(volunteersRes.rows[0].count, 10);
  const eventsCreated        = parseInt(eventsRes.rows[0].count, 10);
  const applicationsProcessed = parseInt(applicationsRes.rows[0].count, 10);
  const lastLogin            = orgRes.rows[0]?.last_login ?? null;
  const hoursLogged          = parseInt(hoursRes.rows[0].count, 10);

  const volunteerScore    = (Math.min(volunteersAdded, 10) / 10) * 25;
  const eventScore        = (Math.min(eventsCreated, 5) / 5) * 25;
  const applicationScore  = (Math.min(applicationsProcessed, 20) / 20) * 20;
  const hoursScore        = (Math.min(hoursLogged, 10) / 10) * 10;

  let loginScore = 0;
  if (lastLogin) {
    const daysSinceLogin = (Date.now() - new Date(lastLogin).getTime()) / (1000 * 60 * 60 * 24);
    if      (daysSinceLogin < 3)  loginScore = 20;
    else if (daysSinceLogin < 7)  loginScore = 15;
    else if (daysSinceLogin < 14) loginScore = 10;
    else if (daysSinceLogin < 30) loginScore = 5;
  }

  return Math.min(100, Math.round(volunteerScore + eventScore + applicationScore + loginScore + hoursScore));
}

/** Refresh score for one org and persist it. Returns the new score. */
async function refreshOrgScore(pool, orgId) {
  const score = await computeScore(pool, orgId);
  await pool.query(
    `UPDATE users SET activity_score = $1, activity_score_updated_at = NOW() WHERE id = $2`,
    [score, orgId]
  );
  return score;
}

/** Refresh scores for all non-cancelled orgs in batches of 50. */
async function refreshAllScores(pool) {
  const { rows } = await pool.query(
    `SELECT id FROM users WHERE status NOT IN ('cancelled') ORDER BY id`
  );

  const BATCH = 50;
  for (let i = 0; i < rows.length; i += BATCH) {
    const batch = rows.slice(i, i + BATCH);
    await Promise.all(batch.map(row => refreshOrgScore(pool, row.id)));
  }

  return rows.length;
}

module.exports = { computeScore, refreshOrgScore, refreshAllScores };
```

- [ ] **Step 4: Run tests — verify they pass**

```bash
cd volunteerflow/backend && npm test -- --testPathPattern=crmScore
```

Expected: `PASS src/__tests__/crmScore.test.js` with 4 passing tests.

- [ ] **Step 5: Commit**

```bash
git add volunteerflow/backend/src/staff/crmScore.js volunteerflow/backend/src/__tests__/crmScore.test.js
git commit -m "feat(crm): add crmScore module with computeScore, refreshOrgScore, refreshAllScores"
```

---

## Task 4: Auto-Tag Rules Module (TDD)

**Files:**
- Create: `backend/src/staff/crmAutoTags.js`
- Create: `backend/src/__tests__/crmAutoTags.test.js`

- [ ] **Step 1: Write the failing test**

```js
// backend/src/__tests__/crmAutoTags.test.js
'use strict';

const { computeAutoTags } = require('../staff/crmAutoTags');

function daysFromNow(days) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

function daysAgo(days) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

describe('computeAutoTags', () => {
  it('returns Trial Ending Soon when trial ends within 3 days', () => {
    const org = { status: 'trial', trial_end_date: daysFromNow(2), activity_score: 0, last_login: null, paid_status: false };
    const tags = computeAutoTags(org);
    expect(tags.map(t => t.name)).toContain('Trial Ending Soon');
  });

  it('does not return Trial Ending Soon when trial ends in 5 days', () => {
    const org = { status: 'trial', trial_end_date: daysFromNow(5), activity_score: 0, last_login: null, paid_status: false };
    const tags = computeAutoTags(org);
    expect(tags.map(t => t.name)).not.toContain('Trial Ending Soon');
  });

  it('does not return Trial Ending Soon when status is not trial', () => {
    const org = { status: 'active', trial_end_date: daysFromNow(1), activity_score: 0, last_login: null, paid_status: true };
    const tags = computeAutoTags(org);
    expect(tags.map(t => t.name)).not.toContain('Trial Ending Soon');
  });

  it('returns Inactive when score < 20 and last login > 14 days ago', () => {
    const org = { status: 'active', trial_end_date: null, activity_score: 10, last_login: daysAgo(20), paid_status: false };
    const tags = computeAutoTags(org);
    expect(tags.map(t => t.name)).toContain('Inactive');
  });

  it('does not return Inactive when last login is recent', () => {
    const org = { status: 'active', trial_end_date: null, activity_score: 10, last_login: daysAgo(5), paid_status: false };
    const tags = computeAutoTags(org);
    expect(tags.map(t => t.name)).not.toContain('Inactive');
  });

  it('returns High Value when paid and score >= 70', () => {
    const org = { status: 'active', trial_end_date: null, activity_score: 80, last_login: daysAgo(1), paid_status: true };
    const tags = computeAutoTags(org);
    expect(tags.map(t => t.name)).toContain('High Value');
  });

  it('returns Hot Lead when trial and score >= 50', () => {
    const org = { status: 'trial', trial_end_date: daysFromNow(10), activity_score: 60, last_login: daysAgo(1), paid_status: false };
    const tags = computeAutoTags(org);
    expect(tags.map(t => t.name)).toContain('Hot Lead');
  });

  it('all tags have auto: true', () => {
    const org = { status: 'trial', trial_end_date: daysFromNow(1), activity_score: 60, last_login: daysAgo(1), paid_status: true };
    const tags = computeAutoTags(org);
    expect(tags.every(t => t.auto === true)).toBe(true);
  });

  it('returns empty array for a normal healthy active org', () => {
    const org = { status: 'active', trial_end_date: null, activity_score: 55, last_login: daysAgo(3), paid_status: false };
    const tags = computeAutoTags(org);
    expect(tags).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Run test — verify it fails**

```bash
cd volunteerflow/backend && npm test -- --testPathPattern=crmAutoTags
```

Expected: `Cannot find module '../staff/crmAutoTags'`

- [ ] **Step 3: Create the implementation**

```js
// backend/src/staff/crmAutoTags.js
'use strict';

const AUTO_TAG_DEFS = {
  TRIAL_ENDING: { id: 'auto-trial-ending-soon', name: 'Trial Ending Soon', color: '#f59e0b' },
  INACTIVE:     { id: 'auto-inactive',          name: 'Inactive',          color: '#6b7280' },
  HIGH_VALUE:   { id: 'auto-high-value',         name: 'High Value',        color: '#10b981' },
  HOT_LEAD:     { id: 'auto-hot-lead',           name: 'Hot Lead',          color: '#ef4444' },
};

/**
 * Compute auto-tags from an org row. Pure function — no DB calls.
 * @param {object} org - Row from users table with: status, trial_end_date,
 *                       activity_score, last_login, paid_status
 * @returns {Array<{id, name, color, auto: true}>}
 */
function computeAutoTags(org) {
  const tags = [];
  const now = Date.now();

  // Trial Ending Soon: trial expires within 3 days (but not already past)
  if (org.status === 'trial' && org.trial_end_date) {
    const msUntilExpiry = new Date(org.trial_end_date).getTime() - now;
    const daysUntilExpiry = msUntilExpiry / (1000 * 60 * 60 * 24);
    if (daysUntilExpiry >= 0 && daysUntilExpiry <= 3) {
      tags.push({ ...AUTO_TAG_DEFS.TRIAL_ENDING, auto: true });
    }
  }

  // Inactive: low score AND last login > 14 days ago (or never logged in)
  const score = org.activity_score ?? 0;
  if (score < 20) {
    const daysSinceLogin = org.last_login
      ? (now - new Date(org.last_login).getTime()) / (1000 * 60 * 60 * 24)
      : Infinity;
    if (daysSinceLogin > 14) {
      tags.push({ ...AUTO_TAG_DEFS.INACTIVE, auto: true });
    }
  }

  // High Value: paid org with high activity
  if (org.paid_status && score >= 70) {
    tags.push({ ...AUTO_TAG_DEFS.HIGH_VALUE, auto: true });
  }

  // Hot Lead: trial org with strong activity
  if (org.status === 'trial' && score >= 50) {
    tags.push({ ...AUTO_TAG_DEFS.HOT_LEAD, auto: true });
  }

  return tags;
}

module.exports = { computeAutoTags };
```

- [ ] **Step 4: Run tests — verify they pass**

```bash
cd volunteerflow/backend && npm test -- --testPathPattern=crmAutoTags
```

Expected: `PASS src/__tests__/crmAutoTags.test.js` with 9 passing tests.

- [ ] **Step 5: Commit**

```bash
git add volunteerflow/backend/src/staff/crmAutoTags.js volunteerflow/backend/src/__tests__/crmAutoTags.test.js
git commit -m "feat(crm): add crmAutoTags module with computeAutoTags rules"
```

---

## Task 5: Tag Registry Routes (TDD)

**Files:**
- Create: `backend/src/staff/tags.js`
- Create: `backend/src/__tests__/tags.test.js`

- [ ] **Step 1: Write the failing test**

```js
// backend/src/__tests__/tags.test.js
'use strict';

const express = require('express');
const request = require('supertest');
const tagsRouter = require('../staff/tags');

function buildApp(mockPool) {
  const app = express();
  app.use(express.json());
  // Inject a pre-authenticated staff user so we can bypass auth middleware in tests
  app.use((req, _res, next) => {
    req.staff = { staffId: 'staff-1', name: 'Test Staff', roleId: 'role_owner', sessionId: 'sess-1',
                  permissions: ['crm.view', 'crm.manage'] };
    next();
  });
  app.use('/tags', tagsRouter(mockPool));
  return app;
}

describe('GET /tags', () => {
  it('returns list of tags', async () => {
    const row = { id: 'tag-1', name: 'VIP', color: '#10b981', created_at: new Date().toISOString() };
    const pool = { query: jest.fn().mockResolvedValue({ rows: [row] }) };
    const res = await request(buildApp(pool)).get('/tags');
    expect(res.status).toBe(200);
    expect(res.body.tags).toHaveLength(1);
    expect(res.body.tags[0].name).toBe('VIP');
  });
});

describe('POST /tags', () => {
  it('creates a tag and returns it', async () => {
    const created = { id: 'tag-new', name: 'At Risk', color: '#ef4444', created_at: new Date().toISOString() };
    const pool = { query: jest.fn().mockResolvedValue({ rows: [created] }) };
    const res = await request(buildApp(pool)).post('/tags').send({ name: 'At Risk', color: '#ef4444' });
    expect(res.status).toBe(201);
    expect(res.body.tag.name).toBe('At Risk');
  });

  it('rejects missing name', async () => {
    const pool = { query: jest.fn() };
    const res = await request(buildApp(pool)).post('/tags').send({ color: '#ef4444' });
    expect(res.status).toBe(400);
  });

  it('rejects invalid hex color', async () => {
    const pool = { query: jest.fn() };
    const res = await request(buildApp(pool)).post('/tags').send({ name: 'X', color: 'notacolor' });
    expect(res.status).toBe(400);
  });
});

describe('DELETE /tags/:id', () => {
  it('returns 404 when tag not found', async () => {
    const pool = { query: jest.fn().mockResolvedValue({ rowCount: 0 }) };
    const res = await request(buildApp(pool)).delete('/tags/nonexistent');
    expect(res.status).toBe(404);
  });
});
```

- [ ] **Step 2: Run test — verify it fails**

```bash
cd volunteerflow/backend && npm test -- --testPathPattern=tags.test
```

Expected: `Cannot find module '../staff/tags'`

- [ ] **Step 3: Create the implementation**

```js
// backend/src/staff/tags.js
'use strict';

const express = require('express');
const { requireStaffAuth, requirePermission } = require('./middleware');

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const PRESET_COLORS = ['#f59e0b', '#10b981', '#ef4444', '#6b7280', '#3b82f6', '#8b5cf6'];

module.exports = function tagsRouter(pool) {
  const router = express.Router();

  // GET / — list all managed tags with assignment counts
  router.get('/', requireStaffAuth(pool), requirePermission('crm.view', pool), async (req, res) => {
    try {
      const { rows } = await pool.query(`
        SELECT t.*, COUNT(a.org_id) AS assigned_count
        FROM org_tags t
        LEFT JOIN org_tag_assignments a ON a.tag_id = t.id
        GROUP BY t.id
        ORDER BY t.name
      `);
      res.json({ tags: rows });
    } catch (err) {
      console.error('[staff/tags] GET error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // POST / — create tag { name, color }
  router.post('/', requireStaffAuth(pool), requirePermission('crm.manage', pool), async (req, res) => {
    try {
      const { name, color } = req.body;
      if (!name || typeof name !== 'string' || !name.trim()) {
        return res.status(400).json({ error: 'name is required' });
      }
      if (!color || !HEX_COLOR_RE.test(color)) {
        return res.status(400).json({ error: `color must be a 6-digit hex string (e.g. #f59e0b). Preset options: ${PRESET_COLORS.join(', ')}` });
      }

      const { rows } = await pool.query(
        `INSERT INTO org_tags (name, color, created_by)
         VALUES ($1, $2, $3)
         RETURNING id, name, color, created_at`,
        [name.trim(), color, req.staff.staffId]
      );
      res.status(201).json({ tag: rows[0] });
    } catch (err) {
      if (err.constraint === 'org_tags_name_key') {
        return res.status(409).json({ error: 'A tag with that name already exists' });
      }
      console.error('[staff/tags] POST error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // PATCH /:id — update name and/or color
  router.patch('/:id', requireStaffAuth(pool), requirePermission('crm.manage', pool), async (req, res) => {
    try {
      const { name, color } = req.body;
      if (color !== undefined && !HEX_COLOR_RE.test(color)) {
        return res.status(400).json({ error: 'color must be a 6-digit hex string' });
      }

      const { rows } = await pool.query(
        `UPDATE org_tags
         SET name  = COALESCE($1, name),
             color = COALESCE($2, color)
         WHERE id = $3
         RETURNING id, name, color, created_at`,
        [name?.trim() ?? null, color ?? null, req.params.id]
      );
      if (!rows[0]) return res.status(404).json({ error: 'Tag not found' });
      res.json({ tag: rows[0] });
    } catch (err) {
      if (err.constraint === 'org_tags_name_key') {
        return res.status(409).json({ error: 'A tag with that name already exists' });
      }
      console.error('[staff/tags] PATCH error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // DELETE /:id — deletes tag; cascade removes all assignments
  router.delete('/:id', requireStaffAuth(pool), requirePermission('crm.manage', pool), async (req, res) => {
    try {
      const { rowCount } = await pool.query(
        `DELETE FROM org_tags WHERE id = $1`,
        [req.params.id]
      );
      if (rowCount === 0) return res.status(404).json({ error: 'Tag not found' });
      res.json({ success: true });
    } catch (err) {
      console.error('[staff/tags] DELETE error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return router;
};
```

- [ ] **Step 4: Run tests — verify they pass**

```bash
cd volunteerflow/backend && npm test -- --testPathPattern=tags.test
```

Expected: `PASS src/__tests__/tags.test.js` with 5 passing tests.

- [ ] **Step 5: Commit**

```bash
git add volunteerflow/backend/src/staff/tags.js volunteerflow/backend/src/__tests__/tags.test.js
git commit -m "feat(crm): add tag registry routes (GET/POST/PATCH/DELETE /staff/tags)"
```

---

## Task 6: CRM Routes — Score, Org Tags, Timeline

**Files:**
- Create: `backend/src/staff/crm.js`

- [ ] **Step 1: Create `crm.js`**

```js
// backend/src/staff/crm.js
'use strict';

const express = require('express');
const { requireStaffAuth, requirePermission } = require('./middleware');
const { refreshOrgScore, refreshAllScores } = require('./crmScore');
const { computeAutoTags } = require('./crmAutoTags');

module.exports = function crmRouter(pool) {
  const router = express.Router();

  // ─── Score ───────────────────────────────────────────────────────────────

  // POST /score/refresh-all — bulk nightly refresh (called by cron)
  router.post('/score/refresh-all', requireStaffAuth(pool), requirePermission('crm.view', pool), async (req, res) => {
    try {
      const count = await refreshAllScores(pool);
      res.json({ success: true, refreshed: count });
    } catch (err) {
      console.error('[staff/crm] refresh-all error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // POST /score/:orgId — refresh single org score (called on profile open)
  router.post('/score/:orgId', requireStaffAuth(pool), requirePermission('crm.view', pool), async (req, res) => {
    try {
      const score = await refreshOrgScore(pool, req.params.orgId);
      res.json({ success: true, score });
    } catch (err) {
      console.error('[staff/crm] score refresh error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // ─── Org Tags ─────────────────────────────────────────────────────────────

  // GET /:orgId/tags — manual tags + computed auto-tags merged
  router.get('/:orgId/tags', requireStaffAuth(pool), requirePermission('crm.view', pool), async (req, res) => {
    try {
      const { orgId } = req.params;

      const [tagsRes, orgRes] = await Promise.all([
        pool.query(`
          SELECT t.id, t.name, t.color, a.assigned_at, a.assigned_by
          FROM org_tag_assignments a
          JOIN org_tags t ON t.id = a.tag_id
          WHERE a.org_id = $1
          ORDER BY a.assigned_at ASC
        `, [orgId]),
        pool.query(
          `SELECT status, trial_end_date, activity_score, last_login, paid_status FROM users WHERE id = $1`,
          [orgId]
        ),
      ]);

      if (!orgRes.rows[0]) return res.status(404).json({ error: 'Org not found' });

      const manualTags = tagsRes.rows.map(r => ({ ...r, auto: false }));
      const autoTags   = computeAutoTags(orgRes.rows[0]);

      res.json({ tags: [...autoTags, ...manualTags] });
    } catch (err) {
      console.error('[staff/crm] GET tags error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // POST /:orgId/tags — assign manual tag { tagId }
  router.post('/:orgId/tags', requireStaffAuth(pool), requirePermission('crm.manage', pool), async (req, res) => {
    try {
      const { orgId } = req.params;
      const { tagId } = req.body;
      if (!tagId) return res.status(400).json({ error: 'tagId is required' });

      await pool.query(
        `INSERT INTO org_tag_assignments (org_id, tag_id, assigned_by)
         VALUES ($1, $2, $3)
         ON CONFLICT (org_id, tag_id) DO NOTHING`,
        [orgId, tagId, req.staff.staffId]
      );
      res.status(201).json({ success: true });
    } catch (err) {
      console.error('[staff/crm] POST tag error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // DELETE /:orgId/tags/:tagId — remove manual tag assignment
  router.delete('/:orgId/tags/:tagId', requireStaffAuth(pool), requirePermission('crm.manage', pool), async (req, res) => {
    try {
      const { orgId, tagId } = req.params;
      const { rowCount } = await pool.query(
        `DELETE FROM org_tag_assignments WHERE org_id = $1 AND tag_id = $2`,
        [orgId, tagId]
      );
      if (rowCount === 0) return res.status(404).json({ error: 'Assignment not found' });
      res.json({ success: true });
    } catch (err) {
      console.error('[staff/crm] DELETE tag error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // ─── Timeline ─────────────────────────────────────────────────────────────

  // GET /:orgId/timeline?page=1&limit=20&type=all
  // type: all | staff_action | org_activity | billing | ticket
  router.get('/:orgId/timeline', requireStaffAuth(pool), requirePermission('crm.view', pool), async (req, res) => {
    try {
      const { orgId } = req.params;
      const page  = Math.max(1, parseInt(req.query.page) || 1);
      const limit = Math.min(50, parseInt(req.query.limit) || 20);
      const type  = req.query.type || 'all';
      const offset = (page - 1) * limit;

      // Each CTE returns: event_type, title, description, actor_type, actor_name, metadata, ts
      const { rows } = await pool.query(`
        WITH signup_evt AS (
          SELECT 'signup'::text         AS event_type,
                 'Organization signed up' AS title,
                 NULL::text             AS description,
                 'system'::text         AS actor_type,
                 NULL::text             AS actor_name,
                 NULL::jsonb            AS metadata,
                 created_at             AS ts
          FROM users WHERE id = $1
        ),
        staff_actions AS (
          SELECT 'staff_action'::text            AS event_type,
                 COALESCE(action, category, 'staff action') AS title,
                 NULL::text                      AS description,
                 'staff'::text                   AS actor_type,
                 staff_user_name                 AS actor_name,
                 json_build_object(
                   'category', category,
                   'action',   action,
                   'outcome',  outcome
                 )::jsonb                        AS metadata,
                 created_at                      AS ts
          FROM staff_audit_logs
          WHERE target_org_id = $1
        ),
        tickets_evt AS (
          SELECT 'ticket'::text          AS event_type,
                 subject                 AS title,
                 ('Status: ' || status)  AS description,
                 'org'::text             AS actor_type,
                 NULL::text              AS actor_name,
                 json_build_object('status', status, 'priority', priority)::jsonb AS metadata,
                 created_at              AS ts
          FROM support_tickets WHERE org_id = $1
        ),
        volunteer_batches AS (
          SELECT 'org_activity'::text                        AS event_type,
                 (COUNT(*) || ' volunteer(s) added')::text  AS title,
                 NULL::text                                  AS description,
                 'org'::text                                 AS actor_type,
                 NULL::text                                  AS actor_name,
                 NULL::jsonb                                 AS metadata,
                 DATE_TRUNC('day', created_at)               AS ts
          FROM volunteers WHERE org_id = $1
          GROUP BY DATE_TRUNC('day', created_at)
        ),
        event_batches AS (
          SELECT 'org_activity'::text                       AS event_type,
                 (COUNT(*) || ' event(s) created')::text   AS title,
                 NULL::text                                 AS description,
                 'org'::text                                AS actor_type,
                 NULL::text                                 AS actor_name,
                 NULL::jsonb                                AS metadata,
                 DATE_TRUNC('day', created_at)              AS ts
          FROM events WHERE org_id = $1
          GROUP BY DATE_TRUNC('day', created_at)
        ),
        combined AS (
          SELECT * FROM signup_evt
          UNION ALL SELECT * FROM staff_actions
          UNION ALL SELECT * FROM tickets_evt
          UNION ALL SELECT * FROM volunteer_batches
          UNION ALL SELECT * FROM event_batches
        )
        SELECT event_type, title, description, actor_type, actor_name, metadata, ts AS created_at,
               COUNT(*) OVER() AS total_count
        FROM combined
        WHERE $4 = 'all'
           OR ($4 = 'staff_action' AND event_type = 'staff_action')
           OR ($4 = 'org_activity' AND event_type = 'org_activity')
           OR ($4 = 'ticket'       AND event_type = 'ticket')
        ORDER BY ts DESC
        LIMIT $2 OFFSET $3
      `, [orgId, limit, offset, type]);

      const total = rows.length > 0 ? parseInt(rows[0].total_count, 10) : 0;
      const events = rows.map(({ total_count: _tc, ...rest }) => rest);

      res.json({ events, total, page, limit, pages: Math.ceil(total / limit) });
    } catch (err) {
      console.error('[staff/crm] GET timeline error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return router;
};
```

- [ ] **Step 2: Manual smoke test** (after mounting in next task — come back here once Task 8 is done)

```bash
# With backend running:
curl -b "vf_staff_token=<token>" http://localhost:3001/api/staff/crm/<orgId>/tags
curl -b "vf_staff_token=<token>" http://localhost:3001/api/staff/crm/<orgId>/timeline
```

Expected: `{ tags: [...] }` and `{ events: [...], total: N, page: 1, ... }`

- [ ] **Step 3: Commit**

```bash
git add volunteerflow/backend/src/staff/crm.js
git commit -m "feat(crm): add CRM routes for score refresh, org tags, timeline"
```

---

## Task 7: Cron Job for Nightly Score Refresh

**Files:**
- Create: `backend/src/staff/cron.js`

- [ ] **Step 1: Create the cron job**

```js
// backend/src/staff/cron.js
'use strict';

const cron = require('node-cron');
const { refreshAllScores } = require('./crmScore');

/**
 * Register all scheduled background jobs.
 * Call once at server startup.
 * @param {import('pg').Pool} pool
 */
function startCronJobs(pool) {
  // Nightly at 2:00am — refresh activity scores for all active orgs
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

  console.log('[cron] Scheduled: nightly activity score refresh at 02:00');
}

module.exports = { startCronJobs };
```

- [ ] **Step 2: Commit**

```bash
git add volunteerflow/backend/src/staff/cron.js
git commit -m "feat(crm): add nightly cron job for activity score refresh"
```

---

## Task 8: Mount Routes in staff/index.js

**Files:**
- Modify: `backend/src/staff/index.js`

- [ ] **Step 1: Read the current file**

Read `backend/src/staff/index.js` to confirm current `router.use(...)` calls and the export format.

- [ ] **Step 2: Add the new mounts**

In `backend/src/staff/index.js`, add after the existing `router.use(...)` lines:

```js
router.use('/crm',    require('./crm')(pool));
router.use('/tags',   require('./tags')(pool));
```

And at the top of the module function (after `const router = express.Router();`), add:

```js
const { startCronJobs } = require('./cron');
startCronJobs(pool);
```

- [ ] **Step 3: Start the backend and verify routes load without error**

```bash
cd volunteerflow/backend && npm start
```

Expected: `[cron] Scheduled: nightly activity score refresh at 02:00` in the startup logs. No crash.

- [ ] **Step 4: Commit**

```bash
git add volunteerflow/backend/src/staff/index.js
git commit -m "feat(crm): mount crm and tags routers; register cron jobs on startup"
```

---

## Task 9: ActivityScoreRing Component

**Files:**
- Create: `frontend/src/components/staff/ActivityScoreRing.tsx`

- [ ] **Step 1: Create the component**

```tsx
// frontend/src/components/staff/ActivityScoreRing.tsx
import React from 'react';

interface Props {
  score: number;   // 0–100
  size?: number;   // px; default 64
  strokeWidth?: number;
}

function getColor(score: number): string {
  if (score >= 70) return '#10b981'; // green
  if (score >= 40) return '#f59e0b'; // amber
  return '#ef4444';                  // red
}

export function ActivityScoreRing({ score, size = 64, strokeWidth = 6 }: Props) {
  const clamped = Math.max(0, Math.min(100, score));
  const radius = (size - strokeWidth * 2) / 2;
  const circumference = 2 * Math.PI * radius;
  const filled = (clamped / 100) * circumference;
  const color = getColor(clamped);
  const cx = size / 2;
  const cy = size / 2;

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
      title={`Activity score: ${clamped}/100`}
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        {/* Track */}
        <circle cx={cx} cy={cy} r={radius} fill="none" stroke="#374151" strokeWidth={strokeWidth} />
        {/* Filled arc */}
        <circle
          cx={cx} cy={cy} r={radius}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeDasharray={`${filled} ${circumference - filled}`}
          strokeLinecap="round"
        />
      </svg>
      <span
        className="absolute text-xs font-bold tabular-nums"
        style={{ color }}
      >
        {clamped}
      </span>
    </div>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
cd volunteerflow/frontend && npx tsc --noEmit
```

Expected: no errors related to `ActivityScoreRing.tsx`.

- [ ] **Step 3: Commit**

```bash
git add volunteerflow/frontend/src/components/staff/ActivityScoreRing.tsx
git commit -m "feat(crm): add ActivityScoreRing SVG component"
```

---

## Task 10: OrgTagsRow Component

**Files:**
- Create: `frontend/src/components/staff/OrgTagsRow.tsx`

- [ ] **Step 1: Create the component**

```tsx
// frontend/src/components/staff/OrgTagsRow.tsx
import React, { useState } from 'react';

export interface OrgTag {
  id: string;
  name: string;
  color: string;
  auto?: boolean;
}

interface Props {
  orgId: string;
  tags: OrgTag[];
  managedTags: OrgTag[];          // full registry of available manual tags
  canManage: boolean;
  onTagAdded: (tag: OrgTag) => void;
  onTagRemoved: (tagId: string) => void;
}

export function OrgTagsRow({ orgId, tags, managedTags, canManage, onTagAdded, onTagRemoved }: Props) {
  const [showDropdown, setShowDropdown] = useState(false);
  const [adding, setAdding] = useState(false);

  // Tags not yet assigned to this org
  const assignedIds = new Set(tags.filter(t => !t.auto).map(t => t.id));
  const available = managedTags.filter(t => !assignedIds.has(t.id));

  async function handleAdd(tag: OrgTag) {
    if (adding) return;
    setAdding(true);
    setShowDropdown(false);
    try {
      const { staffApi } = await import('@/lib/staffApi');
      await staffApi.post(`/crm/${orgId}/tags`, { tagId: tag.id });
      onTagAdded(tag);
    } catch {
      // non-critical — user can retry
    } finally {
      setAdding(false);
    }
  }

  async function handleRemove(tagId: string) {
    try {
      const { staffApi } = await import('@/lib/staffApi');
      await staffApi.delete(`/crm/${orgId}/tags/${tagId}`);
      onTagRemoved(tagId);
    } catch {
      // non-critical
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {tags.map(tag => (
        <span
          key={tag.id}
          className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium text-white"
          style={{ backgroundColor: tag.color }}
        >
          {tag.name}
          {tag.auto && (
            <span className="text-[10px] opacity-70 font-normal">auto</span>
          )}
          {!tag.auto && canManage && (
            <button
              onClick={() => handleRemove(tag.id)}
              className="ml-0.5 hover:opacity-70 transition-opacity leading-none"
              aria-label={`Remove ${tag.name} tag`}
            >
              ✕
            </button>
          )}
        </span>
      ))}

      {canManage && available.length > 0 && (
        <div className="relative">
          <button
            onClick={() => setShowDropdown(prev => !prev)}
            disabled={adding}
            className="inline-flex items-center gap-1 rounded-full border border-dashed border-gray-600 px-2.5 py-0.5 text-xs text-gray-400 hover:border-amber-500 hover:text-amber-400 transition-colors disabled:opacity-50"
          >
            {adding ? 'Adding…' : '+ Add tag'}
          </button>

          {showDropdown && (
            <>
              {/* Backdrop */}
              <div className="fixed inset-0 z-10" onClick={() => setShowDropdown(false)} />
              <div className="absolute left-0 top-7 z-20 min-w-[160px] rounded-lg border border-gray-700 bg-gray-900 shadow-xl py-1">
                {available.map(tag => (
                  <button
                    key={tag.id}
                    onClick={() => handleAdd(tag)}
                    className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-gray-300 hover:bg-gray-800 transition-colors text-left"
                  >
                    <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: tag.color }} />
                    {tag.name}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {tags.length === 0 && !canManage && (
        <span className="text-xs text-gray-600 italic">No tags</span>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
cd volunteerflow/frontend && npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add volunteerflow/frontend/src/components/staff/OrgTagsRow.tsx
git commit -m "feat(crm): add OrgTagsRow component with add/remove tag UI"
```

---

## Task 11: OrgTimeline Component

**Files:**
- Create: `frontend/src/components/staff/OrgTimeline.tsx`

- [ ] **Step 1: Create the component**

```tsx
// frontend/src/components/staff/OrgTimeline.tsx
import React, { useEffect, useState, useCallback } from 'react';
import { staffApi } from '@/lib/staffApi';

interface TimelineEvent {
  event_type: string;
  title: string;
  description?: string;
  actor_type: 'staff' | 'org' | 'system';
  actor_name?: string;
  metadata?: Record<string, unknown>;
  created_at: string;
}

interface ApiResponse {
  events: TimelineEvent[];
  total: number;
  page: number;
  pages: number;
}

const TYPE_FILTERS = [
  { value: 'all',          label: 'All' },
  { value: 'staff_action', label: 'Staff Actions' },
  { value: 'org_activity', label: 'Org Activity' },
  { value: 'ticket',       label: 'Tickets' },
];

const EVENT_ICONS: Record<string, string> = {
  signup:       '🏢',
  staff_action: '👤',
  org_activity: '📊',
  ticket:       '🎫',
};

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1)  return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(iso).toLocaleDateString();
}

interface Props {
  orgId: string;
}

export function OrgTimeline({ orgId }: Props) {
  const [events, setEvents] = useState<TimelineEvent[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [type, setType] = useState('all');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fetchEvents = useCallback(async (p: number, t: string, append: boolean) => {
    setLoading(true);
    setError('');
    try {
      const res = await staffApi.get(`/crm/${orgId}/timeline?page=${p}&type=${t}`) as ApiResponse;
      setEvents(prev => append ? [...prev, ...res.events] : res.events);
      setTotal(res.total);
    } catch {
      setError('Failed to load timeline.');
    } finally {
      setLoading(false);
    }
  }, [orgId]);

  useEffect(() => {
    setPage(1);
    setEvents([]);
    fetchEvents(1, type, false);
  }, [type, fetchEvents]);

  function loadMore() {
    const next = page + 1;
    setPage(next);
    fetchEvents(next, type, true);
  }

  return (
    <div className="space-y-4">
      {/* Type filter tabs */}
      <div className="flex gap-1 flex-wrap">
        {TYPE_FILTERS.map(f => (
          <button
            key={f.value}
            onClick={() => setType(f.value)}
            className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
              type === f.value
                ? 'bg-amber-500 text-gray-900'
                : 'bg-gray-800 text-gray-400 hover:bg-gray-700'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error && <p className="text-sm text-red-400">{error}</p>}

      {/* Event list */}
      <div className="space-y-1">
        {events.map((evt, i) => (
          <div key={i} className="flex items-start gap-3 p-3 rounded-lg hover:bg-gray-800/50 transition-colors">
            <span className="text-lg shrink-0 mt-0.5">
              {EVENT_ICONS[evt.event_type] ?? '•'}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm text-gray-200">{evt.title}</p>
              {evt.description && (
                <p className="text-xs text-gray-500 truncate">{evt.description}</p>
              )}
              {evt.actor_name && (
                <p className="text-xs text-gray-600">{evt.actor_name}</p>
              )}
            </div>
            <span className="text-xs text-gray-600 whitespace-nowrap shrink-0">
              {relativeTime(evt.created_at)}
            </span>
          </div>
        ))}

        {events.length === 0 && !loading && (
          <p className="text-sm text-gray-600 text-center py-6">No events to show.</p>
        )}
      </div>

      {loading && (
        <p className="text-sm text-gray-500 text-center py-2">Loading…</p>
      )}

      {!loading && events.length < total && (
        <button
          onClick={loadMore}
          className="w-full py-2 text-xs text-gray-500 hover:text-amber-400 transition-colors"
        >
          Load more ({total - events.length} remaining)
        </button>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
cd volunteerflow/frontend && npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add volunteerflow/frontend/src/components/staff/OrgTimeline.tsx
git commit -m "feat(crm): add OrgTimeline component with pagination and type filter"
```

---

## Task 12: CRM Org Profile Page

**Files:**
- Create: `frontend/src/pages/staff/crm/[orgId].tsx`

- [ ] **Step 1: Create the page**

```tsx
// frontend/src/pages/staff/crm/[orgId].tsx
import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import Head from 'next/head';
import Link from 'next/link';
import { StaffLayout } from '@/components/staff/StaffLayout';
import { useStaffAuth } from '@/context/StaffAuthContext';
import { staffApi } from '@/lib/staffApi';
import { ActivityScoreRing } from '@/components/staff/ActivityScoreRing';
import { OrgTagsRow, OrgTag } from '@/components/staff/OrgTagsRow';
import { OrgTimeline } from '@/components/staff/OrgTimeline';
import { PLAN_BADGE, STATUS_BADGE } from '@/components/staff/staffOrgUtils';

interface OrgDetail {
  id: string;
  org_name: string;
  email: string;
  plan: string;
  status: string;
  activity_score: number;
  activity_score_updated_at: string | null;
  last_login: string | null;
  created_at: string;
  paid_status: boolean;
}

interface TagsResponse {
  tags: OrgTag[];
}

interface ManagedTagsResponse {
  tags: OrgTag[];
}

export default function CrmOrgProfilePage() {
  const router = useRouter();
  const { canDo } = useStaffAuth();
  const orgId = router.query.orgId as string;

  const [org, setOrg]               = useState<OrgDetail | null>(null);
  const [tags, setTags]             = useState<OrgTag[]>([]);
  const [managedTags, setManagedTags] = useState<OrgTag[]>([]);
  const [loading, setLoading]       = useState(true);
  const [error, setError]           = useState('');
  const [score, setScore]           = useState<number | null>(null);

  const canManage = canDo('crm.manage');

  useEffect(() => {
    if (!orgId) return;
    let cancelled = false;

    async function load() {
      setLoading(true);
      try {
        const [orgRes, tagsRes, managedRes] = await Promise.all([
          staffApi.get(`/orgs/${orgId}`) as Promise<OrgDetail>,
          staffApi.get(`/crm/${orgId}/tags`) as Promise<TagsResponse>,
          staffApi.get('/tags') as Promise<ManagedTagsResponse>,
        ]);
        if (cancelled) return;
        setOrg(orgRes);
        setScore(orgRes.activity_score);
        setTags(tagsRes.tags);
        setManagedTags(managedRes.tags);
      } catch {
        if (!cancelled) setError('Failed to load org profile.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();

    // Refresh score in background after initial load
    staffApi.post(`/crm/score/${orgId}`, {})
      .then((res: unknown) => {
        const r = res as { score?: number };
        if (!cancelled && typeof r.score === 'number') setScore(r.score);
      })
      .catch(() => {});

    return () => { cancelled = true; };
  }, [orgId]);

  if (loading) {
    return (
      <StaffLayout>
        <div className="max-w-3xl mx-auto pt-10 text-center text-gray-500">Loading…</div>
      </StaffLayout>
    );
  }

  if (error || !org) {
    return (
      <StaffLayout>
        <div className="max-w-3xl mx-auto pt-10 text-center text-red-400">{error || 'Org not found.'}</div>
      </StaffLayout>
    );
  }

  return (
    <StaffLayout>
      <Head><title>CRM — {org.org_name}</title></Head>
      <div className="max-w-3xl mx-auto space-y-8 pb-16">

        {/* Back link */}
        <div className="pt-4">
          <Link href={`/staff/orgs/${orgId}`} className="text-xs text-gray-500 hover:text-amber-400 transition-colors">
            ← Back to org detail
          </Link>
        </div>

        {/* Header */}
        <div className="flex items-start gap-4">
          {score !== null && <ActivityScoreRing score={score} size={72} />}
          <div className="flex-1 min-w-0">
            <h1 className="text-xl font-bold text-gray-100 truncate">{org.org_name}</h1>
            <p className="text-sm text-gray-500 truncate">{org.email}</p>
            <div className="flex items-center gap-2 mt-2 flex-wrap">
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${PLAN_BADGE[org.plan] ?? 'bg-gray-700 text-gray-300'}`}>
                {org.plan}
              </span>
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_BADGE[org.status] ?? 'bg-gray-700 text-gray-400'}`}>
                {org.status}
              </span>
            </div>
            {org.activity_score_updated_at && (
              <p className="text-xs text-gray-600 mt-1">
                Score last updated {new Date(org.activity_score_updated_at).toLocaleString()}
              </p>
            )}
          </div>
        </div>

        {/* Tags */}
        <div className="rounded-xl border border-gray-800 bg-gray-900 p-4 space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-gray-500">Tags</h2>
          <OrgTagsRow
            orgId={orgId}
            tags={tags}
            managedTags={managedTags}
            canManage={canManage}
            onTagAdded={tag => setTags(prev => [...prev, tag])}
            onTagRemoved={tagId => setTags(prev => prev.filter(t => t.id !== tagId))}
          />
        </div>

        {/* Timeline */}
        <div className="rounded-xl border border-gray-800 bg-gray-900 p-4 space-y-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-gray-500">Activity Timeline</h2>
          <OrgTimeline orgId={orgId} />
        </div>

      </div>
    </StaffLayout>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
cd volunteerflow/frontend && npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Manual test**

Navigate to `http://localhost:3000/staff/crm/<any-org-id>` while logged in as staff.  
Expected: profile page loads with header, tags row, timeline.

- [ ] **Step 4: Commit**

```bash
git add volunteerflow/frontend/src/pages/staff/crm/
git commit -m "feat(crm): add /staff/crm/[orgId] CRM org profile page"
```

---

## Task 13: Tag Settings Page

**Files:**
- Create: `frontend/src/pages/staff/settings/tags.tsx`

- [ ] **Step 1: Create the page**

```tsx
// frontend/src/pages/staff/settings/tags.tsx
import React, { useEffect, useState } from 'react';
import Head from 'next/head';
import { StaffLayout } from '@/components/staff/StaffLayout';
import { useStaffAuth } from '@/context/StaffAuthContext';
import { staffApi } from '@/lib/staffApi';

interface ManagedTag {
  id: string;
  name: string;
  color: string;
  assigned_count: number | string;
}

const PRESET_COLORS = ['#f59e0b', '#10b981', '#ef4444', '#6b7280', '#3b82f6', '#8b5cf6'];

export default function TagSettingsPage() {
  const { canDo } = useStaffAuth();
  const canManage = canDo('crm.manage');

  const [tags, setTags]         = useState<ManagedTag[]>([]);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState('');
  const [newName, setNewName]   = useState('');
  const [newColor, setNewColor] = useState(PRESET_COLORS[0]);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  useEffect(() => {
    let cancelled = false;
    staffApi.get('/tags')
      .then((res: unknown) => { if (!cancelled) setTags((res as { tags: ManagedTag[] }).tags); })
      .catch(() => { if (!cancelled) setError('Failed to load tags.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    setCreateError('');
    try {
      const res = await staffApi.post('/tags', { name: newName.trim(), color: newColor }) as { tag: ManagedTag };
      setTags(prev => [...prev, { ...res.tag, assigned_count: 0 }]);
      setNewName('');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to create tag.';
      setCreateError(msg);
    } finally {
      setCreating(false);
    }
  }

  async function handleDelete(tag: ManagedTag) {
    const count = parseInt(String(tag.assigned_count), 10);
    if (count > 0) {
      if (!window.confirm(`This tag is assigned to ${count} org(s). Deleting will remove it from all of them. Continue?`)) return;
    }
    try {
      await staffApi.delete(`/tags/${tag.id}`);
      setTags(prev => prev.filter(t => t.id !== tag.id));
    } catch {
      // show nothing — non-critical; tag stays in list
    }
  }

  return (
    <StaffLayout>
      <Head><title>Tag Settings — Staff</title></Head>
      <div className="max-w-2xl mx-auto space-y-8 py-8">
        <h1 className="text-lg font-bold text-gray-100">Manage Tags</h1>

        {error && <p className="text-sm text-red-400">{error}</p>}
        {loading && <p className="text-sm text-gray-500">Loading…</p>}

        {/* Tag table */}
        {!loading && (
          <div className="rounded-xl border border-gray-800 bg-gray-900 overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-800 text-xs text-gray-500 uppercase tracking-wider">
                  <th className="text-left px-4 py-3">Tag</th>
                  <th className="text-left px-4 py-3">Assigned to</th>
                  {canManage && <th className="px-4 py-3" />}
                </tr>
              </thead>
              <tbody>
                {tags.length === 0 && (
                  <tr>
                    <td colSpan={3} className="px-4 py-6 text-center text-gray-600 italic">
                      No tags yet. Create one below.
                    </td>
                  </tr>
                )}
                {tags.map(tag => (
                  <tr key={tag.id} className="border-b border-gray-800/50 last:border-0">
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-2">
                        <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: tag.color }} />
                        <span className="text-gray-200">{tag.name}</span>
                      </span>
                    </td>
                    <td className="px-4 py-3 text-gray-500">
                      {tag.assigned_count} org{parseInt(String(tag.assigned_count), 10) !== 1 ? 's' : ''}
                    </td>
                    {canManage && (
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => handleDelete(tag)}
                          className="text-xs text-gray-600 hover:text-red-400 transition-colors"
                        >
                          Delete
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Create form */}
        {canManage && (
          <div className="rounded-xl border border-gray-800 bg-gray-900 p-5 space-y-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-gray-500">New Tag</h2>
            <form onSubmit={handleCreate} className="flex flex-wrap items-end gap-3">
              <div className="flex-1 min-w-[180px]">
                <label className="text-xs text-gray-400 mb-1 block">Name</label>
                <input
                  type="text"
                  value={newName}
                  onChange={e => setNewName(e.target.value)}
                  placeholder="e.g. VIP, At Risk…"
                  maxLength={40}
                  className="w-full bg-gray-800 text-gray-100 placeholder-gray-600 rounded-lg px-3 py-2 text-sm border border-gray-700 focus:ring-2 focus:ring-amber-500 outline-none"
                />
              </div>
              <div>
                <label className="text-xs text-gray-400 mb-1 block">Color</label>
                <div className="flex gap-1.5">
                  {PRESET_COLORS.map(c => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setNewColor(c)}
                      className={`w-6 h-6 rounded-full border-2 transition-all ${newColor === c ? 'border-white scale-110' : 'border-transparent'}`}
                      style={{ backgroundColor: c }}
                      aria-label={c}
                    />
                  ))}
                </div>
              </div>
              <button
                type="submit"
                disabled={creating || !newName.trim()}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-600 disabled:bg-amber-800 text-gray-900 font-semibold text-sm rounded-lg transition-colors"
              >
                {creating ? 'Creating…' : 'Create'}
              </button>
            </form>
            {createError && <p className="text-xs text-red-400">{createError}</p>}
          </div>
        )}
      </div>
    </StaffLayout>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
cd volunteerflow/frontend && npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Manual test**

Navigate to `http://localhost:3000/staff/settings/tags`.  
Expected: tag list, color swatches, create form, delete button with confirmation for assigned tags.

- [ ] **Step 4: Commit**

```bash
git add volunteerflow/frontend/src/pages/staff/settings/tags.tsx
git commit -m "feat(crm): add /staff/settings/tags tag registry management page"
```

---

## Task 14: Enhance Org List with Score Column and Tag Filter

**Files:**
- Modify: `frontend/src/pages/staff/orgs/index.tsx`

- [ ] **Step 1: Read the current file**

Read `frontend/src/pages/staff/orgs/index.tsx` in full to understand the current table structure (columns, filter UI, `Org` type, and `OrgSearchTable` component if used).

- [ ] **Step 2: Check the OrgSearchTable component**

Read `frontend/src/components/staff/OrgSearchTable.tsx` to understand the `Org` type interface and how columns are rendered.

- [ ] **Step 3: Add `activity_score` to the `Org` type**

In `OrgSearchTable.tsx`, find the `Org` interface and add:

```ts
activity_score?: number;
```

- [ ] **Step 4: Add score column to OrgSearchTable**

In the table's column header row add after the existing last-login column header:

```tsx
<th
  scope="col"
  className="px-4 py-3 text-right cursor-pointer select-none hover:text-amber-400 transition-colors"
  // Note: onClick for sort is wired in the next step
>
  Score
</th>
```

And in the table row rendering, add a score cell:

```tsx
import { ActivityScoreRing } from '@/components/staff/ActivityScoreRing';

// In the <td> for score:
<td className="px-4 py-3 text-right">
  {typeof org.activity_score === 'number'
    ? <ActivityScoreRing score={org.activity_score} size={32} strokeWidth={4} />
    : <span className="text-gray-600">—</span>
  }
</td>
```

- [ ] **Step 5: Add tag filter and score sort to the orgs index page**

In `frontend/src/pages/staff/orgs/index.tsx`, add these state variables alongside existing filter state:

```tsx
const [tagFilter, setTagFilter] = useState<string>('all');
const [scoreSort, setScoreSort] = useState<'none' | 'asc' | 'desc'>('none');
```

Add a tag filter dropdown after the existing plan/status filter dropdowns:

```tsx
<select
  value={tagFilter}
  onChange={e => { setTagFilter(e.target.value); setPage(1); }}
  className="bg-gray-800 text-gray-300 border border-gray-700 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-amber-500"
>
  <option value="all">All tags</option>
  <option value="Hot Lead">Hot Lead</option>
  <option value="Trial Ending Soon">Trial Ending Soon</option>
  <option value="Inactive">Inactive</option>
  <option value="High Value">High Value</option>
</select>
```

Pass `tagFilter` as a query param to the API fetch (add to the URLSearchParams block):

```ts
if (tagFilter !== 'all') params.set('tag', tagFilter);
```

- [ ] **Step 6: Handle `tag` filter on the backend**

In `backend/src/staff/orgs.js`, in the `GET /` handler, add tag filter support after the existing `if (rep)` block:

```js
const { tag } = req.query;
if (tag) {
  // Auto-tag filter — rules are column-based, no join needed
  if (tag === 'Trial Ending Soon') {
    conditions.push(`u.status = 'trial' AND u.trial_end_date <= NOW() + INTERVAL '3 days' AND u.trial_end_date >= NOW()`);
  } else if (tag === 'Inactive') {
    conditions.push(`u.activity_score < 20 AND (u.last_login IS NULL OR u.last_login < NOW() - INTERVAL '14 days')`);
  } else if (tag === 'High Value') {
    conditions.push(`u.paid_status = true AND u.activity_score >= 70`);
  } else if (tag === 'Hot Lead') {
    conditions.push(`u.status = 'trial' AND u.activity_score >= 50`);
  }
}
```

Also add `activity_score` to the SELECT in that same query:

```sql
SELECT u.id, u.org_name, u.email, u.contact_name, u.plan, u.status,
       u.created_at, u.last_login, u.activity_score
```

- [ ] **Step 7: Verify TypeScript compiles**

```bash
cd volunteerflow/frontend && npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 8: Manual test**

1. Open `/staff/orgs` — score column should appear in the table.
2. Select "Hot Lead" from the tag filter — list should filter to trial orgs with score ≥ 50.

- [ ] **Step 9: Commit**

```bash
git add volunteerflow/frontend/src/pages/staff/orgs/index.tsx \
        volunteerflow/frontend/src/components/staff/OrgSearchTable.tsx \
        volunteerflow/backend/src/staff/orgs.js
git commit -m "feat(crm): add activity score column and auto-tag filter to org list"
```

---

## Task 15: Add CRM Profile Link to Org Detail Page

**Files:**
- Modify: `frontend/src/pages/staff/orgs/[id].tsx`

- [ ] **Step 1: Read the current file**

Read `frontend/src/pages/staff/orgs/[id].tsx` in full to find the page header area (org name, actions row).

- [ ] **Step 2: Add the CRM Profile button**

In the org detail page header (near the existing action buttons), add:

```tsx
import Link from 'next/link';

// In the actions row, add alongside existing buttons:
<Link
  href={`/staff/crm/${orgId}`}
  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-700 text-xs text-gray-300 hover:border-amber-500 hover:text-amber-400 transition-colors"
>
  View CRM Profile →
</Link>
```

- [ ] **Step 3: Verify TypeScript compiles**

```bash
cd volunteerflow/frontend && npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 4: Manual test**

Navigate to any `/staff/orgs/<id>` — "View CRM Profile →" button should appear and link to `/staff/crm/<id>`.

- [ ] **Step 5: Commit**

```bash
git add volunteerflow/frontend/src/pages/staff/orgs/[id].tsx
git commit -m "feat(crm): add 'View CRM Profile' link on org detail page"
```

---

## Self-Review Checklist

After completing all tasks, verify:

- [ ] All 5 score factors query the correct tables (`volunteers`, `events`, `applications + events join`, `users.last_login`, `volunteer_hours_log`) using `org_id`
- [ ] `schema_v3.sql` has been applied to the database
- [ ] Cron log line appears at server startup: `[cron] Scheduled: nightly activity score refresh at 02:00`
- [ ] `/staff/settings/tags` is linked from the staff navigation (add a nav link if the `StaffLayout` sidebar has a Settings section)
- [ ] Score ring shows correct color: green ≥70, amber 40–69, red <40
- [ ] Auto-tags cannot be removed (no ✕ button on auto-tagged items)
- [ ] Managed tag deletion shows org count warning when assigned_count > 0
- [ ] All backend routes return 401 when accessed without a valid staff token
- [ ] `npx tsc --noEmit` passes with zero errors
- [ ] `npm test` in `volunteerflow/backend` passes all tests

---

## Implementation Order

Tasks have these dependencies — implement in order:

```
Task 1 (DB) → Task 3 (score) → Task 4 (auto-tags) → Task 6 (crm routes)
Task 2 (node-cron) → Task 7 (cron job)
Task 5 (tags routes) → Task 6
Task 8 (mount) depends on Task 5, 6, 7
Tasks 9–11 (components) are independent of each other
Task 12 (profile page) depends on Tasks 9–11
Task 13 (settings page) independent
Tasks 14–15 depend on Task 9 (ActivityScoreRing used in list)
```
