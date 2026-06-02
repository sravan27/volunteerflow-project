'use strict';
/**
 * Saved Reports routes: persist + retrieve frozen snapshots of report runs.
 * Mounted at /api in index.js (handles /api/saved-reports/*).
 *
 * Each row is one report run from the Reports page. `kind` selects the renderer
 * (grant|impact|programs|yearend|custom); `snapshot` holds the full rendered
 * payload so re-viewing never re-queries.
 */
const express = require('express');
const crypto  = require('crypto');

const KINDS = ['grant', 'impact', 'programs', 'yearend', 'custom'];
const TITLE_MAX = 200;

module.exports = function createSavedReportsRouter({ pool, requireAuth }) {
  const router = express.Router();

  // GET /api/saved-reports?kind=<kind> — list metadata only (no snapshot blob)
  router.get('/saved-reports', requireAuth, async (req, res) => {
    try {
      const { kind } = req.query;
      const params = [req.orgId];
      let where = 'org_id = $1';
      if (kind) {
        if (!KINDS.includes(kind)) return res.status(400).json({ error: 'Invalid kind' });
        params.push(kind);
        where += ` AND kind = $2`;
      }
      const { rows } = await pool.query(
        `SELECT id, kind, title, params, created_by, created_at
           FROM saved_reports
          WHERE ${where}
          ORDER BY created_at DESC
          LIMIT 500`,
        params
      );
      res.json({ data: rows });
    } catch (err) {
      console.error('GET /api/saved-reports error:', err.message);
      res.status(500).json({ error: 'Failed to fetch saved reports' });
    }
  });

  // GET /api/saved-reports/:id — full row incl. snapshot
  router.get('/saved-reports/:id', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT * FROM saved_reports WHERE id = $1 AND org_id = $2`,
        [req.params.id, req.orgId]
      );
      if (!rows.length) return res.status(404).json({ error: 'Saved report not found' });
      res.json({ data: rows[0] });
    } catch (err) {
      console.error('GET /api/saved-reports/:id error:', err.message);
      res.status(500).json({ error: 'Failed to fetch saved report' });
    }
  });

  // POST /api/saved-reports — save one run { kind, title, params, snapshot }
  router.post('/saved-reports', requireAuth, async (req, res) => {
    try {
      const { kind, title, params, snapshot } = req.body || {};
      if (!KINDS.includes(kind)) return res.status(400).json({ error: 'Invalid kind' });

      const id = crypto.randomUUID();
      const safeTitle = String(title || 'Report').slice(0, TITLE_MAX);
      const { rows } = await pool.query(
        `INSERT INTO saved_reports (id, org_id, kind, title, params, snapshot, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id, kind, title, params, created_by, created_at`,
        [
          id, req.orgId, kind, safeTitle,
          JSON.stringify(params || {}),
          JSON.stringify(snapshot || {}),
          req.user?.sub || null,
        ]
      );
      res.status(201).json({ data: rows[0] });
    } catch (err) {
      console.error('POST /api/saved-reports error:', err.message);
      res.status(500).json({ error: 'Failed to save report' });
    }
  });

  // DELETE /api/saved-reports/:id
  router.delete('/saved-reports/:id', requireAuth, async (req, res) => {
    try {
      const { rowCount } = await pool.query(
        'DELETE FROM saved_reports WHERE id = $1 AND org_id = $2',
        [req.params.id, req.orgId]
      );
      if (!rowCount) return res.status(404).json({ error: 'Saved report not found' });
      res.json({ success: true });
    } catch (err) {
      console.error('DELETE /api/saved-reports/:id error:', err.message);
      res.status(500).json({ error: 'Failed to delete saved report' });
    }
  });

  return router;
};
