'use strict';
const express = require('express');

module.exports = function createAnnouncementsRouter({
  pool,
  requireAuth,
  generateId,
  logAudit,
  mapAnnouncement,
}) {
  const router = express.Router();

  // GET /api/announcements (staff)
  router.get('/', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query(
        'SELECT * FROM announcements WHERE org_id = $1 ORDER BY pinned DESC, created_at DESC',
        [req.orgId]
      );
      res.json({ success: true, data: rows.map(mapAnnouncement) });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // POST /api/announcements (staff)
  router.post('/', requireAuth, async (req, res) => {
    try {
      const { title, body, pinned = false, expiresAt } = req.body;
      if (!title?.trim()) return res.status(400).json({ success: false, error: 'Title is required' });
      const id = 'ann_' + generateId();
      const { rows } = await pool.query(
        'INSERT INTO announcements (id, org_id, title, body, pinned, expires_at, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *',
        [id, req.orgId, title.trim(), (body || '').trim(), !!pinned, expiresAt || null, req.user?.fullName || 'Admin']
      );
      logAudit({ req, category: 'message', verb: 'created', resource: 'Announcement', detail: title.trim() });
      res.json({ success: true, data: mapAnnouncement(rows[0]) });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // PUT /api/announcements/:id (staff)
  router.put('/:id', requireAuth, async (req, res) => {
    try {
      const { title, body, pinned, expiresAt } = req.body;
      const { rows } = await pool.query(
        `UPDATE announcements SET title=$1, body=$2, pinned=$3, expires_at=$4, updated_at=NOW()
         WHERE id=$5 AND org_id=$6 RETURNING *`,
        [title?.trim() ?? '', (body || '').trim(), !!pinned, expiresAt || null, req.params.id, req.orgId]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Not found' });
      res.json({ success: true, data: mapAnnouncement(rows[0]) });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // DELETE /api/announcements/:id (staff)
  router.delete('/:id', requireAuth, async (req, res) => {
    try {
      await pool.query('DELETE FROM announcements WHERE id=$1 AND org_id=$2', [req.params.id, req.orgId]);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // GET /api/announcements/portal (public - volunteer portal)
  router.get('/portal', async (req, res) => {
    try {
      const orgId = req.query.orgId;
      if (!orgId) return res.status(400).json({ success: false, error: 'orgId required' });
      const { rows } = await pool.query(
        `SELECT * FROM announcements
         WHERE org_id = $1 AND (expires_at IS NULL OR expires_at > NOW())
         ORDER BY pinned DESC, created_at DESC
         LIMIT 20`,
        [orgId]
      );
      res.json({ success: true, data: rows.map(mapAnnouncement) });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  return router;
};
