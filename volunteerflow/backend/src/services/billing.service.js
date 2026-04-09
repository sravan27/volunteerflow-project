'use strict';

// ── Plan cache ────────────────────────────────────────────────────────────────
// 60-second TTL — avoids a DB round-trip on every checkout while staying fresh
// enough for staff edits to propagate without a deploy.
let _plansCache    = null;
let _plansCacheExp = 0;

async function getPlans(pool) {
  if (_plansCache && Date.now() < _plansCacheExp) return _plansCache;
  const { rows } = await pool.query(
    'SELECT * FROM plans WHERE active = true ORDER BY sort_order'
  );
  _plansCache    = rows;
  _plansCacheExp = Date.now() + 60_000;
  return rows;
}

function invalidatePlansCache() {
  _plansCache    = null;
  _plansCacheExp = 0;
}

async function resolveStripePrice(pool, planId, cycle) {
  const plans = await getPlans(pool);
  const plan  = plans.find(p => p.id === planId);
  const id    = plan?.stripe_price_ids?.[cycle];
  return id || null;
}

async function resolvePayPalPlanId(pool, planId, cycle) {
  const plans = await getPlans(pool);
  const plan  = plans.find(p => p.id === planId);
  const id    = plan?.paypal_plan_ids?.[cycle];
  return id || null;
}

module.exports = {
  getPlans,
  invalidatePlansCache,
  resolveStripePrice,
  resolvePayPalPlanId,
};
