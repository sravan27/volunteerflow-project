// ===== TEAM ROUTES =====

module.exports = function createTeamRouter({
  pool, requireAuth, requireAdmin, requirePlan, writeLimiter, generateId, logAudit, sendEmail, buildFrom, getOrgSettings
}) {
  const express = require('express');
  const router = express.Router();

  // Replace app. with router. in the extracted section
router.get('/', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, email, full_name, role, created_at, last_login, managed_program_id FROM users WHERE org_id = $1 ORDER BY created_at ASC',
      [req.orgId]
    );
    res.json({ success: true, data: rows.map(u => ({
      id: u.id,
      name: u.full_name || u.email,
      email: u.email,
      role: u.role,
      isOwner: u.id === req.orgId,
      joinedAt: u.created_at instanceof Date ? u.created_at.toISOString() : (u.created_at || ''),
      lastLogin: u.last_login instanceof Date ? u.last_login.toISOString() : (u.last_login || null),
      managedProgramId: u.managed_program_id || null,
    })) });
  } catch (err) {
    console.error('GET /api/team error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch team' });
  }
});

router.put('/:id/role', requireAuth, requireAdmin, requirePlan('flow'), writeLimiter, async (req, res) => {
  const { role } = req.body;
  if (!role || typeof role !== 'string') {
    return res.status(400).json({ success: false, error: 'role is required' });
  }
  const { rows: roleCheck } = await pool.query('SELECT id FROM org_roles WHERE id = $1', [role]);
  if (!roleCheck.length) {
    return res.status(400).json({ success: false, error: 'Invalid role' });
  }
  if (req.params.id === req.user.sub) {
    return res.status(400).json({ success: false, error: 'You cannot change your own role' });
  }
  try {
    const { rows } = await pool.query(
      'UPDATE users SET role = $1 WHERE id = $2 AND org_id = $3 RETURNING id, email, full_name, role, created_at',
      [role, req.params.id, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'User not found' });
    logAudit({ req, category: 'settings', verb: 'updated', resource: rows[0].full_name,
      detail: `Role changed to ${role}` });
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    console.error('PUT /api/team/:id/role error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to update role' });
  }
});

router.delete('/:id', requireAuth, requireAdmin, writeLimiter, async (req, res) => {
  if (req.params.id === req.user.sub) {
    return res.status(400).json({ success: false, error: 'You cannot remove yourself' });
  }
  try {
    const { rows } = await pool.query('SELECT full_name FROM users WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    const { rowCount } = await pool.query('DELETE FROM users WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    if (!rowCount) return res.status(404).json({ success: false, error: 'User not found' });
    if (rows.length) {
      logAudit({ req, category: 'settings', verb: 'deleted', resource: rows[0].full_name,
        detail: 'Team member removed' });
    }
    res.json({ success: true, message: 'Team member removed' });
  } catch (err) {
    console.error('DELETE /api/team/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to remove team member' });
  }
});


  return router;
};
