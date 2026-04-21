'use strict';

const express = require('express');
const { requireSystemOwner } = require('./middleware');

const VALID_OWNER_RANGES = ['7d', '30d', '90d', '12m'];

const RANGE_CONFIG = {
  '7d':  { periodSql: "NOW() - INTERVAL '7 days'",    bucketSql: "DATE_TRUNC('day', created_at)::date::text" },
  '30d': { periodSql: "NOW() - INTERVAL '30 days'",   bucketSql: "DATE_TRUNC('day', created_at)::date::text" },
  '90d': { periodSql: "NOW() - INTERVAL '90 days'",   bucketSql: "to_char(DATE_TRUNC('week', created_at), 'IYYY-\"W\"IW')" },
  '12m': { periodSql: "NOW() - INTERVAL '12 months'", bucketSql: "to_char(DATE_TRUNC('month', created_at), 'YYYY-MM')" },
};

function validateRange(range) {
  if (!RANGE_CONFIG[range]) throw new Error(`Invalid range: ${range}`);
}

// ─── Query functions ──────────────────────────────────────────────────────────

async function queryOverview(pool, range) {
  validateRange(range);
  const { periodSql, bucketSql } = RANGE_CONFIG[range];

  // Core stats — only baseline columns that have always existed
  const mainSql = `
    WITH
      snap_active  AS (SELECT COUNT(*)::int AS n FROM users WHERE id = org_id AND status = 'active'),
      snap_trial   AS (SELECT COUNT(*)::int AS n FROM users WHERE id = org_id AND status = 'trial'),
      snap_signups AS (SELECT COUNT(*)::int AS n FROM users WHERE id = org_id AND created_at >= ${periodSql}),
      snap_churned AS (SELECT COUNT(*)::int AS n FROM users WHERE id = org_id AND status = 'cancelled' AND plan_updated_at >= ${periodSql}),
      snap_mrr     AS (SELECT COALESCE(SUM(amount_cents),0)::int AS n FROM invoices WHERE status='paid' AND created_at >= DATE_TRUNC('month',NOW()) AND created_at < DATE_TRUNC('month',NOW()) + INTERVAL '1 month'),
      org_health   AS (SELECT status, COUNT(*)::int AS n FROM users WHERE id = org_id GROUP BY status),
      sig_raw      AS (SELECT ${bucketSql} AS period, COUNT(*)::int AS value FROM users WHERE id = org_id AND created_at >= ${periodSql} GROUP BY 1),
      mrr_raw      AS (SELECT ${bucketSql} AS period, COALESCE(SUM(amount_cents),0)::int AS value FROM invoices WHERE status='paid' AND created_at >= ${periodSql} GROUP BY 1),
      plan_raw     AS (SELECT ${bucketSql} AS period,
                         (COUNT(*) FILTER (WHERE plan='discover'))::int AS discover,
                         (COUNT(*) FILTER (WHERE plan='grow'))::int    AS grow
                       FROM users WHERE id = org_id AND created_at >= ${periodSql} GROUP BY 1)
    SELECT
      (SELECT n FROM snap_active)  AS total_active,
      (SELECT n FROM snap_trial)   AS total_trials,
      (SELECT n FROM snap_signups) AS new_signups,
      (SELECT n FROM snap_churned) AS churned,
      (SELECT n FROM snap_mrr)     AS mrr_cents,
      (SELECT COALESCE(json_agg(x), '[]'::json) FROM (SELECT status, n FROM org_health) x)         AS org_health,
      (SELECT COALESCE(json_agg(x ORDER BY x.period), '[]'::json) FROM (SELECT period, value FROM sig_raw) x)        AS signups_series,
      (SELECT COALESCE(json_agg(x ORDER BY x.period), '[]'::json) FROM (SELECT period, value FROM mrr_raw) x)        AS mrr_series,
      (SELECT COALESCE(json_agg(x ORDER BY x.period), '[]'::json) FROM (SELECT period, discover, grow FROM plan_raw) x) AS plan_series
  `;
  const { rows } = await pool.query(mainSql);
  const row = rows[0];

  // health_score — added by migration v6; fall back to 0 if column not yet present
  let avgHealthScore = 0;
  try {
    const { rows: hr } = await pool.query(
      `SELECT COALESCE(ROUND(AVG(health_score)), 0)::int AS n
         FROM users WHERE id = org_id AND status = 'active'`
    );
    avgHealthScore = hr[0]?.n ?? 0;
  } catch { /* column not yet migrated */ }

  // analytics_events — added by migration v6; omit gracefully if table absent
  let recentEvents = [];
  try {
    const { rows: er } = await pool.query(
      `SELECT ae.event_type, u.org_name, ae.created_at
         FROM analytics_events ae
         LEFT JOIN users u ON u.id = ae.org_id
         ORDER BY ae.created_at DESC LIMIT 10`
    );
    recentEvents = er;
  } catch { /* table not yet migrated */ }

  const orgHealth = Array.isArray(row.org_health) ? row.org_health : [];
  const healthMap = { active: 0, trial: 0, suspended: 0, cancelled: 0 };
  orgHealth.forEach(({ status, n }) => { if (status in healthMap) healthMap[status] = n; });

  return {
    range,
    snapshot: {
      total_active: row.total_active,
      total_trials: row.total_trials,
      new_signups:  row.new_signups,
      churned:      row.churned,
      mrr_cents:    row.mrr_cents,
      avg_health_score: avgHealthScore,
    },
    org_health: healthMap,
    series: {
      signups:           row.signups_series   || [],
      mrr_trend:         row.mrr_series       || [],
      plan_distribution: row.plan_series      || [],
    },
    recent_events: recentEvents,
  };
}

