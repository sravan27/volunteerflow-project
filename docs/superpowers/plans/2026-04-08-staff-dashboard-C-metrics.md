# Staff Dashboard Sub-project C: Metrics Page — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a `/staff/metrics` page with snapshot KPI cards and trend charts powered by a single backend endpoint, with a user-selectable time range (30d / 90d / 12m).

**Architecture:** A new Express router (`staff/metrics.js`) exposes one endpoint that runs a single CTE-based SQL query against existing `users` and `invoices` tables — no new DB tables. The frontend page (`pages/staff/metrics.tsx`) fetches on mount and on range change, rendering snapshot cards and four Recharts charts via a shared `MetricsCharts.tsx` component file.

**Tech Stack:** Express.js (Node, CommonJS), PostgreSQL (`pg` Pool), Next.js 14 Pages Router, TypeScript, Tailwind CSS, Recharts ^2.15.4 (already installed)

---

## Codebase context for all tasks

- Backend factory pattern: `module.exports = function createXRouter(pool) { const router = require('express').Router(); ... return router; }`
- Auth middleware: `const { requireStaffAuth, requirePermission } = require('./middleware')` — used as `router.get('/', requireStaffAuth(pool), requirePermission('metrics.view', pool), handler)`
- `users` table: org owners identified by `id = org_id`. Team members have `org_id != id`. Always filter `WHERE id = org_id` when counting organisations.
- `invoices` table: `amount_cents INTEGER`, `status TEXT` (filter to `'paid'`), `provider TEXT` (values: `'stripe'`, `'paypal'` — include BOTH)
- `users.plan_updated_at`: updated when plan/status changes — use for churn detection
- Frontend `staffApi.get(path)` returns `Promise<unknown>` — always runtime-narrow before using fields
- Recharts is at `recharts` — use named imports: `import { LineChart, ... } from 'recharts'`
- No `'use client'` directive — this is Pages Router
- Test pattern: `jest.fn().mockResolvedValue({ rows: [...] })` for pool mock (see `src/__tests__/alertService.test.js`)

---

## Task 1: Permission foundation — schema_v5.sql + staffPermissions.ts

**Files:**
- Create: `volunteerflow/backend/src/staff/schema_v5.sql`
- Modify: `volunteerflow/frontend/src/lib/staffPermissions.ts`

- [ ] **Step 1: Create schema_v5.sql**

```sql
-- volunteerflow/backend/src/staff/schema_v5.sql
-- Run once. Safe to re-run (idempotent JSONB merge).

-- metrics.view: access to /staff/metrics page (Owner, Super Admin, Admin only)
UPDATE staff_roles
  SET permissions = permissions || '{"metrics.view": true}'::jsonb
  WHERE id IN ('role_owner', 'role_super_admin', 'role_admin');
```

- [ ] **Step 2: Add METRICS_VIEW to staffPermissions.ts**

Open `volunteerflow/frontend/src/lib/staffPermissions.ts`. The file ends with:
```ts
  CRM_VIEW:               'crm.view',
  CRM_MANAGE:             'crm.manage',
  ALERTS_VIEW:            'alerts.view',
  ALERTS_MANAGE:          'alerts.manage',
} as const;
```

Add `METRICS_VIEW` before the closing brace:
```ts
  CRM_VIEW:               'crm.view',
  CRM_MANAGE:             'crm.manage',
  ALERTS_VIEW:            'alerts.view',
  ALERTS_MANAGE:          'alerts.manage',
  METRICS_VIEW:           'metrics.view',
} as const;
```

- [ ] **Step 3: Commit**

```bash
git add volunteerflow/backend/src/staff/schema_v5.sql
git add volunteerflow/frontend/src/lib/staffPermissions.ts
git commit -m "feat: add metrics.view permission (schema_v5 + staffPermissions)"
```

---

## Task 2: Write failing tests for queryMetrics

**Files:**
- Create: `volunteerflow/backend/src/__tests__/staffMetrics.test.js`

- [ ] **Step 1: Write the failing tests**

Create `volunteerflow/backend/src/__tests__/staffMetrics.test.js`:

```js
'use strict';

// queryMetrics is exported as a named property on the router factory function
const { queryMetrics, VALID_RANGES } = require('../staff/metrics');

// ── mock factory ─────────────────────────────────────────────────────────────

function makeRow(overrides = {}) {
  return {
    total_active:       10,
    total_trials:       3,
    new_signups:        5,
    churned:            1,
    mrr_cents:          48500,
    avg_activity_score: 65,
    org_health: [
      { status: 'active',    n: 10 },
      { status: 'trial',     n: 3  },
      { status: 'suspended', n: 1  },
      { status: 'cancelled', n: 2  },
    ],
    signups_series:  [{ period: '2026-03-10', value: 2 }, { period: '2026-03-11', value: 3 }],
    mrr_series:      [{ period: '2026-03-10', value: 24000 }, { period: '2026-03-11', value: 24500 }],
    plan_series:     [{ period: '2026-03-10', discover: 7, grow: 3 }],
    ...overrides,
  };
}

function makePool(row = makeRow()) {
  return { query: jest.fn().mockResolvedValue({ rows: [row] }) };
}

// ── VALID_RANGES ──────────────────────────────────────────────────────────────

describe('VALID_RANGES', () => {
  it('contains 30d, 90d, 12m', () => {
    expect(VALID_RANGES).toEqual(expect.arrayContaining(['30d', '90d', '12m']));
  });

  it('does not contain invalid values', () => {
    expect(VALID_RANGES).not.toContain('7d');
    expect(VALID_RANGES).not.toContain('bad');
  });
});

// ── queryMetrics ─────────────────────────────────────────────────────────────

describe('queryMetrics', () => {
  it('returns correct snapshot shape for range 30d', async () => {
    const pool = makePool();
    const result = await queryMetrics(pool, '30d');

    expect(result.range).toBe('30d');
    expect(result.snapshot).toEqual({
      total_active:       10,
      total_trials:       3,
      new_signups:        5,
      churned:            1,
      mrr_cents:          48500,
      avg_activity_score: 65,
    });
  });

  it('returns correct series shape for range 30d', async () => {
    const pool = makePool();
    const result = await queryMetrics(pool, '30d');

    expect(result.series.signups).toEqual([
      { period: '2026-03-10', value: 2 },
      { period: '2026-03-11', value: 3 },
    ]);
    expect(result.series.mrr_trend).toEqual([
      { period: '2026-03-10', value: 24000 },
      { period: '2026-03-11', value: 24500 },
    ]);
    expect(result.series.plan_distribution).toEqual([
      { period: '2026-03-10', discover: 7, grow: 3 },
    ]);
  });

  it('transforms org_health array into keyed object', async () => {
    const pool = makePool();
    const result = await queryMetrics(pool, '30d');

    expect(result.org_health).toEqual({
      active:    10,
      trial:     3,
      suspended: 1,
      cancelled: 2,
    });
  });

  it('defaults missing org_health statuses to 0', async () => {
    // row with only active in org_health
    const pool = makePool(makeRow({ org_health: [{ status: 'active', n: 5 }] }));
    const result = await queryMetrics(pool, '30d');

    expect(result.org_health).toEqual({
      active:    5,
      trial:     0,
      suspended: 0,
      cancelled: 0,
    });
  });

  it('uses day bucket SQL for range 30d', async () => {
    const pool = makePool();
    await queryMetrics(pool, '30d');

    const sql = pool.query.mock.calls[0][0];
    expect(sql).toMatch(/DATE_TRUNC\('day'/i);
    expect(sql).toMatch(/30 days/i);
  });

  it('uses week bucket SQL for range 90d', async () => {
    const pool = makePool();
    await queryMetrics(pool, '90d');

    const sql = pool.query.mock.calls[0][0];
    expect(sql).toMatch(/week/i);
    expect(sql).toMatch(/90 days/i);
  });

  it('uses month bucket SQL for range 12m', async () => {
    const pool = makePool();
    await queryMetrics(pool, '12m');

    const sql = pool.query.mock.calls[0][0];
    expect(sql).toMatch(/month/i);
    expect(sql).toMatch(/12 months/i);
  });

  it('does not filter by provider (counts both stripe and paypal)', async () => {
    const pool = makePool();
    await queryMetrics(pool, '30d');

    const sql = pool.query.mock.calls[0][0];
    // SQL must not restrict to a single provider
    expect(sql).not.toMatch(/provider\s*=\s*['"]stripe['"]/i);
    expect(sql).not.toMatch(/provider\s*=\s*['"]paypal['"]/i);
  });

  it('throws when pool.query rejects', async () => {
    const pool = { query: jest.fn().mockRejectedValue(new Error('DB down')) };
    await expect(queryMetrics(pool, '30d')).rejects.toThrow('DB down');
  });
});
```

