// ===== PORTAL ROUTES =====

module.exports = function createPortalRouter({
  pool,   requireAuth,   writeLimiter,   generateId,   supabase,   SUPABASE_BUCKET,   upload,   sendEmail,   buildFrom,   getOrgSettings,   fireWebhooks,   fireChatNotifications,   dispatchJobNotif,   logAudit,   jsn,   escHtml,   MILESTONE_DEFS,   avatarUpload,   loginLimiter,   storageEnabled
}) {
  const express = require('express');
  const router = express.Router();

  const bcrypt = require('bcryptjs');
  const jwt = require('jsonwebtoken');
  const crypto = require('crypto');
  const { encryptField, decryptField } = require('../services/encryption');

  const JWT_SECRET = process.env.JWT_SECRET;
  const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';
  const PORTAL_TYPES = new Set(['volunteer', 'staff', 'global']);
  const { validate, schemas } = require('../middleware/validate');
  const { mapEvent } = require('../helpers');

  function mapPortalSettings(row) {
    return {
      portalType:              row.portal_type,
      themeId:                 row.theme_id,
      customHtml:              row.custom_html,
      useCustom:               row.use_custom,
      showVolunteerCount:      row.show_volunteer_count !== false,
      welcomeMessage:          row.welcome_message || '',
      portalName:              row.portal_name    || '',
      showPoweredBy:           row.show_powered_by !== false,
      logoBase64:              row.logo_base64    || '',
      publicProfilesEnabled:   row.public_profiles_enabled === true,
      referralTrackingEnabled: row.referral_tracking_enabled === true,
    };
  }
router.post('/login', loginLimiter, validate(schemas.portal.login), async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) return res.status(400).json({ success: false, error: 'Email and password are required' });
    // The same email can be a volunteer in multiple orgs, each with its own
    // password. Fetch every candidate row (no LIMIT) and authenticate against
    // whichever one's password matches — picking an arbitrary LIMIT 1 row meant
    // a correct password for org B failed because we compared it to org A's hash.
    const { rows: candidates } = await pool.query(
      'SELECT id, email, first_name, last_name, org_id, password_hash, login_attempts, locked_until FROM volunteers WHERE LOWER(email) = $1',
      [email.trim().toLowerCase()]
    );
    if (!candidates.length) {
      // Check if email belongs to an org admin account so we can give a helpful message
      try {
        const orgCheck = await pool.query('SELECT id FROM users WHERE LOWER(email) = $1 LIMIT 1', [email.trim().toLowerCase()]);
        if (orgCheck.rows[0]) {
          return res.status(401).json({ success: false, error: 'This email is registered as an organization account, not a volunteer. Please log in at the main dashboard.' });
        }
      } catch (_) { /* ignore */ }
      return res.status(401).json({ success: false, error: 'Invalid email or password' });
    }

    // Only rows with a real bcrypt hash can authenticate. If none has one, the
    // account exists but no password is set yet → invite/setup flow (oracle-safe
    // generic error; code carries the signal to the frontend only).
    const withHash = candidates.filter((c) => c.password_hash && String(c.password_hash).startsWith('$2'));
    if (!withHash.length) {
      return res.status(401).json({ success: false, error: 'Invalid email or password', code: 'no_password' });
    }

    // C1: always compare against every candidate (no early exit) so response time
    // doesn't leak how many rows exist or which matched. First match wins.
    let vol = null;
    for (const c of withHash) {
      const ok = await bcrypt.compare(password, c.password_hash);
      if (ok && !vol) vol = c;
    }

    // E1: fire-and-forget cleanup of expired lockout rows for DB hygiene
    const expiredIds = candidates
      .filter((c) => c.locked_until && new Date(c.locked_until) <= new Date())
      .map((c) => c.id);
    if (expiredIds.length) {
      pool.query('UPDATE volunteers SET login_attempts = 0, locked_until = NULL WHERE id = ANY($1)', [expiredIds]).catch(() => {});
    }

    // Lockout check on the matched row — after bcrypt, timing is normalized.
    if (vol && vol.locked_until && new Date(vol.locked_until) > new Date()) {
      logAudit({
        req: { ...req, user: { sub: vol.id, fullName: `${vol.first_name} ${vol.last_name}`.trim(), role: 'volunteer' }, orgId: vol.org_id },
        category: 'auth',
        verb: 'portal_login_locked',
        resource: 'Volunteer Portal',
        detail: `Login blocked by active lockout; locked_until=${vol.locked_until}`,
      });
      return res.status(401).json({ success: false, error: 'Invalid email or password' });
    }

    if (!vol) {
      // E2: atomic increment + conditional lock across every password-bearing row
      // for this email, so brute-forcing any org's password trips the lockout.
      const lockedUntil = new Date(Date.now() + 15 * 60 * 1000);
      const ids = withHash.map((c) => c.id);
      await pool.query(
        `UPDATE volunteers
           SET login_attempts = COALESCE(login_attempts, 0) + 1,
               locked_until   = CASE WHEN COALESCE(login_attempts, 0) + 1 >= 10 THEN $1 ELSE locked_until END
         WHERE id = ANY($2)`,
        [lockedUntil, ids]
      );
      logAudit({
        req: { ...req, user: { sub: withHash[0].id, fullName: `${withHash[0].first_name} ${withHash[0].last_name}`.trim(), role: 'volunteer' }, orgId: withHash[0].org_id },
        category: 'auth',
        verb: 'portal_login_failed',
        resource: 'Volunteer Portal',
        detail: 'Invalid password',
      });
      return res.status(401).json({ success: false, error: 'Invalid email or password' });
    }

    // Successful login — reset lockout on the matched row
    await pool.query('UPDATE volunteers SET login_attempts = 0, locked_until = NULL WHERE id = $1', [vol.id]);

    const auditReq = {
      ...req,
      user: {
        sub: vol.id,
        fullName: `${vol.first_name} ${vol.last_name}`.trim(),
        role: 'volunteer',
      },
      orgId: vol.org_id,
    };
    logAudit({
      req: auditReq,
      category: 'auth',
      verb: 'portal_login',
      resource: 'Volunteer Portal',
      detail: '',
    });

    const sid = crypto.randomUUID();
    await pool.query(
      'INSERT INTO volunteer_sessions (id, volunteer_id, ip_address, user_agent) VALUES ($1, $2, $3, $4)',
      [sid, vol.id, req.ip || '', req.headers['user-agent'] || '']
    );
    const token = jwt.sign(
      { sub: vol.id, email: vol.email, fullName: `${vol.first_name} ${vol.last_name}`.trim(), role: 'volunteer', orgId: vol.org_id, sid },
      JWT_SECRET, { expiresIn: JWT_EXPIRES_IN }
    );
    res.cookie('vf_portal_token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/',
    });
    res.json({
      success: true,
      data: {
        user: {
          id: vol.id,
          email: vol.email,
          fullName: `${vol.first_name} ${vol.last_name}`.trim(),
        },
      },
    });
  } catch (err) {
    console.error('Portal login error:', err.message, err.stack);
    res.status(500).json({ success: false, error: 'Login failed' });
  }
});

router.post('/logout', async (req, res) => {
  // Best-effort: delete the volunteer_sessions row so the token is immediately revoked
  // server-side. Failures (expired token, already-logged-out) are silently ignored —
  // the cookie is always cleared regardless.
  try {
    const raw = req.cookies?.vf_portal_token;
    if (raw) {
      const payload = jwt.verify(raw, JWT_SECRET);
      if (payload?.sid && payload?.sub) {
        await pool.query(
          'DELETE FROM volunteer_sessions WHERE id = $1 AND volunteer_id = $2',
          [payload.sid, payload.sub]
        );
      }
    }
  } catch { /* expired or invalid token — nothing to clean up */ }
  res.clearCookie('vf_portal_token', {
    path: '/',
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
  });
  res.json({ success: true });
});

