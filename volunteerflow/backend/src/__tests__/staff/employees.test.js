'use strict';
const request = require('supertest');
const express = require('express');
process.env.STAFF_JWT_SECRET = 'test-staff-secret-minimum-64-chars-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx';
const jwt = require('jsonwebtoken');

function buildEmployeesApp(pool) {
  const app = express();
  app.use(express.json());
  app.use('/api/staff/employees', require('../../staff/employees')(pool));
  return app;
}

function makeToken(permissions = ['employees.view'], staffId = 'su1') {
  return jwt.sign(
    { staffId, email: 'a@b.com', name: 'Test User', roleId: 'role_admin', permissions, sessionId: 'sess1' },
    process.env.STAFF_JWT_SECRET, { expiresIn: '8h' }
  );
}

// Provides the 4 calls requireStaffAuth makes, in middleware order, then queues additional results.
// Middleware order (see staff/middleware.js): session SELECT (awaited) → stale UPDATE (fire+forget)
// → live role SELECT (awaited, used to re-hydrate permissions) → last_seen UPDATE (fire+forget).
// Perms granted by the live role SELECT are derived from the test-supplied JWT perms list so
// tests that intentionally omit a perm (to assert 403) still see the omission honored.
function activeSessionPool(extraQueryResults = [], jwtPerms = ['employees.view', 'employees.edit', 'employees.disable', 'employees.delete']) {
  const pool = { query: jest.fn() };
  const now = new Date().toISOString();
  const permsObj = {};
  for (const p of jwtPerms) permsObj[p] = true;
  pool.query
    .mockResolvedValueOnce({ rows: [{ is_active: true, last_seen: now, created_at: now }] })           // (1) session SELECT
    .mockResolvedValueOnce({ rows: [] })                                                               // (2) stale UPDATE
    .mockResolvedValueOnce({ rows: [{ role_id: 'role-owner', is_system_owner: false, is_active: true, // (3) live role SELECT — is_system_owner false so baseline perms aren't auto-added
                                       role_exists: 'role-owner',
                                       permissions: permsObj }] })
    .mockResolvedValueOnce({ rows: [] });                                                              // (4) last_seen UPDATE
  extraQueryResults.forEach(r => pool.query.mockResolvedValueOnce(r));
  return pool;
}

// ─── GET / ────────────────────────────────────────────────────────────────────

describe('GET /api/staff/employees', () => {
  test('returns 403 without employees.view permission', async () => {
    const pool = activeSessionPool([], ['orgs.view']);
    const token = makeToken(['orgs.view']); // no employees.view
    const res = await request(buildEmployeesApp(pool))
      .get('/api/staff/employees')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(403);
  });

  test('returns { employees } array', async () => {
    const employees = [
      { id: 'su1', email: 'alice@example.com', name: 'Alice', title: 'Support', is_active: true, created_at: new Date().toISOString(), last_login: null, role_id: 'role_admin', role_name: 'Admin' },
    ];
    const pool = activeSessionPool([{ rows: employees }]);
    const res = await request(buildEmployeesApp(pool))
      .get('/api/staff/employees')
      .set('Authorization', `Bearer ${makeToken()}`);
    expect(res.status).toBe(200);
    expect(res.body.employees).toHaveLength(1);
    expect(res.body.employees[0].email).toBe('alice@example.com');
  });
});

// ─── POST / ───────────────────────────────────────────────────────────────────

describe('POST /api/staff/employees', () => {
  test('returns 403 without employees.create permission', async () => {
    const pool = activeSessionPool([], ['employees.view']);
    const token = makeToken(['employees.view']); // no employees.create
    const res = await request(buildEmployeesApp(pool))
      .post('/api/staff/employees')
      .set('Authorization', `Bearer ${token}`)
      .send({ email: 'new@example.com', name: 'New', password: 'pass123' });
    expect(res.status).toBe(403);
  });
});

// ─── PATCH /:id/disable ───────────────────────────────────────────────────────

describe('PATCH /api/staff/employees/:id/disable', () => {
  test('returns 403 with only employees.edit (not employees.disable)', async () => {
    const pool = activeSessionPool([], ['employees.view', 'employees.edit']);
    const token = makeToken(['employees.view', 'employees.edit']); // no disable
    const res = await request(buildEmployeesApp(pool))
      .patch('/api/staff/employees/su99/disable')
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(res.status).toBe(403);
  });

  test('returns 400 when trying to disable self', async () => {
    const MY_ID = 'su_self';
    const pool = activeSessionPool([], ['employees.view', 'employees.disable']);
    const token = makeToken(['employees.view', 'employees.disable'], MY_ID);
    const res = await request(buildEmployeesApp(pool))
      .patch(`/api/staff/employees/${MY_ID}/disable`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/Cannot disable yourself/);
  });
});
