/**
 * VolunteerFlow Automation Engine
 *
 * Evaluates trigger → conditions → actions for every active workflow
 * that matches the incoming trigger type and org.
 *
 * Designed to be called fire-and-forget after the originating HTTP request
 * succeeds:
 *   fireAutomation(pool, 'volunteer_signup', { orgId, volunteerId, eventId }).catch(() => {});
 *
 * All executions are recorded in automation_logs.
 */

'use strict';

const { sendEmail, sendSms } = require('../mailer');

// ── Trigger type registry ──────────────────────────────────────────────────────

const VALID_TRIGGERS = new Set([
  'volunteer_signup',
  'volunteer_cancel',
  'shift_checkin',
  'volunteer_no_show',
  'event_created',
  'event_updated',
  'hours_threshold',
  // Org-level onboarding triggers
  'org_signup',
  'onboarding_step_overdue',
  'onboarding_complete',
]);

// ── Variable interpolation ────────────────────────────────────────────────────

/**
 * Replace {{variable}} placeholders in a template string.
 *
 * @param {string}               template
 * @param {Record<string,string>} vars
 * @returns {string}
 */
function interpolate(template, vars) {
  if (!template) return '';
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] ?? `{{${key}}}`);
}

/**
 * Build the variable map from hydrated trigger context.
 *
 * @param {object} ctx - hydrated context (volunteer row, event row, org row, etc.)
 * @returns {Record<string,string>}
 */
function buildVars(ctx) {
  const v  = ctx.volunteer  || {};
  const e  = ctx.event      || {};
  const s  = ctx.shift      || {};
  const o  = ctx.org        || {};

  const name = [v.first_name, v.last_name].filter(Boolean).join(' ') || v.name || 'Volunteer';
  const shiftTime = (s.startTime && s.endTime)
    ? `${s.startTime} – ${s.endTime}`
    : (s.start_time && s.end_time ? `${s.start_time} – ${s.end_time}` : '');

  return {
    volunteer_name:   name,
    volunteer_email:  v.email            || '',
    volunteer_phone:  v.phone            || '',
    volunteer_status: v.status           || '',
    event_title:      e.title            || '',
    event_date:       e.start_date       || '',
    event_location:   e.location         || '',
    event_category:   e.category         || '',
    shift_time:       shiftTime,
    hours_total:      String(v.hours_contributed || v.total_hours || 0),
    org_name:         o.org_name         || 'Your Organization',
    org_email:        o.contact_email    || '',
    // Org-admin variables (populated when ctx.orgAdmin is set)
    organization_name: o.org_name         || ctx.orgAdmin?.org_name     || 'Your Organization',
    admin_name:        ctx.orgAdmin?.full_name                           || '',
    admin_email:       ctx.orgAdmin?.email                               || o.contact_email || '',
    incomplete_step:   ctx.raw?.stepLabel                                || '',
    days_active:       ctx.raw?.daysActive != null
                         ? String(ctx.raw.daysActive)
                         : '',
    first_event:       ctx.firstEvent?.title                             || '',
    checklist_url:     ctx.raw?.checklistUrl                             || '',
    feedback_url:      ctx.raw?.feedbackUrl                              || '',
  };
}

// ── Context hydration ─────────────────────────────────────────────────────────

/**
 * Fetch all data needed to evaluate conditions and interpolate action templates.
 *
 * @param {import('pg').Pool}  pool
 * @param {string}             orgId
 * @param {object}             triggerData  raw payload from the trigger site
 * @returns {Promise<object>}  hydrated context
 */
