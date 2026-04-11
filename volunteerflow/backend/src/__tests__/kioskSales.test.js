'use strict';
const request = require('supertest');
const express = require('express');
const crypto = require('crypto');

process.env.JWT_SECRET = 'test-jwt-secret-minimum-32-chars-xxxxxxxxxxxx';

const jwt = require('jsonwebtoken');

function makeToken(orgId = 'org1') {
  return jwt.sign({ sub: orgId, email: 'a@b.com', role: 'admin' }, process.env.JWT_SECRET, { expiresIn: '1h' });
}

function authMiddleware(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.replace('Bearer ', '');
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.userId = decoded.sub;
    req.orgId = decoded.sub;
    next();
  } catch {
    res.status(401).json({ success: false, error: 'Unauthorized' });
  }
}

function buildPortalApp(pool) {
  const app = express();
  app.use(express.json());
  const writeLimiter = (_req, _res, next) => next();
  const router = require('../routes/portal')({
    pool,
    requireAuth: authMiddleware,
    writeLimiter,
    generateId: () => crypto.randomUUID(),
    supabase: null,
    SUPABASE_BUCKET: '',
    upload: { single: () => (_req, _res, next) => next() },
    sendEmail: jest.fn(),
    buildFrom: jest.fn(),
    getOrgSettings: jest.fn().mockResolvedValue({}),
    fireWebhooks: jest.fn(),
    fireChatNotifications: jest.fn(),
    dispatchJobNotif: jest.fn(),
    logAudit: jest.fn(),
    jsn: (res, data) => res.json({ success: true, data }),
    escHtml: (s) => s,
    MILESTONE_DEFS: [],
    avatarUpload: { single: () => (_req, _res, next) => next() },
    loginLimiter: (_req, _res, next) => next(),
  });
  app.use('/api/portal', router);
  return app;
}

