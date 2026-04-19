# Guided Event Launch — Tier Differentiation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Snapshot the purchasing org's plan tier at checkout and surface it as tier-specific sales copy (Launch/Flow/Impact), two optional follow-up workflow statuses, a plan tier badge in the staff tab, and conditional follow-up options in the staff status dropdown.

**Architecture:** `plan_tier` is stored on `event_addon_purchases` at checkout time (Stripe + PayPal) by querying `users.plan`; `follow_up_scheduled` and `follow_up_completed` are appended to `VALID_STATUSES`; the card reads `usePlan().currentPlan` to pick tier-specific copy from a new `ADDON_TIER_CONFIGS` constant; the staff tab shows a tier badge and gates follow-up statuses in the dropdown to Impact purchases only.

**Tech Stack:** Node.js/Express (backend), PostgreSQL (pg Pool), Next.js 14 + TypeScript (frontend), Jest + Supertest (backend tests)

---

## Files Changed

| File | Role |
|------|------|
| `volunteerflow/backend/src/db.js` | Add `plan_tier` column to CREATE TABLE + ALTER TABLE migration |
| `volunteerflow/backend/src/config/addons.js` | Export `VALID_ADDON_STATUSES` with two new statuses |
| `volunteerflow/backend/src/routes/event-addons.js` | Extend `VALID_STATUSES`; add `planTier` to `mapPurchase`; capture `plan_tier` in Stripe + PayPal checkout |
| `volunteerflow/backend/src/__tests__/eventAddons.test.js` | New tests for follow-up statuses, `planTier` in GET, and plan_tier captured at INSERT |
| `volunteerflow/frontend/src/lib/addons.config.ts` | Add `ADDON_TIER_CONFIGS` and `PlanTier` type |
| `volunteerflow/frontend/src/components/events/GuidedEventLaunchCard.tsx` | Tier-specific sales copy; follow-up state blocks for Impact tier |
| `volunteerflow/frontend/src/pages/staff/orgs/[id].tsx` | Plan tier badge; follow-up statuses in dropdown gated to Impact |

---

### Task 1: DB schema — add `plan_tier` column

**Files:**
- Modify: `volunteerflow/backend/src/db.js:2997-3016`

- [ ] **Step 1: Add `plan_tier` to CREATE TABLE and ALTER TABLE**

  Open `volunteerflow/backend/src/db.js`.

  In the `CREATE TABLE IF NOT EXISTS event_addon_purchases` block (around line 2997), add `plan_tier` between `status` and `purchased_at`:

  ```js
  // Before:
        status               TEXT        NOT NULL DEFAULT 'purchased',
        purchased_at         TIMESTAMPTZ,
  
  // After:
        status               TEXT        NOT NULL DEFAULT 'purchased',
        plan_tier            TEXT        NOT NULL DEFAULT 'launch',
        purchased_at         TIMESTAMPTZ,
  ```

  Then add an ALTER TABLE migration after the three index CREATE statements (after line 3019):

  ```js
  await client.query(`ALTER TABLE event_addon_purchases ADD COLUMN IF NOT EXISTS plan_tier TEXT NOT NULL DEFAULT 'launch'`);
  ```

- [ ] **Step 2: Verify the server starts without error**

  Run: `cd volunteerflow/backend && node -e "require('./src/db')" 2>&1 | head -5`

  Expected: no syntax errors printed.

- [ ] **Step 3: Commit**

  ```bash
  git add volunteerflow/backend/src/db.js
  git commit -m "feat: add plan_tier column to event_addon_purchases"
  ```

---

### Task 2: Backend — extend `VALID_STATUSES`, fix `mapPurchase`, export `VALID_ADDON_STATUSES`

**Files:**
- Modify: `volunteerflow/backend/src/routes/event-addons.js:4-7,34-52`
- Modify: `volunteerflow/backend/src/config/addons.js`
- Modify: `volunteerflow/backend/src/__tests__/eventAddons.test.js`

