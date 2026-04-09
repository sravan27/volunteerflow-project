const express = require('express');
const crypto = require('crypto');

module.exports = function createProgramsRouter({
  pool,
  requireAuth,
  requirePlan,
  writeLimiter,
  generateId,
  logAudit,
}) {
  const router = express.Router();

  // ===== PROGRAMS CRUD =====

  router.get('/', requireAuth, requirePlan('flow'), async (req, res) => {
    try {
      const { rows } = await pool.query(`
        SELECT p.*,
          u.full_name AS manager_name,
          u.email     AS manager_email,
          COALESCE(ec.event_count, 0) AS event_count,
          COALESCE(hc.total_hours,  0) AS total_hours
        FROM programs p
        LEFT JOIN users u ON u.id = p.manager_user_id
        LEFT JOIN LATERAL (
          SELECT COUNT(*) AS event_count
          FROM events e
          WHERE e.org_id = $1 AND e.program_id = p.id
        ) ec ON true
        LEFT JOIN LATERAL (
          SELECT COALESCE(SUM(hours), 0) AS total_hours FROM (
            -- Hours logged directly against this program
            SELECT h.hours_logged AS hours
            FROM volunteer_hours_log h
            WHERE h.org_id = $1 AND h.program_id = p.id AND h.status = 'confirmed'
            UNION ALL
            -- Hours logged against an event whose program_id matches (no direct program_id set)
            SELECT h.hours_logged AS hours
            FROM volunteer_hours_log h
            JOIN events e ON e.id = h.event_id
            WHERE h.org_id = $1 AND h.program_id IS NULL
              AND e.program_id = p.id AND h.status = 'confirmed'
          ) combined
        ) hc ON true
        WHERE p.org_id = $1
        ORDER BY p.created_at DESC
      `, [req.orgId]);
      res.json({ success: true, data: rows });
    } catch (err) {
      console.error('GET / error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch programs' });
    }
  });

  router.post('/', requireAuth, requirePlan('flow'), writeLimiter, async (req, res) => {
    try {
      const { name, description = '', color = '#6366f1', icon = '📁', managerUserId = null } = req.body;
      if (!name || !name.trim()) return res.status(400).json({ success: false, error: 'name is required' });
      const id = crypto.randomUUID();
      const { rows } = await pool.query(
        `INSERT INTO programs (id, org_id, name, description, color, icon, manager_user_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [id, req.orgId, name.trim(), description, color, icon, managerUserId || null]
      );
      // If a manager is assigned, update their managed_program_id
      if (managerUserId) {
        await pool.query('UPDATE users SET managed_program_id = $1 WHERE id = $2 AND org_id = $3', [id, managerUserId, req.orgId]);
      }
      logAudit({ req, category: 'settings', verb: 'created', resource: name.trim(), detail: 'Program created' });
      res.status(201).json({ success: true, data: rows[0] });
    } catch (err) {
      console.error('POST / error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to create program' });
    }
  });

  router.put('/:id', requireAuth, requirePlan('flow'), writeLimiter, async (req, res) => {
    try {
      const { name, description, color, icon, managerUserId, isActive } = req.body;
      const existing = await pool.query('SELECT * FROM programs WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
      if (!existing.rows.length) return res.status(404).json({ success: false, error: 'Not found' });
      const prev = existing.rows[0];
      const { rows } = await pool.query(
        `UPDATE programs SET name=$1, description=$2, color=$3, icon=$4, manager_user_id=$5, is_active=$6, updated_at=NOW()
         WHERE id=$7 AND org_id=$8 RETURNING *`,
        [
          name ?? prev.name, description ?? prev.description, color ?? prev.color,
          icon ?? prev.icon, managerUserId !== undefined ? (managerUserId || null) : prev.manager_user_id,
          isActive !== undefined ? isActive : prev.is_active,
          req.params.id, req.orgId,
        ]
      );
      // Re-sync managed_program_id when manager changes
      const newManagerId = managerUserId !== undefined ? (managerUserId || null) : prev.manager_user_id;
      if (prev.manager_user_id && prev.manager_user_id !== newManagerId) {
        await pool.query('UPDATE users SET managed_program_id = NULL WHERE id = $1 AND org_id = $2 AND managed_program_id = $3', [prev.manager_user_id, req.orgId, req.params.id]);
      }
      if (newManagerId && newManagerId !== prev.manager_user_id) {
        await pool.query('UPDATE users SET managed_program_id = $1 WHERE id = $2 AND org_id = $3', [req.params.id, newManagerId, req.orgId]);
      }
      logAudit({ req, category: 'settings', verb: 'updated', resource: rows[0].name, detail: 'Program updated' });
      res.json({ success: true, data: rows[0] });
    } catch (err) {
      console.error('PUT /:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to update program' });
    }
  });

  router.delete('/:id', requireAuth, requirePlan('flow'), writeLimiter, async (req, res) => {
    try {
      const existing = await pool.query('SELECT name, manager_user_id FROM programs WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
      if (!existing.rows.length) return res.status(404).json({ success: false, error: 'Not found' });
      // Unlink program from events and hours
      await pool.query('UPDATE events SET program_id = NULL WHERE program_id = $1 AND org_id = $2', [req.params.id, req.orgId]);
      await pool.query('UPDATE volunteer_hours_log SET program_id = NULL WHERE program_id = $1 AND org_id = $2', [req.params.id, req.orgId]);
      // Clear manager assignment
      if (existing.rows[0].manager_user_id) {
        await pool.query('UPDATE users SET managed_program_id = NULL WHERE id = $1 AND org_id = $2', [existing.rows[0].manager_user_id, req.orgId]);
      }
      await pool.query('DELETE FROM programs WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
      logAudit({ req, category: 'settings', verb: 'deleted', resource: existing.rows[0].name, detail: 'Program deleted' });
      res.json({ success: true });
    } catch (err) {
      console.error('DELETE /:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to delete program' });
    }
  });

  return router;
};
