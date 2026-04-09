# Sub-project D: PDF Reports — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add two server-side PDFKit report endpoints (metrics summary + org profile) and "Download PDF" buttons to the metrics and org-detail pages.

**Architecture:** Single Express router (`reports.js`) mounted at `/api/staff/reports`. The metrics endpoint reuses `queryMetrics` from `metrics.js`. The org endpoint runs 6 queries in `Promise.all`. Both stream a PDFKit document directly to `res` — no buffering. Frontend uses `<a target="_blank">` tags; no fetch code needed.

**Tech Stack:** Node.js/Express (CommonJS), PDFKit, Jest + supertest (existing), Next.js Pages Router + TypeScript

---

## File Map

| Path | Action | Purpose |
|------|---------|---------|
| `volunteerflow/backend/src/staff/reports.js` | Create | PDFKit router — both endpoints + shared helpers |
| `volunteerflow/backend/src/__tests__/reports.test.js` | Create | 7 tests for headers, status codes |
| `volunteerflow/backend/package.json` | Modify | Add `pdfkit` dependency |
| `volunteerflow/backend/src/staff/index.js` | Modify | Mount `/reports` router |
| `volunteerflow/frontend/src/pages/staff/metrics.tsx` | Modify | Add Download PDF `<a>` button |
| `volunteerflow/frontend/src/pages/staff/orgs/[id].tsx` | Modify | Add Download PDF `<a>` button |

---

## Background: codebase patterns

- All staff routers are factory functions: `module.exports = function createXRouter(pool) { ... }` returning an Express Router.
- Auth middleware: `requireStaffAuth(pool)` → attaches `req.staff = { staffId, permissions: string[] }`. `requirePermission(perm, pool)` → checks `req.staff.permissions.includes(perm)`, returns 403 if missing.
- `metrics.js` exports: default `createMetricsRouter`, named `queryMetrics`, named `VALID_RANGES`.
- Tests live in `volunteerflow/backend/src/__tests__/*.test.js`. Run with `npm test` from `volunteerflow/backend/`. To run one file: `npm test -- --testPathPattern=reports`.

---

## Task 1: Install pdfkit

**Files:**
- Modify: `volunteerflow/backend/package.json`

- [ ] **Step 1: Install pdfkit**

```bash
cd volunteerflow/backend
npm install pdfkit
```

- [ ] **Step 2: Verify package.json updated**

Open `volunteerflow/backend/package.json` and confirm `"pdfkit"` appears in `"dependencies"`.

- [ ] **Step 3: Commit**

```bash
cd volunteerflow/backend
git add package.json package-lock.json
git commit -m "chore: install pdfkit for PDF report generation"
```

---

## Task 2: Write failing tests

**Files:**
- Create: `volunteerflow/backend/src/__tests__/reports.test.js`

- [ ] **Step 1: Create the test file**

Create `volunteerflow/backend/src/__tests__/reports.test.js` with the full content below.

The mock strategy:
- `jest.mock('../staff/metrics', ...)` — replaces `queryMetrics` with a jest.fn returning fixed data; `VALID_RANGES` stays `['30d', '90d', '12m']`.
- `jest.mock('../staff/middleware', ...)` — replaces both auth middlewares. `requireStaffAuth` reads an optional `x-test-perms` request header to allow 403 tests without recreating the app. When the header is absent, it grants `['metrics.view', 'orgs.view']`. `requirePermission` does a real `includes` check against `req.staff.permissions`.
- A single `mockPool` is shared. `mockPool.query.mockReset()` in `beforeEach` clears all once-values between tests.

