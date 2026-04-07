'use strict';
/**
 * Onboarding checklist routes.
 * Mounted at /api/onboarding in index.js.
 */
const express = require('express');

const STEPS = ['profile', 'volunteers', 'event', 'roles', 'reports'];

/**
 * Detect completion state for each step by querying existing tables.
 * Returns { profile: bool, volunteers: bool, event: bool, roles: bool, reports: bool }.
 * The `reports` step is managed via POST /visited-reports, not auto-detected here.
 */
async function detectSteps(pool, orgId) {
  const [profileRes, volsRes, eventsRes, rolesRes, reportsRes] = await Promise.all([
    pool.query('SELECT org_name FROM users WHERE id = $1', [orgId]),
    pool.query('SELECT COUNT(*) AS cnt FROM volunteers WHERE org_id = $1', [orgId]),
    pool.query('SELECT COUNT(*) AS cnt FROM events WHERE org_id = $1', [orgId]),
    pool.query(
      'SELECT COUNT(*) AS cnt FROM users WHERE org_id = $1 AND id != $1',
      [orgId]
    ),
    pool.query(
      `SELECT completed FROM org_onboarding_progress
       WHERE org_id = $1 AND step_id = 'reports'`,
      [orgId]
    ),
  ]);

  return {
    profile:    (profileRes.rows[0]?.org_name ?? '').trim().length > 0,
    volunteers: parseInt(volsRes.rows[0]?.cnt  ?? '0', 10) >= 1,
    event:      parseInt(eventsRes.rows[0]?.cnt ?? '0', 10) >= 1,
    roles:      parseInt(rolesRes.rows[0]?.cnt  ?? '0', 10) >= 1,
    reports:    reportsRes.rows[0]?.completed === true,
  };
}

module.exports = function createOnboardingRouter({ pool, requireAuth }) {
  const router = express.Router();

  // GET /api/onboarding/checklist
  router.get('/checklist', requireAuth, async (req, res) => {
    const orgId = req.orgId;
    if (!orgId) return res.status(400).json({ success: false, error: 'Missing org context' });

    try {
      const { rows: userRows } = await pool.query(
        'SELECT onboarding_dismissed FROM users WHERE id = $1',
        [orgId]
      );
      const dismissed = userRows[0]?.onboarding_dismissed ?? false;

      const detected = await detectSteps(pool, orgId);

      // Upsert: set completed_at on first completion, preserve existing timestamps
      for (const stepId of STEPS) {
        if (detected[stepId]) {
          await pool.query(
            `INSERT INTO org_onboarding_progress (org_id, step_id, completed, completed_at)
             VALUES ($1, $2, true, NOW())
             ON CONFLICT (org_id, step_id) DO UPDATE
               SET completed    = true,
                   completed_at = COALESCE(org_onboarding_progress.completed_at, NOW())`,
            [orgId, stepId]
          );
        } else {
          await pool.query(
            `INSERT INTO org_onboarding_progress (org_id, step_id, completed)
             VALUES ($1, $2, false)
             ON CONFLICT (org_id, step_id) DO NOTHING`,
            [orgId, stepId]
          );
        }
      }

      const { rows: fresh } = await pool.query(
        `SELECT step_id, completed, completed_at
         FROM org_onboarding_progress
         WHERE org_id = $1`,
        [orgId]
      );
      const freshMap = Object.fromEntries(fresh.map(r => [r.step_id, r]));

      const steps = STEPS.map(id => ({
        id,
        completed:   freshMap[id]?.completed   ?? false,
        completedAt: freshMap[id]?.completed_at ?? null,
      }));

      const completedCount = steps.filter(s => s.completed).length;
      const percentComplete = Math.round((completedCount / STEPS.length) * 100);

      res.json({ success: true, data: { percentComplete, dismissed, steps } });
    } catch (err) {
      console.error('[onboarding] checklist error:', err.message);
      res.status(500).json({ success: false, error: 'Server error' });
    }
  });

  // POST /api/onboarding/visited-reports
  router.post('/visited-reports', requireAuth, async (req, res) => {
    const orgId = req.orgId;
    if (!orgId) return res.status(400).json({ success: false, error: 'Missing org context' });

    try {
      await pool.query(
        `INSERT INTO org_onboarding_progress (org_id, step_id, completed, completed_at)
         VALUES ($1, 'reports', true, NOW())
         ON CONFLICT (org_id, step_id) DO UPDATE
           SET completed    = true,
               completed_at = COALESCE(org_onboarding_progress.completed_at, NOW())`,
        [orgId]
      );
      res.json({ success: true });
    } catch (err) {
      console.error('[onboarding] visited-reports error:', err.message);
      res.status(500).json({ success: false, error: 'Server error' });
    }
  });

  // POST /api/onboarding/dismiss
  router.post('/dismiss', requireAuth, async (req, res) => {
    const orgId = req.orgId;
    if (!orgId) return res.status(400).json({ success: false, error: 'Missing org context' });

    try {
      await pool.query(
        'UPDATE users SET onboarding_dismissed = true WHERE id = $1',
        [orgId]
      );
      res.json({ success: true });
    } catch (err) {
      console.error('[onboarding] dismiss error:', err.message);
      res.status(500).json({ success: false, error: 'Server error' });
    }
  });

  return router;
};
