# Guided Event Launch — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a $149 per-event paid add-on called "Guided Event Launch" that allows org admins to book a 1-on-1 session with a VolunteerFlow event expert, with Stripe + PayPal checkout, an intake form, and staff workflow management.

**Architecture:** New `event_addon_purchases` + `event_addon_intake` tables; dedicated `/api/event-addons` route module; `GuidedEventLaunchCard` component inserted into the existing `EventDetail` view; "Add-ons" tab on the staff org detail page.

**Tech Stack:** Node.js/Express backend (factory router pattern), PostgreSQL (pg Pool), Stripe `mode: 'payment'` Checkout, PayPal Orders v2 API, Next.js 14 / TypeScript frontend, `@paypal/react-paypal-js`.

---

## File Map

| File | Action | Purpose |
|------|--------|---------|
| `backend/src/db.js` | Modify | Add two new tables + indexes |
| `backend/src/config/addons.js` | Create | Centralized add-on price config |
| `backend/src/routes/event-addons.js` | Create | Full route module (GET, Stripe, PayPal, intake, status) |
| `backend/src/index.js` | Modify | Require + mount `/api/event-addons` |
| `backend/src/staff/orgs.js` | Modify | Add GET + PATCH add-on endpoints |
| `backend/src/__tests__/eventAddons.test.js` | Create | Supertest tests for the add-on route |
| `frontend/src/lib/addons.config.ts` | Create | Frontend price/display config |
| `frontend/src/components/events/GuidedEventLaunchCard.tsx` | Create | Full add-on card + intake modal |
| `frontend/src/components/events/EventDetail.tsx` | Modify | Import and insert card section |
| `frontend/src/pages/events.tsx` | Modify | Pass `userRole` prop to EventDetail |
| `frontend/src/components/staff/OrgWorkspaceTabs.tsx` | Modify | Add "Add-ons" tab |
| `frontend/src/pages/staff/orgs/[id].tsx` | Modify | Add-ons tab content + data fetch |

---

## Task 1: Database schema

**Files:**
- Modify: `backend/src/db.js`

- [ ] **Step 1.1: Add `event_addon_purchases` table and `event_addon_intake` table**

