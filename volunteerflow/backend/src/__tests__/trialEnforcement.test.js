'use strict';
require('dotenv').config();
const request = require('supertest');
const express = require('express');
const { Pool } = require('pg');
const { validate, schemas } = require('../middleware/validate');

// ── Schema unit tests (no DB needed) ─────────────────────────────────────────

describe('register schema', () => {
  function buildApp() {
    const app = express();
    app.use(express.json());
    app.post('/register', validate(schemas.auth.register), (req, res) => {
      res.json({ body: req.body });
    });
    return app;
  }

  it('accepts plan and billingCycle', async () => {
    const res = await request(buildApp())
      .post('/register')
      .send({ fullName: 'Jane', email: 'jane@test.com', password: 'password123', orgName: 'Org', plan: 'flow', billingCycle: 'yearly' });
    expect(res.status).toBe(200);
    expect(res.body.body.plan).toBe('flow');
    expect(res.body.body.billingCycle).toBe('yearly');
  });

  it('defaults plan to launch and billingCycle to monthly', async () => {
    const res = await request(buildApp())
      .post('/register')
      .send({ fullName: 'Jane', email: 'jane@test.com', password: 'password123', orgName: 'Org' });
    expect(res.status).toBe(200);
    expect(res.body.body.plan).toBe('launch');
    expect(res.body.body.billingCycle).toBe('monthly');
  });

  it('rejects invalid plan value', async () => {
    const res = await request(buildApp())
      .post('/register')
      .send({ fullName: 'Jane', email: 'jane@test.com', password: 'password123', orgName: 'Org', plan: 'enterprise' });
    expect(res.status).toBe(400);
  });
});

// ── Integration tests (need real DB) ─────────────────────────────────────────
// These tests register a user and verify the response + DB state.
// Skipped automatically when DATABASE_URL is missing (e.g. CI without a test DB).

const crypto   = require('crypto');

const describeIfDb = process.env.DATABASE_URL ? describe : describe.skip;
let pool;

beforeAll(async () => {
  if (!process.env.DATABASE_URL) return;
  pool = new Pool({ connectionString: process.env.DATABASE_URL });
});
afterAll(async () => {
  if (pool) await pool.end();
});

// Build a minimal express app that mounts only the auth router
function buildAuthApp(pool) {
  const { createMiddleware } = require('../middleware');
  const { requireAuth } = createMiddleware(pool);
  const rateLimit = require('express-rate-limit');
  const writeLimiter = rateLimit({ windowMs: 60_000, max: 100, skip: () => true });
  const createAuthRouter = require('../routes/auth');
  const cookieParser = require('cookie-parser');
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/auth', createAuthRouter({
    pool,
    requireAuth,
    writeLimiter,
    seedOrgMessageTemplates: () => Promise.resolve(),
    io: { to: () => ({ emit: () => {} }) },
  }));
  return app;
}

describeIfDb('register endpoint', () => {
  let app;
  const testEmail = `trial_test_${Date.now()}@test.com`;

  beforeAll(() => {
    app = buildAuthApp(pool);
  });

  afterAll(async () => {
    await pool.query('DELETE FROM users WHERE email = $1', [testEmail]);
  });

  it('stores plan and trial_end_date on register', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ fullName: 'Trial User', email: testEmail, password: 'password123', orgName: 'Test Org', plan: 'flow', billingCycle: 'yearly' });
    expect(res.status).toBe(201);
    expect(res.body.data.user.plan).toBe('flow');
    expect(res.body.data.user.trialEndDate).toBeTruthy();

    const { rows } = await pool.query('SELECT plan, billing_cycle, trial_end_date FROM users WHERE email = $1', [testEmail]);
    expect(rows[0].plan).toBe('flow');
    expect(rows[0].billing_cycle).toBe('yearly');
    expect(rows[0].trial_end_date).toBeTruthy();
    const trialEnd = new Date(rows[0].trial_end_date);
    const daysDiff = (trialEnd - Date.now()) / (1000 * 60 * 60 * 24);
    expect(daysDiff).toBeGreaterThan(28);
    expect(daysDiff).toBeLessThan(31);
  });
});