```js
'use strict';

// ── Module mocks (hoisted before any require) ─────────────────────────────────

jest.mock('../staff/metrics', () => ({
  queryMetrics: jest.fn().mockResolvedValue({
    range: '30d',
    snapshot: {
      total_active: 10, total_trials: 3, new_signups: 5,
      churned: 1, mrr_cents: 48500, avg_activity_score: 65,
    },
    series: { signups: [], mrr_trend: [], plan_distribution: [] },
    org_health: { active: 10, trial: 3, suspended: 1, cancelled: 2 },
  }),
  VALID_RANGES: ['30d', '90d', '12m'],
}));

jest.mock('../staff/middleware', () => ({
  // requireStaffAuth: reads x-test-perms header to control permissions in tests.
  // If header is absent → grants both permissions. If header is '' → grants none.
  requireStaffAuth: jest.fn(() => (req, res, next) => {
    const permsHeader = req.headers['x-test-perms'];
    req.staff = {
      staffId: 'su_1',
      permissions: permsHeader !== undefined
        ? permsHeader.split(',').filter(Boolean)
        : ['metrics.view', 'orgs.view'],
    };
    next();
  }),
  requirePermission: jest.fn((perm) => (req, res, next) => {
    if (!req.staff?.permissions?.includes(perm)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    next();
  }),
}));

// ── Imports (after mocks) ─────────────────────────────────────────────────────

const request = require('supertest');
const express = require('express');
const createReportsRouter = require('../staff/reports');

// ── Shared mock pool ──────────────────────────────────────────────────────────

const mockPool = { query: jest.fn() };

// ── Express app (created once; pool mock is configured per-test) ──────────────

const app = express();
app.use(express.json());
app.use('/', createReportsRouter(mockPool));

// ── Helpers ───────────────────────────────────────────────────────────────────

// Minimal valid org row returned by SELECT * FROM users WHERE id = $1
const ORG_ROW = {
  id: 'org_1',
  name: 'Test Org',
  email: 'test@org.com',
  contact_name: 'Jane Doe',
  plan: 'grow',
  status: 'active',
  created_at: '2025-01-01T00:00:00Z',
  last_login_at: null,
  activity_score: 80,
};

// Set up the 6 pool.query responses for a successful org report.
// Promise.all calls them in this order: users, invoices, org_notes,
// staff_alerts, support_tickets, org_onboarding_progress.
function setupOrgPool() {
  mockPool.query
    .mockResolvedValueOnce({ rows: [ORG_ROW] })
    .mockResolvedValueOnce({ rows: [] })
    .mockResolvedValueOnce({ rows: [] })
    .mockResolvedValueOnce({ rows: [] })
    .mockResolvedValueOnce({ rows: [] })
    .mockResolvedValueOnce({ rows: [{ completed_steps: 2, total_steps: 5 }] });
}

// ── Reset between tests ───────────────────────────────────────────────────────

beforeEach(() => {
  mockPool.query.mockReset();
});

// ── Metrics PDF ───────────────────────────────────────────────────────────────

describe('GET /metrics', () => {
  it('returns 200, content-type application/pdf, and content-disposition with metrics-report for range 30d', async () => {
    const res = await request(app).get('/metrics?range=30d');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/application\/pdf/);
    expect(res.headers['content-disposition']).toMatch(/metrics-report/);
  });

  it('returns 400 for an invalid range', async () => {
    const res = await request(app).get('/metrics?range=bad');
    expect(res.status).toBe(400);
  });

  it('returns 403 when metrics.view permission is absent', async () => {
    const res = await request(app)
      .get('/metrics?range=30d')
      .set('x-test-perms', '');
    expect(res.status).toBe(403);
  });
});

// ── Org PDF ───────────────────────────────────────────────────────────────────

describe('GET /org/:id', () => {
  it('returns 200, content-type application/pdf, and content-disposition with org-report for a valid org', async () => {
    setupOrgPool();
    const res = await request(app).get('/org/org_1');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/application\/pdf/);
    expect(res.headers['content-disposition']).toMatch(/org-report/);
  });

  it('returns 404 for an unknown org id', async () => {
    // All 6 parallel queries return empty; the users lookup returns no rows → 404.
    mockPool.query.mockResolvedValue({ rows: [] });
    const res = await request(app).get('/org/unknown_id');
    expect(res.status).toBe(404);
  });

  it('returns 403 when orgs.view permission is absent', async () => {
    const res = await request(app)
      .get('/org/org_1')
      .set('x-test-perms', '');
    expect(res.status).toBe(403);
  });

  it('returns 500 on a DB error', async () => {
    mockPool.query.mockRejectedValue(new Error('DB down'));
    const res = await request(app).get('/org/org_1');
    expect(res.status).toBe(500);
    expect(res.body.error).toBe('Internal server error');
  });
});
```

