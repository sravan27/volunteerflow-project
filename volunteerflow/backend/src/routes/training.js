'use strict';
const express = require('express');
const crypto = require('crypto');

module.exports = function createTrainingRouter({
  pool,
  requireAuth,
  writeLimiter,
  generateId,
  logAudit,
  jsn,
}) {
  const router = express.Router();

// ===== TRAINING =====

function mapCourse(r) {
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    category: r.category,
    color: r.color,
    estimatedMinutes: r.estimated_minutes,
    sections: r.sections ?? [],
    published: r.published,
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString().split('T')[0] : (r.created_at ?? '').split('T')[0],
  };
}

function mapModule(r) {
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    color: r.color,
    courseIds: r.course_ids ?? [],
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString().split('T')[0] : (r.created_at ?? '').split('T')[0],
  };
}

function mapCompletion(r) {
  return {
    id: r.id,
    courseId: r.course_id,
    volunteerId: r.volunteer_id,
    volunteerName: r.volunteer_name,
    completedAt: r.completed_at,
    submittedFiles: r.submitted_files ?? [],
    notes: r.notes ?? '',
  };
}

// ── Courses ───────────────────────────────────────────────────────────────────
router.get('/courses', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM training_courses WHERE org_id = $1 ORDER BY created_at DESC', [req.orgId]);
    res.json({ success: true, data: rows.map(mapCourse) });
  } catch (err) {
    console.error('GET /api/training/courses error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch courses' });
  }
});