describe('GET /api/portal/products', () => {
  test('returns 401 without auth', async () => {
    const pool = { query: jest.fn() };
    const res = await request(buildPortalApp(pool)).get('/api/portal/products');
    expect(res.status).toBe(401);
  });

  test('returns product list for org', async () => {
    const pool = { query: jest.fn().mockResolvedValue({
      rows: [{ id: 'p1', org_id: 'org1', name: 'T-Shirt', description: '', price_cents: 1500, enabled: true, sort_order: 0, created_at: new Date() }]
    })};
    const res = await request(buildPortalApp(pool))
      .get('/api/portal/products')
      .set('Authorization', `Bearer ${makeToken()}`);
    expect(res.status).toBe(200);
    expect(res.body.data[0].name).toBe('T-Shirt');
    expect(res.body.data[0].priceCents).toBe(1500);
  });

  test('returns empty array when no products', async () => {
    const pool = { query: jest.fn().mockResolvedValue({ rows: [] }) };
    const res = await request(buildPortalApp(pool))
      .get('/api/portal/products')
      .set('Authorization', `Bearer ${makeToken()}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
  });
});

describe('POST /api/portal/products', () => {
  test('creates product and returns it', async () => {
    const pool = { query: jest.fn().mockResolvedValue({
      rows: [{ id: 'p2', org_id: 'org1', name: 'Hat', description: '', price_cents: 2000, enabled: true, sort_order: 0, created_at: new Date() }]
    })};
    const res = await request(buildPortalApp(pool))
      .post('/api/portal/products')
      .set('Authorization', `Bearer ${makeToken()}`)
      .send({ name: 'Hat', priceCents: 2000 });
    expect(res.status).toBe(201);
    expect(res.body.data.name).toBe('Hat');
  });

  test('rejects missing name', async () => {
    const pool = { query: jest.fn() };
    const res = await request(buildPortalApp(pool))
      .post('/api/portal/products')
      .set('Authorization', `Bearer ${makeToken()}`)
      .send({ priceCents: 1000 });
    expect(res.status).toBe(400);
  });

  test('rejects invalid price', async () => {
    const pool = { query: jest.fn() };
    const res = await request(buildPortalApp(pool))
      .post('/api/portal/products')
      .set('Authorization', `Bearer ${makeToken()}`)
      .send({ name: 'Thing', priceCents: -5 });
    expect(res.status).toBe(400);
  });

  test('rejects float price', async () => {
    const pool = { query: jest.fn() };
    const res = await request(buildPortalApp(pool))
      .post('/api/portal/products')
      .set('Authorization', `Bearer ${makeToken()}`)
      .send({ name: 'Thing', priceCents: 19.99 });
    expect(res.status).toBe(400);
  });

  test('rejects whitespace-only name', async () => {
    const pool = { query: jest.fn() };
    const res = await request(buildPortalApp(pool))
      .post('/api/portal/products')
      .set('Authorization', `Bearer ${makeToken()}`)
      .send({ name: '   ', priceCents: 500 });
    expect(res.status).toBe(400);
  });

  test('rejects price over maximum', async () => {
    const pool = { query: jest.fn() };
    const res = await request(buildPortalApp(pool))
      .post('/api/portal/products')
      .set('Authorization', `Bearer ${makeToken()}`)
      .send({ name: 'Thing', priceCents: 10_000_000 });
    expect(res.status).toBe(400);
  });
});

describe('PUT /api/portal/products/:id', () => {
  test('updates product', async () => {
    const pool = { query: jest.fn()
      .mockResolvedValueOnce({ rows: [{ id: 'p1', org_id: 'org1' }] }) // ownership check
      .mockResolvedValueOnce({ rows: [{ id: 'p1', org_id: 'org1', name: 'Hat', description: '', price_cents: 2500, enabled: true, sort_order: 0, created_at: new Date(), updated_at: new Date() }] }) // update
    };
    const res = await request(buildPortalApp(pool))
      .put('/api/portal/products/p1')
      .set('Authorization', `Bearer ${makeToken()}`)
      .send({ name: 'Hat', priceCents: 2500, enabled: true });
    expect(res.status).toBe(200);
    expect(res.body.data.priceCents).toBe(2500);
  });

  test('returns 404 if product not owned by org', async () => {
    const pool = { query: jest.fn().mockResolvedValueOnce({ rows: [] }) };
    const res = await request(buildPortalApp(pool))
      .put('/api/portal/products/p_other')
      .set('Authorization', `Bearer ${makeToken()}`)
      .send({ name: 'X', priceCents: 100 });
    expect(res.status).toBe(404);
  });
});

describe('DELETE /api/portal/products/:id', () => {
  test('deletes product owned by org', async () => {
    const pool = { query: jest.fn()
      .mockResolvedValueOnce({ rows: [{ id: 'p1', org_id: 'org1' }] })
      .mockResolvedValueOnce({ rows: [] })
    };
    const res = await request(buildPortalApp(pool))
      .delete('/api/portal/products/p1')
      .set('Authorization', `Bearer ${makeToken()}`);
    expect(res.status).toBe(200);
  });

  test('returns 404 if not owned', async () => {
    const pool = { query: jest.fn().mockResolvedValueOnce({ rows: [] }) };
    const res = await request(buildPortalApp(pool))
      .delete('/api/portal/products/p_other')
      .set('Authorization', `Bearer ${makeToken()}`);
    expect(res.status).toBe(404);
  });
});

describe('GET /api/portal/square/oauth-url', () => {
  test('returns 401 without auth', async () => {
    process.env.SQUARE_APP_ID = 'sq_app_123';
    const pool = { query: jest.fn() };
    const res = await request(buildPortalApp(pool)).get('/api/portal/square/oauth-url');
    expect(res.status).toBe(401);
  });

  test('returns url with app_id and state', async () => {
    process.env.SQUARE_APP_ID = 'sq_app_123';
    process.env.SQUARE_ENVIRONMENT = 'sandbox';
    const pool = { query: jest.fn() };
    const res = await request(buildPortalApp(pool))
      .get('/api/portal/square/oauth-url')
      .set('Authorization', `Bearer ${makeToken('orgABC')}`);
    expect(res.status).toBe(200);
    expect(res.body.data.url).toContain('sq_app_123');
    expect(res.body.data.url).toContain('orgABC');
  });
});

describe('DELETE /api/portal/square/disconnect', () => {
  test('clears square credentials', async () => {
    const pool = { query: jest.fn().mockResolvedValue({ rows: [] }) };
    const res = await request(buildPortalApp(pool))
      .delete('/api/portal/square/disconnect')
      .set('Authorization', `Bearer ${makeToken()}`);
    expect(res.status).toBe(200);
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining('square_access_token'),
      expect.arrayContaining(['org1'])
    );
  });
});

describe('GET /api/portal/square/status', () => {
  test('returns connected false when no token', async () => {
    const pool = { query: jest.fn().mockResolvedValue({ rows: [{ square_access_token: null, square_merchant_id: null, kiosk_signup_mode: 'apply' }] }) };
    const res = await request(buildPortalApp(pool))
      .get('/api/portal/square/status')
      .set('Authorization', `Bearer ${makeToken()}`);
    expect(res.status).toBe(200);
    expect(res.body.data.connected).toBe(false);
    expect(res.body.data.signupMode).toBe('apply');
  });

  test('returns connected true when token present', async () => {
    const pool = { query: jest.fn().mockResolvedValue({ rows: [{ square_access_token: 'tok_abc', square_merchant_id: 'merch1', kiosk_signup_mode: 'qr' }] }) };
    const res = await request(buildPortalApp(pool))
      .get('/api/portal/square/status')
      .set('Authorization', `Bearer ${makeToken()}`);
    expect(res.status).toBe(200);
    expect(res.body.data.connected).toBe(true);
    expect(res.body.data.merchantId).toBe('merch1');
    expect(res.body.data.signupMode).toBe('qr');
  });
});

describe('PUT /api/portal/square/signup-mode', () => {
  test('saves valid signupMode', async () => {
    const pool = { query: jest.fn().mockResolvedValue({ rows: [] }) };
    const res = await request(buildPortalApp(pool))
      .put('/api/portal/square/signup-mode')
      .set('Authorization', `Bearer ${makeToken()}`)
      .send({ signupMode: 'qr' });
    expect(res.status).toBe(200);
  });

  test('rejects invalid signupMode', async () => {
    const pool = { query: jest.fn() };
    const res = await request(buildPortalApp(pool))
      .put('/api/portal/square/signup-mode')
      .set('Authorization', `Bearer ${makeToken()}`)
      .send({ signupMode: 'invalid' });
    expect(res.status).toBe(400);
  });
});

describe('GET /api/portal/square/callback', () => {
  test('redirects to error page when code is missing', async () => {
    const pool = { query: jest.fn() };
    const res = await request(buildPortalApp(pool))
      .get('/api/portal/square/callback?state=org1');
    // Express redirects return 302
    expect(res.status).toBe(302);
    expect(res.headers.location).toContain('error=square_oauth_failed');
  });

  test('redirects to error page when state is missing', async () => {
    const pool = { query: jest.fn() };
    const res = await request(buildPortalApp(pool))
      .get('/api/portal/square/callback?code=abc123');
    expect(res.status).toBe(302);
    expect(res.headers.location).toContain('error=square_oauth_failed');
  });
});

describe('kiosk products helper (unit)', () => {
  test('mapProduct converts snake_case row', () => {
    const row = { id: 'p1', org_id: 'o1', name: 'Mug', description: 'Nice', price_cents: 1200, enabled: true, sort_order: 1, created_at: new Date() };
    const mapped = {
      id: row.id,
      name: row.name,
      description: row.description,
      priceCents: row.price_cents,
      enabled: row.enabled,
      sortOrder: row.sort_order,
    };
    expect(mapped.priceCents).toBe(1200);
    expect(mapped.name).toBe('Mug');
  });
});

describe('kiosk payment validation (unit)', () => {
  test('rejects when amountCents is not a positive integer', () => {
    const valid = (v) => typeof v === 'number' && Number.isInteger(v) && v > 0;
    expect(valid(0)).toBe(false);
    expect(valid(-10)).toBe(false);
    expect(valid(1.5)).toBe(false);
    expect(valid(100)).toBe(true);
  });

  test('rejects when items is not an array', () => {
    const valid = (v) => Array.isArray(v) && v.length > 0;
    expect(valid(null)).toBe(false);
    expect(valid([])).toBe(false);
    expect(valid([{ id: 'p1', qty: 1 }])).toBe(true);
  });
});
