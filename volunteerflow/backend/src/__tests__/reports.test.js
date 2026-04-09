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
    expect(res.headers['content-disposition']).toMatch(/metrics-report-30d-/);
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

  it('returns 500 when queryMetrics throws', async () => {
    const { queryMetrics } = require('../staff/metrics');
    queryMetrics.mockRejectedValueOnce(new Error('DB down'));
    const res = await request(app).get('/metrics?range=30d');
    expect(res.status).toBe(500);
    expect(res.body.error).toBe('Internal server error');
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
