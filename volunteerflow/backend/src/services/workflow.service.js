/**
 * Workflow Automation Engine.
 * Uses BullMQ + Redis for durable, retryable job execution.
 * Falls back to synchronous execution if Redis is unavailable (dev mode).
 */
const { pool } = require('../db');

// ─── Action registry ──────────────────────────────────────────────────────────

const ACTION_HANDLERS = {
  async send_email({ orgId, config, triggerData }) {
    const { templateType = 'reminder', tone = 'professional', recipientField = 'volunteer_id' } = config;
    const volunteerId = triggerData[recipientField];
    if (!volunteerId) throw new Error('No volunteer_id in trigger data');

    const { rows: [vol] } = await pool.query(
      'SELECT first_name, last_name, email FROM volunteers WHERE id=$1 AND org_id=$2',
      [volunteerId, orgId],
    );
    if (!vol) throw new Error(`Volunteer ${volunteerId} not found`);

    const { MESSAGE_SYSTEM_PROMPT, buildMessagePrompt } = require('./prompts');
    const aiService = require('./ai.service');
    const { text } = await aiService.complete({
      orgId, feature: 'messaging',
      system: MESSAGE_SYSTEM_PROMPT,
      prompt: buildMessagePrompt({
        type: templateType, tone, channel: 'email',
        variables: {
          volunteer_name: vol.first_name,
          org_name: triggerData.org_name || 'Your Organization',
          ...triggerData,
        },
      }),
      maxTokens: 512,
    });

    const lines   = text.split('\n');
    const subject = (lines.find(l => l.startsWith('SUBJECT:')) || '').replace('SUBJECT:', '').trim() || 'Message from your organization';
    const bodyIdx = lines.findIndex(l => l.startsWith('BODY:'));
    const body    = bodyIdx >= 0 ? lines.slice(bodyIdx + 1).join('\n').trim() : text;

    const { resend } = require('../mailer');
    await resend.emails.send({
      from:    `${triggerData.org_name || 'VolunteerFlow'} <no-reply@volunteerflow.us>`,
      to:      vol.email,
      subject,
      text:    body,
    });
    return { sent_to: vol.email };
  },

  async send_sms({ orgId, config, triggerData }) {
    const volunteerId = triggerData.volunteer_id;
    const { rows: [vol] } = await pool.query(
      'SELECT phone, first_name FROM volunteers WHERE id=$1 AND org_id=$2',
      [volunteerId, orgId],
    );
    if (!vol?.phone) return { skipped: 'no_phone' };

    const message = (config.message || 'Hi {{name}}, you have a message from your organization.')
      .replace('{{name}}', vol.first_name);

    const twilio = require('twilio')(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
    await twilio.messages.create({ to: vol.phone, from: process.env.TWILIO_FROM, body: message });
    return { sent_to: vol.phone };
  },

  async assign_badge({ orgId, config, triggerData }) {
    const { badge_id } = config;
    const volunteerId = triggerData.volunteer_id;
    await pool.query(
      `INSERT INTO volunteer_badges (volunteer_id, badge_id, org_id, awarded_at)
       VALUES ($1,$2,$3,NOW()) ON CONFLICT DO NOTHING`,
      [volunteerId, badge_id, orgId],
    );
    return { badge_id, awarded_to: volunteerId };
  },

  async update_volunteer_field({ orgId, config, triggerData }) {
    const SAFE_FIELDS = new Set(['status', 'notes', 'custom_field_1', 'custom_field_2']);
    const { field, value } = config;
    if (!SAFE_FIELDS.has(field)) throw new Error(`Field '${field}' cannot be updated via workflow`);
    await pool.query(
      `UPDATE volunteers SET ${field}=$1, updated_at=NOW() WHERE id=$2 AND org_id=$3`,
      [value, triggerData.volunteer_id, orgId],
    );
    return { updated: field, value };
  },

  async enroll_in_training({ orgId, config, triggerData }) {
    const { training_id } = config;
    await pool.query(
      `INSERT INTO training_enrollments (volunteer_id, training_id, org_id, enrolled_at)
       VALUES ($1,$2,$3,NOW()) ON CONFLICT DO NOTHING`,
      [triggerData.volunteer_id, training_id, orgId],
    );
    return { enrolled_in: training_id };
  },
};

// ─── Condition evaluator ──────────────────────────────────────────────────────

function evalCondition(condition, triggerData) {
  if (!condition) return true;
  const { field, op, value } = condition;
  const actual = triggerData[field];
  switch (op) {
    case 'eq':       return actual === value;
    case 'neq':      return actual !== value;
    case 'gt':       return Number(actual) > Number(value);
    case 'lt':       return Number(actual) < Number(value);
    case 'contains': return String(actual).includes(String(value));
    case 'exists':   return actual !== undefined && actual !== null;
    default:         return true;
  }
}

// ─── Core execution ───────────────────────────────────────────────────────────

async function executeWorkflow({ runId, workflowId, orgId, triggerData }) {
  await pool.query(
    `UPDATE workflow_runs SET status='running', started_at=NOW() WHERE id=$1`, [runId],
  );

  const { rows: actions } = await pool.query(
    `SELECT * FROM workflow_actions WHERE workflow_id=$1 ORDER BY position`, [workflowId],
  );

  const actionsLog = [];
  for (const action of actions) {
    if (!evalCondition(action.condition, triggerData)) {
      actionsLog.push({ action_id: action.id, action_type: action.action_type, skipped: true });
      continue;
    }

    const handler = ACTION_HANDLERS[action.action_type];
    if (!handler) {
      actionsLog.push({ action_id: action.id, action_type: action.action_type, success: false, error: 'Unknown action type' });
      continue;
    }

    try {
      const result = await handler({ orgId, config: action.config, triggerData });
      actionsLog.push({ action_id: action.id, action_type: action.action_type, success: true, result });
    } catch (err) {
      actionsLog.push({ action_id: action.id, action_type: action.action_type, success: false, error: err.message });
      // non-blocking — continue to next action
    }
  }

  await pool.query(
    `UPDATE workflow_runs SET status='completed', completed_at=NOW(), actions_log=$1 WHERE id=$2`,
    [JSON.stringify(actionsLog), runId],
  );

  return actionsLog;
}

// ─── Queue setup (BullMQ optional) ───────────────────────────────────────────

let workflowQueue = null;

function initQueue() {
  if (!process.env.REDIS_URL) return;
  try {
    const { Queue, Worker } = require('bullmq');
    const Redis = require('ioredis');
    const connection = new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: null });

    workflowQueue = new Queue('workflows', { connection });

    new Worker('workflows', async (job) => {
      await executeWorkflow(job.data);
    }, {
      connection,
      concurrency: 10,
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: { count: 500 },
        removeOnFail:     { count: 200 },
      },
    });
  } catch (err) {
    console.warn('[workflow] BullMQ init failed, using synchronous fallback:', err.message);
  }
}