async function hydrateContext(pool, orgId, triggerData) {
  const ctx = { orgId, raw: triggerData };

  // Volunteer
  if (triggerData.volunteerId) {
    const { rows } = await pool.query(
      `SELECT id, first_name, last_name, email, phone, status, hours_contributed, tags,
              org_id
       FROM volunteers WHERE id = $1 AND org_id = $2 LIMIT 1`,
      [triggerData.volunteerId, orgId],
    );
    ctx.volunteer = rows[0] || null;
  }

  // Event
  if (triggerData.eventId) {
    const { rows } = await pool.query(
      `SELECT id, title, description, category, location, start_date, end_date,
              tags, shifts, program_id, org_id
       FROM events WHERE id = $1 AND org_id = $2 LIMIT 1`,
      [triggerData.eventId, orgId],
    );
    ctx.event = rows[0] || null;

    // Find shift details from JSONB
    if (ctx.event && triggerData.shiftId && Array.isArray(ctx.event.shifts)) {
      ctx.shift = ctx.event.shifts.find((s) => s.id === triggerData.shiftId) || null;
    }
  }

  // Org settings (for email from name, contact email, etc.)
  const { rows: orgRows } = await pool.query(
    `SELECT org_name, contact_email FROM org_settings WHERE org_id = $1 LIMIT 1`,
    [orgId],
  );
  ctx.org = orgRows[0] || {};

  // Org admin user row (for org-level triggers)
  if (triggerData.orgAdminId || orgId) {
    const adminId = triggerData.orgAdminId || orgId;
    const { rows: adminRows } = await pool.query(
      `SELECT id, full_name, email, org_name, created_at FROM users WHERE id = $1 LIMIT 1`,
      [adminId],
    );
    ctx.orgAdmin = adminRows[0] || null;

    // First event created by this org (for template variable)
    const { rows: evRows } = await pool.query(
      `SELECT title FROM events WHERE org_id = $1 ORDER BY created_at ASC LIMIT 1`,
      [orgId],
    );
    ctx.firstEvent = evRows[0] || null;
  }

  // Admin emails (for notify_admin action)
  const { rows: adminRows } = await pool.query(
    `SELECT email FROM users WHERE org_id = $1 AND role IN ('admin','owner') LIMIT 10`,
    [orgId],
  );
  ctx.adminEmails = adminRows.map((r) => r.email);

  return ctx;
}

// ── Condition evaluation ──────────────────────────────────────────────────────

/**
 * Returns true if ALL conditions in the array are satisfied by the hydrated context.
 *
 * @param {object[]} conditions
 * @param {object}   ctx
 * @returns {boolean}
 */
function evaluateConditions(conditions, ctx) {
  if (!Array.isArray(conditions) || conditions.length === 0) return true;

  for (const cond of conditions) {
    const pass = evaluateSingleCondition(cond, ctx);
    if (!pass) return false; // AND logic — all must pass
  }
  return true;
}

function evaluateSingleCondition(cond, ctx) {
  const { type, operator, value } = cond;
  const vol   = ctx.volunteer  || {};
  const event = ctx.event      || {};

  switch (type) {
    case 'volunteer_status': {
      const status = (vol.status || '').toLowerCase();
      const v      = (value       || '').toLowerCase();
      return operator === 'not_equals' ? status !== v : status === v;
    }

    case 'volunteer_tags': {
      const tags = Array.isArray(vol.tags) ? vol.tags : [];
      const has  = tags.some((t) => String(t).toLowerCase() === String(value).toLowerCase());
      return operator === 'not_contains' ? !has : has;
    }

    case 'event_category': {
      const cat = (event.category || '').toLowerCase();
      const v   = (value            || '').toLowerCase();
      return operator === 'not_equals' ? cat !== v : cat === v;
    }

    case 'event_location': {
      const loc = (event.location || '').toLowerCase();
      const v   = (value            || '').toLowerCase();
      return operator === 'not_equals' ? loc !== v : loc.includes(v);
    }

    case 'event_program': {
      return event.program_id === value;
    }

    case 'event_tags': {
      const tags = Array.isArray(event.tags) ? event.tags : [];
      const has  = tags.some((t) => String(t).toLowerCase() === String(value).toLowerCase());
      return operator === 'not_contains' ? !has : has;
    }

    case 'signup_status': {
      // Only meaningful for volunteer_signup trigger
      const raw = ctx.raw || {};
      return (raw.status || '').toUpperCase() === (value || '').toUpperCase();
    }

    case 'hours_gte': {
      const hours = Number(vol.hours_contributed || 0);
      return hours >= Number(value || 0);
    }

    case 'hours_lte': {
      const hours = Number(vol.hours_contributed || 0);
      return hours <= Number(value || 0);
    }

    default:
      return true; // unknown conditions are permissive
  }
}