async function queryRevenue(pool, range) {
  validateRange(range);
  const { periodSql } = RANGE_CONFIG[range];
  const sql = `
    WITH
      curr_mrr AS (SELECT COALESCE(SUM(amount_cents),0)::int AS n FROM invoices WHERE status='paid' AND created_at >= DATE_TRUNC('month',NOW()) AND created_at < DATE_TRUNC('month',NOW()) + INTERVAL '1 month'),
      prev_mrr AS (SELECT COALESCE(SUM(amount_cents),0)::int AS n FROM invoices WHERE status='paid' AND created_at >= DATE_TRUNC('month',NOW()) - INTERVAL '1 month' AND created_at < DATE_TRUNC('month',NOW())),
      by_plan  AS (SELECT u.plan, COUNT(*)::int AS count, COALESCE(SUM(i.amount_cents),0)::int AS mrr_cents FROM users u LEFT JOIN invoices i ON i.user_id = u.id AND i.status='paid' AND i.created_at >= DATE_TRUNC('month',NOW()) WHERE u.id = u.org_id AND u.status = 'active' GROUP BY u.plan),
      by_cycle AS (SELECT u.billing_cycle AS cycle, COUNT(*)::int AS count, COALESCE(SUM(i.amount_cents),0)::int AS mrr_cents FROM users u LEFT JOIN invoices i ON i.user_id = u.id AND i.status='paid' AND i.created_at >= DATE_TRUNC('month',NOW()) WHERE u.id = u.org_id AND u.status = 'active' GROUP BY u.billing_cycle),
      inv_ser  AS (SELECT to_char(DATE_TRUNC('month',created_at),'YYYY-MM') AS period, COUNT(*) FILTER (WHERE status='paid')::int AS paid, COUNT(*) FILTER (WHERE status='failed')::int AS failed, COUNT(*) FILTER (WHERE status='pending')::int AS pending FROM invoices WHERE created_at >= ${periodSql} GROUP BY 1 ORDER BY 1),
      top_orgs AS (SELECT u.org_name, u.plan, COALESCE(SUM(i.amount_cents),0)::int AS mrr_cents FROM users u LEFT JOIN invoices i ON i.user_id = u.id AND i.status='paid' AND i.created_at >= DATE_TRUNC('month',NOW()) WHERE u.id = u.org_id AND u.status = 'active' GROUP BY u.id, u.org_name, u.plan ORDER BY mrr_cents DESC LIMIT 10)
    SELECT
      (SELECT n FROM curr_mrr) AS mrr_cents,
      (SELECT n FROM prev_mrr) AS prev_mrr_cents,
      (SELECT COALESCE(json_agg(x), '[]'::json) FROM (SELECT plan, count, mrr_cents FROM by_plan) x) AS by_plan,
      (SELECT COALESCE(json_agg(x), '[]'::json) FROM (SELECT cycle, count, mrr_cents FROM by_cycle) x) AS by_cycle,
      (SELECT COALESCE(json_agg(x ORDER BY x.period), '[]'::json) FROM (SELECT period, paid, failed, pending FROM inv_ser) x) AS invoice_series,
      (SELECT COALESCE(json_agg(x), '[]'::json) FROM (SELECT org_name, plan, mrr_cents FROM top_orgs) x) AS top_orgs
  `;
  const { rows } = await pool.query(sql);
  const row = rows[0];
  const mrr = row.mrr_cents || 0;
  const prev = row.prev_mrr_cents || 0;
  const deltaPct = prev === 0 ? 0 : ((mrr - prev) / prev) * 100;
  return {
    mrr_cents: mrr,
    arr_cents: mrr * 12,
    prev_mrr_cents: prev,
    mrr_delta_pct: Math.round(deltaPct * 10) / 10,
    by_plan: row.by_plan || [],
    by_cycle: row.by_cycle || [],
    invoice_series: row.invoice_series || [],
    top_orgs: row.top_orgs || [],
  };
}

