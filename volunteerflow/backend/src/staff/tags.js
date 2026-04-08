'use strict';

const express = require('express');
const { requireStaffAuth, requirePermission } = require('./middleware');

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const PRESET_COLORS = ['#f59e0b', '#10b981', '#ef4444', '#6b7280', '#3b82f6', '#8b5cf6'];

module.exports = function tagsRouter(pool) {
  const router = express.Router();

  router.get('/', requireStaffAuth(pool), requirePermission('crm.view', pool), async (req, res) => {
    try {
      const { rows } = await pool.query(`
        SELECT t.*, COUNT(a.org_id) AS assigned_count
        FROM org_tags t
        LEFT JOIN org_tag_assignments a ON a.tag_id = t.id
        GROUP BY t.id
        ORDER BY t.name
      `);
      res.json({ tags: rows });
    } catch (err) {
      console.error('[staff/tags] GET error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  router.post('/', requireStaffAuth(pool), requirePermission('crm.manage', pool), async (req, res) => {
    try {
      const { name, color } = req.body;
      if (!name || typeof name !== 'string' || !name.trim()) {
        return res.status(400).json({ error: 'name is required' });
      }
      if (!color || !HEX_COLOR_RE.test(color)) {
        return res.status(400).json({
          error: `color must be a 6-digit hex string (e.g. #f59e0b). Preset options: ${PRESET_COLORS.join(', ')}`,
        });
      }
      const { rows } = await pool.query(
        `INSERT INTO org_tags (name, color, created_by)
         VALUES ($1, $2, $3)
         RETURNING id, name, color, created_at`,
        [name.trim(), color, req.staff.staffId]
      );
      res.status(201).json({ tag: rows[0] });
    } catch (err) {
      if (err.constraint === 'org_tags_name_key') {
        return res.status(409).json({ error: 'A tag with that name already exists' });
      }
      console.error('[staff/tags] POST error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  router.patch('/:id', requireStaffAuth(pool), requirePermission('crm.manage', pool), async (req, res) => {
    try {
      const { name, color } = req.body;
      if (color !== undefined && !HEX_COLOR_RE.test(color)) {
        return res.status(400).json({ error: 'color must be a 6-digit hex string' });
      }
      const { rows } = await pool.query(
        `UPDATE org_tags
         SET name  = COALESCE($1, name),
             color = COALESCE($2, color)
         WHERE id = $3
         RETURNING id, name, color, created_at`,
        [name?.trim() ?? null, color ?? null, req.params.id]
      );
      if (!rows[0]) return res.status(404).json({ error: 'Tag not found' });
      res.json({ tag: rows[0] });
    } catch (err) {
      if (err.constraint === 'org_tags_name_key') {
        return res.status(409).json({ error: 'A tag with that name already exists' });
      }
      console.error('[staff/tags] PATCH error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  router.delete('/:id', requireStaffAuth(pool), requirePermission('crm.manage', pool), async (req, res) => {
    try {
      const { rowCount } = await pool.query(
        `DELETE FROM org_tags WHERE id = $1`,
        [req.params.id]
      );
      if (rowCount === 0) return res.status(404).json({ error: 'Tag not found' });
      res.json({ success: true });
    } catch (err) {
      console.error('[staff/tags] DELETE error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return router;
};
