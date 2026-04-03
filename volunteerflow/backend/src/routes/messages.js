'use strict';
/**
 * Messages routes: templates, reminders, send, scheduled, login-notifications, notif-rules.
 * Mounted at /api in index.js (handles /api/messages/* and related).
 */
const express = require('express');
const crypto  = require('crypto');
const { generateId, logAudit } = require('../helpers');

function mapTemplate(r) {
  return {
    id: r.id,
    name: r.name,
    channel: r.channel,
    subject: r.subject,
    body: r.body,
    createdAt: r.created_at,
  };
}

function mapReminder(r) {
  return {
    id: r.id,
    name: r.name,
    channel: r.channel,
    triggerHours: parseFloat(r.trigger_hours),
    templateId: r.template_id,
    customBody: r.custom_body,
    enabled: r.enabled,
    eventScope: r.event_scope,
    createdAt: r.created_at,
  };
}

function mapSentMessage(r) {
  return {
    id: r.id,
    channel: r.channel,
    subject: r.subject,
    body: r.body,
    recipients: r.recipients,
    sentAt: r.sent_at,
    status: r.status,
  };
}

function mapScheduledMessage(r) {
  return {
    id: r.id,
    channel: r.channel,
    subject: r.subject,
    body: r.body,
    recipientMode: r.recipient_mode,
    eventId: r.event_id || null,
    volunteerIds: Array.isArray(r.volunteer_ids) ? r.volunteer_ids : (r.volunteer_ids || []),
    scheduledFor: r.scheduled_for,
    status: r.status,
    createdAt: r.created_at,
  };
}

function mapLoginNotif(r) {
  const seenBy = Array.isArray(r.seen_by) ? r.seen_by : (r.seen_by || []);
  return {
    id: r.id,
    title: r.title,
    message: r.message,
    type: r.type,
    active: r.active,
    seenBy,
    createdAt: r.created_at,
  };
}

function mapNotifRule(r) {
  return {
    id: r.id,
    event: r.event,
    label: r.label,
    description: r.description,
    group: r.grp,
    volunteerChannel: r.volunteer_channel,
    leaderChannel: r.leader_channel,
    adminChannel: r.admin_channel,
  };
}

function mapCommLog(r) {
  return {
    id: r.id,
    channel: r.channel,
    subject: r.subject,
    body: r.body,
    source: r.source,
    sentAt: r.sent_at,
  };
}

