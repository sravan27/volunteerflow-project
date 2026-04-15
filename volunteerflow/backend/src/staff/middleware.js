'use strict';
const jwt    = require('jsonwebtoken');
const crypto = require('crypto');

const STALE_MINUTES = 10;
const MAX_SESSION_HOURS = 4;

// requireStaffAuth(pool) — call as requireStaffAuth(pool) to get middleware fn
function requireStaffAuth(pool) {
  return async (req, res, next) => {
    try {
      const STAFF_JWT_SECRET = process.env.STAFF_JWT_SECRET;
      if (!STAFF_JWT_SECRET) {
        console.error('STAFF_JWT_SECRET is not configured');
        return res.status(500).json({ error: 'Server configuration error' });
      }

      // Prefer httpOnly cookie; fall back to Bearer header for API clients
      const token = req.cookies?.vf_staff_token || req.headers.authorization?.split(' ')[1];
      if (!token) return res.status(401).json({ error: 'No staff token' });

      let payload;
      try {
        payload = jwt.verify(token, STAFF_JWT_SECRET);
      } catch {
        return res.status(401).json({ error: 'Invalid or expired staff token' });
      }

      // Step 1: Check current session validity inline (no global cleanup before this)
      const sessionRes = await pool.query(
        `SELECT is_active, last_seen, created_at FROM staff_sessions WHERE id = $1 AND staff_user_id = $2`,
        [payload.sessionId, payload.staffId]
      );
      const session = sessionRes.rows[0];
      if (
        !session ||
        !session.is_active ||
        new Date(session.last_seen) < new Date(Date.now() - STALE_MINUTES * 60 * 1000) ||
        new Date(session.created_at) < new Date(Date.now() - MAX_SESSION_HOURS * 60 * 60 * 1000)
      ) {
        // Mark this session inactive (non-blocking) then reject
        pool.query('UPDATE staff_sessions SET is_active = false WHERE id = $1', [payload.sessionId]).catch(() => {});
        return res.status(401).json({ error: 'Staff session expired or invalid' });
      }

      // Step 2: Async global cleanup — runs after the current request is unblocked
      pool.query(
        `UPDATE staff_sessions SET is_active = false
         WHERE is_active = true AND (
           last_seen  < NOW() - ($1 * INTERVAL '1 minute')
           OR created_at < NOW() - ($2 * INTERVAL '1 hour')
         )`,
        [STALE_MINUTES, MAX_SESSION_HOURS]
      ).catch(() => {});

      // Step 3: Re-hydrate role and permissions from live DB so a role change or account
      // disable takes effect immediately — JWT claims for these fields are intentionally stale.
      // LEFT JOIN so a deleted role produces a clear 401 rather than a misleading 500 or hang.
      const liveRes = await pool.query(
        `SELECT su.role_id, su.is_system_owner, su.is_active, sr.id AS role_exists, sr.permissions
         FROM staff_users su
         LEFT JOIN staff_roles sr ON su.role_id = sr.id
         WHERE su.id = $1`,
        [payload.staffId]
      );
      const live = liveRes.rows[0];
      if (!live) {
        return res.status(401).json({ error: 'Staff account not found' });
      }
      if (!live.is_active) {
        return res.status(401).json({ error: 'Staff account is disabled' });
      }
      if (!live.role_exists) {
        console.error(`[staff/auth] Staff user ${payload.staffId} has role_id ${live.role_id} which no longer exists`);
        return res.status(401).json({ error: 'Staff role not found — contact an administrator' });
      }

      const livePerms = Object.keys(live.permissions || {}).filter(k => live.permissions[k]);
      // Mirror the system-owner baseline from auth.js so effective perms stay consistent.
      const effectivePerms = live.is_system_owner
        ? [...new Set([...livePerms, 'orgs.manage_trial', 'orgs.manage_lifetime', 'tickets.view', 'tickets.manage', 'tickets.assign'])]
        : livePerms;

      req.staff = {
        ...payload,
        roleId       : live.role_id,
        permissions  : effectivePerms,
        isSystemOwner: live.is_system_owner === true,
      };

      // Step 4: Update last_seen (non-blocking)
      pool.query('UPDATE staff_sessions SET last_seen = NOW() WHERE id = $1', [payload.sessionId]).catch(() => {});

      next();
    } catch (err) {
      console.error('[staff/auth] requireStaffAuth error:', err.message);
      return res.status(500).json({ error: 'Authentication error' });
    }
  };
}

function requirePermission(perm, pool) {
  return (req, res, next) => {
    if (!req.staff?.permissions?.includes(perm)) {
      // Log denial non-blocking
      if (pool) {
        logStaffAudit(pool, {
          staffUserId: req.staff?.staffId || 'unknown',
          staffUserName: req.staff?.name || 'unknown',
          staffRole: req.staff?.roleId || 'unknown',
          category: 'access_denied',
          action: 'denied',
          outcome: 'denied',
          metadata: { requiredPermission: perm, path: req.path },
          ipAddress: req.ip,
          staffSessionId: req.staff?.sessionId,
        }).catch(() => {});
      }
      return res.status(403).json({ error: 'Insufficient permissions', required: perm });
    }
    next();
  };
}

function validateSupportSession(pool) {
  return async (req, res, next) => {
    const orgId = req.params.id;
    const sessionRes = await pool.query(
      'SELECT id FROM support_sessions WHERE staff_user_id = $1 AND org_id = $2 AND is_active = true',
      [req.staff.staffId, orgId]
    );
    if (!sessionRes.rows[0]) {
      return res.status(403).json({ error: 'No active support session for this org' });
    }
    req.supportSessionId = sessionRes.rows[0].id;
    next();
  };
}

async function logStaffAudit(pool, {
  staffUserId, staffUserName, staffRole,
  targetOrgId, targetOrgName,
  category, action,
  resourceType, resourceId,
  fieldChanges, reason,
  ipAddress, staffSessionId, supportSessionId,
  outcome = 'success', metadata,
}) {
  const id = crypto.randomUUID();
  await pool.query(`
    INSERT INTO staff_audit_logs
      (id, staff_user_id, staff_user_name, staff_role,
       target_org_id, target_org_name, category, action,
       resource_type, resource_id, field_changes, reason,
       ip_address, staff_session_id, support_session_id, outcome, metadata)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
  `, [
    id, staffUserId, staffUserName, staffRole,
    targetOrgId || null, targetOrgName || null, category, action,
    resourceType || null, resourceId || null,
    fieldChanges ? JSON.stringify(fieldChanges) : null,
    reason || null, ipAddress || null, staffSessionId || null,
    supportSessionId || null, outcome,
    metadata ? JSON.stringify(metadata) : null,
  ]);
}

/**
 * _ownerGuard — synchronous owner check. Exported for unit testing.
 * Assumes requireStaffAuth has already run (req.staff is populated).
 */
function _ownerGuard(req, res, next) {
  if (req.staff?.isSystemOwner !== true) {
    return res.status(403).json({ error: 'Owner access required' });
  }
  next();
}

/**
 * requireSystemOwner(pool) — middleware factory.
 * Chains requireStaffAuth then the owner guard.
 * Usage: router.use(requireSystemOwner(pool))
 */
function requireSystemOwner(pool) {
  const authMiddleware = requireStaffAuth(pool);
  return (req, res, next) => {
    authMiddleware(req, res, (err) => {
      if (err) return next(err);
      _ownerGuard(req, res, next);
    });
  };
}

module.exports = { requireStaffAuth, requirePermission, validateSupportSession, logStaffAudit, requireSystemOwner, _ownerGuard };
