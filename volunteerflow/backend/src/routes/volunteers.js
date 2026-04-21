const express = require('express');
const { validate, schemas } = require('../middleware/validate');
const { parseUserAgent } = require('../middleware');
const { trackEvent } = require('../services/analyticsTracker');

module.exports = function createVolunteersRouter({
  pool,
  requireAuth,
  requirePlan,
  parseIntParam,
  generateId,
  mapVolunteer,
  logAudit,
  fireWebhooks,
  fireChatNotifications,
  fireCrmSync,
  fireQboVendorSync,
  jsn,
  pick,
  buildSet,
  storageEnabled,
  supabase,
  SUPABASE_BUCKET,
  VOLUNTEER_STATUSES,
  VOLUNTEER_UPDATABLE,
  VOLUNTEER_COL_MAP,
  VOLUNTEER_JSONB,
  sendEmail,
  buildFrom,
  getOrgSettings,
}) {
  const crypto = require('crypto');
  const router = express.Router();

  // ===== VOLUNTEERS CRUD =====

  // Returns all unique tags used by this org's volunteers (for autocomplete/filtering)
  router.get('/tags', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT DISTINCT jsonb_array_elements_text(tags) AS tag
         FROM volunteers WHERE org_id = $1 ORDER BY tag`,
        [req.orgId]
      );
      res.json({ success: true, data: rows.map(r => r.tag) });
    } catch (err) {
      console.error('GET /tags error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch tags' });
    }
  });

  router.get('/', requireAuth, async (req, res) => {
    try {
      const page = parseIntParam(req.query.page, 1, 1);
      const limit = parseIntParam(req.query.limit, 10, 1, 500);
      const { search, status, sort } = req.query;

      const conditions = [`org_id = $1`];
      const params = [req.orgId];
      let idx = 2;

      // Location filter: restricted users see only their location; admins can pass ?locationId=
      const locFilter = req.locationFilter || (req.query.locationId && typeof req.query.locationId === 'string' ? req.query.locationId : null);
      if (locFilter) {
        conditions.push(`location_id = $${idx++}`);
        params.push(locFilter);
      }

      if (search && typeof search === 'string') {
        const s = `%${search.toLowerCase()}%`;
        conditions.push(`(LOWER(first_name || ' ' || last_name) LIKE $${idx} OR LOWER(email) LIKE $${idx + 1})`);
        params.push(s, s);
        idx += 2;
      }
      if (status && typeof status === 'string') {
        conditions.push(`status = $${idx++}`);
        params.push(status);
      }

      const orderBy = sort === 'hours_desc' ? 'hours_contributed DESC' : 'created_at DESC';
      const where = `WHERE ${conditions.join(' AND ')}`;
      const countRes = await pool.query(`SELECT COUNT(*) FROM volunteers ${where}`, params);
      const total = parseInt(countRes.rows[0].count, 10);

      const dataRes = await pool.query(
        `SELECT * FROM volunteers ${where} ORDER BY ${orderBy} LIMIT $${idx} OFFSET $${idx + 1}`,
        [...params, limit, (page - 1) * limit]
      );

      const volunteers = dataRes.rows.map(mapVolunteer);
      if (storageEnabled) {
        const paths = volunteers.filter(v => v.avatar).map(v => v.avatar);
        if (paths.length) {
          const { data: signed } = await supabase.storage.from(SUPABASE_BUCKET).createSignedUrls(paths, 3600);
          const urlMap = Object.fromEntries((signed ?? []).map(s => [s.path, s.signedUrl]));
          volunteers.forEach(v => { if (v.avatar) v.avatarUrl = urlMap[v.avatar] ?? null; });
        }
      }
      res.json({
        success: true,
        data: volunteers,
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      });
    } catch (err) {
      console.error('GET / error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch volunteers' });
    }
  });

  router.get('/:id', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query('SELECT * FROM volunteers WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
      if (!rows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });
      const vol = mapVolunteer(rows[0]);
      if (vol.avatar && storageEnabled) {
        const { data: signed } = await supabase.storage.from(SUPABASE_BUCKET).createSignedUrl(vol.avatar, 3600);
        vol.avatarUrl = signed?.signedUrl ?? null;
      }
      res.json({ success: true, data: vol });
    } catch (err) {
      console.error('GET /:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch volunteer' });
    }
  });

  router.post('/', requireAuth, validate(schemas.volunteer.create), async (req, res) => {
    try {
      const { firstName, lastName, email, phone, location, joinDate, avatar, skills, status } = req.body;

      if (!firstName || typeof firstName !== 'string' || !firstName.trim()) {
        return res.status(400).json({ success: false, error: 'firstName is required' });
      }
      if (!lastName || typeof lastName !== 'string' || !lastName.trim()) {
        return res.status(400).json({ success: false, error: 'lastName is required' });
      }
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ success: false, error: 'A valid email is required' });
      }
      if (status && !VOLUNTEER_STATUSES.includes(status)) {
        return res.status(400).json({ success: false, error: `status must be one of: ${VOLUNTEER_STATUSES.join(', ')}` });
      }

      const id = generateId();
      const { rows } = await pool.query(
        `INSERT INTO volunteers
           (id, org_id, first_name, last_name, email, phone, location, join_date, avatar, skills, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
        [
          id,
          req.orgId,
          firstName.trim(),
          lastName.trim(),
          email.trim().toLowerCase(),
          typeof phone === 'string' ? phone.trim() : '',
          typeof location === 'string' ? location.trim() : '',
          typeof joinDate === 'string' ? joinDate : new Date().toISOString().split('T')[0],
          typeof avatar === 'string' ? avatar : '',
          jsn(Array.isArray(skills) ? skills.filter((s) => typeof s === 'string') : []),
          status || 'PENDING',
        ]
      );
      const v = rows[0];
      logAudit({ req, category: 'volunteer', verb: 'created',
        resource: `${v.first_name} ${v.last_name}`,
        detail: `New volunteer profile created (${v.email})` });
      trackEvent(pool, req.orgId, req.user.sub, 'volunteer_created', { volunteerId: v.id });
      fireWebhooks(pool, req.orgId, 'volunteer.created', mapVolunteer(v)).catch(() => {});
      fireChatNotifications(pool, req.orgId, 'volunteer.created', mapVolunteer(v)).catch(() => {});
      fireCrmSync(pool, req.orgId, mapVolunteer(v), 'create').catch(() => {});
      fireQboVendorSync(pool, req.orgId, mapVolunteer(v), 'create').catch(() => {});
      res.status(201).json({ success: true, data: mapVolunteer(v), message: 'Volunteer created' });
    } catch (err) {
      console.error('POST / error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to create volunteer' });
    }
  });

  router.put('/:id', requireAuth, validate(schemas.volunteer.update), async (req, res) => {
    try {
      const existing = await pool.query('SELECT id FROM volunteers WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
      if (!existing.rows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });

      const updates = pick(req.body, VOLUNTEER_UPDATABLE);
      if (updates.status && !VOLUNTEER_STATUSES.includes(updates.status)) {
        return res.status(400).json({ success: false, error: `status must be one of: ${VOLUNTEER_STATUSES.join(', ')}` });
      }
      if (updates.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(updates.email)) {
        return res.status(400).json({ success: false, error: 'Invalid email address' });
      }

      const { sets, params, nextIdx } = buildSet(updates, VOLUNTEER_COL_MAP, VOLUNTEER_JSONB);
      if (!sets.length) return res.status(400).json({ success: false, error: 'No valid fields to update' });

      params.push(req.params.id);
      params.push(req.orgId);
      const { rows } = await pool.query(
        `UPDATE volunteers SET ${sets.join(', ')} WHERE id = $${nextIdx} AND org_id = $${nextIdx + 1} RETURNING *`,
        params
      );
      const v = rows[0];
      const changedFields = Object.keys(updates).join(', ');
      logAudit({ req, category: 'volunteer', verb: 'updated',
        resource: `${v.first_name} ${v.last_name}`,
        detail: `Updated fields: ${changedFields}` });
      const volWhEvent = updates.status === 'ACTIVE' ? 'volunteer.approved'
        : updates.status === 'INACTIVE' ? 'volunteer.rejected'
        : 'volunteer.updated';
      const crmAction = updates.status === 'ACTIVE' ? 'approve'
        : updates.status === 'INACTIVE' ? 'unsubscribe'
        : null;
      fireWebhooks(pool, req.orgId, volWhEvent, mapVolunteer(v)).catch(() => {});
      fireChatNotifications(pool, req.orgId, volWhEvent, mapVolunteer(v)).catch(() => {});
      if (crmAction) fireCrmSync(pool, req.orgId, mapVolunteer(v), crmAction).catch(() => {});
      if (crmAction) fireQboVendorSync(pool, req.orgId, mapVolunteer(v), crmAction).catch(() => {});
      res.json({ success: true, data: mapVolunteer(v), message: 'Volunteer updated' });
    } catch (err) {
      console.error('PUT /:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to update volunteer' });
    }
  });

  router.patch('/:id/leader', requireAuth, requirePlan('impact'), validate(schemas.volunteer.setLeader), async (req, res) => {
    try {
      const { isLeader } = req.body;
      if (typeof isLeader !== 'boolean') return res.status(400).json({ success: false, error: 'isLeader must be a boolean' });
      const { rows } = await pool.query(
        'UPDATE volunteers SET is_leader = $1 WHERE id = $2 AND org_id = $3 RETURNING *',
        [isLeader, req.params.id, req.orgId]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });
      logAudit({ req, category: 'volunteer', verb: 'updated',
        resource: `${rows[0].first_name} ${rows[0].last_name}`,
        detail: isLeader ? 'Designated as leader/captain' : 'Removed leader/captain designation' });
      res.json({ success: true, data: mapVolunteer(rows[0]) });
    } catch (err) {
      console.error('PATCH /:id/leader error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to update leader status' });
    }
  });

  router.delete('/:id', requireAuth, async (req, res) => {
    try {
      const { rows: volRows } = await pool.query('SELECT first_name, last_name FROM volunteers WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
      const { rowCount } = await pool.query('DELETE FROM volunteers WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
      if (!rowCount) return res.status(404).json({ success: false, error: 'Volunteer not found' });
      if (volRows.length) {
        logAudit({ req, category: 'volunteer', verb: 'deleted',
          resource: `${volRows[0].first_name} ${volRows[0].last_name}`,
          detail: 'Volunteer profile permanently deleted' });
      }
      res.json({ success: true, message: 'Volunteer deleted' });
    } catch (err) {
      console.error('DELETE /:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to delete volunteer' });
    }
  });

  // ===== VOLUNTEER PORTAL SESSION MANAGEMENT (admin-facing) =====

  // GET /api/volunteers/:id/sessions — list active portal sessions for a volunteer
  router.get('/:id/sessions', requireAuth, async (req, res) => {
    try {
      const { rows: volRows } = await pool.query(
        'SELECT id FROM volunteers WHERE id = $1 AND org_id = $2',
        [req.params.id, req.orgId]
      );
      if (!volRows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });

      const { rows } = await pool.query(
        'SELECT id, ip_address, user_agent, created_at, last_seen FROM volunteer_sessions WHERE volunteer_id = $1 ORDER BY last_seen DESC',
        [req.params.id]
      );
      res.json({ success: true, data: rows.map(s => ({
        id: s.id,
        device:    parseUserAgent(s.user_agent),
        ipAddress: s.ip_address,
        createdAt: s.created_at,
        lastSeen:  s.last_seen,
      })) });
    } catch (err) {
      console.error('GET /api/volunteers/:id/sessions error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch sessions' });
    }
  });

  // DELETE /api/volunteers/:id/sessions/:sessionId — revoke a specific portal session
  router.delete('/:id/sessions/:sessionId', requireAuth, async (req, res) => {
    try {
      // Confirm the volunteer belongs to this org before touching their sessions
      const { rows: volRows } = await pool.query(
        'SELECT id FROM volunteers WHERE id = $1 AND org_id = $2',
        [req.params.id, req.orgId]
      );
      if (!volRows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });

      const { rowCount } = await pool.query(
        'DELETE FROM volunteer_sessions WHERE id = $1 AND volunteer_id = $2',
        [req.params.sessionId, req.params.id]
      );
      if (!rowCount) return res.status(404).json({ success: false, error: 'Session not found' });
      logAudit({ req, category: 'auth', verb: 'revoke', resource: 'VolunteerSession', detail: req.params.sessionId });
      res.json({ success: true });
    } catch (err) {
      console.error('DELETE /api/volunteers/:id/sessions/:sessionId error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to revoke session' });
    }
  });

  // POST /api/volunteers/invite-batch — send portal invite emails to a list of addresses
  router.post('/invite-batch', requireAuth, async (req, res) => {
    try {
      const { emails } = req.body;
      if (!Array.isArray(emails) || !emails.length) {
        return res.status(400).json({ success: false, error: 'No valid emails provided' });
      }
      const valid = emails.map(e => String(e).trim().toLowerCase()).filter(e => e.includes('@')).slice(0, 100);
      if (!valid.length) return res.status(400).json({ success: false, error: 'No valid emails provided' });

      const orgCfg = await getOrgSettings(req.orgId).catch(() => ({}));
      const from = buildFrom(orgCfg || {});
      const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');

      const results = await Promise.allSettled(valid.map(async (email) => {
        const token = crypto.randomBytes(32).toString('hex');
        const expires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
        const volId = generateId();

        await pool.query(
          `INSERT INTO volunteers (id, org_id, email, status, join_date, portal_invite_token, portal_invite_expires)
           VALUES ($1, $2, $3, 'PENDING', NOW()::date, $4, $5)
           ON CONFLICT (email, org_id) DO UPDATE SET
             portal_invite_token   = EXCLUDED.portal_invite_token,
             portal_invite_expires = EXCLUDED.portal_invite_expires`,
          [volId, req.orgId, email, token, expires]
        );

        const setupUrl = `${frontendUrl}/volunteer-portal?setup=${token}`;
        const orgName = orgCfg.orgName || orgCfg.name || 'Your organization';
        await sendEmail(
          email,
          `You've been invited to join ${orgName} on VolunteerFlow`,
          `You've been invited to volunteer with ${orgName}.\n\nClick the link below to set up your account and get started:\n\n${setupUrl}\n\nThis link expires in 7 days.\n\n— The VolunteerFlow Team`,
          from,
          `<p>You've been invited to volunteer with <strong>${orgName}</strong>.</p>
           <p><a href="${setupUrl}" style="background:#10b981;color:white;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:600;display:inline-block;margin:16px 0">Set up your account</a></p>
           <p style="color:#64748b;font-size:13px">This link expires in 7 days. If you weren't expecting this, you can ignore this email.</p>`
        );
      }));

      const failed = results.filter(r => r.status === 'rejected').length;
      logAudit({ req, category: 'volunteer', verb: 'invite-batch', resource: 'volunteers', detail: `Invited ${valid.length - failed}/${valid.length} volunteers` });
      res.json({ success: true, sent: valid.length - failed, failed });
    } catch (err) {
      console.error('POST /volunteers/invite-batch error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to send invites' });
    }
  });

  return router;
};
