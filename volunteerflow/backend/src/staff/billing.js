'use strict';
const express = require('express');
const { requireStaffAuth, requirePermission } = require('./middleware');
const billingService = require('../services/billing.service');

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

  return router;
};