- [ ] **Step 1: Write failing tests**

  Append these three test blocks to `volunteerflow/backend/src/__tests__/eventAddons.test.js`:

  ```js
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
  ```

- [ ] **Step 2: Run tests to verify they fail**

  Run: `cd volunteerflow/backend && npx jest eventAddons --no-coverage 2>&1 | tail -20`

  Expected: 3 new failures — `follow_up_scheduled` and `follow_up_completed` return 400 (not in VALID_STATUSES), and `planTier` is `undefined` in the GET response.

- [ ] **Step 3: Extend VALID_STATUSES in `event-addons.js`**

  Open `volunteerflow/backend/src/routes/event-addons.js`.

  Replace lines 4-7:
  ```js
  // Before:
  const VALID_STATUSES = [
    'purchased', 'intake_submitted', 'scheduling_requested',
    'scheduled', 'completed', 'canceled',
  ];

  // After:
  const VALID_STATUSES = [
    'purchased', 'intake_submitted', 'scheduling_requested',
    'scheduled', 'completed', 'canceled',
    'follow_up_scheduled', 'follow_up_completed',
  ];
  ```

- [ ] **Step 4: Add `planTier` to `mapPurchase` in `event-addons.js`**

  In the `mapPurchase` function (lines 34-52), add `planTier` after `status`:

  ```js
  // Before:
      status: r.status,
      purchasedAt: r.purchased_at ?? null,

  // After:
      status: r.status,
      planTier: r.plan_tier ?? 'launch',
      purchasedAt: r.purchased_at ?? null,
  ```

