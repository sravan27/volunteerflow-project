// ===== ROLES ROUTES =====

module.exports = function createRolesRouter({
  pool, requireAuth, requirePlan, writeLimiter, generateId, logAudit
}) {
  const express = require('express');
  const router = express.Router();

router.get('/', requireAuth, requirePlan('flow'), async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM org_roles ORDER BY sort_order ASC, name ASC');
    res.json({ success: true, data: rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      color: r.color,
      permissions: typeof r.permissions === 'string' ? JSON.parse(r.permissions) : (r.permissions || {}),
      isSystem: r.is_system,
      sortOrder: r.sort_order,
    })) });
  } catch (err) {
    console.error('GET /api/roles error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch roles' });
  }
});

router.post('/', requireAuth, requirePlan('flow'), writeLimiter, async (req, res) => {
  const { name, description = '', color = 'bg-gray-500', permissions = {} } = req.body;
  if (!name || typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({ success: false, error: 'name is required' });
  }
  const id = `role_custom_${Date.now()}`;
  try {
    const { rows: maxRows } = await pool.query('SELECT COALESCE(MAX(sort_order),0) AS m FROM org_roles');
    const sortOrder = (parseInt(maxRows[0].m, 10) || 0) + 1;
    const { rows } = await pool.query(
      `INSERT INTO org_roles (id, name, description, color, permissions, is_system, sort_order)
       VALUES ($1,$2,$3,$4,$5,FALSE,$6) RETURNING *`,
      [id, name.trim(), description.trim(), color, JSON.stringify(permissions), sortOrder]
    );
    const r = rows[0];
    logAudit({ req, category: 'settings', verb: 'created', resource: 'Role', detail: r.name });
    res.status(201).json({ success: true, data: {
      id: r.id, name: r.name, description: r.description, color: r.color,
      permissions: typeof r.permissions === 'string' ? JSON.parse(r.permissions) : (r.permissions || {}),
      isSystem: r.is_system, sortOrder: r.sort_order,
    }});
  } catch (err) {
    console.error('POST /api/roles error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to create role' });
  }
});

router.put('/:id', requireAuth, requirePlan('flow'), writeLimiter, async (req, res) => {
  const { name, description, color, permissions } = req.body;
  const { id } = req.params;
  try {
    const { rows: existing } = await pool.query('SELECT * FROM org_roles WHERE id = $1', [id]);
    if (!existing.length) return res.status(404).json({ success: false, error: 'Role not found' });
    const role = existing[0];
    const updName = name !== undefined ? name.trim() : role.name;
    const updDesc = description !== undefined ? description.trim() : role.description;
    const updColor = color !== undefined ? color : role.color;
    const updPerms = permissions !== undefined ? JSON.stringify(permissions) : JSON.stringify(role.permissions || {});
    const { rows } = await pool.query(
      `UPDATE org_roles SET name=$1, description=$2, color=$3, permissions=$4 WHERE id=$5 RETURNING *`,
      [updName, updDesc, updColor, updPerms, id]
    );
    const r = rows[0];
    logAudit({ req, category: 'settings', verb: 'updated', resource: 'Role', detail: r.name });
    res.json({ success: true, data: {
      id: r.id, name: r.name, description: r.description, color: r.color,
      permissions: typeof r.permissions === 'string' ? JSON.parse(r.permissions) : (r.permissions || {}),
      isSystem: r.is_system, sortOrder: r.sort_order,
    }});
  } catch (err) {
    console.error('PUT /api/roles/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to update role' });
  }
});

router.delete('/:id', requireAuth, requirePlan('flow'), writeLimiter, async (req, res) => {
  const { id } = req.params;
  try {
    const { rows } = await pool.query('SELECT is_system FROM org_roles WHERE id = $1', [id]);
    if (!rows.length) return res.status(404).json({ success: false, error: 'Role not found' });
    if (rows[0].is_system) return res.status(400).json({ success: false, error: 'Cannot delete system roles' });
    await pool.query('DELETE FROM org_roles WHERE id = $1', [id]);
    logAudit({ req, category: 'settings', verb: 'deleted', resource: 'Role', detail: id });
    res.json({ success: true, message: 'Role deleted' });
  } catch (err) {
    console.error('DELETE /api/roles/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to delete role' });
  }
});

// ── Team management ────────────────────────────────────────────────────────────


  return router;
};