router.post('/courses', requireAuth, async (req, res) => {
  try {
    const { title, description, category, color, estimatedMinutes, sections, published } = req.body;
    if (!title || typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({ success: false, error: 'title is required' });
    }
    const id = generateId();
    const { rows } = await pool.query(
      `INSERT INTO training_courses (id, org_id, title, description, category, color, estimated_minutes, sections, published)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [
        id,
        req.orgId,
        title.trim().slice(0, 200),
        typeof description === 'string' ? description.slice(0, 2000) : '',
        typeof category === 'string' ? category.slice(0, 100) : 'Other',
        typeof color === 'string' ? color.slice(0, 20) : '#2563eb',
        parseInt(estimatedMinutes, 10) || 30,
        jsn(Array.isArray(sections) ? sections : []),
        Boolean(published),
      ]
    );
    logAudit({ req, category: 'training', verb: 'created', resource: 'Course', detail: rows[0].title });
    res.status(201).json({ success: true, data: mapCourse(rows[0]) });
  } catch (err) {
    console.error('POST /api/training/courses error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to create course' });
  }
});

router.put('/courses/:id', requireAuth, async (req, res) => {
  try {
    const { rows: existing } = await pool.query('SELECT id FROM training_courses WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    if (!existing.length) return res.status(404).json({ success: false, error: 'Course not found' });

    const { title, description, category, color, estimatedMinutes, sections, published } = req.body;
    const { rows } = await pool.query(
      `UPDATE training_courses SET
        title=$1, description=$2, category=$3, color=$4,
        estimated_minutes=$5, sections=$6, published=$7
       WHERE id=$8 AND org_id=$9 RETURNING *`,
      [
        typeof title === 'string' ? title.trim().slice(0, 200) : existing[0].title,
        typeof description === 'string' ? description.slice(0, 2000) : '',
        typeof category === 'string' ? category.slice(0, 100) : 'Other',
        typeof color === 'string' ? color.slice(0, 20) : '#2563eb',
        parseInt(estimatedMinutes, 10) || 30,
        jsn(Array.isArray(sections) ? sections : []),
        Boolean(published),
        req.params.id,
        req.orgId,
      ]
    );
    logAudit({ req, category: 'training', verb: 'updated', resource: 'Course', detail: rows[0].title });
    res.json({ success: true, data: mapCourse(rows[0]) });
  } catch (err) {
    console.error('PUT /api/training/courses/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to update course' });
  }
});

router.delete('/courses/:id', requireAuth, async (req, res) => {
  try {
    await pool.query('DELETE FROM training_courses WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    logAudit({ req, category: 'training', verb: 'deleted', resource: 'Course', detail: req.params.id });
    res.json({ success: true, message: 'Course deleted' });
  } catch (err) {
    console.error('DELETE /api/training/courses/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to delete course' });
  }
});

// ── Modules ───────────────────────────────────────────────────────────────────
router.get('/modules', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM training_modules WHERE org_id = $1 ORDER BY created_at DESC', [req.orgId]);
    res.json({ success: true, data: rows.map(mapModule) });
  } catch (err) {
    console.error('GET /api/training/modules error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch modules' });
  }
});

router.post('/modules', requireAuth, async (req, res) => {
  try {
    const { name, description, color, courseIds } = req.body;
    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ success: false, error: 'name is required' });
    }
    const id = generateId();
    const { rows } = await pool.query(
      'INSERT INTO training_modules (id, org_id, name, description, color, course_ids) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
      [id, req.orgId, name.trim().slice(0, 200), typeof description === 'string' ? description.slice(0, 1000) : '',
       typeof color === 'string' ? color.slice(0, 20) : '#2563eb', jsn(Array.isArray(courseIds) ? courseIds : [])]
    );
    logAudit({ req, category: 'training', verb: 'created', resource: 'Module', detail: rows[0].name });
    res.status(201).json({ success: true, data: mapModule(rows[0]) });
  } catch (err) {
    console.error('POST /api/training/modules error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to create module' });
  }
});

router.put('/modules/:id', requireAuth, async (req, res) => {
  try {
    const { rows: existing } = await pool.query('SELECT id FROM training_modules WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    if (!existing.length) return res.status(404).json({ success: false, error: 'Module not found' });

    const { name, description, color, courseIds } = req.body;
    const { rows } = await pool.query(
      'UPDATE training_modules SET name=$1, description=$2, color=$3, course_ids=$4 WHERE id=$5 AND org_id=$6 RETURNING *',
      [typeof name === 'string' ? name.trim().slice(0, 200) : '',
       typeof description === 'string' ? description.slice(0, 1000) : '',
       typeof color === 'string' ? color.slice(0, 20) : '#2563eb',
       jsn(Array.isArray(courseIds) ? courseIds : []), req.params.id, req.orgId]
    );
    logAudit({ req, category: 'training', verb: 'updated', resource: 'Module', detail: rows[0].name });
    res.json({ success: true, data: mapModule(rows[0]) });
  } catch (err) {
    console.error('PUT /api/training/modules/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to update module' });
  }
});

router.delete('/modules/:id', requireAuth, async (req, res) => {
  try {
    await pool.query('DELETE FROM training_modules WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    logAudit({ req, category: 'training', verb: 'deleted', resource: 'Module', detail: req.params.id });
    res.json({ success: true, message: 'Module deleted' });
  } catch (err) {
    console.error('DELETE /api/training/modules/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to delete module' });
  }
});

// ── Completions ───────────────────────────────────────────────────────────────
router.get('/completions', requireAuth, async (req, res) => {
  try {
    const { courseId } = req.query;
    let query = 'SELECT * FROM training_completions WHERE org_id = $1';
    const params = [req.orgId];
    if (courseId && typeof courseId === 'string') {
      query += ' AND course_id = $2';
      params.push(courseId);
    }
    query += ' ORDER BY created_at DESC';
    const { rows } = await pool.query(query, params);
    res.json({ success: true, data: rows.map(mapCompletion) });
  } catch (err) {
    console.error('GET /api/training/completions error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch completions' });
  }
});

router.post('/completions', requireAuth, async (req, res) => {
  try {
    const { courseId, volunteerId, volunteerName, completedAt, submittedFiles, notes } = req.body;
    if (!courseId || !volunteerId || !completedAt) {
      return res.status(400).json({ success: false, error: 'courseId, volunteerId, and completedAt are required' });
    }
    const courseCheck = await pool.query('SELECT id FROM training_courses WHERE id = $1 AND org_id = $2', [courseId, req.orgId]);
    if (!courseCheck.rows.length) return res.status(400).json({ success: false, error: 'Course not found' });

    const id = generateId();
    const { rows } = await pool.query(
      `INSERT INTO training_completions (id, org_id, course_id, volunteer_id, volunteer_name, completed_at, submitted_files, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [id, req.orgId, courseId, volunteerId, typeof volunteerName === 'string' ? volunteerName.slice(0, 200) : '',
       completedAt, jsn(Array.isArray(submittedFiles) ? submittedFiles : []),
       typeof notes === 'string' ? notes.slice(0, 1000) : '']
    );
    logAudit({ req, category: 'training', verb: 'created', resource: 'Completion', detail: `${rows[0].volunteer_name} — ${courseId}` });
    res.status(201).json({ success: true, data: mapCompletion(rows[0]) });
  } catch (err) {
    console.error('POST /api/training/completions error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to record completion' });
  }
});

router.delete('/completions/:id', requireAuth, async (req, res) => {
  try {
    // Resolve the completion's course + volunteer before deleting, so we can also
    // reset their section progress. The volunteer portal derives "completed" from
    // both training_completions AND training_section_progress; clearing only the
    // completion left every section marked done → portal still showed it complete.
    const { rows } = await pool.query(
      'SELECT course_id, volunteer_id FROM training_completions WHERE id = $1 AND org_id = $2',
      [req.params.id, req.orgId]
    );
    await pool.query('DELETE FROM training_completions WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    if (rows.length) {
      await pool.query(
        'DELETE FROM training_section_progress WHERE org_id = $1 AND course_id = $2 AND volunteer_id = $3',
        [req.orgId, rows[0].course_id, rows[0].volunteer_id]
      );
    }
    logAudit({ req, category: 'training', verb: 'deleted', resource: 'Completion', detail: req.params.id });
    res.json({ success: true, message: 'Completion deleted' });
  } catch (err) {
    console.error('DELETE /api/training/completions/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to delete completion' });
  }
});

