'use strict';
/**
 * requireAuth token precedence. On /api/portal the volunteer's vf_portal_token must
 * win over an admin vf_token present in the same browser; elsewhere the admin cookie
 * keeps precedence. Regression for "Volunteer authentication required" on /profile.
 */
process.env.JWT_SECRET = 'test-secret-at-least-32-chars-long-xx';

const jwt = require('jsonwebtoken');
const { createMiddleware } = require('../middleware');

const SECRET = process.env.JWT_SECRET;
const adminToken = jwt.sign({ sub: 'org-1', orgId: 'org-1', role: 'admin', sid: 'admin-sid' }, SECRET);
const volToken   = jwt.sign({ sub: 'vol-1', orgId: 'org-2', role: 'volunteer', email: 'v@x.com', sid: 'vol-sid' }, SECRET);

// Session lookups succeed; nothing else queried for these tokens.
const pool = { query: jest.fn(async () => ({ rows: [{ ok: 1 }] })) };
const { requireAuth } = createMiddleware(pool);

function mockReq({ baseUrl, path, cookies }) {
  return { baseUrl, path, cookies, headers: {}, method: 'GET', socket: {} };
}
function mockRes() {
  const res = { statusCode: 200, body: null };
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (b) => { res.body = b; return res; };
  return res;
}

async function run(req) {
  const res = mockRes();
  let nexted = false;
  await requireAuth(req, res, () => { nexted = true; });
  return { res, nexted };
}

describe('requireAuth token precedence', () => {
  test('portal route: vf_portal_token wins over admin vf_token', async () => {
    const req = mockReq({ baseUrl: '/api/portal', path: '/profile', cookies: { vf_token: adminToken, vf_portal_token: volToken } });
    const { nexted } = await run(req);
    expect(nexted).toBe(true);
    expect(req.user.role).toBe('volunteer');
    expect(req.user.sub).toBe('vol-1');
  });

  test('non-portal route: admin vf_token still wins', async () => {
    const req = mockReq({ baseUrl: '/api/volunteers', path: '/', cookies: { vf_token: adminToken, vf_portal_token: volToken } });
    const { nexted } = await run(req);
    expect(nexted).toBe(true);
    expect(req.user.role).toBe('admin');
  });

  test('portal route with only the admin cookie: authenticates as admin (route layer then rejects non-volunteers)', async () => {
    const req = mockReq({ baseUrl: '/api/portal', path: '/profile', cookies: { vf_token: adminToken } });
    const { nexted } = await run(req);
    expect(nexted).toBe(true);
    expect(req.user.role).toBe('admin');
  });
});