async function queryHealth(pool, range) {
  validateRange(range);

  // health_status column — added by migration v6; fall back if not yet present
  let distribution = [];
  try {
    const { rows } = await pool.query(
      `SELECT health_status, COUNT(*)::int AS count FROM users WHERE id = org_id GROUP BY health_status`
    );
    distribution = rows;
  } catch { /* health_status not yet migrated */ }

  // at_risk query — requires health_score (v6), analytics_events (v6), support_tickets (v5)
  let at_risk_orgs = [];
  try {
    const { rows } = await pool.query(`
      SELECT u.id, u.org_name, u.plan, u.health_score, u.health_status,
             (SELECT MAX(created_at) FROM analytics_events WHERE org_id = u.id AND event_type = 'user_login') AS last_login,
             (SELECT COUNT(*)::int FROM support_tickets WHERE org_id = u.id AND status NOT IN ('resolved','closed')) AS open_tickets
      FROM users u
      WHERE u.id = u.org_id AND u.status IN ('active','trial')
      ORDER BY u.health_score ASC
      LIMIT 25
    `);
    at_risk_orgs = rows;
  } catch { /* analytics_events or support_tickets not yet migrated */ }

  return { distribution, at_risk_orgs };
}

async function queryAcquisition(pool, range) {
  validateRange(range);
  const { periodSql } = RANGE_CONFIG[range];
  const sql = `
    WITH period_orgs AS (
      SELECT id, status, utm_source, utm_medium, utm_campaign, referrer
      FROM users WHERE id = org_id AND created_at >= ${periodSql}
    ),
    by_source AS (
      SELECT COALESCE(utm_source,'direct') AS source,
             COUNT(*)::int AS signups,
             COUNT(*) FILTER (WHERE status='trial')::int AS trials,
             COUNT(*) FILTER (WHERE status='active')::int AS converted
      FROM period_orgs GROUP BY 1 ORDER BY signups DESC LIMIT 20
    ),
    by_medium AS (
      SELECT COALESCE(utm_medium,'direct') AS medium, COUNT(*)::int AS count
      FROM period_orgs GROUP BY 1 ORDER BY count DESC LIMIT 10
    ),
    by_campaign AS (
      SELECT utm_campaign AS campaign, COUNT(*)::int AS signups,
             COUNT(*) FILTER (WHERE status='active')::int AS converted
      FROM period_orgs WHERE utm_campaign IS NOT NULL GROUP BY 1 ORDER BY signups DESC LIMIT 20
    ),
    by_referrer AS (
      SELECT referrer, COUNT(*)::int AS count
      FROM period_orgs WHERE referrer IS NOT NULL GROUP BY 1 ORDER BY count DESC LIMIT 10
    ),
    funnel AS (
      SELECT COUNT(*)::int AS total_signups,
             COUNT(*) FILTER (WHERE status IN ('trial','active'))::int AS trials,
             COUNT(*) FILTER (WHERE status='active')::int AS converted
      FROM period_orgs
    )
    SELECT
      (SELECT COALESCE(json_agg(x), '[]'::json) FROM (SELECT * FROM by_source) x) AS by_source,
      (SELECT COALESCE(json_agg(x), '[]'::json) FROM (SELECT * FROM by_medium) x) AS by_medium,
      (SELECT COALESCE(json_agg(x), '[]'::json) FROM (SELECT * FROM by_campaign) x) AS by_campaign,
      (SELECT COALESCE(json_agg(x), '[]'::json) FROM (SELECT * FROM by_referrer) x) AS by_referrer,
      (SELECT row_to_json(f) FROM (SELECT total_signups, trials, converted FROM funnel) f) AS funnel
  `;
  const { rows } = await pool.query(sql);
  const row = rows[0];
  const funnel = row.funnel || { total_signups: 0, trials: 0, converted: 0 };
  const convRate = funnel.total_signups > 0
    ? Math.round((funnel.converted / funnel.total_signups) * 1000) / 10
    : 0;
  return {
    funnel: { ...funnel, conversion_rate_pct: convRate },
    by_source: row.by_source || [],
    by_medium: row.by_medium || [],
    by_campaign: row.by_campaign || [],
    by_referrer: row.by_referrer || [],
  };
}

