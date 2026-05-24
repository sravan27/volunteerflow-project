'use strict';

const express = require('express');
const request = require('supertest');
const createAuditRouter = require('../routes/audit');

function makePool(handler) {
  return { query: jest.fn(handler) };
}

function makeApp(pool, { plan = 'impact' } = {}) {
  const app = express();
  app.use(express.json());

  const requireAuth = (req, _res, next) => {
    req.orgId = 'org-1';
    req.user = { sub: 'u_admin', role: 'admin' };
    next();
  };

  // Mirror real requirePlan: ('launch'|'flow'|'impact') → req.user must have plan-or-higher.
  // For tests we just toggle on the `plan` knob.
  const PLAN_ORDER = ['launch', 'flow', 'impact'];
  const requirePlan = (...required) => (req, res, next) => {
    const need = Math.min(...required.map(p => PLAN_ORDER.indexOf(p)));
    const have = PLAN_ORDER.indexOf(plan);
    if (have >= need) return next();
    return res.status(403).json({ error: 'plan' });
  };

  app.use('/api/audit', createAuditRouter({ pool, requireAuth, requirePlan }));
  return app;
}

const SAMPLE_ROW = {
  id: 'al_1',
  timestamp: new Date('2026-05-01T12:00:00Z'),
  user_id: 'u1',
  user_name: 'Jane Admin',
  user_role: 'admin',
  category: 'volunteer',
  verb: 'created',
  resource: 'Volunteer #v_42',
  detail: 'Added new volunteer',
  ip: '203.0.113.1',
};

describe('GET /api/audit', () => {
  test('returns entries + users + pagination in the shape the frontend expects', async () => {
    const pool = makePool(async (sql) => {
      if (/COUNT\(/i.test(sql))           return { rows: [{ total: 1 }] };
      if (/DISTINCT user_name/.test(sql)) return { rows: [{ user_name: 'Jane Admin' }, { user_name: 'Bob Lead' }] };
      return { rows: [SAMPLE_ROW] };
    });
    const app = makeApp(pool);

    const res = await request(app).get('/api/audit?page=1&limit=50');

    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(['entries', 'pagination', 'users']);
    expect(res.body.entries).toHaveLength(1);
    expect(res.body.entries[0]).toEqual({
      id: 'al_1',
      timestamp: '2026-05-01T12:00:00.000Z',
      userId: 'u1',
      user: 'Jane Admin',
      userRole: 'admin',
      category: 'volunteer',
      verb: 'created',
      resource: 'Volunteer #v_42',
      detail: 'Added new volunteer',
      ip: '203.0.113.1',
    });
    expect(res.body.users).toEqual(['Jane Admin', 'Bob Lead']);
    expect(res.body.pagination).toEqual({ page: 1, limit: 50, total: 1, pages: 1 });
  });

  test('always scopes to req.orgId', async () => {
    const pool = makePool(async () => ({ rows: [{ total: 0 }] }));
    const app = makeApp(pool);

    await request(app).get('/api/audit');

    // Every call must include 'org_id = $1' bound to req.orgId
    for (const call of pool.query.mock.calls) {
      const [sql, params] = call;
      expect(sql).toMatch(/org_id\s*=\s*\$1/);
      expect(params[0]).toBe('org-1');
    }
  });

  test('rejects callers below the impact plan', async () => {
    const pool = makePool(async () => ({ rows: [] }));
    const app = makeApp(pool, { plan: 'flow' });

    const res = await request(app).get('/api/audit');

    expect(res.status).toBe(403);
    expect(pool.query).not.toHaveBeenCalled();
  });

  test('caps the page-size limit so pathological ?limit=99999 cannot DoS the DB', async () => {
    let capturedLimit = null;
    const pool = makePool(async (sql, params) => {
      if (/LIMIT \$/.test(sql) && /OFFSET \$/.test(sql)) {
        capturedLimit = params[params.length - 2];
      }
      if (/COUNT\(/i.test(sql)) return { rows: [{ total: 0 }] };
      return { rows: [] };
    });
    const app = makeApp(pool);

    await request(app).get('/api/audit?limit=99999');

    expect(capturedLimit).toBeLessThanOrEqual(200);
  });

  test('treats non-numeric page/limit as defaults rather than crashing', async () => {
    const pool = makePool(async () => ({ rows: [{ total: 0 }] }));
    const app = makeApp(pool);

    const res = await request(app).get('/api/audit?page=abc&limit=xyz');

    expect(res.status).toBe(200);
    expect(res.body.pagination.page).toBe(1);
    expect(res.body.pagination.limit).toBe(50);
  });

  test('applies search + category + verb + date filters and binds parameters safely', async () => {
    let capturedSql = null;
    let capturedParams = null;
    const pool = makePool(async (sql, params) => {
      if (/SELECT\s+id/.test(sql)) {
        capturedSql = sql;
        capturedParams = params;
      }
      if (/COUNT\(/i.test(sql)) return { rows: [{ total: 0 }] };
      return { rows: [] };
    });
    const app = makeApp(pool);

    await request(app).get(
      '/api/audit?search=jane&userName=Jane%20Admin&category=volunteer&verb=created&dateFrom=2026-01-01&dateTo=2026-12-31'
    );

    expect(capturedSql).toMatch(/user_name\s*=\s*\$/);
    expect(capturedSql).toMatch(/category\s*=\s*\$/);
    expect(capturedSql).toMatch(/verb\s*=\s*\$/);
    expect(capturedSql).toMatch(/timestamp\s*>=\s*\$/);
    expect(capturedSql).toMatch(/timestamp\s*<=\s*\$/);
    expect(capturedSql).toMatch(/ILIKE/);

    // Parameters: org_id, userName, category, verb, dateFrom, dateTo, search, limit, offset
    expect(capturedParams).toContain('org-1');
    expect(capturedParams).toContain('Jane Admin');
    expect(capturedParams).toContain('volunteer');
    expect(capturedParams).toContain('created');
    expect(capturedParams).toContain('2026-01-01');
    expect(capturedParams).toContain('2026-12-31');
    expect(capturedParams).toContain('%jane%');
  });

  test('returns 500 with safe error message when DB throws', async () => {
    const pool = makePool(async () => { throw new Error('boom'); });
    const app = makeApp(pool);

    const res = await request(app).get('/api/audit');

    expect(res.status).toBe(500);
    expect(res.body.error).toBe('Failed to load audit log');
    // Internal error message must not leak
    expect(JSON.stringify(res.body)).not.toMatch(/boom/);
  });
});
