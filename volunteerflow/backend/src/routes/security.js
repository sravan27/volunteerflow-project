'use strict';
/**
 * Enterprise Security routes
 * Mounted at /api/security in index.js
 *
 * Routes:
 *   GET/PUT  /api/security/policy       — org security policy
 *   GET/POST/DELETE /api/security/ip-allowlist
 *   GET/DELETE      /api/security/devices
 *   POST /api/security/force-logout
 *   GET  /api/security/force-logout/check  — used by requireAuth to validate JWTs
 *   GET  /api/security/field-permissions
 *   PUT  /api/security/field-permissions
 *   GET  /api/security/access-scopes
 *   PUT  /api/security/access-scopes/:userId
 */

const express = require('express');
const crypto  = require('crypto');
const { invalidateOrgPolicyCache } = require('../middleware');

module.exports = function createSecurityRouter({ pool, requireAuth, requirePlan, requireOrgContext }) {
  const router = express.Router();

  router.use(requireAuth, requireOrgContext);

  // ── Security Policy ────────────────────────────────────────────────────────────

  // GET /api/security/policy — fetch org security policy
  router.get('/policy', requirePlan('impact'), async (req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT * FROM org_security_policy WHERE org_id = $1`,
        [req.orgId]
      );
      const policy = rows[0] || {
        org_id: req.orgId,
        enforce_2fa: false,
        enforce_sso: false,
        session_timeout_minutes: 480,
        ip_allowlist_enabled: false,
        device_tracking_enabled: false,
        field_encryption_enabled: false,
        data_region: 'us',
        max_session_hours: 24,
      };
      res.json({ success: true, policy });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Failed to fetch policy' });
    }
  });

  // PUT /api/security/policy — update org security policy
  router.put('/policy', requirePlan('impact'), async (req, res) => {
    const {
      enforce_2fa, enforce_sso, session_timeout_minutes,
      ip_allowlist_enabled, device_tracking_enabled,
      field_encryption_enabled, data_region, max_session_hours,
    } = req.body;

    try {
      const { rows } = await pool.query(
        `INSERT INTO org_security_policy
           (org_id, enforce_2fa, enforce_sso, session_timeout_minutes,
            ip_allowlist_enabled, device_tracking_enabled,
            field_encryption_enabled, data_region, max_session_hours, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,NOW())
         ON CONFLICT (org_id) DO UPDATE SET
           enforce_2fa              = EXCLUDED.enforce_2fa,
           enforce_sso              = EXCLUDED.enforce_sso,
           session_timeout_minutes  = EXCLUDED.session_timeout_minutes,
           ip_allowlist_enabled     = EXCLUDED.ip_allowlist_enabled,
           device_tracking_enabled  = EXCLUDED.device_tracking_enabled,
           field_encryption_enabled = EXCLUDED.field_encryption_enabled,
           data_region              = EXCLUDED.data_region,
           max_session_hours        = EXCLUDED.max_session_hours,
           updated_at               = NOW()
         RETURNING *`,
        [
          req.orgId,
          enforce_2fa ?? false,
          enforce_sso ?? false,
          session_timeout_minutes ?? 480,
          ip_allowlist_enabled ?? false,
          device_tracking_enabled ?? false,
          field_encryption_enabled ?? false,
          data_region ?? 'us',
          max_session_hours ?? 24,
        ]
      );
      invalidateOrgPolicyCache(req.orgId);
      res.json({ success: true, policy: rows[0] });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Failed to update policy' });
    }
  });

  // ── IP Allowlist ───────────────────────────────────────────────────────────────

  // GET /api/security/ip-allowlist
  router.get('/ip-allowlist', requirePlan('impact'), async (req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT * FROM org_ip_allowlist WHERE org_id = $1 ORDER BY created_at DESC`,
        [req.orgId]
      );
      res.json({ success: true, entries: rows });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Failed to fetch IP allowlist' });
    }
  });

  // POST /api/security/ip-allowlist
  router.post('/ip-allowlist', requirePlan('impact'), async (req, res) => {
    const { cidr, label = '' } = req.body;
    if (!cidr?.trim()) return res.status(400).json({ success: false, error: 'cidr is required' });

    // Basic CIDR format validation
    const cidrPattern = /^(\d{1,3}\.){3}\d{1,3}(\/\d{1,2})?$|^[\da-fA-F:]+\/\d{1,3}$/;
    if (!cidrPattern.test(cidr.trim())) {
      return res.status(400).json({ success: false, error: 'Invalid CIDR format' });
    }

    try {
      const { rows } = await pool.query(
        `INSERT INTO org_ip_allowlist (id, org_id, cidr, label, created_by)
         VALUES ($1,$2,$3,$4,$5) RETURNING *`,
        [crypto.randomUUID(), req.orgId, cidr.trim(), label.trim(), req.user.sub]
      );
      invalidateOrgPolicyCache(req.orgId);
      res.status(201).json({ success: true, entry: rows[0] });
    } catch (err) {
      if (err.code === '23505') {
        return res.status(409).json({ success: false, error: 'This CIDR is already in the allowlist' });
      }
      res.status(500).json({ success: false, error: 'Failed to add IP allowlist entry' });
    }
  });

  // DELETE /api/security/ip-allowlist/:id
  router.delete('/ip-allowlist/:id', requirePlan('impact'), async (req, res) => {
    try {
      const { rows } = await pool.query(
        `DELETE FROM org_ip_allowlist WHERE id = $1 AND org_id = $2 RETURNING id`,
        [req.params.id, req.orgId]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Not found' });
      invalidateOrgPolicyCache(req.orgId);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Failed to delete entry' });
    }
  });

  // ── Device Tracking ────────────────────────────────────────────────────────────

  // GET /api/security/devices — list all devices for org
  router.get('/devices', requirePlan('impact'), async (req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT d.*, u.full_name AS user_name, u.email AS user_email
           FROM user_devices d
           LEFT JOIN users u ON u.id = d.user_id
          WHERE d.org_id = $1
          ORDER BY d.last_seen_at DESC`,
        [req.orgId]
      );
      res.json({ success: true, devices: rows });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Failed to fetch devices' });
    }
  });

  // PUT /api/security/devices/:id/trust — toggle trust flag
  router.put('/devices/:id/trust', requirePlan('impact'), async (req, res) => {
    const { trusted } = req.body;
    try {
      const { rows } = await pool.query(
        `UPDATE user_devices SET is_trusted = $1 WHERE id = $2 AND org_id = $3 RETURNING *`,
        [Boolean(trusted), req.params.id, req.orgId]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Not found' });
      res.json({ success: true, device: rows[0] });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Failed to update device' });
    }
  });

  // DELETE /api/security/devices/:id — revoke device
  router.delete('/devices/:id', requirePlan('impact'), async (req, res) => {
    try {
      const { rows } = await pool.query(
        `DELETE FROM user_devices WHERE id = $1 AND org_id = $2 RETURNING id`,
        [req.params.id, req.orgId]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Not found' });
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Failed to revoke device' });
    }
  });

  // ── Force Logout ──────────────────────────────────────────────────────────────

  // POST /api/security/force-logout — force-logout a user or all org users
  router.post('/force-logout', requirePlan('impact'), async (req, res) => {
    const { user_id = null, reason = '' } = req.body;
    try {
      const { rows } = await pool.query(
        `INSERT INTO forced_logouts (id, org_id, user_id, reason, triggered_by)
         VALUES ($1,$2,$3,$4,$5) RETURNING *`,
        [crypto.randomUUID(), req.orgId, user_id || null, reason, req.user.sub]
      );

      // Also invalidate all active user_sessions for this user (or all org users)
      if (user_id) {
        await pool.query(
          `DELETE FROM user_sessions WHERE user_id = $1`,
          [user_id]
        );
      } else {
        // Force-logout all org users
        await pool.query(
          `DELETE FROM user_sessions WHERE user_id IN (
             SELECT id FROM users WHERE org_id = $1
           )`,
          [req.orgId]
        );
      }

      res.json({ success: true, forced_logout: rows[0] });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Failed to trigger force logout' });
    }
  });

  // GET /api/security/force-logout/history
  router.get('/force-logout/history', requirePlan('impact'), async (req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT fl.*, u.full_name AS triggered_by_name
           FROM forced_logouts fl
           LEFT JOIN users u ON u.id = fl.triggered_by
          WHERE fl.org_id = $1
          ORDER BY fl.issued_at DESC
          LIMIT 100`,
        [req.orgId]
      );
      res.json({ success: true, history: rows });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Failed to fetch history' });
    }
  });

  // ── Field Permissions ─────────────────────────────────────────────────────────

  // GET /api/security/field-permissions?resource_type=volunteer
  router.get('/field-permissions', requirePlan('flow'), async (req, res) => {
    const { resource_type } = req.query;
    try {
      const conditions = ['org_id = $1'];
      const vals = [req.orgId];
      if (resource_type) { conditions.push('resource_type = $2'); vals.push(resource_type); }

      const { rows } = await pool.query(
        `SELECT * FROM field_permissions WHERE ${conditions.join(' AND ')} ORDER BY resource_type, field_name`,
        vals
      );
      res.json({ success: true, permissions: rows });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Failed to fetch field permissions' });
    }
  });

  // POST /api/security/field-permissions — upsert a permission entry
  router.post('/field-permissions', requirePlan('flow'), async (req, res) => {
    const { resource_type, field_name, role_id, can_view = true, can_edit = false } = req.body;
    if (!resource_type || !field_name || !role_id) {
      return res.status(400).json({ success: false, error: 'resource_type, field_name, role_id required' });
    }
    try {
      const { rows } = await pool.query(
        `INSERT INTO field_permissions (id, org_id, resource_type, field_name, role_id, can_view, can_edit, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,NOW())
         ON CONFLICT (org_id, resource_type, field_name, role_id)
         DO UPDATE SET can_view = EXCLUDED.can_view, can_edit = EXCLUDED.can_edit, updated_at = NOW()
         RETURNING *`,
        [crypto.randomUUID(), req.orgId, resource_type, field_name, role_id, can_view, can_edit]
      );
      res.json({ success: true, permission: rows[0] });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Failed to save field permission' });
    }
  });

  // DELETE /api/security/field-permissions/:id
  router.delete('/field-permissions/:id', requirePlan('flow'), async (req, res) => {
    try {
      const { rows } = await pool.query(
        `DELETE FROM field_permissions WHERE id = $1 AND org_id = $2 RETURNING id`,
        [req.params.id, req.orgId]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Not found' });
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Failed to delete permission' });
    }
  });

  // ── User Access Scopes ────────────────────────────────────────────────────────

  // GET /api/security/access-scopes?user_id=xyz
  router.get('/access-scopes', requirePlan('flow'), async (req, res) => {
    const { user_id } = req.query;
    try {
      const conditions = ['s.org_id = $1'];
      const vals = [req.orgId];
      if (user_id) { conditions.push('s.user_id = $2'); vals.push(user_id); }

      const { rows } = await pool.query(
        `SELECT s.*, u.full_name AS user_name, u.email AS user_email
           FROM user_access_scopes s
           LEFT JOIN users u ON u.id = s.user_id
          WHERE ${conditions.join(' AND ')}
          ORDER BY s.created_at DESC`,
        vals
      );
      res.json({ success: true, scopes: rows });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Failed to fetch access scopes' });
    }
  });

  // POST /api/security/access-scopes — assign a scope to a user
  router.post('/access-scopes', requirePlan('flow'), async (req, res) => {
    const { user_id, scope_type, scope_id } = req.body;
    if (!user_id || !scope_type || !scope_id) {
      return res.status(400).json({ success: false, error: 'user_id, scope_type, scope_id required' });
    }
    if (!['program', 'location'].includes(scope_type)) {
      return res.status(400).json({ success: false, error: 'scope_type must be "program" or "location"' });
    }
    try {
      const { rows } = await pool.query(
        `INSERT INTO user_access_scopes (id, org_id, user_id, scope_type, scope_id)
         VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (user_id, scope_type, scope_id) DO NOTHING
         RETURNING *`,
        [crypto.randomUUID(), req.orgId, user_id, scope_type, scope_id]
      );
      res.status(201).json({ success: true, scope: rows[0] || null });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Failed to create access scope' });
    }
  });

  // DELETE /api/security/access-scopes/:id
  router.delete('/access-scopes/:id', requirePlan('flow'), async (req, res) => {
    try {
      const { rows } = await pool.query(
        `DELETE FROM user_access_scopes WHERE id = $1 AND org_id = $2 RETURNING id`,
        [req.params.id, req.orgId]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Not found' });
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Failed to delete access scope' });
    }
  });

  // ── Custom Domain ──────────────────────────────────────────────────────────────

  // GET /api/security/custom-domain
  router.get('/custom-domain', requirePlan('impact'), async (req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT * FROM org_custom_domains WHERE org_id = $1`,
        [req.orgId]
      );
      res.json({ success: true, domain: rows[0] || null });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Failed to fetch domain config' });
    }
  });

  // POST /api/security/custom-domain — configure custom domain
  router.post('/custom-domain', requirePlan('impact'), async (req, res) => {
    const { custom_domain } = req.body;
    if (!custom_domain?.trim()) {
      return res.status(400).json({ success: false, error: 'custom_domain is required' });
    }
    // Basic domain format validation
    const domainPattern = /^([a-zA-Z0-9]([a-zA-Z0-9\-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$/;
    if (!domainPattern.test(custom_domain.trim())) {
      return res.status(400).json({ success: false, error: 'Invalid domain format' });
    }

    const verificationTxt = `volunteerflow-verify=${crypto.randomBytes(16).toString('hex')}`;
    try {
      const { rows } = await pool.query(
        `INSERT INTO org_custom_domains (org_id, custom_domain, verification_txt, status)
         VALUES ($1,$2,$3,'pending')
         ON CONFLICT (org_id) DO UPDATE SET
           custom_domain    = EXCLUDED.custom_domain,
           verification_txt = EXCLUDED.verification_txt,
           dns_verified     = false,
           ssl_provisioned  = false,
           status           = 'pending',
           updated_at       = NOW()
         RETURNING *`,
        [req.orgId, custom_domain.trim().toLowerCase(), verificationTxt]
      );
      res.json({ success: true, domain: rows[0] });
    } catch (err) {
      if (err.code === '23505') {
        return res.status(409).json({ success: false, error: 'This domain is already in use by another organisation' });
      }
      res.status(500).json({ success: false, error: 'Failed to configure domain' });
    }
  });

  // POST /api/security/custom-domain/verify — trigger DNS verification check
  router.post('/custom-domain/verify', requirePlan('impact'), async (req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT * FROM org_custom_domains WHERE org_id = $1`,
        [req.orgId]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'No domain configured' });
      const domainConfig = rows[0];

      // Perform DNS TXT lookup
      const dns = require('dns').promises;
      let verified = false;
      try {
        const records = await dns.resolveTxt(domainConfig.custom_domain);
        const flat = records.flat();
        verified = flat.some(r => r === domainConfig.verification_txt);
      } catch {
        // DNS lookup failed — treat as not verified
      }

      const newStatus = verified ? 'dns_verified' : 'pending';
      const { rows: updated } = await pool.query(
        `UPDATE org_custom_domains
            SET dns_verified = $1, status = $2, last_checked_at = NOW(), updated_at = NOW()
          WHERE org_id = $3 RETURNING *`,
        [verified, newStatus, req.orgId]
      );
      res.json({ success: true, verified, domain: updated[0] });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Verification check failed' });
    }
  });

  // DELETE /api/security/custom-domain — remove custom domain
  router.delete('/custom-domain', requirePlan('impact'), async (req, res) => {
    try {
      await pool.query(`DELETE FROM org_custom_domains WHERE org_id = $1`, [req.orgId]);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Failed to remove domain' });
    }
  });

  return router;
};