router.post('/setup-password', writeLimiter, validate(schemas.portal.setupPassword), async (req, res) => {
  try {
    const { token: rawToken, password } = req.body;
    const token = typeof rawToken === 'string' ? rawToken.trim() : rawToken;
    if (!password) return res.status(400).json({ success: false, error: 'Password is required' });
    if (password.length < 8) return res.status(400).json({ success: false, error: 'Password must be at least 8 characters' });
    if (!token) return res.status(400).json({ success: false, error: 'Invalid or expired setup link. Please contact your organization for a new invite.' });

    const { rows } = await pool.query(
      'SELECT id, org_id, password_hash, portal_invite_token, portal_invite_expires FROM volunteers WHERE portal_invite_token = $1 LIMIT 1',
      [token]
    );
    const vol = rows[0];

    if (!vol) {
      return res.status(400).json({ success: false, error: 'Invalid or expired setup link. Please contact your organization for a new invite.' });
    }
    // Already activated — idempotent rejection
    if (vol.password_hash && String(vol.password_hash).startsWith('$2')) {
      return res.status(400).json({ success: false, error: 'This invite link has already been used. Please use the login form or request a new invite.' });
    }
    if (!vol.portal_invite_expires || new Date(vol.portal_invite_expires) < new Date()) {
      return res.status(400).json({ success: false, error: 'This setup link has expired. Please contact your organization for a new invite.' });
    }

    const hash = await bcrypt.hash(password, 12);
    const { rowCount } = await pool.query(
      `UPDATE volunteers
          SET password_hash = $1,
              portal_invite_token = NULL,
              portal_invite_expires = NULL
        WHERE id = $2
          AND portal_invite_token = $3
          AND password_hash IS NULL`,
      [hash, vol.id, token]
    );
    if (rowCount === 0) {
      console.warn(JSON.stringify({ ts: new Date().toISOString(), level: 'warn', event: 'portal_invite_replay_attempt', volunteerId: vol.id, orgId: vol.org_id, ip: req.ip }));
      return res.status(400).json({ success: false, error: 'This invite link has already been used. Please use the login form or request a new invite.' });
    }

    console.info(JSON.stringify({ ts: new Date().toISOString(), level: 'info', event: 'portal_account_activated', volunteerId: vol.id, orgId: vol.org_id, ip: req.ip }));
    res.json({ success: true });
  } catch (err) {
    console.error('Portal setup-password error:', err.message);
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// POST /api/portal/forgot-password
router.post('/forgot-password', loginLimiter, validate(schemas.portal.forgotPassword), async (req, res) => {
  try {
    const { email } = req.body || {};
    if (!email) return res.status(400).json({ success: false, error: 'Email is required' });
    const { rows } = await pool.query(
      'SELECT id, first_name, last_name FROM volunteers WHERE LOWER(email) = $1 LIMIT 1',
      [email.trim().toLowerCase()]
    );
    const vol = rows[0];
    // Always return success to avoid email enumeration
    if (vol) {
      const resetToken     = crypto.randomBytes(32).toString('hex');
      const resetTokenHash = crypto.createHash('sha256').update(resetToken).digest('hex');
      const resetExpires   = new Date(Date.now() + 60 * 60 * 1000); // 1 hour
      await pool.query(
        'UPDATE volunteers SET password_reset_token = $1, password_reset_expires = $2 WHERE id = $3',
        [resetTokenHash, resetExpires, vol.id]
      );
      const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');
      const resetUrl = `${frontendUrl}/portal-reset-password?token=${resetToken}`;
      const fullName = `${vol.first_name} ${vol.last_name}`.trim();
      sendEmail(
        email.trim().toLowerCase(),
        'Reset your volunteer portal password',
        `Hi ${fullName},\n\nWe received a request to reset your volunteer portal password. Click the link below to set a new password:\n\n${resetUrl}\n\nThis link expires in 1 hour. If you did not request a password reset, you can ignore this email.\n\n— The VolunteerFlow Team`,
        undefined
      ).catch((err) => console.error('Portal password reset email error:', err.message));
    }
    res.json({ success: true });
  } catch (err) {
    console.error('POST /api/portal/forgot-password error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to process request' });
  }
});

// POST /api/portal/reset-password
router.post('/reset-password', writeLimiter, validate(schemas.portal.resetPassword), async (req, res) => {
  try {
    const { token, password } = req.body || {};
    if (!token || !password) return res.status(400).json({ success: false, error: 'Token and password are required' });
    if (password.length < 8) return res.status(400).json({ success: false, error: 'Password must be at least 8 characters' });
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const { rows } = await pool.query(
      'SELECT id, password_reset_expires FROM volunteers WHERE password_reset_token = $1 LIMIT 1',
      [tokenHash]
    );
    const vol = rows[0];
    if (!vol) return res.status(400).json({ success: false, error: 'Invalid or expired reset link.' });
    if (!vol.password_reset_expires || new Date(vol.password_reset_expires) < new Date()) {
      return res.status(400).json({ success: false, error: 'This reset link has expired. Please request a new one.' });
    }
    const newHash = await bcrypt.hash(password, 12);
    await pool.query(
      'UPDATE volunteers SET password_hash = $1, password_reset_token = NULL, password_reset_expires = NULL, login_attempts = 0, locked_until = NULL WHERE id = $2',
      [newHash, vol.id]
    );
    res.json({ success: true });
  } catch (err) {
    console.error('POST /api/portal/reset-password error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to reset password' });
  }
});

// Public — returns the platform-wide theme catalog from system_settings
router.get('/themes', async (req, res) => {
  try {
    const { rows } = await pool.query("SELECT value FROM system_settings WHERE key = 'themes'");
    res.json(rows.length ? rows[0].value : []);
  } catch (err) {
    console.error('GET /api/portal/themes error:', err.message);
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

router.get('/settings/:type', async (req, res) => {
  const { type } = req.params;
  if (!PORTAL_TYPES.has(type)) return res.status(400).json({ error: 'Invalid portal type' });
  // Optional auth: if a valid staff token is present, scope to that org (Portal Designer)
  let orgId = null;
  const h = req.headers.authorization;
  if (h && h.startsWith('Bearer ')) {
    try { const u = jwt.verify(h.slice(7), JWT_SECRET); orgId = u.orgId ?? u.sub; } catch { /* public request */ }
  }
  try {
    const { rows } = orgId
      ? await pool.query(
          `SELECT ps.*, os.portal_name, os.show_powered_by, os.logo_base64, os.public_profiles_enabled, os.referral_tracking_enabled
           FROM portal_settings ps
           LEFT JOIN org_settings os ON os.id = ps.org_id
           WHERE ps.portal_type = $1 AND ps.org_id = $2 LIMIT 1`,
          [type, orgId]
        )
      : await pool.query(
          `SELECT ps.*, os.portal_name, os.show_powered_by, os.logo_base64, os.public_profiles_enabled, os.referral_tracking_enabled
           FROM portal_settings ps
           LEFT JOIN org_settings os ON os.id = ps.org_id
           WHERE ps.portal_type = $1 ORDER BY ps.updated_at DESC LIMIT 1`,
          [type]
        );
    if (process.env.NODE_ENV !== 'production') {
      console.info(JSON.stringify({ ts: new Date().toISOString(), level: 'debug', msg: 'portal GET', type, orgId, rows: rows.length, row_id: rows[0]?.id, theme_id: rows[0]?.theme_id }));
    }
    const base = rows.length
      ? mapPortalSettings(rows[0])
      : { portalType: type, themeId: 'default', customHtml: '', useCustom: false, portalName: '', showPoweredBy: true, logoBase64: '' };
    // Embed the theme colors so clients don't need a separate /portal/themes call
    let themeColors = null;
    try {
      const { rows: tRows } = await pool.query("SELECT value FROM system_settings WHERE key = 'themes'");
      if (tRows.length && Array.isArray(tRows[0].value)) {
        const found = tRows[0].value.find(t => t.id === base.themeId);
        if (found && found.colors) themeColors = found.colors;
      }
      if (!themeColors) console.warn(`[portal] themeColors not found for themeId="${base.themeId}" — client will fall back to /portal/themes`);
    } catch (e) { console.error('[portal] Failed to load theme colors from system_settings:', e.message); }
    res.set('Cache-Control', 'no-store');
    res.json({ ...base, themeColors });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/settings/:type', requireAuth, async (req, res) => {
  const { type } = req.params;
  if (!PORTAL_TYPES.has(type)) return res.status(400).json({ error: 'Invalid portal type' });
  const { themeId, customHtml, useCustom, showVolunteerCount, welcomeMessage } = req.body;
  try {
    await pool.query(
      `INSERT INTO portal_settings (id, org_id, portal_type, theme_id, custom_html, use_custom, show_volunteer_count, welcome_message, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
       ON CONFLICT (id) DO UPDATE SET
         theme_id             = EXCLUDED.theme_id,
         custom_html          = EXCLUDED.custom_html,
         show_volunteer_count = EXCLUDED.show_volunteer_count,
         welcome_message      = EXCLUDED.welcome_message,
         use_custom = EXCLUDED.use_custom,
         updated_at = NOW()`,
      [`${req.orgId}:${type}`, req.orgId, type, themeId || 'default', customHtml || '', useCustom === true, showVolunteerCount !== false, welcomeMessage || '']
    );
    const { rows } = await pool.query(
      'SELECT * FROM portal_settings WHERE portal_type = $1 AND org_id = $2', [type, req.orgId]
    );
    logAudit({ req, category: 'settings', verb: 'updated', resource: 'Portal', detail: `${type} theme updated` });
    res.json(mapPortalSettings(rows[0]));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Volunteer Portal (authenticated volunteer-facing API) ──────────────────────

// Helper: attach real signedUp counts to shifts for a set of event rows
async function withShiftCounts(rows, orgId) {
  if (!rows.length) return [];
  const eventIds = rows.map(r => r.id);
  const { rows: shiftRows } = await pool.query(
    `SELECT event_id, shift_id, COUNT(*) AS cnt
     FROM applications
     WHERE org_id = $1 AND event_id = ANY($2) AND shift_id IS NOT NULL AND status = 'APPROVED'
     GROUP BY event_id, shift_id`,
    [orgId, eventIds]
  );
  const shiftCounts = {};
  for (const row of shiftRows) {
    if (!shiftCounts[row.event_id]) shiftCounts[row.event_id] = {};
    shiftCounts[row.event_id][row.shift_id] = parseInt(row.cnt, 10);
  }
  return rows.map(r => {
    const ev = mapEvent(r);
    const counts = shiftCounts[ev.id] || {};
    ev.shifts = (ev.shifts ?? []).map(s => ({ ...s, signedUp: counts[s.id] ?? s.signedUp ?? 0 }));
    return ev;
  });
}

router.get('/events', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT e.*,
         (SELECT COUNT(*) FROM applications a WHERE a.event_id = e.id AND a.status = 'APPROVED') AS participant_count,
         0 AS application_count
       FROM events e
       WHERE e.org_id = $1
         AND e.status NOT IN ('DRAFT','CANCELLED')
         AND (e.start_date IS NULL OR e.start_date >= TO_CHAR(NOW() - INTERVAL '1 day', 'YYYY-MM-DD'))
       ORDER BY e.start_date ASC NULLS LAST`,
      [req.orgId]
    );
    const events = await withShiftCounts(rows, req.orgId);
    res.json({ success: true, data: events });
  } catch (err) {
    console.error('GET /api/portal/events error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch events' });
  }
});

router.get('/events/:id', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT e.*,
         (SELECT COUNT(*) FROM applications a WHERE a.event_id = e.id AND a.status = 'APPROVED') AS participant_count,
         0 AS application_count
       FROM events e
       WHERE e.id = $1 AND e.org_id = $2`,
      [req.params.id, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Event not found' });
    const [event] = await withShiftCounts(rows, req.orgId);
    res.json({ success: true, data: event });
  } catch (err) {
    console.error('GET /api/portal/events/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch event' });
  }
});

router.get('/profile', requireAuth, async (req, res) => {
  // requireAuth accepts either the staff `vf_token` or the volunteer `vf_portal_token`,
  // so a logged-in admin browsing /volunteerportal will pass auth here. Reject early
  // with 401 so the frontend's silent catch absorbs it cleanly instead of a confusing
  // "profile not found" 404 in DevTools.
  if (req.user?.role !== 'volunteer') {
    return res.status(401).json({ success: false, error: 'Volunteer authentication required' });
  }
  try {
    const { rows } = await pool.query(
      'SELECT * FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Volunteer profile not found' });
    const v = rows[0];
    let avatarUrl = null;
    if (v.avatar && storageEnabled) {
      const { data: signed, error: signErr } = await supabase.storage
        .from(SUPABASE_BUCKET)
        .createSignedUrl(v.avatar, 3600);
      if (signErr) console.warn('GET /api/portal/profile: signed URL failed:', signErr.message);
      avatarUrl = signed?.signedUrl ?? null;
    }
    res.json({ success: true, data: {
      id: v.id,
      firstName: v.first_name,
      lastName: v.last_name,
      name: `${v.first_name} ${v.last_name}`.trim(),
      email: v.email,
      phone: v.phone || '',
      joinDate: v.join_date || v.created_at,
      hoursContributed: v.hours_contributed || 0,
      status: v.status,
      availability: v.availability ?? null,
      emergencyContactName: v.emergency_contact_name || '',
      emergencyContactPhone: v.emergency_contact_phone || '',
      emergencyContactRelationship: v.emergency_contact_relationship || '',
      avatarUrl,
    }});
  } catch (err) {
    console.error('GET /api/portal/profile error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch profile' });
  }
});

router.put('/profile', requireAuth, writeLimiter, validate(schemas.portal.updateProfile), async (req, res) => {
  try {
    const { firstName, lastName, phone, availability, emergencyContactName, emergencyContactPhone, emergencyContactRelationship } = req.body;
    const { rows } = await pool.query(
      'SELECT id FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Volunteer profile not found' });
    const volId = rows[0].id;
    await pool.query(
      `UPDATE volunteers SET
         first_name = COALESCE($1, first_name),
         last_name  = COALESCE($2, last_name),
         phone      = COALESCE($3, phone)
       WHERE id = $4`,
      [firstName || null, lastName || null, phone ?? null, volId]
    );
    if (emergencyContactName !== undefined || emergencyContactPhone !== undefined || emergencyContactRelationship !== undefined) {
      // Only update a field if a non-blank value is provided; never blank it out
      const ecSets = [];
      const ecParams = [];
      let ecIdx = 1;
      if (typeof emergencyContactName === 'string' && emergencyContactName.trim()) {
        ecSets.push(`emergency_contact_name = $${ecIdx++}`); ecParams.push(emergencyContactName.trim());
      }
      if (typeof emergencyContactPhone === 'string' && emergencyContactPhone.trim()) {
        ecSets.push(`emergency_contact_phone = $${ecIdx++}`); ecParams.push(emergencyContactPhone.trim());
      }
      if (typeof emergencyContactRelationship === 'string' && emergencyContactRelationship.trim()) {
        ecSets.push(`emergency_contact_relationship = $${ecIdx++}`); ecParams.push(emergencyContactRelationship.trim());
      }
      if (ecSets.length) {
        ecParams.push(volId);
        await pool.query(`UPDATE volunteers SET ${ecSets.join(', ')} WHERE id = $${ecIdx}`, ecParams);
      }
    }
    if (availability !== undefined) {
      const avail = (availability && typeof availability === 'object' &&
        Array.isArray(availability.days) && Array.isArray(availability.times))
        ? JSON.stringify(availability) : null;
      await pool.query('UPDATE volunteers SET availability = $1 WHERE id = $2', [avail, volId]);
    }
    res.json({ success: true });
  } catch (err) {
    console.error('PUT /api/portal/profile error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to update profile' });
  }
});

router.post('/profile/avatar', requireAuth, writeLimiter, avatarUpload.single('avatar'), async (req, res) => {
  if (!storageEnabled) return res.status(503).json({ success: false, error: 'Storage not configured' });
  if (!req.file) return res.status(400).json({ success: false, error: 'No file uploaded' });
  try {
    const { rows } = await pool.query(
      'SELECT id FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });
    const volId = rows[0].id;
    const storagePath = `avatars/${req.orgId}/${volId}`;
    const { error: uploadError } = await supabase.storage
      .from(SUPABASE_BUCKET)
      .upload(storagePath, req.file.buffer, { contentType: req.file.mimetype, upsert: true });
    if (uploadError) throw uploadError;
    await pool.query('UPDATE volunteers SET avatar = $1 WHERE id = $2', [storagePath, volId]);
    const { data: signed, error: signError } = await supabase.storage
      .from(SUPABASE_BUCKET)
      .createSignedUrl(storagePath, 3600);
    if (signError) throw signError;
    res.json({ success: true, data: { avatarUrl: signed?.signedUrl ?? null } });
  } catch (err) {
    console.error('POST /api/portal/profile/avatar error:', err.message);
    res.status(500).json({ success: false, error: 'Upload failed' });
  }
});

// Self-service account deletion. Required by Apple App Store Review Guideline 5.1.1(v)
// and Google Play Data deletion policy for any app that creates user accounts.
// Wipes all volunteer-owned data; preserves audit_log entries (legal retention requirement).
router.delete('/account', requireAuth, writeLimiter, async (req, res) => {
  const client = await pool.connect();
  try {
    const { rows: volRows } = await client.query(
      'SELECT id FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    if (!volRows.length) return res.status(404).json({ success: false, error: 'Volunteer profile not found' });
    const volId = volRows[0].id;

    await client.query('BEGIN');

    // Tables with volunteer_id but no FK CASCADE — explicit deletes
    await client.query('DELETE FROM training_completions    WHERE volunteer_id = $1', [volId]);
    await client.query('DELETE FROM training_attempts       WHERE volunteer_id = $1', [volId]).catch(() => {});
    await client.query('DELETE FROM background_check_runs   WHERE volunteer_id = $1', [volId]).catch(() => {});
    await client.query('DELETE FROM issued_badges           WHERE volunteer_id = $1', [volId]).catch(() => {});
    await client.query('DELETE FROM waiver_signatures       WHERE volunteer_id = $1', [volId]).catch(() => {});
    await client.query('DELETE FROM milestones              WHERE volunteer_id = $1', [volId]).catch(() => {});
    await client.query('DELETE FROM survey_responses        WHERE volunteer_id = $1', [volId]).catch(() => {});
    await client.query('DELETE FROM volunteer_message_log   WHERE volunteer_id = $1', [volId]).catch(() => {});
    await client.query('DELETE FROM incidents               WHERE volunteer_id = $1', [volId]).catch(() => {});
    await client.query('DELETE FROM health_certs            WHERE volunteer_id = $1', [volId]).catch(() => {});
    await client.query('DELETE FROM volunteer_insurance_certs WHERE volunteer_id = $1', [volId]).catch(() => {});

    // Main row — FK CASCADEs handle applications, hours_log, references, orientation,
    // onboarding, sessions, push_subscriptions; event_checkins is ON DELETE SET NULL (kept for org records).
    await client.query('DELETE FROM volunteers WHERE id = $1', [volId]);

    await client.query('COMMIT');

    // Best-effort: remove avatar from Supabase Storage (post-commit; failure does not roll back DB)
    try {
      if (storageEnabled) {
        await supabase.storage.from(SUPABASE_BUCKET).remove([`avatars/${req.orgId}/${volId}`]);
      }
    } catch (e) { /* non-fatal */ }

    logAudit({ req, category: 'auth', verb: 'delete', resource: 'Volunteer self-delete', detail: `volunteer_id=${volId}` });
    res.json({ success: true });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('DELETE /api/portal/account error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to delete account' });
  } finally {
    client.release();
  }
});

router.get('/my-signups', requireAuth, async (req, res) => {
  try {
    const { rows: volRows } = await pool.query(
      'SELECT id FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    if (!volRows.length) return res.json({ success: true, data: [] });
    const { rows } = await pool.query(
      `SELECT a.id, a.event_id, a.shift_id, a.status, a.waitlist_position, a.created_at,
              e.title, e.start_date, e.end_date, e.location, e.category, e.description,
              e.chat_enabled,
              CASE WHEN a.shift_id IS NOT NULL THEN
                (SELECT s->>'name' FROM jsonb_array_elements(COALESCE(e.shifts,'[]'::jsonb)) s WHERE s->>'id' = a.shift_id LIMIT 1)
              END AS shift_name,
              CASE WHEN a.shift_id IS NOT NULL THEN
                (SELECT s->>'date' FROM jsonb_array_elements(COALESCE(e.shifts,'[]'::jsonb)) s WHERE s->>'id' = a.shift_id LIMIT 1)
              END AS shift_date,
              CASE WHEN a.shift_id IS NOT NULL THEN
                (SELECT s->>'startTime' FROM jsonb_array_elements(COALESCE(e.shifts,'[]'::jsonb)) s WHERE s->>'id' = a.shift_id LIMIT 1)
              END AS shift_start_time,
              CASE WHEN a.shift_id IS NOT NULL THEN
                (SELECT s->>'endTime' FROM jsonb_array_elements(COALESCE(e.shifts,'[]'::jsonb)) s WHERE s->>'id' = a.shift_id LIMIT 1)
              END AS shift_end_time
       FROM applications a
       JOIN events e ON e.id = a.event_id
       WHERE a.volunteer_id = $1 AND a.org_id = $2
       ORDER BY e.start_date DESC`,
      [volRows[0].id, req.orgId]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error('GET /api/portal/my-signups error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch signups' });
  }
});

router.post('/signup', requireAuth, writeLimiter, validate(schemas.portal.signup), async (req, res) => {
  try {
    const { eventId, shiftId } = req.body;
    if (!eventId) return res.status(400).json({ success: false, error: 'eventId required' });
    const { rows: volRows } = await pool.query(
      'SELECT id FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    if (!volRows.length) return res.status(404).json({ success: false, error: 'Volunteer profile not found' });
    const volunteerId = volRows[0].id;
    // Duplicate check: per shift if shiftId provided, else per event
    const dupCheck = shiftId
      ? await pool.query(
          'SELECT id FROM applications WHERE volunteer_id = $1 AND event_id = $2 AND shift_id = $3',
          [volunteerId, eventId, shiftId]
        )
      : await pool.query(
          'SELECT id FROM applications WHERE volunteer_id = $1 AND event_id = $2 AND shift_id IS NULL',
          [volunteerId, eventId]
        );
    if (dupCheck.rows.length) return res.status(409).json({ success: false, error: 'Already signed up for this shift' });

    let signupStatus = 'APPROVED';
    let waitlistPosition = null;

    // Check capacity and waitlist eligibility for shift signups
    if (shiftId) {
      const { rows: eventRows } = await pool.query(
        'SELECT shifts FROM events WHERE id = $1 AND org_id = $2 LIMIT 1',
        [eventId, req.orgId]
      );
      if (eventRows.length) {
        const shifts = eventRows[0].shifts ?? [];
        const shift = shifts.find(s => s.id === shiftId);
        if (shift) {
          // Conflict detection: check for time overlap with other approved shifts
          if (shift.date && shift.startTime && shift.endTime) {
            const { rows: existingShifts } = await pool.query(
              `SELECT e2.title AS event_title,
                      (SELECT elem->>'name' FROM jsonb_array_elements(COALESCE(e2.shifts,'[]'::jsonb)) elem WHERE elem->>'id' = a.shift_id LIMIT 1) AS shift_name,
                      (SELECT elem->>'date' FROM jsonb_array_elements(COALESCE(e2.shifts,'[]'::jsonb)) elem WHERE elem->>'id' = a.shift_id LIMIT 1) AS shift_date,
                      (SELECT elem->>'startTime' FROM jsonb_array_elements(COALESCE(e2.shifts,'[]'::jsonb)) elem WHERE elem->>'id' = a.shift_id LIMIT 1) AS shift_start,
                      (SELECT elem->>'endTime' FROM jsonb_array_elements(COALESCE(e2.shifts,'[]'::jsonb)) elem WHERE elem->>'id' = a.shift_id LIMIT 1) AS shift_end
               FROM applications a
               JOIN events e2 ON e2.id = a.event_id
               WHERE a.volunteer_id = $1 AND a.org_id = $2 AND a.status = 'APPROVED' AND a.shift_id IS NOT NULL`,
              [volunteerId, req.orgId]
            );
            const parseTime = t => {
              const m = String(t).match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
              if (!m) return null;
              let h = parseInt(m[1], 10);
              const min = parseInt(m[2], 10);
              const ampm = (m[3] || '').toUpperCase();
              if (ampm === 'PM' && h !== 12) h += 12;
              if (ampm === 'AM' && h === 12) h = 0;
              return h * 60 + min;
            };
            const newStart = parseTime(shift.startTime);
            const newEnd   = parseTime(shift.endTime);
            if (newStart !== null && newEnd !== null) {
              for (const ex of existingShifts) {
                if (ex.shift_date !== shift.date) continue;
                const exStart = parseTime(ex.shift_start);
                const exEnd   = parseTime(ex.shift_end);
                if (exStart === null || exEnd === null) continue;
                if (newStart < exEnd && exStart < newEnd) {
                  return res.status(409).json({
                    success: false,
                    error: `Schedule conflict: you're already signed up for "${ex.shift_name}" (${ex.event_title}) at ${ex.shift_start}–${ex.shift_end}`
                  });
                }
              }
            }
          }

          const { rows: countRows } = await pool.query(
            "SELECT COUNT(*) AS cnt FROM applications WHERE event_id = $1 AND shift_id = $2 AND org_id = $3 AND status = 'APPROVED'",
            [eventId, shiftId, req.orgId]
          );
          const signedUp = parseInt(countRows[0].cnt, 10);
          if (signedUp >= (shift.capacity ?? 10)) {
            if (!shift.permissions?.allowWaitlist) {
              return res.status(409).json({ success: false, error: 'This shift is full' });
            }
            // Shift is full and waitlist is enabled — add to waitlist
            const { rows: posRows } = await pool.query(
              "SELECT COALESCE(MAX(waitlist_position), 0) AS max_pos FROM applications WHERE event_id = $1 AND shift_id = $2 AND org_id = $3 AND status = 'WAITLISTED'",
              [eventId, shiftId, req.orgId]
            );
            waitlistPosition = parseInt(posRows[0].max_pos, 10) + 1;
            signupStatus = 'WAITLISTED';
          }
        }
      }
    }

    const id = crypto.randomUUID();
    await pool.query(
      'INSERT INTO applications (id, org_id, volunteer_id, event_id, shift_id, status, waitlist_position) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [id, req.orgId, volunteerId, eventId, shiftId || null, signupStatus, waitlistPosition]
    );
    const notifEvent = signupStatus === 'WAITLISTED' ? 'signup_waitlisted' : 'signup_confirmed';
    dispatchJobNotif(pool, notifEvent, { orgId: req.orgId, volunteerId }).catch(() => {});
    if (signupStatus === 'APPROVED') checkAndAwardMilestones(pool, req.orgId, volunteerId).catch(() => {});
    // Fire automation trigger (fire-and-forget)
    fireAutomation(pool, 'volunteer_signup', {
      orgId: req.orgId, volunteerId, eventId, shiftId: shiftId || null, status: signupStatus,
    }).catch(() => {});
    res.status(201).json({ success: true, data: { id, status: signupStatus, waitlistPosition } });
  } catch (err) {
    console.error('POST /api/portal/signup error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to sign up' });
  }
});

router.delete('/signup/:eventId', requireAuth, async (req, res) => {
  try {
    const { rows: volRows } = await pool.query(
      'SELECT id FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    if (!volRows.length) return res.status(404).json({ success: false, error: 'Volunteer profile not found' });
    const shiftId = req.query.shiftId || null;
    let deletedStatus = null;
    if (shiftId) {
      const { rows: existing } = await pool.query(
        'SELECT id, status FROM applications WHERE volunteer_id = $1 AND event_id = $2 AND shift_id = $3 AND org_id = $4 LIMIT 1',
        [volRows[0].id, req.params.eventId, shiftId, req.orgId]
      );
      if (existing.length) deletedStatus = existing[0].status;
      await pool.query(
        'DELETE FROM applications WHERE volunteer_id = $1 AND event_id = $2 AND shift_id = $3 AND org_id = $4',
        [volRows[0].id, req.params.eventId, shiftId, req.orgId]
      );
    } else {
      await pool.query(
        'DELETE FROM applications WHERE volunteer_id = $1 AND event_id = $2 AND shift_id IS NULL AND org_id = $3',
        [volRows[0].id, req.params.eventId, req.orgId]
      );
    }
    // If an APPROVED shift signup was cancelled, promote the next waitlisted volunteer
    if (shiftId && deletedStatus === 'APPROVED') {
      const { rows: nextRows } = await pool.query(
        `SELECT id, volunteer_id FROM applications
         WHERE event_id = $1 AND shift_id = $2 AND org_id = $3 AND status = 'WAITLISTED'
         ORDER BY waitlist_position ASC LIMIT 1`,
        [req.params.eventId, shiftId, req.orgId]
      );
      if (nextRows.length) {
        await pool.query(
          "UPDATE applications SET status = 'APPROVED', waitlist_position = NULL WHERE id = $1",
          [nextRows[0].id]
        );
        // Renumber remaining waitlist positions
        await pool.query(
          `UPDATE applications SET waitlist_position = waitlist_position - 1
           WHERE event_id = $1 AND shift_id = $2 AND org_id = $3 AND status = 'WAITLISTED'`,
          [req.params.eventId, shiftId, req.orgId]
        );
        dispatchJobNotif(pool, 'signup_confirmed', { orgId: req.orgId, volunteerId: nextRows[0].volunteer_id }).catch(() => {});
      }
    }
    // Fire automation trigger for cancellation (fire-and-forget)
    // We look up the volunteer by email to get their ID
    pool.query('SELECT id FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]).then(({ rows: vr }) => {
      if (vr.length) {
        fireAutomation(pool, 'volunteer_cancel', {
          orgId: req.orgId, volunteerId: vr[0].id,
          eventId: req.params.eventId, shiftId: shiftId || null,
        }).catch(() => {});
      }
    }).catch(() => {});
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/portal/signup error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to cancel signup' });
  }
});

// ── Volunteer Portal — Training ───────────────────────────────────────────────

router.get('/training', requireAuth, async (req, res) => {
  try {
    const { rows: volRows } = await pool.query(
      'SELECT id, first_name, last_name FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    if (!volRows.length) return res.json({ success: true, data: [] });
    const volId = volRows[0].id;

    // Assignments for this volunteer
    const { rows: assignRows } = await pool.query(
      'SELECT course_id, due_date FROM training_assignments WHERE person_id = $1 AND org_id = $2',
      [volId, req.orgId]
    );
    const assignedIds = new Set(assignRows.map(r => r.course_id));
    const dueDates = Object.fromEntries(assignRows.map(r => [r.course_id, r.due_date ?? null]));

    // Published courses — all of them if no assignments, otherwise only assigned ones
    const { rows: courseRows } = await pool.query(
      'SELECT * FROM training_courses WHERE org_id = $1 AND published = true ORDER BY created_at ASC',
      [req.orgId]
    );
    const visibleCourses = assignedIds.size > 0
      ? courseRows.filter(c => assignedIds.has(c.id))
      : courseRows;

    if (!visibleCourses.length) return res.json({ success: true, data: [] });

    // Section progress for this volunteer
    const courseIds = visibleCourses.map(c => c.id);
    const { rows: progressRows } = await pool.query(
      'SELECT course_id, section_id FROM training_section_progress WHERE volunteer_id = $1 AND org_id = $2 AND course_id = ANY($3)',
      [volId, req.orgId, courseIds]
    );
    const progressMap = {};
    for (const r of progressRows) {
      if (!progressMap[r.course_id]) progressMap[r.course_id] = [];
      progressMap[r.course_id].push(r.section_id);
    }

    // Completions
    const { rows: compRows } = await pool.query(
      'SELECT course_id FROM training_completions WHERE volunteer_id = $1 AND org_id = $2 AND course_id = ANY($3)',
      [volId, req.orgId, courseIds]
    );
    const completedIds = new Set(compRows.map(r => r.course_id));

    const data = visibleCourses.map(c => ({
      id: c.id,
      title: c.title,
      description: c.description,
      category: c.category,
      color: c.color,
      estimatedMinutes: c.estimated_minutes,
      sections: c.sections ?? [],
      dueDate: dueDates[c.id] ?? null,
      completedSections: progressMap[c.id] ?? [],
      completed: completedIds.has(c.id),
    }));
    res.json({ success: true, data });
  } catch (err) {
    console.error('GET /api/portal/training error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch training' });
  }
});

router.post('/training/progress', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { courseId, sectionId } = req.body;
    if (!courseId || !sectionId) return res.status(400).json({ success: false, error: 'courseId and sectionId required' });
    const { rows: volRows } = await pool.query(
      'SELECT id FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    if (!volRows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });
    const id = generateId();
    await pool.query(
      `INSERT INTO training_section_progress (id, org_id, course_id, volunteer_id, section_id)
       VALUES ($1,$2,$3,$4,$5) ON CONFLICT (course_id, volunteer_id, section_id) DO NOTHING`,
      [id, req.orgId, courseId, volRows[0].id, sectionId]
    );
    res.json({ success: true });
  } catch (err) {
    console.error('POST /api/portal/training/progress error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to save progress' });
  }
});

router.post('/training/complete', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { courseId } = req.body;
    if (!courseId) return res.status(400).json({ success: false, error: 'courseId required' });
    const { rows: volRows } = await pool.query(
      'SELECT id, first_name, last_name FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    if (!volRows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });
    const vol = volRows[0];
    const existing = await pool.query(
      'SELECT id FROM training_completions WHERE course_id = $1 AND volunteer_id = $2',
      [courseId, vol.id]
    );
    if (!existing.rows.length) {
      const id = generateId();
      await pool.query(
        `INSERT INTO training_completions (id, org_id, course_id, volunteer_id, volunteer_name, completed_at)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [id, req.orgId, courseId, vol.id, `${vol.first_name} ${vol.last_name}`.trim(), new Date().toISOString().slice(0, 10)]
      );
    }
    res.json({ success: true });
  } catch (err) {
    console.error('POST /api/portal/training/complete error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to record completion' });
  }
});


router.get('/waivers', requireAuth, async (req, res) => {
  if (req.user.role !== 'volunteer') return res.status(403).json({ success: false, error: 'Forbidden' });
  try {
    const { rows: templates } = await pool.query(
      'SELECT * FROM waiver_templates WHERE org_id = $1 AND is_active = true ORDER BY created_at ASC',
      [req.user.orgId]
    );
    if (!templates.length) return res.json({ success: true, data: [] });
    const { rows: sigs } = await pool.query(
      'SELECT * FROM waiver_signatures WHERE org_id = $1 AND volunteer_id = $2',
      [req.user.orgId, req.user.sub]
    );
    const sigMap = new Map(sigs.map(s => [s.waiver_template_id, s]));
    res.json({ success: true, data: templates.map(t => ({
      id: t.id, name: t.name, content: t.content, version: t.version, isRequired: t.is_required,
      requireSignature: t.require_signature ?? false,
      requireDate: t.require_date ?? false,
      signed: sigMap.has(t.id),
      signedAt: sigMap.get(t.id)?.signed_at ?? null,
      signedVersion: sigMap.get(t.id)?.waiver_version ?? null,
    })) });
  } catch (err) {
    console.error('GET /api/portal/waivers error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch waivers' });
  }
});

// Portal: sign a waiver
router.post('/waivers/sign', requireAuth, writeLimiter, async (req, res) => {
  if (req.user.role !== 'volunteer') return res.status(403).json({ success: false, error: 'Forbidden' });
  try {
    const { templateId, signatureData = '', signedDate = '' } = req.body;
    if (!templateId) return res.status(400).json({ success: false, error: 'templateId is required' });
    const { rows: tmpl } = await pool.query(
      'SELECT * FROM waiver_templates WHERE id = $1 AND org_id = $2 AND is_active = true',
      [templateId, req.user.orgId]
    );
    if (!tmpl.length) return res.status(404).json({ success: false, error: 'Waiver not found' });
    if (tmpl[0].require_signature && !signatureData) {
      return res.status(400).json({ success: false, error: 'A signature is required for this waiver' });
    }
    if (tmpl[0].require_date && !signedDate) {
      return res.status(400).json({ success: false, error: 'A date is required for this waiver' });
    }
    const { rows: existing } = await pool.query(
      'SELECT id FROM waiver_signatures WHERE waiver_template_id = $1 AND volunteer_id = $2 AND waiver_version = $3',
      [templateId, req.user.sub, tmpl[0].version]
    );
    if (existing.length) return res.status(409).json({ success: false, error: 'Already signed' });
    const ip = (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
    const ua = parseUserAgent(req.headers['user-agent']);
    const id = `ws_${generateId()}`;
    await pool.query(
      `INSERT INTO waiver_signatures
         (id, org_id, waiver_template_id, waiver_version, volunteer_id, volunteer_name, volunteer_email, ip_address, user_agent, signature_data, signed_date)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [id, req.user.orgId, templateId, tmpl[0].version, req.user.sub, req.user.fullName, req.user.email, ip, ua,
       typeof signatureData === 'string' ? signatureData : '',
       typeof signedDate === 'string' ? signedDate : '']
    );
    res.status(201).json({ success: true });
  } catch (err) {
    console.error('POST /api/portal/waivers/sign error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to sign waiver' });
  }
});


router.get('/my-badges', requireAuth, async (req, res) => {
  try {
    if (req.user.role !== 'volunteer') return res.status(403).json({ success: false, error: 'Forbidden' });
    const r = await pool.query(`
      SELECT ib.id, ib.issued_at, ib.expires_at, ib.note,
             bt.name, bt.icon, bt.color, bt.description
      FROM issued_badges ib
      JOIN badge_types bt ON bt.id = ib.badge_type_id
      WHERE ib.volunteer_id = $1 AND ib.org_id = $2
      ORDER BY ib.issued_at DESC
    `, [req.user.sub, req.orgId]);
    res.json({ success: true, data: r.rows.map(row => ({
      id: row.id,
      name: row.name,
      icon: row.icon,
      color: row.color,
      description: row.description,
      note: row.note,
      issuedAt: row.issued_at,
      expiresAt: row.expires_at,
    })) });
  } catch (err) {
    console.error('GET /api/portal/my-badges error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch badges' });
  }
});