describeIfDb('requireActiveSubscription middleware', () => {
  const { createMiddleware } = require('../middleware');
  const jwt = require('jsonwebtoken');
  const JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

  function buildProtectedApp(pool) {
    const { requireAuth, requireActiveSubscription } = createMiddleware(pool);
    const cookieParser = require('cookie-parser');
    const app = express();
    app.use(express.json());
    app.use(cookieParser());
    app.use(requireAuth);
    app.use(requireActiveSubscription);
    app.get('/api/data', (req, res) => res.json({ ok: true }));
    return app;
  }

  // requireAuth now rejects sid-less JWTs (revocation guard).
  // Every minted token therefore needs a matching user_sessions row.
  function mintToken(userId, sid) {
    return jwt.sign(
      { sub: userId, orgId: userId, role: 'admin', email: 'x@test.com', sid },
      JWT_SECRET,
      { expiresIn: '1h' }
    );
  }

  async function seedSession(userId) {
    const sid = `usess_${userId}`;
    await pool.query(
      `INSERT INTO user_sessions (id, user_id) VALUES ($1, $2)`,
      [sid, userId]
    );
    return sid;
  }

  it('returns 402 when trial is expired and no active subscription', async () => {
    const userId = `trial_mw_${Date.now()}`;
    await pool.query(
      `INSERT INTO users (id, email, password_hash, full_name, org_name, org_id, role, plan, trial_end_date, email_verified)
       VALUES ($1, $2, 'hash', 'Test', 'TestOrg', $1, 'admin', 'launch', NOW() - INTERVAL '1 day', true)`,
      [userId, `${userId}@test.com`]
    );
    try {
      const sid = await seedSession(userId);
      const app = buildProtectedApp(pool);
      const res = await request(app)
        .get('/api/data')
        .set('Authorization', `Bearer ${mintToken(userId, sid)}`);
      expect(res.status).toBe(402);
      expect(res.body.error).toBe('trial_expired');
    } finally {
      await pool.query('DELETE FROM users WHERE id = $1', [userId]);
    }
  });

  it('allows through when trial is still active', async () => {
    const userId = `trial_active_${Date.now()}`;
    await pool.query(
      `INSERT INTO users (id, email, password_hash, full_name, org_name, org_id, role, plan, trial_end_date, email_verified)
       VALUES ($1, $2, 'hash', 'Test', 'TestOrg', $1, 'admin', 'launch', NOW() + INTERVAL '10 days', true)`,
      [userId, `${userId}@test.com`]
    );
    try {
      const sid = await seedSession(userId);
      const app = buildProtectedApp(pool);
      const res = await request(app)
        .get('/api/data')
        .set('Authorization', `Bearer ${mintToken(userId, sid)}`);
      expect(res.status).toBe(200);
    } finally {
      await pool.query('DELETE FROM users WHERE id = $1', [userId]);
    }
  });

  it('allows through when subscription is active (even if trial expired)', async () => {
    const userId = `trial_subbed_${Date.now()}`;
    await pool.query(
      `INSERT INTO users (id, email, password_hash, full_name, org_name, org_id, role, plan, trial_end_date, subscription_status, email_verified)
       VALUES ($1, $2, 'hash', 'Test', 'TestOrg', $1, 'admin', 'launch', NOW() - INTERVAL '5 days', 'active', true)`,
      [userId, `${userId}@test.com`]
    );
    try {
      const sid = await seedSession(userId);
      const app = buildProtectedApp(pool);
      const res = await request(app)
        .get('/api/data')
        .set('Authorization', `Bearer ${mintToken(userId, sid)}`);
      expect(res.status).toBe(200);
    } finally {
      await pool.query('DELETE FROM users WHERE id = $1', [userId]);
    }
  });

  it('allows through when no trial_end_date is set (legacy accounts)', async () => {
    const userId = `trial_legacy_${Date.now()}`;
    await pool.query(
      `INSERT INTO users (id, email, password_hash, full_name, org_name, org_id, role, plan, email_verified)
       VALUES ($1, $2, 'hash', 'Test', 'TestOrg', $1, 'admin', 'launch', true)`,
      [userId, `${userId}@test.com`]
    );
    try {
      const sid = await seedSession(userId);
      const app = buildProtectedApp(pool);
      const res = await request(app)
        .get('/api/data')
        .set('Authorization', `Bearer ${mintToken(userId, sid)}`);
      expect(res.status).toBe(200);
    } finally {
      await pool.query('DELETE FROM users WHERE id = $1', [userId]);
    }
  });
});
