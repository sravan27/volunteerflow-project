'use strict';
require('dotenv').config();
const request = require('supertest');
const jwt     = require('jsonwebtoken');
const { Pool } = require('pg');

const USER_SECRET = process.env.JWT_SECRET || 'test-user-secret';

function mintUserToken(orgId) {
  return jwt.sign(
    { sub: orgId, orgId, role: 'admin', email: 'org@test.com', fullName: 'Test Org' },
    USER_SECRET,
    { expiresIn: '1h' },
  );
}

function mockRequireAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header) return res.status(401).json({ error: 'No token' });
  try {
    const payload = jwt.verify(header.split(' ')[1], USER_SECRET);
    req.user  = { sub: payload.sub, orgId: payload.orgId, role: payload.role };
    req.orgId = payload.orgId;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid token' });
  }
}

let pool;
let app;

beforeAll(async () => {
  pool = new Pool({ connectionString: process.env.DATABASE_URL });

  try {
    const express      = require('express');
    const cookieParser = require('cookie-parser');
    const createOnboardingRouter = require('../routes/onboarding');

    const a = express();
    a.use(express.json());
    a.use(cookieParser());
    a.use('/api/onboarding', createOnboardingRouter({ pool, requireAuth: mockRequireAuth }));
    app = a;
  } catch {
    app = null; // route not yet created; schema tests still work
  }
});

afterAll(async () => { await pool.end(); });

// ── helpers ──────────────────────────────────────────────────────────────────

async function seedOrg(client, orgId) {
  await client.query(`
    INSERT INTO users (id, email, password_hash, full_name, org_name, org_id, role, plan, status, email_verified)
    VALUES ($1, $2, 'hash', 'Test Org', 'Test Org Name', $1, 'admin', 'grow', 'active', true)
    ON CONFLICT (id) DO NOTHING
  `, [orgId, `org_${orgId}@test.com`]);
}

// ── Schema smoke test ─────────────────────────────────────────────────────────

test('org_onboarding_progress table exists', async () => {
  const { rows } = await pool.query(`
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'org_onboarding_progress'
  `);
  expect(rows).toHaveLength(1);
});

test('users.onboarding_dismissed column exists', async () => {
  const { rows } = await pool.query(`
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'onboarding_dismissed'
  `);
  expect(rows).toHaveLength(1);
});
