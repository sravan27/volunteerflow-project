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

const bcrypt   = require('bcryptjs');
const jwt      = require('jsonwebtoken');
const crypto   = require('crypto');
const { generateId } = require('../helpers');

let pool;

beforeAll(async () => {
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

describe('register endpoint', () => {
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
