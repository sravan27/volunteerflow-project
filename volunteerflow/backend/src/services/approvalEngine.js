'use strict';
/**
 * Approval Workflow Engine
 *
 * State machine for multi-step approval workflows.
 *
 * States: pending → approved | rejected | cancelled | escalated
 *
 * Flow:
 *   1. createRequest() — creates approval_request + first step
 *   2. processDecision() — approves/rejects a step; advances to next or finalises
 *   3. processExpiredSteps() — called by a scheduler; escalates overdue steps
 */

const crypto = require('crypto');

/**
 * Creates a new approval request and seeds the first pending step.
 *
 * @param {object} pool - pg Pool
 * @param {object} opts
 * @param {string} opts.orgId
 * @param {string} opts.workflowId
 * @param {string} opts.resourceType - 'application' | 'hours' | 'waiver' | 'custom'
 * @param {string} opts.resourceId
 * @param {string} opts.submittedBy   - user/volunteer ID
 * @returns {Promise<object>} created approval_request row
 */
async function createRequest(pool, { orgId, workflowId, resourceType, resourceId, submittedBy }) {
  // Verify workflow exists and is active
  const { rows: wfRows } = await pool.query(
    `SELECT id FROM approval_workflows WHERE id = $1 AND org_id = $2 AND is_active = true`,
    [workflowId, orgId]
  );
  if (!wfRows.length) throw new Error('Workflow not found or inactive');

  // Load steps ordered by step_order
  const { rows: steps } = await pool.query(
    `SELECT * FROM approval_steps WHERE workflow_id = $1 ORDER BY step_order ASC`,
    [workflowId]
  );
  if (!steps.length) throw new Error('Workflow has no steps configured');

  const requestId = crypto.randomUUID();

  await pool.query(
    `INSERT INTO approval_requests
       (id, org_id, workflow_id, resource_type, resource_id, submitted_by, current_step, status)
     VALUES ($1,$2,$3,$4,$5,$6,0,'pending')`,
    [requestId, orgId, workflowId, resourceType, resourceId, submittedBy]
  );

  // Seed the first step
  await _seedStep(pool, requestId, steps[0], orgId);

  const { rows } = await pool.query('SELECT * FROM approval_requests WHERE id = $1', [requestId]);
  return rows[0];
}

/**
 * Records a decision (approve/reject) on the current pending step.
 * Advances to the next step or finalises the request.
 *
 * @param {object} pool
 * @param {object} opts
 * @param {string} opts.requestId
 * @param {string} opts.orgId
 * @param {string} opts.decidedBy    - user ID making the decision
 * @param {string} opts.decision     - 'approved' | 'rejected'
 * @param {string} [opts.note]       - optional decision note
 * @returns {Promise<object>} updated approval_request row
 */
async function processDecision(pool, { requestId, orgId, decidedBy, decision, note = '' }) {
  if (!['approved', 'rejected'].includes(decision)) {
    throw new Error('decision must be "approved" or "rejected"');
  }

  // Run the entire decision inside a transaction with a row-level lock on the
  // pending step. This prevents two simultaneous approvals from double-advancing.
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows: reqRows } = await client.query(
      `SELECT * FROM approval_requests WHERE id = $1 AND org_id = $2 FOR UPDATE`,
      [requestId, orgId]
    );
    if (!reqRows.length) throw new Error('Approval request not found');
    const request = reqRows[0];
    if (request.status !== 'pending') throw new Error(`Request is already ${request.status}`);

    // Lock the current pending step row to prevent concurrent decisions
    const { rows: stepRows } = await client.query(
      `SELECT ars.*, aps.step_order, aps.workflow_id
         FROM approval_request_steps ars
         JOIN approval_steps aps ON aps.id = ars.step_id
        WHERE ars.request_id = $1 AND ars.status = 'pending'
        ORDER BY ars.step_order ASC
        LIMIT 1
        FOR UPDATE OF ars`,
      [requestId]
    );
    if (!stepRows.length) throw new Error('No pending step found on this request');
    const currentStepRow = stepRows[0];

    // Mark this step as decided
    await client.query(
      `UPDATE approval_request_steps
          SET status = $1, decided_by = $2, decision_note = $3, decided_at = NOW()
        WHERE id = $4`,
      [decision, decidedBy, note, currentStepRow.id]
    );

    if (decision === 'rejected') {
      await client.query(
        `UPDATE approval_requests
            SET status = 'rejected', final_decision = 'rejected', final_note = $1, completed_at = NOW()
          WHERE id = $2`,
        [note, requestId]
      );
    } else {
      const { rows: nextSteps } = await client.query(
        `SELECT aps.* FROM approval_steps aps
          WHERE aps.workflow_id = $1 AND aps.step_order > $2
          ORDER BY aps.step_order ASC
          LIMIT 1`,
        [request.workflow_id, currentStepRow.step_order]
      );

      if (nextSteps.length === 0) {
        await client.query(
          `UPDATE approval_requests
              SET status = 'approved', final_decision = 'approved', final_note = $1,
                  current_step = $2, completed_at = NOW()
            WHERE id = $3`,
          [note, currentStepRow.step_order, requestId]
        );
      } else {
        const nextStep = nextSteps[0];
        await client.query(
          `UPDATE approval_requests SET current_step = $1 WHERE id = $2`,
          [nextStep.step_order, requestId]
        );
        await _seedStep(client, requestId, nextStep, orgId);
      }
    }

    await client.query('COMMIT');
    const { rows: updated } = await client.query('SELECT * FROM approval_requests WHERE id = $1', [requestId]);
    return updated[0];
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Escalates steps that have exceeded their SLA.
 * Should be called periodically (e.g., every 15 minutes via cron/setTimeout).
 *
 * @param {object} pool
 * @returns {Promise<number>} number of steps escalated
 */
