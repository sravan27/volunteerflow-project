'use strict';
const express = require('express');

// Tenant-side audit log listing.
// Mirrors the frontend AuditData / AuditEntry contract in
// `volunteerflow/frontend/src/pages/audit.tsx` (lines 65-82).
//
// Filters by req.orgId (set by requireAuth) and gates on the Impact-tier
// `audit_logs` feature flag — see pricing.config.ts.
//
// NOTE: This is the TENANT endpoint (org admins viewing their own org's log).
// The internal-staff variant lives at backend/src/staff/audit.js and is
// mounted under /api/staff/audit.

module.exports = function createAuditRouter({ pool, requireAuth, requirePlan }) {
  const router = express.Router();

  function buildWhere(orgId, q) {
    const where = ['org_id = $1'];
    const params = [orgId];

    if (q.userName) {
      params.push(q.userName);
      where.push(`user_name = $${params.length}`);
    }
    if (q.category) {
      params.push(q.category);
      where.push(`category = $${params.length}`);
    }
    if (q.verb) {
      params.push(q.verb);
      where.push(`verb = $${params.length}`);
    }
    if (q.dateFrom) {
      params.push(q.dateFrom);
      where.push(`timestamp >= $${params.length}`);
    }
    if (q.dateTo) {
      // dateTo is treated as inclusive end-of-day on the calendar date
      // the user picked. The frontend sends an ISO date string (YYYY-MM-DD)
      // or a full ISO timestamp; both work with `<=` against TIMESTAMPTZ.
      params.push(q.dateTo);
      where.push(`timestamp <= $${params.length}`);
    }
    if (q.search) {
      params.push(`%${q.search}%`);
      const i = params.length;
      where.push(`(
        resource ILIKE $${i}
        OR detail ILIKE $${i}
        OR user_name ILIKE $${i}
      )`);
    }

    return { whereSql: where.join(' AND '), params };
  }

  // GET /api/audit
  router.get('/', requireAuth, requirePlan('impact'), async (req, res) => {
    try {
      const page  = Math.max(1, parseInt(req.query.page, 10) || 1);
      const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 50));
      const offset = (page - 1) * limit;

      const { whereSql, params } = buildWhere(req.orgId, req.query);

      const dataParams = [...params, limit, offset];
      const dataSql = `
        SELECT
          id,
          timestamp,
          user_id,
          user_name,
          user_role,
          category,
          verb,
          resource,
          detail,
          ip
        FROM audit_logs
        WHERE ${whereSql}
        ORDER BY timestamp DESC
        LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}
      `;

      const countSql = `SELECT COUNT(*)::int AS total FROM audit_logs WHERE ${whereSql}`;

      // Distinct user names for the filter dropdown — scoped to this org.
      // Capped at 500 so a busy org doesn't blow up the response.
      const usersSql = `
        SELECT DISTINCT user_name
        FROM audit_logs
        WHERE org_id = $1 AND user_name <> ''
        ORDER BY user_name ASC
        LIMIT 500
      `;

      const [dataResult, countResult, usersResult] = await Promise.all([
        pool.query(dataSql, dataParams),
        pool.query(countSql, params),
        pool.query(usersSql, [req.orgId]),
      ]);

      const total = countResult.rows[0]?.total ?? 0;
      const pages = Math.max(1, Math.ceil(total / limit));

      const entries = dataResult.rows.map(r => ({
        id:        r.id,
        timestamp: r.timestamp instanceof Date ? r.timestamp.toISOString() : r.timestamp,
        userId:    r.user_id,
        user:      r.user_name,
        userRole:  r.user_role,
        category:  r.category,
        verb:      r.verb,
        resource:  r.resource,
        detail:    r.detail,
        ip:        r.ip || undefined,
      }));

      return res.json({
        entries,
        users: usersResult.rows.map(u => u.user_name),
        pagination: { page, limit, total, pages },
      });
    } catch (err) {
      console.error(JSON.stringify({
        ts: new Date().toISOString(),
        level: 'error',
        msg: 'GET /api/audit failed',
        orgId: req.orgId,
        err: err.message,
      }));
      return res.status(500).json({ success: false, error: 'Failed to load audit log' });
    }
  });

  return router;
};
