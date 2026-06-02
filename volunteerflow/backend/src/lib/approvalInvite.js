'use strict';

const crypto = require('crypto');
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

module.exports = { sendApprovalInvite, INVITE_TTL_MS };
