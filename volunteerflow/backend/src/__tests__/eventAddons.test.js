'use strict';
const request = require('supertest');
const express = require('express');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = 'test-jwt-secret-minimum-32-chars-xxxxxxxxx';

// ── Helpers ──────────────────────────────────────────────────────────────────

function makeToken(orgId = 'org1', role = 'admin') {
  return jwt.sign({ sub: orgId, orgId, email: 'a@b.com', role }, process.env.JWT_SECRET, { expiresIn: '1h' });
}

function authMiddleware(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.replace('Bearer ', '');
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;
    req.orgId = decoded.orgId ?? decoded.sub;
    next();
  } catch {
    res.status(401).json({ success: false, error: 'Unauthorized' });
  }
}

function buildApp(pool, overrides = {}) {
  const app = express();
  // Raw body for webhook verification
  app.use(express.json({
    verify: (req, _res, buf) => { req.rawBody = buf; },
  }));
  const router = require('../routes/event-addons')({
    pool,
    requireAuth: authMiddleware,
    generateId: () => crypto.randomUUID(),
    ADDON_PRICES: { guided_event_launch: { cents: 14900, currency: 'usd', name: 'Guided Event Launch' } },
    stripe: overrides.stripe ?? null,
    ADDON_STRIPE_WEBHOOK_SECRET: 'whsec_test',
    getPayPalAccessToken: overrides.getPayPalAccessToken ?? jest.fn().mockResolvedValue('pp_token'),
    PAYPAL_API_BASE: 'https://api-m.sandbox.paypal.com',
    logAudit: jest.fn(),
    jsn: (v) => (v == null ? null : JSON.stringify(v)),
    ...overrides,
  });
  app.use('/api/event-addons', router);
  return app;
}

function makePool(rows) {
  return { query: jest.fn().mockResolvedValue({ rows }) };
}

// ── Tests: GET /event/:eventId ────────────────────────────────────────────────

describe('GET /api/event-addons/event/:eventId', () => {
  test('returns 401 without token', async () => {
    const pool = makePool([]);
    const res = await request(buildApp(pool)).get('/api/event-addons/event/ev1');
    expect(res.status).toBe(401);
  });

  test('returns null when no purchase exists', async () => {
    const pool = makePool([]);
    const res = await request(buildApp(pool))
      .get('/api/event-addons/event/ev1')
      .set('Authorization', `Bearer ${makeToken()}`);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toBeNull();
  });

  test('returns purchase with intake when both exist', async () => {
    const pool = { query: jest.fn() };
    const purchaseRow = {
      id: 'p1', org_id: 'org1', event_id: 'ev1',
      addon_type: 'guided_event_launch', addon_name: 'Guided Event Launch',
      price_cents: 14900, currency: 'usd', purchased_by_user_id: 'u1',
      payment_status: 'paid', payment_provider: 'stripe',
      provider_payment_id: 'cs_123', status: 'purchased',
      purchased_at: new Date().toISOString(),
      created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    };
    const intakeRow = {
      id: 'i1', purchase_id: 'p1', contact_name: 'Jane', contact_email: 'jane@test.com',
      contact_phone: '', event_goal: 'Run a great fundraiser', estimated_volunteer_count: 20,
      support_topics: ['Setup & Configuration'], preferred_times: 'Mornings',
      notes: '', submitted_at: new Date().toISOString(),
      created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    };
    pool.query
      .mockResolvedValueOnce({ rows: [purchaseRow] })   // purchase SELECT
      .mockResolvedValueOnce({ rows: [intakeRow] });    // intake SELECT
    const res = await request(buildApp(pool))
      .get('/api/event-addons/event/ev1')
      .set('Authorization', `Bearer ${makeToken()}`);
    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe('p1');
    expect(res.body.data.intake.contactName).toBe('Jane');
  });
});

// ── Tests: PUT /:id/intake ────────────────────────────────────────────────────