// ── Public volunteer profiles ─────────────────────────────────────────────────

// Generate / retrieve a share token for the logged-in volunteer
router.get('/share-token', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, share_token FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });
    let token = rows[0].share_token;
    if (!token) {
      token = require('crypto').randomUUID();
      await pool.query('UPDATE volunteers SET share_token = $1 WHERE id = $2', [token, rows[0].id]);
    }
    res.json({ success: true, data: { token } });
  } catch (err) {
    console.error('GET /api/portal/share-token error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to get share token' });
  }
});


router.get('/pending-milestones', requireAuth, async (req, res) => {
  try {
    const { rows: volRows } = await pool.query(
      'SELECT id FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    if (!volRows.length) return res.json({ success: true, data: [] });
    const volunteerId = volRows[0].id;
    // Run check so anniversaries are caught even without recent activity
    await checkAndAwardMilestones(pool, req.orgId, volunteerId);
    const { rows } = await pool.query(
      'SELECT id, type, value, achieved_at FROM milestones WHERE volunteer_id = $1 AND org_id = $2 AND notified_at IS NULL ORDER BY achieved_at ASC',
      [volunteerId, req.orgId]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error('GET /api/portal/pending-milestones error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch milestones' });
  }
});

router.post('/milestones/ack', requireAuth, async (req, res) => {
  try {
    const { rows: volRows } = await pool.query(
      'SELECT id FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    if (volRows.length) {
      await pool.query(
        'UPDATE milestones SET notified_at = NOW() WHERE volunteer_id = $1 AND org_id = $2 AND notified_at IS NULL',
        [volRows[0].id, req.orgId]
      );
    }
    res.json({ success: true });
  } catch (err) {
    console.error('POST /api/portal/milestones/ack error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to acknowledge milestones' });
  }
});