- [ ] **Step 2: Run the tests and confirm they fail**

```bash
cd volunteerflow/backend
npm test -- --testPathPattern=reports
```

Expected: all 7 tests fail with `Cannot find module '../staff/reports'`. That confirms the test file is wired up correctly.

- [ ] **Step 3: Commit**

```bash
git add volunteerflow/backend/src/__tests__/reports.test.js
git commit -m "test: add 7 failing tests for PDF reports endpoints"
```

---

## Task 3: Implement metrics PDF endpoint

**Files:**
- Create: `volunteerflow/backend/src/staff/reports.js`

This task implements the complete `reports.js` file including all shared helpers and the metrics endpoint. The org endpoint is added in Task 4.

- [ ] **Step 1: Create `volunteerflow/backend/src/staff/reports.js`**

```js
'use strict';

const express = require('express');
const PDFDocument = require('pdfkit');
const { requireStaffAuth, requirePermission } = require('./middleware');
const { queryMetrics, VALID_RANGES } = require('./metrics');

// ── PDF helpers (module-private) ──────────────────────────────────────────────

/**
 * Format an ISO date string as "Apr 9, 2026".
 * Returns '—' for falsy input.
 */
function fmtDate(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric',
    });
  } catch {
    return String(iso);
  }
}

/**
 * Format cents as "$4,850". currency param is accepted but unused
 * (always USD formatting for now).
 */
function fmtMoney(cents) {
  return '$' + (cents / 100).toLocaleString('en-US', { maximumFractionDigits: 0 });
}

/**
 * Write a page header line: "VolunteerFlow Staff Report" left + pageLabel right.
 * Uses natural doc flow; call at the start of each page.
 */
function addPageHeader(doc, pageLabel) {
  doc
    .font('Helvetica')
    .fontSize(9)
    .fillColor('#9ca3af')
    .text('VolunteerFlow Staff Report', { continued: true })
    .text(pageLabel, { align: 'right' })
    .moveDown(1);
}

/**
 * Write an amber section heading in Helvetica-Bold 13pt.
 */
function addSectionHeading(doc, title) {
  doc
    .font('Helvetica-Bold')
    .fontSize(13)
    .fillColor('#f59e0b')
    .text(title)
    .moveDown(0.4);
}

/**
 * Write a simple text-based table with fixed column widths.
 *
 * Uses explicit x/y positioning with lineBreak:false so columns stay aligned.
 * doc.y is advanced manually by ROW_H points per row — PDFKit does not
 * auto-paginate within this function, which is acceptable given LIMIT 10
 * on all data queries (max ~180px per 10-row section on an A4 page).
 */
function addTable(doc, headers, rows) {
  const MARGIN = 50;
  const ROW_H = 18; // points per row
  const colCount = headers.length;
  const colWidth = (doc.page.width - MARGIN * 2) / colCount;

  function writeRow(cells, bold) {
    const y = doc.y;
    doc
      .font(bold ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(10)
      .fillColor(bold ? '#374151' : '#111827');
    cells.forEach((cell, i) => {
      doc.text(String(cell ?? '—'), MARGIN + i * colWidth, y, {
        width: colWidth,
        lineBreak: false,
      });
    });
    doc.y = y + ROW_H;
  }

  writeRow(headers, true);
  rows.forEach(row => writeRow(row, false));
  doc.moveDown(0.5);
}

// ── Router ────────────────────────────────────────────────────────────────────

module.exports = function createReportsRouter(pool) {
  const router = express.Router();
  const auth = requireStaffAuth(pool);

  // GET /api/staff/reports/metrics?range=30d|90d|12m
  router.get('/metrics', auth, requirePermission('metrics.view', pool), async (req, res) => {
    const range = req.query.range || '30d';
    if (!VALID_RANGES.includes(range)) {
      return res.status(400).json({ error: 'Invalid range. Must be one of: 30d, 90d, 12m' });
    }

    let data;
    try {
      data = await queryMetrics(pool, range);
    } catch (err) {
      console.error('[reports/metrics] query error:', err.message);
      return res.status(500).json({ error: 'Internal server error' });
    }

    const RANGE_LABEL = { '30d': '30 Days', '90d': '90 Days', '12m': '12 Months' };
    const today = new Date().toISOString().slice(0, 10);
    const filename = `metrics-report-${range}-${today}.pdf`;

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

    const doc = new PDFDocument({ size: 'A4', margins: { top: 50, bottom: 50, left: 50, right: 50 } });
    doc.pipe(res);

    // Page header — first page manually; subsequent pages via event
    let pageNum = 1;
    addPageHeader(doc, `Page ${pageNum}`);
    doc.on('pageAdded', () => {
      pageNum++;
      addPageHeader(doc, `Page ${pageNum}`);
    });

    // Title block
    doc.font('Helvetica-Bold').fontSize(22).fillColor('#111827')
      .text('Metrics Report')
      .moveDown(0.3);
    doc.font('Helvetica').fontSize(11).fillColor('#6b7280')
      .text(`Range: ${RANGE_LABEL[range]} | Generated: ${fmtDate(new Date().toISOString())}`)
      .moveDown(1);

    // Key Performance Indicators
    addSectionHeading(doc, 'Key Performance Indicators');
    addTable(doc, ['Metric', 'Value'], [
      ['Active Orgs',            String(data.snapshot.total_active)],
      ['Active Trials',          String(data.snapshot.total_trials)],
      [`New Signups (${range})`, String(data.snapshot.new_signups)],
      [`Churned (${range})`,     String(data.snapshot.churned)],
      ['MRR (this month)',       fmtMoney(data.snapshot.mrr_cents)],
      ['Avg Activity Score',     String(data.snapshot.avg_activity_score)],
    ]);

    // Org Health Snapshot
    addSectionHeading(doc, 'Org Health Snapshot');
    addTable(doc, ['Active', 'Trial', 'Suspended', 'Cancelled'], [
      [
        String(data.org_health.active),
        String(data.org_health.trial),
        String(data.org_health.suspended),
        String(data.org_health.cancelled),
      ],
    ]);

    // Signups over time
    addSectionHeading(doc, 'Signups over Time');
    if (data.series.signups.length === 0) {
      doc.font('Helvetica').fontSize(10).fillColor('#6b7280').text('No data').moveDown(0.5);
    } else {
      addTable(doc, ['Period', 'Signups'],
        data.series.signups.map(s => [s.period, String(s.value)]));
    }

    // MRR Trend
    addSectionHeading(doc, 'MRR Trend');
    if (data.series.mrr_trend.length === 0) {
      doc.font('Helvetica').fontSize(10).fillColor('#6b7280').text('No data').moveDown(0.5);
    } else {
      addTable(doc, ['Period', 'MRR ($)'],
        data.series.mrr_trend.map(m => [m.period, fmtMoney(m.value)]));
    }

    // Plan Distribution
    addSectionHeading(doc, 'Plan Distribution');
    if (data.series.plan_distribution.length === 0) {
      doc.font('Helvetica').fontSize(10).fillColor('#6b7280').text('No data').moveDown(0.5);
    } else {
      addTable(doc, ['Period', 'Discover', 'Grow'],
        data.series.plan_distribution.map(p => [p.period, String(p.discover), String(p.grow)]));
    }

    doc.end();
  });

  return router;
};
```