Open `backend/src/db.js`. Find the `SCHEMA_SQL` template string (starts around line 24 with `` const SCHEMA_SQL = ` ``). Locate the last `ALTER TABLE` statement in the string (search for the final `ALTER TABLE org_settings` block). Add the following SQL immediately after that last statement, still inside the template string:

```sql
  -- ── Event add-on purchases ─────────────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS event_addon_purchases (
    id                   TEXT        PRIMARY KEY,
    org_id               TEXT        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    event_id             TEXT        NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    addon_type           TEXT        NOT NULL,
    addon_name           TEXT        NOT NULL DEFAULT '',
    price_cents          INTEGER     NOT NULL DEFAULT 0,
    currency             TEXT        NOT NULL DEFAULT 'usd',
    purchased_by_user_id TEXT        NOT NULL DEFAULT '',
    payment_status       TEXT        NOT NULL DEFAULT 'pending',
    payment_provider     TEXT,
    provider_payment_id  TEXT,
    status               TEXT        NOT NULL DEFAULT 'purchased',
    purchased_at         TIMESTAMPTZ,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_event_addon UNIQUE (org_id, event_id, addon_type)
  );

  CREATE INDEX IF NOT EXISTS idx_event_addon_purchases_org     ON event_addon_purchases(org_id);
  CREATE INDEX IF NOT EXISTS idx_event_addon_purchases_event   ON event_addon_purchases(event_id);
  CREATE INDEX IF NOT EXISTS idx_event_addon_purchases_org_evt ON event_addon_purchases(org_id, event_id);

  -- ── Event add-on intake forms ─────────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS event_addon_intake (
    id                        TEXT        PRIMARY KEY,
    purchase_id               TEXT        NOT NULL UNIQUE REFERENCES event_addon_purchases(id) ON DELETE CASCADE,
    contact_name              TEXT        NOT NULL DEFAULT '',
    contact_email             TEXT        NOT NULL DEFAULT '',
    contact_phone             TEXT        NOT NULL DEFAULT '',
    event_goal                TEXT        NOT NULL DEFAULT '',
    estimated_volunteer_count INTEGER,
    support_topics            JSONB       NOT NULL DEFAULT '[]',
    preferred_times           TEXT        NOT NULL DEFAULT '',
    notes                     TEXT        NOT NULL DEFAULT '',
    submitted_at              TIMESTAMPTZ,
    created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
```

- [ ] **Step 1.2: Verify the server can start with the new schema**

```bash
cd g:/volunteerflow-project/volunteerflow/backend
node -e "require('./src/db').initializeDatabase().then(() => { console.log('Schema OK'); process.exit(0); }).catch(e => { console.error(e.message); process.exit(1); })"
```

Expected: prints `Schema OK` (or a DB connection warning if no DB is running — that's fine; no syntax errors should appear).

- [ ] **Step 1.3: Commit**

```bash
cd g:/volunteerflow-project
git add volunteerflow/backend/src/db.js
git commit -m "feat: add event_addon_purchases and event_addon_intake tables"
```

---

## Task 2: Backend and frontend configs

**Files:**
- Create: `backend/src/config/addons.js`
- Create: `frontend/src/lib/addons.config.ts`

- [ ] **Step 2.1: Create backend price config**

Create new file `backend/src/config/addons.js`:

```js
'use strict';

/**
 * Centralized add-on pricing config.
 * Single source of truth for the backend — never hardcode prices in route handlers.
 */
const ADDON_PRICES = {
  guided_event_launch: {
    cents: 14900,
    currency: 'usd',
    name: 'Guided Event Launch',
  },
};

module.exports = { ADDON_PRICES };
```

- [ ] **Step 2.2: Create frontend add-on config**

Create new file `frontend/src/lib/addons.config.ts`:

```ts
/**
 * Frontend add-on display config.
 * Keep priceCents in sync with backend/src/config/addons.js.
 */
export const ADDON_CONFIGS = {
  guided_event_launch: {
    priceCents: 14900,
    currency: 'usd',
    displayPrice: '$149',
    name: 'Guided Event Launch',
    tagline: 'Launch your event with expert guidance',
    description:
      'Get a 1-on-1 session with a VolunteerFlow event expert to help set up your event, review best practices, and answer your questions.',
    bullets: [
      'Personalized event setup guidance',
      'Advice to improve volunteer turnout and coordination',
      'Live Q&A for your specific event',
    ],
  },
} as const;

export type AddonType = keyof typeof ADDON_CONFIGS;
```

- [ ] **Step 2.3: Commit**

```bash
cd g:/volunteerflow-project
git add volunteerflow/backend/src/config/addons.js volunteerflow/frontend/src/lib/addons.config.ts
git commit -m "feat: add add-on pricing config (backend + frontend)"
```

---

## Task 3: Write backend route tests (TDD — tests first)

**Files:**
- Create: `backend/src/__tests__/eventAddons.test.js`

- [ ] **Step 3.1: Create the test file**

Create `backend/src/__tests__/eventAddons.test.js`:

```js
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
```

- [ ] **Step 3.2: Run tests — verify they all fail (route doesn't exist yet)**

```bash
cd g:/volunteerflow-project/volunteerflow/backend
npm test -- --testPathPattern=eventAddons --forceExit 2>&1 | head -30
```

Expected: `Cannot find module '../routes/event-addons'` error. This confirms tests are set up correctly.

---

## Task 4: Implement the event-addons route module

**Files:**
- Create: `backend/src/routes/event-addons.js`

- [ ] **Step 4.1: Create the route file**

Create `backend/src/routes/event-addons.js`:

```js
'use strict';
const express = require('express');

const VALID_STATUSES = [
  'purchased', 'intake_submitted', 'scheduling_requested',
  'scheduled', 'completed', 'canceled',
];

module.exports = function createEventAddonsRouter({
  pool,
  requireAuth,
  generateId,
  ADDON_PRICES,
  stripe,
  ADDON_STRIPE_WEBHOOK_SECRET,
  getPayPalAccessToken,
  PAYPAL_API_BASE,
  logAudit,
  jsn,
}) {
  const router = express.Router();

  // ── Permission helper ────────────────────────────────────────────────────────
  async function canManageAddon(req) {
    if (req.user.role === 'admin') return true;
    const { rows } = await pool.query(
      'SELECT permissions FROM org_roles WHERE id = $1',
      [req.user.role]
    );
    return rows[0]?.permissions?.manage_events === true;
  }

  // ── Map a DB purchase row to camelCase ───────────────────────────────────────
  function mapPurchase(r) {
    return {
      id: r.id,
      orgId: r.org_id,
      eventId: r.event_id,
      addonType: r.addon_type,
      addonName: r.addon_name,
      priceCents: r.price_cents,
      currency: r.currency,
      purchasedByUserId: r.purchased_by_user_id,
      paymentStatus: r.payment_status,
      paymentProvider: r.payment_provider ?? null,
      providerPaymentId: r.provider_payment_id ?? null,
      status: r.status,
      purchasedAt: r.purchased_at ?? null,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  // ── Map a DB intake row to camelCase ─────────────────────────────────────────
  function mapIntake(r) {
    return {
      id: r.id,
      purchaseId: r.purchase_id,
      contactName: r.contact_name,
      contactEmail: r.contact_email,
      contactPhone: r.contact_phone,
      eventGoal: r.event_goal,
      estimatedVolunteerCount: r.estimated_volunteer_count ?? null,
      supportTopics: r.support_topics ?? [],
      preferredTimes: r.preferred_times,
      notes: r.notes,
      submittedAt: r.submitted_at ?? null,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  // ── GET /event/:eventId — fetch purchase + intake for an event ────────────────
  router.get('/event/:eventId', requireAuth, async (req, res) => {
    try {
      const { rows: purchaseRows } = await pool.query(
        `SELECT * FROM event_addon_purchases
         WHERE event_id = $1 AND org_id = $2 AND addon_type = 'guided_event_launch'
         LIMIT 1`,
        [req.params.eventId, req.orgId]
      );
      if (!purchaseRows.length) return res.json({ success: true, data: null });

      const purchase = mapPurchase(purchaseRows[0]);

      const { rows: intakeRows } = await pool.query(
        'SELECT * FROM event_addon_intake WHERE purchase_id = $1 LIMIT 1',
        [purchase.id]
      );
      purchase.intake = intakeRows.length ? mapIntake(intakeRows[0]) : null;

      res.json({ success: true, data: purchase });
    } catch (err) {
      console.error('GET /api/event-addons/event/:eventId error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch add-on' });
    }
  });

  // ── POST /stripe/checkout — create one-time Stripe Checkout Session ──────────
  router.post('/stripe/checkout', requireAuth, async (req, res) => {
    if (!stripe) return res.status(503).json({ success: false, error: 'Stripe is not configured' });
    try {
      if (!(await canManageAddon(req))) {
        return res.status(403).json({ success: false, error: 'Not authorized to purchase add-ons' });
      }

      const { eventId } = req.body;
      if (!eventId || typeof eventId !== 'string') {
        return res.status(400).json({ success: false, error: 'eventId is required' });
      }

      // Verify event belongs to this org
      const { rows: evRows } = await pool.query(
        'SELECT id, title FROM events WHERE id = $1 AND org_id = $2',
        [eventId, req.orgId]
      );
      if (!evRows.length) return res.status(404).json({ success: false, error: 'Event not found' });

      const addonConfig = ADDON_PRICES.guided_event_launch;

      // Upsert pending row — handles abandoned checkout retries
      const existingRow = await pool.query(
        `SELECT id FROM event_addon_purchases
         WHERE org_id = $1 AND event_id = $2 AND addon_type = 'guided_event_launch'`,
        [req.orgId, eventId]
      );

      let purchaseId;
      if (existingRow.rows.length) {
        const existing = existingRow.rows[0];
        // Only allow re-checkout if previous attempt was pending or failed
        const { rows: statusRows } = await pool.query(
          'SELECT payment_status FROM event_addon_purchases WHERE id = $1',
          [existing.id]
        );
        const prevStatus = statusRows[0]?.payment_status;
        if (prevStatus === 'paid') {
          return res.status(409).json({ success: false, error: 'This add-on has already been purchased for this event' });
        }
        // Reset to pending for retry
        await pool.query(
          'UPDATE event_addon_purchases SET payment_status = $1, updated_at = NOW() WHERE id = $2',
          ['pending', existing.id]
        );
        purchaseId = existing.id;
      } else {
        purchaseId = generateId();
        await pool.query(
          `INSERT INTO event_addon_purchases
             (id, org_id, event_id, addon_type, addon_name, price_cents, currency,
              purchased_by_user_id, payment_status, status, created_at, updated_at)
           VALUES ($1,$2,$3,'guided_event_launch',$4,$5,$6,$7,'pending','purchased',NOW(),NOW())`,
          [purchaseId, req.orgId, eventId, addonConfig.name, addonConfig.cents, addonConfig.currency, req.user.sub]
        );
      }

      const { rows: userRows } = await pool.query(
        'SELECT stripe_customer_id, email FROM users WHERE id = $1',
        [req.orgId]
      );
      const user = userRows[0] || {};

      const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:3000';
      const session = await stripe.checkout.sessions.create({
        mode: 'payment',
        customer: user.stripe_customer_id || undefined,
        customer_email: user.stripe_customer_id ? undefined : (user.email || undefined),
        line_items: [{
          quantity: 1,
          price_data: {
            currency: addonConfig.currency,
            unit_amount: addonConfig.cents,
            product_data: { name: addonConfig.name },
          },
        }],
        success_url: `${FRONTEND_URL}/events?addon_success=1&eventId=${eventId}`,
        cancel_url: `${FRONTEND_URL}/events?eventId=${eventId}`,
        metadata: {
          purchaseId,
          orgId: req.orgId,
          eventId,
          addonType: 'guided_event_launch',
        },
      });

      // Store the session ID on the pending row
      await pool.query(
        'UPDATE event_addon_purchases SET provider_payment_id = $1 WHERE id = $2',
        [session.id, purchaseId]
      );

      res.json({ success: true, data: { url: session.url, purchaseId } });
    } catch (err) {
      console.error('POST /api/event-addons/stripe/checkout error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to create checkout session' });
    }
  });

  // ── POST /stripe/webhook ─────────────────────────────────────────────────────
  // Register this endpoint separately in the Stripe dashboard.
  // Uses ADDON_STRIPE_WEBHOOK_SECRET (a distinct secret from the subscription webhook).
  router.post('/stripe/webhook', async (req, res) => {
    if (!stripe || !ADDON_STRIPE_WEBHOOK_SECRET) {
      return res.status(503).json({ error: 'Stripe not configured' });
    }
    const sig = req.headers['stripe-signature'];
    let event;
    try {
      event = stripe.webhooks.constructEvent(req.rawBody, sig, ADDON_STRIPE_WEBHOOK_SECRET);
    } catch (err) {
      return res.status(400).json({ error: `Webhook signature verification failed: ${err.message}` });
    }

    if (event.type === 'checkout.session.completed') {
      const session = event.data.object;
      const { purchaseId, addonType } = session.metadata || {};
      if (!purchaseId || !addonType) return res.json({ received: true }); // not our event
      try {
        await pool.query(
          `UPDATE event_addon_purchases
           SET payment_status = 'paid', payment_provider = 'stripe',
               provider_payment_id = $1, purchased_at = NOW(), updated_at = NOW()
           WHERE id = $2`,
          [session.id, purchaseId]
        );
      } catch (err) {
        console.error('Addon webhook DB error:', err.message);
        return res.status(500).json({ error: 'DB error' });
      }
    }

    if (event.type === 'checkout.session.expired') {
      const session = event.data.object;
      const { purchaseId, addonType } = session.metadata || {};
      if (!purchaseId || !addonType) return res.json({ received: true });
      await pool.query(
        `UPDATE event_addon_purchases SET payment_status = 'failed', updated_at = NOW() WHERE id = $1`,
        [purchaseId]
      ).catch(() => {});
    }

    res.json({ received: true });
  });

  // ── POST /paypal/create-order ────────────────────────────────────────────────
  router.post('/paypal/create-order', requireAuth, async (req, res) => {
    try {
      if (!(await canManageAddon(req))) {
        return res.status(403).json({ success: false, error: 'Not authorized to purchase add-ons' });
      }

      const { eventId } = req.body;
      if (!eventId || typeof eventId !== 'string') {
        return res.status(400).json({ success: false, error: 'eventId is required' });
      }

      const { rows: evRows } = await pool.query(
        'SELECT id FROM events WHERE id = $1 AND org_id = $2',
        [eventId, req.orgId]
      );
      if (!evRows.length) return res.status(404).json({ success: false, error: 'Event not found' });

      // Check for existing paid purchase
      const { rows: existing } = await pool.query(
        `SELECT id, payment_status FROM event_addon_purchases
         WHERE org_id = $1 AND event_id = $2 AND addon_type = 'guided_event_launch'`,
        [req.orgId, eventId]
      );
      if (existing.length && existing[0].payment_status === 'paid') {
        return res.status(409).json({ success: false, error: 'This add-on has already been purchased for this event' });
      }

      const addonConfig = ADDON_PRICES.guided_event_launch;

      // Create or reset pending purchase row
      let purchaseId;
      if (existing.length) {
        purchaseId = existing[0].id;
        await pool.query(
          'UPDATE event_addon_purchases SET payment_status = $1, payment_provider = $2, updated_at = NOW() WHERE id = $3',
          ['pending', 'paypal', purchaseId]
        );
      } else {
        purchaseId = generateId();
        await pool.query(
          `INSERT INTO event_addon_purchases
             (id, org_id, event_id, addon_type, addon_name, price_cents, currency,
              purchased_by_user_id, payment_status, payment_provider, status, created_at, updated_at)
           VALUES ($1,$2,$3,'guided_event_launch',$4,$5,$6,$7,'pending','paypal','purchased',NOW(),NOW())`,
          [purchaseId, req.orgId, eventId, addonConfig.name, addonConfig.cents, addonConfig.currency, req.user.sub]
        );
      }

      // Create PayPal order
      const accessToken = await getPayPalAccessToken();
      const orderRes = await fetch(`${PAYPAL_API_BASE}/v2/checkout/orders`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          intent: 'CAPTURE',
          purchase_units: [{
            amount: {
              currency_code: addonConfig.currency.toUpperCase(),
              value: (addonConfig.cents / 100).toFixed(2),
            },
            description: addonConfig.name,
            custom_id: purchaseId,
          }],
        }),
      });
      if (!orderRes.ok) {
        const errBody = await orderRes.text();
        console.error('PayPal create order error:', errBody);
        return res.status(502).json({ success: false, error: 'Failed to create PayPal order' });
      }
      const order = await orderRes.json();

      await pool.query(
        'UPDATE event_addon_purchases SET provider_payment_id = $1 WHERE id = $2',
        [order.id, purchaseId]
      );

      res.json({ success: true, data: { orderId: order.id, purchaseId } });
    } catch (err) {
      console.error('POST /api/event-addons/paypal/create-order error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to create PayPal order' });
    }
  });

  // ── POST /paypal/capture-order ───────────────────────────────────────────────
  router.post('/paypal/capture-order', requireAuth, async (req, res) => {
    try {
      if (!(await canManageAddon(req))) {
        return res.status(403).json({ success: false, error: 'Not authorized' });
      }

      const { orderId, purchaseId } = req.body;
      if (!orderId || !purchaseId) {
        return res.status(400).json({ success: false, error: 'orderId and purchaseId are required' });
      }

      // Verify purchase belongs to this org
      const { rows } = await pool.query(
        'SELECT id, payment_status FROM event_addon_purchases WHERE id = $1 AND org_id = $2',
        [purchaseId, req.orgId]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Purchase not found' });
      if (rows[0].payment_status === 'paid') {
        return res.json({ success: true, message: 'Already paid' });
      }

      const accessToken = await getPayPalAccessToken();
      const captureRes = await fetch(`${PAYPAL_API_BASE}/v2/checkout/orders/${orderId}/capture`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      });
      if (!captureRes.ok) {
        const errBody = await captureRes.text();
        console.error('PayPal capture error:', errBody);
        return res.status(502).json({ success: false, error: 'PayPal capture failed' });
      }
      const captureData = await captureRes.json();
      if (captureData.status !== 'COMPLETED') {
        return res.status(400).json({ success: false, error: `PayPal order status: ${captureData.status}` });
      }

      await pool.query(
        `UPDATE event_addon_purchases
         SET payment_status = 'paid', payment_provider = 'paypal',
             provider_payment_id = $1, purchased_at = NOW(), updated_at = NOW()
         WHERE id = $2`,
        [orderId, purchaseId]
      );

      const { rows: updated } = await pool.query(
        'SELECT * FROM event_addon_purchases WHERE id = $1',
        [purchaseId]
      );

      res.json({ success: true, data: mapPurchase(updated[0]) });
    } catch (err) {
      console.error('POST /api/event-addons/paypal/capture-order error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to capture PayPal order' });
    }
  });

  // ── PUT /:id/intake ──────────────────────────────────────────────────────────
  router.put('/:id/intake', requireAuth, async (req, res) => {
    try {
      // Fetch purchase + verify org ownership
      const { rows: pRows } = await pool.query(
        'SELECT * FROM event_addon_purchases WHERE id = $1 AND org_id = $2',
        [req.params.id, req.orgId]
      );
      if (!pRows.length) return res.status(404).json({ success: false, error: 'Purchase not found' });

      const purchase = pRows[0];
      if (purchase.payment_status !== 'paid') {
        return res.status(400).json({ success: false, error: 'Payment must be completed before submitting intake' });
      }

      if (!(await canManageAddon(req))) {
        return res.status(403).json({ success: false, error: 'Not authorized to manage add-ons' });
      }

      const {
        contactName = '', contactEmail = '', contactPhone = '',
        eventGoal = '', estimatedVolunteerCount, supportTopics = [],
        preferredTimes = '', notes = '',
      } = req.body;

      if (!contactName.trim()) return res.status(400).json({ success: false, error: 'contactName is required' });
      if (!contactEmail.trim()) return res.status(400).json({ success: false, error: 'contactEmail is required' });
      if (!eventGoal.trim()) return res.status(400).json({ success: false, error: 'eventGoal is required' });

      const intakeId = generateId();
      await pool.query(
        `INSERT INTO event_addon_intake
           (id, purchase_id, contact_name, contact_email, contact_phone, event_goal,
            estimated_volunteer_count, support_topics, preferred_times, notes, submitted_at, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NOW(),NOW(),NOW())
         ON CONFLICT (purchase_id) DO UPDATE SET
           contact_name = EXCLUDED.contact_name,
           contact_email = EXCLUDED.contact_email,
           contact_phone = EXCLUDED.contact_phone,
           event_goal = EXCLUDED.event_goal,
           estimated_volunteer_count = EXCLUDED.estimated_volunteer_count,
           support_topics = EXCLUDED.support_topics,
           preferred_times = EXCLUDED.preferred_times,
           notes = EXCLUDED.notes,
           submitted_at = NOW(),
           updated_at = NOW()`,
        [
          intakeId, purchase.id,
          contactName.trim(), contactEmail.trim(), (contactPhone || '').trim(),
          eventGoal.trim(),
          estimatedVolunteerCount ? parseInt(estimatedVolunteerCount, 10) : null,
          jsn(Array.isArray(supportTopics) ? supportTopics : []),
          (preferredTimes || '').trim(),
          (notes || '').trim(),
        ]
      );

      // Advance workflow status to intake_submitted
      await pool.query(
        `UPDATE event_addon_purchases SET status = 'intake_submitted', updated_at = NOW() WHERE id = $1`,
        [purchase.id]
      );

      logAudit({ req, category: 'addon', verb: 'intake_submitted', resource: purchase.event_id, detail: `Guided Event Launch intake submitted` });

      res.json({ success: true, message: 'Intake submitted successfully' });
    } catch (err) {
      console.error('PUT /api/event-addons/:id/intake error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to submit intake' });
    }
  });

  // ── PUT /:id/status ──────────────────────────────────────────────────────────
  router.put('/:id/status', requireAuth, async (req, res) => {
    try {
      const { status } = req.body;
      if (!status || !VALID_STATUSES.includes(status)) {
        return res.status(400).json({ success: false, error: `status must be one of: ${VALID_STATUSES.join(', ')}` });
      }

      const { rows: pRows } = await pool.query(
        'SELECT * FROM event_addon_purchases WHERE id = $1 AND org_id = $2',
        [req.params.id, req.orgId]
      );
      if (!pRows.length) return res.status(404).json({ success: false, error: 'Purchase not found' });

      const purchase = pRows[0];
      if (purchase.payment_status !== 'paid') {
        return res.status(400).json({ success: false, error: 'Cannot update status on an unpaid purchase' });
      }

      if (!(await canManageAddon(req))) {
        return res.status(403).json({ success: false, error: 'Not authorized to manage add-ons' });
      }

      const { rows: updated } = await pool.query(
        `UPDATE event_addon_purchases SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
        [status, purchase.id]
      );

      res.json({ success: true, data: mapPurchase(updated[0]) });
    } catch (err) {
      console.error('PUT /api/event-addons/:id/status error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to update status' });
    }
  });

  return router;
};
```

- [ ] **Step 4.2: Run tests — verify they pass**

```bash
cd g:/volunteerflow-project/volunteerflow/backend
npm test -- --testPathPattern=eventAddons --forceExit 2>&1
```

Expected: all tests pass (green). If any fail, read the error and fix before continuing.

- [ ] **Step 4.3: Commit**

```bash
cd g:/volunteerflow-project
git add volunteerflow/backend/src/routes/event-addons.js volunteerflow/backend/src/__tests__/eventAddons.test.js
git commit -m "feat: implement event-addons route with Stripe, PayPal, intake, and status"
```

---

## Task 5: Mount the route in index.js

**Files:**
- Modify: `backend/src/index.js`

- [ ] **Step 5.1: Add require statement**

In `backend/src/index.js`, find this block (around line 384):

```js
const createInternalRouter           = require('./routes/internal');
```

Add the following line immediately after it:

```js
const createEventAddonsRouter        = require('./routes/event-addons');
const { ADDON_PRICES }               = require('./config/addons');
```

- [ ] **Step 5.2: Mount the route**

In `backend/src/index.js`, find this line (around line 948):

```js
app.use('/api/internal',         createInternalRouter({ pool, requireInternalSecret, checkAndAwardMilestones, processScheduledMessages, processAutoReminders, processScheduledReports }));
```

Add the following line immediately after it:

```js
app.use('/api/event-addons',     createEventAddonsRouter({ pool, requireAuth, generateId, ADDON_PRICES, stripe, ADDON_STRIPE_WEBHOOK_SECRET: process.env.ADDON_STRIPE_WEBHOOK_SECRET || '', getPayPalAccessToken, PAYPAL_API_BASE, logAudit, jsn }));
```

- [ ] **Step 5.3: Add ADDON_STRIPE_WEBHOOK_SECRET to .env.example**

Open `backend/.env.example`. Find the block with `STRIPE_WEBHOOK_SECRET`. Add after it:

```
# Add-on webhook secret — register /api/event-addons/stripe/webhook as a separate endpoint in Stripe dashboard
ADDON_STRIPE_WEBHOOK_SECRET=whsec_your_addon_webhook_secret_here
```

- [ ] **Step 5.4: Run the full test suite**

```bash
cd g:/volunteerflow-project/volunteerflow/backend
npm test --forceExit 2>&1 | tail -20
```

Expected: all tests pass. Fix any regressions before continuing.

- [ ] **Step 5.5: Commit**

```bash
cd g:/volunteerflow-project
git add volunteerflow/backend/src/index.js volunteerflow/backend/.env.example
git commit -m "feat: mount /api/event-addons route in backend"
```

---

## Task 6: Staff backend routes

**Files:**
- Modify: `backend/src/staff/orgs.js`

- [ ] **Step 6.1: Add GET add-ons list endpoint**

Open `backend/src/staff/orgs.js`. Find the last `router.` statement (look for the last `return router;` at the bottom). Add the following two routes immediately before `return router;`:

```js
  // ── GET /api/staff/orgs/:orgId/addons — list all add-on purchases for an org ──
  router.get('/:orgId/addons', requireStaffAuth(pool), requirePermission('orgs.view', pool), async (req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT
           p.*,
           e.title AS event_title,
           u.full_name AS purchaser_name, u.email AS purchaser_email,
           i.contact_name, i.contact_email, i.contact_phone,
           i.event_goal, i.estimated_volunteer_count, i.support_topics,
           i.preferred_times, i.notes, i.submitted_at
         FROM event_addon_purchases p
         LEFT JOIN events e ON e.id = p.event_id
         LEFT JOIN users u ON u.id = p.purchased_by_user_id
         LEFT JOIN event_addon_intake i ON i.purchase_id = p.id
         WHERE p.org_id = $1
         ORDER BY p.created_at DESC`,
        [req.params.orgId]
      );
      res.json({ success: true, data: rows.map(r => ({
        id: r.id,
        eventId: r.event_id,
        eventTitle: r.event_title || '—',
        addonType: r.addon_type,
        addonName: r.addon_name,
        priceCents: r.price_cents,
        currency: r.currency,
        paymentStatus: r.payment_status,
        paymentProvider: r.payment_provider,
        status: r.status,
        purchasedAt: r.purchased_at,
        purchasedByName: r.purchaser_name || r.purchaser_email || '—',
        purchasedByEmail: r.purchaser_email || '',
        intake: r.submitted_at ? {
          contactName: r.contact_name,
          contactEmail: r.contact_email,
          contactPhone: r.contact_phone,
          eventGoal: r.event_goal,
          estimatedVolunteerCount: r.estimated_volunteer_count,
          supportTopics: r.support_topics || [],
          preferredTimes: r.preferred_times,
          notes: r.notes,
          submittedAt: r.submitted_at,
        } : null,
      })) });
    } catch (err) {
      console.error('GET /api/staff/orgs/:orgId/addons error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch add-ons' });
    }
  });

  // ── PATCH /api/staff/orgs/:orgId/addons/:purchaseId/status — update status ───
  router.patch('/:orgId/addons/:purchaseId/status', requireStaffAuth(pool), requirePermission('orgs.view', pool), async (req, res) => {
    const VALID = ['purchased', 'intake_submitted', 'scheduling_requested', 'scheduled', 'completed', 'canceled'];
    const { status } = req.body;
    if (!status || !VALID.includes(status)) {
      return res.status(400).json({ success: false, error: `status must be one of: ${VALID.join(', ')}` });
    }
    try {
      const { rows } = await pool.query(
        `UPDATE event_addon_purchases SET status = $1, updated_at = NOW()
         WHERE id = $2 AND org_id = $3
         RETURNING id, status, updated_at`,
        [status, req.params.purchaseId, req.params.orgId]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Purchase not found' });
      res.json({ success: true, data: rows[0] });
    } catch (err) {
      console.error('PATCH /api/staff/orgs/:orgId/addons/:purchaseId/status error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to update status' });
    }
  });
