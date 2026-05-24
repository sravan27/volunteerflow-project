'use strict';

process.env.STAFF_JWT_SECRET = 'test-staff-secret-minimum-64-chars-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx';

const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');

function makeToken(permissions = ['crm.view', 'crm.manage']) {
  return jwt.sign(
    { staffId: 'staff-1', name: 'Test Staff', roleId: 'role_owner', sessionId: 'sess-1', permissions },
    process.env.STAFF_JWT_SECRET,
    { expiresIn: '8h' }
  );
}

// Sets up a pool mock that satisfies requireStaffAuth.
// Middleware call order: (1) session SELECT [awaited], (2) stale cleanup UPDATE [fire+forget],
// (3) live role SELECT [awaited, re-hydrates permissions], (4) last_seen UPDATE [fire+forget],
// then route handler queries follow.
function activeSessionPool(extraQueryResults = []) {
  const pool = { query: jest.fn() };
  const now = new Date().toISOString();
  pool.query
    .mockResolvedValueOnce({ rows: [{ is_active: true, last_seen: now, created_at: now }] })           // (1) session SELECT
    .mockResolvedValueOnce({ rows: [] })                                                               // (2) stale cleanup UPDATE
    .mockResolvedValueOnce({ rows: [{ role_id: 'role-owner', is_system_owner: true, is_active: true,  // (3) live role SELECT
                                       role_exists: 'role-owner',
                                       permissions: { 'crm.view': true, 'crm.manage': true } }] })
    .mockResolvedValueOnce({ rows: [] });                                                              // (4) last_seen UPDATE
  extraQueryResults.forEach(r => pool.query.mockResolvedValueOnce(r));
  return pool;
}

function buildApp(mockPool) {
  const tagsRouter = require('../staff/tags');
  const app = express();
  app.use(express.json());
  app.use('/tags', tagsRouter(mockPool));
  return app;
}

describe('GET /tags', () => {
  it('returns list of tags', async () => {
    const row = { id: 'tag-1', name: 'VIP', color: '#10b981', created_at: new Date().toISOString(), assigned_count: '0' };
    const pool = activeSessionPool([{ rows: [row] }]);
    const res = await request(buildApp(pool))
      .get('/tags')
      .set('Authorization', `Bearer ${makeToken()}`);
    expect(res.status).toBe(200);
    expect(res.body.tags).toHaveLength(1);
    expect(res.body.tags[0].name).toBe('VIP');
  });
});

describe('POST /tags', () => {
  it('creates a tag and returns it', async () => {
    const created = { id: 'tag-new', name: 'At Risk', color: '#ef4444', created_at: new Date().toISOString() };
    const pool = activeSessionPool([{ rows: [created] }]);
    const res = await request(buildApp(pool))
      .post('/tags')
      .send({ name: 'At Risk', color: '#ef4444' })
      .set('Authorization', `Bearer ${makeToken()}`);
    expect(res.status).toBe(201);
    expect(res.body.tag.name).toBe('At Risk');
  });

  it('rejects missing name', async () => {
    const pool = activeSessionPool();
    const res = await request(buildApp(pool))
      .post('/tags')
      .send({ color: '#ef4444' })
      .set('Authorization', `Bearer ${makeToken()}`);
    expect(res.status).toBe(400);
  });

  it('rejects invalid hex color', async () => {
    const pool = activeSessionPool();
    const res = await request(buildApp(pool))
      .post('/tags')
      .send({ name: 'X', color: 'notacolor' })
      .set('Authorization', `Bearer ${makeToken()}`);
    expect(res.status).toBe(400);
  });
});

describe('DELETE /tags/:id', () => {
  it('returns 404 when tag not found', async () => {
    const pool = activeSessionPool([{ rowCount: 0, rows: [] }]);
    const res = await request(buildApp(pool))
      .delete('/tags/nonexistent')
      .set('Authorization', `Bearer ${makeToken()}`);
    expect(res.status).toBe(404);
  });

  it('returns 200 when tag is deleted', async () => {
    const pool = activeSessionPool([{ rowCount: 1, rows: [] }]);
    const res = await request(buildApp(pool))
      .delete('/tags/tag-1')
      .set('Authorization', `Bearer ${makeToken()}`);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });
});