- [ ] **Step 2: Run the tests — expect tests 1–3 to pass, tests 4–7 to fail**

```bash
cd volunteerflow/backend
npm test -- --testPathPattern=reports
```

Expected output: 3 passed, 4 failed. The failing tests should say something like `Cannot GET /org/org_1` (route not found → 404 won't be our 404, or no match).

If all 7 fail, read the error — likely a syntax error in reports.js. Fix before continuing.

- [ ] **Step 3: Commit**

```bash
git add volunteerflow/backend/src/staff/reports.js
git commit -m "feat: implement metrics PDF endpoint in reports router"
```

---

## Task 4: Implement org PDF endpoint

**Files:**
- Modify: `volunteerflow/backend/src/staff/reports.js`

Add the org endpoint to `reports.js` before the `return router;` line.

- [ ] **Step 1: Add the org endpoint**

In `volunteerflow/backend/src/staff/reports.js`, find the line:

```js
  return router;
};
```

Replace it with:

```js
  // GET /api/staff/reports/org/:id
  router.get('/org/:id', auth, requirePermission('orgs.view', pool), async (req, res) => {
    const { id } = req.params;

    let orgResult, invoicesResult, notesResult, alertsResult, ticketsResult, onboardingResult;
    try {
      [orgResult, invoicesResult, notesResult, alertsResult, ticketsResult, onboardingResult] =
        await Promise.all([
          pool.query('SELECT * FROM users WHERE id = $1', [id]),
          pool.query(
            'SELECT amount_cents, currency, created_at, provider FROM invoices WHERE user_id = $1 AND status = $2 ORDER BY created_at DESC LIMIT 10',
            [id, 'paid']
          ),
          pool.query(
            `SELECT n.content, n.is_important, n.created_at, su.full_name AS author
             FROM org_notes n LEFT JOIN staff_users su ON su.id = n.created_by
             WHERE n.org_id = $1 AND n.is_deleted = false ORDER BY n.created_at DESC LIMIT 10`,
            [id]
          ),
          pool.query(
            'SELECT type, message, created_at, read_at FROM staff_alerts WHERE org_id = $1 ORDER BY created_at DESC LIMIT 10',
            [id]
          ),
          pool.query(
            'SELECT subject, status, priority, created_at FROM support_tickets WHERE org_id = $1 ORDER BY created_at DESC LIMIT 10',
            [id]
          ),
          pool.query(
            `SELECT COUNT(*) FILTER (WHERE completed = true)::int AS completed_steps,
                    COUNT(*)::int AS total_steps
             FROM org_onboarding_progress WHERE org_id = $1`,
            [id]
          ),
        ]);
    } catch (err) {
      console.error('[reports/org] query error:', err.message);
      return res.status(500).json({ error: 'Internal server error' });
    }

    const org = orgResult.rows[0];
    if (!org) return res.status(404).json({ error: 'Org not found' });

    const onb = onboardingResult.rows[0] || { completed_steps: 0, total_steps: 0 };
    const onboardingPct = onb.total_steps === 0
      ? 0
      : Math.round((onb.completed_steps / onb.total_steps) * 100);

    const today = new Date().toISOString().slice(0, 10);
    const orgName = org.name || org.org_name || id;
    const filename = `org-report-${id}-${today}.pdf`;

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

    const doc = new PDFDocument({ size: 'A4', margins: { top: 50, bottom: 50, left: 50, right: 50 } });
    doc.pipe(res);

    let pageNum = 1;
    addPageHeader(doc, `Page ${pageNum}`);
    doc.on('pageAdded', () => {
      pageNum++;
      addPageHeader(doc, `Page ${pageNum}`);
    });

    // Title block
    doc.font('Helvetica-Bold').fontSize(22).fillColor('#111827')
      .text(`Org Report — ${orgName}`)
      .moveDown(0.3);
    doc.font('Helvetica').fontSize(11).fillColor('#6b7280')
      .text(`Generated: ${fmtDate(new Date().toISOString())}`)
      .moveDown(1);

    // Basic Information
    addSectionHeading(doc, 'Basic Information');
    addTable(doc, ['Field', 'Value'], [
      ['Plan',           org.plan           || '—'],
      ['Status',         org.status         || '—'],
      ['Contact Email',  org.email          || '—'],
      ['Contact Name',   org.name || org.contact_name || '—'],
      ['Created',        fmtDate(org.created_at)],
      ['Last Login',     org.last_login_at ? fmtDate(org.last_login_at) : 'Never'],
      ['Activity Score', `${org.activity_score ?? 0} / 100`],
      ['Onboarding',     `${onboardingPct}% complete`],
    ]);

    // Billing History
    addSectionHeading(doc, 'Billing History');
    if (invoicesResult.rows.length === 0) {
      doc.font('Helvetica').fontSize(10).fillColor('#6b7280').text('No billing history').moveDown(0.5);
    } else {
      addTable(doc, ['Date', 'Provider', 'Amount'],
        invoicesResult.rows.map(inv => [
          fmtDate(inv.created_at),
          inv.provider || '—',
          fmtMoney(inv.amount_cents),
        ])
      );
    }

    // Recent Staff Notes
    addSectionHeading(doc, 'Recent Staff Notes');
    if (notesResult.rows.length === 0) {
      doc.font('Helvetica').fontSize(10).fillColor('#6b7280').text('No notes').moveDown(0.5);
    } else {
      notesResult.rows.forEach(note => {
        const parts = [fmtDate(note.created_at), note.author || 'Unknown'];
        if (note.is_important) parts.push('[IMPORTANT]');
        const prefix = parts.join(' · ');
        const content = (note.content || '').slice(0, 300);
        doc.font('Helvetica-Bold').fontSize(10).fillColor('#374151').text(prefix);
        doc.font('Helvetica').fontSize(10).fillColor('#111827').text(content).moveDown(0.5);
      });
    }

    // Recent Alerts
    addSectionHeading(doc, 'Recent Alerts');
    if (alertsResult.rows.length === 0) {
      doc.font('Helvetica').fontSize(10).fillColor('#6b7280').text('No alerts').moveDown(0.5);
    } else {
      addTable(doc, ['Date', 'Type', 'Message', 'Status'],
        alertsResult.rows.map(a => [
          fmtDate(a.created_at),
          a.type || '—',
          (a.message || '').slice(0, 80),
          a.read_at ? 'Read' : 'Unread',
        ])
      );
    }

    // Support Tickets
    addSectionHeading(doc, 'Support Tickets');
    if (ticketsResult.rows.length === 0) {
      doc.font('Helvetica').fontSize(10).fillColor('#6b7280').text('No tickets').moveDown(0.5);
    } else {
      addTable(doc, ['Date', 'Subject', 'Priority', 'Status'],
        ticketsResult.rows.map(t => [
          fmtDate(t.created_at),
          (t.subject || '').slice(0, 60),
          t.priority || '—',
          t.status   || '—',
        ])
      );
    }

    doc.end();
  });

  return router;
};
```

- [ ] **Step 2: Run the full test suite — all 7 tests must pass**

```bash
cd volunteerflow/backend
npm test -- --testPathPattern=reports
```

Expected: 7 passed, 0 failed. If any tests fail, read the error and fix before continuing.

- [ ] **Step 3: Run the full backend test suite to check for regressions**

```bash
cd volunteerflow/backend
npm test
```

Expected: all existing tests still pass (no regressions).

- [ ] **Step 4: Commit**

```bash
git add volunteerflow/backend/src/staff/reports.js
git commit -m "feat: implement org PDF endpoint — completes reports router"
```

---

## Task 5: Mount reports router

**Files:**
- Modify: `volunteerflow/backend/src/staff/index.js`

Current content of `index.js` (lines 1–25):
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
  router.use('/metrics',         require('./metrics')(pool));
  return router;
};
```

- [ ] **Step 1: Add the reports router mount**

In `volunteerflow/backend/src/staff/index.js`, find:

```js
  router.use('/metrics',         require('./metrics')(pool));
  return router;