```

- [ ] **Step 6.2: Run the full backend test suite**

```bash
cd g:/volunteerflow-project/volunteerflow/backend
npm test --forceExit 2>&1 | tail -20
```

Expected: all tests pass.

- [ ] **Step 6.3: Commit**

```bash
cd g:/volunteerflow-project
git add volunteerflow/backend/src/staff/orgs.js
git commit -m "feat: add staff add-ons list and status update endpoints"
```

---

## Task 7: Frontend — GuidedEventLaunchCard component

**Files:**
- Create: `frontend/src/components/events/GuidedEventLaunchCard.tsx`

- [ ] **Step 7.1: Create the component**

Create `frontend/src/components/events/GuidedEventLaunchCard.tsx`:

```tsx
// frontend/src/components/events/GuidedEventLaunchCard.tsx
import { useState, useEffect, useCallback } from 'react';
import { PayPalButtons, PayPalScriptProvider } from '@paypal/react-paypal-js';
import {
  Star, CheckCircle, Clock, Calendar, Phone, Mail, User,
  ChevronDown, X, Loader2, Sparkles,
} from 'lucide-react';
import Card from '@/components/Card';
import Button from '@/components/Button';
import { api } from '@/lib/api';
import { ADDON_CONFIGS } from '@/lib/addons.config';