async function queryFinancial(pool, range) {
  validateRange(range);

  // monthly revenue + outstanding — base invoices table, always safe
  const baseRow = await pool.query(`
    WITH
      monthly AS (
        SELECT to_char(DATE_TRUNC('month',created_at),'YYYY-MM') AS period,
               (COUNT(*) FILTER (WHERE status='paid'))::int AS invoices_paid,
               COALESCE(SUM(amount_cents) FILTER (WHERE status='paid'),0)::int AS revenue_cents
        FROM invoices WHERE created_at >= NOW() - INTERVAL '12 months'
        GROUP BY 1 ORDER BY 1
      ),
      outstanding AS (
        SELECT COUNT(*)::int AS count, COALESCE(SUM(amount_cents),0)::int AS total_cents
        FROM invoices WHERE status IN ('pending','failed')
      ),
      lv AS (
        SELECT COALESCE(AVG(rev),0)::int AS avg_rev_cents FROM (
          SELECT user_id, SUM(amount_cents) AS rev FROM invoices WHERE status='paid' GROUP BY user_id
        ) s
      )
    SELECT
      (SELECT COALESCE(json_agg(x ORDER BY x.period), '[]'::json) FROM (SELECT period, invoices_paid, revenue_cents FROM monthly) x) AS monthly_revenue,
      (SELECT row_to_json(o) FROM (SELECT count, total_cents FROM outstanding) o) AS outstanding,
      (SELECT avg_rev_cents FROM lv) AS avg_ltv_cents
  `).then(r => r.rows[0]);

  // lifetime orgs — requires lifetime_access column (migration v6)
  let lifetime_orgs = [];
  try {
    const { rows } = await pool.query(
      `SELECT id, org_name, plan, lifetime_access_granted_at
       FROM users WHERE id = org_id AND lifetime_access = true
       ORDER BY lifetime_access_granted_at DESC`
    );
    lifetime_orgs = rows;
  } catch { /* lifetime_access not yet migrated */ }

  // trial conversion — requires trial_end_date column (migration v6)
  let trial_conversion = { started: 0, converted: 0, rate_pct: 0 };
  try {
    const { rows } = await pool.query(`
      SELECT (COUNT(*) FILTER (WHERE status='trial'))::int AS started,
             (COUNT(*) FILTER (WHERE status='active' AND trial_end_date IS NOT NULL))::int AS converted
      FROM users WHERE id = org_id AND created_at >= NOW() - INTERVAL '12 months'
    `);
    const tc = rows[0] || { started: 0, converted: 0 };
    const rate_pct = tc.started > 0 ? Math.round((tc.converted / tc.started) * 1000) / 10 : 0;
    trial_conversion = { ...tc, rate_pct };
  } catch { /* trial_end_date not yet migrated */ }

  return {
    monthly_revenue: baseRow.monthly_revenue || [],
    outstanding: baseRow.outstanding || { count: 0, total_cents: 0 },
    lifetime_orgs,
    trial_conversion,
    avg_ltv_cents: baseRow.avg_ltv_cents || 0,
  };
}