describe('PUT /api/event-addons/:id/intake', () => {
  test('returns 401 without token', async () => {
    const pool = makePool([]);
    const res = await request(buildApp(pool)).put('/api/event-addons/p1/intake').send({});
    expect(res.status).toBe(401);
  });

  test('returns 403 for non-admin role without manage_events', async () => {
    const pool = { query: jest.fn() };
    // Purchase exists and belongs to org
    pool.query
      .mockResolvedValueOnce({ rows: [{ id: 'p1', org_id: 'org1', event_id: 'ev1', payment_status: 'paid' }] })
      // org_roles permissions lookup
      .mockResolvedValueOnce({ rows: [{ permissions: { manage_events: false } }] });
    const res = await request(buildApp(pool))
      .put('/api/event-addons/p1/intake')
      .set('Authorization', `Bearer ${makeToken('org1', 'role_viewer')}`)
      .send({ contactName: 'Jane', contactEmail: 'j@t.com', eventGoal: 'Test' });
    expect(res.status).toBe(403);
  });

  test('returns 400 when purchase not paid', async () => {
    const pool = makePool([{ id: 'p1', org_id: 'org1', event_id: 'ev1', payment_status: 'pending' }]);
    const res = await request(buildApp(pool))
      .put('/api/event-addons/p1/intake')
      .set('Authorization', `Bearer ${makeToken()}`);
    expect(res.status).toBe(400);
  });

  test('upserts intake and returns intake_submitted status', async () => {
    const pool = { query: jest.fn() };
    pool.query
      .mockResolvedValueOnce({ rows: [{ id: 'p1', org_id: 'org1', event_id: 'ev1', payment_status: 'paid' }] })
      .mockResolvedValueOnce({ rows: [] })  // upsert intake
      .mockResolvedValueOnce({ rows: [{ id: 'p1', status: 'intake_submitted' }] }); // update purchase status
    const res = await request(buildApp(pool))
      .put('/api/event-addons/p1/intake')
      .set('Authorization', `Bearer ${makeToken()}`)
      .send({
        contactName: 'Jane', contactEmail: 'jane@test.com',
        contactPhone: '', eventGoal: 'Run a fundraiser',
        estimatedVolunteerCount: 30, supportTopics: ['Setup & Configuration'],
        preferredTimes: 'Mornings', notes: '',
      });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });
});

// ── Tests: PUT /:id/status ────────────────────────────────────────────────────

describe('PUT /api/event-addons/:id/status', () => {
  test('rejects invalid status', async () => {
    const pool = makePool([{ id: 'p1', org_id: 'org1', payment_status: 'paid' }]);
    const res = await request(buildApp(pool))
      .put('/api/event-addons/p1/status')
      .set('Authorization', `Bearer ${makeToken()}`)
      .send({ status: 'banana' });
    expect(res.status).toBe(400);
  });

  test('updates status and returns updated purchase', async () => {
    const pool = { query: jest.fn() };
    pool.query
      .mockResolvedValueOnce({ rows: [{ id: 'p1', org_id: 'org1', payment_status: 'paid', status: 'intake_submitted' }] })
      .mockResolvedValueOnce({ rows: [{ id: 'p1', org_id: 'org1', payment_status: 'paid', status: 'scheduling_requested', addon_type: 'guided_event_launch', addon_name: 'Guided Event Launch', price_cents: 14900, currency: 'usd', purchased_by_user_id: 'u1', payment_provider: 'stripe', provider_payment_id: null, purchased_at: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() }] });
    const res = await request(buildApp(pool))
      .put('/api/event-addons/p1/status')
      .set('Authorization', `Bearer ${makeToken()}`)
      .send({ status: 'scheduling_requested' });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('scheduling_requested');
  });
});

// ── Tests: follow-up statuses ─────────────────────────────────────────────────

describe('PUT /api/event-addons/:id/status — follow-up statuses', () => {
  test('accepts follow_up_scheduled as valid status', async () => {
    const pool = { query: jest.fn() };
    pool.query
      .mockResolvedValueOnce({ rows: [{ id: 'p1', org_id: 'org1', payment_status: 'paid', status: 'completed' }] })
      .mockResolvedValueOnce({ rows: [{ id: 'p1', org_id: 'org1', payment_status: 'paid', status: 'follow_up_scheduled', addon_type: 'guided_event_launch', addon_name: 'Guided Event Launch', price_cents: 14900, currency: 'usd', purchased_by_user_id: 'u1', payment_provider: 'stripe', provider_payment_id: null, plan_tier: 'impact', purchased_at: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() }] });
    const res = await request(buildApp(pool))
      .put('/api/event-addons/p1/status')
      .set('Authorization', `Bearer ${makeToken()}`)
      .send({ status: 'follow_up_scheduled' });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('follow_up_scheduled');
  });

  test('accepts follow_up_completed as valid status', async () => {
    const pool = { query: jest.fn() };
    pool.query
      .mockResolvedValueOnce({ rows: [{ id: 'p1', org_id: 'org1', payment_status: 'paid', status: 'follow_up_scheduled' }] })
      .mockResolvedValueOnce({ rows: [{ id: 'p1', org_id: 'org1', payment_status: 'paid', status: 'follow_up_completed', addon_type: 'guided_event_launch', addon_name: 'Guided Event Launch', price_cents: 14900, currency: 'usd', purchased_by_user_id: 'u1', payment_provider: 'stripe', provider_payment_id: null, plan_tier: 'impact', purchased_at: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() }] });
    const res = await request(buildApp(pool))
      .put('/api/event-addons/p1/status')
      .set('Authorization', `Bearer ${makeToken()}`)
      .send({ status: 'follow_up_completed' });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('follow_up_completed');
  });
});

// ── Tests: planTier in GET response ──────────────────────────────────────────