```

Replace with:

```js
  router.use('/metrics',         require('./metrics')(pool));
  router.use('/reports',         require('./reports')(pool));
  return router;
```

- [ ] **Step 2: Run the full backend test suite**

```bash
cd volunteerflow/backend
npm test
```

Expected: all tests pass. The new reports tests should still be among them.

- [ ] **Step 3: Commit**

```bash
git add volunteerflow/backend/src/staff/index.js
git commit -m "feat: mount reports router at /api/staff/reports"
```

---

## Task 6: Add frontend Download PDF buttons

**Files:**
- Modify: `volunteerflow/frontend/src/pages/staff/metrics.tsx`
- Modify: `volunteerflow/frontend/src/pages/staff/orgs/[id].tsx`

### 6a — metrics.tsx

The header row is at lines 114–126:
```tsx
        {/* Header */}
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-xl font-bold text-gray-100">Metrics</h1>
          <select
            value={range}
            onChange={e => setRange(e.target.value as Range)}
            className="bg-gray-800 text-gray-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-amber-500 border border-gray-700"
          >
            {(Object.keys(RANGE_LABELS) as Range[]).map(r => (
              <option key={r} value={r}>{RANGE_LABELS[r]}</option>
            ))}
          </select>
        </div>
```

- [ ] **Step 1: Add the Download PDF button to metrics.tsx**

Find:

```tsx
          <select
            value={range}
            onChange={e => setRange(e.target.value as Range)}
            className="bg-gray-800 text-gray-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-amber-500 border border-gray-700"
          >
            {(Object.keys(RANGE_LABELS) as Range[]).map(r => (
              <option key={r} value={r}>{RANGE_LABELS[r]}</option>
            ))}
          </select>
