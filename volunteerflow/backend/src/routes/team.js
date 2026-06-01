// ===== TEAM ROUTES =====

module.exports = function createTeamRouter({
  pool, requireAuth, requireAdmin, requirePlan, writeLimiter, generateId, logAudit, sendEmail, buildFrom, getOrgSettings
}) {
  const express = require('express');
  const crypto  = require('crypto');
  const router = express.Router();

  const FRONTEND_URL = () => (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');

  // Replace app. with router. in the extracted section
router.get('/', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, email, full_name, role, created_at, last_login, managed_program_id FROM users WHERE org_id = $1 ORDER BY created_at ASC',
      [req.orgId]
    );
    res.json({ success: true, data: rows.map(u => ({
      id: u.id,
      name: u.full_name || u.email,
      email: u.email,
      role: u.role,
      isOwner: u.id === req.orgId,
      joinedAt: u.created_at instanceof Date ? u.created_at.toISOString() : (u.created_at || ''),
      lastLogin: u.last_login instanceof Date ? u.last_login.toISOString() : (u.last_login || null),
      managedProgramId: u.managed_program_id || null,
    })) });
  } catch (err) {
    console.error('GET /api/team error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch team' });
  }
});

// POST /api/team/invite — create a team member and email them a set-password link
router.post('/invite', requireAuth, requireAdmin, requirePlan('flow'), writeLimiter, async (req, res) => {
  const email  = (req.body.email || '').trim().toLowerCase();
  const roleId = (req.body.roleId || req.body.role || '').trim();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ success: false, error: 'A valid email is required' });
  }
  if (!roleId) return res.status(400).json({ success: false, error: 'role is required' });
  try {
    // Validate the role exists for this org
    const { rows: roleCheck } = await pool.query('SELECT id FROM org_roles WHERE id = $1', [roleId]);
    if (!roleCheck.length) return res.status(400).json({ success: false, error: 'Invalid role' });

    // Reject if this email already belongs to any account (users.email is globally unique)
    const { rows: existing } = await pool.query('SELECT id, org_id FROM users WHERE email = $1', [email]);
    if (existing.length) {
      const msg = existing[0].org_id === req.orgId
        ? 'That person is already a team member.'
        : 'An account with this email already exists.';
      return res.status(409).json({ success: false, error: msg });
    }

    // One-time set-password token (reuses the reset-password flow). Store the hash; email the raw token.
    const setupToken     = crypto.randomBytes(32).toString('hex');
    const setupTokenHash = crypto.createHash('sha256').update(setupToken).digest('hex');
    const setupExpires   = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days
    // password_hash is NOT NULL; store an unusable placeholder until the invitee sets their own.
    const placeholderHash = 'invite:' + crypto.randomBytes(24).toString('hex');
    const fullName        = email.split('@')[0];
    const id              = generateId();

    // Carry the org name from the org owner (whose user id === org_id) for display consistency.
    const { rows: ownerRows } = await pool.query('SELECT org_name FROM users WHERE id = $1', [req.orgId]);
    const orgName = ownerRows[0]?.org_name || '';

    const { rows } = await pool.query(
      `INSERT INTO users (id, email, password_hash, full_name, org_name, org_id, role,
         email_verified, password_reset_token, password_reset_expires, invite_pending)
       VALUES ($1, $2, $3, $4, $5, $6, $7, true, $8, $9, true)
       RETURNING id, email, full_name, role, created_at`,
      [id, email, placeholderHash, fullName, orgName, req.orgId, roleId, setupTokenHash, setupExpires]
    );

    // Email the invite (fire-and-forget) — set-password link via the existing reset-password page.
    const settings  = await getOrgSettings(req.orgId).catch(() => null);
    const emailFrom  = buildFrom(settings);
    const inviterOrg = (orgName || settings?.org_name || 'your organization').trim();
    const setupUrl   = `${FRONTEND_URL()}/welcome?token=${setupToken}`;
    sendEmail(
      email,
      `You've been invited to join ${inviterOrg} on VolunteerFlow`,
      `Hi,\n\nYou've been invited to join ${inviterOrg} on VolunteerFlow.\n\nClick the link below to set your password and access your account:\n\n${setupUrl}\n\nThis link expires in 7 days.\n\nIf you weren't expecting this invitation you can ignore this email.\n\n— The VolunteerFlow Team`,
      emailFrom
    ).catch((err) => console.error('Team invite email error:', err.message));

    logAudit({ req, category: 'settings', verb: 'invited', resource: email, detail: `Invited as ${roleId}` });
    res.status(201).json({ success: true, data: { id: rows[0].id, email: rows[0].email, role: rows[0].role } });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ success: false, error: 'An account with this email already exists.' });
    }
    console.error('POST /api/team/invite error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to send invitation' });
  }
});

router.put('/:id/role', requireAuth, requireAdmin, requirePlan('flow'), writeLimiter, async (req, res) => {
  const { role } = req.body;
  if (!role || typeof role !== 'string') {
    return res.status(400).json({ success: false, error: 'role is required' });
  }
  const { rows: roleCheck } = await pool.query('SELECT id FROM org_roles WHERE id = $1', [role]);
  if (!roleCheck.length) {
    return res.status(400).json({ success: false, error: 'Invalid role' });
  }
  if (req.params.id === req.user.sub) {
    return res.status(400).json({ success: false, error: 'You cannot change your own role' });
  }
  try {
    const { rows } = await pool.query(
      'UPDATE users SET role = $1 WHERE id = $2 AND org_id = $3 RETURNING id, email, full_name, role, created_at',
      [role, req.params.id, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'User not found' });
    logAudit({ req, category: 'settings', verb: 'updated', resource: rows[0].full_name,
      detail: `Role changed to ${role}` });
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    console.error('PUT /api/team/:id/role error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to update role' });
  }
});

router.delete('/:id', requireAuth, requireAdmin, writeLimiter, async (req, res) => {
  if (req.params.id === req.user.sub) {
    return res.status(400).json({ success: false, error: 'You cannot remove yourself' });
  }
  try {
    const { rows } = await pool.query('SELECT full_name FROM users WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    const { rowCount } = await pool.query('DELETE FROM users WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    if (!rowCount) return res.status(404).json({ success: false, error: 'User not found' });
    if (rows.length) {
      logAudit({ req, category: 'settings', verb: 'deleted', resource: rows[0].full_name,
        detail: 'Team member removed' });
    }
    res.json({ success: true, message: 'Team member removed' });
  } catch (err) {
    console.error('DELETE /api/team/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to remove team member' });
  }
});


  return router;
};