- [ ] **Step 2: Run tests — verify they fail with "Cannot find module"**

```bash
cd volunteerflow/backend && npx jest src/__tests__/staffMetrics.test.js --no-coverage 2>&1 | tail -15
```

Expected: `Cannot find module '../staff/metrics'`

- [ ] **Step 3: Commit failing tests**

```bash
git add volunteerflow/backend/src/__tests__/staffMetrics.test.js
git commit -m "test: add failing tests for staffMetrics queryMetrics"
```

---

## Task 3: Implement metrics.js

**Files:**
- Create: `volunteerflow/backend/src/staff/metrics.js`

- [ ] **Step 1: Create metrics.js**

```js
'use strict';

const express = require('express');
const { requireStaffAuth, requirePermission } = require('./middleware');

const VALID_RANGES = ['30d', '90d', '12m'];

// Range config: SQL fragments interpolated into the query.
// Values are NEVER from user input — they come from this fixed lookup only.
const RANGE_CONFIG = {
  '30d': {
    periodSql:  "NOW() - INTERVAL '30 days'",
    bucketSql:  "DATE_TRUNC('day', created_at)::date::text",
  },
  '90d': {
    periodSql:  "NOW() - INTERVAL '90 days'",
    bucketSql:  "to_char(DATE_TRUNC('week', created_at), 'IYYY-\"W\"IW')",
  },
  '12m': {
    periodSql:  "NOW() - INTERVAL '12 months'",
    bucketSql:  "to_char(DATE_TRUNC('month', created_at), 'YYYY-MM')",
  },
};

/**
 * Query all metrics for the given range in a single CTE-based SQL call.
 * Only org owners are counted (WHERE id = org_id).
 * Both 'stripe' and 'paypal' invoices are included in MRR (no provider filter).
 *
 * @param {object} pool - pg Pool instance
 * @param {'30d'|'90d'|'12m'} range
 * @returns {Promise<object>} metrics response object
 */
async function queryMetrics(pool, range) {
  const { periodSql, bucketSql } = RANGE_CONFIG[range];

  const sql = `
    WITH
      snap_active  AS (
        SELECT COUNT(*)::int AS n FROM users
        WHERE id = org_id AND status = 'active'
      ),
      snap_trial   AS (
        SELECT COUNT(*)::int AS n FROM users
        WHERE id = org_id AND status = 'trial'
      ),
      snap_signups AS (
        SELECT COUNT(*)::int AS n FROM users
        WHERE id = org_id AND created_at >= ${periodSql}
      ),
      snap_churned AS (
        SELECT COUNT(*)::int AS n FROM users
        WHERE id = org_id AND status = 'cancelled'
          AND plan_updated_at >= ${periodSql}
      ),
      snap_mrr     AS (
        SELECT COALESCE(SUM(amount_cents), 0)::int AS n FROM invoices
        WHERE status = 'paid'
          AND created_at >= DATE_TRUNC('month', NOW())
          AND created_at <  DATE_TRUNC('month', NOW()) + INTERVAL '1 month'
      ),
      snap_score   AS (
        SELECT COALESCE(ROUND(AVG(activity_score)), 0)::int AS n FROM users
        WHERE id = org_id AND status = 'active'
      ),
      org_health   AS (
        SELECT status, COUNT(*)::int AS n FROM users
        WHERE id = org_id
        GROUP BY status
      ),
      sig_raw      AS (
        SELECT ${bucketSql} AS period, COUNT(*)::int AS value
        FROM users
        WHERE id = org_id AND created_at >= ${periodSql}
        GROUP BY 1 ORDER BY 1
      ),
      mrr_raw      AS (
        SELECT ${bucketSql} AS period, COALESCE(SUM(amount_cents), 0)::int AS value
        FROM invoices
        WHERE status = 'paid' AND created_at >= ${periodSql}
        GROUP BY 1 ORDER BY 1
      ),
      plan_raw     AS (
        SELECT
          ${bucketSql} AS period,
          COUNT(*) FILTER (WHERE plan = 'discover')::int AS discover,
          COUNT(*) FILTER (WHERE plan = 'grow')::int     AS grow
        FROM users
        WHERE id = org_id AND created_at >= ${periodSql}
        GROUP BY 1 ORDER BY 1
      )
    SELECT
      (SELECT n FROM snap_active)  AS total_active,
      (SELECT n FROM snap_trial)   AS total_trials,
      (SELECT n FROM snap_signups) AS new_signups,
      (SELECT n FROM snap_churned) AS churned,
      (SELECT n FROM snap_mrr)     AS mrr_cents,
      (SELECT n FROM snap_score)   AS avg_activity_score,
      (SELECT COALESCE(json_agg(json_build_object('status', o.status, 'n', o.n)), '[]'::json)
         FROM org_health o)                                  AS org_health,
      (SELECT COALESCE(json_agg(s ORDER BY s.period), '[]'::json) FROM sig_raw  s) AS signups_series,
      (SELECT COALESCE(json_agg(m ORDER BY m.period), '[]'::json) FROM mrr_raw  m) AS mrr_series,
      (SELECT COALESCE(json_agg(p ORDER BY p.period), '[]'::json) FROM plan_raw p) AS plan_series
  `;

  const { rows } = await pool.query(sql);
  const row = rows[0];

  // Transform org_health from [{status, n}] array to keyed object
  const health = { active: 0, trial: 0, suspended: 0, cancelled: 0 };
  (row.org_health || []).forEach(h => {
    if (Object.prototype.hasOwnProperty.call(health, h.status)) {
      health[h.status] = h.n;
    }
  });

  return {
    range,
    snapshot: {
      total_active:       row.total_active,
      total_trials:       row.total_trials,
      new_signups:        row.new_signups,
      churned:            row.churned,
      mrr_cents:          row.mrr_cents,
      avg_activity_score: row.avg_activity_score,
    },
    series: {
      signups:           row.signups_series,
      mrr_trend:         row.mrr_series,
      plan_distribution: row.plan_series,
    },
    org_health: health,
  };
}

// ── Router ────────────────────────────────────────────────────────────────────

function createMetricsRouter(pool) {
  const router  = express.Router();
  const auth    = requireStaffAuth(pool);
  const canView = requirePermission('metrics.view', pool);

  // GET /api/staff/metrics?range=30d|90d|12m
  router.get('/', auth, canView, async (req, res) => {
    const range = req.query.range || '30d';
    if (!VALID_RANGES.includes(range)) {
      return res.status(400).json({ error: 'Invalid range. Must be one of: 30d, 90d, 12m' });
    }
    try {
      const data = await queryMetrics(pool, range);
      res.json(data);
    } catch (err) {
      console.error('[metrics] query error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return router;
}

module.exports = createMetricsRouter;
module.exports.queryMetrics  = queryMetrics;
module.exports.VALID_RANGES  = VALID_RANGES;
```

