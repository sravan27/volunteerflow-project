'use strict';
const { requireStaffAuth } = require('./middleware');

function staffOnboardingRouter(pool) {
  const router = require('express').Router();

  // GET /api/staff/onboarding/settings
  router.get('/settings', requireStaffAuth(pool), async (req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT testimonial_request_days, updated_at, updated_by
         FROM onboarding_settings WHERE id = 'global' LIMIT 1`,
      );
      res.json({ success: true, data: rows[0] || { testimonial_request_days: 14 } });
    } catch (err) {
      console.error('[staff/onboarding] GET settings error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // PATCH /api/staff/onboarding/settings
  router.patch('/settings', requireStaffAuth(pool), async (req, res) => {
    const { testimonialRequestDays } = req.body;
    const days = parseInt(testimonialRequestDays, 10);
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      return res.status(400).json({ error: 'testimonialRequestDays must be an integer 1–365' });
    }
    try {
      await pool.query(
        `UPDATE onboarding_settings
         SET testimonial_request_days = $1,
             updated_at = NOW(),
             updated_by = $2
         WHERE id = 'global'`,
        [days, req.staffUser?.name || 'staff'],
      );
      res.json({ success: true, data: { testimonialRequestDays: days } });
    } catch (err) {
      console.error('[staff/onboarding] PATCH settings error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // GET /api/staff/onboarding/analytics
  router.get('/analytics', requireStaffAuth(pool), async (req, res) => {
    try {
      const STEPS = ['profile', 'volunteers', 'event', 'roles', 'reports'];

      const { rows: totalRows } = await pool.query(
        `SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'`,
      );
      const totalOrgs = parseInt(totalRows[0].cnt, 10);

      const { rows: onboardedRows } = await pool.query(
        `SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin' AND onboarding_status = 'fully_onboarded'`,
      );
      const fullyOnboarded = parseInt(onboardedRows[0].cnt, 10);

      const { rows: inProgressRows } = await pool.query(
        `SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin' AND onboarding_status = 'setup_in_progress'`,
      );
      const inProgress = parseInt(inProgressRows[0].cnt, 10);

      const { rows: avgRows } = await pool.query(
        `SELECT AVG(EXTRACT(EPOCH FROM (max_completed - u.created_at)) / 86400)::NUMERIC(5,1) AS avg_days
         FROM users u
         JOIN (
           SELECT org_id, MAX(completed_at) AS max_completed
           FROM org_onboarding_progress
           WHERE completed = true
           GROUP BY org_id
         ) p ON p.org_id = u.id
         WHERE u.onboarding_status = 'fully_onboarded'`,
      );
      const avgDaysToComplete = parseFloat(avgRows[0]?.avg_days ?? 0);

      const dropOffByStep = {};
      for (const step of STEPS) {
        const { rows: dropRows } = await pool.query(
          `SELECT COUNT(*) AS cnt
           FROM users u
           WHERE u.role = 'admin'
             AND u.onboarding_status = 'setup_in_progress'
             AND EXISTS (
               SELECT 1 FROM org_onboarding_progress op
               WHERE op.org_id = u.id AND op.step_id = $1 AND op.completed = false
             )
             AND NOT EXISTS (
               SELECT 1 FROM org_onboarding_progress op2
               WHERE op2.org_id = u.id AND op2.completed = false
                 AND ARRAY_POSITION($2::text[], op2.step_id) < ARRAY_POSITION($2::text[], $1)
             )`,
          [step, STEPS],
        );
        dropOffByStep[step] = parseInt(dropRows[0].cnt, 10);
      }

      const { rows: tmslRows } = await pool.query(
        `SELECT COUNT(*) AS cnt FROM testimonials WHERE status = 'pending'`,
      );
      const testimonialsPending = parseInt(tmslRows[0].cnt, 10);

      res.json({
        success: true,
        data: {
          totalOrgs,
          fullyOnboarded,
          percentOnboarded: totalOrgs > 0 ? Math.round((fullyOnboarded / totalOrgs) * 100) : 0,
          inProgress,
          avgDaysToComplete,
          dropOffByStep,
          testimonialsPending,
        },
      });
    } catch (err) {
      console.error('[staff/onboarding] GET analytics error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // GET /api/staff/onboarding/testimonials?status=pending&limit=50&offset=0
  router.get('/testimonials', requireStaffAuth(pool), async (req, res) => {
    const { status } = req.query;
    const limit  = Math.max(1, Math.min(200, parseInt(req.query.limit,  10) || 50));
    const offset = Math.max(0,              parseInt(req.query.offset, 10) || 0);
    try {
      let query  = `SELECT * FROM testimonials`;
      const params = [];
      if (status && ['pending','approved','rejected'].includes(status)) {
        query += ` WHERE status = $1`;
        params.push(status);
      }
      query += ` ORDER BY submitted_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
      params.push(Number(limit), Number(offset));

      const { rows } = await pool.query(query, params);

      const countQuery = status && ['pending','approved','rejected'].includes(status)
        ? `SELECT COUNT(*) AS cnt FROM testimonials WHERE status = $1`
        : `SELECT COUNT(*) AS cnt FROM testimonials`;
      const { rows: countRows } = await pool.query(countQuery, status && ['pending','approved','rejected'].includes(status) ? [status] : []);

      res.json({ success: true, data: rows, total: parseInt(countRows[0].cnt, 10) });
    } catch (err) {
      console.error('[staff/onboarding] GET testimonials error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // PATCH /api/staff/onboarding/testimonials/:id/status
  router.patch('/testimonials/:id/status', requireStaffAuth(pool), async (req, res) => {
    const { status } = req.body;
    if (!['approved','rejected'].includes(status)) {
      return res.status(400).json({ error: "status must be 'approved' or 'rejected'" });
    }
    try {
      const { rowCount } = await pool.query(
        `UPDATE testimonials
         SET status = $1, reviewed_at = NOW(), reviewed_by = $2
         WHERE id = $3`,
        [status, req.staffUser?.name || 'staff', req.params.id],
      );
      if (!rowCount) return res.status(404).json({ error: 'Not found' });
      res.json({ success: true });
    } catch (err) {
      console.error('[staff/onboarding] PATCH testimonial status error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return router;
}

module.exports = staffOnboardingRouter;
