'use strict';
/**
 * Onboarding drip service.
 *
 * seedDripWorkflows            — called on org register, creates 5 automation workflows
 * checkAndFireOverdueSteps     — called hourly by cron
 * checkAndRequestTestimonials  — called daily by cron
 */

const crypto             = require('crypto');
const { fireAutomation } = require('./automationEngine');
const { sendEmail }      = require('../mailer');

const DRIP_STEPS = [
  { name: 'Welcome — Day 0',                   triggerType: 'org_signup',              triggerConfig: {},                                       templateIndex: 0 },
  { name: 'Onboarding Day 1 — Add Volunteers', triggerType: 'onboarding_step_overdue', triggerConfig: { stepId: 'volunteers', dayThreshold: 1 }, templateIndex: 1 },
  { name: 'Onboarding Day 2 — Create Event',   triggerType: 'onboarding_step_overdue', triggerConfig: { stepId: 'event',      dayThreshold: 2 }, templateIndex: 2 },
  { name: 'Onboarding Day 4 — Assign Roles',   triggerType: 'onboarding_step_overdue', triggerConfig: { stepId: 'roles',      dayThreshold: 4 }, templateIndex: 3 },
  { name: 'Onboarding Day 7 — Explore Reports',triggerType: 'onboarding_step_overdue', triggerConfig: { stepId: 'reports',    dayThreshold: 7 }, templateIndex: 4 },
];

const STEP_LABELS = {
  volunteers: 'Add volunteers',
  event:      'Create your first event',
  roles:      'Assign roles & permissions',
  reports:    'Explore reporting dashboard',
};

// ── seedDripWorkflows ─────────────────────────────────────────────────────────

/**
 * Create 5 automation workflows for a new org — one per drip step.
 * Called fire-and-forget from auth.js register.
 */
async function seedDripWorkflows(pool, orgId) {
  // Idempotent: check if drip workflows already seeded
  const { rows: existing } = await pool.query(
    `SELECT COUNT(*) AS cnt FROM automation_workflows
     WHERE org_id = $1 AND trigger_type IN ('org_signup','onboarding_step_overdue')`,
    [orgId],
  );
  if (parseInt(existing[0].cnt, 10) >= DRIP_STEPS.length) return;

  // Fetch onboarding templates ordered by creation time
  const { rows: templates } = await pool.query(
    `SELECT id, name FROM email_templates
     WHERE category = 'onboarding' ORDER BY last_modified ASC`,
  );

  for (let i = 0; i < DRIP_STEPS.length; i++) {
    const step = DRIP_STEPS[i];
    const tmpl = templates[step.templateIndex] || templates[i] || null;
    const id   = crypto.randomUUID();

    const actions = [
      {
        id:     crypto.randomUUID(),
        type:   'send_email',
        order:  1,
        config: {
          to:          'org_admin',
          template_id: tmpl?.id || null,
        },
      },
    ];

    await pool.query(
      `INSERT INTO automation_workflows
         (id, org_id, name, trigger_type, trigger_config, conditions, actions, is_active, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,true,'system')
       ON CONFLICT DO NOTHING`,
      [
        id, orgId, step.name, step.triggerType,
        JSON.stringify(step.triggerConfig),
        JSON.stringify([]),
        JSON.stringify(actions),
      ],
    );
  }

  // Fire org_signup trigger immediately for Day 0 welcome email
  fireAutomation(pool, 'org_signup', { orgId, orgAdminId: orgId }).catch((err) =>
    console.error('[onboardingDrip] org_signup fire error:', err.message),
  );

  console.log(`[onboardingDrip] Seeded drip workflows for org ${orgId}`);
}

// ── checkAndFireOverdueSteps ──────────────────────────────────────────────────

/**
 * For each active onboarding_step_overdue workflow, fire the trigger if:
 *   - Org signed up >= dayThreshold days ago
 *   - The step is still incomplete
 *   - Not already fired today (dedup via automation_logs)
 * Called hourly.
 */