// ── Portal leaderboard ───────────────────────────────────────────────────────

router.get('/leaderboard', requireAuth, async (req, res) => {
  try {
    const { rows: volRows } = await pool.query(
      'SELECT id FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    const myId = volRows[0]?.id ?? null;

    const { rows } = await pool.query(`
      SELECT v.id, v.first_name, v.last_name, v.avatar,
             COALESCE(SUM(h.hours_logged), 0) AS total_hours
        FROM volunteers v
        LEFT JOIN volunteer_hours_log h ON h.volunteer_id = v.id AND h.org_id = v.org_id AND h.status = 'confirmed'
       WHERE v.org_id = $1 AND v.status = 'active'
       GROUP BY v.id, v.first_name, v.last_name, v.avatar
       ORDER BY total_hours DESC
       LIMIT 20
    `, [req.orgId]);

    const entries = rows.map((r, i) => ({
      rank: i + 1,
      id: r.id,
      name: `${r.first_name} ${r.last_name}`.trim(),
      avatar: r.avatar || null,
      hours: parseFloat(r.total_hours) || 0,
      isYou: r.id === myId,
    }));

    // If the current volunteer is not in the top 20, append their position
    let myEntry = entries.find(e => e.isYou);
    if (!myEntry && myId) {
      const { rows: rankRows } = await pool.query(`
        SELECT COUNT(*) + 1 AS my_rank,
               COALESCE(SUM(h.hours_logged), 0) AS my_hours
          FROM volunteers v
          LEFT JOIN volunteer_hours_log h ON h.volunteer_id = v.id AND h.org_id = v.org_id AND h.status = 'confirmed'
         WHERE v.org_id = $1 AND v.status = 'active'
           AND COALESCE((SELECT SUM(hours_logged) FROM volunteer_hours_log WHERE volunteer_id = $2 AND org_id = $1 AND status = 'confirmed'), 0)
               < COALESCE((SELECT SUM(hours_logged) FROM volunteer_hours_log WHERE volunteer_id = v.id AND org_id = $1 AND status = 'confirmed'), 0)
      `, [req.orgId, myId]);
      const { rows: meRows } = await pool.query(
        'SELECT first_name, last_name, avatar FROM volunteers WHERE id = $1', [myId]
      );
      const { rows: myHoursRows } = await pool.query(
        `SELECT COALESCE(SUM(hours_logged), 0) AS h FROM volunteer_hours_log WHERE volunteer_id = $1 AND org_id = $2 AND status = 'confirmed'`,
        [myId, req.orgId]
      );
      if (meRows.length) {
        myEntry = {
          rank: parseInt(rankRows[0]?.my_rank) || entries.length + 1,
          id: myId,
          name: `${meRows[0].first_name} ${meRows[0].last_name}`.trim(),
          avatar: meRows[0].avatar || null,
          hours: parseFloat(myHoursRows[0]?.h) || 0,
          isYou: true,
        };
      }
    }

    res.json({ success: true, data: { entries: entries.slice(0, 10), myEntry: myEntry ?? null } });
  } catch (err) {
    console.error('GET /api/portal/leaderboard error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch leaderboard' });
  }
});


