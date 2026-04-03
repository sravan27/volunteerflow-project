'use strict';
/**
 * Reports routes: custom report builder, report schedules CRUD.
 * Mounted at /api in index.js (handles /api/reports/* and /api/report-schedules/*).
 */
const express = require('express');
const crypto  = require('crypto');

module.exports = function createReportsRouter({ pool, requireAuth, parseIntParam }) {
  const router = express.Router();

  // GET /api/reports/custom — flexible query across sessions, volunteers, events, categories
  router.get('/reports/custom', requireAuth, async (req, res) => {
    try {
      const { type = 'session', from, to, status, category, min_hours } = req.query;
      const allowedTypes = ['session', 'volunteer', 'event', 'category'];
      if (!allowedTypes.includes(type)) return res.status(400).json({ success: false, error: 'Invalid type' });

      const conditions = ['h.org_id = $1'];
      const params = [req.orgId];
      let idx = 2;

      if (from)     { conditions.push(`h.date >= $${idx++}`);                                  params.push(from); }
      if (to)       { conditions.push(`h.date <= $${idx++}`);                                  params.push(to); }
      if (status && status !== 'all') { conditions.push(`h.status = $${idx++}`);               params.push(status); }
      if (category) { conditions.push(`COALESCE(e.category,'Uncategorized') ILIKE $${idx++}`); params.push(`%${category}%`); }

      const where = conditions.join(' AND ');
      let rows;

      if (type === 'session') {
        const r = await pool.query(`
          SELECT
            v.first_name || ' ' || v.last_name             AS volunteer_name,
            v.email                                         AS volunteer_email,
            v.phone                                         AS volunteer_phone,
            COALESCE(e.title, '(no event)')                 AS event_name,
            COALESCE(e.category, 'Uncategorized')           AS category,
            COALESCE(e.location, '')                        AS event_location,
            h.date::text                                    AS date,
            h.hours_logged                                  AS hours,
            h.status,
            COALESCE(h.notes, '')                           AS notes,
            h.check_in::text                                AS check_in,
            h.check_out::text                               AS check_out
          FROM volunteer_hours_log h
          JOIN volunteers v ON v.id = h.volunteer_id
          LEFT JOIN events e ON e.id = h.event_id
          WHERE ${where}
          ORDER BY h.date DESC, v.first_name
          LIMIT 5000
        `, params);
        rows = r.rows;

      } else if (type === 'volunteer') {
        const minH = parseFloat(min_hours) || 0;
        const r = await pool.query(`
          SELECT
            v.first_name || ' ' || v.last_name             AS volunteer_name,
            v.email                                         AS volunteer_email,
            v.phone                                         AS volunteer_phone,
            ROUND(SUM(h.hours_logged)::numeric, 2)          AS total_hours,
            COUNT(h.id)::int                                AS session_count,
            COUNT(DISTINCT h.event_id)::int                 AS event_count,
            MIN(h.date)::text                               AS first_session,
            MAX(h.date)::text                               AS last_session
          FROM volunteer_hours_log h
          JOIN volunteers v ON v.id = h.volunteer_id
          LEFT JOIN events e ON e.id = h.event_id
          WHERE ${where}
          GROUP BY v.id, v.first_name, v.last_name, v.email, v.phone
          HAVING SUM(h.hours_logged) >= $${idx}
          ORDER BY total_hours DESC
          LIMIT 5000
        `, [...params, minH]);
        rows = r.rows;

      } else if (type === 'event') {
        const r = await pool.query(`
          SELECT
            COALESCE(e.title, '(no event)')                 AS event_name,
            COALESCE(e.category, 'Uncategorized')           AS category,
            COALESCE(e.location, '')                        AS event_location,
            MIN(h.date)::text                               AS date,
            ROUND(SUM(h.hours_logged)::numeric, 2)          AS total_hours,
            COUNT(DISTINCT h.volunteer_id)::int             AS volunteer_count,
            COUNT(h.id)::int                                AS session_count
          FROM volunteer_hours_log h
          LEFT JOIN events e ON e.id = h.event_id
          WHERE ${where}
          GROUP BY e.id, e.title, e.category, e.location
          ORDER BY total_hours DESC
          LIMIT 2000
        `, params);
        rows = r.rows;

      } else {
        // category
        const r = await pool.query(`
          SELECT
            COALESCE(e.category, 'Uncategorized')           AS category,
            ROUND(SUM(h.hours_logged)::numeric, 2)          AS total_hours,
            COUNT(DISTINCT h.volunteer_id)::int             AS volunteer_count,
            COUNT(DISTINCT h.event_id)::int                 AS event_count,
            COUNT(h.id)::int                                AS session_count
          FROM volunteer_hours_log h
          LEFT JOIN events e ON e.id = h.event_id
          WHERE ${where}
          GROUP BY COALESCE(e.category, 'Uncategorized')
          ORDER BY total_hours DESC
        `, params);
        rows = r.rows;
      }

      res.json({
        rows: rows || [],
        meta: {
          count: (rows || []).length,
          generated_at: new Date().toISOString(),
          date_range: { from: from || null, to: to || null },
          type,
        },
      });
    } catch (err) {
      console.error('GET /api/reports/custom error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to generate report' });
    }
  });

  // GET /api/reports/custom/csv — streaming CSV download (no row cap)
  router.get('/reports/custom/csv', requireAuth, async (req, res) => {
    const { type = 'session', from, to, status, category, min_hours } = req.query;
    const allowedTypes = ['session', 'volunteer', 'event', 'category'];
    if (!allowedTypes.includes(type)) return res.status(400).json({ success: false, error: 'Invalid type' });

    const conditions = ['h.org_id = $1'];
    const params = [req.orgId];
    let idx = 2;
    if (from)     { conditions.push(`h.date >= $${idx++}`);                                  params.push(from); }
    if (to)       { conditions.push(`h.date <= $${idx++}`);                                  params.push(to); }
    if (status && status !== 'all') { conditions.push(`h.status = $${idx++}`);               params.push(status); }
    if (category) { conditions.push(`COALESCE(e.category,'Uncategorized') ILIKE $${idx++}`); params.push(`%${category}%`); }
    const where = conditions.join(' AND ');

    const queries = {
      session:   `SELECT v.first_name||' '||v.last_name AS volunteer_name,v.email AS volunteer_email,v.phone AS volunteer_phone,COALESCE(e.title,'(no event)') AS event_name,COALESCE(e.category,'Uncategorized') AS category,COALESCE(e.location,'') AS event_location,h.date::text AS date,h.hours_logged AS hours,h.status,COALESCE(h.notes,'') AS notes,h.check_in::text AS check_in,h.check_out::text AS check_out FROM volunteer_hours_log h JOIN volunteers v ON v.id=h.volunteer_id LEFT JOIN events e ON e.id=h.event_id WHERE ${where} ORDER BY h.date DESC,v.first_name`,
      volunteer: `SELECT v.first_name||' '||v.last_name AS volunteer_name,v.email,COALESCE(SUM(h.hours_logged),0) AS total_hours,COUNT(DISTINCT h.event_id)::int AS event_count,COUNT(h.id)::int AS session_count FROM volunteer_hours_log h JOIN volunteers v ON v.id=h.volunteer_id LEFT JOIN events e ON e.id=h.event_id WHERE ${where} GROUP BY v.id,v.first_name,v.last_name,v.email HAVING COALESCE(SUM(h.hours_logged),0)>=${parseFloat(min_hours)||0} ORDER BY total_hours DESC`,
      event:     `SELECT COALESCE(e.title,'(no event)') AS event_name,COALESCE(e.category,'Uncategorized') AS category,COALESCE(e.location,'') AS location,h.date::text AS date,COALESCE(SUM(h.hours_logged),0) AS total_hours,COUNT(DISTINCT h.volunteer_id)::int AS volunteer_count FROM volunteer_hours_log h LEFT JOIN events e ON e.id=h.event_id WHERE ${where} GROUP BY e.id,e.title,e.category,e.location,h.date ORDER BY h.date DESC`,
      category:  `SELECT COALESCE(e.category,'Uncategorized') AS category,COALESCE(SUM(h.hours_logged),0) AS total_hours,COUNT(DISTINCT h.volunteer_id)::int AS volunteer_count,COUNT(DISTINCT h.event_id)::int AS event_count,COUNT(h.id)::int AS session_count FROM volunteer_hours_log h LEFT JOIN events e ON e.id=h.event_id WHERE ${where} GROUP BY COALESCE(e.category,'Uncategorized') ORDER BY total_hours DESC`,
    };

    const escCsv = (v) => {
      if (v == null) return '';
      const s = String(v);
      return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s;
    };

    const client = await pool.connect();
    try {
      const result = await client.query(queries[type], params);
      if (!result.rows.length) { res.setHeader('Content-Type', 'text/csv'); res.end(''); client.release(); return; }
      const columns = Object.keys(result.rows[0]);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="report-${type}-${new Date().toISOString().slice(0,10)}.csv"`);
      res.write(columns.map(escCsv).join(',') + '\n');
      for (const row of result.rows) {
        res.write(columns.map(c => escCsv(row[c])).join(',') + '\n');
      }
      res.end();
    } catch (err) {
      console.error('GET /api/reports/custom/csv error:', err.message);
      if (!res.headersSent) res.status(500).json({ success: false, error: 'Failed to generate CSV' });
    } finally {
      client.release();
    }
  });

  // ── Report Schedules CRUD ─────────────────────────────────────────────────

  // GET /api/report-schedules
  router.get('/report-schedules', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT * FROM report_schedules WHERE org_id = $1 ORDER BY created_at`,
        [req.orgId]
      );
      res.json({ data: rows });
    } catch (err) {
      console.error('GET /api/report-schedules error:', err.message);
      res.status(500).json({ error: 'Failed to fetch schedules' });
    }
  });

  // POST /api/report-schedules
  router.post('/report-schedules', requireAuth, async (req, res) => {
    try {
      const { name, frequency, day_of_week, day_of_month, hour, report_type, fields, filters, recipients, enabled } = req.body;
      const id = crypto.randomUUID();
      const { rows } = await pool.query(
        `INSERT INTO report_schedules
           (id, org_id, name, frequency, day_of_week, day_of_month, hour, report_type, fields, filters, recipients, enabled)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         RETURNING *`,
        [
          id, req.orgId,
          name || 'Scheduled Report',
          frequency || 'weekly',
          day_of_week ?? 1,
          day_of_month ?? 1,
          hour ?? 8,
          report_type || 'session',
          fields || [],
          JSON.stringify(filters || {}),
          recipients || [],
          enabled !== false,
        ]
      );
      res.status(201).json({ data: rows[0] });
    } catch (err) {
      console.error('POST /api/report-schedules error:', err.message);
      res.status(500).json({ error: 'Failed to create schedule' });
    }
  });

  // PATCH /api/report-schedules/:id
  router.patch('/report-schedules/:id', requireAuth, async (req, res) => {
    try {
      const { name, frequency, day_of_week, day_of_month, hour, report_type, fields, filters, recipients, enabled } = req.body;
      const { rows } = await pool.query(
        `UPDATE report_schedules SET
           name         = COALESCE($1,  name),
           frequency    = COALESCE($2,  frequency),
           day_of_week  = COALESCE($3,  day_of_week),
           day_of_month = COALESCE($4,  day_of_month),
           hour         = COALESCE($5,  hour),
           report_type  = COALESCE($6,  report_type),
           fields       = COALESCE($7,  fields),
           filters      = COALESCE($8,  filters),
           recipients   = COALESCE($9,  recipients),
           enabled      = COALESCE($10, enabled),
           updated_at   = NOW()
         WHERE id = $11 AND org_id = $12
         RETURNING *`,
        [
          name, frequency, day_of_week, day_of_month, hour,
          report_type, fields,
          filters !== undefined ? JSON.stringify(filters) : null,
          recipients, enabled,
          req.params.id, req.orgId,
        ]
      );
      if (!rows.length) return res.status(404).json({ error: 'Schedule not found' });
      res.json({ data: rows[0] });
    } catch (err) {
      console.error('PATCH /api/report-schedules/:id error:', err.message);
      res.status(500).json({ error: 'Failed to update schedule' });
    }
  });

  // DELETE /api/report-schedules/:id
  router.delete('/report-schedules/:id', requireAuth, async (req, res) => {
    try {
      const { rowCount } = await pool.query(
        'DELETE FROM report_schedules WHERE id = $1 AND org_id = $2',
        [req.params.id, req.orgId]
      );
      if (!rowCount) return res.status(404).json({ success: false, error: 'Schedule not found' });
      res.json({ success: true });
    } catch (err) {
      console.error('DELETE /api/report-schedules/:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to delete schedule' });
    }
  });

  return router;
};
