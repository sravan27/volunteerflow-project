'use strict';
require('dotenv').config();
const request = require('supertest');
const express = require('express');
const jwt     = require('jsonwebtoken');
const path    = require('path');
const { Pool } = require('pg');

const USER_SECRET = process.env.JWT_SECRET || 'test-user-secret';
const TEST_ORG_ID = 'test-nonprofit-org-' + Date.now();

function mintToken(orgId) {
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

  // Insert a test user row so UPDATE has something to hit
  await pool.query(
    `INSERT INTO users (id, email, password_hash, full_name, org_name, org_id, role, plan, status, email_verified)
     VALUES ($1, $2, 'hash', 'Test Org', 'Test Org Name', $1, 'admin', 'flow', 'active', true)
     ON CONFLICT (id) DO NOTHING`,
    [TEST_ORG_ID, `${TEST_ORG_ID}@test.com`]
  );

  const createSettingsRouter = require('../routes/settings');
  app = express();
  app.use(express.json());
  app.use(createSettingsRouter({ pool, requireAuth: mockRequireAuth, writeLimiter: (_req, _res, next) => next() }));
});

afterAll(async () => {
  await pool.query('DELETE FROM users WHERE id = $1', [TEST_ORG_ID]);
  await pool.end();
  // Clean up any files written to disk during tests
  const fs   = require('fs');
  const path = require('path');
  const uploadDir = path.join(__dirname, '../../../uploads/tax-forms');
  if (fs.existsSync(uploadDir)) {
    for (const f of fs.readdirSync(uploadDir)) {
      if (f.startsWith(TEST_ORG_ID)) fs.unlinkSync(path.join(uploadDir, f));
    }
  }
});

describe('POST /settings/nonprofit-docs', () => {
  const token = () => mintToken(TEST_ORG_ID);

  it('returns 401 without auth', async () => {
    const res = await request(app).post('/settings/nonprofit-docs');
    expect(res.status).toBe(401);
  });

  it('returns 400 when neither einNumber nor file is provided', async () => {
    const res = await request(app)
      .post('/settings/nonprofit-docs')
      .set('Authorization', `Bearer ${token()}`);
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('persists einNumber when provided without a file', async () => {
    const res = await request(app)
      .post('/settings/nonprofit-docs')
      .set('Authorization', `Bearer ${token()}`)
      .field('einNumber', '12-3456789');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const { rows } = await pool.query('SELECT ein_number FROM users WHERE id = $1', [TEST_ORG_ID]);
    expect(rows[0].ein_number).toBe('12-3456789');
  });

  it('persists tax_form_path when a PDF is uploaded', async () => {
    const res = await request(app)
      .post('/settings/nonprofit-docs')
      .set('Authorization', `Bearer ${token()}`)
      .attach('taxForm', path.join(__dirname, 'fixtures/sample.pdf'));
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const { rows } = await pool.query('SELECT tax_form_path FROM users WHERE id = $1', [TEST_ORG_ID]);
    expect(rows[0].tax_form_path).toBeTruthy();
    expect(rows[0].tax_form_path).toContain(TEST_ORG_ID);
  });

  it('returns 400 for a disallowed file type', async () => {
    const res = await request(app)
      .post('/settings/nonprofit-docs')
      .set('Authorization', `Bearer ${token()}`)
      .attach('taxForm', path.join(__dirname, 'fixtures/sample.txt'));
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });
});