// ── Action execution ──────────────────────────────────────────────────────────

const ACTION_TIMEOUT_MS = 30_000;

/**
 * Execute a single action, returning a result object.
 *
 * @param {object}             action
 * @param {object}             ctx        hydrated context
 * @param {Record<string,string>} vars    interpolation vars
 * @param {import('pg').Pool}  pool
 * @param {number}             depth      recursion depth guard (max 3)
 * @returns {Promise<{ type, success, message, error? }>}
 */
async function executeAction(action, ctx, vars, pool, depth = 0) {
  const { type, config = {} } = action;
  const result = { type, success: false, message: '' };

  try {
    const timer = new Promise((_, rej) =>
      setTimeout(() => rej(new Error('Action timeout')), ACTION_TIMEOUT_MS),
    );

    await Promise.race([doAction(type, config, ctx, vars, pool, depth), timer]);
    result.success = true;
    result.message = `Action "${type}" executed successfully`;
  } catch (err) {
    result.error   = err.message;
    result.message = `Action "${type}" failed: ${err.message}`;
    console.error(`[AutomationEngine] action=${type} error:`, err.message);
  }

  return result;
}

/**
 * Inner action dispatcher (separated so Promise.race works cleanly).
 */
async function doAction(type, config, ctx, vars, pool, depth) {
  const vol  = ctx.volunteer  || {};
  const org  = ctx.org        || {};

  switch (type) {

    // ── send_email ──────────────────────────────────────────────────────────
    case 'send_email': {
      let subject  = config.subject || 'Message from {{org_name}}';
      let bodyText = config.body    || '';
      let bodyHtml = config.body_html || null;

      // If a template_id is set, fetch the current template from DB so staff edits
      // take effect immediately without needing to update workflow action configs.
      if (config.template_id) {
        const { rows: tmpl } = await pool.query(
          `SELECT subject, body_html FROM email_templates WHERE id = $1 LIMIT 1`,
          [config.template_id],
        );
        if (tmpl[0]) {
          subject  = tmpl[0].subject;
          bodyHtml = tmpl[0].body_html;
          bodyText = bodyHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        }
      }

      const toAddress = resolveRecipientEmail(config.to, config.custom_email, vol, ctx.adminEmails);
      if (!toAddress) throw new Error('No recipient email resolved');
      const finalSubject = interpolate(subject, vars);
      const finalText    = interpolate(bodyText, vars);
      const finalHtml    = bodyHtml ? interpolate(bodyHtml, vars) : null;
      await sendEmail(toAddress, finalSubject, finalText, undefined, finalHtml);
      break;
    }

    // ── send_sms ────────────────────────────────────────────────────────────
    case 'send_sms': {
      const toPhone = resolveRecipientPhone(config.to, config.custom_phone, vol);
      if (!toPhone) throw new Error('No recipient phone resolved');
      const body    = interpolate(config.body || '', vars);
      await sendSms(toPhone, body);
      break;
    }

    // ── send_push ───────────────────────────────────────────────────────────
    case 'send_push': {
      if (!vol.id) break;
      const { sendPush } = require('./push.service');
      await sendPush(pool, ctx.orgId, vol.id, {
        title: interpolate(config.title || 'VolunteerFlow', vars),
        body:  interpolate(config.body  || '',               vars),
        url:   config.url || '/dashboard',
      });
      break;
    }

    // ── notify_admin ────────────────────────────────────────────────────────
    case 'notify_admin': {
      const message  = interpolate(config.message || 'Automation notification', vars);
      const channels = config.channels || ['email'];
      const subject  = interpolate(config.subject || 'VolunteerFlow Notification', vars);

      for (const adminEmail of ctx.adminEmails) {
        if (channels.includes('email')) {
          await sendEmail(adminEmail, subject, message);
        }
      }
      // SMS to admin: only if a custom admin_phone is set in org settings
      if (channels.includes('sms') && org.admin_phone) {
        await sendSms(org.admin_phone, message);
      }
      break;
    }

    // ── update_volunteer_status ─────────────────────────────────────────────
    case 'update_volunteer_status': {
      if (!vol.id || !config.status) break;
      await pool.query(
        'UPDATE volunteers SET status = $1 WHERE id = $2 AND org_id = $3',
        [config.status, vol.id, ctx.orgId],
      );
      break;
    }

    // ── update_volunteer_tags ───────────────────────────────────────────────
    case 'update_volunteer_tags': {
      if (!vol.id) break;
      const add    = Array.isArray(config.add)    ? config.add    : [];
      const remove = Array.isArray(config.remove) ? config.remove : [];
      // Single UPDATE per operation — add all tags at once, remove all at once
      if (add.length > 0) {
        await pool.query(
          `UPDATE volunteers
           SET tags = (
             SELECT jsonb_agg(DISTINCT t ORDER BY t)
             FROM (
               SELECT jsonb_array_elements_text(COALESCE(tags,'[]'::jsonb)) t
               UNION ALL
               SELECT unnest($1::text[]) t
             ) sub
           )
           WHERE id = $2 AND org_id = $3`,
          [add, vol.id, ctx.orgId],
        );
      }
      if (remove.length > 0) {
        await pool.query(
          `UPDATE volunteers
           SET tags = COALESCE(
             (SELECT jsonb_agg(t)
              FROM jsonb_array_elements_text(COALESCE(tags,'[]'::jsonb)) t
              WHERE t <> ALL($1::text[])),
             '[]'::jsonb
           )
           WHERE id = $2 AND org_id = $3`,
          [remove, vol.id, ctx.orgId],
        );
      }
      break;
    }

    // ── trigger_workflow (secondary / chain) ───────────────────────────────
    case 'trigger_workflow': {
      if (depth >= 3) {
        console.warn('[AutomationEngine] Max chain depth reached, skipping trigger_workflow');
        break;
      }
      if (!config.workflow_id) break;
      // Load the target workflow and run it directly (no DB lookup for triggers —
      // we re-use the current trigger data)
      await runSingleWorkflow(pool, config.workflow_id, ctx.orgId, {
        ...ctx.raw,
        _chainDepth: depth + 1,
      }, depth + 1);
      break;
    }

    // ── log_note (audit trail only) ────────────────────────────────────────
    case 'log_note': {
      // no-op beyond what automation_logs already captures
      break;
    }

    default:
      throw new Error(`Unknown action type: "${type}"`);
  }
}