async function queryPlatform(pool) {
  const t0 = Date.now();

  let active_staff_sessions = 0;
  try {
    const { rows } = await pool.query(`SELECT COUNT(*)::int AS n FROM staff_sessions WHERE is_active = true`);
    active_staff_sessions = rows[0]?.n ?? 0;
  } catch { /* staff_sessions not yet migrated */ }

  let open_tickets = { total: 0, urgent: 0 };
  try {
    const { rows } = await pool.query(
      `SELECT COUNT(*)::int AS total, (COUNT(*) FILTER (WHERE priority='urgent'))::int AS urgent FROM support_tickets WHERE status NOT IN ('resolved','closed')`
    );
    open_tickets = rows[0] ?? open_tickets;
  } catch { /* support_tickets not yet migrated */ }

  let unread_alerts = 0;
  try {
    const { rows } = await pool.query(`SELECT COUNT(*)::int AS n FROM staff_alerts WHERE read_at IS NULL`);
    unread_alerts = rows[0]?.n ?? 0;
  } catch { /* staff_alerts not yet migrated */ }

  let audit_log = [];
  try {
    const { rows } = await pool.query(
      `SELECT id, timestamp, staff_user_name, category, action, target_org_name, outcome FROM staff_audit_logs ORDER BY timestamp DESC LIMIT 20`
    );
    audit_log = rows;
  } catch { /* staff_audit_logs not yet migrated */ }

  return {
    active_staff_sessions,
    open_tickets,
    unread_alerts,
    audit_log,
    db_latency_ms: Date.now() - t0,
  };
}

async function computeHealthScores(pool) {
  // Check whether migration v6 columns exist before attempting to write them
  const colCheck = await pool.query(`
    SELECT COUNT(*)::int AS n FROM information_schema.columns
    WHERE table_name = 'users' AND column_name = 'health_score'
  `);
  if (!colCheck.rows[0]?.n) {
    return { updated: 0, skipped: 'health_score column not yet migrated' };
  }

  // Fetch org list; sub-selects fall back gracefully if tables missing
  let rows = [];
  try {
    const res = await pool.query(`
      SELECT
        u.id,
        (SELECT MAX(ae.created_at) FROM analytics_events ae WHERE ae.org_id = u.id AND ae.event_type = 'user_login') AS last_login,
        (SELECT COUNT(*)::int FROM analytics_events ae WHERE ae.org_id = u.id AND ae.created_at >= NOW() - INTERVAL '30 days') AS event_count_30d,
        (SELECT COUNT(*)::int FROM support_tickets st WHERE st.org_id = u.id AND st.status NOT IN ('resolved','closed')) AS open_tickets,
        u.status
      FROM users u
      WHERE u.id = u.org_id AND u.status IN ('active','trial','suspended')
    `);
    rows = res.rows;
  } catch {
    // analytics_events or support_tickets not yet migrated — score on status only
    const res = await pool.query(`
      SELECT id, status FROM users u
      WHERE u.id = u.org_id AND u.status IN ('active','trial','suspended')
    `);
    rows = res.rows.map(r => ({ ...r, last_login: null, event_count_30d: 0, open_tickets: 0 }));
  }

  const now = Date.now();
  const updates = rows.map(org => {
    let loginScore = 0;
    if (org.last_login) {
      const daysAgo = (now - new Date(org.last_login).getTime()) / 86400000;
      if      (daysAgo <= 7)  loginScore = 30;
      else if (daysAgo <= 30) loginScore = 20;
      else if (daysAgo <= 90) loginScore = 10;
    }
    const usageScore   = Math.min(org.event_count_30d || 0, 30);
    const supportScore = Math.max(0, 20 - (org.open_tickets || 0) * 5);
    const subScore     = org.status === 'active' ? 20 : org.status === 'trial' ? 10 : 5;
    const score = loginScore + usageScore + supportScore + subScore;
    const status = score < 25 ? 'Critical' : score < 50 ? 'At Risk' : score < 75 ? 'Watch' : 'Healthy';
    return { id: org.id, score, status };
  });

  await Promise.all(updates.map(({ id, score, status }) =>
    pool.query(
      `UPDATE users SET health_score = $1, health_status = $2, health_updated_at = NOW() WHERE id = $3`,
      [score, status, id],
    ).catch(err => console.error('[owner] health score update error:', err.message))
  ));

  return { updated: updates.length };
}

