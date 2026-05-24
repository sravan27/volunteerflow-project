'use strict';
const request = require('supertest');
const express = require('express');
const jwt = require('jsonwebtoken');

process.env.STAFF_JWT_SECRET = 'test-staff-secret-minimum-64-chars-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx';

const { requireStaffAuth, requirePermission } = require('../../staff/middleware');

function buildApp(middleware) {
  const app = express();
  app.use(express.json());
  app.get('/test', ...middleware, (req, res) => res.json({ ok: true, staff: req.staff }));
  return app;
}

function makeToken(payload, secret = process.env.STAFF_JWT_SECRET) {
  return jwt.sign(payload, secret, { expiresIn: '8h' });
}

describe('requireStaffAuth', () => {
  test('rejects missing token', async () => {
    const app = buildApp([requireStaffAuth({ query: jest.fn().mockResolvedValue({ rows: [] }) })]);
    const res = await request(app).get('/test');
    expect(res.status).toBe(401);
  });

  test('rejects token signed with wrong secret', async () => {
    const token = makeToken({ staffId: '1' }, 'wrong-secret');
    const app = buildApp([requireStaffAuth({ query: jest.fn().mockResolvedValue({ rows: [] }) })]);
    const res = await request(app).get('/test').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(401);
  });

  test('rejects when session is not active', async () => {
    const token = makeToken({ staffId: 'su1', sessionId: 'sess1', permissions: [] });
    // Middleware order: session SELECT first; if rejected, a fire-and-forget UPDATE
    // marks the session inactive before the 401 is returned. Both must be mocked
    // so the `.catch()` chain on the UPDATE doesn't throw on `undefined`.
    const mockPool = { query: jest.fn()
      .mockResolvedValueOnce({ rows: [] })   // (1) session SELECT returns no active row → triggers 401
      .mockResolvedValueOnce({ rows: [] })   // (2) fire-and-forget UPDATE marking session inactive
    };
    const app = buildApp([requireStaffAuth(mockPool)]);
    const res = await request(app).get('/test').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(401);
  });

  test('attaches req.staff and calls next when valid', async () => {
    const token = makeToken({ staffId: 'su1', email: 'a@b.com', name: 'A', roleId: 'role_owner', permissions: ['orgs.view'], sessionId: 'sess1' });
    const now = new Date().toISOString();
    const mockPool = {
      query: jest.fn()
        .mockResolvedValueOnce({ rows: [{ is_active: true, last_seen: now, created_at: now }] })  // (1) session SELECT
        .mockResolvedValueOnce({ rows: [] })                                                       // (2) stale UPDATE
        .mockResolvedValueOnce({ rows: [{ role_id: 'role_owner', is_system_owner: false,           // (3) live role SELECT
                                            is_active: true, role_exists: 'role_owner',
                                            permissions: { 'orgs.view': true } }] })
        .mockResolvedValueOnce({ rows: [] })                                                       // (4) last_seen UPDATE
    };
    const app = buildApp([requireStaffAuth(mockPool)]);
    const res = await request(app).get('/test').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.staff.staffId).toBe('su1');
  });
});

describe('requirePermission', () => {
  test('returns 403 when permission missing', async () => {
    const token = makeToken({ staffId: 'su1', name: 'A', roleId: 'r', permissions: ['notes.view'], sessionId: 's1' });
    const now = new Date().toISOString();
    const mockPool = { query: jest.fn()
      .mockResolvedValueOnce({ rows: [{ is_active: true, last_seen: now, created_at: now }] })  // (1) session SELECT
      .mockResolvedValueOnce({ rows: [] })                                                       // (2) stale UPDATE
      .mockResolvedValueOnce({ rows: [{ role_id: 'r', is_system_owner: false, is_active: true,  // (3) live role SELECT — has notes.view, not orgs.edit_plan
                                          role_exists: 'r', permissions: { 'notes.view': true } }] })
      .mockResolvedValueOnce({ rows: [] })                                                       // (4) last_seen UPDATE
    };
    const app = buildApp([requireStaffAuth(mockPool), requirePermission('orgs.edit_plan', mockPool)]);
    const res = await request(app).get('/test').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(403);
    expect(res.body.required).toBe('orgs.edit_plan');
  });
});
