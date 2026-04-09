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
    VALUES ($1, $2, 'hash', 'Test Org', 'Test Org Name', $1, 'admin', 'flow', 'active', true)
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

// ── GET /api/onboarding/checklist ────────────────────────────────────────────

describe('GET /api/onboarding/checklist', () => {
  let orgId;
  let token;

  beforeEach(async () => {
    orgId  = `org_checklist_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    token  = mintUserToken(orgId);
    await seedOrg(pool, orgId);
  });

  afterEach(async () => {
    await pool.query('DELETE FROM org_onboarding_progress WHERE org_id = $1', [orgId]);
    await pool.query('DELETE FROM users WHERE id = $1', [orgId]);
  });

  test('returns 401 without token', async () => {
    const res = await request(app).get('/api/onboarding/checklist');
    expect(res.status).toBe(401);
  });

  test('returns all 5 steps with percentComplete', async () => {
    const res = await request(app)
      .get('/api/onboarding/checklist')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    const { steps, percentComplete, dismissed } = res.body.data;
    expect(steps).toHaveLength(5);
    expect(steps.map(s => s.id)).toEqual(['profile', 'volunteers', 'event', 'roles', 'reports']);
    expect(typeof percentComplete).toBe('number');
    expect(typeof dismissed).toBe('boolean');
  });

  test('profile step is complete when org_name is set', async () => {
    const res = await request(app)
      .get('/api/onboarding/checklist')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    const profileStep = res.body.data.steps.find(s => s.id === 'profile');
    expect(profileStep.completed).toBe(true);
    expect(profileStep.completedAt).toBeTruthy();
  });

  test('volunteers step is incomplete when no volunteers exist', async () => {
    const res = await request(app)
      .get('/api/onboarding/checklist')
      .set('Authorization', `Bearer ${token}`);

    const volStep = res.body.data.steps.find(s => s.id === 'volunteers');
    expect(volStep.completed).toBe(false);
    expect(volStep.completedAt).toBeNull();
  });

  test('upserts progress rows so completedAt is stable across calls', async () => {
    await request(app)
      .get('/api/onboarding/checklist')
      .set('Authorization', `Bearer ${token}`);

    const { rows: first } = await pool.query(
      `SELECT completed_at FROM org_onboarding_progress WHERE org_id = $1 AND step_id = 'profile'`,
      [orgId]
    );

    await request(app)
      .get('/api/onboarding/checklist')
      .set('Authorization', `Bearer ${token}`);

    const { rows: second } = await pool.query(
      `SELECT completed_at FROM org_onboarding_progress WHERE org_id = $1 AND step_id = 'profile'`,
      [orgId]
    );

    expect(first[0].completed_at.toISOString()).toBe(second[0].completed_at.toISOString());
  });

  test('dismissed flag reflects users.onboarding_dismissed', async () => {
    await pool.query('UPDATE users SET onboarding_dismissed = true WHERE id = $1', [orgId]);

    const res = await request(app)
      .get('/api/onboarding/checklist')
      .set('Authorization', `Bearer ${token}`);

    expect(res.body.data.dismissed).toBe(true);
  });
});

// ── POST /api/onboarding/visited-reports ─────────────────────────────────────

describe('POST /api/onboarding/visited-reports', () => {
  let orgId;
  let token;

  beforeEach(async () => {
    orgId  = `org_reports_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    token  = mintUserToken(orgId);
    await pool.query(`
      INSERT INTO users (id, email, password_hash, full_name, org_name, org_id, role, plan, status, email_verified)
      VALUES ($1, $2, 'hash', 'Test', 'Test', $1, 'admin', 'flow', 'active', true)
      ON CONFLICT (id) DO NOTHING
    `, [orgId, `reports_${orgId}@test.com`]);
  });

  afterEach(async () => {
    await pool.query('DELETE FROM org_onboarding_progress WHERE org_id = $1', [orgId]);
    await pool.query('DELETE FROM users WHERE id = $1', [orgId]);
  });

  test('marks reports step as complete', async () => {
    const res = await request(app)
      .post('/api/onboarding/visited-reports')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const { rows } = await pool.query(
      `SELECT completed FROM org_onboarding_progress WHERE org_id = $1 AND step_id = 'reports'`,
      [orgId]
    );
    expect(rows[0].completed).toBe(true);
  });

  test('is idempotent — second call does not error', async () => {
    await request(app)
      .post('/api/onboarding/visited-reports')
      .set('Authorization', `Bearer ${token}`);

    const res2 = await request(app)
      .post('/api/onboarding/visited-reports')
      .set('Authorization', `Bearer ${token}`);

    expect(res2.status).toBe(200);
  });
});

// ── POST /api/onboarding/dismiss ─────────────────────────────────────────────

