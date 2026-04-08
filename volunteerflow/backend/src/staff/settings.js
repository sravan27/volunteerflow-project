'use strict';
const { requireStaffAuth } = require('./middleware');

function staffSettingsRouter(pool) {
  const router = require('express').Router();

  // GET / — return all system settings as a plain key->value object
  router.get('/', requireStaffAuth(pool), async (req, res) => {
    if (!req.staff.permissions.includes('feature_flags.manage')) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    try {
      const result = await pool.query('SELECT key, value FROM system_settings ORDER BY key');
      const data = {};
      for (const row of result.rows) {
        try { data[row.key] = JSON.parse(row.value); }
        catch { data[row.key] = row.value; }
      }
      res.json({ success: true, data });
    } catch (err) {
      console.error('[staff/settings] GET error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // PATCH /:key — update a single setting value (JSONB)
  router.patch('/:key', requireStaffAuth(pool), async (req, res) => {
    if (!req.staff.permissions.includes('feature_flags.manage')) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    try {
      const { key } = req.params;
      if (req.body.value === undefined) {
        return res.status(400).json({ error: 'value is required' });
      }
      const result = await pool.query(
        `INSERT INTO system_settings (key, value, updated_by, updated_at)
         VALUES ($3, $1::jsonb, $2, NOW())
         ON CONFLICT (key) DO UPDATE
         SET value = $1::jsonb, updated_by = $2, updated_at = NOW()
         RETURNING key`,
        [JSON.stringify(req.body.value), req.staff.staffId, key]
      );
      res.json({ success: true });
    } catch (err) {
      console.error('[staff/settings] PATCH error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // GET /api/staff/settings/alerts — { retention_days: 30 }
  router.get('/alerts', requireStaffAuth(pool), async (req, res) => {
    if (!req.staff.permissions.includes('alerts.view')) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    try {
      const { rows } = await pool.query(
        `SELECT value FROM system_settings WHERE key = 'alert_retention_days'`
      );
      const val = rows[0]?.value;
      const retention_days = (typeof val === 'number' ? val : parseInt(String(val ?? ''), 10)) || 30;
      res.json({ retention_days });
    } catch (err) {
      console.error('[staff/settings] GET /alerts error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // POST /api/staff/settings/alerts — { retention_days: N }
  router.post('/alerts', requireStaffAuth(pool), async (req, res) => {
    if (!req.staff.permissions.includes('alerts.manage')) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const days = parseInt(req.body.retention_days, 10);
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      return res.status(400).json({ error: 'retention_days must be an integer 1–365' });
    }
    try {
      await pool.query(
        `INSERT INTO system_settings (key, value, updated_by, updated_at)
         VALUES ('alert_retention_days', $1::jsonb, $2, NOW())
         ON CONFLICT (key) DO UPDATE
           SET value = $1::jsonb, updated_by = $2, updated_at = NOW()`,
        [String(days), req.staff.staffId]
      );
      res.json({ success: true, retention_days: days });
    } catch (err) {
      console.error('[staff/settings] POST /alerts error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return router;
}

module.exports = staffSettingsRouter;
