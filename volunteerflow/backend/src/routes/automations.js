/**
 * Automation Workflow Routes
 *
 * Mounted at /api/automations by index.js:
 *   app.use('/api/automations', createAutomationsRouter({ pool, requireAuth, requirePlan }))
 *
 * All routes require a valid admin/owner JWT (requireAuth) and the 'grow' plan.
 */

'use strict';

const { Router }              = require('express');
const crypto                  = require('crypto');
const { sandboxRun, VALID_TRIGGERS } = require('../services/automationEngine');
const { getTemplates, getTemplate, templateToWorkflow } = require('../services/automationTemplates');

const VALID_ACTION_TYPES = new Set([
  'send_email', 'send_sms', 'send_push', 'notify_admin',
  'update_volunteer_status', 'update_volunteer_tags',
  'trigger_workflow', 'log_note',
]);

const VALID_CONDITION_TYPES = new Set([
  'volunteer_status', 'volunteer_tags', 'event_category', 'event_location',
  'event_program', 'event_tags', 'signup_status', 'hours_gte', 'hours_lte',
]);

// ── Helpers ───────────────────────────────────────────────────────────────────

function validateWorkflowBody(body) {
  const errors = [];
  const { name, triggerType, conditions, actions } = body;

  if (!name || typeof name !== 'string' || !name.trim())
    errors.push('name is required');

  if (!triggerType || !VALID_TRIGGERS.has(triggerType))
    errors.push(`triggerType must be one of: ${[...VALID_TRIGGERS].join(', ')}`);

  if (conditions !== undefined) {
    if (!Array.isArray(conditions)) errors.push('conditions must be an array');
    else {
      conditions.forEach((c, i) => {
        if (!c.type || !VALID_CONDITION_TYPES.has(c.type))
          errors.push(`conditions[${i}].type is invalid`);
      });
    }
  }

  if (actions !== undefined) {
    if (!Array.isArray(actions)) errors.push('actions must be an array');
    else {
      actions.forEach((a, i) => {
        if (!a.type || !VALID_ACTION_TYPES.has(a.type))
          errors.push(`actions[${i}].type is invalid: "${a.type}"`);
        if (!a.config || typeof a.config !== 'object')
          errors.push(`actions[${i}].config must be an object`);
      });
    }
  }

  return errors;
}

function mapWorkflow(row) {
  return {
    id:             row.id,
    orgId:          row.org_id,
    name:           row.name,
    description:    row.description,
    isActive:       row.is_active,
    triggerType:    row.trigger_type,
    triggerConfig:  row.trigger_config,
    conditions:     row.conditions,
    actions:        row.actions,
    executionCount: row.execution_count,
    lastExecutedAt: row.last_executed_at,
    createdBy:      row.created_by,
    createdAt:      row.created_at,
    updatedAt:      row.updated_at,
  };
}

function mapLog(row) {
  return {
    id:            row.id,
    orgId:         row.org_id,
    workflowId:    row.workflow_id,
    workflowName:  row.workflow_name,
    triggerType:   row.trigger_type,
    triggerData:   row.trigger_data,
    status:        row.status,
    actionsResult: row.actions_result,
    errorMessage:  row.error_message,
    startedAt:     row.started_at,
    completedAt:   row.completed_at,
    durationMs:    row.duration_ms,
    triggeredBy:   row.triggered_by,
  };
}

// ── Router factory ────────────────────────────────────────────────────────────