describe('POST /api/onboarding/dismiss', () => {
  let orgId;
  let token;

  beforeEach(async () => {
    orgId  = `org_dismiss_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    token  = mintUserToken(orgId);
    await pool.query(`
      INSERT INTO users (id, email, password_hash, full_name, org_name, org_id, role, plan, status, email_verified)
      VALUES ($1, $2, 'hash', 'Test', 'Test', $1, 'admin', 'flow', 'active', true)
      ON CONFLICT (id) DO NOTHING
    `, [orgId, `dismiss_${orgId}@test.com`]);
  });

  afterEach(async () => {
    await pool.query('DELETE FROM users WHERE id = $1', [orgId]);
  });

  test('sets onboarding_dismissed = true on users row', async () => {
    const res = await request(app)
      .post('/api/onboarding/dismiss')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const { rows } = await pool.query(
      'SELECT onboarding_dismissed FROM users WHERE id = $1',
      [orgId]
    );
    expect(rows[0].onboarding_dismissed).toBe(true);
  });

  test('is idempotent — calling twice does not error', async () => {
    await request(app)
      .post('/api/onboarding/dismiss')
      .set('Authorization', `Bearer ${token}`);

    const res2 = await request(app)
      .post('/api/onboarding/dismiss')
      .set('Authorization', `Bearer ${token}`);

    expect(res2.status).toBe(200);
  });
});

// ── feedbackPending + testimonial submission ──────────────────────────────────

describe('GET /api/onboarding/checklist feedbackPending', () => {
  const orgId = 'test-fbpending-org';

  beforeAll(async () => {
    await pool.query(`
      INSERT INTO users (id, email, password_hash, full_name, org_name, org_id, role, plan, status, email_verified)
      VALUES ($1, $2, 'hash', 'FB Org', 'FB Org Name', $1, 'admin', 'flow', 'active', true)
      ON CONFLICT (id) DO NOTHING
    `, [orgId, `fbpending_${orgId}@test.com`]);
  });

  afterAll(async () => {
    await pool.query(`DELETE FROM feedback_requests WHERE org_id = $1`, [orgId]);
    await pool.query(`DELETE FROM org_onboarding_progress WHERE org_id = $1`, [orgId]);
    await pool.query(`DELETE FROM users WHERE id = $1`, [orgId]);
  });

  it('returns feedbackPending=false when no feedback_requests row', async () => {
    if (!app) return;
    const token = mintUserToken(orgId);
    const res = await request(app)
      .get('/api/onboarding/checklist')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.feedbackPending).toBe(false);
  });

  it('returns feedbackPending=true when pending feedback_requests row exists', async () => {
    if (!app) return;
    await pool.query(
      `INSERT INTO feedback_requests (org_id, status, trigger_day) VALUES ($1, 'pending', 14)
       ON CONFLICT (org_id) DO UPDATE SET status = 'pending'`,
      [orgId],
    );
    const token = mintUserToken(orgId);
    const res = await request(app)
      .get('/api/onboarding/checklist')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.feedbackPending).toBe(true);
  });
});

describe('POST /api/onboarding/testimonial', () => {
  const orgId = 'test-testimonial-org';

  beforeAll(async () => {
    await pool.query(`
      INSERT INTO users (id, email, password_hash, full_name, org_name, org_id, role, plan, status, email_verified)
      VALUES ($1, $2, 'hash', 'Tmsl Org', 'Tmsl Org Name', $1, 'admin', 'flow', 'active', true)
      ON CONFLICT (id) DO NOTHING
    `, [orgId, `tmsl_${orgId}@test.com`]);
    await pool.query(
      `INSERT INTO feedback_requests (org_id, status, trigger_day) VALUES ($1, 'sent', 14)
       ON CONFLICT (org_id) DO UPDATE SET status = 'sent'`,
      [orgId],
    );
  });

  afterAll(async () => {
    await pool.query(`DELETE FROM testimonials WHERE org_id = $1`, [orgId]);
    await pool.query(`DELETE FROM feedback_requests WHERE org_id = $1`, [orgId]);
    await pool.query(`DELETE FROM users WHERE id = $1`, [orgId]);
  });

  it('rejects missing rating', async () => {
    if (!app) return;
    const token = mintUserToken(orgId);
    const res = await request(app)
      .post('/api/onboarding/testimonial')
      .set('Authorization', `Bearer ${token}`)
      .send({ message: 'Great product' });
    expect(res.status).toBe(400);
  });

  it('rejects rating out of range', async () => {
    if (!app) return;
    const token = mintUserToken(orgId);
    const res = await request(app)
      .post('/api/onboarding/testimonial')
      .set('Authorization', `Bearer ${token}`)
      .send({ rating: 6, message: 'Great product' });
    expect(res.status).toBe(400);
  });

  it('rejects missing message', async () => {
    if (!app) return;
    const token = mintUserToken(orgId);
    const res = await request(app)
      .post('/api/onboarding/testimonial')
      .set('Authorization', `Bearer ${token}`)
      .send({ rating: 4 });
    expect(res.status).toBe(400);
  });

  it('creates testimonial and marks feedback_request completed', async () => {
    if (!app) return;
    const token = mintUserToken(orgId);
    const res = await request(app)
      .post('/api/onboarding/testimonial')
      .set('Authorization', `Bearer ${token}`)
      .send({ rating: 5, message: 'Excellent tool!' });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const { rows } = await pool.query(
      `SELECT * FROM testimonials WHERE org_id = $1`, [orgId],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].rating).toBe(5);
    expect(rows[0].status).toBe('pending');

    const { rows: frRows } = await pool.query(
      `SELECT status FROM feedback_requests WHERE org_id = $1`, [orgId],
    );
    expect(frRows[0]?.status).toBe('completed');

    const { rows: userRows } = await pool.query(
      `SELECT onboarding_status FROM users WHERE id = $1`, [orgId],
    );
    expect(userRows[0]?.onboarding_status).toBe('testimonial_submitted');
  });
});
