const express = require('express');
const crypto = require('crypto');
const { trackEvent } = require('../services/analyticsTracker');

module.exports = function createHoursRouter({
  pool,
  requireAuth,
  requirePlan,
  checkAndAwardMilestones,
  fireWebhooks,
  fireChatNotifications,
  fireQboBillSync,
}) {
  const router = express.Router();

  const HOURS_STATUSES = ['pending', 'confirmed', 'rejected'];

  // ===== HOURS LOG =====

  router.get('/', requireAuth, requirePlan('flow'), async (req, res) => {
    try {
      const { from, to, volunteer_id, event_id, status } = req.query;
      const conditions = ['h.org_id = $1'];
      const params = [req.orgId];
      let idx = 2;
      if (from)         { conditions.push(`h.date >= $${idx++}`); params.push(from); }
      if (to)           { conditions.push(`h.date <= $${idx++}`); params.push(to); }
      if (volunteer_id) { conditions.push(`h.volunteer_id = $${idx++}`); params.push(volunteer_id); }
      if (event_id)     { conditions.push(`h.event_id = $${idx++}`); params.push(event_id); }
      if (status)       { conditions.push(`h.status = $${idx++}`); params.push(status); }

      // Program filter — explicit param or auto-scope for program managers
      const programFilter = req.query.programId && typeof req.query.programId === 'string'
        ? req.query.programId
        : (req.user.managedProgramId || null);
      if (programFilter) {
        conditions.push(`(h.program_id = $${idx} OR e.program_id = $${idx})`);
        params.push(programFilter);
        idx++;
      }

      const { rows } = await pool.query(`
        SELECT h.*,
          v.first_name || ' ' || v.last_name AS volunteer_name,
          v.avatar AS volunteer_avatar,
          e.title AS event_name,
          e.category AS event_category,
          COALESCE(h.program_id, e.program_id) AS program_id,
          p.name AS program_name
        FROM volunteer_hours_log h
        JOIN volunteers v ON v.id = h.volunteer_id
        LEFT JOIN events e ON e.id = h.event_id
        LEFT JOIN programs p ON p.id = COALESCE(h.program_id, e.program_id)
        WHERE ${conditions.join(' AND ')}
        ORDER BY h.date DESC, h.created_at DESC
      `, params);
      res.json({ success: true, data: rows });
    } catch (err) {
      console.error('GET / error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch hours' });
    }
  });

  router.post('/', requireAuth, requirePlan('flow'), async (req, res) => {
    try {
      const { volunteer_id, event_id, date, hours_logged, check_in, check_out, status, notes } = req.body;
      if (!volunteer_id || !date || hours_logged === undefined || hours_logged === null) {
        return res.status(400).json({ success: false, error: 'volunteer_id, date, and hours_logged are required' });
      }
      const hoursVal = parseFloat(hours_logged);
      if (isNaN(hoursVal) || hoursVal <= 0) {
        return res.status(400).json({ success: false, error: 'hours_logged must be a positive number' });
      }
      if (status && !HOURS_STATUSES.includes(status)) {
        return res.status(400).json({ success: false, error: `status must be one of: ${HOURS_STATUSES.join(', ')}` });
      }
      const entryDate = new Date(date);
      const now = new Date();
      if (isNaN(entryDate.getTime())) {
        return res.status(400).json({ success: false, error: 'date must be a valid date' });
      }
      if (entryDate > now) {
        return res.status(400).json({ success: false, error: 'date cannot be in the future' });
      }
      const oneYearAgo = new Date(now);
      oneYearAgo.setFullYear(now.getFullYear() - 1);
      if (entryDate < oneYearAgo) {
        return res.status(400).json({ success: false, error: 'date cannot be more than 12 months in the past' });
      }
      const id = crypto.randomUUID();
      const { rows } = await pool.query(`
        INSERT INTO volunteer_hours_log (id, org_id, volunteer_id, event_id, date, hours_logged, check_in, check_out, status, notes)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
        RETURNING *
      `, [id, req.orgId, volunteer_id, event_id || null, date, hoursVal, check_in || '', check_out || '', status || 'confirmed', notes || '']);

      // Update volunteer aggregate
      await pool.query(
        'UPDATE volunteers SET hours_contributed = hours_contributed + $1 WHERE id = $2 AND org_id = $3',
        [hoursVal, volunteer_id, req.orgId]
      );
      trackEvent(pool, req.orgId, req.user.sub, 'hours_logged', { hours: hoursVal });
      // Non-blocking: milestone check and webhooks must not block the response
      setImmediate(() => checkAndAwardMilestones(pool, req.orgId, volunteer_id).catch(() => {}));
      if ((status || 'confirmed') === 'confirmed') {
        fireWebhooks(pool, req.orgId, 'hours.approved', rows[0]).catch(() => {});
        fireChatNotifications(pool, req.orgId, 'hours.approved', rows[0]).catch(() => {});
        fireQboBillSync(pool, req.orgId, rows[0]).catch(() => {});
      }
      res.json({ success: true, data: rows[0] });
    } catch (err) {
      console.error('POST / error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to log hours' });
    }
  });

  router.put('/:id', requireAuth, requirePlan('flow'), async (req, res) => {
    try {
      const { event_id, date, hours_logged, check_in, check_out, status, notes } = req.body;
      if (hours_logged !== undefined) {
        const hoursVal = parseFloat(hours_logged);
        if (isNaN(hoursVal) || hoursVal <= 0) {
          return res.status(400).json({ success: false, error: 'hours_logged must be a positive number' });
        }
      }
      if (status && !HOURS_STATUSES.includes(status)) {
        return res.status(400).json({ success: false, error: `status must be one of: ${HOURS_STATUSES.join(', ')}` });
      }
      const { rows: old } = await pool.query(
        'SELECT hours_logged, volunteer_id FROM volunteer_hours_log WHERE id = $1 AND org_id = $2',
        [req.params.id, req.orgId]
      );
      if (!old.length) return res.status(404).json({ success: false, error: 'Entry not found' });

      const hoursVal = hours_logged !== undefined ? parseFloat(hours_logged) : parseFloat(old[0].hours_logged);
      const diff = hoursVal - parseFloat(old[0].hours_logged);

      // Wrap both UPDATEs in a transaction — if the volunteer aggregate update fails,
      // the hours log update is rolled back, keeping totals consistent.
      const client = await pool.connect();
      let rows;
      try {
        await client.query('BEGIN');
        const result = await client.query(`
          UPDATE volunteer_hours_log SET
            event_id=$1, date=$2, hours_logged=$3, check_in=$4, check_out=$5, status=$6, notes=$7
          WHERE id=$8 AND org_id=$9 RETURNING *
        `, [event_id || null, date, hoursVal, check_in || '', check_out || '', status || 'confirmed', notes || '', req.params.id, req.orgId]);
        rows = result.rows;
        if (diff !== 0) {
          await client.query(
            'UPDATE volunteers SET hours_contributed = GREATEST(0, hours_contributed + $1) WHERE id = $2 AND org_id = $3',
            [diff, old[0].volunteer_id, req.orgId]
          );
        }
        await client.query('COMMIT');
      } catch (txErr) {
        await client.query('ROLLBACK');
        throw txErr;
      } finally {
        client.release();
      }

      if (diff !== 0) {
        setImmediate(() => checkAndAwardMilestones(pool, req.orgId, old[0].volunteer_id).catch(() => {}));
      }
      res.json({ success: true, data: rows[0] });
    } catch (err) {
      console.error('PUT /:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to update hours entry' });
    }
  });

  router.delete('/:id', requireAuth, requirePlan('flow'), async (req, res) => {
    try {
      const { rows } = await pool.query(
        'DELETE FROM volunteer_hours_log WHERE id = $1 AND org_id = $2 RETURNING volunteer_id, hours_logged',
        [req.params.id, req.orgId]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Entry not found' });
      await pool.query(
        'UPDATE volunteers SET hours_contributed = GREATEST(0, hours_contributed - $1) WHERE id = $2 AND org_id = $3',
        [parseFloat(rows[0].hours_logged), rows[0].volunteer_id, req.orgId]
      );
      res.json({ success: true });
    } catch (err) {
      console.error('DELETE /:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to delete hours entry' });
    }
  });

  // Grant report — aggregated hours summary for a date range
  router.get('/report', requireAuth, requirePlan('flow'), async (req, res) => {
    try {
      const { from, to } = req.query;
      const conditions = ['h.org_id = $1', "h.status = 'confirmed'"];
      const params = [req.orgId];
      let idx = 2;
      if (from) { conditions.push(`h.date >= $${idx++}`); params.push(from); }
      if (to)   { conditions.push(`h.date <= $${idx++}`); params.push(to); }
      const where = conditions.join(' AND ');

      const [summaryRes, byVolunteerRes, byCategoryRes, byProgramRes, orgRes] = await Promise.all([
        pool.query(`SELECT SUM(h.hours_logged) AS total_hours, COUNT(DISTINCT h.volunteer_id) AS unique_volunteers, COUNT(*) AS total_sessions FROM volunteer_hours_log h WHERE ${where}`, params),
        pool.query(`
          SELECT v.id, v.first_name || ' ' || v.last_name AS name, v.email, v.avatar,
            SUM(h.hours_logged) AS total_hours,
            COUNT(DISTINCT h.event_id) AS events_attended,
            json_agg(json_build_object('event', e.title, 'category', e.category, 'date', h.date, 'hours', h.hours_logged) ORDER BY h.date) AS sessions
          FROM volunteer_hours_log h
          JOIN volunteers v ON v.id = h.volunteer_id
          LEFT JOIN events e ON e.id = h.event_id
          WHERE ${where}
          GROUP BY v.id, v.first_name, v.last_name, v.email, v.avatar
          ORDER BY total_hours DESC
        `, params),
        pool.query(`
          SELECT COALESCE(e.category, 'Uncategorized') AS category,
            SUM(h.hours_logged) AS total_hours,
            COUNT(DISTINCT h.volunteer_id) AS volunteers
          FROM volunteer_hours_log h
          LEFT JOIN events e ON e.id = h.event_id
          WHERE ${where}
          GROUP BY COALESCE(e.category, 'Uncategorized')
          ORDER BY total_hours DESC
        `, params),
        pool.query(`
          SELECT COALESCE(p.name, 'No Program') AS program,
            p.color AS program_color,
            SUM(h.hours_logged) AS total_hours,
            COUNT(DISTINCT h.volunteer_id) AS volunteers,
            COUNT(DISTINCT COALESCE(h.event_id, '')) AS events
          FROM volunteer_hours_log h
          LEFT JOIN events e ON e.id = h.event_id
          LEFT JOIN programs p ON p.id = COALESCE(h.program_id, e.program_id)
          WHERE ${where}
          GROUP BY COALESCE(p.name, 'No Program'), p.color
          ORDER BY total_hours DESC
        `, params),
        pool.query('SELECT org_name, logo_url, logo_base64, address, org_email, phone, tax_id FROM org_settings WHERE id = $1', [req.orgId]),
      ]);

      res.json({
        org: orgRes.rows[0] || {},
        summary: summaryRes.rows[0],
        by_volunteer: byVolunteerRes.rows,
        by_category: byCategoryRes.rows,
        by_program: byProgramRes.rows,
        generated_at: new Date().toISOString(),
        date_range: { from: from || null, to: to || null },
      });
    } catch (err) {
      console.error('GET /report error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to generate report' });
    }
  });

  return router;
};