// ── Recipient resolution helpers ──────────────────────────────────────────────

function resolveRecipientEmail(to, customEmail, volunteer, adminEmails) {
  if (to === 'volunteer')   return volunteer.email  || null;
  if (to === 'admin')       return (adminEmails || [])[0] || null;
  if (to === 'custom')      return customEmail || null;
  return customEmail || volunteer.email || null;
}

function resolveRecipientPhone(to, customPhone, volunteer) {
  if (to === 'volunteer') return volunteer.phone  || null;
  if (to === 'custom')    return customPhone       || null;
  return customPhone || volunteer.phone || null;
}

// ── Run a single workflow by ID ───────────────────────────────────────────────

async function runSingleWorkflow(pool, workflowId, orgId, triggerData, depth = 0) {
  const { rows } = await pool.query(
    'SELECT * FROM automation_workflows WHERE id = $1 AND org_id = $2 AND is_active = TRUE LIMIT 1',
    [workflowId, orgId],
  );
  if (!rows.length) return;

  const workflow = rows[0];
  const startedAt = Date.now();

  const ctx  = await hydrateContext(pool, orgId, triggerData);
  const pass = evaluateConditions(workflow.conditions, ctx);

  if (!pass) {
    await logExecution(pool, {
      orgId, workflowId, workflowName: workflow.name,
      triggerType: workflow.trigger_type, triggerData,
      status: 'skipped', actionsResult: [], startedAt,
      triggeredBy: triggerData._triggeredBy || 'system',
    });
    return;
  }

  const vars           = buildVars(ctx);
  const actionsResult  = [];
  let   hasFailure     = false;

  for (const action of (workflow.actions || [])) {
    const result = await executeAction(action, ctx, vars, pool, depth);
    actionsResult.push(result);
    if (!result.success) hasFailure = true;
  }

  const status = hasFailure
    ? (actionsResult.some((r) => r.success) ? 'partial' : 'failed')
    : 'success';

  await logExecution(pool, {
    orgId, workflowId, workflowName: workflow.name,
    triggerType: workflow.trigger_type, triggerData,
    status, actionsResult, startedAt,
    triggeredBy: triggerData._triggeredBy || 'system',
  });

  // Update counters
  await pool.query(
    `UPDATE automation_workflows
     SET execution_count = execution_count + 1, last_executed_at = NOW()
     WHERE id = $1`,
    [workflowId],
  ).catch(() => {});
}