// ─── Training Assignments ─────────────────────────────────────────────────────

function mapAssignment(row) {
  return {
    id:         row.id,
    courseId:   row.course_id,
    personId:   row.person_id   || row.volunteer_id   || '',
    personName: row.person_name || row.volunteer_name || '',
    personType: row.person_type || 'volunteer',
    assignedAt: row.assigned_at,
    dueDate:    row.due_date || null,
  };
}

// Accept any non-empty string as person_type (supports 'volunteer' and dynamic group IDs)

// GET /api/training/assignments?courseId=...
router.get('/assignments', requireAuth, async (req, res) => {
  try {
    const { courseId } = req.query;
    const { rows } = courseId
      ? await pool.query('SELECT * FROM training_assignments WHERE org_id = $1 AND course_id = $2 ORDER BY assigned_at ASC', [req.orgId, courseId])
      : await pool.query('SELECT * FROM training_assignments WHERE org_id = $1 ORDER BY assigned_at ASC', [req.orgId]);
    res.json({ success: true, data: rows.map(mapAssignment) });
  } catch (err) {
    console.error('GET /api/training/assignments error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch assignments' });
  }
});

// POST /api/training/assignments — body: { courseId, people: [{id, name, type}], dueDate? }
router.post('/assignments', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { courseId, people, dueDate } = req.body;
    if (!courseId || !Array.isArray(people) || people.length === 0) {
      return res.status(400).json({ success: false, error: 'courseId and people[] are required' });
    }
    const created = [];
    for (const person of people) {
      const personType = (typeof person.type === 'string' && person.type.trim()) ? person.type.trim() : 'volunteer';
      const id = crypto.randomUUID();
      const { rows } = await pool.query(
        `INSERT INTO training_assignments (id, org_id, course_id, person_id, person_name, person_type, due_date)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (course_id, person_id, person_type) DO UPDATE SET due_date = EXCLUDED.due_date
         RETURNING *`,
        [id, req.orgId, courseId, person.id, person.name || '', personType, dueDate || null]
      );
      created.push(mapAssignment(rows[0]));
    }
    logAudit({ req, category: 'training', verb: 'assigned', resource: 'Course', detail: `${people.length} assigned to ${courseId}` });
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    console.error('POST /api/training/assignments error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to create assignments' });
  }
});

// DELETE /api/training/assignments/:id
router.delete('/assignments/:id', requireAuth, async (req, res) => {
  try {
    await pool.query('DELETE FROM training_assignments WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    logAudit({ req, category: 'training', verb: 'deleted', resource: 'Assignment', detail: req.params.id });
    res.json({ success: true, message: 'Assignment removed' });
  } catch (err) {
    console.error('DELETE /api/training/assignments/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to delete assignment' });
  }
});

// ── Section Progress ─────────────────────────────────────────────────────────

// GET /api/training/section-progress?courseId=X&volunteerId=Y
router.get('/section-progress', requireAuth, async (req, res) => {
  try {
    const { courseId, volunteerId } = req.query;
    if (!courseId || !volunteerId) return res.status(400).json({ success: false, error: 'courseId and volunteerId required' });
    const { rows } = await pool.query(
      'SELECT section_id, completed_at FROM training_section_progress WHERE org_id = $1 AND course_id = $2 AND volunteer_id = $3',
      [req.orgId, courseId, volunteerId]
    );
    res.json({ success: true, data: rows.map(r => ({ sectionId: r.section_id, completedAt: r.completed_at })) });
  } catch (err) {
    console.error('GET /api/training/section-progress error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch section progress' });
  }
});

// POST /api/training/section-progress
router.post('/section-progress', requireAuth, async (req, res) => {
  try {
    const { courseId, volunteerId, sectionId } = req.body;
    if (!courseId || !volunteerId || !sectionId) return res.status(400).json({ success: false, error: 'courseId, volunteerId, sectionId required' });
    const id = generateId();
    await pool.query(
      `INSERT INTO training_section_progress (id, org_id, course_id, volunteer_id, section_id)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (course_id, volunteer_id, section_id) DO NOTHING`,
      [id, req.orgId, courseId, volunteerId, sectionId]
    );
    res.json({ success: true });
  } catch (err) {
    console.error('POST /api/training/section-progress error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to save section progress' });
  }
});



  return router;
};
