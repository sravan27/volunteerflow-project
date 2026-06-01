'use strict';
/**
 * Auth routes: register, login, me, sessions, 2FA, feedback, password change.
 * Mounted at /api/auth in index.js.
 */
const express   = require('express');
const bcrypt    = require('bcryptjs');
const jwt       = require('jsonwebtoken');
const crypto    = require('crypto');
const rateLimit = require('express-rate-limit');

const { generateSecret, generateURI, verifySync } = require('../services/totp');
const { encryptField, decryptField }               = require('../services/encryption');
const { generateId, logAudit: _logAudit }          = require('../helpers');
const { parseUserAgent }                            = require('../middleware');

const JWT_SECRET    = process.env.JWT_SECRET;
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';

const { sendEmail } = require('../mailer');
const { seedDripWorkflows } = require('../services/onboardingDrip');
const { validate, schemas } = require('../middleware/validate');
const { createAlert } = require('../staff/alertService');
const { trackEvent } = require('../services/analyticsTracker');
const billingService = require('../services/billing.service');

const FRONTEND_URL = () => (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');

module.exports = function createAuthRouter({ pool, requireAuth, writeLimiter, seedOrgMessageTemplates, io, stripe }) {
  const router = express.Router();

  // Bind logAudit to pool so callers don't need to pass it
  const logAudit = (opts) => _logAudit(pool, opts);

  // Dedicated brute-force limiter: 10 attempts per 15 minutes per IP
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, error: 'Too many login attempts. Try again in 15 minutes.' },
    skip: () => process.env.NODE_ENV === 'test',
  });

  // POST /api/auth/register
  router.post('/register', writeLimiter, validate(schemas.auth.register), async (req, res) => {
    try {
      try {
        const sigRow = await pool.query("SELECT value FROM system_settings WHERE key = 'signup_enabled'");
        if (sigRow.rows.length && sigRow.rows[0].value === false) {
          const msgRow = await pool.query("SELECT value FROM system_settings WHERE key = 'signup_closed_message'");
          const msg = typeof msgRow.rows[0]?.value === 'string' ? msgRow.rows[0].value : 'Signups are currently closed.';
          return res.status(403).json({ success: false, error: msg });
        }
      } catch (_) { /* fail open if table not yet ready */ }
      const { fullName, email, password, orgName, referralSource, plan, billingCycle } = req.body;
      function sanitiseUtm(val) {
        if (!val || typeof val !== 'string') return null;
        return val.slice(0, 255).trim() || null;
      }
      const utmSource   = sanitiseUtm(req.body.utm_source);
      const utmMedium   = sanitiseUtm(req.body.utm_medium);
      const utmCampaign = sanitiseUtm(req.body.utm_campaign);
      const utmTerm     = sanitiseUtm(req.body.utm_term);
      const utmContent  = sanitiseUtm(req.body.utm_content);
      const referrer    = sanitiseUtm(req.body.referrer);
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ success: false, error: 'A valid email is required' });
      }
      if (!password || password.length < 8) {
        return res.status(400).json({ success: false, error: 'Password must be at least 8 characters' });
      }
      if (!fullName || !fullName.trim()) {
        return res.status(400).json({ success: false, error: 'Full name is required' });
      }
      const hash = await bcrypt.hash(password, 12);
      const id = generateId();
      const verifyToken     = crypto.randomBytes(32).toString('hex');
      const verifyTokenHash = crypto.createHash('sha256').update(verifyToken).digest('hex');
      const verifyExpires   = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours
      // Poll token — frontend polls GET /auth/poll-verify?token=xxx to detect verification
      // and auto-login. Stored as hash; plain token returned to client only.
      const pollToken      = crypto.randomBytes(32).toString('hex');
      const pollTokenHash  = crypto.createHash('sha256').update(pollToken).digest('hex');
      const pollExpires    = new Date(Date.now() + 60 * 60 * 1000); // 1 hour
      const { rows } = await pool.query(
        `INSERT INTO users (id, email, password_hash, full_name, org_name, org_id,
          email_verified, email_verification_token, email_verification_expires,
          contact_name, contact_email, referral_source, plan, billing_cycle, trial_end_date,
          email_poll_token, email_poll_expires,
          utm_source, utm_medium, utm_campaign, utm_term, utm_content, referrer)
         VALUES ($1, $2, $3, $4, $5, $1, false, $6, $7, $4, $2, $8, $9, $10,
           NOW() + INTERVAL '30 days', $11, $12,
           $13, $14, $15, $16, $17, $18)
         RETURNING id, email, full_name, org_name, plan, role, org_id, trial_end_date`,
        [id, email.trim().toLowerCase(), hash, fullName.trim(), (orgName || '').trim(),
         verifyTokenHash, verifyExpires, (referralSource || '').trim(), plan, billingCycle,
         pollTokenHash, pollExpires,
         utmSource, utmMedium, utmCampaign, utmTerm, utmContent, referrer]
      );
      const user = rows[0];
      pool.query('INSERT INTO org_settings (id) VALUES ($1) ON CONFLICT (id) DO NOTHING', [user.id]).catch(() => {});
      seedOrgMessageTemplates(user.id).catch(() => {});
      trackEvent(pool, user.id, user.id, 'organization_created', { plan: user.plan });
      if (stripe) {
        billingService.ensureStripeCustomer(stripe, pool, user.id).catch((err) =>
          console.error('[auth] ensureStripeCustomer error:', err.message),
        );
      }
      // Fire staff alert: new org signed up
      createAlert(pool, io, {
        type: 'new_signup',
        orgId: user.id,
        orgName: user.org_name,
        message: `${user.org_name} just signed up`,
        metadata: { email: user.email, plan: user.plan },
      }).catch(() => {});

      // Impact plan: fire actionable alert so staff can follow up on pricing
      if (user.plan === 'impact') {
        createAlert(pool, io, {
          type: 'impact_signup',
          orgId: user.id,
          orgName: user.org_name,
          message: `Impact plan signup: ${user.org_name} — follow up on pricing`,
          metadata: { email: user.email, plan: 'impact' },
        }).catch(() => {});
      }

      // Seed onboarding drip workflows — fire-and-forget
      seedDripWorkflows(pool, user.id).catch((err) =>
        console.error('[auth] seedDripWorkflows error:', err.message),
      );

      // Send verification email (fire-and-forget)
      const verifyUrl = `${FRONTEND_URL()}/verify-email?token=${verifyToken}`;
      sendEmail(
        user.email,
        'Verify your VolunteerFlow email address',
        `Hi ${user.full_name},\n\nPlease verify your email address by clicking the link below:\n\n${verifyUrl}\n\nThis link expires in 24 hours.\n\nIf you didn't create this account you can ignore this email.\n\n— The VolunteerFlow Team`,
        undefined
      ).catch((err) => console.error('Verification email error:', err.message));

      // Do NOT issue a session cookie here. A sid-less JWT would bypass the session
      // table check in requireAuth, granting 30 days of full API access before the
      // email address is ever verified. The user must verify their email and log in
      // through POST /api/auth/login to receive a session-bound token.
      res.status(201).json({
        success: true,
        data: {
          pollToken,
          user: {
            id: user.id,
            email: user.email,
            fullName: user.full_name,
            orgName: user.org_name,
            role: user.role,
            plan: user.plan,
            onboardingCompleted: false,
            trialEndDate: user.trial_end_date,
            orgId: user.id,
          },
        },
      });
    } catch (err) {
      if (err.code === '23505') {
        return res.status(409).json({ success: false, error: 'An account with this email already exists' });
      }
      console.error('Register error:', err.message);
      res.status(500).json({ success: false, error: 'Registration failed' });
    }
  });

  // GET /api/auth/poll-verify?token=xxx
  // Polled by the verify-email waiting screen every 4 seconds.
  // Returns { verified: false } while waiting, or issues a session cookie + returns user on success.
  router.get('/poll-verify', async (req, res) => {
    const { token } = req.query;
    if (!token || typeof token !== 'string') {
      return res.status(400).json({ success: false, error: 'Token required' });
    }
    try {
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
      const { rows } = await pool.query(
        `SELECT id, email, full_name, org_name, org_id, role, plan, email_verified
         FROM users WHERE email_poll_token = $1 AND email_poll_expires > NOW()`,
        [tokenHash]
      );
      if (!rows.length) {
        return res.status(400).json({ success: false, error: 'Invalid or expired token' });
      }
      const user = rows[0];
      if (!user.email_verified) {
        return res.json({ success: true, data: { verified: false } });
      }
      // Email verified — create session (mirrors POST /login exactly)
      const sid = crypto.randomUUID();
      await pool.query(
        'INSERT INTO user_sessions (id, user_id, user_agent, ip_address) VALUES ($1, $2, $3, $4)',
        [sid, user.id, req.headers['user-agent'] || '', req.ip || '']
      );
      const jwtToken = jwt.sign(
        {
          sub: user.id, email: user.email, fullName: user.full_name, role: user.role, sid,
          orgId: user.org_id || user.id,
          locationId: null,
          locationRestricted: false,
        },
        JWT_SECRET, { expiresIn: JWT_EXPIRES_IN }
      );
      // Clear poll token (single-use) and reset login counter
      await pool.query(
        'UPDATE users SET email_poll_token = NULL, email_poll_expires = NULL, login_attempts = 0, last_login = NOW() WHERE id = $1',
        [user.id]
      );
      res.cookie('vf_token', jwtToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
        maxAge: 7 * 24 * 60 * 60 * 1000,
        path: '/',
      });
      return res.json({
        success: true,
        data: {
          verified: true,
          user: {
            email: user.email,
            fullName: user.full_name,
            orgName: user.org_name,
            role: user.role,
            onboardingCompleted: false,
          },
        },
      });
    } catch (err) {
      console.error('[auth] poll-verify error:', err.message);
      res.status(500).json({ success: false, error: 'Server error' });
    }
  });

  const MAX_LOGIN_ATTEMPTS = parseInt(process.env.MAX_LOGIN_ATTEMPTS, 10) || 10;
  const MAX_TOTP_ATTEMPTS  = parseInt(process.env.MAX_TOTP_ATTEMPTS,  10) || 5;
  const LOCKOUT_MINUTES    = parseInt(process.env.LOCKOUT_MINUTES,    10) || 15;

  // POST /api/auth/login
  router.post('/login', loginLimiter, validate(schemas.auth.login), async (req, res) => {
    try {
      const { email, password, remember } = req.body;
      if (!email || !password) {
        return res.status(400).json({ success: false, error: 'Email and password are required' });
      }
      const { rows } = await pool.query(
        `SELECT id, email, password_hash, full_name, org_name, role, org_id, location_id, location_restricted,
                onboarding_completed, email_verified, login_attempts, locked_until,
                two_factor_enabled
         FROM users WHERE email = $1`,
        [email.trim().toLowerCase()]
      );
      const user = rows[0];

      // Account lockout check — return generic 401 to avoid confirming account existence
      if (user && user.locked_until && new Date(user.locked_until) > new Date()) {
        return res.status(401).json({ success: false, error: 'Invalid email or password' });
      }

      const passwordOk = user && await bcrypt.compare(password, user.password_hash);

      if (!user || !passwordOk) {
        // Increment failure counter and potentially lock the account
        if (user) {
          const attempts = (user.login_attempts || 0) + 1;
          if (attempts >= MAX_LOGIN_ATTEMPTS) {
            const lockedUntil = new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000);
            await pool.query(
              'UPDATE users SET login_attempts = $1, locked_until = $2 WHERE id = $3',
              [attempts, lockedUntil, user.id]
            );
          } else {
            await pool.query('UPDATE users SET login_attempts = $1 WHERE id = $2', [attempts, user.id]);
          }
        }
        return res.status(401).json({ success: false, error: 'Invalid email or password' });
      }

      // Email verification gate
      if (user.email_verified === false) {
        return res.status(403).json({ success: false, error: 'email_not_verified' });
      }

      // Successful login — reset lockout counters
      await pool.query('UPDATE users SET login_attempts = 0, locked_until = NULL, last_login = NOW() WHERE id = $1', [user.id]);

      // If 2FA is enabled, issue a short-lived pending cookie and defer full session creation
      // to POST /2fa/challenge (once the TOTP code is verified).
      if (user.two_factor_enabled) {
        const pendingToken = jwt.sign(
          { sub: user.id, type: 'two_factor_pending', orgId: user.org_id || user.id, remember: !!remember },
          JWT_SECRET,
          { expiresIn: '5m' }
        );
        res.cookie('vf_2fa_pending', pendingToken, {
          httpOnly: true,
          secure: process.env.NODE_ENV === 'production',
          sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
          maxAge: 5 * 60 * 1000,
          path: '/',
        });
        return res.json({ success: true, data: { requiresTwoFactor: true } });
      }

      const sid = crypto.randomUUID();
      await pool.query(
        'INSERT INTO user_sessions (id, user_id, user_agent, ip_address) VALUES ($1, $2, $3, $4)',
        [sid, user.id, req.headers['user-agent'] || '', req.ip || '']
      );
      const token = jwt.sign(
        {
          sub: user.id, email: user.email, fullName: user.full_name, role: user.role, sid,
          orgId: user.org_id || user.id,
          locationId: user.location_id || null,
          locationRestricted: user.location_restricted || false,
        },
        JWT_SECRET, { expiresIn: JWT_EXPIRES_IN }
      );
      logAudit({ req, category: 'auth', verb: 'login', resource: 'System',
        detail: `Login from ${req.headers['user-agent']?.slice(0, 80) || 'unknown client'}` });
      trackEvent(pool, user.org_id, user.id, 'user_login', {});

      // Set token in httpOnly cookie — prevents XSS-based session hijacking
      res.cookie('vf_token', token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
        maxAge: remember ? 30 * 24 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000,
        path: '/',
      });

      res.json({
        success: true,
        data: { user: { id: user.id, email: user.email, fullName: user.full_name, orgName: user.org_name, role: user.role, onboardingCompleted: !!user.onboarding_completed } },
      });
    } catch (err) {
      console.error('Login error:', err.message);
      res.status(500).json({ success: false, error: 'Login failed' });
    }
  });

  // POST /api/auth/2fa/challenge
  // Second step of login when two_factor_enabled = TRUE.
  // Reads the vf_2fa_pending httpOnly cookie set by /login, verifies the TOTP code,
  // then creates the session and issues the full vf_token cookie.
  router.post('/2fa/challenge', loginLimiter, validate(schemas.auth.verifyTotp), async (req, res) => {
    try {
      const pendingToken = req.cookies?.vf_2fa_pending;
      if (!pendingToken) {
        return res.status(401).json({ success: false, error: 'No pending 2FA session. Please sign in again.' });
      }

      let pending;
      try {
        pending = jwt.verify(pendingToken, JWT_SECRET);
      } catch {
        res.clearCookie('vf_2fa_pending', {
          httpOnly: true,
          secure: process.env.NODE_ENV === 'production',
          sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
          path: '/',
        });
        return res.status(401).json({ success: false, error: '2FA session expired. Please sign in again.' });
      }

      if (pending.type !== 'two_factor_pending') {
        res.clearCookie('vf_2fa_pending', {
          httpOnly: true,
          secure: process.env.NODE_ENV === 'production',
          sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
          path: '/',
        });
        return res.status(401).json({ success: false, error: 'Invalid 2FA session.' });
      }

      const { token } = req.body;
      const { rows } = await pool.query(
        `SELECT id, email, full_name, org_name, role, org_id, location_id, location_restricted,
                onboarding_completed, two_factor_enabled, two_factor_secret, totp_last_used,
                totp_attempts, totp_locked_until
         FROM users WHERE id = $1`,
        [pending.sub]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'User not found' });
      const user = rows[0];

      if (!user.two_factor_enabled || !user.two_factor_secret) {
        return res.status(400).json({ success: false, error: '2FA is not configured for this account.' });
      }

      // Per-account TOTP brute-force lockout — mirrors the password lockout pattern.
      if (user.totp_locked_until && new Date(user.totp_locked_until) > new Date()) {
        logAudit({ req, category: 'security', verb: 'challenge_locked', resource: '2FA' });
        return res.status(429).json({ success: false, error: 'Too many failed attempts. Please wait and try again.' });
      }

      const cleanToken = String(token).replace(/\s/g, '');

      // Atomic replay prevention: claim the token in a single conditional UPDATE.
      // If rowCount === 0, another concurrent request already claimed it (TOCTOU-safe).
      const { rowCount: claimCount } = await pool.query(
        `UPDATE users SET totp_last_used = $1
         WHERE id = $2 AND (totp_last_used IS DISTINCT FROM $1)`,
        [cleanToken, user.id]
      );
      if (!claimCount) {
        logAudit({ req, category: 'security', verb: 'challenge_replay', resource: '2FA' });
        return res.status(400).json({ success: false, error: 'Code already used. Wait for the next code.' });
      }

      const decryptedSecret = decryptField(user.org_id || user.id, user.two_factor_secret);
      const result = verifySync({ token: cleanToken, secret: decryptedSecret });
      if (!result?.valid) {
        // No rollback — wrong-code claim stays in place until the next TOTP window.
        // A rollback would re-open the slot and allow concurrent replay of valid codes.
        // The user can retry immediately: any correct code IS DISTINCT FROM the wrong claim.
        const newAttempts = (user.totp_attempts || 0) + 1;
        if (newAttempts >= MAX_TOTP_ATTEMPTS) {
          const lockedUntil = new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000);
          await pool.query(
            'UPDATE users SET totp_attempts = $1, totp_locked_until = $2 WHERE id = $3',
            [newAttempts, lockedUntil, user.id]
          );
        } else {
          await pool.query('UPDATE users SET totp_attempts = $1 WHERE id = $2', [newAttempts, user.id]);
        }
        logAudit({ req, category: 'security', verb: 'challenge_failed', resource: '2FA' });
        return res.status(400).json({ success: false, error: 'Invalid code. Check your authenticator app and try again.' });
      }

      // totp_last_used already set atomically above — no second UPDATE needed

      // Reset TOTP failure counter on successful verification.
      await pool.query('UPDATE users SET totp_attempts = 0, totp_locked_until = NULL WHERE id = $1', [user.id]);

      // Create session and issue full JWT — honouring the original remember preference.
      // clearCookie is deferred until after the INSERT so a transient DB error leaves the
      // pending cookie intact and the user can retry the challenge without re-entering credentials.
      const sid = crypto.randomUUID();
      await pool.query(
        'INSERT INTO user_sessions (id, user_id, user_agent, ip_address) VALUES ($1, $2, $3, $4)',
        [sid, user.id, req.headers['user-agent'] || '', req.ip || '']
      );
      const fullToken = jwt.sign(
        {
          sub: user.id, email: user.email, fullName: user.full_name, role: user.role, sid,
          orgId: user.org_id || user.id,
          locationId: user.location_id || null,
          locationRestricted: user.location_restricted || false,
        },
        JWT_SECRET, { expiresIn: JWT_EXPIRES_IN }
      );

      // Session committed — safe to clear the pending cookie
      res.clearCookie('vf_2fa_pending', {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
        path: '/',
      });

      logAudit({ req, category: 'auth', verb: 'login', resource: 'System',
        detail: `2FA login from ${req.headers['user-agent']?.slice(0, 80) || 'unknown client'}` });

      res.cookie('vf_token', fullToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
        maxAge: pending.remember ? 30 * 24 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000,
        path: '/',
      });

      res.json({
        success: true,
        data: { user: { id: user.id, email: user.email, fullName: user.full_name, orgName: user.org_name, role: user.role, onboardingCompleted: !!user.onboarding_completed } },
      });
    } catch (err) {
      console.error('POST /api/auth/2fa/challenge error:', err.message);
      res.status(500).json({ success: false, error: '2FA verification failed' });
    }
  });

  // GET /api/auth/me
  router.get('/me', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query(
        'SELECT id, email, full_name, org_name, role, managed_program_id, onboarding_completed, plan, trial_end_date FROM users WHERE id = $1',
        [req.user.sub]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'User not found' });
      const u = rows[0];
      res.json({
        success: true,
        data: {
          id: u.id,
          email: u.email,
          fullName: u.full_name,
          orgName: u.org_name,
          role: u.role,
          managedProgramId: u.managed_program_id || null,
          onboardingCompleted: !!u.onboarding_completed,
          plan: u.plan ?? 'launch',
          trialEndDate: u.trial_end_date ?? null,
        }
      });
    } catch (err) {
      console.error('Me error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch user' });
    }
  });

  // POST /api/auth/logout — clears the httpOnly session cookie
  router.post('/logout', (req, res) => {
    res.clearCookie('vf_token', { path: '/' });
    res.json({ success: true });
  });

  // GET /api/auth/security-settings
  router.get('/security-settings', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query(
        'SELECT two_factor_enabled, session_timeout FROM users WHERE id = $1',
        [req.user.sub]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'User not found' });
      res.json({ success: true, data: { twoFactorEnabled: rows[0].two_factor_enabled, sessionTimeout: rows[0].session_timeout } });
    } catch (err) {
      console.error('GET /api/auth/security-settings error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch security settings' });
    }
  });

  // PUT /api/auth/security-settings
  router.put('/security-settings', requireAuth, validate(schemas.auth.updatePreferences), async (req, res) => {
    try {
      const { twoFactorEnabled, sessionTimeout } = req.body;
      if (twoFactorEnabled === false) {
        const { rows: policyRows } = await pool.query(
          'SELECT enforce_2fa FROM org_security_policy WHERE org_id = $1',
          [req.orgId]
        );
        if (policyRows[0]?.enforce_2fa === true) {
          return res.status(403).json({ success: false, error: 'Your organization requires 2FA. You cannot disable it.' });
        }
      }
      const updates = []; const params = []; let idx = 1;
      if (typeof twoFactorEnabled === 'boolean') { updates.push(`two_factor_enabled = $${idx++}`); params.push(twoFactorEnabled); }
      if (typeof sessionTimeout === 'string' && sessionTimeout.trim()) { updates.push(`session_timeout = $${idx++}`); params.push(sessionTimeout.trim()); }
      if (!updates.length) return res.status(400).json({ success: false, error: 'No valid fields to update' });
      params.push(req.user.sub);
      await pool.query(`UPDATE users SET ${updates.join(', ')} WHERE id = $${idx}`, params);
      logAudit({ req, category: 'settings', verb: 'update', resource: 'Security settings' });
      res.json({ success: true });
    } catch (err) {
      console.error('PUT /api/auth/security-settings error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to save security settings' });
    }
  });

  // GET /api/auth/sessions
  router.get('/sessions', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query(
        'SELECT id, user_agent, ip_address, created_at, last_seen FROM user_sessions WHERE user_id = $1 ORDER BY last_seen DESC',
        [req.user.sub]
      );
      const currentSid = req.user.sid || null;
      const sessions = rows.map(s => ({
        id: s.id,
        device: parseUserAgent(s.user_agent),
        ipAddress: s.ip_address,
        createdAt: s.created_at,
        lastSeen: s.last_seen,
        current: s.id === currentSid,
      }));
      res.json({ success: true, data: sessions });
    } catch (err) {
      console.error('GET /api/auth/sessions error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch sessions' });
    }
  });

  // DELETE /api/auth/sessions/:id
  router.delete('/sessions/:id', requireAuth, async (req, res) => {
    try {
      const sessionId = req.params.id;
      if (sessionId === req.user.sid) {
        return res.status(400).json({ success: false, error: 'Cannot revoke your current session. Sign out instead.' });
      }
      const { rowCount } = await pool.query(
        'DELETE FROM user_sessions WHERE id = $1 AND user_id = $2',
        [sessionId, req.user.sub]
      );
      if (!rowCount) return res.status(404).json({ success: false, error: 'Session not found' });
      logAudit({ req, category: 'auth', verb: 'revoke', resource: 'Session', detail: sessionId });
      res.json({ success: true });
    } catch (err) {
      console.error('DELETE /api/auth/sessions/:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to revoke session' });
    }
  });

  // POST /api/auth/2fa/setup
  // Generates a TOTP secret server-side, stores it as pending, and returns only the otpauth URI.
  // Secret is embedded in the otpauth URI for QR scanning but not returned as a discrete JSON field.
  router.post('/2fa/setup', requireAuth, writeLimiter, async (req, res) => {
    try {
      const { rows } = await pool.query(
        'SELECT email, two_factor_enabled FROM users WHERE id = $1',
        [req.user.sub]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'User not found' });
      if (rows[0].two_factor_enabled) return res.status(400).json({ success: false, error: '2FA is already enabled' });

      const secret  = generateSecret();
      const otpauth = generateURI({ secret, label: rows[0].email, issuer: 'VolunteerFlow' });
      const expires = new Date(Date.now() + 15 * 60 * 1000); // 15-minute window to complete setup

      // Secret embedded in otpauth URI for QR scan; not returned as a separate JSON field.
      await pool.query(
        'UPDATE users SET pending_totp_secret = $1, pending_totp_expires = $2 WHERE id = $3',
        [secret, expires, req.user.sub]
      );

      res.json({ success: true, data: { otpauth } });
    } catch (err) {
      console.error('POST /api/auth/2fa/setup error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to initiate 2FA setup' });
    }
  });

  // POST /api/auth/2fa/verify
  // Client sends only the 6-digit token — secret is read from DB, never from request body.
  router.post('/2fa/verify', requireAuth, writeLimiter, validate(schemas.auth.verifyTotp), async (req, res) => {
    try {
      const { token } = req.body;

      const { rows } = await pool.query(
        'SELECT pending_totp_secret, pending_totp_expires, two_factor_enabled, org_id FROM users WHERE id = $1',
        [req.user.sub]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'User not found' });
      const user = rows[0];

      if (user.two_factor_enabled) return res.status(400).json({ success: false, error: '2FA is already enabled' });
      if (!user.pending_totp_secret || !user.pending_totp_expires) {
        return res.status(400).json({ success: false, error: 'No pending 2FA setup found. Please start setup again.' });
      }
      if (new Date(user.pending_totp_expires) < new Date()) {
        await pool.query('UPDATE users SET pending_totp_secret = NULL, pending_totp_expires = NULL WHERE id = $1', [req.user.sub]);
        return res.status(400).json({ success: false, error: '2FA setup session expired. Please start setup again.' });
      }

      const result = verifySync({ token: String(token).replace(/\s/g, ''), secret: user.pending_totp_secret });
      if (!result?.valid) {
        logAudit({ req, category: 'security', verb: 'verify_failed', resource: '2FA' });
        return res.status(400).json({ success: false, error: 'Invalid code. Check your authenticator app and try again.' });
      }

      // Encrypt the secret at rest before promotion (no-op if FIELD_ENCRYPTION_MASTER_KEY is unset).
      const secretToStore = encryptField(user.org_id || req.user.sub, user.pending_totp_secret);

      // Promote pending → active; clear pending columns atomically.
      // Secret passed as explicit $2 — avoids race where a concurrent verify reads NULL pending_totp_secret
      // after another request already promoted. AND guards act as an optimistic lock.
      const { rowCount } = await pool.query(
        `UPDATE users
         SET two_factor_enabled   = TRUE,
             two_factor_secret    = $2,
             pending_totp_secret  = NULL,
             pending_totp_expires = NULL
         WHERE id = $1
           AND pending_totp_secret IS NOT NULL
           AND two_factor_enabled = FALSE`,
        [req.user.sub, secretToStore]
      );
      if (!rowCount) {
        return res.status(400).json({ success: false, error: '2FA setup was already completed or has expired. Please start setup again.' });
      }
      logAudit({ req, category: 'security', verb: 'enable', resource: '2FA' });
      res.json({ success: true });
    } catch (err) {
      console.error('POST /api/auth/2fa/verify error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to enable 2FA' });
    }
  });

  // POST /api/auth/2fa/cancel
  // Clears pending TOTP setup state when the user cancels setup before verifying.
  // Prevents a stale pending secret from being usable until it naturally expires in 15 minutes.
  router.post('/2fa/cancel', requireAuth, async (req, res) => {
    try {
      await pool.query(
        'UPDATE users SET pending_totp_secret = NULL, pending_totp_expires = NULL WHERE id = $1',
        [req.user.sub]
      );
      res.json({ success: true });
    } catch (err) {
      console.error('POST /api/auth/2fa/cancel error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to cancel 2FA setup' });
    }
  });

  // DELETE /api/auth/2fa
  router.delete('/2fa', requireAuth, async (req, res) => {
    try {
      const { password } = req.body;
      if (!password) return res.status(400).json({ success: false, error: 'Password is required to disable 2FA' });
      const { rows } = await pool.query('SELECT password_hash, two_factor_enabled FROM users WHERE id = $1', [req.user.sub]);
      if (!rows.length) return res.status(404).json({ success: false, error: 'User not found' });
      if (!rows[0].two_factor_enabled) return res.status(400).json({ success: false, error: '2FA is not enabled' });
      const { rows: policyRows } = await pool.query(
        'SELECT enforce_2fa FROM org_security_policy WHERE org_id = $1',
        [req.orgId]
      );
      if (policyRows[0]?.enforce_2fa === true) {
        return res.status(403).json({ success: false, error: 'Your organization requires 2FA. You cannot disable it.' });
      }
      if (!(await bcrypt.compare(password, rows[0].password_hash))) {
        return res.status(401).json({ success: false, error: 'Incorrect password' });
      }
      await pool.query(
        'UPDATE users SET two_factor_enabled = FALSE, two_factor_secret = NULL, totp_last_used = NULL, totp_attempts = 0, totp_locked_until = NULL WHERE id = $1',
        [req.user.sub]
      );
      logAudit({ req, category: 'security', verb: 'disable', resource: '2FA' });
      res.json({ success: true });
    } catch (err) {
      console.error('DELETE /api/auth/2fa error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to disable 2FA' });
    }
  });

  // PUT /api/auth/password  (also used from settings page)
  router.put('/password', requireAuth, writeLimiter, validate(schemas.auth.changePassword), async (req, res) => {
    try {
      const { currentPassword, newPassword } = req.body;
      if (!currentPassword || !newPassword) {
        return res.status(400).json({ success: false, error: 'currentPassword and newPassword are required' });
      }
      if (newPassword.length < 8) {
        return res.status(400).json({ success: false, error: 'New password must be at least 8 characters' });
      }
      const { rows } = await pool.query('SELECT password_hash FROM users WHERE id = $1', [req.user.sub]);
      if (!rows.length) return res.status(404).json({ success: false, error: 'User not found' });
      if (!(await bcrypt.compare(currentPassword, rows[0].password_hash))) {
        return res.status(401).json({ success: false, error: 'Current password is incorrect' });
      }
      const newHash = await bcrypt.hash(newPassword, 12);
      await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [newHash, req.user.sub]);
      logAudit({ req, category: 'security', verb: 'update', resource: 'Password' });
      res.json({ success: true });
    } catch (err) {
      console.error('PUT /api/auth/password error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to update password' });
    }
  });

  // GET /api/auth/verify-email?token=xxx
  router.get('/verify-email', async (req, res) => {
    try {
      const { token } = req.query;
      if (!token) return res.status(400).json({ success: false, error: 'Token is required' });
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
      const { rows } = await pool.query(
        `SELECT id, email_verified, email_verification_expires FROM users
         WHERE email_verification_token = $1 LIMIT 1`,
        [tokenHash]
      );
      const user = rows[0];
      if (!user) return res.status(400).json({ success: false, error: 'Invalid or already-used verification link.' });
      if (user.email_verified) return res.json({ success: true }); // already verified — idempotent
      if (!user.email_verification_expires || new Date(user.email_verification_expires) < new Date()) {
        return res.status(400).json({ success: false, error: 'Verification link has expired. Please request a new one.' });
      }
      await pool.query(
        'UPDATE users SET email_verified = true, email_verification_token = NULL, email_verification_expires = NULL WHERE id = $1',
        [user.id]
      );
      res.json({ success: true });
    } catch (err) {
      console.error('GET /api/auth/verify-email error:', err.message);
      res.status(500).json({ success: false, error: 'Verification failed' });
    }
  });

  // POST /api/auth/resend-verification
  router.post('/resend-verification', loginLimiter, async (req, res) => {
    try {
      const { email } = req.body;
      if (!email) return res.status(400).json({ success: false, error: 'Email is required' });
      const { rows } = await pool.query(
        'SELECT id, full_name, email_verified FROM users WHERE email = $1',
        [email.trim().toLowerCase()]
      );
      const user = rows[0];
      // Always return success to avoid email enumeration
      if (!user || user.email_verified) return res.json({ success: true });
      const verifyToken     = crypto.randomBytes(32).toString('hex');
      const verifyTokenHash = crypto.createHash('sha256').update(verifyToken).digest('hex');
      const verifyExpires   = new Date(Date.now() + 24 * 60 * 60 * 1000);
      await pool.query(
        'UPDATE users SET email_verification_token = $1, email_verification_expires = $2 WHERE id = $3',
        [verifyTokenHash, verifyExpires, user.id]
      );
      const verifyUrl = `${FRONTEND_URL()}/verify-email?token=${verifyToken}`;
      sendEmail(
        email.trim().toLowerCase(),
        'Verify your VolunteerFlow email address',
        `Hi ${user.full_name},\n\nPlease verify your email address:\n\n${verifyUrl}\n\nThis link expires in 24 hours.\n\n— The VolunteerFlow Team`,
        undefined
      ).catch((err) => console.error('Resend verification email error:', err.message));
      res.json({ success: true });
    } catch (err) {
      console.error('POST /api/auth/resend-verification error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to resend verification email' });
    }
  });

  // POST /api/auth/forgot-password
  router.post('/forgot-password', loginLimiter, validate(schemas.auth.forgotPassword), async (req, res) => {
    try {
      const { email } = req.body;
      if (!email) return res.status(400).json({ success: false, error: 'Email is required' });
      const { rows } = await pool.query(
        'SELECT id, full_name FROM users WHERE email = $1',
        [email.trim().toLowerCase()]
      );
      const user = rows[0];
      // Always return success to avoid email enumeration
      if (user) {
        const resetToken     = crypto.randomBytes(32).toString('hex');
        const resetTokenHash = crypto.createHash('sha256').update(resetToken).digest('hex');
        const resetExpires   = new Date(Date.now() + 60 * 60 * 1000); // 1 hour
        await pool.query(
          'UPDATE users SET password_reset_token = $1, password_reset_expires = $2 WHERE id = $3',
          [resetTokenHash, resetExpires, user.id]
        );
        const resetUrl = `${FRONTEND_URL()}/reset-password?token=${resetToken}`;
        sendEmail(
          email.trim().toLowerCase(),
          'Reset your VolunteerFlow password',
          `Hi ${user.full_name},\n\nWe received a request to reset your password. Click the link below to set a new password:\n\n${resetUrl}\n\nThis link expires in 1 hour. If you did not request a password reset, you can ignore this email.\n\n— The VolunteerFlow Team`,
          undefined
        ).catch((err) => console.error('Password reset email error:', err.message));
      }
      res.json({ success: true });
    } catch (err) {
      console.error('POST /api/auth/forgot-password error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to process request' });
    }
  });

  // POST /api/auth/reset-password
  router.post('/reset-password', writeLimiter, validate(schemas.auth.resetPassword), async (req, res) => {
    try {
      const { token, password } = req.body;
      if (!token || !password) return res.status(400).json({ success: false, error: 'Token and password are required' });
      if (password.length < 8) return res.status(400).json({ success: false, error: 'Password must be at least 8 characters' });
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
      const { rows } = await pool.query(
        'SELECT id, password_reset_expires FROM users WHERE password_reset_token = $1 AND invite_pending = false LIMIT 1',
        [tokenHash]
      );
      const user = rows[0];
      if (!user) return res.status(400).json({ success: false, error: 'Invalid or expired reset link.' });
      if (!user.password_reset_expires || new Date(user.password_reset_expires) < new Date()) {
        return res.status(400).json({ success: false, error: 'This reset link has expired. Please request a new one.' });
      }
      const newHash = await bcrypt.hash(password, 12);
      await pool.query(
        `UPDATE users SET password_hash = $1, password_reset_token = NULL, password_reset_expires = NULL,
                          login_attempts = 0, locked_until = NULL WHERE id = $2`,
        [newHash, user.id]
      );
      res.json({ success: true });
    } catch (err) {
      console.error('POST /api/auth/reset-password error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to reset password' });
    }
  });

  // POST /api/auth/accept-invite — invited team member sets password + profile, then auto-login
  router.post('/accept-invite', writeLimiter, validate(schemas.auth.acceptInvite), async (req, res) => {
    try {
      const { token, password, fullName, phone, avatar } = req.body;
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
      const { rows } = await pool.query(
        `SELECT id, email, org_id, role, org_name, password_reset_expires
           FROM users WHERE password_reset_token = $1 AND invite_pending = true LIMIT 1`,
        [tokenHash]
      );
      const user = rows[0];
      if (!user) return res.status(400).json({ success: false, error: 'Invalid or expired invitation link.' });
      if (!user.password_reset_expires || new Date(user.password_reset_expires) < new Date()) {
        return res.status(400).json({ success: false, error: 'This invitation link has expired. Ask your admin to resend it.' });
      }

      const newHash = await bcrypt.hash(password, 12);
      const upd = await pool.query(
        `UPDATE users SET password_hash = $1, full_name = $2, phone = $3, avatar = $4,
                          invite_pending = false, password_reset_token = NULL, password_reset_expires = NULL,
                          email_verified = true, onboarding_completed = true, login_attempts = 0, locked_until = NULL, last_login = NOW()
           WHERE id = $5 AND invite_pending = true`,
        [newHash, fullName, phone, avatar, user.id]
      );
      // Atomic single-use guard: if a concurrent request already consumed the invite, stop here.
      if (upd.rowCount === 0) {
        return res.status(400).json({ success: false, error: 'Invalid or expired invitation link.' });
      }

      // Auto-login — mirrors POST /login exactly.
      const sid = crypto.randomUUID();
      await pool.query(
        'INSERT INTO user_sessions (id, user_id, user_agent, ip_address) VALUES ($1, $2, $3, $4)',
        [sid, user.id, req.headers['user-agent'] || '', req.ip || '']
      );
      const jwtToken = jwt.sign(
        {
          sub: user.id, email: user.email, fullName, role: user.role, sid,
          orgId: user.org_id || user.id,
          locationId: null,
          locationRestricted: false,
        },
        JWT_SECRET, { expiresIn: JWT_EXPIRES_IN }
      );
      res.cookie('vf_token', jwtToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
        maxAge: 7 * 24 * 60 * 60 * 1000,
        path: '/',
      });
      return res.json({
        success: true,
        data: { user: { id: user.id, email: user.email, fullName, orgName: user.org_name, role: user.role, onboardingCompleted: true } },
      });
    } catch (err) {
      console.error('POST /api/auth/accept-invite error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to complete setup' });
    }
  });

  return router;
};