// ── Main entry point ──────────────────────────────────────────────────────────

/**
 * Fire all active workflows that match the given trigger type and org.
 *
 * Designed to be called fire-and-forget — it handles its own error logging.
 *
 * @param {import('pg').Pool} pool
 * @param {string}            triggerType
 * @param {object}            triggerData  { orgId, volunteerId?, eventId?, shiftId?, ... }
 * @param {string}            [triggeredBy='system']
 */
async function fireAutomation(pool, triggerType, triggerData, triggeredBy = 'system') {
  if (!VALID_TRIGGERS.has(triggerType)) return;
  const { orgId } = triggerData;
  if (!orgId) return;

  try {
    const { rows: workflows } = await pool.query(
      `SELECT * FROM automation_workflows
       WHERE org_id = $1 AND trigger_type = $2 AND is_active = TRUE
       ORDER BY created_at ASC`,
      [orgId, triggerType],
    );

    for (const workflow of workflows) {
      // Run each workflow independently so one failure doesn't block others
      runSingleWorkflow(pool, workflow.id, orgId, {
        ...triggerData,
        _triggeredBy: triggeredBy,
      }).catch((err) => {
        console.error(
          `[AutomationEngine] workflow=${workflow.id} name="${workflow.name}" error:`,
          err.message,
        );
      });
    }
  } catch (err) {
    console.error('[AutomationEngine] fireAutomation error:', err.message);
  }
}

// ── No-show detection ─────────────────────────────────────────────────────────

/**
 * Called on a schedule (e.g. every 15 min) to fire `volunteer_no_show` triggers
 * for approved signups where the shift ended >30 min ago and no check-in exists.
 *
 * Marks processed rows to prevent duplicate firings.
 *
 * @param {import('pg').Pool} pool
 */
async function detectNoShows(pool) {
  const client = await pool.connect();
  let locked = false;
  try {
    // Distributed lock — prevents duplicate sweeps across horizontal replicas.
    const { rows: lockRows } = await client.query(
      `SELECT pg_try_advisory_lock(hashtext('no_show_detection_sweep')) AS locked`,
    );
    if (!lockRows[0].locked) return; // another instance is already running this sweep
    locked = true;

    // Find approved applications where:
    // 1. The event has ended (end_date <= now - 30 min)
    // 2. No check-in record exists for this volunteer + event
    // 3. Not already marked as no_show_processed
    const { rows } = await client.query(`
      SELECT a.id, a.org_id, a.volunteer_id, a.event_id, a.shift_id,
             e.title AS event_title
      FROM applications a
      JOIN events e ON e.id = a.event_id
      WHERE a.status = 'APPROVED'
        AND (a.no_show_processed IS NULL OR a.no_show_processed = FALSE)
        AND e.end_date IS NOT NULL
        AND TO_TIMESTAMP(e.end_date, 'YYYY-MM-DD')
              < NOW() - INTERVAL '30 minutes'
        AND NOT EXISTS (
          SELECT 1 FROM event_checkins c
          WHERE c.event_id = a.event_id
            AND c.org_id   = a.org_id
            AND c.volunteer_id = a.volunteer_id
        )
      LIMIT 200
    `);

    if (rows.length === 0) return;

    for (const row of rows) {
      // Fire the automation
      fireAutomation(pool, 'volunteer_no_show', {
        orgId:       row.org_id,
        volunteerId: row.volunteer_id,
        eventId:     row.event_id,
        shiftId:     row.shift_id,
        applicationId: row.id,
      }, 'system_scheduler').catch(() => {});
    }

    // Mark as processed to avoid repeat fires
    const ids = rows.map((r) => r.id);
    await client.query(
      `UPDATE applications SET no_show_processed = TRUE
       WHERE id = ANY($1::TEXT[])`,
      [ids],
    );

  } catch (err) {
    // Column may not exist yet — safe to ignore
    if (!err.message.includes('no_show_processed')) {
      console.error('[AutomationEngine] detectNoShows error:', err.message);
    }
  } finally {
    if (locked) {
      await client.query(`SELECT pg_advisory_unlock(hashtext('no_show_detection_sweep'))`).catch(() => {});
    }
    client.release();
  }
}