async function checkAndFireOverdueSteps(pool) {
  const { rows: workflows } = await pool.query(
    `SELECT id, org_id, trigger_config
     FROM automation_workflows
     WHERE trigger_type = 'onboarding_step_overdue' AND is_active = true`,
  );

  for (const wf of workflows) {
    const config = wf.trigger_config || {};
    const { stepId, dayThreshold } = config;
    if (!stepId || dayThreshold == null) continue;

    try {
      // Check signup age
      const { rows: userRows } = await pool.query(
        `SELECT created_at FROM users WHERE id = $1 LIMIT 1`,
        [wf.org_id],
      );
      if (!userRows[0]) continue;

      const daysSinceSignup = (Date.now() - new Date(userRows[0].created_at).getTime()) / (1000 * 60 * 60 * 24);
      if (daysSinceSignup < dayThreshold) continue;

      // Check step is still incomplete
      const { rows: progressRows } = await pool.query(
        `SELECT completed FROM org_onboarding_progress
         WHERE org_id = $1 AND step_id = $2 LIMIT 1`,
        [wf.org_id, stepId],
      );
      if (progressRows[0]?.completed) continue;

      // Deduplicate: only fire once per (org, stepId) per 24 hours
      const { rows: logRows } = await pool.query(
        `SELECT id FROM automation_logs
         WHERE org_id = $1
           AND trigger_type = 'onboarding_step_overdue'
           AND trigger_data->>'stepId' = $2
           AND started_at > NOW() - INTERVAL '24 hours'
         LIMIT 1`,
        [wf.org_id, stepId],
      );
      if (logRows.length) continue;

      await fireAutomation(pool, 'onboarding_step_overdue', {
        orgId:      wf.org_id,
        orgAdminId: wf.org_id,
        stepId,
        stepLabel:  STEP_LABELS[stepId] || stepId,
        daysActive: Math.floor(daysSinceSignup),
      });
    } catch (err) {
      console.error(`[onboardingDrip] checkOverdue wf=${wf.id} error:`, err.message);
    }
  }
}

// ── checkAndRequestTestimonials ───────────────────────────────────────────────

function interpolate(str, vars) {
  return str.replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] ?? '');
}

/**
 * Find orgs past testimonial_request_days threshold with no feedback request.
 * Inserts feedback_requests row, updates org status, sends email via mailer.
 * Called daily.
 */
async function checkAndRequestTestimonials(pool) {
  const { rows: settings } = await pool.query(
    `SELECT testimonial_request_days FROM onboarding_settings WHERE id = 'global' LIMIT 1`,
  );
  const days = settings[0]?.testimonial_request_days ?? 14;

  const { rows: orgs } = await pool.query(
    `SELECT u.id, u.email, u.full_name, u.org_name, u.created_at
     FROM users u
     WHERE u.role = 'admin'
       AND u.created_at <= NOW() - ($1 || ' days')::INTERVAL
       AND u.onboarding_status NOT IN ('feedback_requested','testimonial_submitted')
       AND NOT EXISTS (
         SELECT 1 FROM feedback_requests fr WHERE fr.org_id = u.id
       )`,
    [days],
  );

  if (!orgs.length) return;

  const { rows: tmplRows } = await pool.query(
    `SELECT subject, body_html FROM email_templates
     WHERE category = 'feedback' ORDER BY last_modified ASC LIMIT 1`,
  );
  const tmpl = tmplRows[0];

  const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:3000';

  for (const org of orgs) {
    try {
      const daysActive = Math.floor(
        (Date.now() - new Date(org.created_at).getTime()) / (1000 * 60 * 60 * 24),
      );
      const vars = {
        organization_name: org.org_name  || '',
        admin_name:        org.full_name || '',
        days_active:       String(daysActive),
        feedback_url:      `${FRONTEND_URL}/dashboard`,
      };

      await pool.query(
        `INSERT INTO feedback_requests (org_id, status, trigger_day)
         VALUES ($1, 'sent', $2) ON CONFLICT (org_id) DO NOTHING`,
        [org.id, days],
      );

      await pool.query(
        `UPDATE users SET onboarding_status = 'feedback_requested' WHERE id = $1`,
        [org.id],
      );

      if (tmpl) {
        const subject  = interpolate(tmpl.subject,   vars);
        const bodyHtml = interpolate(tmpl.body_html, vars);
        const bodyText = bodyHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        await sendEmail(org.email, subject, bodyText, undefined, bodyHtml);
      }
    } catch (err) {
      console.error(`[onboardingDrip] testimonial request org=${org.id} error:`, err.message);
    }
  }

  console.log(`[onboardingDrip] Testimonial requests sent to ${orgs.length} orgs`);
}

module.exports = { seedDripWorkflows, checkAndFireOverdueSteps, checkAndRequestTestimonials };
