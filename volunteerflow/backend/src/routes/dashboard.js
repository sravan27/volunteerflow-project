'use strict';
/**
 * Dashboard routes: stats, trends.
 * Mounted at /api/dashboard in index.js.
 */
const express = require('express');

module.exports = function createDashboardRouter({ pool, requireAuth }) {
  const router = express.Router();

  // GET /api/dashboard/trends
  router.get('/trends', requireAuth, async (req, res) => {
    const orgId = req.orgId;
    if (!orgId) return res.status(400).json({ success: false, error: 'Missing org context' });
    try {

      // Build last-12-month bucket list in UTC so keys are timezone-stable.
      const buckets = [];
      for (let i = 11; i >= 0; i--) {
        const d = new Date();
        d.setUTCDate(1);
        d.setUTCHours(0, 0, 0, 0);
        d.setUTCMonth(d.getUTCMonth() - i);
        buckets.push(d);
      }

      const [volRows, hoursRows, signupRows, retRows] = await Promise.all([
        // AT TIME ZONE 'UTC' ensures month boundaries are computed in UTC regardless
        // of the PostgreSQL session timezone, keeping keys consistent with Node.js.
        pool.query(`
          SELECT TO_CHAR(DATE_TRUNC('month', created_at AT TIME ZONE 'UTC'), 'YYYY-MM') AS month,
                 COUNT(*) AS count
          FROM volunteers WHERE org_id = $1 AND created_at >= NOW() - INTERVAL '12 months'
          GROUP BY 1 ORDER BY 1
        `, [orgId]),
        pool.query(`
          SELECT TO_CHAR(DATE_TRUNC('month', date), 'YYYY-MM') AS month,
                 ROUND(SUM(hours_logged)::numeric, 1) AS total
          FROM volunteer_hours_log WHERE org_id = $1
            AND date >= (NOW() - INTERVAL '12 months')::date
          GROUP BY 1 ORDER BY 1
        `, [orgId]),
        pool.query(`
          SELECT TO_CHAR(DATE_TRUNC('month', created_at AT TIME ZONE 'UTC'), 'YYYY-MM') AS month,
                 COUNT(*) AS count
          FROM applications WHERE org_id = $1
            AND created_at >= NOW() - INTERVAL '12 months'
          GROUP BY 1 ORDER BY 1
        `, [orgId]),
        // Intentionally no date filter: retention = active now / ever registered (all-time)
        pool.query(`
          SELECT
            COUNT(*) AS total,
            COUNT(*) FILTER (WHERE LOWER(status) = 'active') AS active
          FROM volunteers WHERE org_id = $1
        `, [orgId]),
      ]);

      // DB now returns 'YYYY-MM' strings directly — no Date parsing needed.
      const volMap   = Object.fromEntries(volRows.rows.map(r   => [r.month, parseInt(r.count, 10)]));
      const hoursMap = Object.fromEntries(hoursRows.rows.map(r => [r.month, parseFloat(r.total)]));
      const sigMap   = Object.fromEntries(signupRows.rows.map(r => [r.month, parseInt(r.count, 10)]));

      const months = buckets.map(d => {
        const key   = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
        const label = d.toLocaleDateString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' });
        return { month: label, newVolunteers: volMap[key] ?? 0, hours: hoursMap[key] ?? 0, signups: sigMap[key] ?? 0 };
      });

      const total  = parseInt(retRows.rows[0]?.total  ?? '0', 10) || 0;
      const active = parseInt(retRows.rows[0]?.active ?? '0', 10) || 0;
      const retentionRate = total > 0 ? Math.round((active / total) * 100) : 0;

      // Engagement = avg hours per active volunteer per month, last 3 months vs prior 3 months.
      // Dividing by 3 converts "total hours over 3 months" into a per-month rate so the
      // displayed "hrs/vol/mo" unit is accurate regardless of the comparison window.
      const sumH = (arr) => arr.reduce((s, m) => s + m.hours, 0);
      const engagementScore = active > 0 ? Math.round((sumH(months.slice(-3)) / 3 / active) * 10) / 10 : 0;
      const engagementTrend = active > 0 ? Math.round(((sumH(months.slice(-3)) / 3 - sumH(months.slice(-6, -3)) / 3) / active) * 10) / 10 : 0;

      res.json({ success: true, data: { months, retentionRate, active, total, hasData: total > 0, engagementScore, engagementTrend } });
    } catch (err) {
      console.error('/api/dashboard/trends error:', err.message);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // GET /api/dashboard/stats
  router.get('/stats', requireAuth, async (req, res) => {
    if (!req.orgId) return res.status(400).json({ success: false, error: 'Missing org context' });
    try {
      const [volStats, evStats, appStats, hoursRes, catRes] = await Promise.all([
        pool.query(`SELECT
          COUNT(*) AS total,
          COUNT(*) FILTER (WHERE LOWER(status) = 'active') AS active
          FROM volunteers WHERE org_id = $1`, [req.orgId]),
        pool.query(`SELECT
          COUNT(*) AS total,
          COUNT(*) FILTER (WHERE status IN ('UPCOMING','PUBLISHED')) AS upcoming
          FROM events WHERE org_id = $1`, [req.orgId]),
        pool.query(`SELECT
          COUNT(*) AS total,
          COUNT(*) FILTER (WHERE status = 'PENDING') AS pending,
          COUNT(*) FILTER (WHERE status = 'APPROVED') AS approved,
          COUNT(*) FILTER (WHERE status = 'REJECTED') AS rejected
          FROM applications WHERE org_id = $1`, [req.orgId]),
        pool.query('SELECT COALESCE(SUM(hours_logged), 0) AS total FROM volunteer_hours_log WHERE org_id = $1', [req.orgId]),
        pool.query(`SELECT category, COUNT(*) AS count FROM events WHERE org_id = $1 GROUP BY category ORDER BY count DESC LIMIT 10`, [req.orgId]),
      ]);

      res.json({
        success: true,
        data: {
          totalVolunteers: parseInt(volStats.rows[0].total, 10),
          activeVolunteers: parseInt(volStats.rows[0].active, 10),
          totalHours: parseFloat(hoursRes.rows[0].total),
          totalEvents: parseInt(evStats.rows[0].total, 10),
          upcomingEvents: parseInt(evStats.rows[0].upcoming, 10),
          totalApplications: parseInt(appStats.rows[0].total, 10),
          pendingApplications: parseInt(appStats.rows[0].pending, 10),
          approvedApplications: parseInt(appStats.rows[0].approved, 10),
          rejectedApplications: parseInt(appStats.rows[0].rejected, 10),
          eventsByCategory: catRes.rows.map((r) => ({ category: r.category, count: parseInt(r.count, 10) })),
        },
      });
    } catch (err) {
      console.error('GET /api/dashboard/stats error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch stats' });
    }
  });

  return router;
};
