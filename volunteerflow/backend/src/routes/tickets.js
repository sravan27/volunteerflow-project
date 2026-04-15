'use strict';
/**
 * Customer-facing Ticket Routes  —  /api/tickets
 *
 * Org admin users (role = admin | team_member) can:
 *   – Create tickets for their org
 *   – List & read their org's tickets
 *   – Reply to their own tickets
 *   – Close their own tickets
 *
 * Volunteers are blocked (tickets are an org-admin feature).
 * All responses use { success, data } envelope for consistency.
 */
const express        = require('express');
const { randomUUID } = require('crypto');
const { trackEvent } = require('../services/analyticsTracker');

module.exports = function createTicketsRouter({ pool, requireAuth }) {
  const router = express.Router();

  // ── guard: volunteers cannot use tickets ─────────────────────────────────
  function blockVolunteers(req, res, next) {
    if (req.user?.role === 'volunteer') {
      return res.status(403).json({ success: false, error: 'Tickets are not available to volunteers' });
    }
    next();
  }

  // ── ensure ticket belongs to the authenticated org ────────────────────────
  async function loadOwnTicket(req, res, next) {
    try {
      const { id } = req.params;
      const result = await pool.query('SELECT * FROM support_tickets WHERE id = $1', [id]);
      const ticket = result.rows[0];
      if (!ticket) return res.status(404).json({ success: false, error: 'Ticket not found' });
      if (ticket.org_id !== req.user.orgId) {
        return res.status(403).json({ success: false, error: 'Access denied' });
      }
      req.ticket = ticket;
      next();
    } catch (err) {
      console.error('[tickets] loadOwnTicket error:', err.message);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  }

  // ────────────────────────────────────────────────────────────────────────
  // GET /  –  list this org's tickets
  // ────────────────────────────────────────────────────────────────────────
  router.get('/', requireAuth, blockVolunteers, async (req, res) => {
    try {
      const { status, priority, category } = req.query;
      const page   = Math.max(1, parseInt(req.query.page)  || 1);
      const limit  = Math.min(50, parseInt(req.query.limit) || 20);
      const offset = (page - 1) * limit;

      const conditions = ['t.org_id = $1'];
      const params     = [req.user.orgId];

      if (status)   { params.push(status);   conditions.push(`t.status   = $${params.length}`); }
      if (priority) { params.push(priority); conditions.push(`t.priority = $${params.length}`); }
      if (category) { params.push(category); conditions.push(`t.category = $${params.length}`); }

      const where = `WHERE ${conditions.join(' AND ')}`;

      const [ticketsResult, countResult] = await Promise.all([
        pool.query(`
          SELECT
            t.id, t.subject, t.status, t.priority, t.category, t.tags,
            t.created_at, t.updated_at, t.resolved_at,
            su.full_name AS assigned_name,
            (SELECT COUNT(*) FROM ticket_messages m
             WHERE m.ticket_id = t.id AND m.is_internal = false) AS message_count
          FROM support_tickets t
          LEFT JOIN staff_users su ON su.id = t.assigned_to
          ${where}
          ORDER BY t.updated_at DESC
          LIMIT $${params.length + 1} OFFSET $${params.length + 2}
        `, [...params, limit, offset]),
        pool.query(`SELECT COUNT(*) AS total FROM support_tickets t ${where}`, params),
      ]);

      res.json({
        success: true,
        data: {
          tickets: ticketsResult.rows,
          total:   Number(countResult.rows[0].total),
          page, limit,
          pages: Math.ceil(Number(countResult.rows[0].total) / limit),
        },
      });
    } catch (err) {
      console.error('[tickets] GET / error:', err.message);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // ────────────────────────────────────────────────────────────────────────
  // POST /  –  create a new ticket
  // ────────────────────────────────────────────────────────────────────────
  router.post('/', requireAuth, blockVolunteers, async (req, res) => {
    try {
      const { subject, description, priority = 'normal', category = 'general' } = req.body;

      if (!subject?.trim())      return res.status(400).json({ success: false, error: 'subject is required' });
      if (!description?.trim())  return res.status(400).json({ success: false, error: 'description is required' });

      const VALID_PRIORITIES = ['low', 'normal', 'high', 'urgent'];
      const VALID_CATEGORIES = ['general', 'billing', 'technical', 'account', 'feature_request', 'other'];
      if (!VALID_PRIORITIES.includes(priority)) {
        return res.status(400).json({ success: false, error: `priority must be one of: ${VALID_PRIORITIES.join(', ')}` });
      }
      if (!VALID_CATEGORIES.includes(category)) {
        return res.status(400).json({ success: false, error: `category must be one of: ${VALID_CATEGORIES.join(', ')}` });
      }

      const ticketId = `tkt_${randomUUID()}`;
      await pool.query(
        `INSERT INTO support_tickets (id, org_id, created_by, subject, description, priority, category)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [ticketId, req.user.orgId, req.user.sub, subject.trim(), description.trim(), priority, category],
      );

      const result = await pool.query('SELECT * FROM support_tickets WHERE id = $1', [ticketId]);
      const newTicket = result.rows[0];
      trackEvent(pool, req.user.orgId, req.user.sub, 'support_ticket_created', { ticketId: newTicket.id });
      res.status(201).json({ success: true, data: { ticket: newTicket } });
    } catch (err) {
      console.error('[tickets] POST / error:', err.message);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // ────────────────────────────────────────────────────────────────────────
  // GET /:id  –  ticket detail + messages (external only)
  // ────────────────────────────────────────────────────────────────────────
  router.get('/:id', requireAuth, blockVolunteers, loadOwnTicket, async (req, res) => {
    try {
      // Orgs only see non-internal messages
      const messagesResult = await pool.query(`
        SELECT id, sender_type, sender_name, message, created_at
        FROM ticket_messages
        WHERE ticket_id = $1 AND is_internal = false
        ORDER BY created_at ASC
      `, [req.params.id]);

      res.json({ success: true, data: { ticket: req.ticket, messages: messagesResult.rows } });
    } catch (err) {
      console.error('[tickets] GET /:id error:', err.message);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // ────────────────────────────────────────────────────────────────────────
  // POST /:id/messages  –  org replies to ticket
  // ────────────────────────────────────────────────────────────────────────
  router.post('/:id/messages', requireAuth, blockVolunteers, loadOwnTicket, async (req, res) => {
    try {
      const { message } = req.body;
      if (!message?.trim()) return res.status(400).json({ success: false, error: 'message is required' });

      // Closed tickets can't receive new messages
      if (['resolved', 'closed'].includes(req.ticket.status)) {
        return res.status(409).json({ success: false, error: 'This ticket is closed. Please open a new ticket.' });
      }

      // Get sender display name
      const userResult = await pool.query('SELECT full_name FROM users WHERE id = $1', [req.user.sub]);
      const senderName = userResult.rows[0]?.full_name || req.user.email || 'Org User';

      const msgId = `msg_${randomUUID()}`;
      await pool.query(
        `INSERT INTO ticket_messages (id, ticket_id, sender_id, sender_type, sender_name, message, is_internal)
         VALUES ($1, $2, $3, 'org', $4, $5, false)`,
        [msgId, req.params.id, req.user.sub, senderName, message.trim()],
      );

      // Re-open ticket to 'pending' so staff knows a reply arrived
      if (req.ticket.status === 'in_progress') {
        await pool.query(
          "UPDATE support_tickets SET status = 'pending', updated_at = NOW() WHERE id = $1",
          [req.params.id],
        );
      } else {
        await pool.query('UPDATE support_tickets SET updated_at = NOW() WHERE id = $1', [req.params.id]);
      }

      res.json({ success: true, data: { messageId: msgId } });
    } catch (err) {
      console.error('[tickets] POST /:id/messages error:', err.message);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // ────────────────────────────────────────────────────────────────────────
  // PATCH /:id/close  –  org closes their own ticket
  // ────────────────────────────────────────────────────────────────────────
  router.patch('/:id/close', requireAuth, blockVolunteers, loadOwnTicket, async (req, res) => {
    try {
      if (req.ticket.status === 'closed') {
        return res.status(409).json({ success: false, error: 'Ticket is already closed' });
      }
      await pool.query(
        `UPDATE support_tickets
           SET status = 'closed', closed_at = NOW(), updated_at = NOW()
         WHERE id = $1`,
        [req.params.id],
      );
      res.json({ success: true });
    } catch (err) {
      console.error('[tickets] PATCH /:id/close error:', err.message);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  return router;
};
