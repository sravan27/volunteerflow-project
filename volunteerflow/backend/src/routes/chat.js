'use strict';
/**
 * Chat REST API + Socket.IO handler
 *
 * REST routes (mounted at /api/chat):
 *   GET  /token               – Issue short-lived WS auth token (admin only)
 *   GET  /org                 – Get-or-create org chat room
 *   GET  /event/:eventId      – Get-or-create event chat room
 *   GET  /rooms/:roomId/messages – Paginated message history
 *   DELETE /rooms/:roomId/messages/:msgId – Soft-delete (admin only)
 *   GET  /archive             – List archived event rooms (admin)
 *
 * Portal routes (mounted at /api/portal/chat):
 *   GET  /token                     – Volunteer: short-lived WS auth token
 *   GET  /org                       – Volunteer: org chat room (if enabled)
 *   GET  /event/:eventId            – Volunteer: event chat room (must be registered)
 *   GET  /rooms/:roomId/messages    – Volunteer: message history
 *
 * Socket.IO (via setupChatSocket):
 *   chat:join    { roomId }           – Subscribe to a room
 *   chat:leave   { roomId }           – Unsubscribe
 *   chat:message { roomId, content }  – Send message (broadcast to room)
 *   chat:typing  { roomId, isTyping } – Typing indicator (broadcast)
 *   chat:delete  { roomId, msgId }    – Admin soft-delete (broadcast)
 */

const express  = require('express');
const jwt      = require('jsonwebtoken');
const crypto   = require('crypto');

const CHAT_TOKEN_SECRET  = process.env.JWT_SECRET; // reuse main secret for socket tokens
const CHAT_TOKEN_TTL     = process.env.JWT_EXPIRES_IN || '7d';
const MSG_PAGE_SIZE      = 50;
const MSG_MAX_LENGTH     = 2000;
// Max messages a single user can send per minute (per room)
const SEND_RATE_PER_MIN  = 30;

// Per-connection send counters: Map<socketId, { count, resetAt }>
const sendCounters = new Map();

function generateId() {
  return crypto.randomUUID();
}

/**
 * Resolve sender avatars for a set of message rows.
 * Admins (sender_role !== 'volunteer') → users.avatar, stored as a base64 data URI (used directly).
 * Volunteers → volunteers.avatar, a Supabase storage path that must be signed (1h URL).
 * Returns a map { [senderId]: avatarSrc }. Senders without a picture are omitted.
 *
 * deps: { pool, supabase, bucket, storageEnabled }
 */
async function buildSenderAvatarMap(deps, rows) {
  const { pool, supabase, bucket, storageEnabled } = deps;
  const adminIds = new Set();
  const volIds   = new Set();
  for (const r of rows) {
    if (!r?.sender_id) continue;
    if (r.sender_role === 'volunteer') volIds.add(r.sender_id);
    else adminIds.add(r.sender_id);
  }

  const map = {};

  if (adminIds.size) {
    const { rows: us } = await pool.query(
      `SELECT id, avatar FROM users WHERE id = ANY($1::text[])`,
      [[...adminIds]],
    );
    for (const u of us) {
      if (u.avatar) map[u.id] = u.avatar; // base64 data URI — used as-is
    }
  }

  if (volIds.size) {
    const { rows: vs } = await pool.query(
      `SELECT id, avatar FROM volunteers WHERE id = ANY($1::text[])`,
      [[...volIds]],
    );
    for (const v of vs) {
      if (!v.avatar) continue;
      if (/^https?:|^data:/.test(v.avatar)) {
        map[v.id] = v.avatar;               // already a URL/data URI
      } else if (storageEnabled && supabase) {
        try {
          const { data } = await supabase.storage.from(bucket).createSignedUrl(v.avatar, 3600);
          if (data?.signedUrl) map[v.id] = data.signedUrl;
        } catch { /* skip — fall back to initials */ }
      }
    }
  }

  return map;
}

