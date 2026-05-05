'use strict';
const express = require('express');

// Admin-side surveys CRUD. Restores the routes that previously lived inline in
// index.js (see index.js.bak lines 10234-10363) and were dropped during a
// modularization refactor. Plan-gate updated from the legacy 'grow' tier to
// 'flow' per DECISION-004 (Launch / Flow / Impact rename).
//
// Volunteer-side surveys live separately at /api/portal/surveys (portal.js).
module.exports = function createSurveysRouter({ pool, requireAuth, requirePlan, writeLimiter, generateId, logAudit }) {
  const router = express.Router();

  router.get('/', requireAuth, requirePlan('flow'), async (req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT s.*,
          (SELECT COUNT(*) FROM survey_responses r WHERE r.survey_id = s.id) AS response_count
         FROM surveys s WHERE s.org_id = $1 ORDER BY s.created_at DESC`,
        [req.orgId]
      );
      res.json({ success: true, data: rows.map(r => ({
        id: r.id, title: r.title, description: r.description, eventId: r.event_id,
        status: r.status, questions: r.questions ?? [],
        responseCount: parseInt(r.response_count, 10),
        createdAt: r.created_at, updatedAt: r.updated_at,
      })) });
    } catch (err) {
      console.error('GET /api/surveys error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch surveys' });
    }
  });

  router.post('/', requireAuth, requirePlan('flow'), writeLimiter, async (req, res) => {
    const { title, description = '', eventId = null } = req.body;
    if (!title?.trim()) return res.status(400).json({ success: false, error: 'title is required' });
    try {
      const id = `survey_${generateId()}`;
      const { rows } = await pool.query(
        `INSERT INTO surveys (id, org_id, title, description, event_id) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
        [id, req.orgId, title.trim(), description.trim(), eventId || null]
      );
      logAudit({ req, category: 'survey', verb: 'created', resource: title.trim() });
      res.status(201).json({ success: true, data: { ...rows[0], questions: [], responseCount: 0 } });
    } catch (err) {
      console.error('POST /api/surveys error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to create survey' });
    }
  });

  router.get('/:id', requireAuth, requirePlan('flow'), async (req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT s.*, (SELECT COUNT(*) FROM survey_responses r WHERE r.survey_id = s.id) AS response_count
         FROM surveys s WHERE s.id = $1 AND s.org_id = $2`,
        [req.params.id, req.orgId]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Survey not found' });
      const r = rows[0];
      res.json({ success: true, data: {
        id: r.id, title: r.title, description: r.description, eventId: r.event_id,
        status: r.status, questions: r.questions ?? [],
        responseCount: parseInt(r.response_count, 10),
        createdAt: r.created_at, updatedAt: r.updated_at,
      }});
    } catch (err) {
      console.error('GET /api/surveys/:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch survey' });
    }
  });

  router.put('/:id', requireAuth, requirePlan('flow'), writeLimiter, async (req, res) => {
    const { title, description, status, questions, eventId } = req.body;
    const VALID_STATUSES = ['draft', 'active', 'closed'];
    if (status && !VALID_STATUSES.includes(status)) {
      return res.status(400).json({ success: false, error: `status must be one of: ${VALID_STATUSES.join(', ')}` });
    }
    try {
      const sets = []; const params = []; let idx = 1;
      if (title !== undefined)       { sets.push(`title = $${idx++}`);       params.push(title.trim()); }
      if (description !== undefined) { sets.push(`description = $${idx++}`); params.push(description.trim()); }
      if (status !== undefined)      { sets.push(`status = $${idx++}`);      params.push(status); }
      if (questions !== undefined)   { sets.push(`questions = $${idx++}`);   params.push(JSON.stringify(questions)); }
      if (eventId !== undefined)     { sets.push(`event_id = $${idx++}`);    params.push(eventId || null); }
      if (!sets.length) return res.status(400).json({ success: false, error: 'Nothing to update' });
      sets.push(`updated_at = NOW()`);
      params.push(req.params.id, req.orgId);
      const { rows } = await pool.query(
        `UPDATE surveys SET ${sets.join(', ')} WHERE id = $${idx} AND org_id = $${idx + 1} RETURNING *`,
        params
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Survey not found' });
      res.json({ success: true, data: rows[0] });
    } catch (err) {
      console.error('PUT /api/surveys/:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to update survey' });
    }
  });

  router.delete('/:id', requireAuth, requirePlan('flow'), async (req, res) => {
    try {
      const { rows } = await pool.query(
        'DELETE FROM surveys WHERE id = $1 AND org_id = $2 RETURNING title',
        [req.params.id, req.orgId]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Survey not found' });
      logAudit({ req, category: 'survey', verb: 'deleted', resource: rows[0].title });
      res.json({ success: true });
    } catch (err) {
      console.error('DELETE /api/surveys/:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to delete survey' });
    }
  });

  router.get('/:id/responses', requireAuth, requirePlan('flow'), async (req, res) => {
    try {
      const { rows: survey } = await pool.query(
        'SELECT id, title, questions FROM surveys WHERE id = $1 AND org_id = $2',
        [req.params.id, req.orgId]
      );
      if (!survey.length) return res.status(404).json({ success: false, error: 'Survey not found' });
      const { rows } = await pool.query(
        `SELECT r.id, r.answers, r.submitted_at,
                v.first_name, v.last_name, v.email, v.avatar
         FROM survey_responses r
         LEFT JOIN volunteers v ON v.id = r.volunteer_id
         WHERE r.survey_id = $1
         ORDER BY r.submitted_at DESC`,
        [req.params.id]
      );
      res.json({ success: true, data: {
        survey: { id: survey[0].id, title: survey[0].title, questions: survey[0].questions ?? [] },
        responses: rows.map(r => ({
          id: r.id, answers: r.answers ?? {},
          submittedAt: r.submitted_at,
          volunteer: { name: `${r.first_name || ''} ${r.last_name || ''}`.trim(), email: r.email, avatar: r.avatar },
        })),
      }});
    } catch (err) {
      console.error('GET /api/surveys/:id/responses error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch responses' });
    }
  });

  return router;
};