- [ ] **Step 5: Export `VALID_ADDON_STATUSES` from `addons.js`**

  Open `volunteerflow/backend/src/config/addons.js`.

  Replace the entire file:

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

  const VALID_ADDON_STATUSES = [
    'purchased', 'intake_submitted', 'scheduling_requested',
    'scheduled', 'completed', 'canceled',
    'follow_up_scheduled', 'follow_up_completed',
  ];

  module.exports = { ADDON_PRICES, VALID_ADDON_STATUSES };
  ```

- [ ] **Step 6: Run tests to verify they pass**

  Run: `cd volunteerflow/backend && npx jest eventAddons --no-coverage 2>&1 | tail -20`

  Expected: All tests pass (previously passing + 3 new).

- [ ] **Step 7: Commit**

  ```bash
  git add volunteerflow/backend/src/routes/event-addons.js volunteerflow/backend/src/config/addons.js volunteerflow/backend/src/__tests__/eventAddons.test.js
  git commit -m "feat: extend VALID_STATUSES with follow-up statuses; add planTier to mapPurchase"
  ```

---

### Task 3: Capture `plan_tier` at Stripe + PayPal checkout

**Files:**
- Modify: `volunteerflow/backend/src/routes/event-addons.js:99-197,245-331`
- Modify: `volunteerflow/backend/src/__tests__/eventAddons.test.js`

The users query in the Stripe handler (currently at line 157) comes *after* the INSERT, but `plan_tier` is needed at INSERT time. The fix is to move the users query (with `plan` added to the SELECT) to before the existing/INSERT check block. For PayPal, there is no existing users query — add one in the same position.

- [ ] **Step 1: Write failing tests**

  Append to `volunteerflow/backend/src/__tests__/eventAddons.test.js`:

  ```js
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
  ```

- [ ] **Step 2: Run tests to verify they fail**

  Run: `cd volunteerflow/backend && npx jest eventAddons --no-coverage 2>&1 | tail -30`

  Expected: The 3 new tests fail because `plan_tier` is not captured in the INSERT params.

- [ ] **Step 3: Restructure Stripe checkout to fetch plan before INSERT**

  Open `volunteerflow/backend/src/routes/event-addons.js`.

  In the `POST /stripe/checkout` handler, the current flow is:
  1. Auth check
  2. Validate eventId
  3. Query event ownership
  4. Query existing purchase
  5. If existing: reset to pending → else INSERT
  6. **[currently here]** Query users for stripe_customer_id + email
  7. Create Stripe session

  Move step 6 to before step 3 (event query), and add `plan` to the SELECT. Replace the existing users query at approximately line 157 AND restructure the handler so that users are fetched first.

  Find this block (lines 99-115 approximately):
  ```js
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
  ```

  Replace with:
  ```js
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

      // Fetch user info early — needed for plan_tier snapshot and Stripe session
      const { rows: userRows } = await pool.query(
        'SELECT stripe_customer_id, email, plan FROM users WHERE id = $1',
        [req.orgId]
      );
      const user = userRows[0] || {};
      const planTier = user.plan || 'launch';

      // Verify event belongs to this org
      const { rows: evRows } = await pool.query(
        'SELECT id, title FROM events WHERE id = $1 AND org_id = $2',
        [eventId, req.orgId]
      );
      if (!evRows.length) return res.status(404).json({ success: false, error: 'Event not found' });
  ```

  Then find and update the reset-to-pending UPDATE (around line 141):
  ```js
  // Before:
        await pool.query(
          'UPDATE event_addon_purchases SET payment_status = $1, updated_at = NOW() WHERE id = $2',
          ['pending', existing.id]
        );

  // After:
        await pool.query(
          'UPDATE event_addon_purchases SET payment_status = $1, plan_tier = $2, updated_at = NOW() WHERE id = $3',
          ['pending', planTier, existing.id]
        );
  ```

  Then find and update the INSERT (around line 148):
  ```js
  // Before:
        await pool.query(
          `INSERT INTO event_addon_purchases
             (id, org_id, event_id, addon_type, addon_name, price_cents, currency,
              purchased_by_user_id, payment_status, status, created_at, updated_at)
           VALUES ($1,$2,$3,'guided_event_launch',$4,$5,$6,$7,'pending','purchased',NOW(),NOW())`,
          [purchaseId, req.orgId, eventId, addonConfig.name, addonConfig.cents, addonConfig.currency, req.user.sub]
        );

  // After:
        await pool.query(
          `INSERT INTO event_addon_purchases
             (id, org_id, event_id, addon_type, addon_name, price_cents, currency,
              purchased_by_user_id, payment_status, status, plan_tier, created_at, updated_at)
           VALUES ($1,$2,$3,'guided_event_launch',$4,$5,$6,$7,'pending','purchased',$8,NOW(),NOW())`,
          [purchaseId, req.orgId, eventId, addonConfig.name, addonConfig.cents, addonConfig.currency, req.user.sub, planTier]
        );
  ```

  Finally, remove the now-duplicate `const { rows: userRows }` query that was at the old location (around line 157):
  ```js
  // Delete these lines entirely:
      const { rows: userRows } = await pool.query(
        'SELECT stripe_customer_id, email FROM users WHERE id = $1',
        [req.orgId]
      );
      const user = userRows[0] || {};
  ```

- [ ] **Step 4: Add users query and plan_tier to PayPal create-order**

  In `POST /paypal/create-order`, find the handler start (around line 246):
  ```js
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
  ```

  Replace to add a users query before the event check:
  ```js
  router.post('/paypal/create-order', requireAuth, async (req, res) => {
    try {
      if (!(await canManageAddon(req))) {
        return res.status(403).json({ success: false, error: 'Not authorized to purchase add-ons' });
      }

      const { eventId } = req.body;
      if (!eventId || typeof eventId !== 'string') {
        return res.status(400).json({ success: false, error: 'eventId is required' });
      }

      // Fetch user plan for plan_tier snapshot
      const { rows: userRows } = await pool.query(
        'SELECT stripe_customer_id, email, plan FROM users WHERE id = $1',
        [req.orgId]
      );
      const planTier = (userRows[0] || {}).plan || 'launch';

      const { rows: evRows } = await pool.query(
  ```

  Then find and update the reset-to-pending UPDATE (around line 279):
  ```js
  // Before:
        await pool.query(
          'UPDATE event_addon_purchases SET payment_status = $1, payment_provider = $2, updated_at = NOW() WHERE id = $3',
          ['pending', 'paypal', purchaseId]
        );

  // After:
        await pool.query(
          'UPDATE event_addon_purchases SET payment_status = $1, payment_provider = $2, plan_tier = $3, updated_at = NOW() WHERE id = $4',
          ['pending', 'paypal', planTier, purchaseId]
        );
  ```

  Then find and update the INSERT (around line 284):
  ```js
  // Before:
        await pool.query(
          `INSERT INTO event_addon_purchases
             (id, org_id, event_id, addon_type, addon_name, price_cents, currency,
              purchased_by_user_id, payment_status, payment_provider, status, created_at, updated_at)
           VALUES ($1,$2,$3,'guided_event_launch',$4,$5,$6,$7,'pending','paypal','purchased',NOW(),NOW())`,
          [purchaseId, req.orgId, eventId, addonConfig.name, addonConfig.cents, addonConfig.currency, req.user.sub]
        );

  // After:
        await pool.query(
          `INSERT INTO event_addon_purchases
             (id, org_id, event_id, addon_type, addon_name, price_cents, currency,
              purchased_by_user_id, payment_status, payment_provider, status, plan_tier, created_at, updated_at)
           VALUES ($1,$2,$3,'guided_event_launch',$4,$5,$6,$7,'pending','paypal','purchased',$8,NOW(),NOW())`,
          [purchaseId, req.orgId, eventId, addonConfig.name, addonConfig.cents, addonConfig.currency, req.user.sub, planTier]
        );
  ```

- [ ] **Step 5: Run tests to verify all pass**

  Run: `cd volunteerflow/backend && npx jest eventAddons --no-coverage 2>&1 | tail -20`

  Expected: All tests pass (previously passing + 3 new plan_tier tests).

- [ ] **Step 6: Commit**

  ```bash
  git add volunteerflow/backend/src/routes/event-addons.js volunteerflow/backend/src/__tests__/eventAddons.test.js
  git commit -m "feat: capture plan_tier at Stripe and PayPal checkout"
  ```

---

### Task 4: Frontend config — add `ADDON_TIER_CONFIGS` and `PlanTier`

**Files:**
- Modify: `volunteerflow/frontend/src/lib/addons.config.ts`

- [ ] **Step 1: Add ADDON_TIER_CONFIGS and PlanTier to addons.config.ts**

  Open `volunteerflow/frontend/src/lib/addons.config.ts`.

  Replace the entire file:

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

  export const ADDON_TIER_CONFIGS = {
    launch: {
      tagline: 'Great for getting help when you need it',
      sessionLength: '30–60 min guided session',
      bullets: [
        'Standard booking queue',
        'Normal response time',
        'Personalized session with a VolunteerFlow expert',
      ],
      followUp: false,
    },
    flow: {
      tagline: 'Faster help with better event optimization',
      sessionLength: '30–60 min guided session',
      bullets: [
        'Priority scheduling',
        'Faster turnaround',
        'Light optimization guidance',
      ],
      followUp: false,
    },
    impact: {
      tagline: 'Hands-on expert support for high-impact events',
      sessionLength: '60 min session',
      bullets: [
        'Top priority scheduling',
        'Fastest turnaround',
        'Deeper strategy discussion',
        'Optional follow-up guidance',
      ],
      followUp: true,
    },
  } as const;

  export type PlanTier = keyof typeof ADDON_TIER_CONFIGS;
  ```

- [ ] **Step 2: Verify TypeScript compiles**

  Run: `cd volunteerflow/frontend && npx tsc --noEmit 2>&1 | head -20`

  Expected: No errors from `addons.config.ts`.

- [ ] **Step 3: Commit**

  ```bash
  git add volunteerflow/frontend/src/lib/addons.config.ts
  git commit -m "feat: add ADDON_TIER_CONFIGS and PlanTier to addons.config.ts"
  ```

---

### Task 5: GuidedEventLaunchCard — tier-specific copy + follow-up states

**Files:**
- Modify: `volunteerflow/frontend/src/components/events/GuidedEventLaunchCard.tsx`

Changes needed:
1. Import `ADDON_TIER_CONFIGS, PlanTier` from config and `usePlan` from context
2. Widen `AddonPurchase.status` to include follow-up values; add `planTier` field
3. Widen `STATUS_CONFIG` key to `string` and add follow-up entries
4. In the sales card (not-purchased state): read `usePlan().currentPlan`, look up tier config, render tier-specific `tagline`, `bullets`, and `sessionLength`
5. In the completed state block: branch on `purchase.planTier === 'impact'` for follow-up copy
6. Add state blocks for `follow_up_scheduled` and `follow_up_completed`

- [ ] **Step 1: Update imports**

  At the top of `GuidedEventLaunchCard.tsx`, find the existing import:
  ```ts
  import { ADDON_CONFIGS } from '@/lib/addons.config';
  ```

  Replace with:
  ```ts
  import { ADDON_CONFIGS, ADDON_TIER_CONFIGS } from '@/lib/addons.config';
  import { usePlan } from '@/context/usePlan';
  ```

- [ ] **Step 2: Update `AddonPurchase` interface**

  Find the `AddonPurchase` interface (around line 27). Replace the `status` type and add `planTier`:

  ```ts
  // Before:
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

  // After:
  interface AddonPurchase {
    id: string;
    eventId: string;
    addonType: string;
    addonName: string;
    priceCents: number;
    paymentStatus: 'pending' | 'paid' | 'failed' | 'refunded';
    paymentProvider: string | null;
    status: 'purchased' | 'intake_submitted' | 'scheduling_requested' | 'scheduled' | 'completed' | 'canceled' | 'follow_up_scheduled' | 'follow_up_completed';
    planTier: 'launch' | 'flow' | 'impact';
    purchasedAt: string | null;
    intake: AddonIntake | null;
  }
  ```

- [ ] **Step 3: Update `STATUS_CONFIG`**

  Find `STATUS_CONFIG` (around line 66). Replace the entire constant:

  ```ts
  const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
    purchased:            { label: 'Purchased',            color: 'text-blue-700 dark:text-blue-300',    bg: 'bg-blue-50 dark:bg-blue-900/30' },
    intake_submitted:     { label: 'Details Submitted',    color: 'text-violet-700 dark:text-violet-300', bg: 'bg-violet-50 dark:bg-violet-900/30' },
    scheduling_requested: { label: 'Scheduling',           color: 'text-amber-700 dark:text-amber-300',  bg: 'bg-amber-50 dark:bg-amber-900/30' },
    scheduled:            { label: 'Session Scheduled',    color: 'text-primary-700 dark:text-primary-300', bg: 'bg-primary-50 dark:bg-primary-900/30' },
    completed:            { label: 'Session Completed',    color: 'text-success-700 dark:text-success-300', bg: 'bg-success-50 dark:bg-success-900/30' },
    canceled:             { label: 'Canceled',             color: 'text-neutral-600 dark:text-neutral-400', bg: 'bg-neutral-100 dark:bg-neutral-800' },
    follow_up_scheduled:  { label: 'Follow-up Scheduled',  color: 'text-primary-700 dark:text-primary-300', bg: 'bg-primary-50 dark:bg-primary-900/30' },
    follow_up_completed:  { label: 'Follow-up Complete',   color: 'text-success-700 dark:text-success-300', bg: 'bg-success-50 dark:bg-success-900/30' },
  };
  ```

- [ ] **Step 4: Read `currentPlan` in the component and update the sales card**

  In the `GuidedEventLaunchCard` function body (around line 275), add `usePlan` after the existing state declarations:

  ```ts
  // Add after the existing useState declarations, around line 281:
  const { currentPlan } = usePlan();
  const tierConfig = ADDON_TIER_CONFIGS[currentPlan as keyof typeof ADDON_TIER_CONFIGS] ?? ADDON_TIER_CONFIGS.launch;
  ```

  Then in the not-purchased sales card (around line 336), replace the static copy section. Find:
  ```tsx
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
  ```

  Replace with:
  ```tsx
              <h3 className="text-base font-bold text-neutral-900 dark:text-neutral-100 mt-1">{ADDON_CONFIG.name}</h3>
              <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1">{tierConfig.tagline}</p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-3">{tierConfig.sessionLength}</p>
              <ul className="space-y-1.5 mb-4">
                {tierConfig.bullets.map(b => (
                  <li key={b} className="flex items-start gap-2 text-sm text-neutral-700 dark:text-neutral-300">
                    <CheckCircle className="w-4 h-4 text-success-500 mt-0.5 flex-shrink-0" />
                    {b}
                  </li>
                ))}
              </ul>
  ```

- [ ] **Step 5: Update the `completed` state block and add follow-up state blocks**

  Find the `completed` state block (around line 502):
  ```tsx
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
  ```

  Replace with:
  ```tsx
        {purchase.status === 'completed' && purchase.planTier !== 'impact' && (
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

        {purchase.status === 'completed' && purchase.planTier === 'impact' && (
          <div className="rounded-xl bg-success-50 dark:bg-success-900/20 border border-success-100 dark:border-success-800 p-4 mb-4">
            <div className="flex items-center gap-2 mb-1">
              <Star className="w-4 h-4 text-success-600 dark:text-success-400" />
              <p className="text-sm font-medium text-success-900 dark:text-success-100">Session completed</p>
            </div>
            <p className="text-xs text-success-700 dark:text-success-300">
              Your session is done. Your expert may reach out with optional follow-up guidance.
            </p>
          </div>
        )}

        {purchase.status === 'follow_up_scheduled' && (
          <div className="rounded-xl bg-primary-50 dark:bg-primary-900/20 border border-primary-100 dark:border-primary-800 p-4 mb-4">
            <div className="flex items-center gap-2 mb-1">
              <Calendar className="w-4 h-4 text-primary-600 dark:text-primary-400" />
              <p className="text-sm font-medium text-primary-900 dark:text-primary-100">Follow-up session scheduled</p>
            </div>
            <p className="text-xs text-primary-700 dark:text-primary-300">
              Follow-up session scheduled — check your calendar.
            </p>
          </div>
        )}

        {purchase.status === 'follow_up_completed' && (
          <div className="rounded-xl bg-success-50 dark:bg-success-900/20 border border-success-100 dark:border-success-800 p-4 mb-4">
            <div className="flex items-center gap-2 mb-1">
              <Star className="w-4 h-4 text-success-600 dark:text-success-400" />
              <p className="text-sm font-medium text-success-900 dark:text-success-100">Follow-up complete</p>
            </div>
            <p className="text-xs text-success-700 dark:text-success-300">
              Follow-up complete. Your expert support is finished.
            </p>
          </div>
        )}
  ```

- [ ] **Step 6: Verify TypeScript compiles**

  Run: `cd volunteerflow/frontend && npx tsc --noEmit 2>&1 | head -20`

  Expected: No errors from `GuidedEventLaunchCard.tsx`.

- [ ] **Step 7: Commit**

  ```bash
  git add volunteerflow/frontend/src/components/events/GuidedEventLaunchCard.tsx
  git commit -m "feat: tier-specific sales copy and Impact follow-up states in GuidedEventLaunchCard"
  ```

---

### Task 6: Staff Add-ons tab — tier badge + conditional follow-up dropdown

**Files:**
- Modify: `volunteerflow/frontend/src/pages/staff/orgs/[id].tsx:865-1005`

Changes needed:
1. Add `planTier: string` to `AddonPurchaseRow`
2. Add follow-up statuses to `ADDON_STATUS_LABELS` and `ADDON_STATUS_COLORS`
3. Add `PLAN_TIER_COLORS` constant
4. Render tier badge next to status badge in each row
5. Build the workflow status list per-row: base statuses + follow-up statuses only if `addon.planTier === 'impact'`

- [ ] **Step 1: Add `planTier` to `AddonPurchaseRow` interface**

  Find the `AddonPurchaseRow` interface (around line 865):
  ```ts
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
  ```

  Replace with:
  ```ts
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
    planTier: string;
    purchasedAt: string | null;
    purchasedByName: string;
    purchasedByEmail: string;
    intake: AddonIntakeSummary | null;
  }
  ```

- [ ] **Step 2: Add follow-up entries to `ADDON_STATUS_LABELS` and `ADDON_STATUS_COLORS`, and add `PLAN_TIER_COLORS`**

  Find `ADDON_STATUS_LABELS` (around line 882):
  ```ts
  const ADDON_STATUS_LABELS: Record<string, string> = {
    purchased:            'Purchased',
    intake_submitted:     'Details Submitted',
    scheduling_requested: 'Scheduling',
    scheduled:            'Scheduled',
    completed:            'Completed',
    canceled:             'Canceled',
  };
  ```

  Replace with:
  ```ts
  const ADDON_STATUS_LABELS: Record<string, string> = {
    purchased:            'Purchased',
    intake_submitted:     'Details Submitted',
    scheduling_requested: 'Scheduling',
    scheduled:            'Scheduled',
    completed:            'Completed',
    canceled:             'Canceled',
    follow_up_scheduled:  'Follow-up Scheduled',
    follow_up_completed:  'Follow-up Complete',
  };
  ```

  Find `ADDON_STATUS_COLORS` (around line 891):
  ```ts
  const ADDON_STATUS_COLORS: Record<string, string> = {
    purchased:            'bg-blue-900 text-blue-200',
    intake_submitted:     'bg-violet-900 text-violet-200',
    scheduling_requested: 'bg-amber-900 text-amber-200',
    scheduled:            'bg-green-900 text-green-200',
    completed:            'bg-emerald-900 text-emerald-200',
    canceled:             'bg-gray-800 text-gray-400',
  };
  ```

  Replace with:
  ```ts
  const ADDON_STATUS_COLORS: Record<string, string> = {
    purchased:            'bg-blue-900 text-blue-200',
    intake_submitted:     'bg-violet-900 text-violet-200',
    scheduling_requested: 'bg-amber-900 text-amber-200',
    scheduled:            'bg-green-900 text-green-200',
    completed:            'bg-emerald-900 text-emerald-200',
    canceled:             'bg-gray-800 text-gray-400',
    follow_up_scheduled:  'bg-blue-900 text-blue-200',
    follow_up_completed:  'bg-emerald-900 text-emerald-200',
  };

  const PLAN_TIER_COLORS: Record<string, string> = {
    launch: 'bg-gray-700 text-gray-300',
    flow:   'bg-blue-900 text-blue-200',
    impact: 'bg-purple-900 text-purple-200',
  };
  ```

- [ ] **Step 3: Update `WORKFLOW_STATUSES` and add per-row tier badge + conditional dropdown**

  Find `WORKFLOW_STATUSES` (around line 900):
  ```ts
  const WORKFLOW_STATUSES = ['purchased', 'intake_submitted', 'scheduling_requested', 'scheduled', 'completed', 'canceled'];
  ```

  Replace with:
  ```ts
  const BASE_WORKFLOW_STATUSES = ['purchased', 'intake_submitted', 'scheduling_requested', 'scheduled', 'completed', 'canceled'];
  const FOLLOW_UP_STATUSES = ['follow_up_scheduled', 'follow_up_completed'];
  ```

  Find the row render section in the `AddonsTab` return (around line 948):
  ```tsx
          <div key={addon.id} className="bg-gray-800 rounded-lg border border-gray-700 overflow-hidden">
            <div className="px-4 py-3 flex flex-wrap items-center gap-3">
              {/* Event + addon name */}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-100 truncate">{addon.eventTitle}</p>
                <p className="text-xs text-gray-400">{addon.addonName} &middot; {addon.purchasedByName}</p>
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
  ```

  Replace with:
  ```tsx
          <div key={addon.id} className="bg-gray-800 rounded-lg border border-gray-700 overflow-hidden">
            <div className="px-4 py-3 flex flex-wrap items-center gap-3">
              {/* Event + addon name */}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-100 truncate">{addon.eventTitle}</p>
                <p className="text-xs text-gray-400">{addon.addonName} &middot; {addon.purchasedByName}</p>
              </div>
              {/* Plan tier badge */}
              <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${PLAN_TIER_COLORS[addon.planTier] || 'bg-gray-700 text-gray-300'}`}>
                {addon.planTier || 'launch'}
              </span>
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
                {[...BASE_WORKFLOW_STATUSES, ...(addon.planTier === 'impact' ? FOLLOW_UP_STATUSES : [])].map(s => (
                  <option key={s} value={s}>{ADDON_STATUS_LABELS[s] || s}</option>
                ))}
              </select>
  ```

- [ ] **Step 4: Verify TypeScript compiles**

  Run: `cd volunteerflow/frontend && npx tsc --noEmit 2>&1 | head -20`

  Expected: No errors.

- [ ] **Step 5: Commit**

  ```bash
  git add volunteerflow/frontend/src/pages/staff/orgs/[id].tsx
  git commit -m "feat: plan tier badge and conditional follow-up dropdown in staff AddonsTab"
  ```

---

### Task 7: Final verification

- [ ] **Step 1: Run all backend tests**

  Run: `cd volunteerflow/backend && npx jest --no-coverage 2>&1 | tail -20`

  Expected: All tests pass, 0 failures.

- [ ] **Step 2: Run frontend type check and build**

  Run: `cd volunteerflow/frontend && npx tsc --noEmit 2>&1 | head -30`

  Expected: No TypeScript errors.

  Run: `cd volunteerflow/frontend && npm run build 2>&1 | tail -20`

  Expected: Build succeeds.

- [ ] **Step 3: Confirm all 7 files changed**

  Run: `git diff main --name-only`

  Expected output includes:
  ```
  volunteerflow/backend/src/db.js
  volunteerflow/backend/src/config/addons.js
  volunteerflow/backend/src/routes/event-addons.js
  volunteerflow/backend/src/__tests__/eventAddons.test.js
  volunteerflow/frontend/src/lib/addons.config.ts
  volunteerflow/frontend/src/components/events/GuidedEventLaunchCard.tsx
  volunteerflow/frontend/src/pages/staff/orgs/[id].tsx
  ```

---

## Self-Review

**Spec coverage check:**

| Spec requirement | Covered by |
|-----------------|------------|
| `plan_tier` column with DEFAULT 'launch' | Task 1 |
| ALTER TABLE migration | Task 1 |
| `VALID_ADDON_STATUSES` exported from config | Task 2 |
| `follow_up_scheduled` + `follow_up_completed` in VALID_STATUSES | Task 2 |
| `planTier` in mapPurchase GET response | Task 2 |
| `plan_tier` snapshotted at Stripe checkout | Task 3 |
| `plan_tier` snapshotted at PayPal checkout | Task 3 |
| Defaults to 'launch' when plan missing | Task 3 |
| `ADDON_TIER_CONFIGS` + `PlanTier` type | Task 4 |
| Tier-specific tagline + bullets in sales card | Task 5 |
| Impact `completed` copy mentions follow-up | Task 5 |
| `follow_up_scheduled` state block | Task 5 |
| `follow_up_completed` state block | Task 5 |
| `planTier` on `AddonPurchaseRow` | Task 6 |
| Plan tier badge in staff tab | Task 6 |
| Follow-up statuses gated to Impact in dropdown | Task 6 |

**No placeholders found.**

**Type consistency:** `PlanTier` is defined in `addons.config.ts` (Task 4) and referenced in `GuidedEventLaunchCard.tsx` (Task 5). `AddonPurchase.planTier` is `'launch' | 'flow' | 'impact'`. `AddonPurchaseRow.planTier` is `string` (looser, intentional — staff view handles unknown values gracefully with fallback color). `mapPurchase()` returns `planTier: r.plan_tier ?? 'launch'` which satisfies both.
