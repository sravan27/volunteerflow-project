'use strict';
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const { randomBytes } = require('crypto');
const { requireStaffAuth, logStaffAudit } = require('./middleware');

// Pre-computed dummy hash used for constant-time comparison on unknown emails
const DUMMY_HASH = '$2a$12$IVkFerINWz0bHQq1GQ/3.OjMLuBvKCf3zUfDgVeqcnS8y4eKXM/KS';

module.exports = function staffAuthRouter(pool) {
  const MAX_LOGIN_ATTEMPTS = parseInt(process.env.MAX_LOGIN_ATTEMPTS, 10) || 10;
  const LOCKOUT_MINUTES    = parseInt(process.env.LOCKOUT_MINUTES,    10) || 15;

  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: { error: 'Too many login attempts. Try again in 15 minutes.' },
  });

  const router = express.Router();

  router.post('/login', loginLimiter, async (req, res) => {
    try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Email and password required' });

    const result = await pool.query(`
      SELECT su.id, su.email, su.full_name, su.role_id, su.is_active,
             su.password_hash, su.login_attempts, su.locked_until, sr.permissions
      FROM staff_users su
      JOIN staff_roles sr ON sr.id = su.role_id
      WHERE su.email = $1
    `, [email.toLowerCase()]);

    const user = result.rows[0];

    // Always run bcrypt — even for unknown emails (prevents timing oracle)
    const hashToCheck = user ? user.password_hash : DUMMY_HASH;
    const valid = await bcrypt.compare(password, hashToCheck);

    // Evaluate lock state after bcrypt to preserve constant-time response for unknown emails
    const isLocked = user?.locked_until ? new Date(user.locked_until) > new Date() : false;

    if (!user || !valid || isLocked) {
      // Increment failure counter only for real, unlocked accounts with wrong passwords
      if (user && !valid && !isLocked) {
        const attempts = (user.login_attempts || 0) + 1;
        if (attempts >= MAX_LOGIN_ATTEMPTS) {
          const lockedUntil = new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000);
          await pool.query(
            'UPDATE staff_users SET login_attempts = $1, locked_until = $2 WHERE id = $3',
            [attempts, lockedUntil, user.id]
          );
        } else {
          await pool.query('UPDATE staff_users SET login_attempts = $1 WHERE id = $2', [attempts, user.id]);
        }
      }
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    if (!user.is_active) return res.status(403).json({ error: 'Account disabled' });

    // is_system_owner column is added by schema_v2 migration.
    // If the migration hasn't run yet the column won't exist — default to false
    // so login still works on pre-migration databases (error code 42703 = undefined column).
    let isSystemOwner = false;
    try {
      const ownerRes = await pool.query(
        'SELECT is_system_owner FROM staff_users WHERE id = $1', [user.id],
      );
      isSystemOwner = ownerRes.rows[0]?.is_system_owner === true;
    } catch (e) {
      if (e.code !== '42703') throw e; // rethrow anything other than "column does not exist"
    }

    const perms = Object.keys(user.permissions || {}).filter(k => user.permissions[k]);
    const sessionId = `ss_${randomBytes(16).toString('hex')}`;
    const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000);

    await pool.query(
      'INSERT INTO staff_sessions (id, staff_user_id, ip_address, user_agent, expires_at) VALUES ($1,$2,$3,$4,$5)',
      [sessionId, user.id, req.ip, req.headers['user-agent'] || '', expiresAt]
    );
    pool.query('UPDATE staff_users SET last_login = NOW(), login_attempts = 0, locked_until = NULL WHERE id = $1', [user.id]).catch(() => {});

    const STAFF_JWT_SECRET = process.env.STAFF_JWT_SECRET;
    // System owner gets all permissions implicitly; flag is embedded in JWT
    // so downstream middleware can bypass per-perm checks efficiently.
    const effectivePerms = isSystemOwner
      ? [...new Set([...perms, 'orgs.manage_trial', 'orgs.manage_lifetime', 'tickets.view', 'tickets.manage', 'tickets.assign'])]
      : perms;

    const payload = {
      staffId: user.id, email: user.email, name: user.full_name,
      roleId: user.role_id, permissions: effectivePerms,
      isSystemOwner,
      sessionId,
    };
    const token = jwt.sign(payload, STAFF_JWT_SECRET, { expiresIn: '8h' });

    logStaffAudit(pool, {
      staffUserId: user.id, staffUserName: user.full_name, staffRole: user.role_id,
      category: 'auth', action: 'login', ipAddress: req.ip, staffSessionId: sessionId,
    }).catch(() => {});

    // Set token in httpOnly cookie — prevents XSS-based token theft
    res.cookie('vf_staff_token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
      maxAge: 8 * 60 * 60 * 1000, // 8 hours
      path: '/',
    });

    res.json({ user: { staffId: user.id, email: user.email, name: user.full_name, roleId: user.role_id, permissions: effectivePerms, isSystemOwner, sessionId } });
    } catch (err) {
      console.error('[staff/auth] login error:', err.message, { code: err.code, detail: err.detail, stack: err.stack });
      res.status(500).json({
        error: 'Login failed. Please try again.',
        ...(process.env.NODE_ENV !== 'production' && { debug: err.message, code: err.code }),
      });
    }
  });

  router.post('/logout', requireStaffAuth(pool), async (req, res) => {
    await pool.query('UPDATE staff_sessions SET is_active = false WHERE id = $1', [req.staff.sessionId]);
    logStaffAudit(pool, {
      staffUserId: req.staff.staffId, staffUserName: req.staff.name, staffRole: req.staff.roleId,
      category: 'auth', action: 'logout', ipAddress: req.ip, staffSessionId: req.staff.sessionId,
    }).catch(() => {});
    res.clearCookie('vf_staff_token', { path: '/' });
    res.json({ ok: true });
  });

  router.get('/me', requireStaffAuth(pool), (req, res) => {
    res.json({ user: req.staff });
  });

  return router;
};
