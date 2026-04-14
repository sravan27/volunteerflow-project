'use strict';
const express = require('express');

const VALID_STATUSES = [
  'purchased', 'intake_submitted', 'scheduling_requested',
  'scheduled', 'completed', 'canceled',
  'follow_up_scheduled', 'follow_up_completed',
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
      planTier: r.plan_tier ?? 'launch',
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
          'UPDATE event_addon_purchases SET payment_status = $1, plan_tier = $2, updated_at = NOW() WHERE id = $3',
          ['pending', planTier, existing.id]
        );
        purchaseId = existing.id;
      } else {
        purchaseId = generateId();
        await pool.query(
          `INSERT INTO event_addon_purchases
             (id, org_id, event_id, addon_type, addon_name, price_cents, currency,
              purchased_by_user_id, payment_status, status, plan_tier, created_at, updated_at)
           VALUES ($1,$2,$3,'guided_event_launch',$4,$5,$6,$7,'pending','purchased',$8,NOW(),NOW())`,
          [purchaseId, req.orgId, eventId, addonConfig.name, addonConfig.cents, addonConfig.currency, req.user.sub, planTier]
        );
      }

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

      // Fetch user plan for plan_tier snapshot
      const { rows: userRows } = await pool.query(
        'SELECT stripe_customer_id, email, plan FROM users WHERE id = $1',
        [req.orgId]
      );
      const planTier = (userRows[0] || {}).plan || 'launch';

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
          'UPDATE event_addon_purchases SET payment_status = $1, payment_provider = $2, plan_tier = $3, updated_at = NOW() WHERE id = $4',
          ['pending', 'paypal', planTier, purchaseId]
        );
      } else {
        purchaseId = generateId();
        await pool.query(
          `INSERT INTO event_addon_purchases
             (id, org_id, event_id, addon_type, addon_name, price_cents, currency,
              purchased_by_user_id, payment_status, payment_provider, status, plan_tier, created_at, updated_at)
           VALUES ($1,$2,$3,'guided_event_launch',$4,$5,$6,$7,'pending','paypal','purchased',$8,NOW(),NOW())`,
          [purchaseId, req.orgId, eventId, addonConfig.name, addonConfig.cents, addonConfig.currency, req.user.sub, planTier]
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