describe('GET /api/event-addons/event/:eventId — planTier field', () => {
  test('returns planTier from purchase row', async () => {
    const pool = { query: jest.fn() };
    const purchaseRow = {
      id: 'p1', org_id: 'org1', event_id: 'ev1',
      addon_type: 'guided_event_launch', addon_name: 'Guided Event Launch',
      price_cents: 14900, currency: 'usd', purchased_by_user_id: 'u1',
      payment_status: 'paid', payment_provider: 'stripe',
      provider_payment_id: 'cs_123', status: 'completed',
      plan_tier: 'impact',
      purchased_at: new Date().toISOString(),
      created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    };
    pool.query
      .mockResolvedValueOnce({ rows: [purchaseRow] })
      .mockResolvedValueOnce({ rows: [] }); // no intake
    const res = await request(buildApp(pool))
      .get('/api/event-addons/event/ev1')
      .set('Authorization', `Bearer ${makeToken()}`);
    expect(res.status).toBe(200);
    expect(res.body.data.planTier).toBe('impact');
  });
});

// ── Tests: plan_tier captured at Stripe checkout ──────────────────────────────

describe('POST /api/event-addons/stripe/checkout — plan_tier capture', () => {
  test('captures user plan as plan_tier in INSERT (flow tier)', async () => {
    const pool = { query: jest.fn() };
    pool.query
      .mockResolvedValueOnce({ rows: [{ stripe_customer_id: null, email: 'a@b.com', plan: 'flow' }] }) // users query (moved up)
      .mockResolvedValueOnce({ rows: [{ id: 'ev1', title: 'Test Event' }] })                           // event check
      .mockResolvedValueOnce({ rows: [] })                                                              // no existing purchase
      .mockResolvedValueOnce({ rows: [] })                                                              // INSERT
      .mockResolvedValueOnce({ rows: [] });                                                             // UPDATE session ID

    const stripe = {
      checkout: {
        sessions: {
          create: jest.fn().mockResolvedValue({ url: 'https://checkout.stripe.com/test', id: 'cs_test' }),
        },
      },
    };

    const res = await request(buildApp(pool, { stripe }))
      .post('/api/event-addons/stripe/checkout')
      .set('Authorization', `Bearer ${makeToken()}`)
      .send({ eventId: 'ev1' });

    expect(res.status).toBe(200);
    const insertCall = pool.query.mock.calls.find(
      call => typeof call[0] === 'string' && call[0].includes('INSERT INTO event_addon_purchases')
    );
    expect(insertCall).toBeDefined();
    expect(insertCall[1]).toContain('flow');
  });

  test('defaults plan_tier to launch when plan is missing', async () => {
    const pool = { query: jest.fn() };
    pool.query
      .mockResolvedValueOnce({ rows: [{ stripe_customer_id: null, email: 'a@b.com', plan: undefined }] })
      .mockResolvedValueOnce({ rows: [{ id: 'ev1', title: 'Test Event' }] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });

    const stripe = {
      checkout: {
        sessions: {
          create: jest.fn().mockResolvedValue({ url: 'https://checkout.stripe.com/test', id: 'cs_test' }),
        },
      },
    };

    const res = await request(buildApp(pool, { stripe }))
      .post('/api/event-addons/stripe/checkout')
      .set('Authorization', `Bearer ${makeToken()}`)
      .send({ eventId: 'ev1' });

    expect(res.status).toBe(200);
    const insertCall = pool.query.mock.calls.find(
      call => typeof call[0] === 'string' && call[0].includes('INSERT INTO event_addon_purchases')
    );
    expect(insertCall).toBeDefined();
    expect(insertCall[1]).toContain('launch');
  });
});

// ── Tests: plan_tier captured at PayPal checkout ──────────────────────────────

describe('POST /api/event-addons/paypal/create-order — plan_tier capture', () => {
  test('captures user plan as plan_tier in INSERT (impact tier)', async () => {
    const pool = { query: jest.fn() };
    pool.query
      .mockResolvedValueOnce({ rows: [{ stripe_customer_id: null, email: 'a@b.com', plan: 'impact' }] }) // users query (new)
      .mockResolvedValueOnce({ rows: [{ id: 'ev1' }] })                                                   // event check
      .mockResolvedValueOnce({ rows: [] })                                                                 // no existing purchase
      .mockResolvedValueOnce({ rows: [] })                                                                 // INSERT
      .mockResolvedValueOnce({ rows: [] });                                                                // UPDATE order ID

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({ id: 'PP_ORDER_123' }),
    });

    const res = await request(buildApp(pool))
      .post('/api/event-addons/paypal/create-order')
      .set('Authorization', `Bearer ${makeToken()}`)
      .send({ eventId: 'ev1' });

    expect(res.status).toBe(200);
    const insertCall = pool.query.mock.calls.find(
      call => typeof call[0] === 'string' && call[0].includes('INSERT INTO event_addon_purchases')
    );
    expect(insertCall).toBeDefined();
    expect(insertCall[1]).toContain('impact');
  });
});