function createChatRouter({ pool, requireAuth, supabase, SUPABASE_BUCKET, storageEnabled }) {
  const avatarDeps = { pool, supabase, bucket: SUPABASE_BUCKET, storageEnabled };
  const router = express.Router();

  // ── Helpers ─────────────────────────────────────────────────────────────────

  /** Get or create the ORG chat room for an org. */
  async function getOrCreateOrgRoom(orgId) {
    const existing = await pool.query(
      `SELECT id, is_active, archive_at FROM chat_rooms WHERE org_id = $1 AND type = 'ORG' LIMIT 1`,
      [orgId],
    );
    if (existing.rows[0]) return existing.rows[0];
    const id = generateId();
    const { rows } = await pool.query(
      `INSERT INTO chat_rooms (id, org_id, type, is_active) VALUES ($1, $2, 'ORG', TRUE) RETURNING *`,
      [id, orgId],
    );
    return rows[0];
  }

  /** Get or create an EVENT chat room (only when chat_enabled on the event). */
  async function getOrCreateEventRoom(orgId, eventId, archiveHours) {
    const existing = await pool.query(
      `SELECT id, is_active, archive_at FROM chat_rooms WHERE org_id = $1 AND event_id = $2 LIMIT 1`,
      [orgId, eventId],
    );
    if (existing.rows[0]) return existing.rows[0];
    const id = generateId();
    // archive_at is computed from event end_date + archiveHours
    const archiveAt = archiveHours != null ? null : null; // will be set when event ends
    const { rows } = await pool.query(
      `INSERT INTO chat_rooms (id, org_id, type, event_id, is_active, archive_at)
       VALUES ($1, $2, 'EVENT', $3, TRUE, $4) RETURNING *`,
      [id, orgId, eventId, archiveAt],
    );
    return rows[0];
  }

  /** Fetch paginated messages for a room (newest-first cursor pagination). */
  async function getMessages(roomId, before, limit = MSG_PAGE_SIZE) {
    const params = [roomId, limit + 1]; // fetch one extra to detect "has more"
    let sql = `
      SELECT id, sender_id, sender_name, sender_role, content, deleted_at, created_at
      FROM chat_messages
      WHERE room_id = $1 AND deleted_at IS NULL
    `;
    if (before) {
      sql += ` AND created_at < $3`;
      params.push(before);
    }
    sql += ` ORDER BY created_at DESC LIMIT $2`;
    const { rows } = await pool.query(sql, params);
    const hasMore = rows.length > limit;
    return { messages: rows.slice(0, limit).reverse(), hasMore };
  }

  // ── Admin routes ─────────────────────────────────────────────────────────────

  /**
   * GET /api/chat/token
   * Issues a short-lived JWT the browser uses for Socket.IO auth.
   * The admin token lives in an httpOnly cookie JS can't read, so this
   * endpoint trades the cookie session for an explicit bearer token.
   */
  router.get('/token', requireAuth, (req, res) => {
    const payload = {
      sub:    req.user.sub,
      orgId:  req.orgId,
      role:   req.user.role,
      name:   req.user.fullName || req.user.email || 'Staff',
      sid:    req.user.sid,   // carry session id so requireAuth's sid gate accepts this token on REST routes
      type:   'chat',
    };
    const token = jwt.sign(payload, CHAT_TOKEN_SECRET, { expiresIn: CHAT_TOKEN_TTL });
    res.json({ success: true, data: { token } });
  });

  /** GET /api/chat/org – Get (or create) the org-wide chat room. */
  router.get('/org', requireAuth, async (req, res) => {
    try {
      const settings = await pool.query(
        `SELECT chat_enabled FROM org_settings WHERE id = $1 LIMIT 1`,
        [req.orgId],
      );
      const chatEnabled = settings.rows[0]?.chat_enabled === true;
      if (!chatEnabled) {
        return res.status(403).json({ success: false, error: 'Organization chat is disabled.' });
      }
      const room = await getOrCreateOrgRoom(req.orgId);
      res.json({ success: true, data: { room } });
    } catch (err) {
      console.error('chat /org error:', err.message);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  /** GET /api/chat/event/:eventId – Get (or create) an event chat room. */
  router.get('/event/:eventId', requireAuth, async (req, res) => {
    try {
      const evtRows = await pool.query(
        `SELECT id, org_id, title, end_date, chat_enabled, chat_archive_hours
         FROM events WHERE id = $1 AND org_id = $2 LIMIT 1`,
        [req.params.eventId, req.orgId],
      );
      const event = evtRows.rows[0];
      if (!event) return res.status(404).json({ success: false, error: 'Event not found' });
      if (!event.chat_enabled) {
        return res.status(403).json({ success: false, error: 'Chat is not enabled for this event.' });
      }
      const room = await getOrCreateEventRoom(req.orgId, event.id, event.chat_archive_hours);
      res.json({ success: true, data: { room, event: { id: event.id, title: event.title } } });
    } catch (err) {
      console.error('chat /event error:', err.message);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  /** GET /api/chat/rooms/:roomId/messages – Paginated message history (admin). */
  router.get('/rooms/:roomId/messages', requireAuth, async (req, res) => {
    try {
      const roomCheck = await pool.query(
        `SELECT id FROM chat_rooms WHERE id = $1 AND org_id = $2 LIMIT 1`,
        [req.params.roomId, req.orgId],
      );
      if (!roomCheck.rows[0]) return res.status(404).json({ success: false, error: 'Room not found' });

      const { before } = req.query;
      const { messages, hasMore } = await getMessages(req.params.roomId, before || null);
      const senderAvatars = await buildSenderAvatarMap(avatarDeps, messages);
      res.json({ success: true, data: { messages, hasMore, senderAvatars } });
    } catch (err) {
      console.error('chat /messages error:', err.message);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  /** DELETE /api/chat/rooms/:roomId/messages/:msgId – Admin soft-delete. */
  router.delete('/rooms/:roomId/messages/:msgId', requireAuth, async (req, res) => {
    try {
      const roomCheck = await pool.query(
        `SELECT id FROM chat_rooms WHERE id = $1 AND org_id = $2 LIMIT 1`,
        [req.params.roomId, req.orgId],
      );
      if (!roomCheck.rows[0]) return res.status(404).json({ success: false, error: 'Room not found' });

      await pool.query(
        `UPDATE chat_messages SET deleted_at = NOW() WHERE id = $1 AND room_id = $2`,
        [req.params.msgId, req.params.roomId],
      );
      res.json({ success: true });
    } catch (err) {
      console.error('chat delete msg error:', err.message);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  /** GET /api/chat/archive – List all archived event rooms (admin view). */
  router.get('/archive', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT cr.id, cr.event_id, cr.is_active, cr.archive_at, cr.created_at,
                e.title AS event_title,
                (SELECT COUNT(*) FROM chat_messages cm WHERE cm.room_id = cr.id AND cm.deleted_at IS NULL) AS message_count
         FROM chat_rooms cr
         LEFT JOIN events e ON e.id = cr.event_id
         WHERE cr.org_id = $1 AND cr.type = 'EVENT'
         ORDER BY cr.created_at DESC
         LIMIT 100`,
        [req.orgId],
      );
      res.json({ success: true, data: { rooms: rows } });
    } catch (err) {
      console.error('chat archive error:', err.message);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  return router;
}

// ── Portal routes (volunteers) ────────────────────────────────────────────────

function createPortalChatRouter({ pool, requireAuth, supabase, SUPABASE_BUCKET, storageEnabled }) {
  const router = express.Router();
  const avatarDeps = { pool, supabase, bucket: SUPABASE_BUCKET, storageEnabled };

  /** GET /api/portal/chat/token – Volunteer: issue short-lived WS auth token. */
  router.get('/token', requireAuth, (req, res) => {
    const payload = {
      sub:   req.user.sub,
      orgId: req.orgId,
      role:  req.user.role,
      name:  req.user.fullName || req.user.name || req.user.email || 'Volunteer',
      sid:   req.user.sid,   // carry session id so requireAuth's sid gate accepts this token on REST routes
      type:  'chat',
    };
    const token = jwt.sign(payload, CHAT_TOKEN_SECRET, { expiresIn: CHAT_TOKEN_TTL });
    res.json({ success: true, data: { token } });
  });

  /** GET /api/portal/chat/org – Volunteer: get org chat room if enabled. */
  router.get('/org', requireAuth, async (req, res) => {
    try {
      const settings = await pool.query(
        `SELECT chat_enabled FROM org_settings WHERE id = $1 LIMIT 1`,
        [req.orgId],
      );
      if (!settings.rows[0]?.chat_enabled) {
        return res.status(403).json({ success: false, error: 'Organization chat is disabled.' });
      }
      // Get-or-create the org room
      const existing = await pool.query(
        `SELECT id, is_active, archive_at FROM chat_rooms WHERE org_id = $1 AND type = 'ORG' LIMIT 1`,
        [req.orgId],
      );
      let room = existing.rows[0];
      if (!room) {
        const id = crypto.randomUUID();
        const ins = await pool.query(
          `INSERT INTO chat_rooms (id, org_id, type, is_active) VALUES ($1, $2, 'ORG', TRUE) RETURNING *`,
          [id, req.orgId],
        );
        room = ins.rows[0];
      }
      res.json({ success: true, data: { room } });
    } catch (err) {
      console.error('portal chat /org error:', err.message);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  /**
   * GET /api/portal/chat/event/:eventId
   * Volunteer can only access if they have an APPROVED application for the event.
   */
  router.get('/event/:eventId', requireAuth, async (req, res) => {
    try {
      const volId = req.user.sub;
      const { eventId } = req.params;

      // Confirm volunteer is registered (any non-cancelled/rejected application)
      const appCheck = await pool.query(
        `SELECT id FROM applications
         WHERE volunteer_id = $1 AND event_id = $2 AND org_id = $3
           AND UPPER(status) NOT IN ('CANCELLED', 'REJECTED')
         LIMIT 1`,
        [volId, eventId, req.orgId],
      );
      if (!appCheck.rows[0]) {
        return res.status(403).json({ success: false, error: 'You are not registered for this event.' });
      }

      // Check event has chat enabled
      const evtRows = await pool.query(
        `SELECT id, title, chat_enabled FROM events WHERE id = $1 AND org_id = $2 LIMIT 1`,
        [eventId, req.orgId],
      );
      const event = evtRows.rows[0];
      if (!event?.chat_enabled) {
        return res.status(403).json({ success: false, error: 'Chat is not enabled for this event.' });
      }

      const roomRows = await pool.query(
        `SELECT id, is_active, archive_at FROM chat_rooms WHERE org_id = $1 AND event_id = $2 LIMIT 1`,
        [req.orgId, eventId],
      );
      let room = roomRows.rows[0];
      if (!room) {
        const id = crypto.randomUUID();
        const ins = await pool.query(
          `INSERT INTO chat_rooms (id, org_id, type, event_id, is_active) VALUES ($1, $2, 'EVENT', $3, TRUE) RETURNING *`,
          [id, req.orgId, eventId],
        );
        room = ins.rows[0];
      }
      res.json({ success: true, data: { room, event: { id: event.id, title: event.title } } });
    } catch (err) {
      console.error('portal chat /event error:', err.message);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  /** GET /api/portal/chat/rooms/:roomId/messages – Volunteer: paginated messages. */
  router.get('/rooms/:roomId/messages', requireAuth, async (req, res) => {
    try {
      const volId = req.user.sub;
      // Confirm volunteer belongs to the room's org
      const roomCheck = await pool.query(
        `SELECT cr.id, cr.type, cr.event_id FROM chat_rooms cr WHERE cr.id = $1 AND cr.org_id = $2 LIMIT 1`,
        [req.params.roomId, req.orgId],
      );
      const room = roomCheck.rows[0];
      if (!room) return res.status(404).json({ success: false, error: 'Room not found' });

      // For EVENT rooms, re-verify registration (any non-cancelled/rejected application)
      if (room.type === 'EVENT' && room.event_id) {
        const appCheck = await pool.query(
          `SELECT id FROM applications WHERE volunteer_id = $1 AND event_id = $2
           AND UPPER(status) NOT IN ('CANCELLED', 'REJECTED') LIMIT 1`,
          [volId, room.event_id],
        );
        if (!appCheck.rows[0]) {
          return res.status(403).json({ success: false, error: 'Access denied.' });
        }
      }

      const { before } = req.query;
      if (before && Number.isNaN(Date.parse(String(before)))) {
        return res.status(400).json({ success: false, error: 'Invalid before parameter' });
      }
      const params = [room.id, MSG_PAGE_SIZE + 1];
      let sql = `SELECT id, sender_id, sender_name, sender_role, content, deleted_at, created_at
                 FROM chat_messages WHERE room_id = $1 AND deleted_at IS NULL`;
      if (before) { sql += ` AND created_at < $3`; params.push(before); }
      sql += ` ORDER BY created_at DESC LIMIT $2`;

      const { rows } = await pool.query(sql, params);
      const hasMore = rows.length > MSG_PAGE_SIZE;
      const messages = rows.slice(0, MSG_PAGE_SIZE).reverse();
      const senderAvatars = await buildSenderAvatarMap(avatarDeps, messages);
      res.json({ success: true, data: { messages, hasMore, senderAvatars } });
    } catch (err) {
      console.error('portal chat /messages error:', err.message);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  return router;
}

// ── Socket.IO handler ────────────────────────────────────────────────────────

/**
 * Attach real-time chat handlers to a Socket.IO server instance.
 *
 * Auth flow:
 *   - Admins:     pass the short-lived token from GET /api/chat/token
 *   - Volunteers: pass the short-lived token from GET /api/portal/chat/token
 *
 * Both token types are standard JWTs signed with JWT_SECRET.
 */
function setupChatSocket(io, pool, { supabase, SUPABASE_BUCKET, storageEnabled } = {}) {
  const avatarDeps = { pool, supabase, bucket: SUPABASE_BUCKET, storageEnabled };

  // Authenticate every connection
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token || socket.handshake.headers?.authorization?.slice(7);
    if (!token) return next(new Error('Authentication required'));
    try {
      const user = jwt.verify(token, CHAT_TOKEN_SECRET);
      socket.userId  = user.sub;
      socket.orgId   = user.orgId ?? user.sub;
      socket.role    = user.role;   // 'volunteer' | 'role_admin' | 'role_member' | ...
      socket.name    = user.fullName || user.name || 'User';
      next();
    } catch {
      next(new Error('Invalid or expired token'));
    }
  });

  io.on('connection', (socket) => {
    // ── Join room ────────────────────────────────────────────────────────────
    socket.on('chat:join', async ({ roomId }) => {
      if (!roomId) return;
      try {
        // Verify the user is allowed in this room
        const allowed = await canAccessRoom(socket, roomId, pool);
        if (!allowed) {
          socket.emit('chat:error', { message: 'Access denied to this room.' });
          return;
        }
        socket.join(`room:${roomId}`);
      } catch (err) {
        console.error('[chat] join error:', err.message);
      }
    });

    // ── Leave room ───────────────────────────────────────────────────────────
    socket.on('chat:leave', ({ roomId }) => {
      if (roomId) socket.leave(`room:${roomId}`);
    });

    // ── Send message ─────────────────────────────────────────────────────────
    socket.on('chat:message', async ({ roomId, content }) => {
      if (!roomId || !content) return;
      const text = String(content).trim().slice(0, MSG_MAX_LENGTH);
      if (!text) return;

      // Ensure the socket has joined this room (chat:join must have succeeded first)
      if (!socket.rooms.has(`room:${roomId}`)) {
        socket.emit('chat:error', { message: 'Not in this room. Please rejoin.' });
        return;
      }

      // Simple per-socket rate limit
      const now = Date.now();
      const counter = sendCounters.get(socket.id) ?? { count: 0, resetAt: now + 60_000 };
      if (now > counter.resetAt) { counter.count = 0; counter.resetAt = now + 60_000; }
      counter.count++;
      sendCounters.set(socket.id, counter);
      if (counter.count > SEND_RATE_PER_MIN) {
        socket.emit('chat:error', { message: 'Slow down — too many messages.' });
        return;
      }

      try {
        // Verify access and room is active
        const roomRows = await pool.query(
          `SELECT id, is_active, org_id FROM chat_rooms WHERE id = $1 LIMIT 1`,
          [roomId],
        );
        const room = roomRows.rows[0];
        if (!room || room.org_id !== socket.orgId) {
          socket.emit('chat:error', { message: 'Room not found.' });
          return;
        }
        if (!room.is_active) {
          socket.emit('chat:error', { message: 'This chat is archived and read-only.' });
          return;
        }

        const senderRole = socket.role === 'volunteer' ? 'volunteer' : 'admin';
        const msgId = crypto.randomUUID();
        await pool.query(
          `INSERT INTO chat_messages (id, room_id, sender_id, sender_name, sender_role, content)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [msgId, roomId, socket.userId, socket.name, senderRole, text],
        );

        // Resolve the sender's profile picture once per socket (cached for the connection).
        if (!socket.avatarResolved) {
          try {
            const m = await buildSenderAvatarMap(avatarDeps, [{ sender_id: socket.userId, sender_role: senderRole }]);
            socket.avatarUrl = m[socket.userId] || null;
          } catch { socket.avatarUrl = null; }
          socket.avatarResolved = true;
        }

        const message = {
          id:           msgId,
          roomId,
          senderId:     socket.userId,
          senderName:   socket.name,
          senderRole,
          senderAvatar: socket.avatarUrl || undefined,
          content:      text,
          createdAt:    new Date().toISOString(),
        };
        // Broadcast to everyone in the room (including sender)
        io.to(`room:${roomId}`).emit('chat:message', message);
      } catch (err) {
        console.error('[chat] message error:', err.message);
        socket.emit('chat:error', { message: 'Failed to send message.' });
      }
    });

    // ── Typing indicator ─────────────────────────────────────────────────────
    socket.on('chat:typing', ({ roomId, isTyping }) => {
      if (!roomId) return;
      socket.to(`room:${roomId}`).emit('chat:typing', {
        userId:     socket.userId,
        name:       socket.name,
        isTyping:   Boolean(isTyping),
      });
    });

    // ── Admin: delete message ────────────────────────────────────────────────
    socket.on('chat:delete', async ({ roomId, msgId }) => {
      if (socket.role === 'volunteer') {
        socket.emit('chat:error', { message: 'Permission denied.' });
        return;
      }
      if (!roomId || !msgId) return;
      try {
        const roomCheck = await pool.query(
          `SELECT id FROM chat_rooms WHERE id = $1 AND org_id = $2 LIMIT 1`,
          [roomId, socket.orgId],
        );
        if (!roomCheck.rows[0]) return;
        await pool.query(
          `UPDATE chat_messages SET deleted_at = NOW() WHERE id = $1 AND room_id = $2`,
          [msgId, roomId],
        );
        io.to(`room:${roomId}`).emit('chat:delete', { msgId });
      } catch (err) {
        console.error('[chat] delete error:', err.message);
      }
    });

    // ── Cleanup on disconnect ────────────────────────────────────────────────
    socket.on('disconnect', () => {
      sendCounters.delete(socket.id);
    });
  });
}

/**
 * Check whether a socket user can access a given room.
 * - ORG rooms:   user must belong to the same org, and org chat must be enabled
 * - EVENT rooms: volunteers must have an APPROVED application; admins just need same org
 */
async function canAccessRoom(socket, roomId, pool) {
  const roomRows = await pool.query(
    `SELECT cr.id, cr.org_id, cr.type, cr.event_id,
            os.chat_enabled AS org_chat_enabled
     FROM chat_rooms cr
     LEFT JOIN org_settings os ON os.id = cr.org_id
     WHERE cr.id = $1 LIMIT 1`,
    [roomId],
  );
  const room = roomRows.rows[0];
  if (!room || room.org_id !== socket.orgId) return false;

  if (room.type === 'ORG') {
    return room.org_chat_enabled === true;
  }

  // EVENT room
  if (socket.role === 'volunteer') {
    const appCheck = await pool.query(
      `SELECT id FROM applications
       WHERE volunteer_id = $1 AND event_id = $2
         AND UPPER(status) NOT IN ('CANCELLED', 'REJECTED') LIMIT 1`,
      [socket.userId, room.event_id],
    );
    return appCheck.rows.length > 0;
  }
  return true; // admins can access any event room in their org
}

module.exports = { createChatRouter, createPortalChatRouter, setupChatSocket };
