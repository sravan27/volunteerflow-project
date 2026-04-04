'use strict';
/**
 * Staff Ticket Routes  —  /api/staff/tickets
 *
 * Permissions required:
 *   tickets.view    – list, read
 *   tickets.manage  – update status/priority/category, reply
 *   tickets.assign  – assign ticket to a staff member
 *
 * System-owner flag (staff_users.is_system_owner) bypasses all permission
 * checks and is verified inline where needed.
 */
const express      = require('express');
const { randomUUID } = require('crypto');
const { requireStaffAuth, requirePermission, logStaffAudit } = require('./middleware');

// ── helpers ──────────────────────────────────────────────────────────────────

/** 42P01 = undefined_table — migration hasn't been applied yet */
function isMissingTable(err) { return err.code === '42P01'; }

/** Touch updated_at on a ticket (non-blocking) */
function touchTicket(pool, ticketId) {
  pool.query('UPDATE support_tickets SET updated_at = NOW() WHERE id = $1', [ticketId]).catch(() => {});
}

/** Resolve org name from org_id (non-blocking, returns '' on miss) */
async function getOrgName(pool, orgId) {
  try {
    const r = await pool.query('SELECT org_name FROM users WHERE id = $1', [orgId]);
    return r.rows[0]?.org_name ?? '';
  } catch { return ''; }
}

// ─────────────────────────────────────────────────────────────────────────────