- [ ] **Step 2: Run tests — verify they pass**

```bash
cd volunteerflow/backend && npx jest src/__tests__/staffMetrics.test.js --no-coverage 2>&1 | tail -15
```

Expected: `Tests: 11 passed, 11 total`

- [ ] **Step 3: Syntax check**

```bash
node -e "require('./volunteerflow/backend/src/staff/metrics')" 2>&1
```

Expected: clean exit (no output)

- [ ] **Step 4: Commit**

```bash
git add volunteerflow/backend/src/staff/metrics.js
git commit -m "feat: add metrics.js backend router with queryMetrics CTE query"
```

---

## Task 4: Mount metrics router in staff/index.js

**Files:**
- Modify: `volunteerflow/backend/src/staff/index.js`

- [ ] **Step 1: Add metrics router mount**

Open `volunteerflow/backend/src/staff/index.js`. The current file ends with:
```js
  router.use('/crm',             require('./crm')(pool));
  router.use('/tags',            require('./tags')(pool));
  router.use('/alerts',          require('./alerts')(pool));
  return router;
```

Add the metrics line before `return router`:
```js
  router.use('/crm',             require('./crm')(pool));
  router.use('/tags',            require('./tags')(pool));
  router.use('/alerts',          require('./alerts')(pool));
  router.use('/metrics',         require('./metrics')(pool));
  return router;
```