// ── Types ─────────────────────────────────────────────────────────────────────

interface AddonIntake {
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  eventGoal: string;
  estimatedVolunteerCount: number | null;
  supportTopics: string[];
  preferredTimes: string;
  notes: string;
  submittedAt: string | null;
}

interface AddonPurchase {
  id: string;
  eventId: string;
  addonType: string;
  addonName: string;
  priceCents: number;
  paymentStatus: 'pending' | 'paid' | 'failed' | 'refunded';
  paymentProvider: string | null;
  status: 'purchased' | 'intake_submitted' | 'scheduling_requested' | 'scheduled' | 'completed' | 'canceled';
  purchasedAt: string | null;
  intake: AddonIntake | null;
}

interface IntakeFormState {
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  eventGoal: string;
  estimatedVolunteerCount: string;
  supportTopics: string[];
  preferredTimes: string;
  notes: string;
}

const SUPPORT_TOPICS = [
  'Setup & Configuration',
  'Volunteer Coordination',
  'Best Practices',
  'Marketing & Promotion',
  'Day-of Management',
  'Other',
];

const ADDON_CONFIG = ADDON_CONFIGS.guided_event_launch;

const PAYPAL_CLIENT_ID = process.env.NEXT_PUBLIC_PAYPAL_CLIENT_ID || '';

// ── Status helpers ────────────────────────────────────────────────────────────

const STATUS_CONFIG: Record<AddonPurchase['status'], { label: string; color: string; bg: string }> = {
  purchased:            { label: 'Purchased',            color: 'text-blue-700 dark:text-blue-300',    bg: 'bg-blue-50 dark:bg-blue-900/30' },
  intake_submitted:     { label: 'Details Submitted',    color: 'text-violet-700 dark:text-violet-300', bg: 'bg-violet-50 dark:bg-violet-900/30' },
  scheduling_requested: { label: 'Scheduling',           color: 'text-amber-700 dark:text-amber-300',  bg: 'bg-amber-50 dark:bg-amber-900/30' },
  scheduled:            { label: 'Session Scheduled',    color: 'text-primary-700 dark:text-primary-300', bg: 'bg-primary-50 dark:bg-primary-900/30' },
  completed:            { label: 'Session Completed',    color: 'text-success-700 dark:text-success-300', bg: 'bg-success-50 dark:bg-success-900/30' },
  canceled:             { label: 'Canceled',             color: 'text-neutral-600 dark:text-neutral-400', bg: 'bg-neutral-100 dark:bg-neutral-800' },
};

// ── Intake Modal ──────────────────────────────────────────────────────────────

