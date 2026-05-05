'use strict';
const express = require('express');

module.exports = function createMilestonesRouter({
  pool,
  requireAuth,
  MILESTONE_DEFS,
  checkAndAwardMilestones,
}) {
  const router = express.Router();

  // GET /api/volunteers/:id/milestones
  router.get('/volunteers/:id/milestones', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query(
        'SELECT id, type, value, achieved_at FROM milestones WHERE volunteer_id = $1 AND org_id = $2 ORDER BY achieved_at DESC',
        [req.params.id, req.orgId]
      );
      res.json({ success: true, data: rows });
    } catch (err) {
      console.error('GET /api/volunteers/:id/milestones error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch milestones' });
    }
  });

  // GET /api/milestones/defs
  router.get('/milestones/defs', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query(
        'SELECT type, value, enabled FROM milestone_defs WHERE org_id = $1',
        [req.orgId]
      );
      if (rows.length === 0) {
        // Seed defaults, return all enabled
        for (const def of MILESTONE_DEFS) {
          await pool.query(
            `INSERT INTO milestone_defs (id, org_id, type, value, enabled)
             VALUES ($1, $2, $3, $4, true) ON CONFLICT (org_id, type, value) DO NOTHING`,
            [`mdef_${req.orgId}_${def.type}_${def.value}`, req.orgId, def.type, def.value]
          );
        }
        return res.json({ success: true, data: MILESTONE_DEFS.map(d => ({ ...d, enabled: true })) });
      }
      // Merge stored state with MILESTONE_DEFS metadata
      const stateMap = new Map(rows.map(r => [`${r.type}:${r.value}`, r.enabled]));
      const data = MILESTONE_DEFS.map(d => ({
        ...d,
        enabled: stateMap.get(`${d.type}:${d.value}`) !== false,
      }));
      res.json({ success: true, data });
    } catch (err) {
      console.error('GET /api/milestones/defs error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to load milestone settings' });
    }
  });

  // PUT /api/milestones/defs
  router.put('/milestones/defs', requireAuth, async (req, res) => {
    try {
      const { defs } = req.body; // [{ type, value, enabled }]
      if (!Array.isArray(defs)) return res.status(400).json({ success: false, error: 'defs must be an array' });

      for (const d of defs) {
        if (!d.type || d.value == null) continue;
        await pool.query(
          `INSERT INTO milestone_defs (id, org_id, type, value, enabled)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (org_id, type, value) DO UPDATE SET enabled = EXCLUDED.enabled`,
          [`mdef_${req.orgId}_${d.type}_${d.value}`, req.orgId, d.type, d.value, d.enabled !== false]
        );
      }

      // Retroactively check all org volunteers in the background
      pool.query(
        "SELECT id FROM volunteers WHERE org_id = $1 AND status != 'inactive'",
        [req.orgId]
      ).then(({ rows }) => {
        for (const v of rows) {
          checkAndAwardMilestones(pool, req.orgId, v.id).catch(() => {});
        }
      }).catch(() => {});

      res.json({ success: true });
    } catch (err) {
      console.error('PUT /api/milestones/defs error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to update milestone settings' });
    }
  });

  // POST /api/milestones/recalculate
  router.post('/milestones/recalculate', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query(
        "SELECT id FROM volunteers WHERE org_id = $1 AND status != 'inactive'",
        [req.orgId]
      );
      // Fire-and-forget per volunteer
      for (const v of rows) {
        checkAndAwardMilestones(pool, req.orgId, v.id).catch(() => {});
      }
      res.json({ success: true, queued: rows.length });
    } catch (err) {
      console.error('POST /api/milestones/recalculate error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to start recalculation' });
    }
  });

  return router;
};