- [ ] **Step 2: Syntax check**

```bash
node -e "require('./volunteerflow/backend/src/staff/index')" 2>&1
```

Expected: clean exit

- [ ] **Step 3: Commit**

```bash
git add volunteerflow/backend/src/staff/index.js
git commit -m "feat: mount metrics router at /api/staff/metrics"
```

---

## Task 5: MetricsCharts.tsx — chart components

**Files:**
- Create: `volunteerflow/frontend/src/components/staff/MetricsCharts.tsx`

- [ ] **Step 1: Create MetricsCharts.tsx**

```tsx
import React from 'react';
import {
  LineChart, Line,
  BarChart,  Bar,
  XAxis, YAxis,
  CartesianGrid, Tooltip, Legend,
  ResponsiveContainer, Cell,
} from 'recharts';

// ── shared styles ─────────────────────────────────────────────────────────────

const GRID_PROPS = { stroke: '#374151', strokeDasharray: '3 3' };
const AXIS_TICK  = { fill: '#9ca3af', fontSize: 11 };

function ChartCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-gray-800 bg-gray-900 p-4 space-y-3">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500">{title}</h3>
      {children}
    </div>
  );
}

function EmptyState() {
  return (
    <div className="flex items-center justify-center h-[220px]">
      <p className="text-sm text-gray-500">No data</p>
    </div>
  );
}

function mrrTick(value: number) {
  return `$${(value / 100).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
}

// ── Signups over time ─────────────────────────────────────────────────────────

export function SignupsChart({ data }: { data: { period: string; value: number }[] }) {
  return (
    <ChartCard title="Signups over time">
      {data.length === 0 ? <EmptyState /> : (
        <ResponsiveContainer width="100%" height={220}>
          <LineChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid {...GRID_PROPS} />
            <XAxis dataKey="period" tick={AXIS_TICK} tickLine={false} />
            <YAxis allowDecimals={false} tick={AXIS_TICK} tickLine={false} axisLine={false} width={30} />
            <Tooltip
              contentStyle={{ background: '#1f2937', border: '1px solid #374151', borderRadius: 8 }}
              labelStyle={{ color: '#e5e7eb' }}
              itemStyle={{ color: '#f59e0b' }}
            />
            <Line
              type="monotone"
              dataKey="value"
              name="Signups"
              stroke="#f59e0b"
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4 }}
            />
          </LineChart>
        </ResponsiveContainer>
      )}
    </ChartCard>
  );
}

// ── MRR trend ────────────────────────────────────────────────────────────────

export function MrrTrendChart({ data }: { data: { period: string; value: number }[] }) {
  return (
    <ChartCard title="MRR trend">
      {data.length === 0 ? <EmptyState /> : (
        <ResponsiveContainer width="100%" height={220}>
          <LineChart data={data} margin={{ top: 4, right: 8, left: 8, bottom: 0 }}>
            <CartesianGrid {...GRID_PROPS} />
            <XAxis dataKey="period" tick={AXIS_TICK} tickLine={false} />
            <YAxis tickFormatter={mrrTick} tick={AXIS_TICK} tickLine={false} axisLine={false} width={60} />
            <Tooltip
              contentStyle={{ background: '#1f2937', border: '1px solid #374151', borderRadius: 8 }}
              labelStyle={{ color: '#e5e7eb' }}
              itemStyle={{ color: '#3b82f6' }}
              formatter={(v: number) => [`$${(v / 100).toLocaleString('en-US', { maximumFractionDigits: 0 })}`, 'MRR']}
            />
            <Line
              type="monotone"
              dataKey="value"
              name="MRR"
              stroke="#3b82f6"
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4 }}
            />
          </LineChart>
        </ResponsiveContainer>
      )}
    </ChartCard>
  );
}

// ── Plan distribution ────────────────────────────────────────────────────────

