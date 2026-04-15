'use strict';
/**
 * Applications routes: list, create, update, delete.
 * Mounted at /api in index.js (handles /api/applications/*).
 */
const express = require('express');
const { trackEvent } = require('../services/analyticsTracker');
const {
  mapApplication, pick, buildSet,
  APPLICATION_UPDATABLE, APPLICATION_COL_MAP, APPLICATION_JSONB,
  APPLICATION_STATUSES, VETTING_STAGES,
  generateId, parseIntParam, logAudit,
} = require('../helpers');

const APPS_JOIN_SQL = `
  SELECT a.*,
    v.first_name AS vol_first_name, v.last_name AS vol_last_name, v.email AS vol_email,
    e.title AS ev_title
  FROM applications a
  LEFT JOIN volunteers v ON v.id = a.volunteer_id
  LEFT JOIN events e ON e.id = a.event_id
`;

module.exports = function createApplicationsRouter({
  pool, requireAuth, requirePlan,
  dispatchJobNotif, fireWebhooks, fireChatNotifications,
}) {
  const router = express.Router();

  const logAuditBound = (opts) => logAudit(pool, opts);

  // GET /api/applications
  router.get('/', requireAuth, requirePlan('flow'), async (req, res) => {
    try {
      const page = parseIntParam(req.query.page, 1, 1);
      const limit = parseIntParam(req.query.limit, 10, 1, 100);
      const { status, eventId, volunteerId, sort } = req.query;

      const conditions = [`a.org_id = $1`];
      const params = [req.orgId];
      let idx = 2;

      const locFilter = req.locationFilter || (req.query.locationId && typeof req.query.locationId === 'string' ? req.query.locationId : null);
      if (locFilter) {
        conditions.push(`a.location_id = $${idx++}`);
        params.push(locFilter);
      }

      if (status && typeof status === 'string') {
        conditions.push(`a.status = $${idx++}`);
        params.push(status);
      }
      if (eventId && typeof eventId === 'string') {
        conditions.push(`a.event_id = $${idx++}`);
        params.push(eventId);
      }
      if (volunteerId && typeof volunteerId === 'string') {
        conditions.push(`a.volunteer_id = $${idx++}`);
        params.push(volunteerId);
      }

      const where = `WHERE ${conditions.join(' AND ')}`;
      const countRes = await pool.query(`SELECT COUNT(*) FROM applications a ${where}`, params);
      const total = parseInt(countRes.rows[0].count, 10);

      const orderBy = sort === 'created_at_asc' ? 'a.created_at ASC' : 'a.created_at DESC';
      const dataRes = await pool.query(
        `${APPS_JOIN_SQL} ${where} ORDER BY ${orderBy} LIMIT $${idx} OFFSET $${idx + 1}`,
        [...params, limit, (page - 1) * limit]
      );

      res.json({
        success: true,
        data: dataRes.rows.map(mapApplication),
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      });
    } catch (err) {
      console.error('GET /api/applications error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch applications' });
    }
  });

  // POST /api/applications
  router.post('/', requireAuth, requirePlan('flow'), async (req, res) => {
    try {
      const { volunteerId, eventId, message } = req.body;
      if (!volunteerId || typeof volunteerId !== 'string') {
        return res.status(400).json({ success: false, error: 'volunteerId is required' });
      }
      if (!eventId || typeof eventId !== 'string') {
        return res.status(400).json({ success: false, error: 'eventId is required' });
      }

      const volCheck = await pool.query('SELECT id FROM volunteers WHERE id = $1 AND org_id = $2', [volunteerId, req.orgId]);
      if (!volCheck.rows.length) return res.status(400).json({ success: false, error: 'Volunteer not found' });

      const evCheck = await pool.query('SELECT id FROM events WHERE id = $1 AND org_id = $2', [eventId, req.orgId]);
      if (!evCheck.rows.length) return res.status(400).json({ success: false, error: 'Event not found' });

      const id = generateId();
      const { rows } = await pool.query(
        'INSERT INTO applications (id, org_id, volunteer_id, event_id, message) VALUES ($1, $2, $3, $4, $5) RETURNING *',
        [id, req.orgId, volunteerId, eventId, typeof message === 'string' ? message.trim().slice(0, 2000) : '']
      );
      // Lookup volunteer name for audit
      pool.query('SELECT first_name, last_name FROM volunteers WHERE id = $1', [volunteerId])
        .then(({ rows: vr }) => {
          const name = vr.length ? `${vr[0].first_name} ${vr[0].last_name}` : volunteerId;
          logAuditBound({ req, category: 'application', verb: 'created',
            resource: name, detail: 'New application submitted' });
        }).catch(() => {});
      // Fire application_received notification (non-blocking)
      dispatchJobNotif(pool, 'application_received', {
        orgId: req.orgId,
        volunteerId,
        subject: 'Application received',
        body: 'Thank you for applying! We will review your application and be in touch soon.',
      }).catch(() => {});
      trackEvent(pool, req.orgId, req.user.sub, 'application_submitted', { applicationId: rows[0].id });
      fireWebhooks(pool, req.orgId, 'application.submitted', mapApplication(rows[0])).catch(() => {});
      fireChatNotifications(pool, req.orgId, 'application.submitted', mapApplication(rows[0])).catch(() => {});
      res.status(201).json({ success: true, data: mapApplication(rows[0]), message: 'Application submitted' });
    } catch (err) {
      console.error('POST /api/applications error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to submit application' });
    }
  });

  // PUT /api/applications/:id
  router.put('/:id', requireAuth, requirePlan('flow'), async (req, res) => {
    try {
      const existing = await pool.query('SELECT id, volunteer_id, status FROM applications WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
      if (!existing.rows.length) return res.status(404).json({ success: false, error: 'Application not found' });

      const updates = pick(req.body, APPLICATION_UPDATABLE);
      if (updates.status && !APPLICATION_STATUSES.includes(updates.status)) {
        return res.status(400).json({ success: false, error: `status must be one of: ${APPLICATION_STATUSES.join(', ')}` });
      }
      if (updates.vettingStage && !VETTING_STAGES.includes(updates.vettingStage)) {
        return res.status(400).json({ success: false, error: `vettingStage must be one of: ${VETTING_STAGES.join(', ')}` });
      }
      if (updates.message) updates.message = String(updates.message).slice(0, 2000);
      if (updates.rating !== undefined && updates.rating !== null) {
        updates.rating = Math.max(1, Math.min(5, parseInt(updates.rating, 10)));
      }

      const { sets, params, nextIdx } = buildSet(updates, APPLICATION_COL_MAP, APPLICATION_JSONB);
      if (!sets.length) return res.status(400).json({ success: false, error: 'No valid fields to update' });

      params.push(req.params.id);
      params.push(req.orgId);
      const { rows } = await pool.query(
        `UPDATE applications SET ${sets.join(', ')} WHERE id = $${nextIdx} AND org_id = $${nextIdx + 1} RETURNING *`,
        params
      );
      // Audit status change
      if (updates.status && updates.status !== existing.rows[0].status) {
        pool.query('SELECT first_name, last_name FROM volunteers WHERE id = $1', [existing.rows[0].volunteer_id])
          .then(({ rows: vr }) => {
            const name = vr.length ? `${vr[0].first_name} ${vr[0].last_name}` : existing.rows[0].volunteer_id;
            const verb = updates.status === 'APPROVED' ? 'approved' : updates.status === 'REJECTED' ? 'rejected' : 'updated';
            logAuditBound({ req, category: 'application', verb,
              resource: name, detail: `Application status changed to ${updates.status}` });
          }).catch(() => {});
      }
      // Fire job notifications when status changes (non-blocking)
      if (updates.status && updates.status !== existing.rows[0].status) {
        const notifEvent = updates.status === 'APPROVED' ? 'application_approved'
          : updates.status === 'REJECTED' ? 'application_rejected' : null;
        if (notifEvent) {
          dispatchJobNotif(pool, notifEvent, {
            orgId: req.orgId,
            volunteerId: existing.rows[0].volunteer_id,
          }).catch(() => {});
          const whEvent = updates.status === 'APPROVED' ? 'application.approved' : 'application.rejected';
          fireWebhooks(pool, req.orgId, whEvent, mapApplication(rows[0])).catch(() => {});
          fireChatNotifications(pool, req.orgId, whEvent, mapApplication(rows[0])).catch(() => {});
        }
      }
      res.json({ success: true, data: mapApplication(rows[0]), message: 'Application updated' });
    } catch (err) {
      console.error('PUT /api/applications/:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to update application' });
    }
  });

  return router;
};
