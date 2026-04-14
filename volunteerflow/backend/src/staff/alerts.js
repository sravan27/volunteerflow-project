'use strict';

const { requireStaffAuth, requirePermission } = require('./middleware');

const ALERT_TYPES = ['new_signup', 'trial_ending', 'payment_received', 'inactive', 'stuck_onboarding', 'negative_feedback', 'impact_signup', 'impact_trial_ending'];
const ALERT_LABELS = {
  new_signup:           'New Signups',
  trial_ending:         'Trial Ending Soon',
  payment_received:     'Payment Received',
  inactive:             'Inactive Orgs',
  stuck_onboarding:     'Stuck in Onboarding',
  negative_feedback:    'Negative Feedback',
  impact_signup:        'Impact Plan Signups',
  impact_trial_ending:  'Impact Trial Ending',
};

module.exports = function createAlertsRouter(pool) {
  const router = require('express').Router();
  const auth      = requireStaffAuth(pool);
  const canView   = requirePermission('alerts.view', pool);
  const canManage = requirePermission('alerts.manage', pool);

  // GET /api/staff/alerts — list alerts grouped by type
  // Query: ?unread=true  ?type=<type>  ?page=1  ?limit=50
  router.get('/', auth, canView, async (req, res) => {
    try {
      const page  = Math.max(1, parseInt(req.query.page  || '1',  10));
      const limit = Math.min(200, Math.max(1, parseInt(req.query.limit || '50', 10)));
      const offset = (page - 1) * limit;

      const conditions = [];
      const params     = [];

      if (req.query.unread === 'true') {
        conditions.push('read_at IS NULL');
      }
      if (req.query.type && ALERT_TYPES.includes(req.query.type)) {
        params.push(req.query.type);
        conditions.push(`type = $${params.length}`);
      }

      const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
      params.push(limit, offset);
      const { rows: alerts } = await pool.query(
        `SELECT id, type, org_id, org_name, message, metadata, created_at, read_at, read_by
         FROM staff_alerts
         ${where}
         ORDER BY created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params
      );

      const grouped = {};
      for (const type of ALERT_TYPES) {
        const typeAlerts = alerts.filter(a => a.type === type);
        grouped[type] = {
          label:  ALERT_LABELS[type],
          unread: typeAlerts.filter(a => !a.read_at).length,
          alerts: typeAlerts,
        };
      }
      const total_unread = alerts.filter(a => !a.read_at).length;

      res.json({ grouped, total_unread });
    } catch (err) {
      console.error('[staff/alerts] GET / error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // GET /api/staff/alerts/count — { unread: N }
  // Must be before /:id to avoid Express matching 'count' as id param
  router.get('/count', auth, canView, async (req, res) => {
    try {
      const { rows } = await pool.query(
        'SELECT COUNT(*)::int AS cnt FROM staff_alerts WHERE read_at IS NULL'
      );
      res.json({ unread: rows[0].cnt });
    } catch (err) {
      console.error('[staff/alerts] GET /count error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // POST /api/staff/alerts/read-all — mark all (optionally of a type) as read
  // Must be before /:id to avoid Express matching 'read-all' as id param
  router.post('/read-all', auth, canManage, async (req, res) => {
    try {
      const { type } = req.body;
      const params = [req.staff.staffId];
      let sql = `UPDATE staff_alerts SET read_at = NOW(), read_by = $1 WHERE read_at IS NULL`;
      if (type && ALERT_TYPES.includes(type)) {
        params.push(type);
        sql += ` AND type = $${params.length}`;
      }
      await pool.query(sql, params);
      res.json({ success: true });
    } catch (err) {
      console.error('[staff/alerts] POST /read-all error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // POST /api/staff/alerts/:id/read — mark single alert as read
  router.post('/:id/read', auth, canManage, async (req, res) => {
    try {
      const { rows } = await pool.query(
        `UPDATE staff_alerts SET read_at = NOW(), read_by = $1
         WHERE id = $2 AND read_at IS NULL
         RETURNING id`,
        [req.staff.staffId, req.params.id]
      );
      if (!rows.length) return res.status(404).json({ error: 'Alert not found or already read' });
      res.json({ success: true });
    } catch (err) {
      console.error('[staff/alerts] POST /:id/read error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // DELETE /api/staff/alerts/:id
  router.delete('/:id', auth, canManage, async (req, res) => {
    try {
      const { rows } = await pool.query(
        'DELETE FROM staff_alerts WHERE id = $1 RETURNING id',
        [req.params.id]
      );
      if (!rows.length) return res.status(404).json({ error: 'Alert not found' });
      res.json({ success: true });
    } catch (err) {
      console.error('[staff/alerts] DELETE /:id error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return router;
};
