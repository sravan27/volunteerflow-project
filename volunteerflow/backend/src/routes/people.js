'use strict';
/**
 * People routes: members, employees, people groups, and group members.
 * Mounted at /api in index.js.
 */
const express = require('express');
const { generateId, logAudit: _logAudit } = require('../helpers');

module.exports = function createPeopleRouter({ pool, requireAuth, requirePlan, writeLimiter, logAudit: indexLogAudit }) {
  const router = express.Router();
  const logAudit = indexLogAudit || ((opts) => _logAudit(pool, opts));

  function slugify(str) {
    return str.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'group';
  }

  function mapGroup(r) {
    return {
      id: r.id,
      name: r.name,
      slug: r.slug,
      color: r.color,
      createdAt: r.created_at,
      applicationTemplateId: r.application_template_id ?? null,
    };
  }

  function mapGroupMember(r) {
    return { id: r.id, groupId: r.group_id, name: r.name, email: r.email, phone: r.phone, status: r.status, notes: r.notes, joinedAt: r.joined_at };
  }

  // GET /api/members
  router.get('/members', requireAuth, async (req, res) => {
    try {
      const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 500);
      const { rows } = await pool.query(
        `SELECT * FROM members WHERE org_id = $1 AND status != 'inactive' ORDER BY name ASC LIMIT $2`, [req.orgId, limit]
      );
      res.json({ success: true, data: rows.map(r => ({ id: r.id, name: r.name, email: r.email, membershipType: r.membership_type, status: r.status })) });
    } catch (err) {
      console.error('GET /api/members error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch members' });
    }
  });

  // GET /api/employees
  router.get('/employees', requireAuth, async (req, res) => {
    try {
      const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 500);
      const { rows } = await pool.query(
        `SELECT * FROM employees WHERE org_id = $1 ORDER BY name ASC LIMIT $2`, [req.orgId, limit]
      );
      res.json({ success: true, data: rows.map(r => ({ id: r.id, name: r.name, email: r.email, department: r.department, title: r.title, status: r.status })) });
    } catch (err) {
      console.error('GET /api/employees error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch employees' });
    }
  });

  // POST /api/employees
  router.post('/employees', requireAuth, writeLimiter, async (req, res) => {
    try {
      const { name, email, phone = '', department = '', title = '', status = 'active' } = req.body;
      if (!name?.trim()) return res.status(400).json({ success: false, error: 'Name is required' });
      const id = `emp_${require('crypto').randomUUID()}`;
      const { rows } = await pool.query(
        `INSERT INTO employees (id, org_id, name, email, phone, department, title, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
        [id, req.orgId, name.trim(), (email || '').trim(), phone.trim(), department.trim(), title.trim(), status]
      );
      const r = rows[0];
      logAudit({ req, category: 'employees', verb: 'created', resource: r.name });
      res.status(201).json({ success: true, data: { id: r.id, name: r.name, email: r.email, department: r.department, title: r.title, status: r.status } });
    } catch (err) {
      console.error('POST /api/employees error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to create employee' });
    }
  });

  // GET /api/people/groups
  router.get('/people/groups', requireAuth, requirePlan('grow'), async (req, res) => {
    try {
      const { rows } = await pool.query('SELECT * FROM people_groups WHERE org_id = $1 ORDER BY name ASC', [req.orgId]);
      res.json({ success: true, data: rows.map(mapGroup) });
    } catch (err) {
      console.error('GET /api/people/groups error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch groups' });
    }
  });

  // POST /api/people/groups
  router.post('/people/groups', requireAuth, requirePlan('grow'), writeLimiter, async (req, res) => {
    try {
      const { name, color, applicationTemplateId } = req.body;
      if (!name || typeof name !== 'string' || !name.trim()) {
        return res.status(400).json({ success: false, error: 'name is required' });
      }
      const id = generateId();
      const baseSlug = slugify(name.trim());
      let slug = baseSlug;
      let attempt = 1;
      // eslint-disable-next-line no-constant-condition
      while (true) {
        const check = await pool.query('SELECT id FROM people_groups WHERE org_id = $1 AND slug = $2', [req.orgId, slug]);
        if (!check.rows.length) break;
        slug = `${baseSlug}-${attempt++}`;
      }
      const templateId = typeof applicationTemplateId === 'string' && applicationTemplateId ? applicationTemplateId : null;
      const { rows } = await pool.query(
        'INSERT INTO people_groups (id, org_id, name, slug, color, application_template_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
        [id, req.orgId, name.trim().slice(0, 100), slug, typeof color === 'string' ? color.slice(0, 20) : '#6366f1', templateId]
      );
      logAudit({ req, category: 'settings', verb: 'created', resource: 'People Group', detail: rows[0].name });
      res.status(201).json({ success: true, data: mapGroup(rows[0]) });
    } catch (err) {
      console.error('POST /api/people/groups error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to create group' });
    }
  });

  // PUT /api/people/groups/:id
  router.put('/people/groups/:id', requireAuth, requirePlan('grow'), writeLimiter, async (req, res) => {
    try {
      const { name, color, applicationTemplateId } = req.body;
      const templateId = applicationTemplateId === undefined ? undefined
        : (typeof applicationTemplateId === 'string' && applicationTemplateId ? applicationTemplateId : null);
      let query, params;
      if (templateId !== undefined) {
        query = 'UPDATE people_groups SET name=$1, color=$2, application_template_id=$3 WHERE id=$4 AND org_id=$5 RETURNING *';
        params = [typeof name === 'string' ? name.trim().slice(0, 100) : '', typeof color === 'string' ? color.slice(0, 20) : '#6366f1', templateId, req.params.id, req.orgId];
      } else {
        query = 'UPDATE people_groups SET name=$1, color=$2 WHERE id=$3 AND org_id=$4 RETURNING *';
        params = [typeof name === 'string' ? name.trim().slice(0, 100) : '', typeof color === 'string' ? color.slice(0, 20) : '#6366f1', req.params.id, req.orgId];
      }
      const { rows } = await pool.query(query, params);
      if (!rows.length) return res.status(404).json({ success: false, error: 'Group not found' });
      logAudit({ req, category: 'settings', verb: 'updated', resource: 'People Group', detail: rows[0].name });
      res.json({ success: true, data: mapGroup(rows[0]) });
    } catch (err) {
      console.error('PUT /api/people/groups/:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to update group' });
    }
  });

  // DELETE /api/people/groups/:id
  router.delete('/people/groups/:id', requireAuth, requirePlan('grow'), writeLimiter, async (req, res) => {
    try {
      await pool.query('DELETE FROM people_groups WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
      logAudit({ req, category: 'settings', verb: 'deleted', resource: 'People Group', detail: req.params.id });
      res.json({ success: true, message: 'Group deleted' });
    } catch (err) {
      console.error('DELETE /api/people/groups/:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to delete group' });
    }
  });

  // GET /api/people/groups/:groupId/members
  router.get('/people/groups/:groupId/members', requireAuth, requirePlan('grow'), async (req, res) => {
    try {
      const { rows } = await pool.query(
        'SELECT * FROM people_group_members WHERE group_id = $1 AND org_id = $2 ORDER BY name ASC',
        [req.params.groupId, req.orgId]
      );
      res.json({ success: true, data: rows.map(mapGroupMember) });
    } catch (err) {
      console.error('GET /api/people/groups/:groupId/members error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch group members' });
    }
  });

  // POST /api/people/groups/:groupId/members
  router.post('/people/groups/:groupId/members', requireAuth, requirePlan('grow'), writeLimiter, async (req, res) => {
    try {
      const { name, email, phone = '', status = 'active', notes = '' } = req.body;
      if (!name?.trim()) return res.status(400).json({ success: false, error: 'name is required' });
      if (!email?.trim()) return res.status(400).json({ success: false, error: 'email is required' });
      const id = generateId();
      const { rows } = await pool.query(
        'INSERT INTO people_group_members (id, org_id, group_id, name, email, phone, status, notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *',
        [id, req.orgId, req.params.groupId, name.trim(), email.trim(), phone.trim(), status, notes.trim()]
      );
      logAudit({ req, category: 'settings', verb: 'created', resource: 'Group Member', detail: rows[0].name });
      res.status(201).json({ success: true, data: mapGroupMember(rows[0]) });
    } catch (err) {
      console.error('POST /api/people/groups/:groupId/members error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to add group member' });
    }
  });

  // PUT /api/people/groups/:groupId/members/:memberId
  router.put('/people/groups/:groupId/members/:memberId', requireAuth, requirePlan('grow'), writeLimiter, async (req, res) => {
    try {
      const { name, email, phone, status, notes } = req.body;
      const { rows } = await pool.query(
        'UPDATE people_group_members SET name=$1, email=$2, phone=$3, status=$4, notes=$5 WHERE id=$6 AND org_id=$7 AND group_id=$8 RETURNING *',
        [
          typeof name === 'string' ? name.trim() : '',
          typeof email === 'string' ? email.trim() : '',
          typeof phone === 'string' ? phone.trim() : '',
          status || 'active',
          typeof notes === 'string' ? notes.trim() : '',
          req.params.memberId,
          req.orgId,
          req.params.groupId,
        ]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Member not found' });
      logAudit({ req, category: 'settings', verb: 'updated', resource: 'Group Member', detail: rows[0].name });
      res.json({ success: true, data: mapGroupMember(rows[0]) });
    } catch (err) {
      console.error('PUT /api/people/groups/:groupId/members/:memberId error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to update group member' });
    }
  });

  // DELETE /api/people/groups/:groupId/members/:memberId
  router.delete('/people/groups/:groupId/members/:memberId', requireAuth, requirePlan('grow'), writeLimiter, async (req, res) => {
    try {
      await pool.query(
        'DELETE FROM people_group_members WHERE id = $1 AND org_id = $2 AND group_id = $3',
        [req.params.memberId, req.orgId, req.params.groupId]
      );
      logAudit({ req, category: 'settings', verb: 'deleted', resource: 'Group Member', detail: req.params.memberId });
      res.json({ success: true, message: 'Member removed' });
    } catch (err) {
      console.error('DELETE /api/people/groups/:groupId/members/:memberId error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to remove group member' });
    }
  });

  return router;
};
