'use strict';
/**
 * Forum permission utilities.
 *
 * Responsibilities:
 *   - Determine whether a user may access the forum at all
 *   - Resolve author_type (volunteer | organization_member)
 *   - Resolve full author identity (org name, verified flag) for display
 *   - Provide requireForumAccess Express middleware
 */
const { pool } = require('../db');

// users.role values that are allowed to use the forum
const FORUM_ALLOWED_ROLES = new Set(['admin', 'volunteer', 'member', 'employee', 'leader']);

// Roles that belong to an organisation rather than being standalone volunteers
const ORG_MEMBER_ROLES = new Set(['admin', 'member', 'employee', 'leader']);

/**
 * True if the user's role permits forum access.
 * @param {string} role
 */
function canAccessForum(role) {
  return FORUM_ALLOWED_ROLES.has(role);
}

/**
 * Maps users.role → forum author_type.
 * @param {string} role
 * @returns {'volunteer'|'organization_member'}
 */
function resolveAuthorType(role) {
  return ORG_MEMBER_ROLES.has(role) ? 'organization_member' : 'volunteer';
}

/**
 * Resolves the full author identity for a post or comment.
 * Fetches the org owner row for org members to get org_name / verified status.
 *
 * @param {{ sub: string, role: string }} user  - req.user (JWT payload)
 * @param {string} orgId                         - req.orgId
 * @returns {Promise<{
 *   author_type: 'volunteer'|'organization_member',
 *   author_org_id: string|null,
 *   org_name: string|null,
 *   is_verified_org: boolean
 * }>}
 */
async function resolveAuthorIdentity(user, orgId) {
  const authorType = resolveAuthorType(user.role);

  if (authorType === 'volunteer') {
    return { author_type: 'volunteer', author_org_id: null, org_name: null, is_verified_org: false };
  }

  // Fetch the org owner row (orgId always points to the owner's users.id)
  const { rows } = await pool.query(
    'SELECT id, org_name, plan FROM users WHERE id = $1 LIMIT 1',
    [orgId]
  );
  const org = rows[0];
  if (!org) {
    // Org not found — allow the post but strip org attribution
    return { author_type: 'organization_member', author_org_id: orgId, org_name: null, is_verified_org: false };
  }

  return {
    author_type: 'organization_member',
    author_org_id: org.id,
    org_name: org.org_name || null,
    // Paying organisations (flow/impact) are treated as verified
    is_verified_org: org.plan === 'flow' || org.plan === 'impact',
  };
}

/**
 * Express middleware: blocks requests from users not permitted to use the forum.
 * Must be placed after requireAuth so req.user is populated.
 */
function requireForumAccess(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ success: false, error: 'Authentication required' });
  }
  if (!canAccessForum(req.user.role)) {
    return res.status(403).json({ success: false, error: 'Forum access not permitted for your account type' });
  }
  next();
}

/**
 * True when the current user is the org owner (admin role AND their id = orgId).
 * Used to distinguish owners from regular admins for display purposes only;
 * staff moderation is gated by staff auth separately.
 *
 * @param {{ sub: string, role: string }} user
 * @param {string} orgId
 */
function isOrgOwner(user, orgId) {
  return user.role === 'admin' && user.sub === orgId;
}

module.exports = {
  FORUM_ALLOWED_ROLES,
  canAccessForum,
  resolveAuthorType,
  resolveAuthorIdentity,
  requireForumAccess,
  isOrgOwner,
};
