'use strict';
const express = require('express');
const crypto = require('crypto');

module.exports = function createBadgesRouter({
  pool,
  requireAuth,
  requirePlan,
  logAudit,
  buildSet,
}) {
  const router = express.Router();

  // GET /api/badges/types
  router.get('/types', requireAuth, requirePlan('enterprise'), async (req, res) => {
    try {
      const { rows } = await pool.query(
        'SELECT * FROM badge_types WHERE org_id = $1 ORDER BY created_at ASC',
        [req.orgId]
      );
      // Attach issued_count per type
      const { rows: counts } = await pool.query(
        'SELECT badge_type_id, COUNT(*) AS cnt FROM issued_badges WHERE org_id = $1 GROUP BY badge_type_id',
        [req.orgId]
      );
      const countMap = Object.fromEntries(counts.map(r => [r.badge_type_id, parseInt(r.cnt, 10)]));
      res.json({ success: true, data: rows.map(r => ({
        id: r.id, name: r.name, description: r.description,
        icon: r.icon, color: r.color, criteria: r.criteria, createdAt: r.created_at,
        issuedCount: countMap[r.id] ?? 0,
      })) });
    } catch (err) {
      console.error('GET /api/badges/types error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch badge types' });
    }
  });

  // POST /api/badges/types
  router.post('/types', requireAuth, requirePlan('enterprise'), async (req, res) => {
    const { name, description = '', icon = '🏅', color = '#f59e0b', criteria = '' } = req.body;
    if (!name?.trim()) return res.status(400).json({ success: false, error: 'name is required' });
    try {
      const id = crypto.randomUUID();
      const { rows } = await pool.query(
        `INSERT INTO badge_types (id, org_id, name, description, icon, color, criteria)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [id, req.orgId, name.trim(), description, icon, color, criteria]
      );
      logAudit({ req, category: 'badge', verb: 'created', resource: name.trim(), detail: `Badge type "${name.trim()}" created` });
      res.status(201).json({ success: true, data: { ...rows[0], issuedCount: 0 } });
    } catch (err) {
      console.error('POST /api/badges/types error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to create badge type' });
    }
  });

  // PUT /api/badges/types/:id
  router.put('/types/:id', requireAuth, requirePlan('enterprise'), async (req, res) => {
    const { name, description, icon, color, criteria } = req.body;
    const allowed = { name, description, icon, color, criteria };
    const { text, values } = buildSet(allowed, 3);
    if (!text) return res.status(400).json({ success: false, error: 'Nothing to update' });
    try {
      const { rows } = await pool.query(
        `UPDATE badge_types SET ${text} WHERE id = $1 AND org_id = $2 RETURNING *`,
        [req.params.id, req.orgId, ...values]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Not found' });
      res.json({ success: true, data: rows[0] });
    } catch (err) {
      console.error('PUT /api/badges/types/:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to update badge type' });
    }
  });

  // DELETE /api/badges/types/:id
  router.delete('/types/:id', requireAuth, requirePlan('enterprise'), async (req, res) => {
    try {
      const { rows } = await pool.query(
        'DELETE FROM badge_types WHERE id = $1 AND org_id = $2 RETURNING name',
        [req.params.id, req.orgId]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Not found' });
      logAudit({ req, category: 'badge', verb: 'deleted', resource: rows[0].name, detail: `Badge type "${rows[0].name}" deleted` });
      res.json({ success: true });
    } catch (err) {
      console.error('DELETE /api/badges/types/:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to delete badge type' });
    }
  });

  // GET /api/badges/issued
  router.get('/issued', requireAuth, requirePlan('enterprise'), async (req, res) => {
    try {
      const { volunteerId, badgeTypeId } = req.query;
      const conditions = ['ib.org_id = $1'];
      const params = [req.orgId];
      let idx = 2;
      if (volunteerId) { conditions.push(`ib.volunteer_id = $${idx++}`); params.push(volunteerId); }
      if (badgeTypeId)  { conditions.push(`ib.badge_type_id = $${idx++}`); params.push(badgeTypeId); }
      const { rows } = await pool.query(
        `SELECT ib.*, bt.name AS type_name, bt.icon AS type_icon, bt.color AS type_color
         FROM issued_badges ib
         JOIN badge_types bt ON bt.id = ib.badge_type_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY ib.issued_at DESC`,
        params
      );
      res.json({ success: true, data: rows.map(r => ({
        id: r.id, badgeTypeId: r.badge_type_id, typeName: r.type_name,
        typeIcon: r.type_icon, typeColor: r.type_color,
        volunteerId: r.volunteer_id, volunteerName: r.volunteer_name,
        volunteerAvatar: r.volunteer_avatar,
        issuedById: r.issued_by_id, issuedBy: r.issued_by_name,
        note: r.note, expiresAt: r.expires_at, issuedAt: r.issued_at,
      })) });
    } catch (err) {
      console.error('GET /api/badges/issued error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch issued badges' });
    }
  });

  // POST /api/badges/issue
  router.post('/issue', requireAuth, requirePlan('enterprise'), async (req, res) => {
    const { badgeTypeId, volunteerId, note = '', expiresAt } = req.body;
    if (!badgeTypeId || !volunteerId) return res.status(400).json({ success: false, error: 'badgeTypeId and volunteerId are required' });
    try {
      // Verify badge type belongs to org
      const { rows: typeRows } = await pool.query(
        'SELECT * FROM badge_types WHERE id = $1 AND org_id = $2',
        [badgeTypeId, req.orgId]
      );
      if (!typeRows.length) return res.status(404).json({ success: false, error: 'Badge type not found' });
      // Get volunteer name + avatar
      const { rows: volRows } = await pool.query(
        'SELECT name, avatar FROM volunteers WHERE id = $1 AND org_id = $2',
        [volunteerId, req.orgId]
      );
      if (!volRows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });
      const vol = volRows[0];
      const id = crypto.randomUUID();
      const { rows } = await pool.query(
        `INSERT INTO issued_badges
           (id, org_id, badge_type_id, volunteer_id, volunteer_name, volunteer_avatar,
            issued_by_id, issued_by_name, note, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
        [id, req.orgId, badgeTypeId, volunteerId, vol.name, vol.avatar || '',
         req.user.sub, req.user.name || 'Admin', note, expiresAt || null]
      );
      logAudit({ req, category: 'badge', verb: 'issued', resource: vol.name, detail: `"${typeRows[0].name}" issued to ${vol.name}` });
      const r = rows[0];
      res.status(201).json({ success: true, data: {
        id: r.id, badgeTypeId: r.badge_type_id, typeName: typeRows[0].name,
        typeIcon: typeRows[0].icon, typeColor: typeRows[0].color,
        volunteerId: r.volunteer_id, volunteerName: r.volunteer_name,
        volunteerAvatar: r.volunteer_avatar,
        issuedById: r.issued_by_id, issuedBy: r.issued_by_name,
        note: r.note, expiresAt: r.expires_at, issuedAt: r.issued_at,
      } });
    } catch (err) {
      console.error('POST /api/badges/issue error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to issue badge' });
    }
  });

  // DELETE /api/badges/issued/:id
  router.delete('/issued/:id', requireAuth, requirePlan('enterprise'), async (req, res) => {
    try {
      const { rows } = await pool.query(
        `DELETE FROM issued_badges WHERE id = $1 AND org_id = $2
         RETURNING volunteer_name, badge_type_id`,
        [req.params.id, req.orgId]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Not found' });
      logAudit({ req, category: 'badge', verb: 'revoked', resource: rows[0].volunteer_name, detail: `Badge revoked from ${rows[0].volunteer_name}` });
      res.json({ success: true });
    } catch (err) {
      console.error('DELETE /api/badges/issued/:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to revoke badge' });
    }
  });

  return router;
};