router.get('/goals', requireAuth, async (req, res) => {
  try {
    const { rows: volRows } = await pool.query(
      'SELECT id, personal_hours_goal, hours_contributed FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    const vol = volRows[0] ?? null;

    const { rows: goals } = await pool.query(
      'SELECT * FROM org_goals WHERE org_id = $1 AND is_active = TRUE ORDER BY sort_order, created_at',
      [req.orgId]
    );

    // For each goal, compute current period progress
    const goalsWithProgress = await Promise.all(goals.map(async (g) => {
      const { start } = periodToDateRange(g.period);
      let progressQuery, progressParams;
      if (start) {
        progressQuery = `SELECT COALESCE(SUM(hours_logged), 0) AS total FROM volunteer_hours_log WHERE org_id = $1 AND status = 'confirmed' AND date >= $2`;
        progressParams = [req.orgId, start];
      } else {
        progressQuery = `SELECT COALESCE(SUM(hours_logged), 0) AS total FROM volunteer_hours_log WHERE org_id = $1 AND status = 'confirmed'`;
        progressParams = [req.orgId];
      }
      const { rows: pRows } = await pool.query(progressQuery, progressParams);
      return {
        id: g.id, title: g.title, targetHours: g.target_hours, period: g.period,
        currentHours: parseFloat(pRows[0]?.total) || 0,
      };
    }));

    res.json({ success: true, data: {
      orgGoals: goalsWithProgress,
      personalGoal: vol?.personal_hours_goal ?? null,
      myHours: parseFloat(vol?.hours_contributed) || 0,
    }});
  } catch (err) {
    console.error('GET /api/portal/goals error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch goals' });
  }
});