export function PlanDistributionChart({ data }: { data: { period: string; discover: number; grow: number }[] }) {
  return (
    <ChartCard title="New orgs by plan">
      {data.length === 0 ? <EmptyState /> : (
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid {...GRID_PROPS} />
            <XAxis dataKey="period" tick={AXIS_TICK} tickLine={false} />
            <YAxis allowDecimals={false} tick={AXIS_TICK} tickLine={false} axisLine={false} width={30} />
            <Tooltip
              contentStyle={{ background: '#1f2937', border: '1px solid #374151', borderRadius: 8 }}
              labelStyle={{ color: '#e5e7eb' }}
            />
            <Legend wrapperStyle={{ fontSize: 12, color: '#9ca3af' }} />
            <Bar dataKey="discover" name="Discover" stackId="a" fill="#6b7280" radius={[0, 0, 0, 0]} />
            <Bar dataKey="grow"     name="Grow"     stackId="a" fill="#3b82f6" radius={[3, 3, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      )}
    </ChartCard>
  );
}

// ── Org health snapshot ───────────────────────────────────────────────────────

interface OrgHealthData {
  active: number;
  trial: number;
  suspended: number;
  cancelled: number;
}

const HEALTH_COLORS: Record<string, string> = {
  Active:    '#22c55e',
  Trial:     '#f59e0b',
  Suspended: '#ef4444',
  Cancelled: '#6b7280',
};

export function OrgHealthChart({ data }: { data: OrgHealthData }) {
  const chartData = [
    { name: 'Active',    value: data.active    },
    { name: 'Trial',     value: data.trial     },
    { name: 'Suspended', value: data.suspended },
    { name: 'Cancelled', value: data.cancelled },
  ];

  const isEmpty = chartData.every(d => d.value === 0);

  return (
    <ChartCard title="Org health (current)">
      {isEmpty ? <EmptyState /> : (
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={chartData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid {...GRID_PROPS} />
            <XAxis dataKey="name" tick={AXIS_TICK} tickLine={false} />
            <YAxis allowDecimals={false} tick={AXIS_TICK} tickLine={false} axisLine={false} width={30} />
            <Tooltip
              contentStyle={{ background: '#1f2937', border: '1px solid #374151', borderRadius: 8 }}
              labelStyle={{ color: '#e5e7eb' }}
              itemStyle={{ color: '#e5e7eb' }}
            />
            <Bar dataKey="value" name="Orgs" radius={[3, 3, 0, 0]}>
              {chartData.map(entry => (
                <Cell key={entry.name} fill={HEALTH_COLORS[entry.name] ?? '#6b7280'} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      )}
    </ChartCard>
  );
}
```

- [ ] **Step 2: TypeScript check**

```bash
cd volunteerflow/frontend && npx tsc --noEmit 2>&1 | head -20
```

Expected: no new errors (only the pre-existing `target=ES5` deprecation warning is acceptable)

- [ ] **Step 3: Commit**

```bash
git add volunteerflow/frontend/src/components/staff/MetricsCharts.tsx
git commit -m "feat: add MetricsCharts Recharts components"
```

---

## Task 6: metrics.tsx — the /staff/metrics page

**Files:**
- Create: `volunteerflow/frontend/src/pages/staff/metrics.tsx`

- [ ] **Step 1: Create metrics.tsx**

```tsx
import React, { useCallback, useEffect, useState } from 'react';
import { StaffLayout } from '@/components/staff/StaffLayout';
import { staffApi } from '@/lib/staffApi';
import {
  SignupsChart,
  MrrTrendChart,
  PlanDistributionChart,
  OrgHealthChart,
} from '@/components/staff/MetricsCharts';

// ─── Types ───────────────────────────────────────────────────────────────────

type Range = '30d' | '90d' | '12m';

interface Snapshot {
  total_active:       number;
  total_trials:       number;
  new_signups:        number;
  churned:            number;
  mrr_cents:          number;
  avg_activity_score: number;
}

interface Series {
  signups:           { period: string; value: number }[];
  mrr_trend:         { period: string; value: number }[];
  plan_distribution: { period: string; discover: number; grow: number }[];
}

interface OrgHealth {
  active:    number;
  trial:     number;
  suspended: number;
  cancelled: number;
}

interface MetricsData {
  range:      Range;
  snapshot:   Snapshot;
  series:     Series;
  org_health: OrgHealth;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function formatMrr(cents: number): string {
  return '$' + (cents / 100).toLocaleString('en-US', { maximumFractionDigits: 0 });
}

const RANGE_LABELS: Record<Range, string> = {
  '30d': '30 Days',
  '90d': '90 Days',
  '12m': '12 Months',
};

function isMetricsData(v: unknown): v is MetricsData {
  if (!v || typeof v !== 'object') return false;
  const d = v as Record<string, unknown>;
  return (
    typeof d.range     === 'string' &&
    typeof d.snapshot  === 'object' && d.snapshot !== null &&
    typeof d.series    === 'object' && d.series   !== null &&
    typeof d.org_health === 'object' && d.org_health !== null
  );
}

// ─── Snapshot card ───────────────────────────────────────────────────────────

function KpiCard({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-gray-800 bg-gray-900 p-4 flex flex-col justify-between min-h-[90px]">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500">{label}</h3>
      <div className="mt-2">
        <span className="text-3xl font-bold text-amber-400">{value}</span>
      </div>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function StaffMetricsPage() {
  const [range, setRange]   = useState<Range>('30d');
  const [data,  setData]    = useState<MetricsData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState('');

  const fetchMetrics = useCallback(async (r: Range) => {
    setLoading(true);
    setError('');
    try {
      const raw = await staffApi.get(`/metrics?range=${r}`);
      if (!isMetricsData(raw)) throw new Error('Unexpected response shape');
      setData(raw);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load metrics';
      setError(msg);
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMetrics(range);
  }, [range, fetchMetrics]);

  const snap = data?.snapshot;

  return (
    <StaffLayout requiredPerm="metrics.view">
      <div className="max-w-7xl mx-auto space-y-6">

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

        {/* Error */}
        {error && (
          <p className="text-sm text-red-400 bg-red-900/20 border border-red-800 rounded-lg px-4 py-2">
            {error}
          </p>
        )}

        {/* Loading skeleton */}
        {loading && !data && (
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="rounded-xl border border-gray-800 bg-gray-900 p-4 min-h-[90px] animate-pulse" />
            ))}
          </div>
        )}

        {/* Snapshot KPI cards */}
        {snap && (
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
            <KpiCard label="Active Orgs"           value={snap.total_active} />
            <KpiCard label="Active Trials"         value={snap.total_trials} />
            <KpiCard label={`New Signups (${range})`} value={snap.new_signups} />
            <KpiCard label={`Churned (${range})`}  value={snap.churned} />
            <KpiCard label="MRR (this month)"      value={formatMrr(snap.mrr_cents)} />
            <KpiCard label="Avg Activity Score"    value={snap.avg_activity_score} />
          </div>
        )}

        {/* Charts */}
        {data && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <SignupsChart          data={data.series.signups} />
            <MrrTrendChart         data={data.series.mrr_trend} />
            <PlanDistributionChart data={data.series.plan_distribution} />
            <OrgHealthChart        data={data.org_health} />
          </div>
        )}

      </div>
    </StaffLayout>
  );
}
```

- [ ] **Step 2: TypeScript check**

```bash
cd volunteerflow/frontend && npx tsc --noEmit 2>&1 | head -20
```

Expected: no new errors

- [ ] **Step 3: Commit**

```bash
git add volunteerflow/frontend/src/pages/staff/metrics.tsx
git commit -m "feat: add /staff/metrics page with snapshot cards and charts"
```

---

## Task 7: StaffSidebar nav link

**Files:**
- Modify: `volunteerflow/frontend/src/components/staff/StaffSidebar.tsx`

- [ ] **Step 1: Add Metrics to NAV_ITEMS**

Open `volunteerflow/frontend/src/components/staff/StaffSidebar.tsx`. The current `NAV_ITEMS` array is:

```ts
const NAV_ITEMS = [
  { href: '/staff',                label: 'Home',            icon: '🏠',  perm: null },
  { href: '/staff/orgs',           label: 'Organizations',   icon: '🏢',  perm: PERMISSIONS.ORGS_VIEW },
  { href: '/staff/tickets',        label: 'Support Tickets', icon: '🎫',  perm: PERMISSIONS.TICKETS_VIEW },
  { href: '/staff/subscriptions',  label: 'Subscriptions',   icon: '💳',  perm: PERMISSIONS.ORGS_MANAGE_TRIAL },
  { href: '/staff/audit',          label: 'Audit Log',       icon: '📋',  perm: PERMISSIONS.AUDIT_VIEW_ORG },
  { href: '/staff/feedback',       label: 'Feedback',        icon: '💬',  perm: null },
  { href: '/staff/templates',      label: 'Email Templates', icon: '✉️',  perm: null },
  { href: '/staff/employees',      label: 'Employees',       icon: '👥',  perm: PERMISSIONS.EMPLOYEES_VIEW },
  { href: '/staff/roles',          label: 'Roles',           icon: '🔑',  perm: PERMISSIONS.ROLES_VIEW },
  { href: '/staff/help',           label: 'Documentation',   icon: '📖',  perm: null },
];
```

Add the Metrics entry after the Audit Log line:

```ts
const NAV_ITEMS = [
  { href: '/staff',                label: 'Home',            icon: '🏠',  perm: null },
  { href: '/staff/orgs',           label: 'Organizations',   icon: '🏢',  perm: PERMISSIONS.ORGS_VIEW },
  { href: '/staff/tickets',        label: 'Support Tickets', icon: '🎫',  perm: PERMISSIONS.TICKETS_VIEW },
  { href: '/staff/subscriptions',  label: 'Subscriptions',   icon: '💳',  perm: PERMISSIONS.ORGS_MANAGE_TRIAL },
  { href: '/staff/audit',          label: 'Audit Log',       icon: '📋',  perm: PERMISSIONS.AUDIT_VIEW_ORG },
  { href: '/staff/metrics',        label: 'Metrics',         icon: '📊',  perm: PERMISSIONS.METRICS_VIEW },
  { href: '/staff/feedback',       label: 'Feedback',        icon: '💬',  perm: null },
  { href: '/staff/templates',      label: 'Email Templates', icon: '✉️',  perm: null },
  { href: '/staff/employees',      label: 'Employees',       icon: '👥',  perm: PERMISSIONS.EMPLOYEES_VIEW },
  { href: '/staff/roles',          label: 'Roles',           icon: '🔑',  perm: PERMISSIONS.ROLES_VIEW },
  { href: '/staff/help',           label: 'Documentation',   icon: '📖',  perm: null },
];
```

- [ ] **Step 2: TypeScript check**

```bash
cd volunteerflow/frontend && npx tsc --noEmit 2>&1 | head -20
```

Expected: no new errors

- [ ] **Step 3: Commit**

```bash
git add volunteerflow/frontend/src/components/staff/StaffSidebar.tsx
git commit -m "feat: add Metrics nav link to staff sidebar"
```

---

## Self-Review

**Spec coverage check:**

| Spec requirement | Covered by |
|---|---|
| `metrics.view` permission seeded for owner/super_admin/admin | Task 1 schema_v5.sql |
| `METRICS_VIEW` in staffPermissions.ts | Task 1 |
| `GET /api/staff/metrics?range=` endpoint | Task 3 metrics.js |
| Range validation (400 on invalid) | Task 3 router handler |
| Single CTE query, both invoice providers | Task 3 queryMetrics SQL (no provider filter) |
| Snapshot: 6 KPI fields | Task 3 queryMetrics return value |
| Series: signups, mrr_trend, plan_distribution | Task 3 queryMetrics return value |
| org_health: keyed object (not time-series) | Task 3 queryMetrics transform |
| Mount at /api/staff/metrics | Task 4 index.js |
| 4 chart components with empty state | Task 5 MetricsCharts.tsx |
| Page with header, range selector, KPI cards, 2×2 charts | Task 6 metrics.tsx |
| `<StaffLayout requiredPerm="metrics.view">` | Task 6 |
| Metrics nav link (after Audit Log, gated by METRICS_VIEW) | Task 7 |
| Tests: shape, range SQL, org_health transform, provider, DB error | Task 2+3 |

All spec requirements covered. No placeholders. Type signatures consistent across tasks.