async function processExpiredSteps(pool) {
  // Find pending steps past their due_at with an escalation target
  const { rows: expired } = await pool.query(
    `SELECT ars.id AS step_row_id, ars.request_id, aps.escalate_to_user_id, aps.sla_hours
       FROM approval_request_steps ars
       JOIN approval_steps aps ON aps.id = ars.step_id
      WHERE ars.status = 'pending'
        AND ars.due_at IS NOT NULL
        AND ars.due_at < NOW()
        AND ars.escalated_at IS NULL`
  );

  for (const row of expired) {
    await pool.query(
      `UPDATE approval_request_steps
          SET status = 'escalated', escalated_at = NOW(),
              assigned_to = COALESCE($1, assigned_to)
        WHERE id = $2`,
      [row.escalate_to_user_id || null, row.step_row_id]
    );
    await pool.query(
      `UPDATE approval_requests SET status = 'escalated' WHERE id = $1 AND status = 'pending'`,
      [row.request_id]
    );
  }

  return expired.length;
}

/**
 * Cancels an approval request (admin/submitter only).
 */
async function cancelRequest(pool, { requestId, orgId, cancelledBy, reason = '' }) {
  const { rows } = await pool.query(
    `UPDATE approval_requests
        SET status = 'cancelled', final_note = $1, completed_at = NOW()
      WHERE id = $2 AND org_id = $3 AND status IN ('pending','escalated')
      RETURNING *`,
    [reason, requestId, orgId]
  );
  if (!rows.length) throw new Error('Request not found or already completed');

  // Mark all pending steps as skipped
  await pool.query(
    `UPDATE approval_request_steps SET status = 'skipped'
      WHERE request_id = $1 AND status = 'pending'`,
    [requestId]
  );
  return rows[0];
}

// ── Internal helpers ──────────────────────────────────────────────────────────

async function _seedStep(pool, requestId, stepDef, orgId) {
  const stepRowId = crypto.randomUUID();
  const dueAt = stepDef.sla_hours
    ? new Date(Date.now() + stepDef.sla_hours * 60 * 60 * 1000)
    : null;

  // Determine assignee from step definition
  let assignedTo = null;
  if (stepDef.approver_type === 'user' && stepDef.approver_user_id) {
    assignedTo = stepDef.approver_user_id;
  }
  // role-based and any_admin assignment is resolved at decision time (not pre-assigned here)

  await pool.query(
    `INSERT INTO approval_request_steps
       (id, request_id, step_id, org_id, step_order, status, assigned_to, due_at)
     VALUES ($1,$2,$3,$4,$5,'pending',$6,$7)`,
    [stepRowId, requestId, stepDef.id, orgId, stepDef.step_order, assignedTo, dueAt]
  );
}

module.exports = { createRequest, processDecision, processExpiredSteps, cancelRequest };