// ── Logging ───────────────────────────────────────────────────────────────────

async function logExecution(pool, {
  orgId, workflowId, workflowName, triggerType, triggerData,
  status, actionsResult, startedAt, errorMessage, triggeredBy,
}) {
  const completedAt  = new Date();
  const durationMs   = Date.now() - startedAt;
  try {
    await pool.query(
      `INSERT INTO automation_logs
         (org_id, workflow_id, workflow_name, trigger_type, trigger_data,
          status, actions_result, error_message, started_at, completed_at,
          duration_ms, triggered_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        orgId, workflowId, workflowName, triggerType,
        JSON.stringify(triggerData),
        status,
        JSON.stringify(actionsResult),
        errorMessage || null,
        new Date(startedAt).toISOString(),
        completedAt.toISOString(),
        durationMs,
        triggeredBy || 'system',
      ],
    );
  } catch (err) {
    console.error('[AutomationEngine] logExecution error:', err.message);
  }
}

// ── Sandbox / dry-run ─────────────────────────────────────────────────────────

/**
 * Simulate a workflow run without sending real notifications or mutating data.
 * Returns a structured preview of what would happen.
 *
 * @param {import('pg').Pool}  pool
 * @param {object}             workflow   full workflow definition (may be unsaved)
 * @param {string}             orgId
 * @param {object}             sampleData sample trigger payload
 * @returns {Promise<object>}
 */
async function sandboxRun(pool, workflow, orgId, sampleData) {
  const ctx  = await hydrateContext(pool, orgId, sampleData);
  const vars = buildVars(ctx);
  const pass = evaluateConditions(workflow.conditions, ctx);

  const preview = {
    conditionsPassed: pass,
    vars,
    actions: [],
  };

  if (!pass) {
    preview.skipped = true;
    preview.reason  = 'One or more conditions were not satisfied by the sample data';
    return preview;
  }

  for (const action of (workflow.actions || [])) {
    const { type, config = {} } = action;
    const actionPreview = { type, config: {}, wouldSend: false };

    switch (type) {
      case 'send_email':
        actionPreview.wouldSend = true;
        actionPreview.config = {
          to:      resolveRecipientEmail(config.to, config.custom_email, ctx.volunteer || {}, ctx.adminEmails),
          subject: interpolate(config.subject || '', vars),
          body:    interpolate(config.body    || '', vars),
        };
        break;

      case 'send_sms':
        actionPreview.wouldSend = true;
        actionPreview.config = {
          to:   resolveRecipientPhone(config.to, config.custom_phone, ctx.volunteer || {}),
          body: interpolate(config.body || '', vars),
        };
        break;

      case 'send_push':
        actionPreview.wouldSend = true;
        actionPreview.config = {
          title: interpolate(config.title || '', vars),
          body:  interpolate(config.body  || '', vars),
        };
        break;

      case 'notify_admin':
        actionPreview.wouldSend = true;
        actionPreview.config = {
          recipients: ctx.adminEmails,
          subject:    interpolate(config.subject || '', vars),
          message:    interpolate(config.message || '', vars),
        };
        break;

      case 'update_volunteer_status':
        actionPreview.config = { status: config.status };
        break;

      case 'update_volunteer_tags':
        actionPreview.config = { add: config.add, remove: config.remove };
        break;

      case 'trigger_workflow':
        actionPreview.config = { workflow_id: config.workflow_id };
        break;

      default:
        actionPreview.config = config;
    }

    preview.actions.push(actionPreview);
  }

  return preview;
}

module.exports = { fireAutomation, detectNoShows, sandboxRun, VALID_TRIGGERS };
