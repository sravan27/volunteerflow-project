'use strict';

const express = require('express');
const { requireStaffAuth, requirePermission } = require('./middleware');

const VALID_RANGES = ['30d', '90d', '12m'];

// Range config: SQL fragments interpolated into the query.
// Values are NEVER from user input — they come from this fixed lookup only.
const RANGE_CONFIG = {
  '30d': {
    periodSql:  "NOW() - INTERVAL '30 days'",
    bucketSql:  "DATE_TRUNC('day', created_at)::date::text",
  },
  '90d': {
    periodSql:  "NOW() - INTERVAL '90 days'",
    bucketSql:  "to_char(DATE_TRUNC('week', created_at), 'IYYY-\"W\"IW')",
  },
  '12m': {
    periodSql:  "NOW() - INTERVAL '12 months'",
    bucketSql:  "to_char(DATE_TRUNC('month', created_at), 'YYYY-MM')",
  },
};

/**
 * Query all metrics for the given range in a single CTE-based SQL call.
 * Only org owners are counted (WHERE id = org_id).
 * Both 'stripe' and 'paypal' invoices are included in MRR (no provider filter).
 *
 * @param {object} pool - pg Pool instance
 * @param {'30d'|'90d'|'12m'} range
 * @returns {Promise<object>} metrics response object
 */
async function queryMetrics(pool, range) {
  if (!RANGE_CONFIG[range]) {
    throw new Error(`Invalid range: ${range}`);
  }
  const { periodSql, bucketSql } = RANGE_CONFIG[range];

  const sql = `
    WITH
      snap_active  AS (
        SELECT COUNT(*)::int AS n FROM users
        WHERE id = org_id AND status = 'active'
      ),
      snap_trial   AS (
        SELECT COUNT(*)::int AS n FROM users
        WHERE id = org_id AND status = 'trial'
      ),
      snap_signups AS (
        SELECT COUNT(*)::int AS n FROM users
        WHERE id = org_id AND created_at >= ${periodSql}
      ),
      -- plan_updated_at is used as a proxy for cancellation date (updated on all status changes)
      snap_churned AS (
        SELECT COUNT(*)::int AS n FROM users
        WHERE id = org_id AND status = 'cancelled'
          AND plan_updated_at >= ${periodSql}
      ),
      -- snap_mrr uses the current calendar month window (not the selected range period)
      -- because MRR is a point-in-time snapshot of current month billing, not a trend
      snap_mrr     AS (
        SELECT COALESCE(SUM(amount_cents), 0)::int AS n FROM invoices
        WHERE status = 'paid'
          AND created_at >= DATE_TRUNC('month', NOW())
          AND created_at <  DATE_TRUNC('month', NOW()) + INTERVAL '1 month'
      ),
      snap_score   AS (
        SELECT COALESCE(ROUND(AVG(activity_score)), 0)::int AS n FROM users
        WHERE id = org_id AND status = 'active'
      ),
      org_health   AS (
        SELECT status, COUNT(*)::int AS n FROM users
        WHERE id = org_id
        GROUP BY status
      ),
      sig_raw      AS (
        SELECT ${bucketSql} AS period, COUNT(*)::int AS value
        FROM users
        WHERE id = org_id AND created_at >= ${periodSql}
        GROUP BY 1 ORDER BY 1
      ),
      -- mrr_raw uses invoices.created_at bucketed by the same SQL as users for consistency
      -- both tables have a created_at column; for MRR trend, invoice creation date is used
      mrr_raw      AS (
        SELECT ${bucketSql} AS period, COALESCE(SUM(amount_cents), 0)::int AS value
        FROM invoices
        WHERE status = 'paid' AND created_at >= ${periodSql}
        GROUP BY 1 ORDER BY 1
      ),
      plan_raw     AS (
        SELECT
          ${bucketSql} AS period,
          COUNT(*) FILTER (WHERE plan = 'discover')::int AS discover,
          COUNT(*) FILTER (WHERE plan = 'grow')::int     AS grow
        FROM users
        WHERE id = org_id AND created_at >= ${periodSql}
        GROUP BY 1 ORDER BY 1
      )
    SELECT
      (SELECT n FROM snap_active)  AS total_active,
      (SELECT n FROM snap_trial)   AS total_trials,
      (SELECT n FROM snap_signups) AS new_signups,
      (SELECT n FROM snap_churned) AS churned,
      (SELECT n FROM snap_mrr)     AS mrr_cents,
      (SELECT n FROM snap_score)   AS avg_activity_score,
      (SELECT COALESCE(json_agg(json_build_object('status', o.status, 'n', o.n)), '[]'::json)
         FROM org_health o)                                  AS org_health,
      (SELECT COALESCE(json_agg(s ORDER BY s.period), '[]'::json) FROM sig_raw  s) AS signups_series,
      (SELECT COALESCE(json_agg(m ORDER BY m.period), '[]'::json) FROM mrr_raw  m) AS mrr_series,
      (SELECT COALESCE(json_agg(p ORDER BY p.period), '[]'::json) FROM plan_raw p) AS plan_series
  `;

  const { rows } = await pool.query(sql);
  const row = rows[0];

  // Transform org_health from [{status, n}] array to keyed object
  const health = { active: 0, trial: 0, suspended: 0, cancelled: 0 };
  (row.org_health || []).forEach(h => {
    if (Object.prototype.hasOwnProperty.call(health, h.status)) {
      health[h.status] = h.n;
    }
  });

  return {
    range,
    snapshot: {
      total_active:       row.total_active,
      total_trials:       row.total_trials,
      new_signups:        row.new_signups,
      churned:            row.churned,
      mrr_cents:          row.mrr_cents,
      avg_activity_score: row.avg_activity_score,
    },
    series: {
      signups:           row.signups_series,
      mrr_trend:         row.mrr_series,
      plan_distribution: row.plan_series,
    },
    org_health: health,
  };
}

// ── Router ────────────────────────────────────────────────────────────────────

function createMetricsRouter(pool) {
  const router  = express.Router();
  const auth    = requireStaffAuth(pool);
  const canView = requirePermission('metrics.view', pool);

  // GET /api/staff/metrics?range=30d|90d|12m
  router.get('/', auth, canView, async (req, res) => {
    const range = req.query.range || '30d';
    if (!VALID_RANGES.includes(range)) {
      return res.status(400).json({ error: 'Invalid range. Must be one of: 30d, 90d, 12m' });
    }
    try {
      const data = await queryMetrics(pool, range);
      res.json(data);
    } catch (err) {
      console.error('[metrics] query error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return router;
}

module.exports = createMetricsRouter;
module.exports.queryMetrics  = queryMetrics;
module.exports.VALID_RANGES  = VALID_RANGES;
