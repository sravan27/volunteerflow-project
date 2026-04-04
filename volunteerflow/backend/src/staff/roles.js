'use strict';
const express = require('express');
const { randomUUID } = require('crypto');
const { requireStaffAuth, requirePermission, logStaffAudit } = require('./middleware');

module.exports = function staffRolesRouter(pool) {
  const router = express.Router();

  // GET / — list all roles with member counts
  router.get('/', requireStaffAuth(pool), requirePermission('roles.view', pool), async (req, res) => {
    try {
      const result = await pool.query(`
        SELECT
          r.id, r.name, r.description, r.permissions, r.is_system, r.sort_order,
          COUNT(u.id) AS member_count
        FROM staff_roles r
        LEFT JOIN staff_users u ON u.role_id = r.id AND u.is_active = true
        GROUP BY r.id
        ORDER BY r.sort_order ASC, r.name ASC
      `);
      res.json({ roles: result.rows });
    } catch (err) {
      console.error('[staff/roles] GET / error:', err.message);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });

  // POST / — create custom role
  router.post('/', requireStaffAuth(pool), requirePermission('roles.manage', pool), async (req, res) => {
    try {
      const { name, description, permissions } = req.body;
      if (!name?.trim()) return res.status(400).json({ error: 'name is required' });

      const existing = await pool.query('SELECT id FROM staff_roles WHERE LOWER(name) = LOWER($1)', [name.trim()]);
      if (existing.rows[0]) return res.status(409).json({ error: 'Role name already in use' });

      const id = `role_custom_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
      await pool.query(
        'INSERT INTO staff_roles (id, name, description, permissions, is_system, sort_order) VALUES ($1,$2,$3,$4,false,99)',
        [id, name.trim(), description?.trim() || null, JSON.stringify(permissions || {})]
      );

      logStaffAudit(pool, {
        staffUserId: req.staff.staffId, staffUserName: req.staff.name, staffRole: req.staff.roleId,
        category: 'roles', action: 'created',
        resourceType: 'role', resourceId: id,
        metadata: { name: name.trim() },
        ipAddress: req.ip, staffSessionId: req.staff.sessionId,
      }).catch(() => {});

      const created = await pool.query(
        'SELECT id, name, description, permissions, is_system, sort_order FROM staff_roles WHERE id = $1', [id]
      );
      res.status(201).json({ role: created.rows[0] });
    } catch (err) {
      console.error('[staff/roles] POST / error:', err.message);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });

  // PATCH /:id — update permissions (and description / name for custom roles)
  router.patch('/:id', requireStaffAuth(pool), requirePermission('roles.manage', pool), async (req, res) => {
    try {
      const { id } = req.params;
      const { name, description, permissions } = req.body;

      const existing = await pool.query(
        'SELECT id, name, description, permissions, is_system FROM staff_roles WHERE id = $1', [id]
      );
      if (!existing.rows[0]) return res.status(404).json({ error: 'Role not found' });
      const role = existing.rows[0];

      // System roles: name is locked; everything else (permissions, description) is editable
      if (role.is_system && name !== undefined && name !== role.name) {
        return res.status(400).json({ error: 'Cannot rename a system role' });
      }

      const updates = {};
      if (!role.is_system && name?.trim()) updates.name = name.trim();
      if (description !== undefined)  updates.description  = description?.trim() || null;
      if (permissions !== undefined)  updates.permissions  = JSON.stringify(permissions);

      if (!Object.keys(updates).length) {
        return res.status(400).json({ error: 'No valid fields to update' });
      }

      const setClauses = Object.keys(updates).map((k, i) => `${k} = $${i + 2}`).join(', ');
      await pool.query(`UPDATE staff_roles SET ${setClauses} WHERE id = $1`, [id, ...Object.values(updates)]);

      logStaffAudit(pool, {
        staffUserId: req.staff.staffId, staffUserName: req.staff.name, staffRole: req.staff.roleId,
        category: 'roles', action: 'edited',
        resourceType: 'role', resourceId: id,
        fieldChanges: {
          ...(updates.permissions ? { permissions: { before: role.permissions, after: permissions } } : {}),
          ...(updates.name ? { name: { before: role.name, after: updates.name } } : {}),
        },
        ipAddress: req.ip, staffSessionId: req.staff.sessionId,
      }).catch(() => {});

      const updated = await pool.query(
        'SELECT id, name, description, permissions, is_system, sort_order FROM staff_roles WHERE id = $1', [id]
      );
      res.json({ role: updated.rows[0] });
    } catch (err) {
      console.error('[staff/roles] PATCH /:id error:', err.message);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });

  // DELETE /:id — delete custom role (blocked if any staff members are assigned to it)
  router.delete('/:id', requireStaffAuth(pool), requirePermission('roles.manage', pool), async (req, res) => {
    try {
      const { id } = req.params;

      const existing = await pool.query('SELECT id, name, is_system FROM staff_roles WHERE id = $1', [id]);
      if (!existing.rows[0]) return res.status(404).json({ error: 'Role not found' });
      if (existing.rows[0].is_system) {
        return res.status(400).json({ error: 'System roles cannot be deleted' });
      }

      // Block deletion if staff members are still assigned
      const users = await pool.query(
        'SELECT COUNT(*) AS count FROM staff_users WHERE role_id = $1 AND is_active = true', [id]
      );
      if (Number(users.rows[0].count) > 0) {
        return res.status(409).json({
          error: `Cannot delete role — ${users.rows[0].count} active staff member(s) are assigned to it. Reassign them first.`,
        });
      }

      await pool.query('DELETE FROM staff_roles WHERE id = $1', [id]);

      logStaffAudit(pool, {
        staffUserId: req.staff.staffId, staffUserName: req.staff.name, staffRole: req.staff.roleId,
        category: 'roles', action: 'deleted',
        resourceType: 'role', resourceId: id,
        metadata: { name: existing.rows[0].name },
        ipAddress: req.ip, staffSessionId: req.staff.sessionId,
      }).catch(() => {});

      res.json({ ok: true });
    } catch (err) {
      console.error('[staff/roles] DELETE /:id error:', err.message);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });

  return router;
};