function IntakeModal({
  purchaseId,
  onClose,
  onSuccess,
}: { purchaseId: string; onClose: () => void; onSuccess: () => void }) {
  const [form, setForm] = useState<IntakeFormState>({
    contactName: '', contactEmail: '', contactPhone: '',
    eventGoal: '', estimatedVolunteerCount: '',
    supportTopics: [], preferredTimes: '', notes: '',
  });
  const [errors, setErrors] = useState<Partial<Record<keyof IntakeFormState, string>>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  function set<K extends keyof IntakeFormState>(k: K, v: IntakeFormState[K]) {
    setForm(f => ({ ...f, [k]: v }));
    setErrors(e => ({ ...e, [k]: '' }));
  }

  function toggleTopic(topic: string) {
    set('supportTopics', form.supportTopics.includes(topic)
      ? form.supportTopics.filter(t => t !== topic)
      : [...form.supportTopics, topic]
    );
  }

  function validate(): boolean {
    const errs: typeof errors = {};
    if (!form.contactName.trim()) errs.contactName = 'Name is required';
    if (!form.contactEmail.trim()) errs.contactEmail = 'Email is required';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.contactEmail)) errs.contactEmail = 'Invalid email';
    if (!form.eventGoal.trim()) errs.eventGoal = 'Please describe your event goal';
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!validate()) return;
    setSubmitting(true);
    setSubmitError('');
    try {
      await api.put(`/event-addons/${purchaseId}/intake`, {
        contactName: form.contactName.trim(),
        contactEmail: form.contactEmail.trim(),
        contactPhone: form.contactPhone.trim(),
        eventGoal: form.eventGoal.trim(),
        estimatedVolunteerCount: form.estimatedVolunteerCount ? parseInt(form.estimatedVolunteerCount, 10) : null,
        supportTopics: form.supportTopics,
        preferredTimes: form.preferredTimes.trim(),
        notes: form.notes.trim(),
      });
      onSuccess();
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : 'Submission failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  const inputClass = 'w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500';
  const labelClass = 'block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1';
  const errClass   = 'text-xs text-danger-600 dark:text-danger-400 mt-1';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div
        className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-neutral-100 dark:border-neutral-800 sticky top-0 bg-white dark:bg-neutral-900 z-10">
          <div>
            <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">Submit Event Details</h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">Help your expert prepare for your call</p>
          </div>
          <button
            type="button" onClick={onClose}
            className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 transition-colors"
            aria-label="Close"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Contact info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Contact name *</label>
              <input type="text" className={inputClass} value={form.contactName}
                onChange={e => set('contactName', e.target.value)} placeholder="Your name" />
              {errors.contactName && <p className={errClass}>{errors.contactName}</p>}
            </div>
            <div>
              <label className={labelClass}>Contact email *</label>
              <input type="email" className={inputClass} value={form.contactEmail}
                onChange={e => set('contactEmail', e.target.value)} placeholder="you@org.com" />
              {errors.contactEmail && <p className={errClass}>{errors.contactEmail}</p>}
            </div>
          </div>
          <div>
            <label className={labelClass}>Phone (optional)</label>
            <input type="tel" className={inputClass} value={form.contactPhone}
              onChange={e => set('contactPhone', e.target.value)} placeholder="+1 (555) 000-0000" />
          </div>

          {/* Event goal */}
          <div>
            <label className={labelClass}>Event goal / purpose *</label>
            <textarea rows={3} className={inputClass + ' resize-none'} value={form.eventGoal}
              onChange={e => set('eventGoal', e.target.value)}
              placeholder="Describe what your event is trying to accomplish and any challenges you're facing..." />
            {errors.eventGoal && <p className={errClass}>{errors.eventGoal}</p>}
          </div>

          {/* Volunteer count */}
          <div>
            <label className={labelClass}>Estimated volunteer count</label>
            <input type="number" min={0} className={inputClass} value={form.estimatedVolunteerCount}
              onChange={e => set('estimatedVolunteerCount', e.target.value)} placeholder="e.g. 50" />
          </div>

          {/* Support topics */}
          <div>
            <label className={labelClass}>What do you need help with?</label>
            <div className="flex flex-wrap gap-2 mt-1">
              {SUPPORT_TOPICS.map(topic => (
                <button
                  key={topic} type="button"
                  onClick={() => toggleTopic(topic)}
                  className={[
                    'px-3 py-1.5 rounded-full text-xs font-medium border transition-colors',
                    form.supportTopics.includes(topic)
                      ? 'bg-primary-600 border-primary-600 text-white'
                      : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:border-primary-400',
                  ].join(' ')}
                >
                  {topic}
                </button>
              ))}
            </div>
          </div>

          {/* Preferred times */}
          <div>
            <label className={labelClass}>Preferred meeting times</label>
            <textarea rows={2} className={inputClass + ' resize-none'} value={form.preferredTimes}
              onChange={e => set('preferredTimes', e.target.value)}
              placeholder="e.g. Weekday mornings EST, or any Thursday afternoon" />
          </div>

          {/* Notes */}
          <div>
            <label className={labelClass}>Additional notes</label>
            <textarea rows={2} className={inputClass + ' resize-none'} value={form.notes}
              onChange={e => set('notes', e.target.value)}
              placeholder="Anything else we should know before the call..." />
          </div>

          {submitError && (
            <p className="text-sm text-danger-600 dark:text-danger-400 rounded-lg bg-danger-50 dark:bg-danger-900/20 px-3 py-2">
              {submitError}
            </p>
          )}

          <div className="flex gap-3 pt-2">
            <Button type="button" variant="outline" className="flex-1" onClick={onClose} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" className="flex-1" disabled={submitting}>
              {submitting ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Submitting…</> : 'Submit Details'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Status Badge ──────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: AddonPurchase['status'] }) {
  const cfg = STATUS_CONFIG[status] || STATUS_CONFIG.purchased;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold ${cfg.bg} ${cfg.color}`}>
      {cfg.label}
    </span>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

interface GuidedEventLaunchCardProps {
  eventId: string;
  userCanManage: boolean;
}

export function GuidedEventLaunchCard({ eventId, userCanManage }: GuidedEventLaunchCardProps) {
  const [purchase, setPurchase] = useState<AddonPurchase | null | undefined>(undefined); // undefined = loading
  const [loadError, setLoadError] = useState('');
  const [stripeLoading, setStripeLoading] = useState(false);
  const [stripeError, setStripeError] = useState('');
  const [showIntakeModal, setShowIntakeModal] = useState(false);
  const [showIntakeDetails, setShowIntakeDetails] = useState(false);

  // Detect ?addon_success=1 in URL and refetch
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('addon_success') === '1' && params.get('eventId') === eventId) {
      // Clean up the URL
      const url = new URL(window.location.href);
      url.searchParams.delete('addon_success');
      window.history.replaceState(null, '', url.toString());
    }
  }, [eventId]);

  const fetchAddon = useCallback(async () => {
    try {
      const data = await api.get<AddonPurchase | null>(`/event-addons/event/${eventId}`);
      setPurchase(data);
    } catch {
      setLoadError('Failed to load add-on status.');
      setPurchase(null);
    }
  }, [eventId]);

  useEffect(() => {
    fetchAddon();
  }, [fetchAddon]);

  async function handleStripePurchase() {
    setStripeLoading(true);
    setStripeError('');
    try {
      const result = await api.post<{ url: string }>('/event-addons/stripe/checkout', { eventId });
      window.location.href = result.url;
    } catch (err: unknown) {
      setStripeError(err instanceof Error ? err.message : 'Failed to start checkout. Please try again.');
      setStripeLoading(false);
    }
  }

  if (!userCanManage) return null;

  // Loading skeleton
  if (purchase === undefined) {
    return (
      <div>
        <div className="h-5 bg-neutral-100 dark:bg-neutral-800 rounded w-48 mb-3 animate-pulse" />
        <div className="h-32 bg-neutral-100 dark:bg-neutral-800 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (loadError) return null;

  // ── Not purchased — show sales card ─────────────────────────────────────────
  if (!purchase || purchase.paymentStatus === 'failed') {
    return (
      <div>
        <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100 mb-3 flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-primary-500" />
          Expert Add-Ons
        </h2>
        <Card className="p-5">
          <div className="flex flex-col sm:flex-row sm:items-start gap-4">
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300">
                  One-time add-on
                </span>
              </div>
              <h3 className="text-base font-bold text-neutral-900 dark:text-neutral-100 mt-1">{ADDON_CONFIG.name}</h3>
              <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1 mb-3">{ADDON_CONFIG.description}</p>
              <ul className="space-y-1.5 mb-4">
                {ADDON_CONFIG.bullets.map(b => (
                  <li key={b} className="flex items-start gap-2 text-sm text-neutral-700 dark:text-neutral-300">
                    <CheckCircle className="w-4 h-4 text-success-500 mt-0.5 flex-shrink-0" />
                    {b}
                  </li>
                ))}
              </ul>
              <p className="text-2xl font-bold text-neutral-900 dark:text-neutral-100 mb-1">
                {ADDON_CONFIG.displayPrice}
                <span className="text-sm font-normal text-neutral-500 dark:text-neutral-400 ml-1">one-time</span>
              </p>
            </div>
          </div>

          {stripeError && (
            <p className="text-sm text-danger-600 dark:text-danger-400 rounded-lg bg-danger-50 dark:bg-danger-900/20 px-3 py-2 mb-3">
              {stripeError}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
            {/* Stripe */}
            <button
              type="button"
              disabled={stripeLoading}
              onClick={handleStripePurchase}
              className="flex items-center justify-center gap-2 rounded-xl border-2 border-neutral-200 dark:border-neutral-700 hover:border-primary-400 p-3 transition-colors disabled:opacity-50"
            >
              {stripeLoading
                ? <Loader2 className="w-4 h-4 animate-spin text-neutral-500" />
                : <span className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                    Pay with Card <span className="text-xs text-neutral-400 ml-1">· Stripe</span>
                  </span>
              }
            </button>

            {/* PayPal */}
            {PAYPAL_CLIENT_ID ? (
              <PayPalScriptProvider options={{ clientId: PAYPAL_CLIENT_ID, currency: 'USD', intent: 'capture' }}>
                <PayPalButtons
                  style={{ layout: 'horizontal', height: 44, tagline: false }}
                  createOrder={async () => {
                    const result = await api.post<{ orderId: string; purchaseId: string }>(
                      '/event-addons/paypal/create-order', { eventId }
                    );
                    return result.orderId;
                  }}
                  onApprove={async (data) => {
                    // Fetch purchaseId from the pending row
                    const current = await api.get<AddonPurchase | null>(`/event-addons/event/${eventId}`);
                    const purchaseId = current?.id;
                    if (!purchaseId) return;
                    await api.post('/event-addons/paypal/capture-order', { orderId: data.orderID, purchaseId });
                    fetchAddon();
                  }}
                  onError={() => setStripeError('PayPal payment failed. Please try again.')}
                />
              </PayPalScriptProvider>
            ) : (
              <div className="flex items-center justify-center rounded-xl border-2 border-neutral-100 dark:border-neutral-800 p-3 opacity-40">
                <span className="text-xs text-neutral-400">PayPal unavailable</span>
              </div>
            )}
          </div>
        </Card>
      </div>
    );
  }

  // ── Pending payment ──────────────────────────────────────────────────────────
  if (purchase.paymentStatus === 'pending') {
    return (
      <div>
        <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100 mb-3 flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-primary-500" />
          Expert Add-Ons
        </h2>
        <Card className="p-5 flex items-center gap-3">
          <Loader2 className="w-5 h-5 animate-spin text-primary-500 flex-shrink-0" />
          <div>
            <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">Processing payment…</p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">Your session will be confirmed shortly.</p>
          </div>
        </Card>
      </div>
    );
  }

  // ── Paid — show workflow status card ─────────────────────────────────────────
  const statusCfg = STATUS_CONFIG[purchase.status];

  return (
    <div>
      <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100 mb-3 flex items-center gap-2">
        <Sparkles className="w-4 h-4 text-primary-500" />
        Expert Add-Ons
      </h2>
      <Card className="p-5">
        <div className="flex items-start justify-between gap-3 flex-wrap mb-4">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">{purchase.addonName}</h3>
              <StatusBadge status={purchase.status} />
            </div>
            {purchase.purchasedAt && (
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                Purchased {new Date(purchase.purchasedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
              </p>
            )}
          </div>
        </div>

        {/* Status-specific content */}
        {purchase.status === 'purchased' && !purchase.intake && (
          <div className="rounded-xl bg-primary-50 dark:bg-primary-900/20 border border-primary-100 dark:border-primary-800 p-4 mb-4">
            <p className="text-sm font-medium text-primary-900 dark:text-primary-100 mb-1">Next step: submit your event details</p>
            <p className="text-xs text-primary-700 dark:text-primary-300">
              Tell your expert about your event so they can prepare a personalized session for you.
            </p>
          </div>
        )}

        {purchase.status === 'intake_submitted' && (
          <div className="rounded-xl bg-violet-50 dark:bg-violet-900/20 border border-violet-100 dark:border-violet-800 p-4 mb-4">
            <p className="text-sm font-medium text-violet-900 dark:text-violet-100 mb-1">Details received — we&apos;ll be in touch</p>
            <p className="text-xs text-violet-700 dark:text-violet-300">
              Our team will reach out within 1 business day to schedule your expert session.
            </p>
          </div>
        )}

        {purchase.status === 'scheduling_requested' && (
          <div className="rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-100 dark:border-amber-800 p-4 mb-4">
            <p className="text-sm font-medium text-amber-900 dark:text-amber-100 mb-1">Scheduling your session</p>
            <p className="text-xs text-amber-700 dark:text-amber-300">
              Check your email — a scheduling invitation will arrive shortly.
            </p>
          </div>
        )}

        {purchase.status === 'scheduled' && (
          <div className="rounded-xl bg-primary-50 dark:bg-primary-900/20 border border-primary-100 dark:border-primary-800 p-4 mb-4">
            <p className="text-sm font-medium text-primary-900 dark:text-primary-100 mb-1">Your session is confirmed</p>
            <p className="text-xs text-primary-700 dark:text-primary-300">
              Check your calendar for the session invite. We look forward to working with you!
            </p>
          </div>
        )}

        {purchase.status === 'completed' && (
          <div className="rounded-xl bg-success-50 dark:bg-success-900/20 border border-success-100 dark:border-success-800 p-4 mb-4">
            <div className="flex items-center gap-2 mb-1">
              <Star className="w-4 h-4 text-success-600 dark:text-success-400" />
              <p className="text-sm font-medium text-success-900 dark:text-success-100">Session completed</p>
            </div>
            <p className="text-xs text-success-700 dark:text-success-300">
              Your Guided Event Launch session has been completed. Good luck with your event!
            </p>
          </div>
        )}

        {purchase.status === 'canceled' && (
          <div className="rounded-xl bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 p-4 mb-4">
            <p className="text-sm text-neutral-600 dark:text-neutral-400">This add-on has been canceled.</p>
          </div>
        )}

        {/* CTA */}
        {purchase.status === 'purchased' && !purchase.intake && (
          <Button variant="primary" onClick={() => setShowIntakeModal(true)}>
            Submit event details
          </Button>
        )}

        {/* Intake summary (collapsible) */}
        {purchase.intake && (
          <div className="mt-3">
            <button
              type="button"
              onClick={() => setShowIntakeDetails(v => !v)}
              className="flex items-center gap-1.5 text-xs font-medium text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 transition-colors"
            >
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showIntakeDetails ? 'rotate-180' : ''}`} />
              {showIntakeDetails ? 'Hide details' : 'View submitted details'}
            </button>
            {showIntakeDetails && (
              <div className="mt-3 space-y-2 text-sm text-neutral-700 dark:text-neutral-300 border-t border-neutral-100 dark:border-neutral-800 pt-3">
                <div className="flex items-center gap-2"><User className="w-3.5 h-3.5 text-neutral-400" />{purchase.intake.contactName}</div>
                <div className="flex items-center gap-2"><Mail className="w-3.5 h-3.5 text-neutral-400" />{purchase.intake.contactEmail}</div>
                {purchase.intake.contactPhone && (
                  <div className="flex items-center gap-2"><Phone className="w-3.5 h-3.5 text-neutral-400" />{purchase.intake.contactPhone}</div>
                )}
                <div className="mt-2">
                  <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide mb-0.5">Event goal</p>
                  <p className="text-sm">{purchase.intake.eventGoal}</p>
                </div>
                {(purchase.intake.supportTopics || []).length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-1">
                    {purchase.intake.supportTopics.map(t => (
                      <span key={t} className="px-2 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-700 text-xs text-neutral-600 dark:text-neutral-300">{t}</span>
                    ))}
                  </div>
                )}
                {purchase.intake.preferredTimes && (
                  <div className="flex items-start gap-2 mt-1"><Clock className="w-3.5 h-3.5 text-neutral-400 mt-0.5 flex-shrink-0" />{purchase.intake.preferredTimes}</div>
                )}
                {purchase.intake.estimatedVolunteerCount && (
                  <div className="flex items-center gap-2"><Calendar className="w-3.5 h-3.5 text-neutral-400" />~{purchase.intake.estimatedVolunteerCount} volunteers</div>
                )}
              </div>
            )}
          </div>
        )}
      </Card>

      {showIntakeModal && (
        <IntakeModal
          purchaseId={purchase.id}
          onClose={() => setShowIntakeModal(false)}
          onSuccess={() => { setShowIntakeModal(false); fetchAddon(); }}
        />
      )}
    </div>
  );
}
```

- [ ] **Step 7.2: Verify TypeScript compiles without errors**

```bash
cd g:/volunteerflow-project/volunteerflow/frontend
npx tsc --noEmit 2>&1 | grep -i "GuidedEventLaunchCard" | head -20
```

Expected: no output (no errors in this file). Fix any type errors before continuing.

- [ ] **Step 7.3: Commit**

```bash
cd g:/volunteerflow-project
git add volunteerflow/frontend/src/components/events/GuidedEventLaunchCard.tsx volunteerflow/frontend/src/lib/addons.config.ts
git commit -m "feat: add GuidedEventLaunchCard component with Stripe + PayPal + intake modal"
```

---

## Task 8: Wire GuidedEventLaunchCard into EventDetail

**Files:**
- Modify: `frontend/src/components/events/EventDetail.tsx`
- Modify: `frontend/src/pages/events.tsx`

- [ ] **Step 8.1: Add import and prop to EventDetail**

Open `frontend/src/components/events/EventDetail.tsx`. Find the existing imports at the top. After the last import statement (which imports from `./types`), add:

```tsx
import { GuidedEventLaunchCard } from './GuidedEventLaunchCard';
```

- [ ] **Step 8.2: Add userRole prop to EventDetailProps interface**

In `EventDetail.tsx`, find `export interface EventDetailProps {` (around line 95). Add `userRole?: string;` as the last property before the closing `}`:

```tsx
export interface EventDetailProps {
  activeEvent: VolunteerEvent;
  openShiftId: string | null;
  shiftSignups: Record<string, { loading: boolean; data: ShiftSignupEntry[] }>;
  skillsMatchingEnabled: boolean;
  suggestedVolunteers: SuggestedVolunteer[];
  loadingSuggestions: boolean;
  locationMap: Record<string, { name: string; color: string }>;
  onBack: () => void;
  onEdit: (ev: VolunteerEvent) => void;
  onCheckin: (ev: { id: string; title: string }) => void;
  onToggleShift: (eventId: string, shiftId: string) => void;
  userRole?: string;
}
```

- [ ] **Step 8.3: Destructure userRole in the component function**

In `EventDetail.tsx`, find the function signature:

```tsx
export function EventDetail({
  activeEvent,
  openShiftId,
  shiftSignups,
  skillsMatchingEnabled,
  suggestedVolunteers,
  loadingSuggestions,
  locationMap,
  onBack,
  onEdit,
  onCheckin,
  onToggleShift,
}: EventDetailProps) {
```

Change it to:

```tsx
export function EventDetail({
  activeEvent,
  openShiftId,
  shiftSignups,
  skillsMatchingEnabled,
  suggestedVolunteers,
  loadingSuggestions,
  locationMap,
  onBack,
  onEdit,
  onCheckin,
  onToggleShift,
  userRole = '',
}: EventDetailProps) {
```

- [ ] **Step 8.4: Insert GuidedEventLaunchCard section**

In `EventDetail.tsx`, find the comment `{/* Suggested volunteers */}` (around line 429). Insert the following block immediately before it:

```tsx
      {/* Guided Event Launch add-on */}
      <GuidedEventLaunchCard
        eventId={activeEvent.id}
        userCanManage={userRole === 'admin' || userRole === 'manage_events'}
      />
```

- [ ] **Step 8.5: Pass userRole from events.tsx**

Open `frontend/src/pages/events.tsx`. Find where `usePlan` is used:

```tsx
const { can } = usePlan();
```

Add the following line immediately after it to read the current user's role from localStorage:

```tsx
const userRole = typeof window !== 'undefined'
  ? (() => { try { return JSON.parse(localStorage.getItem('vf_user') || '{}').role || ''; } catch { return ''; } })()
  : '';
```

Then find where `<EventDetail` is rendered (search for `<EventDetail` in events.tsx). Add the `userRole` prop to it:

```tsx
<EventDetail
  // ... existing props ...
  userRole={userRole}
/>
```

- [ ] **Step 8.6: Verify TypeScript compiles**

```bash
cd g:/volunteerflow-project/volunteerflow/frontend
npx tsc --noEmit 2>&1 | grep -E "EventDetail|events\.tsx" | head -20
```

Expected: no errors. Fix any before continuing.

- [ ] **Step 8.7: Commit**

```bash
cd g:/volunteerflow-project
git add volunteerflow/frontend/src/components/events/EventDetail.tsx volunteerflow/frontend/src/pages/events.tsx
git commit -m "feat: wire GuidedEventLaunchCard into EventDetail"
```

---

## Task 9: Staff org UI — Add-ons tab

**Files:**
- Modify: `frontend/src/components/staff/OrgWorkspaceTabs.tsx`
- Modify: `frontend/src/pages/staff/orgs/[id].tsx`

- [ ] **Step 9.1: Add "Add-ons" tab to OrgWorkspaceTabs**

Open `frontend/src/components/staff/OrgWorkspaceTabs.tsx`. Find the `TABS` const:

```tsx
const TABS = [
  { id: 'overview',  label: 'Overview' },
  { id: 'account',   label: 'Account' },
  { id: 'notes',     label: 'Notes' },
  { id: 'activity',  label: 'Activity' },
  { id: 'billing',   label: 'Billing' },
  { id: 'sessions',  label: 'Sessions' },
] as const;
```

Replace it with:

```tsx
const TABS = [
  { id: 'overview',  label: 'Overview' },
  { id: 'account',   label: 'Account' },
  { id: 'notes',     label: 'Notes' },
  { id: 'activity',  label: 'Activity' },
  { id: 'billing',   label: 'Billing' },
  { id: 'sessions',  label: 'Sessions' },
  { id: 'addons',    label: 'Add-ons' },
] as const;
```

- [ ] **Step 9.2: Add `VALID_TABS` entry and AddonsTab component in orgs/[id].tsx**

Open `frontend/src/pages/staff/orgs/[id].tsx`.

**Part A — Add `AddonsTab` interface and component before the main page function.**

Find the line `const VALID_TABS = ['overview', 'account', 'notes', 'activity', 'billing', 'sessions'];` (around line 847). Replace it with:

```tsx
const VALID_TABS = ['overview', 'account', 'notes', 'activity', 'billing', 'sessions', 'addons'];
```

**Part B — Add the `AddonPurchaseRow` interface and `AddonsTab` component.** Find the `// ---------------------------------------------------------------------------` comment block just before the main page function (`export default function OrgWorkspacePage`). Insert the following before it:

```tsx
// ---------------------------------------------------------------------------
// Add-ons tab
// ---------------------------------------------------------------------------

interface AddonIntakeSummary {
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  eventGoal: string;
  estimatedVolunteerCount: number | null;
  supportTopics: string[];
  preferredTimes: string;
  notes: string;
  submittedAt: string;
}

interface AddonPurchaseRow {
  id: string;
  eventId: string;
  eventTitle: string;
  addonType: string;
  addonName: string;
  priceCents: number;
  currency: string;
  paymentStatus: string;
  paymentProvider: string | null;
  status: string;
  purchasedAt: string | null;
  purchasedByName: string;
  purchasedByEmail: string;
  intake: AddonIntakeSummary | null;
}

const ADDON_STATUS_LABELS: Record<string, string> = {
  purchased:            'Purchased',
  intake_submitted:     'Details Submitted',
  scheduling_requested: 'Scheduling',
  scheduled:            'Scheduled',
  completed:            'Completed',
  canceled:             'Canceled',
};

const ADDON_STATUS_COLORS: Record<string, string> = {
  purchased:            'bg-blue-900 text-blue-200',
  intake_submitted:     'bg-violet-900 text-violet-200',
  scheduling_requested: 'bg-amber-900 text-amber-200',
  scheduled:            'bg-green-900 text-green-200',
  completed:            'bg-emerald-900 text-emerald-200',
  canceled:             'bg-gray-800 text-gray-400',
};

const WORKFLOW_STATUSES = ['purchased', 'intake_submitted', 'scheduling_requested', 'scheduled', 'completed', 'canceled'];

function AddonsTab({ orgId }: { orgId: string }) {
  const [addons, setAddons] = useState<AddonPurchaseRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  useEffect(() => {
    if (!orgId) return;
    setLoading(true);
    staffApi.get<{ data: AddonPurchaseRow[] }>(`/orgs/${orgId}/addons`)
      .then(res => setAddons((res as unknown as { data: AddonPurchaseRow[] }).data || []))
      .catch(() => setError('Failed to load add-ons.'))
      .finally(() => setLoading(false));
  }, [orgId]);

  async function handleStatusChange(purchaseId: string, newStatus: string) {
    setUpdatingId(purchaseId);
    try {
      await staffApi.patch(`/orgs/${orgId}/addons/${purchaseId}/status`, { status: newStatus });
      setAddons(prev => prev.map(a => a.id === purchaseId ? { ...a, status: newStatus } : a));
    } catch {
      setError('Failed to update status.');
    } finally {
      setUpdatingId(null);
    }
  }

  if (loading) return (
    <div className="space-y-2 animate-pulse">
      {[1, 2, 3].map(i => <div key={i} className="h-14 bg-gray-800 rounded" />)}
    </div>
  );

  if (error) return <p className="text-red-400 text-sm">{error}</p>;

  if (!addons.length) return (
    <div className="text-center py-12 text-gray-500">
      <p className="text-sm">No add-on purchases yet for this organization.</p>
    </div>
  );

  return (
    <div className="space-y-2">
      {addons.map(addon => (
        <div key={addon.id} className="bg-gray-800 rounded-lg border border-gray-700 overflow-hidden">
          <div className="px-4 py-3 flex flex-wrap items-center gap-3">
            {/* Event + addon name */}
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-gray-100 truncate">{addon.eventTitle}</p>
              <p className="text-xs text-gray-400">{addon.addonName} · {addon.purchasedByName}</p>
            </div>
            {/* Status badge */}
            <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${ADDON_STATUS_COLORS[addon.status] || 'bg-gray-700 text-gray-300'}`}>
              {ADDON_STATUS_LABELS[addon.status] || addon.status}
            </span>
            {/* Status update select */}
            <select
              value={addon.status}
              disabled={updatingId === addon.id}
              onChange={e => handleStatusChange(addon.id, e.target.value)}
              className="bg-gray-900 text-gray-100 text-xs border border-gray-700 rounded px-2 py-1 focus:outline-none focus:ring-1 focus:ring-amber-500 disabled:opacity-50"
            >
              {WORKFLOW_STATUSES.map(s => (
                <option key={s} value={s}>{ADDON_STATUS_LABELS[s] || s}</option>
              ))}
            </select>
            {/* Expand toggle */}
            {addon.intake && (
              <button
                type="button"
                onClick={() => setExpandedId(expandedId === addon.id ? null : addon.id)}
                className="text-xs text-gray-400 hover:text-gray-200 transition-colors whitespace-nowrap"
              >
                {expandedId === addon.id ? 'Hide details' : 'View intake'}
              </button>
            )}
            {/* Payment + date */}
            <div className="text-right text-xs text-gray-500 whitespace-nowrap">
              <p>${(addon.priceCents / 100).toFixed(2)} · {addon.paymentStatus}</p>
              {addon.purchasedAt && (
                <p>{new Date(addon.purchasedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</p>
              )}
            </div>
          </div>
          {/* Expanded intake */}
          {expandedId === addon.id && addon.intake && (
            <div className="border-t border-gray-700 bg-gray-900/50 px-4 py-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div><p className="text-gray-500 mb-0.5">Contact</p><p className="text-gray-200">{addon.intake.contactName} · {addon.intake.contactEmail}</p></div>
              {addon.intake.contactPhone && <div><p className="text-gray-500 mb-0.5">Phone</p><p className="text-gray-200">{addon.intake.contactPhone}</p></div>}
              {addon.intake.estimatedVolunteerCount && <div><p className="text-gray-500 mb-0.5">Volunteers</p><p className="text-gray-200">~{addon.intake.estimatedVolunteerCount}</p></div>}
              <div className="sm:col-span-2"><p className="text-gray-500 mb-0.5">Event goal</p><p className="text-gray-200">{addon.intake.eventGoal}</p></div>
              {addon.intake.supportTopics?.length > 0 && (
                <div className="sm:col-span-2"><p className="text-gray-500 mb-0.5">Help needed</p><div className="flex flex-wrap gap-1 mt-0.5">{addon.intake.supportTopics.map(t => <span key={t} className="bg-gray-700 text-gray-300 px-2 py-0.5 rounded-full text-xs">{t}</span>)}</div></div>
              )}
              {addon.intake.preferredTimes && <div className="sm:col-span-2"><p className="text-gray-500 mb-0.5">Preferred times</p><p className="text-gray-200">{addon.intake.preferredTimes}</p></div>}
              {addon.intake.notes && <div className="sm:col-span-2"><p className="text-gray-500 mb-0.5">Notes</p><p className="text-gray-200">{addon.intake.notes}</p></div>}
              <div><p className="text-gray-500 mb-0.5">Submitted</p><p className="text-gray-200">{formatDate(addon.intake.submittedAt)}</p></div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
```

**Part C — Add missing `staffApi` import check.** In `frontend/src/pages/staff/orgs/[id].tsx`, verify at the top of the file that `staffApi` is imported (it should already be there based on existing code). If not, add it:

```tsx
import { staffApi, StaffApiError } from '@/lib/staffApi';
```

**Part D — Add `staffApi.patch` if not already defined.** Check `frontend/src/lib/staffApi.ts` (or `.js`) for a `patch` method. If it exists, skip this step. If it does not, add the following to the `staffApi` object:

```ts
patch: async <T>(path: string, body?: unknown): Promise<T> => {
  // Same implementation as post but with PATCH method
  const token = typeof window !== 'undefined' ? document.cookie.split(';').find(c => c.trim().startsWith('vf_staff_token='))?.split('=')[1] : '';
  const res = await fetch(`${STAFF_API_BASE}${path}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${decodeURIComponent(token)}` } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) { const j = await res.json().catch(() => ({})); throw new StaffApiError((j as {error?: string}).error || res.statusText, res.status); }
  return res.json() as Promise<T>;
},
```

- [ ] **Step 9.3: Render AddonsTab in the main page component**

In `frontend/src/pages/staff/orgs/[id].tsx`, find the section where tabs are rendered (search for `{activeTab === 'billing'`). After the billing tab block, add:

```tsx
{activeTab === 'addons' && id && (
  <AddonsTab orgId={id as string} />
)}
```

- [ ] **Step 9.4: Verify TypeScript compiles**

```bash
cd g:/volunteerflow-project/volunteerflow/frontend
npx tsc --noEmit 2>&1 | grep -E "OrgWorkspaceTabs|\[id\]\.tsx" | head -20
```

Expected: no errors. Fix any before continuing.

- [ ] **Step 9.5: Commit**

```bash
cd g:/volunteerflow-project
git add volunteerflow/frontend/src/components/staff/OrgWorkspaceTabs.tsx volunteerflow/frontend/src/pages/staff/orgs/[id].tsx
git commit -m "feat: add Add-ons tab to staff org detail page"
```

---

## Task 10: Final build verification and full test run

- [ ] **Step 10.1: Run full backend test suite**

```bash
cd g:/volunteerflow-project/volunteerflow/backend
npm test --forceExit 2>&1 | tail -30
```

Expected: all tests pass. Fix any failures.

- [ ] **Step 10.2: Run Next.js production build**

```bash
cd g:/volunteerflow-project/volunteerflow/frontend
npm run build 2>&1 | tail -30
```

Expected: `Compiled successfully` with no TypeScript errors or missing module errors. Fix any before proceeding.

- [ ] **Step 10.3: Final commit**

```bash
cd g:/volunteerflow-project
git add -A
git commit -m "feat: complete Guided Event Launch add-on feature

- event_addon_purchases + event_addon_intake DB tables
- /api/event-addons route: GET, Stripe checkout, PayPal create/capture, webhook, intake, status
- Staff routes: GET list + PATCH status on /api/staff/orgs/:orgId/addons
- GuidedEventLaunchCard component with full state machine + intake modal
- EventDetail integration
- Staff org Add-ons tab with status management"
```

---

## Self-Review Notes

**Spec coverage verified:**
- ✅ Per-event purchase tied to org/event/user/payment/status
- ✅ Duplicate purchase prevention via UNIQUE constraint + 409 response
- ✅ Stripe Checkout (one-time `mode: 'payment'`) + webhook
- ✅ PayPal Orders v2 create + capture
- ✅ Intake form with all fields + validation
- ✅ All 7 workflow statuses in VALID_STATUSES
- ✅ Admin + manage_events permission check on all mutations
- ✅ Centralized price config (backend + frontend)
- ✅ GuidedEventLaunchCard with all rendered states
- ✅ Placed in EventDetail after Eligibility section
- ✅ Staff org Add-ons tab with status dropdown
- ✅ All queries scoped to org_id; no client-supplied org trusted

**Payments:** Stripe is **fully wired** (Checkout Session + webhook). PayPal is **fully wired** (Orders v2 create + capture). `ADDON_STRIPE_WEBHOOK_SECRET` must be added as a separate Stripe dashboard webhook pointing to `/api/event-addons/stripe/webhook`.

**Assumptions:**
1. `vf_user` in localStorage contains `{ role: 'admin' | '<orgRoleId>' }` — used client-side to gate rendering.
2. `staffApi` already has `.get()` and `.post()` — `.patch()` may need to be added (Task 9.2 Part D).
3. PayPal JS SDK (`@paypal/react-paypal-js`) is already installed — used in existing BillingTab.
4. `NEXT_PUBLIC_PAYPAL_CLIENT_ID` env var already set for the frontend.

**Recommended follow-up:**
- Email notification to org admin on purchase confirmation (use existing `sendEmail` / `mailer.js`)
- Email notification to staff team when intake is submitted (use existing alert system)
- Cron job to expire stale `pending` rows after 24h (add to `staff/cron.js`)
- Staff refund action that calls `stripe.refunds.create()` and sets `payment_status = 'refunded'`
