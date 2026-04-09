'use strict';
const express = require('express');

module.exports = function createWaiversRouter({
  pool,
  requireAuth,
  requirePlan,
  generateId,
  logAudit,
}) {
  const router = express.Router();

  // GET /api/waivers/templates
  router.get('/templates', requireAuth, requirePlan('flow'), async (req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT wt.*, COUNT(ws.id)::int AS signature_count
         FROM waiver_templates wt
         LEFT JOIN waiver_signatures ws ON ws.waiver_template_id = wt.id
         WHERE wt.org_id = $1
         GROUP BY wt.id
         ORDER BY wt.created_at DESC`,
        [req.orgId]
      );
      res.json({ success: true, data: rows.map(r => ({
        id: r.id, name: r.name, content: r.content, version: r.version,
        isRequired: r.is_required, isActive: r.is_active,
        requireSignature: r.require_signature ?? false,
        requireDate: r.require_date ?? false,
        signatureCount: r.signature_count, createdAt: r.created_at, updatedAt: r.updated_at,
      })) });
    } catch (err) {
      console.error('GET /api/waivers/templates error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch waiver templates' });
    }
  });

  // POST /api/waivers/templates
  router.post('/templates', requireAuth, requirePlan('flow'), async (req, res) => {
    try {
      const { name, content = '', isRequired = false, isActive = true, requireSignature = false, requireDate = false } = req.body;
      if (!name?.trim()) return res.status(400).json({ success: false, error: 'Name is required' });
      const id = `wt_${generateId()}`;
      const { rows } = await pool.query(
        `INSERT INTO waiver_templates (id, org_id, name, content, is_required, is_active, require_signature, require_date)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [id, req.orgId, name.trim(), content, !!isRequired, !!isActive, !!requireSignature, !!requireDate]
      );
      logAudit({ req, category: 'waiver', verb: 'created', resource: name.trim() });
      res.status(201).json({ success: true, data: {
        id: rows[0].id, name: rows[0].name, content: rows[0].content, version: rows[0].version,
        isRequired: rows[0].is_required, isActive: rows[0].is_active,
        requireSignature: rows[0].require_signature ?? false,
        requireDate: rows[0].require_date ?? false,
        signatureCount: 0, createdAt: rows[0].created_at, updatedAt: rows[0].updated_at,
      } });
    } catch (err) {
      console.error('POST /api/waivers/templates error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to create waiver template' });
    }
  });

  // PUT /api/waivers/templates/:id
  router.put('/templates/:id', requireAuth, requirePlan('flow'), async (req, res) => {
    try {
      const { name, content, isRequired, isActive, requireSignature, requireDate } = req.body;
      const { rows: existing } = await pool.query(
        'SELECT * FROM waiver_templates WHERE id = $1 AND org_id = $2',
        [req.params.id, req.orgId]
      );
      if (!existing.length) return res.status(404).json({ success: false, error: 'Not found' });
      const cur = existing[0];
      const newContent = content !== undefined ? content : cur.content;
      const bumpVersion = newContent !== cur.content;
      const { rows } = await pool.query(
        `UPDATE waiver_templates SET
           name               = COALESCE($1, name),
           content            = $2,
           version            = CASE WHEN $3 THEN version + 1 ELSE version END,
           is_required        = COALESCE($4, is_required),
           is_active          = COALESCE($5, is_active),
           require_signature  = COALESCE($8, require_signature),
           require_date       = COALESCE($9, require_date),
           updated_at         = NOW()
         WHERE id = $6 AND org_id = $7
         RETURNING *`,
        [name ?? null, newContent, bumpVersion, isRequired ?? null, isActive ?? null, req.params.id, req.orgId,
         requireSignature !== undefined ? !!requireSignature : null,
         requireDate !== undefined ? !!requireDate : null]
      );
      logAudit({ req, category: 'waiver', verb: 'updated', resource: rows[0].name });
      res.json({ success: true, data: {
        id: rows[0].id, name: rows[0].name, content: rows[0].content, version: rows[0].version,
        isRequired: rows[0].is_required, isActive: rows[0].is_active,
        requireSignature: rows[0].require_signature ?? false,
        requireDate: rows[0].require_date ?? false,
        createdAt: rows[0].created_at, updatedAt: rows[0].updated_at,
      } });
    } catch (err) {
      console.error('PUT /api/waivers/templates/:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to update waiver template' });
    }
  });

  // DELETE /api/waivers/templates/:id
  router.delete('/templates/:id', requireAuth, requirePlan('flow'), async (req, res) => {
    try {
      const { rows } = await pool.query(
        'DELETE FROM waiver_templates WHERE id = $1 AND org_id = $2 RETURNING name',
        [req.params.id, req.orgId]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Not found' });
      logAudit({ req, category: 'waiver', verb: 'deleted', resource: rows[0].name });
      res.json({ success: true });
    } catch (err) {
      console.error('DELETE /api/waivers/templates/:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to delete waiver template' });
    }
  });

  // GET /api/waivers/signatures
  router.get('/signatures', requireAuth, requirePlan('flow'), async (req, res) => {
    try {
      const { templateId, volunteerId } = req.query;
      const conditions = ['ws.org_id = $1'];
      const params = [req.orgId];
      if (templateId) { params.push(templateId); conditions.push(`ws.waiver_template_id = $${params.length}`); }
      if (volunteerId) { params.push(volunteerId); conditions.push(`ws.volunteer_id = $${params.length}`); }
      const { rows } = await pool.query(
        `SELECT ws.*, wt.name AS template_name
         FROM waiver_signatures ws
         JOIN waiver_templates wt ON wt.id = ws.waiver_template_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY ws.signed_at DESC`,
        params
      );
      res.json({ success: true, data: rows.map(r => ({
        id: r.id, templateId: r.waiver_template_id, templateName: r.template_name,
        waiverVersion: r.waiver_version, volunteerId: r.volunteer_id,
        volunteerName: r.volunteer_name, volunteerEmail: r.volunteer_email,
        signedAt: r.signed_at, ipAddress: r.ip_address, userAgent: r.user_agent,
      })) });
    } catch (err) {
      console.error('GET /api/waivers/signatures error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch signatures' });
    }
  });

  // DELETE /api/waivers/signatures/:id
  router.delete('/signatures/:id', requireAuth, requirePlan('flow'), async (req, res) => {
    try {
      const { rows } = await pool.query(
        'DELETE FROM waiver_signatures WHERE id = $1 AND org_id = $2 RETURNING volunteer_name',
        [req.params.id, req.orgId]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Not found' });
      logAudit({ req, category: 'waiver', verb: 'revoked', resource: rows[0].volunteer_name });
      res.json({ success: true });
    } catch (err) {
      console.error('DELETE /api/waivers/signatures/:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to delete signature' });
    }
  });

  return router;
};