router.put('/profile/personal-goal', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { goal } = req.body;
    const parsed = goal === null ? null : parseInt(goal, 10);
    if (parsed !== null && (isNaN(parsed) || parsed < 0)) {
      return res.status(400).json({ success: false, error: 'goal must be a non-negative integer or null' });
    }
    const { rows } = await pool.query(
      'SELECT id FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });
    await pool.query(
      'UPDATE volunteers SET personal_hours_goal = $1 WHERE id = $2',
      [parsed, rows[0].id]
    );
    res.json({ success: true });
  } catch (err) {
    console.error('PUT /api/portal/profile/personal-goal error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to update personal goal' });
  }
});


router.get('/my/announcements', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT * FROM announcements
       WHERE org_id = $1 AND (expires_at IS NULL OR expires_at > NOW())
       ORDER BY pinned DESC, created_at DESC
       LIMIT 20`,
      [req.orgId]
    );
    res.json({ success: true, data: rows.map(mapAnnouncement) });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});


// ── iCal / Calendar feed ──────────────────────────────────────────────────────

// Authenticated: get or generate a stable calendar token for the logged-in volunteer
router.get('/calendar/token', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, calendar_token FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });
    let { id, calendar_token } = rows[0];
    if (!calendar_token) {
      calendar_token = crypto.randomUUID();
      await pool.query('UPDATE volunteers SET calendar_token = $1 WHERE id = $2', [calendar_token, id]);
    }
    res.json({ success: true, data: { token: calendar_token } });
  } catch (err) {
    console.error('GET /api/portal/calendar/token error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to get calendar token' });
  }
});


router.get('/surveys', requireAuth, async (req, res) => {
  try {
    const { rows: volRows } = await pool.query(
      'SELECT id FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    if (!volRows.length) return res.json({ success: true, data: [] });
    const volId = volRows[0].id;
    const { rows } = await pool.query(
      `SELECT s.id, s.title, s.description, s.questions, s.event_id, s.created_at
       FROM surveys s
       WHERE s.org_id = $1 AND s.status = 'active'
         AND NOT EXISTS (
           SELECT 1 FROM survey_responses r WHERE r.survey_id = s.id AND r.volunteer_id = $2
         )
       ORDER BY s.created_at DESC`,
      [req.orgId, volId]
    );
    res.json({ success: true, data: rows.map(r => ({
      id: r.id, title: r.title, description: r.description,
      questions: r.questions ?? [], eventId: r.event_id, createdAt: r.created_at,
    })) });
  } catch (err) {
    console.error('GET /api/portal/surveys error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch surveys' });
  }
});

router.post('/surveys/:id/respond', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { answers } = req.body;
    if (!answers || typeof answers !== 'object') {
      return res.status(400).json({ success: false, error: 'answers object is required' });
    }
    const { rows: volRows } = await pool.query(
      'SELECT id FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    if (!volRows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });
    const volId = volRows[0].id;
    const { rows: survey } = await pool.query(
      "SELECT id FROM surveys WHERE id = $1 AND org_id = $2 AND status = 'active'",
      [req.params.id, req.orgId]
    );
    if (!survey.length) return res.status(404).json({ success: false, error: 'Survey not found or not active' });
    const { rows: existing } = await pool.query(
      'SELECT id FROM survey_responses WHERE survey_id = $1 AND volunteer_id = $2',
      [req.params.id, volId]
    );
    if (existing.length) return res.status(409).json({ success: false, error: 'Already responded to this survey' });
    const id = `sr_${generateId()}`;
    await pool.query(
      'INSERT INTO survey_responses (id, org_id, survey_id, volunteer_id, answers) VALUES ($1,$2,$3,$4,$5)',
      [id, req.orgId, req.params.id, volId, JSON.stringify(answers)]
    );
    res.status(201).json({ success: true });
  } catch (err) {
    console.error('POST /api/portal/surveys/:id/respond error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to submit response' });
  }
});


// ── Square OAuth ─────────────────────────────────────────────────────────────

  const SQUARE_BASE = (process.env.SQUARE_ENVIRONMENT || '').toLowerCase() === 'production'
    ? 'https://connect.squareup.com'
    : 'https://connect.squareupsandbox.com';

  router.get('/square/oauth-url', requireAuth, async (req, res) => {
    const appId = process.env.SQUARE_APP_ID;
    if (!appId) return res.status(503).json({ success: false, error: 'square_not_configured' });
    const scopes = ['PAYMENTS_WRITE', 'ORDERS_READ', 'MERCHANT_PROFILE_READ'].join('+');
    const url = `${SQUARE_BASE}/oauth2/authorize?client_id=${encodeURIComponent(appId)}&scope=${scopes}&session=false&state=${encodeURIComponent(req.orgId)}`;
    res.json({ success: true, data: { url } });
  });

  router.get('/square/callback', async (req, res) => {
    const FRONTEND_URL = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');
    const failRedirect = `${FRONTEND_URL}/portal?tab=sales&error=square_oauth_failed`;
    try {
      const { code, state: orgId } = req.query;
      if (!code || !orgId) return res.redirect(failRedirect);

      // Verify orgId is a real org
      const orgCheck = await pool.query('SELECT id FROM org_settings WHERE id = $1', [orgId]);
      if (!orgCheck.rows[0]) {
        return res.redirect(failRedirect);
      }

      const tokenRes = await fetch(`${SQUARE_BASE}/oauth2/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Square-Version': '2024-01-18' },
        body: JSON.stringify({
          client_id: process.env.SQUARE_APP_ID,
          client_secret: process.env.SQUARE_APP_SECRET,
          code,
          grant_type: 'authorization_code',
        }),
        signal: AbortSignal.timeout(10000),
      });

      if (!tokenRes.ok) {
        const err = await tokenRes.json().catch(() => ({}));
        console.error('Square OAuth token error:', err);
        return res.redirect(failRedirect);
      }

      const tokenData = await tokenRes.json();
      const accessToken = tokenData.access_token;
      const merchantId = tokenData.merchant_id;

      // Fetch the location ID
      let locationId = null;
      let locationName = null;
      try {
        const locRes = await fetch(`${SQUARE_BASE}/v2/locations`, {
          headers: { Authorization: `Bearer ${accessToken}`, 'Square-Version': '2024-01-18' },
          signal: AbortSignal.timeout(8000),
        });
        if (locRes.ok) {
          const locData = await locRes.json();
          locationId   = locData?.locations?.[0]?.id   ?? null;
          locationName = locData?.locations?.[0]?.name ?? null;
        }
      } catch (_) { /* non-fatal */ }

      const encryptedToken = encryptField(orgId, accessToken);

      await pool.query(
        `INSERT INTO org_settings (id, square_access_token, square_location_id, square_location_name, square_merchant_id)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (id) DO UPDATE SET
           square_access_token  = EXCLUDED.square_access_token,
           square_location_id   = EXCLUDED.square_location_id,
           square_location_name = EXCLUDED.square_location_name,
           square_merchant_id   = EXCLUDED.square_merchant_id`,
        [orgId, encryptedToken, locationId, locationName, merchantId]
      );

      res.redirect(`${FRONTEND_URL}/portal?tab=sales&connected=1`);
    } catch (err) {
      console.error('Square callback error:', err.message);
      res.redirect(failRedirect);
    }
  });

  router.delete('/square/disconnect', requireAuth, writeLimiter, async (req, res) => {
    try {
      await pool.query(
        `UPDATE org_settings SET square_access_token = NULL, square_location_id = NULL, square_location_name = NULL, square_merchant_id = NULL WHERE id = $1`,
        [req.orgId]
      );
      res.json({ success: true });
    } catch (err) {
      console.error('DELETE /portal/square/disconnect error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to disconnect Square' });
    }
  });

  router.get('/square/status', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query(
        'SELECT square_access_token, square_merchant_id, square_location_name, square_terminal_device_id, kiosk_signup_mode FROM org_settings WHERE id = $1',
        [req.orgId]
      );
      const row = rows[0] || {};
      res.json({
        success: true,
        data: {
          connected: !!row.square_access_token,
          merchantId: row.square_merchant_id || null,
          locationName: row.square_location_name || null,
          terminalDeviceId: row.square_terminal_device_id || null,
          signupMode: row.kiosk_signup_mode || 'apply',
        },
      });
    } catch (err) {
      console.error('GET /portal/square/status error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch Square status' });
    }
  });

  // Save (or clear) the Square Terminal device id used for card-present payments.
  router.put('/square/terminal-device', requireAuth, writeLimiter, async (req, res) => {
    try {
      const { deviceId } = req.body || {};
      const val = typeof deviceId === 'string' && deviceId.trim() ? deviceId.trim() : null;
      await pool.query(
        `INSERT INTO org_settings (id, square_terminal_device_id) VALUES ($1, $2)
         ON CONFLICT (id) DO UPDATE SET square_terminal_device_id = EXCLUDED.square_terminal_device_id`,
        [req.orgId, val]
      );
      res.json({ success: true, data: { terminalDeviceId: val } });
    } catch (err) {
      console.error('PUT /portal/square/terminal-device error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to save terminal device' });
    }
  });

  // Generate a Square device pairing code. Admin types this code on the Square
  // Terminal/Square Register hardware (Settings → Sign in with device code).
  // Once paired, Square returns the device_id which we store via /terminal-device.
  router.post('/square/device-code', requireAuth, writeLimiter, async (req, res) => {
    try {
      const { rows } = await pool.query(
        'SELECT square_access_token, square_location_id FROM org_settings WHERE id = $1',
        [req.orgId]
      );
      const row = rows[0];
      if (!row?.square_access_token) {
        return res.status(400).json({ success: false, error: 'Square is not connected for this org' });
      }
      const accessToken = decryptField(req.orgId, row.square_access_token);
      const r = await fetch(`${SQUARE_BASE}/v2/devices/codes`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          'Square-Version': '2024-01-18',
        },
        body: JSON.stringify({
          idempotency_key: require('crypto').randomUUID(),
          device_code: {
            product_type: 'TERMINAL_API',
            name: 'VolunteerFlow Kiosk',
            location_id: row.square_location_id || undefined,
          },
        }),
        signal: AbortSignal.timeout(10000),
      });
      const json = await r.json().catch(() => ({}));
      if (!r.ok) {
        return res.status(502).json({ success: false, error: json.errors?.[0]?.detail || 'Square device code request failed' });
      }
      res.json({
        success: true,
        data: {
          codeId: json.device_code?.id,
          code: json.device_code?.code,
          pairedAt: json.device_code?.paired_at || null,
          status: json.device_code?.status,
        },
      });
    } catch (err) {
      console.error('POST /portal/square/device-code error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to create device code' });
    }
  });

  // Poll a device code; once paired, returns device_id. Caller stores it.
  router.get('/square/device-code/:codeId', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query(
        'SELECT square_access_token FROM org_settings WHERE id = $1',
        [req.orgId]
      );
      const row = rows[0];
      if (!row?.square_access_token) {
        return res.status(400).json({ success: false, error: 'Square is not connected for this org' });
      }
      const accessToken = decryptField(req.orgId, row.square_access_token);
      const r = await fetch(`${SQUARE_BASE}/v2/devices/codes/${encodeURIComponent(req.params.codeId)}`, {
        headers: { Authorization: `Bearer ${accessToken}`, 'Square-Version': '2024-01-18' },
        signal: AbortSignal.timeout(8000),
      });
      const json = await r.json().catch(() => ({}));
      if (!r.ok) {
        return res.status(502).json({ success: false, error: json.errors?.[0]?.detail || 'Square device code lookup failed' });
      }
      res.json({
        success: true,
        data: {
          status: json.device_code?.status,           // UNPAIRED | PAIRED | EXPIRED
          deviceId: json.device_code?.device_id || null,
          pairedAt: json.device_code?.paired_at || null,
        },
      });
    } catch (err) {
      console.error('GET /portal/square/device-code/:codeId error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch device code status' });
    }
  });

  router.put('/square/signup-mode', requireAuth, writeLimiter, async (req, res) => {
    try {
      const { signupMode } = req.body || {};
      if (!['apply', 'qr'].includes(signupMode)) {
        return res.status(400).json({ success: false, error: 'signupMode must be apply or qr' });
      }
      await pool.query(
        `INSERT INTO org_settings (id, kiosk_signup_mode) VALUES ($1, $2)
         ON CONFLICT (id) DO UPDATE SET kiosk_signup_mode = EXCLUDED.kiosk_signup_mode`,
        [req.orgId, signupMode]
      );
      res.json({ success: true });
    } catch (err) {
      console.error('PUT /portal/square/signup-mode error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to save signup mode' });
    }
  });

