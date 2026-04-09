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
// requireStaffAuth query order: session SELECT (awaited), then two fire-and-forget UPDATEs
// (global stale cleanup, last_seen). All three still consume mock slots.
function authPool(extras = []) {
  const pool = { query: jest.fn() };
  pool.query
    .mockResolvedValueOnce({ rows: [{ is_active: true, last_seen: new Date(), created_at: new Date() }] }) // session SELECT
    .mockResolvedValueOnce({ rows: [] })   // stale cleanup UPDATE (fire-and-forget)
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
    expect(res.body.data).toHaveLength(1);
    expect(res.body.total).toBe(1);
  });
});

describe('GET /api/staff/billing/plans', () => {
  test('returns all plans', async () => {
    const pool = authPool([
      { rows: [{ id: 'discover', name: 'Discover', price_monthly: 5900 }] },
    ]);
    const res = await request(buildApp(pool))
      .get('/api/staff/billing/plans')
      .set('Authorization', `Bearer ${makeToken()}`);
    expect(res.status).toBe(200);
    expect(res.body.data[0].id).toBe('discover');
  });
});

describe('PUT /api/staff/billing/plans/:id', () => {
  test('requires billing.manage permission', async () => {
    const pool = authPool([]);
    const res = await request(buildApp(pool))
      .put('/api/staff/billing/plans/discover')
      .set('Authorization', `Bearer ${makeToken(['billing.view'])}`) // view only
      .send({ price_monthly: 6900 });
    expect(res.status).toBe(403);
  });

  test('updates plan and returns updated row', async () => {
    const pool = authPool([
      { rows: [{ id: 'discover', name: 'Discover', price_monthly: 6900 }] },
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
    const pool = authPool([{ rows: [{ id: 'discover' }] }]);
    const res = await request(buildApp(pool))
      .delete('/api/staff/billing/plans/discover')
      .set('Authorization', `Bearer ${makeToken(['billing.view', 'billing.manage'])}`);
    expect(res.status).toBe(200);
    // Verify the query used active=false
    const updateCall = pool.query.mock.calls.find(c => typeof c[0] === 'string' && c[0].includes('active = false'));
    expect(updateCall).toBeTruthy();
  });
});