// ─── Router ───────────────────────────────────────────────────────────────────

module.exports = function ownerRouter(pool) {
  const router = express.Router();
  router.use(requireSystemOwner(pool));

  const logQueryError = (label, err) => {
    console.error(`[${label}] ${err.message}`);
    if (err.code) console.error(`[${label}] PG code=${err.code} detail=${err.detail} hint=${err.hint} position=${err.position}`);
  };

  router.get('/overview', async (req, res) => {
    const range = req.query.range || '30d';
    try { res.json(await queryOverview(pool, range)); }
    catch (err) {
      if (err.message.startsWith('Invalid range')) return res.status(400).json({ error: err.message });
      logQueryError('owner/overview', err);
      res.status(500).json({ error: 'Failed to load overview', detail: err.message });
    }
  });

  router.get('/revenue', async (req, res) => {
    const range = req.query.range || '30d';
    try { res.json(await queryRevenue(pool, range)); }
    catch (err) {
      if (err.message.startsWith('Invalid range')) return res.status(400).json({ error: err.message });
      logQueryError('owner/revenue', err);
      res.status(500).json({ error: 'Failed to load revenue', detail: err.message });
    }
  });

  router.get('/health', async (req, res) => {
    const range = req.query.range || '30d';
    try { res.json(await queryHealth(pool, range)); }
    catch (err) {
      if (err.message.startsWith('Invalid range')) return res.status(400).json({ error: err.message });
      logQueryError('owner/health', err);
      res.status(500).json({ error: 'Failed to load health', detail: err.message });
    }
  });

  router.post('/health/recompute', async (req, res) => {
    try { res.json(await computeHealthScores(pool)); }
    catch (err) {
      logQueryError('owner/health/recompute', err);
      res.status(500).json({ error: 'Recompute failed', detail: err.message });
    }
  });

  router.get('/acquisition', async (req, res) => {
    const range = req.query.range || '30d';
    try { res.json(await queryAcquisition(pool, range)); }
    catch (err) {
      if (err.message.startsWith('Invalid range')) return res.status(400).json({ error: err.message });
      logQueryError('owner/acquisition', err);
      res.status(500).json({ error: 'Failed to load acquisition', detail: err.message });
    }
  });

  router.get('/financial', async (req, res) => {
    const range = req.query.range || '30d';
    try { res.json(await queryFinancial(pool, range)); }
    catch (err) {
      if (err.message.startsWith('Invalid range')) return res.status(400).json({ error: err.message });
      logQueryError('owner/financial', err);
      res.status(500).json({ error: 'Failed to load financial', detail: err.message });
    }
  });

  router.get('/platform', async (req, res) => {
    try { res.json(await queryPlatform(pool)); }
    catch (err) {
      logQueryError('owner/platform', err);
      res.status(500).json({ error: 'Failed to load platform', detail: err.message });
    }
  });

  return router;
};

// Named exports for testing
module.exports.queryOverview      = queryOverview;
module.exports.queryRevenue       = queryRevenue;
module.exports.queryHealth        = queryHealth;
module.exports.queryAcquisition   = queryAcquisition;
module.exports.queryFinancial     = queryFinancial;
module.exports.queryPlatform      = queryPlatform;
module.exports.computeHealthScores = computeHealthScores;
module.exports.VALID_OWNER_RANGES  = VALID_OWNER_RANGES;