module.exports = function createMessagesRouter({
  pool, requireAuth, requirePlan, writeLimiter,
  dispatchBulk, buildFrom, sendEmail,
  getOrgSettings, logVolunteerMessages,
  fireWebhooks, fireChatNotifications,
  seedOrgMessageTemplates, seedJobNotifRulesForOrg,
}) {
  const router = express.Router();

  const logAuditBound = (opts) => logAudit(pool, opts);

  // POST /api/messages/test-sms
  router.post('/test-sms', requireAuth, async (req, res) => {
    const { to } = req.body;
    if (!to) return res.status(400).json({ error: 'to required' });
    const TWILIO_ACCOUNT_SID  = process.env.TWILIO_ACCOUNT_SID || '';
    const TWILIO_AUTH_TOKEN   = process.env.TWILIO_AUTH_TOKEN || '';
    const TWILIO_PHONE_NUMBER = process.env.TWILIO_PHONE_NUMBER || '';
    if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN) {
      return res.json({ ok: false, error: 'Twilio env vars not set', sid: null, phone: TWILIO_PHONE_NUMBER });
    }
    try {
      const twilio = require('twilio')(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN);
      const digits = to.replace(/\D/g, '');
      const normalized = to.trim().startsWith('+') ? to.trim()
        : digits.length === 10 ? `+1${digits}`
        : digits.length === 11 && digits[0] === '1' ? `+${digits}`
        : to;
      const msg = await twilio.messages.create({ from: TWILIO_PHONE_NUMBER, to: normalized, body: 'VolunteerFlow SMS test' });
      res.json({ ok: true, sid: msg.sid, status: msg.status, to: normalized, from: TWILIO_PHONE_NUMBER });
    } catch (err) {
      console.error('Twilio test SMS error:', err.message);
      res.json({ ok: false, error: 'SMS delivery failed', to, from: TWILIO_PHONE_NUMBER });
    }
  });

  // ── Message Templates ─────────────────────────────────────────────────────────

  // GET /api/messages/templates
  router.get('/templates', requireAuth, async (req, res) => {
    try {
      let { rows } = await pool.query('SELECT * FROM message_templates WHERE org_id = $1 ORDER BY created_at ASC', [req.orgId]);
      if (rows.length === 0) {
        await seedOrgMessageTemplates(req.orgId);
        const result = await pool.query('SELECT * FROM message_templates WHERE org_id = $1 ORDER BY created_at ASC', [req.orgId]);
        rows = result.rows;
      }
      res.json(rows.map(mapTemplate));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // POST /api/messages/templates
  router.post('/templates', requireAuth, async (req, res) => {
    const { name, channel, subject, body } = req.body;
    if (!name || !body) return res.status(400).json({ error: 'name and body required' });
    const id = crypto.randomUUID();
    try {
      const { rows } = await pool.query(
        'INSERT INTO message_templates (id, org_id, name, channel, subject, body) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
        [id, req.orgId, name.trim(), channel || 'email', (subject || '').trim(), body.trim()]
      );
      logAuditBound({ req, category: 'message', verb: 'created', resource: 'Template', detail: rows[0].name });
      res.json(mapTemplate(rows[0]));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // PUT /api/messages/templates/:id
  router.put('/templates/:id', requireAuth, async (req, res) => {
    const { name, channel, subject, body } = req.body;
    try {
      const { rows } = await pool.query(
        'UPDATE message_templates SET name=$1, channel=$2, subject=$3, body=$4 WHERE id=$5 AND org_id=$6 RETURNING *',
        [(name || '').trim(), channel || 'email', (subject || '').trim(), (body || '').trim(), req.params.id, req.orgId]
      );
      if (!rows.length) return res.status(404).json({ error: 'Not found' });
      logAuditBound({ req, category: 'message', verb: 'updated', resource: 'Template', detail: rows[0].name });
      res.json(mapTemplate(rows[0]));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // DELETE /api/messages/templates/:id
  router.delete('/templates/:id', requireAuth, async (req, res) => {
    await pool.query('DELETE FROM message_templates WHERE id=$1 AND org_id=$2', [req.params.id, req.orgId]);
    logAuditBound({ req, category: 'message', verb: 'deleted', resource: 'Template', detail: req.params.id });
    res.json({ ok: true });
  });

  // ── Auto Reminders ────────────────────────────────────────────────────────────

  // GET /api/messages/reminders
  router.get('/reminders', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query('SELECT * FROM auto_reminders WHERE org_id = $1 ORDER BY created_at ASC', [req.orgId]);
      res.json(rows.map(mapReminder));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // POST /api/messages/reminders
  router.post('/reminders', requireAuth, async (req, res) => {
    const { name, channel, triggerHours, templateId, customBody, enabled, eventScope } = req.body;
    if (!name) return res.status(400).json({ error: 'name required' });
    const id = crypto.randomUUID();
    try {
      const { rows } = await pool.query(
        `INSERT INTO auto_reminders (id, org_id, name, channel, trigger_hours, template_id, custom_body, enabled, event_scope)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
        [id, req.orgId, name.trim(), channel || 'email', triggerHours ?? 24, templateId || null, customBody || '', enabled !== false, eventScope || 'all']
      );
      logAuditBound({ req, category: 'message', verb: 'created', resource: 'Auto Reminder', detail: rows[0].name });
      res.json(mapReminder(rows[0]));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // PUT /api/messages/reminders/:id
  router.put('/reminders/:id', requireAuth, async (req, res) => {
    const { name, channel, triggerHours, templateId, customBody, enabled, eventScope } = req.body;
    try {
      const { rows } = await pool.query(
        `UPDATE auto_reminders SET name=$1, channel=$2, trigger_hours=$3, template_id=$4,
         custom_body=$5, enabled=$6, event_scope=$7 WHERE id=$8 AND org_id=$9 RETURNING *`,
        [(name || '').trim(), channel || 'email', triggerHours ?? 24, templateId || null, customBody || '', enabled !== false, eventScope || 'all', req.params.id, req.orgId]
      );
      if (!rows.length) return res.status(404).json({ error: 'Not found' });
      logAuditBound({ req, category: 'message', verb: 'updated', resource: 'Auto Reminder', detail: rows[0].name });
      res.json(mapReminder(rows[0]));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // DELETE /api/messages/reminders/:id
  router.delete('/reminders/:id', requireAuth, async (req, res) => {
    await pool.query('DELETE FROM auto_reminders WHERE id=$1 AND org_id=$2', [req.params.id, req.orgId]);
    logAuditBound({ req, category: 'message', verb: 'deleted', resource: 'Auto Reminder', detail: req.params.id });
    res.json({ ok: true });
  });

  // ── Sent Messages / History ───────────────────────────────────────────────────

  // GET /api/messages/history
  router.get('/history', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query('SELECT * FROM sent_messages WHERE org_id = $1 ORDER BY sent_at DESC LIMIT 200', [req.orgId]);
      res.json(rows.map(mapSentMessage));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // POST /api/messages/send
  router.post('/send', requireAuth, async (req, res) => {
    const { channel, subject, body, recipientMode, eventId, volunteerIds } = req.body;
    if (!body) return res.status(400).json({ error: 'body required' });
    try {
      // Resolve recipients from DB
      let recipientRows = [];
      if (recipientMode === 'event' && eventId) {
        const { rows } = await pool.query(
          `SELECT v.id, v.email, v.phone, v.first_name || ' ' || v.last_name AS name FROM volunteers v
           JOIN applications a ON a.volunteer_id = v.id
           WHERE a.event_id = $1 AND a.status NOT IN ('REJECTED') AND v.org_id = $2`,
          [eventId, req.orgId]
        );
        recipientRows = rows;
      } else if (recipientMode === 'select' && Array.isArray(volunteerIds) && volunteerIds.length) {
        const { rows } = await pool.query(
          "SELECT id, email, phone, first_name || ' ' || last_name AS name FROM volunteers WHERE id = ANY($1) AND org_id = $2",
          [volunteerIds, req.orgId]
        );
        recipientRows = rows;
      } else {
        // 'all' — send to all active volunteers in this org
        const { rows } = await pool.query(
          "SELECT id, email, phone, first_name || ' ' || last_name AS name FROM volunteers WHERE LOWER(status) = 'active' AND org_id = $1",
          [req.orgId]
        );
        recipientRows = rows;
      }

      // Resolve custom sender from org settings
      const orgSettings  = await getOrgSettings(req.orgId);
      const emailFrom    = buildFrom(orgSettings);
      const orgName      = (orgSettings?.org_name || orgSettings?.email_from_name || '').trim() || 'Your Organization';

      // Replace org-level placeholders once (same for all recipients)
      const subjectTpl = (subject || '').replace(/\[Organization Name\]/gi, orgName);
      const bodyTpl    = body.replace(/\[Organization Name\]/gi, orgName);

      console.log(`[Messages] Sending ${channel || 'email'} to ${recipientRows.length} recipient(s), from="${emailFrom}"`);

      // Dispatch messages via Resend / Twilio (or log if not configured)
      const { sent, failed, errors } = await dispatchBulk(channel || 'email', recipientRows, subjectTpl, bodyTpl, emailFrom);
      const finalStatus = failed === 0 ? 'delivered' : sent === 0 ? 'failed' : 'partial';

      if (errors.length) console.error('[Messages] Dispatch errors:', errors);

      // Record in DB
      const id = crypto.randomUUID();
      const { rows } = await pool.query(
        'INSERT INTO sent_messages (id, org_id, channel, subject, body, recipients, status) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *',
        [id, req.orgId, channel || 'email', subject || '', body, sent, finalStatus]
      );
      logAuditBound({ req, category: 'message', verb: 'sent',
        resource: `${(channel || 'email').toUpperCase()} Blast`,
        detail: `Sent to ${sent} recipient${sent !== 1 ? 's' : ''} — "${(subject || body).slice(0, 60)}"` });
      const volIds = recipientRows.map((r) => r.id).filter(Boolean);
      logVolunteerMessages(req.orgId, volIds, rows[0].id, channel || 'email', subject || '', body, 'blast').catch(() => {});
      fireWebhooks(pool, req.orgId, 'message.sent', { channel: channel || 'email', subject: subject || '', recipients: sent, status: finalStatus }).catch(() => {});
      fireChatNotifications(pool, req.orgId, 'message.sent', { channel: channel || 'email', subject: subject || '', recipients: sent, status: finalStatus }).catch(() => {});
      res.json({ ...mapSentMessage(rows[0]), recipientsFound: recipientRows.length, errors });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── Scheduled Messages ────────────────────────────────────────────────────────

  // GET /api/messages/scheduled
  router.get('/scheduled', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query(
        "SELECT * FROM scheduled_messages WHERE org_id = $1 AND status = 'pending' ORDER BY scheduled_for ASC",
        [req.orgId]
      );
      res.json(rows.map(mapScheduledMessage));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // POST /api/messages/schedule
  router.post('/schedule', requireAuth, writeLimiter, async (req, res) => {
    const { channel, subject, body, recipientMode, eventId, volunteerIds, scheduledFor } = req.body;
    if (!body) return res.status(400).json({ error: 'body required' });
    if (!scheduledFor) return res.status(400).json({ error: 'scheduledFor required' });
    const sendAt = new Date(scheduledFor);
    if (isNaN(sendAt.getTime()) || sendAt <= new Date()) {
      return res.status(400).json({ error: 'scheduledFor must be a future date/time' });
    }
    try {
      const id = 'sched_' + generateId();
      const { rows } = await pool.query(
        `INSERT INTO scheduled_messages (id, org_id, channel, subject, body, recipient_mode, event_id, volunteer_ids, scheduled_for)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
        [id, req.orgId, channel || 'email', subject || '', body,
         recipientMode || 'all', eventId || null,
         JSON.stringify(Array.isArray(volunteerIds) ? volunteerIds : []),
         sendAt.toISOString()]
      );
      logAuditBound({ req, category: 'message', verb: 'scheduled',
        resource: `${(channel || 'email').toUpperCase()} Blast`,
        detail: `Scheduled for ${sendAt.toISOString()} — "${(subject || body).slice(0, 60)}"` });
      res.json(mapScheduledMessage(rows[0]));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // DELETE /api/messages/scheduled/:id
  router.delete('/scheduled/:id', requireAuth, async (req, res) => {
    try {
      const { rowCount } = await pool.query(
        "DELETE FROM scheduled_messages WHERE id = $1 AND org_id = $2 AND status = 'pending'",
        [req.params.id, req.orgId]
      );
      if (!rowCount) return res.status(404).json({ error: 'Scheduled message not found or already sent' });
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── Login Notifications ───────────────────────────────────────────────────────

  // GET /api/messages/login-notifications
  router.get('/login-notifications', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query('SELECT * FROM login_notifications WHERE org_id = $1 ORDER BY created_at DESC', [req.orgId]);
      res.json(rows.map(mapLoginNotif));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // POST /api/messages/login-notifications
  router.post('/login-notifications', requireAuth, async (req, res) => {
    const { title, message, type } = req.body;
    if (!title || !message) return res.status(400).json({ error: 'title and message required' });
    const id = crypto.randomUUID();
    try {
      const { rows } = await pool.query(
        `INSERT INTO login_notifications (id, org_id, title, message, type, active, seen_by)
         VALUES ($1,$2,$3,$4,$5,true,'[]') RETURNING *`,
        [id, req.orgId, title.trim(), message.trim(), type || 'info']
      );
      logAuditBound({ req, category: 'message', verb: 'created', resource: 'Login Notification', detail: rows[0].title });
      res.json(mapLoginNotif(rows[0]));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // PUT /api/messages/login-notifications/:id
  router.put('/login-notifications/:id', requireAuth, async (req, res) => {
    const { title, message, type } = req.body;
    try {
      const { rows } = await pool.query(
        'UPDATE login_notifications SET title=$1, message=$2, type=$3 WHERE id=$4 AND org_id=$5 RETURNING *',
        [(title || '').trim(), (message || '').trim(), type || 'info', req.params.id, req.orgId]
      );
      if (!rows.length) return res.status(404).json({ error: 'Not found' });
      logAuditBound({ req, category: 'message', verb: 'updated', resource: 'Login Notification', detail: rows[0].title });
      res.json(mapLoginNotif(rows[0]));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // PATCH /api/messages/login-notifications/:id/toggle
  router.patch('/login-notifications/:id/toggle', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query(
        `UPDATE login_notifications SET active = NOT active,
         seen_by = CASE WHEN active THEN seen_by ELSE '[]'::jsonb END
         WHERE id=$1 AND org_id=$2 RETURNING *`,
        [req.params.id, req.orgId]
      );
      if (!rows.length) return res.status(404).json({ error: 'Not found' });
      logAuditBound({ req, category: 'message', verb: rows[0].active ? 'enabled' : 'disabled', resource: 'Login Notification', detail: rows[0].title });
      res.json(mapLoginNotif(rows[0]));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // DELETE /api/messages/login-notifications/:id
  router.delete('/login-notifications/:id', requireAuth, async (req, res) => {
    await pool.query('DELETE FROM login_notifications WHERE id=$1 AND org_id=$2', [req.params.id, req.orgId]);
    logAuditBound({ req, category: 'message', verb: 'deleted', resource: 'Login Notification', detail: req.params.id });
    res.json({ ok: true });
  });

  // ── Job Notification Rules ────────────────────────────────────────────────────

  // GET /api/messages/notif-rules
  router.get('/notif-rules', requireAuth, requirePlan('enterprise'), async (req, res) => {
    try {
      let { rows } = await pool.query(
        'SELECT * FROM job_notif_rules WHERE org_id = $1 ORDER BY id ASC',
        [req.orgId]
      );
      // Auto-seed default rules for this org on first access
      if (!rows.length) {
        await seedJobNotifRulesForOrg(pool, req.orgId);
        ({ rows } = await pool.query(
          'SELECT * FROM job_notif_rules WHERE org_id = $1 ORDER BY id ASC',
          [req.orgId]
        ));
      }
      res.json(rows.map(mapNotifRule));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // PUT /api/messages/notif-rules
  router.put('/notif-rules', requireAuth, requirePlan('enterprise'), async (req, res) => {
    const rules = req.body;
    if (!Array.isArray(rules)) return res.status(400).json({ error: 'expected array' });
    try {
      for (const r of rules) {
        await pool.query(
          `UPDATE job_notif_rules SET volunteer_channel=$1, leader_channel=$2, admin_channel=$3 WHERE event=$4 AND org_id=$5`,
          [r.volunteerChannel || 'none', r.leaderChannel || 'none', r.adminChannel || 'none', r.event, req.orgId]
        );
      }
      logAuditBound({ req, category: 'settings', verb: 'updated', resource: 'Notification Rules', detail: '' });
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // GET /api/messages/log
  router.get('/log', requireAuth, async (req, res) => {
    try {
      const page     = Math.max(1, parseInt(req.query.page) || 1);
      const limit    = Math.min(100, parseInt(req.query.limit) || 50);
      const offset   = (page - 1) * limit;
      const channel  = req.query.channel || '';
      const source   = req.query.source  || '';
      const search   = req.query.search  || '';

      const conditions = ['vml.org_id = $1'];
      const params = [req.orgId];
      let idx = 2;

      if (channel) { conditions.push(`vml.channel = $${idx++}`); params.push(channel); }
      if (source)  { conditions.push(`vml.source = $${idx++}`);  params.push(source); }
      if (search) {
        conditions.push(`(v.first_name || ' ' || v.last_name ILIKE $${idx} OR vml.subject ILIKE $${idx} OR vml.body ILIKE $${idx})`);
        params.push(`%${search}%`);
        idx++;
      }

      const where = conditions.join(' AND ');

      const { rows: countRows } = await pool.query(
        `SELECT COUNT(*) FROM volunteer_message_log vml LEFT JOIN volunteers v ON v.id = vml.volunteer_id WHERE ${where}`,
        params
      );
      const total = parseInt(countRows[0].count);

      const { rows } = await pool.query(
        `SELECT vml.*, v.first_name || ' ' || v.last_name AS volunteer_name, v.email AS volunteer_email
         FROM volunteer_message_log vml
         LEFT JOIN volunteers v ON v.id = vml.volunteer_id
         WHERE ${where}
         ORDER BY vml.sent_at DESC
         LIMIT $${idx++} OFFSET $${idx++}`,
        [...params, limit, offset]
      );

      res.json({
        success: true,
        entries: rows.map((r) => ({ ...mapCommLog(r), volunteerId: r.volunteer_id, volunteerName: r.volunteer_name || 'Unknown', volunteerEmail: r.volunteer_email || '' })),
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  return router;
};
