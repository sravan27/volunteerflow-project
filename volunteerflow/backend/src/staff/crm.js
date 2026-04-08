'use strict';

const express = require('express');
const { requireStaffAuth, requirePermission } = require('./middleware');
const { refreshOrgScore, refreshAllScores } = require('./crmScore');
const { computeAutoTags } = require('./crmAutoTags');

module.exports = function crmRouter(pool) {
  const router = express.Router();

  // ─── Score ───────────────────────────────────────────────────────────────

  router.post('/score/refresh-all', requireStaffAuth(pool), requirePermission('crm.view', pool), async (req, res) => {
    try {
      const count = await refreshAllScores(pool);
      res.json({ success: true, refreshed: count });
    } catch (err) {
      console.error('[staff/crm] refresh-all error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  router.post('/score/:orgId', requireStaffAuth(pool), requirePermission('crm.view', pool), async (req, res) => {
    try {
      const score = await refreshOrgScore(pool, req.params.orgId);
      res.json({ success: true, score });
    } catch (err) {
      console.error('[staff/crm] score refresh error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // ─── Org Tags ─────────────────────────────────────────────────────────────

  router.get('/:orgId/tags', requireStaffAuth(pool), requirePermission('crm.view', pool), async (req, res) => {
    try {
      const { orgId } = req.params;

      const [tagsRes, orgRes] = await Promise.all([
        pool.query(`
          SELECT t.id, t.name, t.color, a.assigned_at, a.assigned_by
          FROM org_tag_assignments a
          JOIN org_tags t ON t.id = a.tag_id
          WHERE a.org_id = $1
          ORDER BY a.assigned_at ASC
        `, [orgId]),
        pool.query(
          `SELECT status, trial_end_date, activity_score, last_login, paid_status FROM users WHERE id = $1`,
          [orgId]
        ),
      ]);

      if (!orgRes.rows[0]) return res.status(404).json({ error: 'Org not found' });

      const manualTags = tagsRes.rows.map(r => ({ ...r, auto: false }));
      const autoTags   = computeAutoTags(orgRes.rows[0]);

      res.json({ tags: [...autoTags, ...manualTags] });
    } catch (err) {
      console.error('[staff/crm] GET tags error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  router.post('/:orgId/tags', requireStaffAuth(pool), requirePermission('crm.manage', pool), async (req, res) => {
    try {
      const { orgId } = req.params;
      const { tagId } = req.body;
      if (!tagId) return res.status(400).json({ error: 'tagId is required' });

      await pool.query(
        `INSERT INTO org_tag_assignments (org_id, tag_id, assigned_by)
         VALUES ($1, $2, $3)
         ON CONFLICT (org_id, tag_id) DO NOTHING`,
        [orgId, tagId, req.staff.staffId]
      );
      res.status(201).json({ success: true });
    } catch (err) {
      console.error('[staff/crm] POST tag error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  router.delete('/:orgId/tags/:tagId', requireStaffAuth(pool), requirePermission('crm.manage', pool), async (req, res) => {
    try {
      const { orgId, tagId } = req.params;
      const { rowCount } = await pool.query(
        `DELETE FROM org_tag_assignments WHERE org_id = $1 AND tag_id = $2`,
        [orgId, tagId]
      );
      if (rowCount === 0) return res.status(404).json({ error: 'Assignment not found' });
      res.json({ success: true });
    } catch (err) {
      console.error('[staff/crm] DELETE tag error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // ─── Timeline ─────────────────────────────────────────────────────────────

  router.get('/:orgId/timeline', requireStaffAuth(pool), requirePermission('crm.view', pool), async (req, res) => {
    try {
      const { orgId } = req.params;
      const page  = Math.max(1, parseInt(req.query.page) || 1);
      const limit = Math.min(50, parseInt(req.query.limit) || 20);
      const type  = req.query.type || 'all';
      const offset = (page - 1) * limit;

      const { rows } = await pool.query(`
        WITH signup_evt AS (
          SELECT 'signup'::text           AS event_type,
                 'Organization signed up' AS title,
                 NULL::text               AS description,
                 'system'::text           AS actor_type,
                 NULL::text               AS actor_name,
                 NULL::jsonb              AS metadata,
                 created_at               AS ts
          FROM users WHERE id = $1
        ),
        staff_actions AS (
          SELECT 'staff_action'::text                              AS event_type,
                 COALESCE(action, category, 'staff action')        AS title,
                 NULL::text                                        AS description,
                 'staff'::text                                     AS actor_type,
                 staff_user_name                                   AS actor_name,
                 json_build_object('category', category, 'action', action, 'outcome', outcome)::jsonb AS metadata,
                 created_at                                        AS ts
          FROM staff_audit_logs
          WHERE target_org_id = $1
        ),
        tickets_evt AS (
          SELECT 'ticket'::text           AS event_type,
                 subject                  AS title,
                 ('Status: ' || status)   AS description,
                 'org'::text              AS actor_type,
                 NULL::text               AS actor_name,
                 json_build_object('status', status, 'priority', priority)::jsonb AS metadata,
                 created_at               AS ts
          FROM support_tickets WHERE org_id = $1
        ),
        volunteer_batches AS (
          SELECT 'org_activity'::text                          AS event_type,
                 (COUNT(*) || ' volunteer(s) added')::text    AS title,
                 NULL::text                                    AS description,
                 'org'::text                                   AS actor_type,
                 NULL::text                                    AS actor_name,
                 NULL::jsonb                                   AS metadata,
                 DATE_TRUNC('day', created_at)                 AS ts
          FROM volunteers WHERE org_id = $1
          GROUP BY DATE_TRUNC('day', created_at)
        ),
        event_batches AS (
          SELECT 'org_activity'::text                         AS event_type,
                 (COUNT(*) || ' event(s) created')::text     AS title,
                 NULL::text                                   AS description,
                 'org'::text                                  AS actor_type,
                 NULL::text                                   AS actor_name,
                 NULL::jsonb                                  AS metadata,
                 DATE_TRUNC('day', created_at)                AS ts
          FROM events WHERE org_id = $1
          GROUP BY DATE_TRUNC('day', created_at)
        ),
        combined AS (
          SELECT * FROM signup_evt
          UNION ALL SELECT * FROM staff_actions
          UNION ALL SELECT * FROM tickets_evt
          UNION ALL SELECT * FROM volunteer_batches
          UNION ALL SELECT * FROM event_batches
        )
        SELECT event_type, title, description, actor_type, actor_name, metadata, ts AS created_at,
               COUNT(*) OVER() AS total_count
        FROM combined
        WHERE $4 = 'all'
           OR ($4 = 'staff_action' AND event_type = 'staff_action')
           OR ($4 = 'org_activity' AND event_type = 'org_activity')
           OR ($4 = 'ticket'       AND event_type = 'ticket')
        ORDER BY ts DESC
        LIMIT $2 OFFSET $3
      `, [orgId, limit, offset, type]);

      const total = rows.length > 0 ? parseInt(rows[0].total_count, 10) : 0;
      const events = rows.map(({ total_count: _tc, ...rest }) => rest);

      res.json({ events, total, page, limit, pages: Math.ceil(total / limit) });
    } catch (err) {
      console.error('[staff/crm] GET timeline error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return router;
};
