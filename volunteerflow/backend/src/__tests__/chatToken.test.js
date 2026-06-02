'use strict';
/**
 * Chat WS token must carry a session id (sid).
 *
 * requireAuth enforces a sid on every JWT (MED-6). The short-lived chat token
 * minted by GET /api/chat/token is sent as a Bearer header to the REST history
 * endpoint (GET /rooms/:roomId/messages). A sid-less chat token was rejected by
 * the sid gate → 401, so chat history never loaded and reloads showed an empty
 * room. Regression guard: the minted token includes sid, and requireAuth accepts
 * it on a REST chat route.
 */
process.env.JWT_SECRET = 'test-secret-at-least-32-chars-long-xx';

const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const { createMiddleware } = require('../middleware');
const { createChatRouter } = require('../routes/chat');

const SECRET = process.env.JWT_SECRET;

// Admin session JWT (as issued at login) — carries sid.
const adminLogin = jwt.sign(
  { sub: 'org-1', orgId: 'org-1', role: 'role_admin', fullName: 'Owner', sid: 'sess-123' },
  SECRET,
);

function buildApp() {
  // Session lookups + room lookups succeed; messages query returns empty.
  const pool = { query: jest.fn(async () => ({ rows: [{ ok: 1 }] })) };
  const { requireAuth } = createMiddleware(pool);
  const app = express();
  app.use(require('cookie-parser')());
  app.use('/api/chat', createChatRouter({ pool, requireAuth }));
  return app;
}

describe('chat token', () => {
  test('GET /token mints a token that carries sid', async () => {
    const app = buildApp();
    const res = await request(app)
      .get('/api/chat/token')
      .set('Authorization', `Bearer ${adminLogin}`);
    expect(res.status).toBe(200);
    const decoded = jwt.verify(res.body.data.token, SECRET);
    expect(decoded.sid).toBe('sess-123'); // regression: was undefined → 401 on REST routes
    expect(decoded.type).toBe('chat');
  });

  test('chat token is accepted as Bearer on the REST messages route', async () => {
    const app = buildApp();
    const tokenRes = await request(app)
      .get('/api/chat/token')
      .set('Authorization', `Bearer ${adminLogin}`);
    const chatToken = tokenRes.body.data.token;

    const res = await request(app)
      .get('/api/chat/rooms/room-1/messages')
      .set('Authorization', `Bearer ${chatToken}`);
    expect(res.status).toBe(200); // sid gate passes; was 401 before the fix
    expect(res.body.success).toBe(true);
  });

  test('a sid-less chat token is rejected (documents the original bug)', async () => {
    const app = buildApp();
    const sidless = jwt.sign(
      { sub: 'org-1', orgId: 'org-1', role: 'role_admin', name: 'Owner', type: 'chat' },
      SECRET,
    );
    const res = await request(app)
      .get('/api/chat/rooms/room-1/messages')
      .set('Authorization', `Bearer ${sidless}`);
    expect(res.status).toBe(401);
  });
});