initQueue();

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Fire a named trigger event for an org.
 * Looks up all matching active workflows and enqueues/executes them.
 */
async function fireTrigger(orgId, eventName, triggerData = {}) {
  const { rows: workflows } = await pool.query(
    `SELECT id FROM workflows
     WHERE org_id=$1 AND is_active=true
       AND trigger_type='event'
       AND trigger_config->>'event' = $2`,
    [orgId, eventName],
  );

  for (const wf of workflows) {
    const { rows: [run] } = await pool.query(
      `INSERT INTO workflow_runs (workflow_id,org_id,trigger_event,trigger_data,status)
       VALUES ($1,$2,$3,$4,'pending') RETURNING id`,
      [wf.id, orgId, eventName, JSON.stringify(triggerData)],
    );

    if (workflowQueue) {
      await workflowQueue.add('execute', {
        runId: run.id, workflowId: wf.id, orgId, triggerData,
      });
    } else {
      // Synchronous fallback (no Redis)
      executeWorkflow({ runId: run.id, workflowId: wf.id, orgId, triggerData }).catch(err => {
        pool.query(
          `UPDATE workflow_runs SET status='failed', error=$1 WHERE id=$2`,
          [err.message, run.id],
        ).catch(() => {});
      });
    }
  }
}

const TRIGGER_EVENTS = [
  'volunteer.approved', 'volunteer.rejected', 'volunteer.created',
  'training.completed', 'training.failed',
  'background_check.passed', 'background_check.failed',
  'hours.milestone',
  'event.signup', 'event.cancelled', 'shift.no_show',
  'badge.awarded',
  'form.submitted',
];

const ACTION_TYPES = Object.keys(ACTION_HANDLERS);

module.exports = { fireTrigger, TRIGGER_EVENTS, ACTION_TYPES };
