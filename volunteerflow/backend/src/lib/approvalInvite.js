'use strict';

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const mailer = require('../mailer');

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

/**
 * Issue a portal-setup invite to an already-existing, just-approved volunteer.
 *
 * Generates a fresh portal_invite_token on the volunteer row and emails them the
 * account-setup link. Mirrors the approval email sent by the form-submissions
 * approval path in index.js, so volunteers approved via the Vetting board
 * (PUT /api/applications/:id) also receive their account-creation link.
 *
 * Fire-and-forget friendly: never throws; returns a small result object.
 *
 * @param {object}  args
 * @param {import('pg').Pool} args.pool
 * @param {string}  args.orgId
 * @param {string}  args.volunteerId
 * @param {string} [args.baseUrl]  frontend base URL (defaults to FRONTEND_URL)
 * @param {object} [args.deps]     injectable { sendEmail, buildFrom, genToken } for tests
 * @returns {Promise<{ sent: boolean, reason?: string }>}
 */
async function sendApprovalInvite({ pool, orgId, volunteerId, baseUrl, deps = {} }) {
  const sendEmail = deps.sendEmail || mailer.sendEmail;
  const buildFrom = deps.buildFrom || mailer.buildFrom;
  const genToken  = deps.genToken  || (() => crypto.randomBytes(32).toString('hex'));

  try {
    const volRes = await pool.query(
      'SELECT email, first_name, last_name FROM volunteers WHERE id = $1 AND org_id = $2',
      [volunteerId, orgId]
    );
    const vol = volRes.rows[0];
    if (!vol) return { sent: false, reason: 'volunteer-not-found' };

    const email = (vol.email || '').trim().toLowerCase();
    if (!email) return { sent: false, reason: 'no-email' };

    const token   = genToken();
    const expires = new Date(Date.now() + INVITE_TTL_MS);
    await pool.query(
      'UPDATE volunteers SET portal_invite_token = $1, portal_invite_expires = $2 WHERE id = $3 AND org_id = $4',
      [token, expires, volunteerId, orgId]
    );

    const [settingsRes, tplRes] = await Promise.all([
      pool.query('SELECT * FROM org_settings WHERE id = $1', [orgId]),
      pool.query(
        'SELECT subject, body FROM message_templates WHERE id = $1 AND org_id = $2 LIMIT 1',
        [`tpl_application_approved_${orgId}`, orgId]
      ),
    ]);

    const orgCfg    = settingsRes.rows[0] || null;
    const orgName   = (orgCfg?.org_name || orgCfg?.email_from_name || 'Your Organization').trim();
    const emailFrom = buildFrom(orgCfg);
    const root      = (baseUrl || process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');
    const portalUrl = `${root}/volunteerportal?setup_token=${token}`;
    const volName   = `${vol.first_name || ''} ${vol.last_name || ''}`.trim() || 'there';

    let subject, body;
    if (tplRes.rows.length) {
      subject = tplRes.rows[0].subject;
      body    = tplRes.rows[0].body;
    } else {
      subject = `You're approved! Welcome to the team — ${orgName}`;
      body    =
`Hi [Volunteer Name],

Great news — your volunteer application has been approved! Welcome to the [Organization Name] family.

Access your volunteer portal here to get started:
[Portal Link]

Next steps:
• Sign in using the email and password you provided when you applied
• Browse upcoming events and sign up for shifts
• Connect with our volunteer coordinator for any questions

We're excited to have you on board.

See you soon,
[Organization Name] Team`;
    }

    subject = subject.replace(/\[Organization Name\]/gi, orgName);
    body    = body
      .replace(/\[Volunteer Name\]/gi, volName)
      .replace(/\[Organization Name\]/gi, orgName)
      .replace(/\[Portal Link\]/gi, portalUrl);

    if (!body.includes(portalUrl)) {
      body += `\n\nAccess your volunteer portal here:\n${portalUrl}`;
    }

    await sendEmail(email, subject, body, emailFrom);
    return { sent: true };
  } catch (err) {
    console.error('[approvalInvite] sendApprovalInvite error:', err.message);
    return { sent: false, reason: 'error' };
  }
}

/**
 * Create (or update) the volunteer record for an approved form submission and
 * link it back onto the submission row. Does NOT send any email — call
 * sendApprovalInvite afterwards (it owns the portal_invite_token + email).
 *
 * Status is inserted as the canonical UPPERCASE 'ACTIVE' to satisfy the
 * volunteers.chk_vol_status CHECK constraint. (Lowercase 'active' silently
 * violated it, so volunteers were never created on approval — the bug this fixes.)
 *
 * @param {object} args
 * @param {import('pg').Pool} args.pool
 * @param {string} args.orgId
 * @param {object} args.submission  a form_submissions row (name, email, phone, answers, id)
 * @param {object} [args.deps]      injectable { genId, hashPassword } for tests
 * @returns {Promise<string>}       the volunteer id (new or existing)
 */
async function upsertVolunteerFromSubmission({ pool, orgId, submission, deps = {} }) {
  const genId        = deps.genId        || (() => crypto.randomUUID());
  const hashPassword = deps.hashPassword || ((pw) => bcrypt.hash(pw, 12));

  const sub        = submission || {};
  const answers    = (sub.answers && typeof sub.answers === 'object') ? sub.answers : {};
  const nameParts  = (sub.name || '').trim().split(/\s+/);
  const firstName  = nameParts[0] || '';
  const lastName   = nameParts.slice(1).join(' ') || '';
  const email      = (sub.email || '').trim().toLowerCase();

  const rawPassword  = answers.password || null;
  const passwordHash = rawPassword && rawPassword.length >= 8 ? await hashPassword(rawPassword) : null;

  const ecName         = answers.emergency_contact_name         ? String(answers.emergency_contact_name).trim()         : '';
  const ecPhone        = answers.emergency_contact_phone        ? String(answers.emergency_contact_phone).trim()        : '';
  const ecRelationship = answers.emergency_contact_relationship ? String(answers.emergency_contact_relationship).trim() : '';
  const referredBy     = answers.referred_by                    ? String(answers.referred_by).trim()                    : null;

  const volId = genId();
  const upsertRes = await pool.query(
    `INSERT INTO volunteers (id, org_id, first_name, last_name, email, phone, status, join_date, password_hash,
       emergency_contact_name, emergency_contact_phone, emergency_contact_relationship, referred_by)
     VALUES ($1, $2, $3, $4, $5, $6, 'ACTIVE', $7, $8, $9, $10, $11, $12)
     ON CONFLICT (email, org_id) DO UPDATE SET
       first_name                     = EXCLUDED.first_name,
       last_name                      = EXCLUDED.last_name,
       phone                          = COALESCE(NULLIF(EXCLUDED.phone, ''), volunteers.phone),
       status                         = 'ACTIVE',
       password_hash                  = COALESCE(EXCLUDED.password_hash, volunteers.password_hash),
       emergency_contact_name         = COALESCE(NULLIF(EXCLUDED.emergency_contact_name, ''), volunteers.emergency_contact_name),
       emergency_contact_phone        = COALESCE(NULLIF(EXCLUDED.emergency_contact_phone, ''), volunteers.emergency_contact_phone),
       emergency_contact_relationship = COALESCE(NULLIF(EXCLUDED.emergency_contact_relationship, ''), volunteers.emergency_contact_relationship),
       referred_by                    = COALESCE(EXCLUDED.referred_by, volunteers.referred_by)
     RETURNING id`,
    [volId, orgId, firstName, lastName, email,
     sub.phone || '', new Date().toISOString().slice(0, 10), passwordHash,
     ecName, ecPhone, ecRelationship, referredBy]
  );
  const realVolId = (upsertRes.rows[0] && upsertRes.rows[0].id) || volId;

  if (sub.id) {
    await pool.query(
      'UPDATE form_submissions SET volunteer_id = $1 WHERE id = $2 AND org_id = $3',
      [realVolId, sub.id, orgId]
    );
  }
  return realVolId;
}

/**
 * Full approval side-effect for a volunteer form submission: create/link the
 * volunteer record, then issue the portal-setup invite email. Single source of
 * truth shared by the live approval route and the backfill script.
 *
 * Never throws; returns a result object so callers can log without try/catch.
 *
 * @returns {Promise<{ ok: boolean, volunteerId?: string, reason?: string }>}
 */
async function approveVolunteerSubmission({ pool, orgId, submission, baseUrl, deps = {} }) {
  try {
    const volunteerId = await upsertVolunteerFromSubmission({ pool, orgId, submission, deps });
    const invite = await sendApprovalInvite({ pool, orgId, volunteerId, baseUrl, deps });
    return { ok: invite.sent, volunteerId, reason: invite.reason };
  } catch (err) {
    console.error('[approvalInvite] approveVolunteerSubmission error:', err.message);
    return { ok: false, reason: 'error' };
  }
}

module.exports = {
  sendApprovalInvite,
  upsertVolunteerFromSubmission,
  approveVolunteerSubmission,
  INVITE_TTL_MS,
};
