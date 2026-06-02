'use strict';
/**
 * Express middleware: requireAuth, requirePlan, parseUserAgent.
 * Extracted from index.js.
 *
 * Usage:
 *   const { createMiddleware } = require('./middleware');
 *   const { requireAuth, requirePlan } = createMiddleware({ pool, PLAN_FEATURES });
 */
const jwt    = require('jsonwebtoken');
const crypto = require('crypto');
const { logAudit: _logAudit } = require('./helpers');

// Authoritative feature set per plan — single source of truth for plan gate enforcement.
// Keep display labels/prices in src/lib/pricing.config.ts (frontend); gates live here.
const PLAN_FEATURES = {
  launch: {
    admin_users: 5, volunteers: 'unlimited', events: 'unlimited',
    email_notifications: true, sms_messaging: true, sms_credits: 10000,
    automated_reminders: true, message_templates: true, csv_export: true,
    mobile_app: true, event_notifications: true, qr_codes: true,
    custom_branding: false, group_registration: false, applicant_vetting: false,
    hours_tracking: false, file_attachments: false, file_library: false,
    data_import: false, role_permissions: false, leader_user_type: false,
    job_notifications: false, shift_permissions: false, credentials_badges: false,
    api_access: false, white_labeling: false, sso_saml: false, audit_logs: false,
    priority_support: false, custom_integrations: false, sla_guarantee: false,
    qr_analytics: false, locations: false, waivers: false, surveys: false,
    shift_swapping: false, programs: false, incidents: false, announcements: false,
    integrations_flow: false, background_checks_direct: false, conflict_detection: false,
    ai_matching: false, ai_messaging: false, ai_reports: false,
    workflow_automation: true, advanced_analytics: false, ai_insights: false,
    field_encryption: false, ip_allowlist: false, data_residency: false,
    sso_enforcement: false, forced_logouts: false, device_tracking: false,
    custom_domain: false,
    approval_workflows: false, advanced_approvals: false,
    field_permissions: false, access_scoping: false,
    workflow_limit: 2, ai_scheduling_monthly: 0,
    certifications_tracking: false, certifications_enforcement: false,
  },
  flow: {
    admin_users: 15, volunteers: 'unlimited', events: 'unlimited',
    email_notifications: true, sms_messaging: true, sms_credits: 50000,
    automated_reminders: true, message_templates: true, csv_export: true,
    mobile_app: true, event_notifications: true, qr_codes: true,
    custom_branding: true, group_registration: true, applicant_vetting: true,
    hours_tracking: true, file_attachments: true, file_library: true,
    data_import: true, role_permissions: true, leader_user_type: false,
    job_notifications: true, shift_permissions: false, credentials_badges: true,
    api_access: false, white_labeling: false, sso_saml: false, audit_logs: false,
    priority_support: false, custom_integrations: false, sla_guarantee: false,
    qr_analytics: true, locations: false, waivers: true, surveys: true,
    shift_swapping: true, programs: true, incidents: true, announcements: true,
    integrations_flow: true, background_checks_direct: false, conflict_detection: true,
    ai_matching: false, ai_messaging: false, ai_reports: false,
    workflow_automation: true, advanced_analytics: true, ai_insights: false,
    field_encryption: false, ip_allowlist: false, data_residency: false,
    sso_enforcement: false, forced_logouts: false, device_tracking: false,
    custom_domain: false,
    approval_workflows: true, advanced_approvals: false,
    field_permissions: true, access_scoping: true,
    workflow_limit: 25, ai_scheduling_monthly: 50,
    certifications_tracking: true, certifications_enforcement: false,
  },
  impact: {
    admin_users: 50, volunteers: 'unlimited', events: 'unlimited',
    email_notifications: true, sms_messaging: true, sms_credits: 100000,
    automated_reminders: true, message_templates: true, csv_export: true,
    mobile_app: true, event_notifications: true, qr_codes: true,
    custom_branding: true, group_registration: true, applicant_vetting: true,
    hours_tracking: true, file_attachments: true, file_library: true,
    data_import: true, role_permissions: true, leader_user_type: true,
    job_notifications: true, shift_permissions: true, credentials_badges: true,
    api_access: true, white_labeling: true, sso_saml: true, audit_logs: true,
    priority_support: true, custom_integrations: true, sla_guarantee: true,
    qr_analytics: true, locations: true, waivers: true, surveys: true,
    shift_swapping: true, programs: true, incidents: true, announcements: true,
    integrations_flow: true, background_checks_direct: true, conflict_detection: true,
    ai_matching: true, ai_messaging: true, ai_reports: true,
    workflow_automation: true, advanced_analytics: true, ai_insights: true,
    field_encryption: true, ip_allowlist: true, data_residency: true,
    sso_enforcement: true, forced_logouts: true, device_tracking: true,
    custom_domain: true,
    approval_workflows: true, advanced_approvals: true,
    field_permissions: true, access_scoping: true,
    workflow_limit: 'unlimited', ai_scheduling_monthly: 'unlimited',
    certifications_tracking: true, certifications_enforcement: true,
  },
};