function createAutomationsRouter({ pool, requireAuth, requirePlan, requireOrgContext }) {
  const router = Router();

  // All plans can access automations (with usage limits enforced per plan)
  const guard = [requireAuth, requireOrgContext, requirePlan('discover')];

  // ── Templates ─────────────────────────────────────────────────────────────

  // GET /api/automations/templates
  router.get('/templates', requireAuth, (req, res) => {
    res.json({ success: true, data: getTemplates() });
  });

  // POST /api/automations/templates/:templateId/use
  // Creates a new workflow from a template
  router.post('/templates/:templateId/use', ...guard, async (req, res) => {
    const tpl = getTemplate(req.params.templateId);
    if (!tpl) return res.status(404).json({ success: false, error: 'Template not found' });

    const def = templateToWorkflow(tpl, req.orgId, req.user.sub);
    const id  = crypto.randomUUID();
    try {
      await pool.query(
        `INSERT INTO automation_workflows
           (id, org_id, name, description, trigger_type, trigger_config,
            conditions, actions, is_active, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          id, def.orgId, def.name, def.description, def.triggerType,
          JSON.stringify(def.triggerConfig),
          JSON.stringify(def.conditions),
          JSON.stringify(def.actions),
          def.isActive,
          def.createdBy,
        ],
      );
      const { rows } = await pool.query(
        'SELECT * FROM automation_workflows WHERE id = $1', [id],
      );
      res.status(201).json({ success: true, data: mapWorkflow(rows[0]) });
    } catch (err) {
      console.error('POST /automations/templates/:id/use error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to create workflow from template' });
    }
  });

  // ── Workflow CRUD ─────────────────────────────────────────────────────────

  // GET /api/automations — list all workflows for the org
  router.get('/', ...guard, async (req, res) => {
    try {
      const { active, trigger, limit = 100, offset = 0 } = req.query;
      let query = 'SELECT * FROM automation_workflows WHERE org_id = $1';
      const params = [req.orgId];
      let idx = 2;

      if (active !== undefined) {
        query += ` AND is_active = $${idx++}`;
        params.push(active === 'true');
      }
      if (trigger) {
        query += ` AND trigger_type = $${idx++}`;
        params.push(trigger);
      }
      query += ` ORDER BY created_at DESC LIMIT $${idx++} OFFSET $${idx}`;
      params.push(Number(limit), Number(offset));

      const { rows } = await pool.query(query, params);
      res.json({ success: true, data: rows.map(mapWorkflow) });
    } catch (err) {
      console.error('GET /automations error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch workflows' });
    }
  });

  // POST /api/automations — create workflow (enforces per-plan workflow count limit)
  router.post('/', ...guard, async (req, res) => {
    const {
      name, description, triggerType, triggerConfig = {},
      conditions = [], actions = [], isActive = true,
    } = req.body;

    const errors = validateWorkflowBody(req.body);
    if (errors.length) return res.status(400).json({ success: false, error: errors[0], errors });

    // Enforce workflow count limit per plan
    try {
      const { rows: planRows } = await pool.query('SELECT plan FROM users WHERE id = $1', [req.user.sub]);
      const plan = planRows[0]?.plan ?? 'discover';
      const WORKFLOW_LIMITS = { discover: 2, grow: 25, enterprise: Infinity };
      const limit = WORKFLOW_LIMITS[plan] ?? 2;
      if (isFinite(limit)) {
        const { rows: countRows } = await pool.query(
          'SELECT COUNT(*) FROM automation_workflows WHERE org_id = $1',
          [req.orgId],
        );
        if (Number(countRows[0].count) >= limit) {
          return res.status(403).json({
            success: false,
            error: `Your ${plan} plan allows up to ${limit} workflows. Delete one or upgrade to create more.`,
            code: 'WORKFLOW_LIMIT_REACHED',
          });
        }
      }
    } catch (err) {
      console.error('Workflow limit check failed:', err.message);
    }

    // Ensure each action/condition has an id
    const stampedConditions = conditions.map((c) => ({ ...c, id: c.id || crypto.randomUUID() }));
    const stampedActions    = actions.map((a, i) => ({
      ...a, id: a.id || crypto.randomUUID(), order: a.order ?? i + 1,
    }));

    try {
      const id = crypto.randomUUID();
      await pool.query(
        `INSERT INTO automation_workflows
           (id, org_id, name, description, trigger_type, trigger_config,
            conditions, actions, is_active, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          id, req.orgId, name.trim(), description?.trim() || null,
          triggerType, JSON.stringify(triggerConfig),
          JSON.stringify(stampedConditions),
          JSON.stringify(stampedActions),
          Boolean(isActive), req.user.sub,
        ],
      );
      const { rows } = await pool.query('SELECT * FROM automation_workflows WHERE id = $1', [id]);
      res.status(201).json({ success: true, data: mapWorkflow(rows[0]) });
    } catch (err) {
      console.error('POST /automations error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to create workflow' });
    }
  });

  // GET /api/automations/:id
  router.get('/:id', ...guard, async (req, res) => {
    try {
      const { rows } = await pool.query(
        'SELECT * FROM automation_workflows WHERE id = $1 AND org_id = $2',
        [req.params.id, req.orgId],
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Workflow not found' });
      res.json({ success: true, data: mapWorkflow(rows[0]) });
    } catch (err) {
      console.error('GET /automations/:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch workflow' });
    }
  });

  // PUT /api/automations/:id
  router.put('/:id', ...guard, async (req, res) => {
    const {
      name, description, triggerType, triggerConfig,
      conditions, actions, isActive,
    } = req.body;

    const errors = validateWorkflowBody(req.body);
    if (errors.length) return res.status(400).json({ success: false, error: errors[0], errors });

    const stampedConditions = (conditions || []).map((c) => ({ ...c, id: c.id || crypto.randomUUID() }));
    const stampedActions    = (actions    || []).map((a, i) => ({
      ...a, id: a.id || crypto.randomUUID(), order: a.order ?? i + 1,
    }));

    try {
      const { rows, rowCount } = await pool.query(
        `UPDATE automation_workflows
         SET name           = $1,
             description    = $2,
             trigger_type   = $3,
             trigger_config = $4,
             conditions     = $5,
             actions        = $6,
             is_active      = $7,
             updated_at     = NOW()
         WHERE id = $8 AND org_id = $9
         RETURNING *`,
        [
          name.trim(), description?.trim() || null,
          triggerType, JSON.stringify(triggerConfig || {}),
          JSON.stringify(stampedConditions),
          JSON.stringify(stampedActions),
          isActive !== undefined ? Boolean(isActive) : true,
          req.params.id, req.orgId,
        ],
      );
      if (!rowCount) return res.status(404).json({ success: false, error: 'Workflow not found' });
      res.json({ success: true, data: mapWorkflow(rows[0]) });
    } catch (err) {
      console.error('PUT /automations/:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to update workflow' });
    }
  });

  // PATCH /api/automations/:id/toggle — quick active toggle
  router.patch('/:id/toggle', ...guard, async (req, res) => {
    try {
      const { rows, rowCount } = await pool.query(
        `UPDATE automation_workflows
         SET is_active = NOT is_active, updated_at = NOW()
         WHERE id = $1 AND org_id = $2
         RETURNING id, is_active`,
        [req.params.id, req.orgId],
      );
      if (!rowCount) return res.status(404).json({ success: false, error: 'Workflow not found' });
      res.json({ success: true, data: { id: rows[0].id, isActive: rows[0].is_active } });
    } catch (err) {
      console.error('PATCH /automations/:id/toggle error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to toggle workflow' });
    }
  });

  // DELETE /api/automations/:id
  router.delete('/:id', ...guard, async (req, res) => {
    try {
      const { rowCount } = await pool.query(
        'DELETE FROM automation_workflows WHERE id = $1 AND org_id = $2',
        [req.params.id, req.orgId],
      );
      if (!rowCount) return res.status(404).json({ success: false, error: 'Workflow not found' });
      res.json({ success: true });
    } catch (err) {
      console.error('DELETE /automations/:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to delete workflow' });
    }
  });

  // ── Execution Logs ────────────────────────────────────────────────────────

  // GET /api/automations/logs — all logs for the org
  router.get('/logs/all', ...guard, async (req, res) => {
    try {
      const {
        workflowId, status, triggerType,
        startDate, endDate,
        limit = 50, offset = 0,
      } = req.query;

      let query  = 'SELECT * FROM automation_logs WHERE org_id = $1';
      const params = [req.orgId];
      let idx = 2;

      if (workflowId) { query += ` AND workflow_id = $${idx++}`;  params.push(workflowId); }
      if (status)     { query += ` AND status = $${idx++}`;        params.push(status); }
      if (triggerType){ query += ` AND trigger_type = $${idx++}`;  params.push(triggerType); }
      if (startDate)  { query += ` AND started_at >= $${idx++}`;   params.push(startDate); }
      if (endDate)    { query += ` AND started_at <= $${idx++}`;   params.push(endDate); }

      query += ` ORDER BY started_at DESC LIMIT $${idx++} OFFSET $${idx}`;
      params.push(Number(limit), Number(offset));

      const { rows } = await pool.query(query, params);

      // Count for pagination
      let countQuery  = 'SELECT COUNT(*) FROM automation_logs WHERE org_id = $1';
      const countParams = [req.orgId];
      let cidx = 2;
      if (workflowId)  { countQuery += ` AND workflow_id = $${cidx++}`;  countParams.push(workflowId); }
      if (status)      { countQuery += ` AND status = $${cidx++}`;        countParams.push(status); }
      if (triggerType) { countQuery += ` AND trigger_type = $${cidx++}`;  countParams.push(triggerType); }
      if (startDate)   { countQuery += ` AND started_at >= $${cidx++}`;   countParams.push(startDate); }
      if (endDate)     { countQuery += ` AND started_at <= $${cidx++}`;   countParams.push(endDate); }

      const { rows: countRows } = await pool.query(countQuery, countParams);

      res.json({
        success: true,
        data:    rows.map(mapLog),
        total:   parseInt(countRows[0].count, 10),
      });
    } catch (err) {
      console.error('GET /automations/logs/all error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch logs' });
    }
  });

  // GET /api/automations/:id/logs — logs for a specific workflow
  router.get('/:id/logs', ...guard, async (req, res) => {
    try {
      const { limit = 50, offset = 0 } = req.query;
      const { rows } = await pool.query(
        `SELECT * FROM automation_logs
         WHERE workflow_id = $1 AND org_id = $2
         ORDER BY started_at DESC LIMIT $3 OFFSET $4`,
        [req.params.id, req.orgId, Number(limit), Number(offset)],
      );
      const { rows: countRows } = await pool.query(
        'SELECT COUNT(*) FROM automation_logs WHERE workflow_id = $1 AND org_id = $2',
        [req.params.id, req.orgId],
      );
      res.json({
        success: true,
        data:    rows.map(mapLog),
        total:   parseInt(countRows[0].count, 10),
      });
    } catch (err) {
      console.error('GET /automations/:id/logs error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch workflow logs' });
    }
  });

  // ── Sandbox / test run ────────────────────────────────────────────────────

  // POST /api/automations/:id/sandbox — simulate a workflow run
  router.post('/:id/sandbox', ...guard, async (req, res) => {
    try {
      const { rows } = await pool.query(
        'SELECT * FROM automation_workflows WHERE id = $1 AND org_id = $2',
        [req.params.id, req.orgId],
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Workflow not found' });

      const workflow   = mapWorkflow(rows[0]);
      const sampleData = req.body.sampleData || {};
      sampleData.orgId = req.orgId; // always use the real orgId

      const preview = await sandboxRun(pool, workflow, req.orgId, sampleData);
      res.json({ success: true, data: preview });
    } catch (err) {
      console.error('POST /automations/:id/sandbox error:', err.message);
      res.status(500).json({ success: false, error: 'Sandbox run failed: ' + err.message });
    }
  });

  // POST /api/automations/sandbox — sandbox for unsaved workflow
  router.post('/sandbox/preview', ...guard, async (req, res) => {
    try {
      const { workflow, sampleData = {} } = req.body;
      if (!workflow) return res.status(400).json({ success: false, error: 'workflow is required' });
      sampleData.orgId = req.orgId;

      const preview = await sandboxRun(pool, workflow, req.orgId, sampleData);
      res.json({ success: true, data: preview });
    } catch (err) {
      console.error('POST /automations/sandbox/preview error:', err.message);
      res.status(500).json({ success: false, error: 'Sandbox run failed: ' + err.message });
    }
  });

  // ── Stats ─────────────────────────────────────────────────────────────────

  // GET /api/automations/stats
  router.get('/stats/summary', ...guard, async (req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT
           COUNT(*) FILTER (WHERE is_active = TRUE)  AS active_count,
           COUNT(*) FILTER (WHERE is_active = FALSE) AS inactive_count,
           COUNT(*)                                   AS total_count,
           COALESCE(SUM(execution_count), 0)          AS total_executions
         FROM automation_workflows
         WHERE org_id = $1`,
        [req.orgId],
      );

      const { rows: logStats } = await pool.query(
        `SELECT
           COUNT(*) FILTER (WHERE status = 'success') AS success_count,
           COUNT(*) FILTER (WHERE status = 'failed')  AS failed_count,
           COUNT(*) FILTER (WHERE status = 'partial') AS partial_count,
           COUNT(*) FILTER (WHERE status = 'skipped') AS skipped_count,
           COUNT(*)                                    AS total_logs,
           AVG(duration_ms)::INTEGER                   AS avg_duration_ms
         FROM automation_logs
         WHERE org_id = $1
           AND started_at > NOW() - INTERVAL '30 days'`,
        [req.orgId],
      );

      res.json({ success: true, data: { workflows: rows[0], last30Days: logStats[0] } });
    } catch (err) {
      console.error('GET /automations/stats/summary error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch stats' });
    }
  });

  return router;
}

module.exports = { createAutomationsRouter };
