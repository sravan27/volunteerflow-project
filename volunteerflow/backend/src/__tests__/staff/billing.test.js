'use strict';
const request = require('supertest');
const express = require('express');
process.env.STAFF_JWT_SECRET = 'test-staff-secret-minimum-64-chars-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx';
const jwt = require('jsonwebtoken');

function buildApp(pool) {
  const app = express();
  app.use(express.json());
  app.use('/api/staff/billing', require('../../staff/billing')(pool));
  return app;
}

function makeToken(permissions = ['billing.view']) {
  return jwt.sign(
    { staffId: 'su1', email: 'a@b.com', name: 'A', roleId: 'role_billing', permissions, sessionId: 'sess1' },
    process.env.STAFF_JWT_SECRET, { expiresIn: '8h' }
  );
}

// Mock pool with auth middleware queries pre-loaded, then extra results.
// requireStaffAuth call order:
//   1) session SELECT (awaited)
//   2) stale-cleanup UPDATE (fire-and-forget)
//   3) staff_users + staff_roles SELECT for live perm re-hydration (awaited)
//   4) last_seen UPDATE (fire-and-forget)
// All four consume mock slots. `livePerms` controls what the perm middleware sees.
function authPool(extras = [], livePerms = ['billing.view', 'billing.manage']) {
  const pool = { query: jest.fn() };
  const permsObj = Object.fromEntries(livePerms.map(p => [p, true]));
  pool.query
    .mockResolvedValueOnce({ rows: [{ is_active: true, last_seen: new Date(), created_at: new Date() }] })  // session SELECT
    .mockResolvedValueOnce({ rows: [] })   // stale-cleanup UPDATE (fire-and-forget)
    .mockResolvedValueOnce({ rows: [{ role_id: 'role_billing', is_system_owner: false, is_active: true, role_exists: 'role_billing', permissions: permsObj }] })  // live perms SELECT
    .mockResolvedValueOnce({ rows: [] });  // last_seen UPDATE (fire-and-forget)
  extras.forEach(r => pool.query.mockResolvedValueOnce(r));
  return pool;
}

describe('GET /api/staff/billing/metrics', () => {
  test('rejects unauthenticated', async () => {
    const pool = { query: jest.fn().mockResolvedValue({ rows: [] }) };
    const res = await request(buildApp(pool)).get('/api/staff/billing/metrics');
    expect(res.status).toBe(401);
  });

  test('returns metrics object', async () => {
    const pool = authPool([
      { rows: [{ total_revenue_cents: 100000, mrr_cents: 24900, active_subscriptions: 5, failed_payments: 1 }] },
    ]);
    const res = await request(buildApp(pool))
      .get('/api/staff/billing/metrics')
      .set('Authorization', `Bearer ${makeToken()}`);
    expect(res.status).toBe(200);
    expect(res.body.data.active_subscriptions).toBe(5);
    expect(res.body.data.mrr_cents).toBe(24900);
  });
});

describe('GET /api/staff/billing/invoices', () => {
  test('returns paginated invoices with total', async () => {
    const pool = authPool([
      { rows: [{ id: 'inv_1', amount_cents: 5900, provider: 'stripe', status: 'paid', org_name: 'Acme' }] },
      { rows: [{ total: 1 }] },
    ]);
    const res = await request(buildApp(pool))
      .get('/api/staff/billing/invoices')
      .set('Authorization', `Bearer ${makeToken()}`);
    expect(res.status).toBe(200);
    expect(res.body.invoices).toHaveLength(1);
    expect(res.body.total).toBe(1);
  });
});

describe('GET /api/staff/billing/plans', () => {
  test('returns all plans', async () => {
    const pool = authPool([
      { rows: [{ id: 'launch', name: 'Launch', price_monthly: 5900 }] },
    ]);
    const res = await request(buildApp(pool))
      .get('/api/staff/billing/plans')
      .set('Authorization', `Bearer ${makeToken()}`);
    expect(res.status).toBe(200);
    expect(res.body.data[0].id).toBe('launch');
  });
});

describe('PUT /api/staff/billing/plans/:id', () => {
  test('requires billing.manage permission', async () => {
    // Live perms re-hydration is what the middleware actually trusts, so the
    // pool must echo back view-only perms; the JWT alone is not enough.
    const pool = authPool([], ['billing.view']);
    const res = await request(buildApp(pool))
      .put('/api/staff/billing/plans/discover')
      .set('Authorization', `Bearer ${makeToken(['billing.view'])}`)
      .send({ price_monthly: 6900 });
    expect(res.status).toBe(403);
  });

  test('updates plan and returns updated row', async () => {
    const pool = authPool([
      { rows: [{ id: 'launch', name: 'Launch', price_monthly: 6900 }] },
    ]);
    const res = await request(buildApp(pool))
      .put('/api/staff/billing/plans/discover')
      .set('Authorization', `Bearer ${makeToken(['billing.view', 'billing.manage'])}`)
      .send({ price_monthly: 6900 });
    expect(res.status).toBe(200);
    expect(res.body.data.price_monthly).toBe(6900);
  });

  test('returns 404 for unknown plan', async () => {
    const pool = authPool([{ rows: [] }]);
    const res = await request(buildApp(pool))
      .put('/api/staff/billing/plans/nonexistent')
      .set('Authorization', `Bearer ${makeToken(['billing.view', 'billing.manage'])}`)
      .send({ name: 'New Name' });
    expect(res.status).toBe(404);
  });
});

describe('DELETE /api/staff/billing/plans/:id', () => {
  test('soft-deletes plan (sets active=false)', async () => {
    const pool = authPool([{ rows: [{ id: 'launch' }] }]);
    const res = await request(buildApp(pool))
      .delete('/api/staff/billing/plans/discover')
      .set('Authorization', `Bearer ${makeToken(['billing.view', 'billing.manage'])}`);
    expect(res.status).toBe(200);
    // Verify the query used active=false
    const updateCall = pool.query.mock.calls.find(c => typeof c[0] === 'string' && c[0].includes('active = false'));
    expect(updateCall).toBeTruthy();
  });
});

describe('POST /api/staff/billing/stripe/resync', () => {
  test('rejects unauthenticated', async () => {
    const pool = { query: jest.fn().mockResolvedValue({ rows: [] }) };
    const res = await request(buildApp(pool)).post('/api/staff/billing/stripe/resync').send({});
    expect(res.status).toBe(401);
  });

  test('requires billing.manage permission', async () => {
    const pool = authPool([], ['billing.view']);
    const res = await request(buildApp(pool))
      .post('/api/staff/billing/stripe/resync')
      .set('Authorization', `Bearer ${makeToken(['billing.view'])}`)
      .send({});
    expect(res.status).toBe(403);
  });

  test('returns 503 when Stripe is not configured', async () => {
    // STRIPE_SECRET_KEY is unset in tests, so the module-level `stripe` is null.
    const pool = authPool([]);
    const res = await request(buildApp(pool))
      .post('/api/staff/billing/stripe/resync')
      .set('Authorization', `Bearer ${makeToken(['billing.view', 'billing.manage'])}`)
      .send({});
    expect(res.status).toBe(503);
  });
});
