'use strict';
/**
 * Approval Workflows routes
 * Mounted at /api/approvals in index.js
 * All routes require authentication + appropriate plan gate.
 */

const express = require('express');
const crypto  = require('crypto');
const { createRequest, processDecision, cancelRequest } = require('../services/approvalEngine');

module.exports = function createApprovalsRouter({ pool, requireAuth, requirePlan, requireOrgContext }) {
  const router = express.Router();

  // All approval routes require at least Grow plan
  router.use(requireAuth, requireOrgContext, requirePlan('grow'));

  // ── Workflow Templates ────────────────────────────────────────────────────────

  // GET /api/approvals/workflows — list all workflows for org
  router.get('/workflows', async (req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT w.*, COUNT(s.id) AS step_count
           FROM approval_workflows w
           LEFT JOIN approval_steps s ON s.workflow_id = w.id
          WHERE w.org_id = $1
          GROUP BY w.id
          ORDER BY w.created_at DESC`,
        [req.orgId]
      );
      res.json({ success: true, workflows: rows });
    } catch (err) {
      console.error('GET /approvals/workflows:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch workflows' });
    }
  });

  // POST /api/approvals/workflows — create a workflow template
  router.post('/workflows', async (req, res) => {
    const { name, description = '', trigger_type = 'manual', steps = [] } = req.body;
    if (!name?.trim()) return res.status(400).json({ success: false, error: 'name is required' });

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const workflowId = crypto.randomUUID();
      await client.query(
        `INSERT INTO approval_workflows (id, org_id, name, description, trigger_type, created_by)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [workflowId, req.orgId, name.trim(), description, trigger_type, req.user.sub]
      );

      if (steps.length > 0) {
        // Batch-insert all steps in one query instead of one-per-step
        const stepValues = [];
        const stepParams = [];
        steps.forEach((s, i) => {
          const base = stepParams.length + 1;
          stepValues.push(`($${base},$${base+1},$${base+2},$${base+3},$${base+4},$${base+5},$${base+6},$${base+7},$${base+8},$${base+9},$${base+10},$${base+11},$${base+12},$${base+13})`);
          stepParams.push(
            crypto.randomUUID(), workflowId, req.orgId, i,
            s.name || `Step ${i + 1}`,
            s.approver_type || 'any_admin',
            s.approver_role_id || null,
            s.approver_user_id || null,
            s.sla_hours ?? 48,
            s.escalate_after_hours ?? 72,
            s.escalate_to_user_id || null,
            s.condition_field || null,
            s.condition_op || null,
            s.condition_value || null,
          );
        });
        await client.query(
          `INSERT INTO approval_steps
             (id, workflow_id, org_id, step_order, name, approver_type,
              approver_role_id, approver_user_id, sla_hours, escalate_after_hours,
              escalate_to_user_id, condition_field, condition_op, condition_value)
           VALUES ${stepValues.join(',')}`,
          stepParams
        );
      }

      await client.query('COMMIT');

      const { rows } = await pool.query(
        `SELECT w.*, COUNT(s.id) AS step_count
           FROM approval_workflows w
           LEFT JOIN approval_steps s ON s.workflow_id = w.id
          WHERE w.id = $1
          GROUP BY w.id`,
        [workflowId]
      );
      res.status(201).json({ success: true, workflow: rows[0] });
    } catch (err) {
      await client.query('ROLLBACK');
      console.error('POST /approvals/workflows:', err.message);
      res.status(500).json({ success: false, error: 'Failed to create workflow' });
    } finally {
      client.release();
    }
  });

  // GET /api/approvals/workflows/:id — get workflow with steps
  router.get('/workflows/:id', async (req, res) => {
    try {
      const { rows: wf } = await pool.query(
        `SELECT * FROM approval_workflows WHERE id = $1 AND org_id = $2`,
        [req.params.id, req.orgId]
      );
      if (!wf.length) return res.status(404).json({ success: false, error: 'Not found' });

      const { rows: steps } = await pool.query(
        `SELECT * FROM approval_steps WHERE workflow_id = $1 ORDER BY step_order ASC`,
        [req.params.id]
      );
      res.json({ success: true, workflow: { ...wf[0], steps } });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Failed to fetch workflow' });
    }
  });

  // PUT /api/approvals/workflows/:id — update workflow (name/description/active)
  router.put('/workflows/:id', async (req, res) => {
    const { name, description, trigger_type, is_active } = req.body;
    try {
      const sets = [];
      const vals = [];
      let idx = 1;
      if (name !== undefined)         { sets.push(`name = $${idx++}`);         vals.push(name); }
      if (description !== undefined)  { sets.push(`description = $${idx++}`);  vals.push(description); }
      if (trigger_type !== undefined) { sets.push(`trigger_type = $${idx++}`); vals.push(trigger_type); }
      if (is_active !== undefined)    { sets.push(`is_active = $${idx++}`);    vals.push(is_active); }
      if (!sets.length) return res.status(400).json({ success: false, error: 'Nothing to update' });
      sets.push(`updated_at = NOW()`);

      const { rows } = await pool.query(
        `UPDATE approval_workflows SET ${sets.join(', ')}
          WHERE id = $${idx} AND org_id = $${idx + 1} RETURNING *`,
        [...vals, req.params.id, req.orgId]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Not found' });
      res.json({ success: true, workflow: rows[0] });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Failed to update workflow' });
    }
  });

  // DELETE /api/approvals/workflows/:id
  router.delete('/workflows/:id', async (req, res) => {
    try {
      const { rows } = await pool.query(
        `DELETE FROM approval_workflows WHERE id = $1 AND org_id = $2 RETURNING id`,
        [req.params.id, req.orgId]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Not found' });
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Failed to delete workflow' });
    }
  });

  // ── Approval Requests ─────────────────────────────────────────────────────────

  // GET /api/approvals/requests — list requests for org
  router.get('/requests', async (req, res) => {
    const { status, resource_type, limit = 50, offset = 0 } = req.query;
    try {
      const conditions = ['r.org_id = $1'];
      const vals = [req.orgId];
      let idx = 2;
      if (status)        { conditions.push(`r.status = $${idx++}`);        vals.push(status); }
      if (resource_type) { conditions.push(`r.resource_type = $${idx++}`); vals.push(resource_type); }
      vals.push(parseInt(limit, 10) || 50);
      vals.push(parseInt(offset, 10) || 0);

      const { rows } = await pool.query(
        `SELECT r.*, w.name AS workflow_name
           FROM approval_requests r
           JOIN approval_workflows w ON w.id = r.workflow_id
          WHERE ${conditions.join(' AND ')}
          ORDER BY r.created_at DESC
          LIMIT $${idx} OFFSET $${idx + 1}`,
        vals
      );
      res.json({ success: true, requests: rows });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Failed to fetch requests' });
    }
  });

  // POST /api/approvals/requests — submit a new approval request
  router.post('/requests', async (req, res) => {
    const { workflow_id, resource_type, resource_id } = req.body;
    if (!workflow_id || !resource_type || !resource_id) {
      return res.status(400).json({ success: false, error: 'workflow_id, resource_type, resource_id required' });
    }
    try {
      const request = await createRequest(pool, {
        orgId: req.orgId,
        workflowId: workflow_id,
        resourceType: resource_type,
        resourceId: resource_id,
        submittedBy: req.user.sub,
      });
      res.status(201).json({ success: true, request });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  // GET /api/approvals/requests/:id — get request with steps
  router.get('/requests/:id', async (req, res) => {
    try {
      const { rows: reqRows } = await pool.query(
        `SELECT r.*, w.name AS workflow_name
           FROM approval_requests r
           JOIN approval_workflows w ON w.id = r.workflow_id
          WHERE r.id = $1 AND r.org_id = $2`,
        [req.params.id, req.orgId]
      );
      if (!reqRows.length) return res.status(404).json({ success: false, error: 'Not found' });

      const { rows: steps } = await pool.query(
        `SELECT ars.*, aps.name AS step_name, aps.approver_type, aps.sla_hours
           FROM approval_request_steps ars
           JOIN approval_steps aps ON aps.id = ars.step_id
          WHERE ars.request_id = $1
          ORDER BY ars.step_order ASC`,
        [req.params.id]
      );
      res.json({ success: true, request: { ...reqRows[0], steps } });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Failed to fetch request' });
    }
  });

  // POST /api/approvals/requests/:id/decide — approve or reject
  router.post('/requests/:id/decide', async (req, res) => {
    const { decision, note } = req.body;
    if (!['approved', 'rejected'].includes(decision)) {
      return res.status(400).json({ success: false, error: 'decision must be "approved" or "rejected"' });
    }
    try {
      const request = await processDecision(pool, {
        requestId: req.params.id,
        orgId: req.orgId,
        decidedBy: req.user.sub,
        decision,
        note: note || '',
      });
      res.json({ success: true, request });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  // POST /api/approvals/requests/:id/cancel
  router.post('/requests/:id/cancel', async (req, res) => {
    try {
      const request = await cancelRequest(pool, {
        requestId: req.params.id,
        orgId: req.orgId,
        cancelledBy: req.user.sub,
        reason: req.body.reason || '',
      });
      res.json({ success: true, request });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  return router;
};
