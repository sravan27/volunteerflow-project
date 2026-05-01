'use strict';
const express = require('express');
const Stripe = require('stripe');
const { requireStaffAuth, requirePermission, logStaffAudit } = require('./middleware');
const billingService = require('../services/billing.service');

const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || '';
const stripe = STRIPE_SECRET_KEY ? new Stripe(STRIPE_SECRET_KEY, { apiVersion: '2024-06-20' }) : null;

// Mirrors the mapping used in the Stripe webhook handler; kept colocated so a
// resync produces identical local state to a successful webhook delivery.
const STRIPE_STATUS_MAP = {
  active:             'active',
  trialing:           'trialing',
  past_due:           'past_due',
  unpaid:             'past_due',
  incomplete:         'incomplete',
  incomplete_expired: 'canceled',
  paused:             'paused',
  canceled:           'canceled',
};

module.exports = function createBillingStaffRouter(pool) {
  const router = express.Router();
  router.use(requireStaffAuth(pool));
  router.use(requirePermission('billing.view'));

  // GET /api/staff/billing/metrics
  router.get('/metrics', async (_req, res) => {
    try {
      const { rows } = await pool.query(`
        SELECT
          COALESCE(SUM(i.amount_cents) FILTER (WHERE i.status = 'paid'), 0)::int              AS total_revenue_cents,
          COALESCE(SUM(i.amount_cents) FILTER (WHERE i.status = 'paid'
            AND i.created_at >= date_trunc('month', NOW())), 0)::int                           AS mrr_cents,
          COUNT(DISTINCT u.id) FILTER (WHERE u.subscription_status = 'active')::int           AS active_subscriptions,
          COUNT(DISTINCT u.id) FILTER (WHERE u.subscription_status = 'past_due')::int         AS failed_payments
        FROM invoices i
        JOIN users u ON u.id = i.user_id
      `);
      res.json({ success: true, data: rows[0] });
    } catch (err) {
      console.error('GET /staff/billing/metrics error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch metrics' });
    }
  });

  // GET /api/staff/billing/invoices?page=1&limit=25
  router.get('/invoices', async (req, res) => {
    try {
      const page   = Math.max(1, parseInt(req.query.page  || '1',  10));
      const limit  = Math.min(100, Math.max(1, parseInt(req.query.limit || '25', 10)));
      const offset = (page - 1) * limit;

      const [{ rows }, { rows: countRows }] = await Promise.all([
        pool.query(`
          SELECT i.id, i.provider, i.amount_cents, i.currency, i.status,
                 i.description, i.invoice_url, i.invoice_pdf, i.created_at,
                 u.org_name, u.email AS org_email
          FROM invoices i
          JOIN users u ON u.id = i.user_id
          ORDER BY i.created_at DESC
          LIMIT $1 OFFSET $2
        `, [limit, offset]),
        pool.query('SELECT COUNT(*)::int AS total FROM invoices'),
      ]);
      res.json({
        success: true, invoices: rows,
        total: countRows[0].total, page,
        pages: Math.ceil(countRows[0].total / limit),
      });
    } catch (err) {
      console.error('GET /staff/billing/invoices error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch invoices' });
    }
  });

  // GET /api/staff/billing/subscriptions?page=1&limit=25
  router.get('/subscriptions', async (req, res) => {
    try {
      const page   = Math.max(1, parseInt(req.query.page  || '1',  10));
      const limit  = Math.min(100, Math.max(1, parseInt(req.query.limit || '25', 10)));
      const offset = (page - 1) * limit;

      const [{ rows }, { rows: countRows }] = await Promise.all([
        pool.query(`
          SELECT id, org_name, email, plan, billing_cycle, subscription_status,
                 billing_provider, plan_updated_at
          FROM users
          WHERE subscription_status IS NOT NULL
          ORDER BY plan_updated_at DESC
          LIMIT $1 OFFSET $2
        `, [limit, offset]),
        pool.query("SELECT COUNT(*)::int AS total FROM users WHERE subscription_status IS NOT NULL"),
      ]);
      res.json({
        success: true, subscriptions: rows,
        total: countRows[0].total, page,
        pages: Math.ceil(countRows[0].total / limit),
      });
    } catch (err) {
      console.error('GET /staff/billing/subscriptions error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch subscriptions' });
    }
  });

  // GET /api/staff/billing/plans (all plans including inactive)
  router.get('/plans', async (_req, res) => {
    try {
      const { rows } = await pool.query('SELECT * FROM plans ORDER BY sort_order');
      res.json({ success: true, data: rows });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Failed to fetch plans' });
    }
  });

  // POST /api/staff/billing/plans
  router.post('/plans', requirePermission('billing.manage'), async (req, res) => {
    try {
      const { id, name, price_monthly, price_yearly, stripe_price_ids, paypal_plan_ids, active, sort_order } = req.body;
      if (!id || !name) return res.status(400).json({ success: false, error: 'id and name are required' });
      if (typeof price_monthly !== 'number' || price_monthly < 0)
        return res.status(400).json({ success: false, error: 'price_monthly must be a non-negative integer (cents)' });
      if (typeof price_yearly !== 'number' || price_yearly < 0)
        return res.status(400).json({ success: false, error: 'price_yearly must be a non-negative integer (cents)' });

      const { rows } = await pool.query(
        `INSERT INTO plans (id, name, price_monthly, price_yearly, stripe_price_ids, paypal_plan_ids, active, sort_order)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
        [id, name, price_monthly, price_yearly,
         JSON.stringify(stripe_price_ids || {}),
         JSON.stringify(paypal_plan_ids  || {}),
         active ?? true, sort_order ?? 0]
      );
      billingService.invalidatePlansCache();
      res.status(201).json({ success: true, data: rows[0] });
    } catch (err) {
      if (err.code === '23505') return res.status(409).json({ success: false, error: 'Plan with this id already exists' });
      console.error('POST /staff/billing/plans error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to create plan' });
    }
  });

  // PUT /api/staff/billing/plans/:id
  router.put('/plans/:id', requirePermission('billing.manage'), async (req, res) => {
    try {
      const { name, price_monthly, price_yearly, stripe_price_ids, paypal_plan_ids, active, sort_order } = req.body;
      const { rows } = await pool.query(
        `UPDATE plans SET
           name             = COALESCE($1, name),
           price_monthly    = COALESCE($2, price_monthly),
           price_yearly     = COALESCE($3, price_yearly),
           stripe_price_ids = COALESCE($4, stripe_price_ids),
           paypal_plan_ids  = COALESCE($5, paypal_plan_ids),
           active           = COALESCE($6, active),
           sort_order       = COALESCE($7, sort_order),
           updated_at       = NOW()
         WHERE id = $8 RETURNING *`,
        [name ?? null, price_monthly ?? null, price_yearly ?? null,
         stripe_price_ids ? JSON.stringify(stripe_price_ids) : null,
         paypal_plan_ids  ? JSON.stringify(paypal_plan_ids)  : null,
         active ?? null, sort_order ?? null, req.params.id]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Plan not found' });
      billingService.invalidatePlansCache();
      res.json({ success: true, data: rows[0] });
    } catch (err) {
      console.error('PUT /staff/billing/plans/:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to update plan' });
    }
  });

  // DELETE /api/staff/billing/plans/:id — soft delete
  router.delete('/plans/:id', requirePermission('billing.manage'), async (req, res) => {
    try {
      const { rows } = await pool.query(
        'UPDATE plans SET active = false, updated_at = NOW() WHERE id = $1 RETURNING id',
        [req.params.id]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Plan not found' });
      billingService.invalidatePlansCache();
      res.json({ success: true });
    } catch (err) {
      console.error('DELETE /staff/billing/plans/:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to delete plan' });
    }
  });

  // POST /api/staff/billing/stripe/resync
  // Recovery path for missed Stripe webhooks: pulls authoritative state from
  // Stripe (paid invoices + latest subscription) for one customer or every
  // user in the DB with a stripe_customer_id, and reconciles the local
  // `invoices` table and user subscription columns. Idempotent — invoices
  // use ON CONFLICT (id) DO NOTHING and user updates set the same fields the
  // webhook would set, so re-running has no extra effect.
  router.post('/stripe/resync', requirePermission('billing.manage'), async (req, res) => {
    if (!stripe) return res.status(503).json({ success: false, error: 'Stripe not configured on this server' });
    try {
      const { stripe_customer_id } = req.body || {};
      const users = stripe_customer_id
        ? (await pool.query(
            'SELECT id, stripe_customer_id FROM users WHERE stripe_customer_id = $1',
            [stripe_customer_id]
          )).rows
        : (await pool.query(
            'SELECT id, stripe_customer_id FROM users WHERE stripe_customer_id IS NOT NULL'
          )).rows;

      if (!users.length) {
        return res.status(404).json({ success: false, error: 'No users found with that Stripe customer' });
      }

      const allPlans = await billingService.getPlans(pool);
      let invoicesInserted = 0;
      let usersUpdated = 0;

      for (const user of users) {
        // Pull paid invoices. limit:100 covers the realistic per-customer
        // history; if a customer ever exceeds that, we'd add cursor pagination.
        const invoices = await stripe.invoices.list({
          customer: user.stripe_customer_id,
          status: 'paid',
          limit: 100,
        });
        for (const inv of invoices.data) {
          const desc = inv.lines?.data?.[0]?.description || inv.description || '';
          const ins = await pool.query(
            `INSERT INTO invoices (id, user_id, provider, amount_cents, currency, status,
                                   description, invoice_url, invoice_pdf,
                                   period_start, period_end, created_at)
             VALUES ($1,$2,'stripe',$3,$4,'paid',$5,$6,$7,
                     to_timestamp($8), to_timestamp($9), to_timestamp($10))
             ON CONFLICT (id) DO NOTHING
             RETURNING id`,
            [
              inv.id, user.id, inv.amount_paid, inv.currency, desc,
              inv.hosted_invoice_url || '', inv.invoice_pdf || '',
              inv.period_start || null, inv.period_end || null, inv.created,
            ]
          );
          if (ins.rowCount > 0) invoicesInserted++;
        }

        // Reconcile user's subscription columns from the most recently created
        // Stripe subscription. Mirrors the webhook's customer.subscription.*
        // handlers: canceled subs reset plan to 'launch' and null out the sub id.
        const subs = await stripe.subscriptions.list({
          customer: user.stripe_customer_id,
          status: 'all',
          limit: 10,
        });
        let latestSub = null;
        for (const s of subs.data) {
          if (!latestSub || s.created > latestSub.created) latestSub = s;
        }
        if (latestSub) {
          const item     = latestSub.items?.data?.[0];
          const priceId  = item?.price?.id;
          const interval = item?.price?.recurring?.interval;
          const newCycle = interval === 'year' ? 'yearly' : interval === 'month' ? 'monthly' : null;
          let newPlan = null;
          if (priceId) {
            outer: for (const p of allPlans) {
              const ids = p.stripe_price_ids || {};
              for (const [, pid] of Object.entries(ids)) {
                if (pid === priceId) { newPlan = p.id; break outer; }
              }
            }
          }
          const mappedStatus = STRIPE_STATUS_MAP[latestSub.status] ?? latestSub.status;
          const isCanceled   = mappedStatus === 'canceled';
          const upd = await pool.query(
            `UPDATE users SET
               stripe_subscription_id = CASE WHEN $5 THEN NULL ELSE $1 END,
               subscription_status    = $2,
               billing_provider       = 'stripe',
               plan                   = CASE WHEN $5 THEN 'launch' ELSE COALESCE($3, plan) END,
               billing_cycle          = CASE WHEN $5 THEN 'monthly' ELSE COALESCE($4, billing_cycle) END,
               plan_updated_at        = COALESCE(plan_updated_at, to_timestamp($7))
             WHERE id = $6`,
            [latestSub.id, mappedStatus, newPlan, newCycle, isCanceled, user.id, latestSub.created]
          );
          if (upd.rowCount > 0) usersUpdated++;
        }
      }

      logStaffAudit(pool, {
        staffUserId: req.staff.staffId, staffUserName: req.staff.name, staffRole: req.staff.roleId,
        category: 'billing', action: 'resync_stripe',
        metadata: {
          target_customer_id: stripe_customer_id || 'all',
          users_processed:    users.length,
          invoices_inserted:  invoicesInserted,
          users_updated:      usersUpdated,
        },
        ipAddress: req.ip, staffSessionId: req.staff.sessionId,
      }).catch(() => {});

      res.json({
        success: true,
        data: {
          users_processed:   users.length,
          invoices_inserted: invoicesInserted,
          users_updated:     usersUpdated,
        },
      });
    } catch (err) {
      console.error('POST /staff/billing/stripe/resync error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to resync from Stripe' });
    }
  });

  return router;
};