// ── Kiosk Product Catalog ────────────────────────────────────────────────────

function mapProduct(row) {
  return {
    id: row.id,
    orgId: row.org_id,
    name: row.name,
    description: row.description || '',
    priceCents: row.price_cents,
    enabled: row.enabled,
    sortOrder: row.sort_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

router.get('/products', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT * FROM kiosk_products WHERE org_id = $1 ORDER BY sort_order ASC, created_at ASC',
      [req.orgId]
    );
    res.json({ success: true, data: rows.map(mapProduct) });
  } catch (err) {
    console.error('GET /portal/products error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch products' });
  }
});

router.post('/products', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { name, description, priceCents, sortOrder } = req.body || {};
    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ success: false, error: 'name is required' });
    }
    if (typeof priceCents !== 'number' || !Number.isInteger(priceCents) || priceCents < 0) {
      return res.status(400).json({ success: false, error: 'priceCents must be a non-negative integer' });
    }
    if (priceCents > 9_999_999) {
      return res.status(400).json({ success: false, error: 'priceCents exceeds maximum allowed value' });
    }
    const id = generateId();
    const { rows } = await pool.query(
      `INSERT INTO kiosk_products (id, org_id, name, description, price_cents, sort_order)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [id, req.orgId, name.trim().slice(0, 200),
       typeof description === 'string' ? description.trim().slice(0, 500) : '',
       priceCents,
       typeof sortOrder === 'number' ? sortOrder : 0]
    );
    res.status(201).json({ success: true, data: mapProduct(rows[0]) });
  } catch (err) {
    console.error('POST /portal/products error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to create product' });
  }
});

router.put('/products/:id', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { id } = req.params;
    const own = await pool.query('SELECT id FROM kiosk_products WHERE id = $1 AND org_id = $2', [id, req.orgId]);
    if (!own.rows[0]) return res.status(404).json({ success: false, error: 'Product not found' });

    const { name, description, priceCents, enabled, sortOrder } = req.body || {};
    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ success: false, error: 'name is required' });
    }
    if (typeof priceCents !== 'number' || !Number.isInteger(priceCents) || priceCents < 0) {
      return res.status(400).json({ success: false, error: 'priceCents must be a non-negative integer' });
    }
    if (priceCents > 9_999_999) {
      return res.status(400).json({ success: false, error: 'priceCents exceeds maximum allowed value' });
    }
    const { rows } = await pool.query(
      `UPDATE kiosk_products SET name=$1, description=$2, price_cents=$3, enabled=$4, sort_order=$5, updated_at=NOW()
       WHERE id=$6 AND org_id=$7 RETURNING *`,
      [name.trim().slice(0, 200),
       typeof description === 'string' ? description.trim().slice(0, 500) : '',
       priceCents,
       enabled !== false,
       typeof sortOrder === 'number' ? sortOrder : 0,
       id, req.orgId]
    );
    res.json({ success: true, data: mapProduct(rows[0]) });
  } catch (err) {
    console.error('PUT /portal/products/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to update product' });
  }
});

router.delete('/products/:id', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { id } = req.params;
    const own = await pool.query('SELECT id FROM kiosk_products WHERE id = $1 AND org_id = $2', [id, req.orgId]);
    if (!own.rows[0]) return res.status(404).json({ success: false, error: 'Product not found' });
    await pool.query('DELETE FROM kiosk_products WHERE id = $1 AND org_id = $2', [id, req.orgId]);
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /portal/products/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to delete product' });
  }
});

  return router;
};