module.exports = function staffTicketsRouter(pool) {
  const router = express.Router();

  // ──────────────────────────────────────────────────────────────────────────
  // GET /  –  list tickets (filterable)
  // ──────────────────────────────────────────────────────────────────────────
  router.get(
    '/',
    requireStaffAuth(pool),
    requirePermission('tickets.view', pool),
    async (req, res) => {
      try {
        const {
          status, priority, category, assigned_to,
          org_id, q,
        } = req.query;
        const page  = Math.max(1, parseInt(req.query.page)  || 1);
        const limit = Math.min(100, parseInt(req.query.limit) || 25);
        const offset = (page - 1) * limit;

        const conditions = [];
        const params     = [];

        if (status)      { params.push(status);                        conditions.push(`t.status = $${params.length}`); }
        if (priority)    { params.push(priority);                      conditions.push(`t.priority = $${params.length}`); }
        if (category)    { params.push(category);                      conditions.push(`t.category = $${params.length}`); }
        if (assigned_to) { params.push(assigned_to);                   conditions.push(`t.assigned_to = $${params.length}`); }
        if (org_id)      { params.push(org_id);                        conditions.push(`t.org_id = $${params.length}`); }
        if (q) {
          params.push(`%${q}%`);
          conditions.push(`(t.subject ILIKE $${params.length} OR u.org_name ILIKE $${params.length})`);
        }

        const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

        const ticketsResult = await pool.query(`
          SELECT
            t.id, t.org_id, t.subject, t.status, t.priority, t.category,
            t.tags, t.assigned_to, t.created_at, t.updated_at, t.resolved_at,
            u.org_name,
            su.full_name AS assigned_name,
            (SELECT COUNT(*) FROM ticket_messages m WHERE m.ticket_id = t.id AND m.is_internal = false) AS message_count
          FROM support_tickets t
          JOIN users u ON u.id = t.org_id
          LEFT JOIN staff_users su ON su.id = t.assigned_to
          ${where}
          ORDER BY
            CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END,
            t.updated_at DESC
          LIMIT $${params.length + 1} OFFSET $${params.length + 2}
        `, [...params, limit, offset]);

        const countResult = await pool.query(`
          SELECT COUNT(*) AS total FROM support_tickets t
          JOIN users u ON u.id = t.org_id
          ${where}
        `, params);

        res.json({
          tickets: ticketsResult.rows,
          total:   Number(countResult.rows[0].total),
          page, limit,
          pages: Math.ceil(Number(countResult.rows[0].total) / limit),
        });
      } catch (err) {
        if (isMissingTable(err)) {
          return res.json({ tickets: [], total: 0, page: 1, limit: 25, pages: 0 });
        }
        console.error('[staff/tickets] GET / error:', err.message);
        res.status(500).json({ error: 'Internal server error' });
      }
    },
  );

  // ──────────────────────────────────────────────────────────────────────────
  // GET /meta/stats  –  summary metrics  (MUST be before /:id)
  // ──────────────────────────────────────────────────────────────────────────
  router.get(
    '/meta/stats',
    requireStaffAuth(pool),
    requirePermission('tickets.view', pool),
    async (req, res) => {
      try {
        const result = await pool.query(`
          SELECT
            COUNT(*)                                            AS total,
            COUNT(*) FILTER (WHERE status = 'open')            AS open,
            COUNT(*) FILTER (WHERE status = 'in_progress')     AS in_progress,
            COUNT(*) FILTER (WHERE status = 'pending')         AS pending,
            COUNT(*) FILTER (WHERE status = 'resolved')        AS resolved,
            COUNT(*) FILTER (WHERE priority = 'urgent')        AS urgent,
            COUNT(*) FILTER (WHERE assigned_to IS NULL
                             AND status NOT IN ('resolved','closed')) AS unassigned
          FROM support_tickets
        `);
        res.json({ stats: result.rows[0] });
      } catch (err) {
        if (isMissingTable(err)) {
          return res.json({ stats: { total: 0, open: 0, in_progress: 0, pending: 0, resolved: 0, urgent: 0, unassigned: 0 } });
        }
        console.error('[staff/tickets] GET /meta/stats error:', err.message);
        res.status(500).json({ error: 'Internal server error' });
      }
    },
  );

  // ──────────────────────────────────────────────────────────────────────────
  // GET /:id  –  ticket detail + messages
  // ──────────────────────────────────────────────────────────────────────────
  router.get(
    '/:id',
    requireStaffAuth(pool),
    requirePermission('tickets.view', pool),
    async (req, res) => {
      try {
        const { id } = req.params;

        const ticketResult = await pool.query(`
          SELECT
            t.*,
            u.org_name, u.email AS org_email, u.contact_name,
            su.full_name AS assigned_name
          FROM support_tickets t
          JOIN users u ON u.id = t.org_id
          LEFT JOIN staff_users su ON su.id = t.assigned_to
          WHERE t.id = $1
        `, [id]);

        if (!ticketResult.rows[0]) {
          return res.status(404).json({ error: 'Ticket not found' });
        }

        // Staff see ALL messages (including internal notes).
        const messagesResult = await pool.query(`
          SELECT * FROM ticket_messages
          WHERE ticket_id = $1
          ORDER BY created_at ASC
        `, [id]);

        logStaffAudit(pool, {
          staffUserId: req.staff.staffId, staffUserName: req.staff.name, staffRole: req.staff.roleId,
          targetOrgId: ticketResult.rows[0].org_id, targetOrgName: ticketResult.rows[0].org_name,
          category: 'tickets', action: 'viewed',
          resourceType: 'ticket', resourceId: id,
          ipAddress: req.ip, staffSessionId: req.staff.sessionId,
        }).catch(() => {});

        res.json({ ticket: ticketResult.rows[0], messages: messagesResult.rows });
      } catch (err) {
        console.error('[staff/tickets] GET /:id error:', err.message);
        res.status(500).json({ error: 'Internal server error' });
      }
    },
  );

  // ──────────────────────────────────────────────────────────────────────────
  // PATCH /:id  –  update status / priority / category / tags
  // ──────────────────────────────────────────────────────────────────────────
  router.patch(
    '/:id',
    requireStaffAuth(pool),
    requirePermission('tickets.manage', pool),
    async (req, res) => {
      try {
        const { id } = req.params;
        const ticketResult = await pool.query('SELECT * FROM support_tickets WHERE id = $1', [id]);
        if (!ticketResult.rows[0]) return res.status(404).json({ error: 'Ticket not found' });
        const before = ticketResult.rows[0];

        const ALLOWED = ['status', 'priority', 'category', 'tags'];
        const updates = {};
        for (const key of ALLOWED) {
          if (req.body[key] !== undefined) updates[key] = req.body[key];
        }
        if (!Object.keys(updates).length) {
          return res.status(400).json({ error: 'No valid fields to update' });
        }

        // Track resolved/closed timestamps automatically
        if (updates.status === 'resolved' && before.status !== 'resolved') {
          updates.resolved_at = new Date().toISOString();
        }
        if (updates.status === 'closed' && before.status !== 'closed') {
          updates.closed_at   = new Date().toISOString();
          updates.resolved_at = updates.resolved_at ?? before.resolved_at ?? new Date().toISOString();
        }

        const setClauses = Object.keys(updates).map((k, i) => `${k} = $${i + 2}`).join(', ');
        await pool.query(
          `UPDATE support_tickets SET ${setClauses}, updated_at = NOW() WHERE id = $1`,
          [id, ...Object.values(updates)],
        );

        const fieldChanges = {};
        for (const k of Object.keys(updates)) {
          fieldChanges[k] = { before: before[k], after: updates[k] };
        }

        const orgName = await getOrgName(pool, before.org_id);
        logStaffAudit(pool, {
          staffUserId: req.staff.staffId, staffUserName: req.staff.name, staffRole: req.staff.roleId,
          targetOrgId: before.org_id, targetOrgName: orgName,
          category: 'tickets', action: 'updated', fieldChanges,
          resourceType: 'ticket', resourceId: id,
          ipAddress: req.ip, staffSessionId: req.staff.sessionId,
        }).catch(() => {});

        const updated = await pool.query('SELECT * FROM support_tickets WHERE id = $1', [id]);
        res.json({ ticket: updated.rows[0] });
      } catch (err) {
        console.error('[staff/tickets] PATCH /:id error:', err.message);
        res.status(500).json({ error: 'Internal server error' });
      }
    },
  );

  // ──────────────────────────────────────────────────────────────────────────
  // PATCH /:id/assign  –  assign ticket to a staff member
  // ──────────────────────────────────────────────────────────────────────────
  router.patch(
    '/:id/assign',
    requireStaffAuth(pool),
    requirePermission('tickets.assign', pool),
    async (req, res) => {
      try {
        const { id }          = req.params;
        const { assigned_to } = req.body;   // null to unassign

        const ticketResult = await pool.query('SELECT * FROM support_tickets WHERE id = $1', [id]);
        if (!ticketResult.rows[0]) return res.status(404).json({ error: 'Ticket not found' });

        // Validate assignee exists (unless unassigning)
        if (assigned_to) {
          const staffResult = await pool.query('SELECT id FROM staff_users WHERE id = $1 AND is_active = true', [assigned_to]);
          if (!staffResult.rows[0]) return res.status(400).json({ error: 'Staff user not found or inactive' });
        }

        await pool.query(
          'UPDATE support_tickets SET assigned_to = $1, updated_at = NOW() WHERE id = $2',
          [assigned_to ?? null, id],
        );

        const orgName = await getOrgName(pool, ticketResult.rows[0].org_id);
        logStaffAudit(pool, {
          staffUserId: req.staff.staffId, staffUserName: req.staff.name, staffRole: req.staff.roleId,
          targetOrgId: ticketResult.rows[0].org_id, targetOrgName: orgName,
          category: 'tickets', action: 'assigned',
          fieldChanges: { assigned_to: { before: ticketResult.rows[0].assigned_to, after: assigned_to ?? null } },
          resourceType: 'ticket', resourceId: id,
          ipAddress: req.ip, staffSessionId: req.staff.sessionId,
        }).catch(() => {});

        res.json({ ok: true });
      } catch (err) {
        console.error('[staff/tickets] PATCH /:id/assign error:', err.message);
        res.status(500).json({ error: 'Internal server error' });
      }
    },
  );

  // ──────────────────────────────────────────────────────────────────────────
  // POST /:id/messages  –  reply to ticket (staff)
  //   body: { message, is_internal }
  // ──────────────────────────────────────────────────────────────────────────
  router.post(
    '/:id/messages',
    requireStaffAuth(pool),
    requirePermission('tickets.manage', pool),
    async (req, res) => {
      try {
        const { id }                       = req.params;
        const { message, is_internal = false } = req.body;

        if (!message?.trim()) return res.status(400).json({ error: 'message is required' });

        const ticketResult = await pool.query('SELECT * FROM support_tickets WHERE id = $1', [id]);
        if (!ticketResult.rows[0]) return res.status(404).json({ error: 'Ticket not found' });

        const msgId = `msg_${randomUUID()}`;
        await pool.query(
          `INSERT INTO ticket_messages (id, ticket_id, sender_id, sender_type, sender_name, message, is_internal)
           VALUES ($1, $2, $3, 'staff', $4, $5, $6)`,
          [msgId, id, req.staff.staffId, req.staff.name, message.trim(), Boolean(is_internal)],
        );

        // Auto-set status to in_progress if ticket was open/pending
        const ticket = ticketResult.rows[0];
        if (['open', 'pending'].includes(ticket.status)) {
          await pool.query(
            "UPDATE support_tickets SET status = 'in_progress', updated_at = NOW() WHERE id = $1",
            [id],
          );
        } else {
          touchTicket(pool, id);
        }

        const orgName = await getOrgName(pool, ticket.org_id);
        logStaffAudit(pool, {
          staffUserId: req.staff.staffId, staffUserName: req.staff.name, staffRole: req.staff.roleId,
          targetOrgId: ticket.org_id, targetOrgName: orgName,
          category: 'tickets', action: is_internal ? 'internal_note_added' : 'replied',
          resourceType: 'ticket', resourceId: id,
          ipAddress: req.ip, staffSessionId: req.staff.sessionId,
        }).catch(() => {});

        res.json({ ok: true, messageId: msgId });
      } catch (err) {
        console.error('[staff/tickets] POST /:id/messages error:', err.message);
        res.status(500).json({ error: 'Internal server error' });
      }
    },
  );

  return router;
};