function parseUserAgent(ua) {
  if (!ua) return 'Unknown device';
  let browser = 'Browser';
  if (/EdgA?\//.test(ua))           browser = 'Edge';
  else if (/OPR\/|Opera/.test(ua))  browser = 'Opera';
  else if (/Chrome\//.test(ua))     browser = 'Chrome';
  else if (/Firefox\//.test(ua))    browser = 'Firefox';
  else if (/Safari\//.test(ua))     browser = 'Safari';
  let os = 'Unknown OS';
  if (/iPhone/.test(ua))                   os = 'iPhone';
  else if (/iPad/.test(ua))                os = 'iPad';
  else if (/Android/.test(ua))             os = 'Android';
  else if (/Macintosh|Mac OS X/.test(ua))  os = 'macOS';
  else if (/Windows NT 10/.test(ua))       os = 'Windows 10/11';
  else if (/Windows/.test(ua))             os = 'Windows';
  else if (/Linux/.test(ua))               os = 'Linux';
  return `${os} — ${browser}`;
}

/**
 * Creates requireAuth and requirePlan middleware bound to the given pool.
 * Call once at startup and reuse the returned functions.
 */
// ── IP allowlist cache ────────────────────────────────────────────────────────
// Cached per org (60s TTL) to avoid a DB hit on every authenticated request.
const _ipAllowlistCache = new Map();
const IP_ALLOWLIST_TTL  = 60_000;

// ── 2FA policy cache ─────────────────────────────────────────────────────────
// Cached per org (60s TTL) — same pattern as IP allowlist cache above.
const _2faPolicyCache  = new Map();
const ENFORCE_2FA_TTL  = 60_000;

async function getOrg2faPolicy(pool, orgId) {
  const cached = _2faPolicyCache.get(orgId);
  if (cached && Date.now() < cached.expiry) return cached.enforce2fa;
  // Join users.plan so enforcement stops automatically after a plan downgrade.
  // Policy rows persist after downgrade — the plan check prevents stale enforcement.
  const { rows } = await pool.query(
    `SELECT osp.enforce_2fa, u.plan
     FROM users u
     LEFT JOIN org_security_policy osp ON osp.org_id = u.id
     WHERE u.id = $1`,
    [orgId]
  );
  const enforce2fa = rows[0]?.enforce_2fa === true && rows[0]?.plan === 'impact';
  _2faPolicyCache.set(orgId, { enforce2fa, expiry: Date.now() + ENFORCE_2FA_TTL });
  return enforce2fa;
}

async function getOrgIpAllowlist(pool, orgId) {
  const cached = _ipAllowlistCache.get(orgId);
  if (cached && Date.now() < cached.expiry) return cached;
  try {
    // Join users.plan so enforcement stops automatically after a plan downgrade.
    // Mirrors the getOrg2faPolicy pattern — policy rows persist after downgrade.
    const { rows: settings } = await pool.query(
      `SELECT osp.ip_allowlist_enabled, u.plan
       FROM users u
       LEFT JOIN org_security_policy osp ON osp.org_id = u.id
       WHERE u.id = $1`,
      [orgId]
    );
    const enabled = settings[0]?.ip_allowlist_enabled === true && settings[0]?.plan === 'impact';
    let cidrs = [];
    if (enabled) {
      const { rows } = await pool.query('SELECT cidr FROM org_ip_allowlist WHERE org_id = $1', [orgId]);
      cidrs = rows.map(r => r.cidr);
    }
    const entry = { enabled, cidrs, expiry: Date.now() + IP_ALLOWLIST_TTL };
    _ipAllowlistCache.set(orgId, entry);
    return entry;
  } catch (err) {
    // Fail closed: a DB error on an enterprise security control must not silently
    // grant access. Rethrow so requireAuth returns 500 instead of passing the request.
    // Transient errors surface as 500 to the client rather than bypassing the allowlist.
    console.error(JSON.stringify({ ts: new Date().toISOString(), level: 'error',
      msg: 'IP allowlist DB error — failing closed', orgId, err: err.message }));
    throw err;
  }
}

function createMiddleware(pool) {
  const JWT_SECRET   = process.env.JWT_SECRET;
  const PLAN_ORDER            = ['launch', 'flow', 'impact'];
  const BILLING_RETRY_AFTER   = process.env.BILLING_RETRY_AFTER_SECONDS ?? '30';

  async function requireAuth(req, res, next) {
    // Idempotent — skip if a prior middleware already authenticated this request.
    // Still derive impersonation flags from the already-verified user object so that
    // routes chaining two auth middlewares don't silently bypass the write-gate.
    if (req.user) {
      if (req.user._supportImpersonation) {
        req.isImpersonation  = true;
        req.supportSessionId = req.user._supportSessionId || null;
      }
      return next();
    }

    // Prefer explicit Authorization header (Bearer token / API key) over cookie.
    // This lets the volunteer portal send its own JWT even when the org admin
    // vf_token cookie is also present in the browser.
    const fullPath          = (req.baseUrl || '') + (req.path || '');
    const isPortalRoute     = fullPath.startsWith('/api/portal');
    const isVolunteerRoute  = isPortalRoute ||
                              fullPath.startsWith('/api/auth') ||
                              fullPath.startsWith('/api/public') ||
                              fullPath.startsWith('/api/push');
    const cookieToken       = req.cookies?.vf_token;
    const portalCookieToken = isVolunteerRoute ? req.cookies?.vf_portal_token : null;
    const h                 = req.headers.authorization;
    const bearerToken       = h?.startsWith('Bearer ') ? h.slice(7) : null;
    // On the volunteer portal the volunteer's own vf_portal_token must win over an
    // admin vf_token that co-exists in the same browser — the portal authenticates by
    // cookie (no Bearer header), so without this the admin cookie shadows it and
    // /profile rejects with "Volunteer authentication required". Elsewhere the admin
    // cookie keeps precedence.
    const token             = bearerToken ||
                              (isPortalRoute ? (portalCookieToken || cookieToken)
                                             : (cookieToken || portalCookieToken));

    if (!token) {
      return res.status(401).json({ success: false, error: 'Authentication required' });
    }

    // API key authentication (enterprise REST API access)
    if (token.startsWith('vf_live_')) {
      try {
        const keyHash = crypto.createHash('sha256').update(token).digest('hex');
        const { rows } = await pool.query(
          'SELECT * FROM api_keys WHERE key_hash = $1 AND is_active = true',
          [keyHash]
        );
        if (!rows.length) return res.status(401).json({ success: false, error: 'Invalid or revoked API key' });
        const key = rows[0];
        setImmediate(() =>
          pool.query('UPDATE api_keys SET last_used_at = NOW() WHERE id = $1', [key.id]).catch(() => {})
        );
        req.user = { sub: key.org_id, orgId: key.org_id, role: 'api', name: `API: ${key.name}` };
        req.orgId = key.org_id;
        req.locationFilter = null;
        // API keys never carry _supportImpersonation — the impersonation write-block
        // below is intentionally not reached via this path.
        return next();
      } catch {
        return res.status(500).json({ success: false, error: 'Server error' });
      }
    }

    try {
      req.user = jwt.verify(token, JWT_SECRET);
      req.orgId = req.user.orgId ?? req.user.sub;
      req.locationFilter = (req.user.locationRestricted && req.user.locationId) ? req.user.locationId : null;

      // Expose impersonation context so downstream middleware and logAudit can attribute writes correctly.
      if (req.user._supportImpersonation) {
        req.isImpersonation  = true;
        req.supportSessionId = req.user._supportSessionId || null;
      }

      // All JWTs except staff impersonation tokens must carry a session ID.
      // Volunteer portal tokens now use volunteer_sessions (MED-6), so they also require
      // a sid. A sid-less token bypasses the revocation check and grants long-lived API
      // access without any session tracking. Reject it here.
      // Sole exemption:
      //   _supportImpersonation — short-lived (15m) staff JWTs; write-gate uses _supportSessionId
      if (!req.user.sid && !req.user._supportImpersonation) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
      }

      if (req.user.sid) {
        // Volunteer tokens reference volunteer_sessions; all others reference user_sessions.
        const sessionQuery = req.user.role === 'volunteer'
          ? 'SELECT 1 FROM volunteer_sessions WHERE id = $1 AND volunteer_id = $2'
          : 'SELECT 1 FROM user_sessions WHERE id = $1 AND user_id = $2';
        const touchQuery = req.user.role === 'volunteer'
          ? 'UPDATE volunteer_sessions SET last_seen = NOW() WHERE id = $1'
          : 'UPDATE user_sessions SET last_seen = NOW() WHERE id = $1';
        const { rows: sessionRows } = await pool.query(sessionQuery, [req.user.sid, req.user.sub]);
        if (!sessionRows.length) {
          return res.status(401).json({ success: false, error: 'Session revoked or expired' });
        }
        setImmediate(() => pool.query(touchQuery, [req.user.sid]).catch(() => {}));
      }

      // Block mutating verbs when impersonating in view-only mode.
      // Fail closed: missing session ID, DB error, stale heartbeat, or non-support mode → 403.
      // org_id predicate added for defense-in-depth — session must belong to the org being accessed.
      if (req.isImpersonation && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
        if (!req.supportSessionId) {
          return res.status(403).json({ success: false, error: 'Forbidden' });
        }
        try {
          const { rows: sessRows } = await pool.query(
            `SELECT mode FROM support_sessions
             WHERE id = $1 AND org_id = $2 AND is_active = true
               AND last_heartbeat > NOW() - INTERVAL '5 minutes'`,
            [req.supportSessionId, req.orgId]
          );
          if (!sessRows.length || sessRows[0].mode !== 'support') {
            return res.status(403).json({ success: false, error: 'Forbidden' });
          }
        } catch {
          return res.status(403).json({ success: false, error: 'Forbidden' });
        }
      }

      // Volunteer-role JWTs are only valid on portal and auth routes.
      // Block them from all admin routes to prevent privilege escalation.
      if (req.user.role === 'volunteer') {
        const isAllowed = fullPath.startsWith('/api/portal') ||
                          fullPath.startsWith('/api/auth') ||
                          fullPath.startsWith('/api/public') ||
                          fullPath.startsWith('/api/push');
        if (!isAllowed) {
          return res.status(403).json({ success: false, error: 'Forbidden' });
        }
      }

      // IP allowlist enforcement (enterprise feature, admin users only)
      // Skip for volunteers — they access the portal, not the admin API.
      if (req.user.role !== 'volunteer' && req.orgId) {
        const allowlist = await getOrgIpAllowlist(pool, req.orgId);
        if (allowlist.enabled && allowlist.cidrs.length > 0) {
          // Use req.ip (set by Express with trust proxy: 1) — this is the verified
          // client IP after proxy processing. Reading x-forwarded-for[0] directly
          // is attacker-controlled and trivially bypassable by prepending a spoofed IP.
          const clientIp = req.ip || req.socket?.remoteAddress || '';
          // Delegate CIDR matching to PostgreSQL — avoids a JS dependency
          const { rows: match } = await pool.query(
            `SELECT 1 FROM unnest($1::text[]) AS cidr(cidr) WHERE $2::inet <<= cidr::cidr LIMIT 1`,
            [allowlist.cidrs, clientIp]
          );
          if (!match.length) {
            return res.status(403).json({ success: false, error: 'Access denied: IP address not in allowlist' });
          }
        }
      }

      next();
    } catch (err) {
      if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
        return res.status(401).json({ success: false, error: 'Invalid or expired token' });
      }
      return res.status(500).json({ success: false, error: 'Server error' });
    }
  }

  // Allowlist guard: only org admins may proceed.
  // Denylist approaches (blocking 'volunteer') fail open when new roles are added.
  // API keys (role: 'api'), volunteer tokens, and any unrecognised role are all denied.
  function requireAdmin(req, res, next) {
    if (!req.user) return res.status(401).json({ success: false, error: 'Authentication required' });
    // The org owner (user id === org id) is always an admin. Otherwise accept the admin
    // role under both its legacy value ('admin') and the migrated org_roles id ('role_admin').
    const isOwner = req.user.sub === req.orgId;
    const isAdmin = req.user.role === 'admin' || req.user.role === 'role_admin';
    if (!isOwner && !isAdmin) return res.status(403).json({ success: false, error: 'Forbidden' });
    next();
  }

  function requirePlan(...requiredPlans) {
    const minLevel = Math.min(...requiredPlans.map(p => {
      const idx = PLAN_ORDER.indexOf(p);
      if (idx === -1) throw new Error(`requirePlan: unknown plan "${p}"`);
      return idx;
    }));
    return async (req, res, next) => {
      if (!req.orgId) {
        console.error(JSON.stringify({
          ts: new Date().toISOString(), level: 'error',
          msg: 'requirePlan called without req.orgId — possible missing requireAuth',
          userId: req.user?.sub,
        }));
        return res.status(500).json({ success: false, error: 'Internal server error' });
      }
      try {
        // Look up plan on the org owner row (req.orgId), not the sub-user row (req.user.sub).
        // Sub-users have org_id pointing to the owner; req.user.sub is the sub-user's own id.
        const { rows } = await pool.query('SELECT plan FROM users WHERE id = $1', [req.orgId]);
        const userPlan  = rows[0]?.plan ?? 'launch';
        const userLevel = PLAN_ORDER.indexOf(userPlan);
        if (userLevel >= minLevel) return next();
        return res.status(403).json({
          success: false,
          error: 'This feature requires a higher plan',
          requiredPlan: PLAN_ORDER[minLevel],
        });
      } catch (err) {
        console.error(JSON.stringify({
          ts: new Date().toISOString(), level: 'error',
          msg: 'requirePlan DB error — blocking request',
          userId: req.user?.sub,
          orgId: req.orgId,
          err: err.message,
        }));
        res.set('Retry-After', BILLING_RETRY_AFTER);
        return res.status(503).json({ success: false, error: 'Billing service temporarily unavailable. Please try again in a moment.' });
      }
    };
  }

  /**
   * Verifies that any :orgId URL parameter matches the authenticated org.
   * Prevents cross-org data access when a route exposes orgId in the URL.
   */
  function requireOrgContext(req, res, next) {
    const paramOrgId = req.params.orgId;
    if (paramOrgId !== undefined && paramOrgId !== req.orgId) {
      return res.status(403).json({ success: false, error: 'Forbidden' });
    }
    next();
  }

  async function requireActiveSubscription(req, res, next) {
    // Skip: no user context (let requireAuth handle it) or volunteer-portal requests.
    // Always query the org-owner row (req.orgId) — sub-users have trial_end_date = NULL
    // and would otherwise bypass an expired-trial check via the early-exit below.
    // For API keys, requireAuth already sets req.orgId = key.org_id (the owner's row).
    if (!req.user || req.user.role === 'volunteer') return next();

    try {
      const { rows } = await pool.query(
        'SELECT trial_end_date, subscription_status, plan FROM users WHERE id = $1',
        [req.orgId]
      );
      const user = rows[0];
      if (!user) return next(); // let downstream handle missing user

      const trialEnd   = user.trial_end_date ? new Date(user.trial_end_date) : null;
      const isSubscribed = ['active', 'trialing'].includes(user.subscription_status);

      // No trial set (legacy/admin accounts) → pass
      if (!trialEnd) return next();

      // Trial still active → pass
      if (trialEnd > new Date()) return next();

      // Trial expired and no active subscription → block
      if (!isSubscribed) {
        return res.status(402).json({
          success: false,
          error: 'trial_expired',
          trialPlan: user.plan,
          trialEndDate: user.trial_end_date,
        });
      }

      next();
    } catch (err) {
      console.error(JSON.stringify({
        ts: new Date().toISOString(), level: 'error',
        msg: 'requireActiveSubscription DB error — blocking request',
        userId: req.user?.sub,
        orgId: req.orgId,
        err: err.message,
      }));
      // Fail closed: a DB error on the billing check should not silently grant access.
      // Return 503 so the client knows to retry rather than proceed as if subscribed.
      // Retry-After throttles clients to avoid hammering the DB while it recovers.
      res.set('Retry-After', BILLING_RETRY_AFTER);
      return res.status(503).json({
        success: false,
        error: 'Billing service temporarily unavailable. Please try again in a moment.',
      });
    }
  }

  return { requireAuth, requireAdmin, requirePlan, requireOrgContext, requireActiveSubscription };
}

/**
 * Invalidates both org-scoped security caches for an org.
 * Call after any write to org_security_policy or org_ip_allowlist so the next request
 * on this process sees the new policy without waiting for the 60s TTL to expire.
 * Note: only affects this process's cache. Other instances expire naturally via TTL.
 */
function invalidateOrgPolicyCache(orgId) {
  _2faPolicyCache.delete(orgId);
  _ipAllowlistCache.delete(orgId);
}

module.exports = { createMiddleware, parseUserAgent, PLAN_FEATURES, invalidateOrgPolicyCache };
