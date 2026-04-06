'use strict';

/**
 * AI Scheduling Routes
 *
 * Mounted at /api/scheduling by index.js:
 *   app.use('/api/scheduling', createSchedulingRouter({ pool, requireAuth, requirePlan, sendEmail, buildFrom }))
 */

const { Router } = require('express');
const {
  generateSuggestions,
  saveSuggestions,
  acceptSuggestion,
  rejectSuggestion,
  getSuggestions,
  getSchedulingStats,
} = require('../services/schedulingEngine');

function createSchedulingRouter({ pool, requireAuth, requirePlan, requireOrgContext, sendEmail, buildFrom }) {
  const router = Router();

  // Verify :orgId params (if any) match the authenticated org — defense in depth
  router.use(requireAuth, requireOrgContext);

  // ── GET /api/scheduling/stats ─────────────────────────────────────────────
  // Overview: fill rate + suggestion counts for all upcoming events (all plans)
  router.get('/stats', requireAuth, requirePlan('discover'), async (req, res) => {
    try {
      const stats = await getSchedulingStats(pool, req.orgId);
      res.json({ success: true, data: stats });
    } catch (err) {
      console.error('[Scheduling] GET /stats error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to load scheduling stats' });
    }
  });

  // ── GET /api/scheduling/:eventId/suggestions ──────────────────────────────
  // Load stored suggestions for an event (all plans can view)
  router.get('/:eventId/suggestions', requireAuth, requirePlan('discover'), async (req, res) => {
    try {
      const suggestions = await getSuggestions(pool, req.orgId, req.params.eventId);
      res.json({ success: true, data: suggestions });
    } catch (err) {
      console.error('[Scheduling] GET suggestions error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to load suggestions' });
    }
  });

  // ── POST /api/scheduling/:eventId/generate ────────────────────────────────
  // Trigger AI suggestion generation — gated on monthly quota per plan
  router.post('/:eventId/generate', requireAuth, requirePlan('grow'), async (req, res) => {
    try {
      // Enforce monthly AI scheduling quota
      const { rows: planRows } = await pool.query('SELECT plan FROM users WHERE id = $1', [req.user.sub]);
      const plan = planRows[0]?.plan ?? 'grow';
      const MONTHLY_LIMITS = { discover: 0, grow: 50, enterprise: Infinity };
      const monthlyLimit = MONTHLY_LIMITS[plan] ?? 50;

      if (monthlyLimit === 0) {
        return res.status(403).json({
          success: false,
          error: 'AI scheduling is not available on your plan. Upgrade to Grow to get 50 AI suggestions per month.',
          code: 'AI_SCHEDULING_NOT_AVAILABLE',
        });
      }

      if (isFinite(monthlyLimit)) {
        const firstOfMonth = new Date();
        firstOfMonth.setDate(1); firstOfMonth.setHours(0, 0, 0, 0);
        const { rows: usageRows } = await pool.query(
          `SELECT COUNT(*) FROM ai_schedule_suggestions
           WHERE org_id = $1 AND created_at >= $2`,
          [req.orgId, firstOfMonth.toISOString()],
        );
        const used = Number(usageRows[0].count);
        if (used >= monthlyLimit) {
          return res.status(429).json({
            success: false,
            error: `You've used all ${monthlyLimit} AI scheduling suggestions for this month. Upgrade to Enterprise for unlimited.`,
            code: 'AI_SCHEDULING_QUOTA_EXCEEDED',
            limit: monthlyLimit, used,
          });
        }
      }

      const { maxPerShift = 5, useAI = true } = req.body;

      const suggestions = await generateSuggestions(
        pool, req.orgId, req.params.eventId,
        { maxPerShift: Math.min(parseInt(maxPerShift, 10) || 5, 10), useAI, userId: req.user.id },
      );

      const saved = await saveSuggestions(pool, req.orgId, suggestions);
      res.json({ success: true, data: saved, count: saved.length });
    } catch (err) {
      console.error('[Scheduling] POST /generate error:', err.message);
      res.status(500).json({ success: false, error: err.message || 'Failed to generate suggestions' });
    }
  });

  // ── POST /api/scheduling/suggestions/:id/accept ───────────────────────────
  // Accept a suggestion → creates/updates application to APPROVED + notifies volunteer
  router.post('/suggestions/:id/accept', requireAuth, requirePlan('grow'), async (req, res) => {
    try {
      await acceptSuggestion(pool, req.orgId, req.params.id, req.user.id);

      // Optionally notify the volunteer
      const { notify = true } = req.body;
      if (notify) {
        const { rows: [sug] } = await pool.query(
          `SELECT s.*, v.email, v.first_name || ' ' || v.last_name AS vol_name,
                  e.title AS event_title,
                  sh_info.shift_date, sh_info.shift_start, sh_info.shift_name
           FROM ai_schedule_suggestions s
           JOIN volunteers v ON v.id = s.volunteer_id
           JOIN events e     ON e.id = s.event_id
           -- Single LATERAL unnest instead of three correlated subqueries
           LEFT JOIN LATERAL (
             SELECT sh->>'date'      AS shift_date,
                    sh->>'startTime' AS shift_start,
                    sh->>'name'      AS shift_name
             FROM jsonb_array_elements(COALESCE(e.shifts,'[]'::jsonb)) sh
             WHERE sh->>'id' = s.shift_id
             LIMIT 1
           ) sh_info ON true
           WHERE s.id = $1 AND s.org_id = $2`,
          [req.params.id, req.orgId],
        );

        if (sug?.email) {
          const { rows: [settings] } = await pool.query(
            `SELECT * FROM org_settings WHERE org_id = $1`, [req.orgId],
          );
          const from = buildFrom(settings);
          const subject = `You've been assigned to ${sug.event_title}`;
          const body = [
            `Hi ${sug.vol_name},`,
            '',
            `You have been assigned to the following shift:`,
            `  Event:  ${sug.event_title}`,
            `  Shift:  ${sug.shift_name || ''}`,
            `  Date:   ${sug.shift_date || ''}`,
            `  Time:   ${sug.shift_start || ''}`,
            '',
            'Please log in to confirm your attendance.',
          ].join('\n');
          await sendEmail(sug.email, subject, body, from).catch(() => {});
        }
      }

      res.json({ success: true });
    } catch (err) {
      console.error('[Scheduling] POST accept error:', err.message);
      res.status(500).json({ success: false, error: err.message || 'Failed to accept suggestion' });
    }
  });

  // ── POST /api/scheduling/suggestions/:id/reject ───────────────────────────
  router.post('/suggestions/:id/reject', requireAuth, requirePlan('grow'), async (req, res) => {
    try {
      const { feedback } = req.body;
      await rejectSuggestion(pool, req.orgId, req.params.id, req.user.id, feedback || null);
      res.json({ success: true });
    } catch (err) {
      console.error('[Scheduling] POST reject error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to reject suggestion' });
    }
  });

  // ── POST /api/scheduling/suggestions/:id/invite ──────────────────────────
  // Invite (not assign) — emails the volunteer asking if they'd like to sign up
  router.post('/suggestions/:id/invite', requireAuth, requirePlan('grow'), async (req, res) => {
    try {
      const { rows: [sug] } = await pool.query(
        `SELECT s.*, v.email, v.first_name || ' ' || v.last_name AS vol_name,
                e.title AS event_title,
                sh_info.shift_date, sh_info.shift_start, sh_info.shift_name
         FROM ai_schedule_suggestions s
         JOIN volunteers v ON v.id = s.volunteer_id
         JOIN events e     ON e.id = s.event_id
         LEFT JOIN LATERAL (
           SELECT sh->>'date'      AS shift_date,
                  sh->>'startTime' AS shift_start,
                  sh->>'name'      AS shift_name
           FROM jsonb_array_elements(COALESCE(e.shifts,'[]'::jsonb)) sh
           WHERE sh->>'id' = s.shift_id
           LIMIT 1
         ) sh_info ON true
         WHERE s.id = $1 AND s.org_id = $2`,
        [req.params.id, req.orgId],
      );

      if (!sug) return res.status(404).json({ success: false, error: 'Suggestion not found' });
      if (sug.status === 'accepted') return res.status(400).json({ success: false, error: 'Volunteer already assigned' });

      // Mark as invited
      await pool.query(
        `UPDATE ai_schedule_suggestions SET status='invited', acted_on_at=NOW(), acted_on_by=$1 WHERE id=$2 AND org_id=$3`,
        [req.user.id, req.params.id, req.orgId],
      );

      // Send invitation email
      if (sug.email) {
        const { rows: [settings] } = await pool.query(
          `SELECT * FROM org_settings WHERE org_id = $1`, [req.orgId],
        );
        const from = buildFrom(settings);
        const subject = `You're invited to volunteer at ${sug.event_title}`;
        const body = [
          `Hi ${sug.vol_name},`,
          '',
          `You've been personally invited to volunteer at the following event:`,
          `  Event:  ${sug.event_title}`,
          sug.shift_name  ? `  Shift:  ${sug.shift_name}`  : '',
          sug.shift_date  ? `  Date:   ${sug.shift_date}`  : '',
          sug.shift_start ? `  Time:   ${sug.shift_start}` : '',
          '',
          'Please log in to your volunteer portal to confirm your spot.',
          '',
          "If you're unable to attend, no action is needed — we'll follow up shortly.",
        ].filter(Boolean).join('\n');
        await sendEmail(sug.email, subject, body, from).catch(() => {});
      }

      res.json({ success: true });
    } catch (err) {
      console.error('[Scheduling] POST invite error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to send invitation' });
    }
  });

  // ── POST /api/scheduling/suggestions/:id/feedback ─────────────────────────
  router.post('/suggestions/:id/feedback', requireAuth, requirePlan('grow'), async (req, res) => {
    try {
      const { feedback } = req.body;
      if (!feedback?.trim()) return res.status(400).json({ success: false, error: 'feedback required' });

      await pool.query(
        `INSERT INTO ai_schedule_feedback (org_id, suggestion_id, feedback, submitted_by)
         VALUES ($1,$2,$3,$4)`,
        [req.orgId, req.params.id, feedback.trim(), req.user.id],
      );
      res.json({ success: true });
    } catch (err) {
      console.error('[Scheduling] POST feedback error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to save feedback' });
    }
  });

  // ── POST /api/scheduling/:eventId/assign ──────────────────────────────────
  // Manual assignment: admin directly assigns a volunteer to a shift
  router.post('/:eventId/assign', requireAuth, requirePlan('discover'), async (req, res) => {
    try {
      const { shiftId, volunteerId, notify = true } = req.body;
      if (!shiftId || !volunteerId)
        return res.status(400).json({ success: false, error: 'shiftId and volunteerId required' });

      // Upsert application
      const { rows: [existing] } = await pool.query(
        `SELECT id FROM applications
         WHERE org_id = $1 AND volunteer_id = $2 AND event_id = $3 AND shift_id = $4`,
        [req.orgId, volunteerId, req.params.eventId, shiftId],
      );

      if (existing) {
        await pool.query(
          `UPDATE applications SET status = 'APPROVED' WHERE id = $1`, [existing.id],
        );
      } else {
        await pool.query(
          `INSERT INTO applications (org_id, volunteer_id, event_id, shift_id, status, message, created_at)
           VALUES ($1,$2,$3,$4,'APPROVED','Manual assignment',NOW())`,
          [req.orgId, volunteerId, req.params.eventId, shiftId],
        );
      }

      if (notify) {
        const { rows: [vol] } = await pool.query(
          `SELECT email, first_name || ' ' || last_name AS name FROM volunteers WHERE id = $1`, [volunteerId],
        );
        const { rows: [event] } = await pool.query(
          `SELECT title, shifts FROM events WHERE id = $1`, [req.params.eventId],
        );
        const shift = (event?.shifts || []).find((s) => s.id === shiftId);
        if (vol?.email && event) {
          const { rows: [settings] } = await pool.query(
            `SELECT * FROM org_settings WHERE org_id = $1`, [req.orgId],
          );
          const from    = buildFrom(settings);
          const subject = `You've been assigned to ${event.title}`;
          const body    = [
            `Hi ${vol.name},`,
            '',
            `You have been assigned:  ${event.title}${shift ? ' — ' + (shift.name || '') : ''}`,
            shift ? `Date: ${shift.date}  Time: ${shift.startTime}` : '',
          ].filter(Boolean).join('\n');
          await sendEmail(vol.email, subject, body, from).catch(() => {});
        }
      }

      res.json({ success: true });
    } catch (err) {
      console.error('[Scheduling] POST assign error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to assign volunteer' });
    }
  });

  // ── DELETE /api/scheduling/:eventId/assign ────────────────────────────────
  // Unassign a volunteer from a shift
  router.delete('/:eventId/assign', requireAuth, requirePlan('discover'), async (req, res) => {
    try {
      const { shiftId, volunteerId } = req.body;
      if (!shiftId || !volunteerId)
        return res.status(400).json({ success: false, error: 'shiftId and volunteerId required' });

      await pool.query(
        `UPDATE applications SET status = 'REJECTED'
         WHERE org_id = $1 AND volunteer_id = $2 AND event_id = $3 AND shift_id = $4`,
        [req.orgId, volunteerId, req.params.eventId, shiftId],
      );
      res.json({ success: true });
    } catch (err) {
      console.error('[Scheduling] DELETE assign error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to unassign volunteer' });
    }
  });

  // ── GET /api/scheduling/:eventId/assignments ──────────────────────────────
  // Current approved assignments for an event
  router.get('/:eventId/assignments', requireAuth, requirePlan('discover'), async (req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT
           a.id, a.shift_id, a.status, a.created_at,
           v.id AS volunteer_id, v.first_name || ' ' || v.last_name AS volunteer_name,
           v.email, v.phone, v.avatar, v.skills, v.hours_contributed
         FROM applications a
         JOIN volunteers v ON v.id = a.volunteer_id
         WHERE a.event_id = $1 AND a.org_id = $2 AND a.status = 'APPROVED'
         ORDER BY a.shift_id, v.first_name`,
        [req.params.eventId, req.orgId],
      );
      res.json({ success: true, data: rows });
    } catch (err) {
      console.error('[Scheduling] GET assignments error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to load assignments' });
    }
  });

  // ── GET /api/scheduling/:eventId/export ───────────────────────────────────
  router.get('/:eventId/export', requireAuth, requirePlan('discover'), async (req, res) => {
    try {
      const { rows: [event] } = await pool.query(
        `SELECT title, shifts FROM events WHERE id = $1 AND org_id = $2`,
        [req.params.eventId, req.orgId],
      );
      if (!event) return res.status(404).json({ success: false, error: 'Event not found' });

      const { rows } = await pool.query(
        `SELECT
           a.shift_id,
           v.first_name || ' ' || v.last_name AS volunteer_name,
           v.email, v.phone
         FROM applications a
         JOIN volunteers v ON v.id = a.volunteer_id
         WHERE a.event_id = $1 AND a.org_id = $2 AND a.status = 'APPROVED'
         ORDER BY a.shift_id, volunteer_name`,
        [req.params.eventId, req.orgId],
      );

      const shiftMap = {};
      for (const s of event.shifts || []) shiftMap[s.id] = s;

      const escape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const header = ['Shift', 'Date', 'Time', 'Volunteer', 'Email', 'Phone'];
      const lines  = [header.map(escape).join(',')];

      for (const r of rows) {
        const shift = shiftMap[r.shift_id] || {};
        lines.push([
          shift.name || '',
          shift.date || '',
          shift.startTime ? `${shift.startTime}–${shift.endTime}` : '',
          r.volunteer_name,
          r.email,
          r.phone || '',
        ].map(escape).join(','));
      }

      const csv = lines.join('\r\n');
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="schedule-${req.params.eventId}-${Date.now()}.csv"`);
      res.send(csv);
    } catch (err) {
      console.error('[Scheduling] GET export error:', err.message);
      res.status(500).json({ success: false, error: 'Export failed' });
    }
  });

  return router;
}

module.exports = { createSchedulingRouter };