```

Replace with:

```tsx
          <div className="flex items-center gap-2">
            <select
              value={range}
              onChange={e => setRange(e.target.value as Range)}
              className="bg-gray-800 text-gray-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-amber-500 border border-gray-700"
            >
              {(Object.keys(RANGE_LABELS) as Range[]).map(r => (
                <option key={r} value={r}>{RANGE_LABELS[r]}</option>
              ))}
            </select>
            <a
              href={`/api/staff/reports/metrics?range=${range}`}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-300 text-sm px-4 py-2 transition-colors border border-gray-700 whitespace-nowrap"
            >
              Download PDF
            </a>
          </div>
```

### 6b — orgs/[id].tsx

The actions area is at lines 983–1009. The `{/* Right — actions */}` div contains a `<div className="flex items-center gap-2 flex-wrap">` with "View CRM Profile →", "Enter Support View", and "Edit Org" buttons.

- [ ] **Step 2: Add the Download PDF button to orgs/[id].tsx**

Find:

```tsx
              <div className="flex items-center gap-2 flex-wrap">
                <Link
                  href={`/staff/crm/${id}`}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-700 text-xs text-gray-300 hover:border-amber-500 hover:text-amber-400 transition-colors"
                >
                  View CRM Profile →
                </Link>
```

Replace with:

```tsx
              <div className="flex items-center gap-2 flex-wrap">
                <a
                  href={`/api/staff/reports/org/${id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-300 text-sm px-4 py-2 transition-colors border border-gray-700 whitespace-nowrap"
                >
                  Download PDF
                </a>
                <Link
                  href={`/staff/crm/${id}`}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-700 text-xs text-gray-300 hover:border-amber-500 hover:text-amber-400 transition-colors"
                >
                  View CRM Profile →
                </Link>
```

- [ ] **Step 3: Verify TypeScript compiles**

```bash
cd volunteerflow/frontend
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add volunteerflow/frontend/src/pages/staff/metrics.tsx
git add volunteerflow/frontend/src/pages/staff/orgs/[id].tsx
git commit -m "feat: add Download PDF buttons to metrics and org detail pages"
```

---

## Self-review checklist (for implementer)

Before calling the work done, verify:

- [ ] `npm test` (backend) passes with 0 failures including the 7 new reports tests
- [ ] `npx tsc --noEmit` (frontend) passes with 0 errors
- [ ] `Content-Disposition` filename for metrics includes the range and today's date: `metrics-report-30d-2026-04-09.pdf`
- [ ] `Content-Disposition` filename for org includes the org id and today's date: `org-report-<id>-2026-04-09.pdf`
- [ ] 404 is returned when org id doesn't exist (not 500)
- [ ] 400 is returned for bad range (not 500)
- [ ] `doc.end()` is called in both endpoints (otherwise the response never completes)
