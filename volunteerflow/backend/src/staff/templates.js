'use strict';
const { requireStaffAuth } = require('./middleware');

function staffTemplatesRouter(pool) {
  const router = require('express').Router();

  // GET /api/staff/email-templates?category=onboarding
  router.get('/', requireStaffAuth(pool), async (req, res) => {
    const { category } = req.query;
    try {
      let query  = `SELECT id, name, category, subject, body_html, variables, last_modified, last_modified_by
                    FROM email_templates`;
      const params = [];
      if (category && ['onboarding','feedback','testimonial'].includes(category)) {
        query += ` WHERE category = $1`;
        params.push(category);
      }
      query += ` ORDER BY category ASC, last_modified ASC`;
      const { rows } = await pool.query(query, params);
      res.json({ success: true, data: rows });
    } catch (err) {
      console.error('[staff/templates] GET error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // PUT /api/staff/email-templates/:id
  router.put('/:id', requireStaffAuth(pool), async (req, res) => {
    const { subject, bodyHtml } = req.body;
    if (!subject || typeof subject !== 'string' || !subject.trim()) {
      return res.status(400).json({ error: 'subject is required' });
    }
    if (bodyHtml !== undefined && typeof bodyHtml !== 'string') {
      return res.status(400).json({ error: 'bodyHtml must be a string' });
    }
    try {
      const { rows, rowCount } = await pool.query(
        `UPDATE email_templates
         SET subject          = $1,
             body_html        = COALESCE($2, body_html),
             last_modified    = NOW(),
             last_modified_by = $3
         WHERE id = $4
         RETURNING id, name, category, subject, body_html, last_modified, last_modified_by`,
        [
          subject.trim(),
          bodyHtml !== undefined ? bodyHtml : null,
          req.staffUser?.name || 'staff',
          req.params.id,
        ],
      );
      if (!rowCount) return res.status(404).json({ error: 'Template not found' });
      res.json({ success: true, data: rows[0] });
    } catch (err) {
      console.error('[staff/templates] PUT error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return router;
}

module.exports = staffTemplatesRouter;
