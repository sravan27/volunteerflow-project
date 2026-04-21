'use strict';
const express = require('express');
const { randomUUID } = require('crypto');
const { requireStaffAuth, requirePermission, validateSupportSession, logStaffAudit } = require('./middleware');

module.exports = function staffOrgsRouter(pool) {
  const router = express.Router();

  // GET / — search orgs
  router.get('/', requireStaffAuth(pool), requirePermission('orgs.view', pool), async (req, res) => {
    try {
      const { q = '', plan, status, rep } = req.query;
      const page = Number(req.query.page) || 1;
      // Issue 3: cap limit at 100
      const limit = Math.min(parseInt(req.query.limit) || 20, 100);
      const offset = (page - 1) * limit;

      const conditions = [];
      const params = [];

      if (q) {
        const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        // M2: trim before escape so whitespace doesn't skew ILIKE results; E3: cap length to bound pattern size
        const trimmedQ = q.trim().slice(0, 200);
        // Escape LIKE metacharacters to prevent wildcard amplification
        const safeQ = trimmedQ.replace(/[%_\\]/g, '\\$&');
        params.push(`%${safeQ}%`);
        const likeIdx = params.length;
        // C2: only add UUID clause when input is a valid UUID — prevents 500 from PG cast error
        let idClause = '';
        if (UUID_RE.test(trimmedQ)) {
          params.push(trimmedQ);
          idClause = ` OR u.id = $${params.length}`;
        }
        conditions.push(`(u.org_name ILIKE $${likeIdx} ESCAPE '\\' OR u.email ILIKE $${likeIdx} ESCAPE '\\' OR u.contact_name ILIKE $${likeIdx} ESCAPE '\\'${idClause})`);
      }
      if (plan) {
        params.push(plan);
        conditions.push(`u.plan = $${params.length}`);
      }
      if (status) {
        params.push(status);
        conditions.push(`u.status = $${params.length}`);
      }
      if (rep) {
        params.push(rep);
        conditions.push(`u.assigned_rep = $${params.length}`);
      }

      const { tag } = req.query;
      if (tag === 'Trial Ending Soon') {
        conditions.push(`u.status = 'trial' AND u.trial_end_date <= NOW() + INTERVAL '3 days' AND u.trial_end_date >= NOW()`);
      } else if (tag === 'Inactive') {
        conditions.push(`u.activity_score < 20 AND (u.last_login IS NULL OR u.last_login < NOW() - INTERVAL '14 days')`);
      } else if (tag === 'High Value') {
        conditions.push(`u.paid_status = true AND u.activity_score >= 70`);
      } else if (tag === 'Hot Lead') {
        conditions.push(`u.status = 'trial' AND u.activity_score >= 50`);
      }

      const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

      const orgsResult = await pool.query(`
        SELECT u.id, u.org_name, u.email, u.contact_name, u.plan, u.status, u.created_at, u.last_login, u.activity_score,
               u.trial_end_date, u.lifetime_access
        FROM users u
        ${where}
        ORDER BY u.created_at DESC
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}
      `, [...params, limit, offset]);

      const countResult = await pool.query(`SELECT COUNT(*) as total FROM users u ${where}`, params);
      const total = Number(countResult.rows[0].total);

      logStaffAudit(pool, {
        staffUserId: req.staff.staffId, staffUserName: req.staff.name, staffRole: req.staff.roleId,
        category: 'orgs', action: 'search',
        metadata: { q, plan, status, rep, page, limit },
        ipAddress: req.ip, staffSessionId: req.staff.sessionId,
      }).catch(e => console.error('[staff/audit] failed:', e.message));

      // Issue 2: include pages in response
      res.json({ orgs: orgsResult.rows, total, page, limit, pages: Math.ceil(total / limit) });
    } catch (err) {
      console.error('[staff/orgs] error:', err.message);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });

  // GET /:id — org detail
  router.get('/:id', requireStaffAuth(pool), requirePermission('orgs.view', pool), async (req, res) => {
    try {
      const { id } = req.params;
      const result = await pool.query(`
        SELECT
          id, email, full_name, org_name, contact_name, contact_email,
          plan, billing_cycle, plan_updated_at, subscription_status, billing_provider,
          stripe_customer_id, paypal_subscription_id,
          status, role, org_id, location_id, location_restricted,
          onboarding_completed, created_at, last_login, activity_score,
          trial_end_date, trial_extended_count, trial_extended_at, trial_extended_by,
          lifetime_access, lifetime_access_granted_at, lifetime_access_granted_by,
          lifetime_access_revoked_at, lifetime_access_revoked_by,
          assigned_rep, referral_source, paid_status,
          two_factor_enabled,
          is_nonprofit, has_501c, tax_exempt, ein_number, tax_form_path,
          billing_info, payment_method, tax_id, internal_notes, custom_price_cents
        FROM users WHERE id = $1
      `, [id]);
      if (!result.rows[0]) return res.status(404).json({ error: 'Org not found' });

      const org = { ...result.rows[0] };
      if (!req.staff.permissions.includes('orgs.view_sensitive')) {
        delete org.billing_info;
        delete org.payment_method;
        delete org.tax_id;
        delete org.internal_notes;
        delete org.stripe_customer_id;
        delete org.paypal_subscription_id;
        delete org.custom_price_cents;
      }

      logStaffAudit(pool, {
        staffUserId: req.staff.staffId, staffUserName: req.staff.name, staffRole: req.staff.roleId,
        targetOrgId: id, targetOrgName: org.org_name,
        category: 'orgs', action: 'viewed',
        ipAddress: req.ip, staffSessionId: req.staff.sessionId,
      }).catch(e => console.error('[staff/audit] failed:', e.message));

      res.json({ org });
    } catch (err) {
      console.error('[staff/orgs] error:', err.message);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });

  // PATCH /:id — edit org fields
  router.patch('/:id', requireStaffAuth(pool), requirePermission('orgs.edit_basic', pool), async (req, res) => {
    try {
      const { id } = req.params;
      const orgResult = await pool.query(
        'SELECT id, org_name, plan, status, contact_name, contact_email, custom_price_cents FROM users WHERE id = $1',
        [id]
      );
      if (!orgResult.rows[0]) return res.status(404).json({ error: 'Org not found' });
      const before = orgResult.rows[0];

      // Field-level permission checks — only columns that exist on the users table
      const fieldPermissions = {
        plan:               'orgs.edit_plan',
        status:             'orgs.edit_status',
        org_name:           'orgs.edit_basic',
        contact_name:       'orgs.edit_contact',
        contact_email:      'orgs.edit_contact',
        custom_price_cents: 'orgs.edit_billing',
      };

      // Check each submitted field's required permission
      for (const [field, requiredPerm] of Object.entries(fieldPermissions)) {
        if (req.body[field] !== undefined && !req.staff.permissions.includes(requiredPerm)) {
          return res.status(403).json({ error: 'Insufficient permissions', required: requiredPerm });
        }
      }

      // Collect updates for allowed fields
      const allowed = Object.keys(fieldPermissions);
      const updates = {};
      for (const key of allowed) {
        if (req.body[key] !== undefined) updates[key] = req.body[key];
      }
      if (Object.keys(updates).length === 0) return res.status(400).json({ error: 'No valid fields to update' });

      const setClauses = Object.keys(updates).map((k, i) => `${k} = $${i + 2}`).join(', ');
      const values = [id, ...Object.values(updates)];
      await pool.query(`UPDATE users SET ${setClauses} WHERE id = $1`, values);

      const fieldChanges = {};
      for (const key of Object.keys(updates)) {
        fieldChanges[key] = { before: before[key], after: updates[key] };
      }

      logStaffAudit(pool, {
        staffUserId: req.staff.staffId, staffUserName: req.staff.name, staffRole: req.staff.roleId,
        targetOrgId: id, targetOrgName: before.org_name,
        category: 'orgs', action: 'edited', fieldChanges,
        ipAddress: req.ip, staffSessionId: req.staff.sessionId,
      }).catch(e => console.error('[staff/audit] failed:', e.message));

      const updatedResult = await pool.query(`
        SELECT
          id, email, full_name, org_name, contact_name, contact_email,
          plan, billing_cycle, plan_updated_at, subscription_status, billing_provider,
          status, role, org_id, created_at, last_login, activity_score,
          trial_end_date, trial_extended_count, lifetime_access,
          assigned_rep, referral_source, paid_status,
          two_factor_enabled, custom_price_cents
        FROM users WHERE id = $1
      `, [id]);
      if (!updatedResult.rows[0]) return res.status(404).json({ error: 'Org not found' });
      const responseOrg = { ...updatedResult.rows[0] };
      if (!req.staff.permissions.includes('orgs.view_sensitive')) {
        delete responseOrg.custom_price_cents;
      }
      res.json({ org: responseOrg });
    } catch (err) {
      console.error('[staff/orgs] error:', err.message);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });

  // DELETE /:id — permanently delete an org (system owner only)
  router.delete('/:id', requireStaffAuth(pool), async (req, res) => {
    // M-1 fix: role_owner is not sufficient — only isSystemOwner confers irreversible delete power.
    if (req.staff.isSystemOwner !== true) {
      return res.status(403).json({ error: 'Only the system owner can delete organizations.' });
    }
    const { id } = req.params;
    const client = await pool.connect();
    try {
      const { rows } = await client.query('SELECT org_name, email FROM users WHERE id = $1', [id]);
      if (!rows.length) return res.status(404).json({ error: 'Organization not found.' });
      const { org_name, email } = rows[0];

      await client.query('BEGIN');

      // Core business data — org_id column has no REFERENCES/CASCADE FK on volunteers, events, applications.
      // org_notes has ON DELETE CASCADE via staff schema but is included here for explicitness.
      await client.query('DELETE FROM volunteers          WHERE org_id = $1', [id]);
      await client.query('DELETE FROM events              WHERE org_id = $1', [id]);
      await client.query('DELETE FROM applications        WHERE org_id = $1', [id]);
      await client.query('DELETE FROM org_notes           WHERE org_id = $1', [id]);

      // Phase 3 tables — no CASCADE FK on org_id; orphan rows would remain otherwise.
      // approval_workflows cascades to approval_steps; approval_requests cascades to approval_request_steps.
      await client.query('DELETE FROM user_devices        WHERE org_id = $1', [id]);
      await client.query('DELETE FROM forced_logouts      WHERE org_id = $1', [id]);
      await client.query('DELETE FROM field_permissions   WHERE org_id = $1', [id]);
      await client.query('DELETE FROM user_access_scopes  WHERE org_id = $1', [id]);
      await client.query('DELETE FROM approval_requests   WHERE org_id = $1', [id]);
      await client.query('DELETE FROM approval_workflows  WHERE org_id = $1', [id]);

      // C-3 fix: delete team member rows (users whose org_id = this org's owner id) before the owner row.
      await client.query('DELETE FROM users               WHERE org_id = $1', [id]);

      // Org settings row (id = org owner id) and the owner user row itself.
      await client.query('DELETE FROM org_settings        WHERE id     = $1', [id]);
      await client.query('DELETE FROM users               WHERE id     = $1', [id]);

      await client.query('COMMIT');

      logStaffAudit(pool, {
        staffUserId:   req.staff.staffId,
        staffUserName: req.staff.name,
        staffRole:     req.staff.roleId,
        targetOrgId:   id,
        targetOrgName: org_name,
        category:      'orgs',
        action:        'deleted',
        fieldChanges:  { deleted: { before: { org_name, email }, after: null } },
        ipAddress:     req.ip,
        staffSessionId: req.staff.sessionId,
      }).catch(e => console.error('[staff/audit] failed:', e.message));

      res.json({ ok: true, deleted: { orgId: id, orgName: org_name } });
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      console.error('[staff/orgs] delete error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    } finally {
      client.release();
    }
  });

  // GET /:id/notes — paginated notes (WHERE is_deleted = false)
  router.get('/:id/notes', requireStaffAuth(pool), requirePermission('notes.view', pool), async (req, res) => {
    try {
      const { id } = req.params;
      const limit = Math.min(parseInt(req.query.limit) || 20, 100);
      const page = parseInt(req.query.page) || 1;
      const offset = (page - 1) * limit;
      const result = await pool.query(
        `SELECT n.*, su.full_name as created_by_name FROM org_notes n
         JOIN staff_users su ON su.id = n.created_by
         WHERE n.org_id = $1 AND n.is_deleted = false
         ORDER BY n.created_at DESC LIMIT $2 OFFSET $3`,
        [id, limit, offset]
      );
      const countResult = await pool.query('SELECT COUNT(*) as total FROM org_notes WHERE org_id = $1 AND is_deleted = false', [id]);
      res.json({ notes: result.rows, total: Number(countResult.rows[0].total) });
    } catch (err) {
      console.error('[staff/orgs] error:', err.message);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });

  // POST /:id/notes — create note
  router.post('/:id/notes', requireStaffAuth(pool), requirePermission('notes.create', pool), async (req, res) => {
    try {
      const { id } = req.params;
      const { content, is_important = false, tags = [] } = req.body;
      if (!content?.trim()) return res.status(400).json({ error: 'content is required' });
      if (content.trim().length > 10000) return res.status(400).json({ error: 'content must be 10,000 characters or fewer' });
      const noteId = `note_${randomUUID()}`;
      await pool.query(
        'INSERT INTO org_notes (id, org_id, created_by, content, is_important, tags) VALUES ($1,$2,$3,$4,$5,$6)',
        [noteId, id, req.staff.staffId, content.trim(), is_important, tags]
      );
      logStaffAudit(pool, {
        staffUserId: req.staff.staffId, staffUserName: req.staff.name, staffRole: req.staff.roleId,
        targetOrgId: id, category: 'notes', action: 'created',
        resourceType: 'note', resourceId: noteId,
        ipAddress: req.ip, staffSessionId: req.staff.sessionId,
      }).catch(e => console.error('[staff/audit] failed:', e.message));
      res.json({ ok: true, noteId });
    } catch (err) {
      console.error('[staff/orgs] error:', err.message);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });

  // PATCH /:id/notes/:nid — edit note
  // Fix 3: no requirePermission middleware — auth gap between notes.edit_own and notes.edit_any handled inside
  router.patch('/:id/notes/:nid',
    requireStaffAuth(pool),
    // NO requirePermission here — handled inside
    async (req, res) => {
      try {
        const permissions = req.staff.permissions || [];
        if (!permissions.includes('notes.edit_own') && !permissions.includes('notes.edit_any')) {
          return res.status(403).json({ error: 'Forbidden' });
        }

        const { id, nid } = req.params;

        // Fetch the note
        const noteResult = await pool.query(
          'SELECT * FROM org_notes WHERE id = $1 AND org_id = $2 AND is_deleted = false',
          [nid, id]
        );
        if (!noteResult.rows.length) return res.status(404).json({ error: 'Note not found' });
        const note = noteResult.rows[0];

        // Ownership check: edit_own requires own note; edit_any bypasses
        if (!permissions.includes('notes.edit_any') && note.created_by !== req.staff.staffId) {
          return res.status(403).json({ error: 'Insufficient permissions', required: 'notes.edit_any' });
        }

        const { content, is_important, tags } = req.body;
        if (content !== undefined && content !== null) {
          if (!content.trim()) return res.status(400).json({ error: 'content cannot be empty' });
          if (content.trim().length > 10000) return res.status(400).json({ error: 'content must be 10,000 characters or fewer' });
        }
        await pool.query(
          'UPDATE org_notes SET content = COALESCE($1, content), is_important = COALESCE($2, is_important), tags = COALESCE($3, tags), updated_at = NOW(), updated_by = $4 WHERE id = $5',
          [content ?? null, is_important ?? null, tags ?? null, req.staff.staffId, nid]
        );
        res.json({ ok: true });
      } catch (err) {
        console.error('[staff/orgs] notes patch error:', err.message);
        return res.status(500).json({ error: 'Internal server error' });
      }
    }
  );

  // DELETE /:id/notes/:nid — soft delete (set is_deleted = true)
  router.delete('/:id/notes/:nid', requireStaffAuth(pool), requirePermission('notes.delete', pool), async (req, res) => {
    try {
      const { id, nid } = req.params;
      const noteResult = await pool.query('SELECT id FROM org_notes WHERE id = $1 AND org_id = $2 AND is_deleted = false', [nid, id]);
      if (!noteResult.rows[0]) return res.status(404).json({ error: 'Note not found' });
      await pool.query('UPDATE org_notes SET is_deleted = true, updated_at = NOW(), updated_by = $1 WHERE id = $2', [req.staff.staffId, nid]);
      logStaffAudit(pool, {
        staffUserId: req.staff.staffId, staffUserName: req.staff.name, staffRole: req.staff.roleId,
        category: 'notes', action: 'deleted', resourceType: 'note', resourceId: nid,
        ipAddress: req.ip, staffSessionId: req.staff.sessionId,
      }).catch(e => console.error('[staff/audit] failed:', e.message));
      res.json({ ok: true });
    } catch (err) {
      console.error('[staff/orgs] error:', err.message);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });

  // ─── Support View Routes (require active support session) ────────────────────

  // GET /:id/dashboard-stats
  router.get('/:id/dashboard-stats',
    requireStaffAuth(pool), requirePermission('orgs.view', pool), validateSupportSession(pool),
    async (req, res) => {
      try {
        const counts = await Promise.all([
          pool.query('SELECT COUNT(*) FROM volunteers WHERE org_id = $1', [req.params.id]),
          pool.query('SELECT COUNT(*) FROM events WHERE org_id = $1', [req.params.id]),
          pool.query("SELECT COUNT(*) FROM applications WHERE org_id = $1 AND status = 'pending'", [req.params.id]),
          pool.query('SELECT COALESCE(SUM(hours), 0) as total_hours FROM volunteers WHERE org_id = $1', [req.params.id]),
        ]);
        const sessionId = req.headers['x-support-session-id'];
        if (sessionId) {
          pool.query(
            'UPDATE support_sessions SET pages_visited = pages_visited || $1::jsonb WHERE id = $2',
            [JSON.stringify([{ path: req.path, timestamp: new Date() }]), sessionId]
          ).catch(() => {});
        }
        res.json({
          volunteers: parseInt(counts[0].rows[0].count),
          events: parseInt(counts[1].rows[0].count),
          pending_applications: parseInt(counts[2].rows[0].count),
          total_hours: parseFloat(counts[3].rows[0].total_hours),
        });
      } catch (err) {
        console.error('[staff/orgs] dashboard-stats error:', err.message);
        res.status(500).json({ error: 'Internal server error' });
      }
    }
  );

  // GET /:id/volunteers
  router.get('/:id/volunteers',
    requireStaffAuth(pool), requirePermission('orgs.view', pool), validateSupportSession(pool),
    async (req, res) => {
      try {
        const result = await pool.query(`
          SELECT
            id, org_id, first_name, last_name, email, phone, skills, hours_contributed,
            status, created_at, updated_at, tags, is_leader, location_id,
            checkr_candidate_id, checkr_report_id, checkr_status, checkr_report_url, background_checked_at,
            sterling_candidate_id, sterling_order_id, sterling_status, sterling_report_url,
            bgc_invited_at, adverse_action_pre_sent_at, adverse_action_final_sent_at,
            availability, referred_by, personal_hours_goal,
            emergency_contact_name, emergency_contact_phone, emergency_contact_relationship,
            share_token, login_attempts, locked_until, embedded_at
          FROM volunteers WHERE org_id = $1 ORDER BY created_at DESC
        `, [req.params.id]);
        const sessionId = req.headers['x-support-session-id'];
        if (sessionId) {
          pool.query(
            'UPDATE support_sessions SET pages_visited = pages_visited || $1::jsonb WHERE id = $2',
            [JSON.stringify([{ path: req.path, timestamp: new Date() }]), sessionId]
          ).catch(() => {});
        }
        res.json({ volunteers: result.rows });
      } catch (err) {
        console.error('[staff/orgs] volunteers error:', err.message);
        res.status(500).json({ error: 'Internal server error' });
      }
    }
  );

  // GET /:id/events
  router.get('/:id/events',
    requireStaffAuth(pool), requirePermission('orgs.view', pool), validateSupportSession(pool),
    async (req, res) => {
      try {
        const result = await pool.query(
          'SELECT * FROM events WHERE org_id = $1 ORDER BY start_date DESC',
          [req.params.id]
        );
        const sessionId = req.headers['x-support-session-id'];
        if (sessionId) {
          pool.query(
            'UPDATE support_sessions SET pages_visited = pages_visited || $1::jsonb WHERE id = $2',
            [JSON.stringify([{ path: req.path, timestamp: new Date() }]), sessionId]
          ).catch(() => {});
        }
        res.json({ events: result.rows });
      } catch (err) {
        console.error('[staff/orgs] events error:', err.message);
        res.status(500).json({ error: 'Internal server error' });
      }
    }
  );

  // GET /:id/applications
  router.get('/:id/applications',
    requireStaffAuth(pool), requirePermission('orgs.view', pool), validateSupportSession(pool),
    async (req, res) => {
      try {
        const result = await pool.query(
          'SELECT * FROM applications WHERE org_id = $1 ORDER BY created_at DESC',
          [req.params.id]
        );
        const sessionId = req.headers['x-support-session-id'];
        if (sessionId) {
          pool.query(
            'UPDATE support_sessions SET pages_visited = pages_visited || $1::jsonb WHERE id = $2',
            [JSON.stringify([{ path: req.path, timestamp: new Date() }]), sessionId]
          ).catch(() => {});
        }
        res.json({ applications: result.rows });
      } catch (err) {
        console.error('[staff/orgs] applications error:', err.message);
        res.status(500).json({ error: 'Internal server error' });
      }
    }
  );

  // GET /:id/hours
  router.get('/:id/hours',
    requireStaffAuth(pool), requirePermission('orgs.view', pool), validateSupportSession(pool),
    async (req, res) => {
      try {
        const result = await pool.query(`
          SELECT
            id, org_id, first_name, last_name, email, phone, skills, hours_contributed,
            status, created_at, updated_at, tags, is_leader, location_id,
            checkr_candidate_id, checkr_report_id, checkr_status, checkr_report_url, background_checked_at,
            sterling_candidate_id, sterling_order_id, sterling_status, sterling_report_url,
            bgc_invited_at, adverse_action_pre_sent_at, adverse_action_final_sent_at,
            availability, referred_by, personal_hours_goal,
            emergency_contact_name, emergency_contact_phone, emergency_contact_relationship,
            share_token, login_attempts, locked_until, embedded_at
          FROM volunteers WHERE org_id = $1
        `, [req.params.id]);
        const sessionId = req.headers['x-support-session-id'];
        if (sessionId) {
          pool.query(
            'UPDATE support_sessions SET pages_visited = pages_visited || $1::jsonb WHERE id = $2',
            [JSON.stringify([{ path: req.path, timestamp: new Date() }]), sessionId]
          ).catch(() => {});
        }
        res.json({ volunteers: result.rows });
      } catch (err) {
        console.error('[staff/orgs] hours error:', err.message);
        res.status(500).json({ error: 'Internal server error' });
      }
    }
  );

  // GET /:id/settings
  router.get('/:id/settings',
    requireStaffAuth(pool), requirePermission('orgs.view', pool), validateSupportSession(pool),
    async (req, res) => {
      try {
        const result = await pool.query(
          'SELECT * FROM org_settings WHERE id = $1',
          [req.params.id]
        );
        const sessionId = req.headers['x-support-session-id'];
        if (sessionId) {
          pool.query(
            'UPDATE support_sessions SET pages_visited = pages_visited || $1::jsonb WHERE id = $2',
            [JSON.stringify([{ path: req.path, timestamp: new Date() }]), sessionId]
          ).catch(() => {});
        }
        res.json({ settings: result.rows[0] || null });
      } catch (err) {
        console.error('[staff/orgs] settings error:', err.message);
        res.status(500).json({ error: 'Internal server error' });
      }
    }
  );

  // ─── End Support View Routes ──────────────────────────────────────────────────

  // GET /:id/activity — union of staff_audit_logs + audit_logs for that org, last 50
  router.get('/:id/activity', requireStaffAuth(pool), requirePermission('audit.view_org', pool), async (req, res) => {
    try {
      const { id } = req.params;
      const limit = Math.min(parseInt(req.query.limit) || 50, 200);
      const page = parseInt(req.query.page) || 1;
      const offset = (page - 1) * limit;
      const result = await pool.query(`
        SELECT id, timestamp, staff_user_name as actor, action, category, outcome, metadata
        FROM staff_audit_logs WHERE target_org_id = $1
        ORDER BY timestamp DESC LIMIT $2 OFFSET $3
      `, [id, limit, offset]);
      const countResult = await pool.query(
        'SELECT COUNT(*) as total FROM staff_audit_logs WHERE target_org_id = $1',
        [id]
      );
      const total = Number(countResult.rows[0].total);
      res.json({ activity: result.rows, total, page, limit, pages: Math.ceil(total / limit) });
    } catch (err) {
      console.error('[staff/orgs] error:', err.message);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });

  // ──────────────────────────────────────────────────────────────────────────
  // POST /:id/trial-extension  –  extend an org's trial period
  //
  // Body: { days: number, reason?: string }
  //   days – number of days to extend from today (or from existing trial_end_date,
  //          whichever is later).  Max 365 per request; system owner has no cap.
  //
  // Permission: orgs.manage_trial  (or is_system_owner)
  // ──────────────────────────────────────────────────────────────────────────
  router.post('/:id/trial-extension',
    requireStaffAuth(pool),
    async (req, res) => {
      try {
        // System owner bypasses permission gate; others need orgs.manage_trial
        const isOwner = req.staff.isSystemOwner === true;
        if (!isOwner && !req.staff.permissions.includes('orgs.manage_trial')) {
          return res.status(403).json({ error: 'Insufficient permissions', required: 'orgs.manage_trial' });
        }

        const { id } = req.params;
        const { days, reason } = req.body;

        const parsedDays = parseInt(days);
        if (!parsedDays || parsedDays < 1) {
          return res.status(400).json({ error: 'days must be a positive integer' });
        }
        const MAX_DAYS = isOwner ? 3650 : 365;
        if (parsedDays > MAX_DAYS) {
          return res.status(400).json({ error: `days cannot exceed ${MAX_DAYS}` });
        }

        const orgResult = await pool.query(
          'SELECT id, org_name, status, trial_end_date, trial_extended_count FROM users WHERE id = $1',
          [id]
        );
        if (!orgResult.rows[0]) return res.status(404).json({ error: 'Org not found' });
        const org = orgResult.rows[0];

        if (org.status !== 'trial') {
          return res.status(409).json({ error: 'Trial can only be extended for orgs with status "trial"', status: org.status });
        }

        if (org.trial_end_date !== null && isNaN(new Date(org.trial_end_date).getTime())) {
          return res.status(422).json({ error: 'Org has an invalid trial_end_date; contact engineering.' });
        }

        // Compute new trial_end_date: extend from today or existing end, whichever is later
        const baseline = org.trial_end_date
          ? new Date(Math.max(Date.now(), new Date(org.trial_end_date).getTime()))
          : new Date();
        const newEnd = new Date(baseline.getTime() + parsedDays * 24 * 60 * 60 * 1000);

        await pool.query(`
          UPDATE users
          SET
            trial_end_date        = $1,
            trial_extended_count  = COALESCE(trial_extended_count, 0) + 1,
            trial_extended_at     = NOW(),
            trial_extended_by     = $2
          WHERE id = $3
        `, [newEnd.toISOString(), req.staff.staffId, id]);

        logStaffAudit(pool, {
          staffUserId: req.staff.staffId, staffUserName: req.staff.name, staffRole: req.staff.roleId,
          targetOrgId: id, targetOrgName: org.org_name,
          category: 'orgs', action: 'trial_extended',
          reason: reason || null,
          fieldChanges: {
            trial_end_date: { before: org.trial_end_date, after: newEnd.toISOString() },
            days_added: { before: null, after: parsedDays },
          },
          ipAddress: req.ip, staffSessionId: req.staff.sessionId,
        }).catch(e => console.error('[staff/audit] failed:', e.message));

        res.json({ ok: true, trial_end_date: newEnd.toISOString() });
      } catch (err) {
        console.error('[staff/orgs] trial-extension error:', err.message);
        res.status(500).json({ error: 'Internal server error' });
      }
    },
  );

  // ──────────────────────────────────────────────────────────────────────────
  // DELETE /:id/tax-exempt  –  revoke tax-exempt status (e.g. invalid 501c form)
  //   Permission: orgs.edit_billing  (or is_system_owner)
  // ──────────────────────────────────────────────────────────────────────────
  router.delete('/:id/tax-exempt',
    requireStaffAuth(pool),
    async (req, res) => {
      try {
        const isOwner = req.staff.isSystemOwner === true;
        if (!isOwner && !req.staff.permissions.includes('orgs.edit_billing')) {
          return res.status(403).json({ error: 'Insufficient permissions', required: 'orgs.edit_billing' });
        }

        const { id } = req.params;
        const { reason } = req.body ?? {};

        const { rows } = await pool.query(
          'SELECT id, org_name, tax_exempt FROM users WHERE id = $1',
          [id]
        );
        if (!rows[0]) return res.status(404).json({ error: 'Org not found' });
        if (!rows[0].tax_exempt) return res.status(400).json({ error: 'Tax-exempt status is not active for this org' });

        await pool.query(
          'UPDATE users SET tax_exempt = false WHERE id = $1',
          [id]
        );

        logStaffAudit(pool, {
          staffUserId: req.staff.staffId, staffUserName: req.staff.name, staffRole: req.staff.roleId,
          targetOrgId: id, targetOrgName: rows[0].org_name,
          category: 'orgs', action: 'tax_exempt_revoked',
          reason: reason || null,
          fieldChanges: { tax_exempt: { before: true, after: false } },
          ipAddress: req.ip, staffSessionId: req.staff.sessionId,
        }).catch(e => console.error('[staff/audit] failed:', e.message));

        res.json({ ok: true });
      } catch (err) {
        console.error('[staff/orgs] tax-exempt revoke error:', err.message);
        res.status(500).json({ error: 'Internal server error' });
      }
    },
  );

  // ──────────────────────────────────────────────────────────────────────────
  // POST /:id/lifetime-access  –  grant free lifetime access to an org
  //   Permission: orgs.manage_lifetime  (or is_system_owner)
  // ──────────────────────────────────────────────────────────────────────────
  router.post('/:id/lifetime-access',
    requireStaffAuth(pool),
    async (req, res) => {
      try {
        const isOwner = req.staff.isSystemOwner === true;
        if (!isOwner && !req.staff.permissions.includes('orgs.manage_lifetime')) {
          return res.status(403).json({ error: 'Insufficient permissions', required: 'orgs.manage_lifetime' });
        }

        const { id }     = req.params;
        const { reason } = req.body;

        const orgResult = await pool.query(
          'SELECT id, org_name, lifetime_access FROM users WHERE id = $1',
          [id]
        );
        if (!orgResult.rows[0]) return res.status(404).json({ error: 'Org not found' });
        const org = orgResult.rows[0];

        if (org.lifetime_access) {
          return res.status(409).json({ error: 'Org already has lifetime access' });
        }

        await pool.query(`
          UPDATE users
          SET
            lifetime_access             = true,
            lifetime_access_granted_at  = NOW(),
            lifetime_access_granted_by  = $1,
            lifetime_access_revoked_at  = NULL,
            lifetime_access_revoked_by  = NULL
          WHERE id = $2
        `, [req.staff.staffId, id]);

        logStaffAudit(pool, {
          staffUserId: req.staff.staffId, staffUserName: req.staff.name, staffRole: req.staff.roleId,
          targetOrgId: id, targetOrgName: org.org_name,
          category: 'orgs', action: 'lifetime_access_granted',
          reason: reason || null,
          ipAddress: req.ip, staffSessionId: req.staff.sessionId,
        }).catch(e => console.error('[staff/audit] failed:', e.message));

        res.json({ ok: true });
      } catch (err) {
        console.error('[staff/orgs] lifetime-access POST error:', err.message);
        res.status(500).json({ error: 'Internal server error' });
      }
    },
  );

  // ──────────────────────────────────────────────────────────────────────────
  // DELETE /:id/lifetime-access  –  revoke lifetime access
  //   Permission: orgs.manage_lifetime  (or is_system_owner)
  // ──────────────────────────────────────────────────────────────────────────
  router.delete('/:id/lifetime-access',
    requireStaffAuth(pool),
    async (req, res) => {
      try {
        const isOwner = req.staff.isSystemOwner === true;
        if (!isOwner && !req.staff.permissions.includes('orgs.manage_lifetime')) {
          return res.status(403).json({ error: 'Insufficient permissions', required: 'orgs.manage_lifetime' });
        }

        const { id }     = req.params;
        const { reason } = req.body;

        const orgResult = await pool.query(
          'SELECT id, org_name, lifetime_access FROM users WHERE id = $1',
          [id]
        );
        if (!orgResult.rows[0]) return res.status(404).json({ error: 'Org not found' });
        const org = orgResult.rows[0];

        if (!org.lifetime_access) {
          return res.status(409).json({ error: 'Org does not have lifetime access' });
        }

        await pool.query(`
          UPDATE users
          SET
            lifetime_access             = false,
            lifetime_access_revoked_at  = NOW(),
            lifetime_access_revoked_by  = $1,
            subscription_status         = 'none'
          WHERE id = $2
        `, [req.staff.staffId, id]);

        logStaffAudit(pool, {
          staffUserId: req.staff.staffId, staffUserName: req.staff.name, staffRole: req.staff.roleId,
          targetOrgId: id, targetOrgName: org.org_name,
          category: 'orgs', action: 'lifetime_access_revoked',
          reason: reason || null,
          ipAddress: req.ip, staffSessionId: req.staff.sessionId,
        }).catch(e => console.error('[staff/audit] failed:', e.message));

        res.json({ ok: true, warning: 'Lifetime access revoked. Plan and subscription_status must be set manually.' });
      } catch (err) {
        console.error('[staff/orgs] lifetime-access DELETE error:', err.message);
        res.status(500).json({ error: 'Internal server error' });
      }
    },
  );

  // ── GET /api/staff/orgs/:orgId/addons — list all add-on purchases for an org ──
  router.get('/:orgId/addons', requireStaffAuth(pool), requirePermission('orgs.view', pool), async (req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT
           p.*,
           e.title AS event_title,
           u.full_name AS purchaser_name, u.email AS purchaser_email,
           i.contact_name, i.contact_email, i.contact_phone,
           i.event_goal, i.estimated_volunteer_count, i.support_topics,
           i.preferred_times, i.notes, i.submitted_at
         FROM event_addon_purchases p
         LEFT JOIN events e ON e.id = p.event_id
         LEFT JOIN users u ON u.id = p.purchased_by_user_id
         LEFT JOIN event_addon_intake i ON i.purchase_id = p.id
         WHERE p.org_id = $1
         ORDER BY p.created_at DESC`,
        [req.params.orgId]
      );
      res.json({ success: true, data: rows.map(r => ({
        id: r.id,
        eventId: r.event_id,
        eventTitle: r.event_title || '—',
        addonType: r.addon_type,
        addonName: r.addon_name,
        priceCents: r.price_cents,
        currency: r.currency,
        paymentStatus: r.payment_status,
        paymentProvider: r.payment_provider,
        status: r.status,
        planTier: r.plan_tier || 'launch',
        purchasedAt: r.purchased_at,
        purchasedByName: r.purchaser_name || r.purchaser_email || '—',
        purchasedByEmail: r.purchaser_email || '',
        intake: r.submitted_at ? {
          contactName: r.contact_name,
          contactEmail: r.contact_email,
          contactPhone: r.contact_phone,
          eventGoal: r.event_goal,
          estimatedVolunteerCount: r.estimated_volunteer_count,
          supportTopics: r.support_topics || [],
          preferredTimes: r.preferred_times,
          notes: r.notes,
          submittedAt: r.submitted_at,
        } : null,
      })) });
    } catch (err) {
      console.error('GET /api/staff/orgs/:orgId/addons error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch add-ons' });
    }
  });

  // ── PATCH /api/staff/orgs/:orgId/addons/:purchaseId/status — update status ───
  router.patch('/:orgId/addons/:purchaseId/status', requireStaffAuth(pool), requirePermission('orgs.view', pool), async (req, res) => {
    // follow_up_scheduled / follow_up_completed are restricted to Impact purchases in the UI only — no server-side tier check
    const VALID = ['purchased', 'intake_submitted', 'scheduling_requested', 'scheduled', 'completed', 'canceled', 'follow_up_scheduled', 'follow_up_completed'];
    const { status } = req.body;
    if (!status || !VALID.includes(status)) {
      return res.status(400).json({ success: false, error: `status must be one of: ${VALID.join(', ')}` });
    }
    try {
      const { rows } = await pool.query(
        `UPDATE event_addon_purchases SET status = $1, updated_at = NOW()
         WHERE id = $2 AND org_id = $3
         RETURNING id, status, updated_at`,
        [status, req.params.purchaseId, req.params.orgId]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Purchase not found' });
      res.json({ success: true, data: rows[0] });
    } catch (err) {
      console.error('PATCH /api/staff/orgs/:orgId/addons/:purchaseId/status error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to update status' });
    }
  });

  return router;
};
