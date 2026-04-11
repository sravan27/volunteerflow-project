const express = require('express');
const crypto = require('crypto');
const multer = require('multer');
const path   = require('path');
const fs     = require('fs');

module.exports = function createSettingsRouter({ pool, requireAuth, writeLimiter }) {
  const router = express.Router();

  // Mappers
  function mapOrientationSession(r) {
    return { id: r.id, title: r.title, description: r.description, isRequired: r.is_required, sortOrder: r.sort_order, createdAt: r.created_at };
  }

  function mapOrientationRecord(r) {
    return { id: r.id, sessionId: r.session_id || null, title: r.title, attendedDate: r.attended_date, notes: r.notes, createdAt: r.created_at };
  }

  function mapRef(r) {
    return {
      id: r.id, name: r.name, relationship: r.relationship,
      email: r.email, phone: r.phone, status: r.status,
      notes: r.notes, createdAt: r.created_at,
      contactedAt: r.contacted_at || null, completedAt: r.completed_at || null,
    };
  }

  // ── Orientation Sessions ──────────────────────────────────────────────────────

  router.get('/settings/orientation-sessions', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query(
        'SELECT * FROM orientation_sessions WHERE org_id=$1 ORDER BY sort_order, created_at', [req.orgId]
      );
      res.json({ success: true, data: rows.map(mapOrientationSession) });
    } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
  });

  router.post('/settings/orientation-sessions', requireAuth, writeLimiter, async (req, res) => {
    try {
      const { title, description, isRequired } = req.body;
      if (!title?.trim()) return res.status(400).json({ success: false, error: 'Title required' });
      const { rows: cnt } = await pool.query('SELECT COUNT(*) FROM orientation_sessions WHERE org_id=$1', [req.orgId]);
      const sortOrder = parseInt(cnt[0].count, 10);
      const id = crypto.randomUUID();
      const { rows } = await pool.query(
        `INSERT INTO orientation_sessions (id, org_id, title, description, is_required, sort_order)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
        [id, req.orgId, title.trim(), (description || '').trim(), isRequired !== false, sortOrder]
      );
      res.status(201).json({ success: true, data: mapOrientationSession(rows[0]) });
    } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
  });

  router.put('/settings/orientation-sessions/:id', requireAuth, writeLimiter, async (req, res) => {
    try {
      const { title, description, isRequired } = req.body;
      const { rows } = await pool.query(
        `UPDATE orientation_sessions SET
           title=$1, description=$2, is_required=$3
         WHERE id=$4 AND org_id=$5 RETURNING *`,
        [(title || '').trim(), (description || '').trim(), isRequired !== false, req.params.id, req.orgId]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Not found' });
      res.json({ success: true, data: mapOrientationSession(rows[0]) });
    } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
  });

  router.delete('/settings/orientation-sessions/:id', requireAuth, writeLimiter, async (req, res) => {
    try {
      await pool.query('DELETE FROM orientation_sessions WHERE id=$1 AND org_id=$2', [req.params.id, req.orgId]);
      res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
  });

  // ── Volunteer orientation records ──────────────────────────────────────────────

  router.get('/volunteers/:id/orientation', requireAuth, async (req, res) => {
    try {
      const [sessions, records] = await Promise.all([
        pool.query('SELECT * FROM orientation_sessions WHERE org_id=$1 ORDER BY sort_order, created_at', [req.orgId]),
        pool.query('SELECT * FROM volunteer_orientation_records WHERE volunteer_id=$1 AND org_id=$2 ORDER BY attended_date DESC, created_at DESC', [req.params.id, req.orgId]),
      ]);
      res.json({ success: true, sessions: sessions.rows.map(mapOrientationSession), records: records.rows.map(mapOrientationRecord) });
    } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
  });

  router.post('/volunteers/:id/orientation', requireAuth, writeLimiter, async (req, res) => {
    try {
      const { sessionId, title, attendedDate, notes } = req.body;
      if (!title?.trim()) return res.status(400).json({ success: false, error: 'Title required' });
      if (!attendedDate) return res.status(400).json({ success: false, error: 'Date required' });
      const id = crypto.randomUUID();
      const { rows } = await pool.query(
        `INSERT INTO volunteer_orientation_records (id, org_id, volunteer_id, session_id, title, attended_date, notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [id, req.orgId, req.params.id, sessionId || null, title.trim(), attendedDate, (notes || '').trim()]
      );
      res.status(201).json({ success: true, data: mapOrientationRecord(rows[0]) });
    } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
  });

  router.put('/volunteers/:id/orientation/:recordId', requireAuth, writeLimiter, async (req, res) => {
    try {
      const { attendedDate, notes } = req.body;
      const { rows } = await pool.query(
        `UPDATE volunteer_orientation_records SET attended_date=COALESCE($1, attended_date), notes=COALESCE($2, notes)
         WHERE id=$3 AND org_id=$4 RETURNING *`,
        [attendedDate || null, notes !== undefined ? notes : null, req.params.recordId, req.orgId]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Not found' });
      res.json({ success: true, data: mapOrientationRecord(rows[0]) });
    } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
  });

  router.delete('/volunteers/:id/orientation/:recordId', requireAuth, writeLimiter, async (req, res) => {
    try {
      await pool.query('DELETE FROM volunteer_orientation_records WHERE id=$1 AND org_id=$2', [req.params.recordId, req.orgId]);
      res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
  });

  // ── Volunteer references ───────────────────────────────────────────────────────

  router.get('/volunteers/:id/references', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query(
        'SELECT * FROM volunteer_references WHERE volunteer_id=$1 AND org_id=$2 ORDER BY created_at',
        [req.params.id, req.orgId]
      );
      res.json({ success: true, data: rows.map(mapRef) });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  router.post('/volunteers/:id/references', requireAuth, writeLimiter, async (req, res) => {
    try {
      const { name, relationship, email, phone } = req.body;
      if (!name || !name.trim()) return res.status(400).json({ success: false, error: 'Name is required' });
      const id = crypto.randomUUID();
      const { rows } = await pool.query(
        `INSERT INTO volunteer_references (id, org_id, volunteer_id, name, relationship, email, phone)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [id, req.orgId, req.params.id, name.trim(), (relationship || '').trim(), (email || '').trim(), (phone || '').trim()]
      );
      res.json({ success: true, data: mapRef(rows[0]) });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  router.put('/volunteers/:id/references/:refId', requireAuth, writeLimiter, async (req, res) => {
    try {
      const { status, notes } = req.body;
      const allowed = ['pending', 'contacted', 'completed'];
      if (status && !allowed.includes(status)) return res.status(400).json({ success: false, error: 'Invalid status' });
      const { rows: existing } = await pool.query(
        'SELECT * FROM volunteer_references WHERE id=$1 AND org_id=$2', [req.params.refId, req.orgId]
      );
      if (!existing.length) return res.status(404).json({ success: false, error: 'Not found' });
      const cur = existing[0];
      const nextStatus = status !== undefined ? status : cur.status;
      const nextNotes  = notes  !== undefined ? notes  : cur.notes;
      const contactedAt = nextStatus === 'contacted' && !cur.contacted_at ? 'NOW()' : null;
      const completedAt = nextStatus === 'completed' && !cur.completed_at ? 'NOW()' : null;
      const { rows } = await pool.query(
        `UPDATE volunteer_references SET status=$1, notes=$2
           ${contactedAt ? ', contacted_at=NOW()' : ''}
           ${completedAt ? ', completed_at=NOW()' : ''}
         WHERE id=$3 AND org_id=$4 RETURNING *`,
        [nextStatus, nextNotes, req.params.refId, req.orgId]
      );
      res.json({ success: true, data: mapRef(rows[0]) });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  router.delete('/volunteers/:id/references/:refId', requireAuth, writeLimiter, async (req, res) => {
    try {
      await pool.query('DELETE FROM volunteer_references WHERE id=$1 AND org_id=$2', [req.params.refId, req.orgId]);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // ── Nonprofit 501(c) document upload ─────────────────────────────────────────

  const UPLOAD_DIR = path.join(__dirname, '../../uploads/tax-forms');
  // TODO: Migrate to cloud storage (e.g. Supabase Storage) before scaling to multiple instances.
  // tax_form_path currently stores an absolute local filesystem path, which is invalid on replicas.
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });

  const _taxStorage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
    filename:    (req, file, cb) => {
      const rawExt = path.extname(file.originalname).toLowerCase();
      const ext = /^\.[a-z0-9]{1,5}$/.test(rawExt) ? rawExt : '.bin';
      cb(null, `${req.orgId}-${Date.now()}${ext}`);
    },
  });

  const ALLOWED_MIME = new Set(['application/pdf', 'image/jpeg', 'image/png']);

  const _taxUpload = multer({
    storage: _taxStorage,
    limits:  { fileSize: 10 * 1024 * 1024 },  // 10 MB
    fileFilter: (_req, file, cb) => {
      if (ALLOWED_MIME.has(file.mimetype)) {
        cb(null, true);
      } else {
        cb(Object.assign(new Error('Invalid file type'), { code: 'INVALID_TYPE' }));
      }
    },
  });

  router.post(
    '/settings/nonprofit-docs',
    requireAuth,
    writeLimiter,
    (req, res, next) => {
      _taxUpload.single('taxForm')(req, res, (err) => {
        if (err?.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({ success: false, error: 'File too large (max 10 MB)' });
        }
        if (err?.code === 'INVALID_TYPE') {
          return res.status(400).json({ success: false, error: 'Only PDF, JPG, and PNG files are accepted' });
        }
        if (err) return next(err);
        next();
      });
    },
    async (req, res) => {
      const einNumber = typeof req.body?.einNumber === 'string' ? req.body.einNumber.trim() : '';
      const filePath  = req.file?.path ?? null;

      if (!einNumber && !filePath) {
        return res.status(400).json({ success: false, error: 'Provide einNumber or taxForm' });
      }

      try {
        // Delete old file from disk if we're replacing it
        if (filePath) {
          const { rows: existing } = await pool.query(
            'SELECT tax_form_path FROM users WHERE id = $1',
            [req.orgId],
          );
          const oldPath = existing[0]?.tax_form_path;
          if (oldPath && oldPath !== filePath) fs.unlink(oldPath, () => {});
        }

        if (einNumber && filePath) {
          await pool.query(
            'UPDATE users SET ein_number = $1, tax_form_path = $2 WHERE id = $3',
            [einNumber, filePath, req.orgId],
          );
        } else if (einNumber) {
          await pool.query(
            'UPDATE users SET ein_number = $1 WHERE id = $2',
            [einNumber, req.orgId],
          );
        } else {
          await pool.query(
            'UPDATE users SET tax_form_path = $1 WHERE id = $2',
            [filePath, req.orgId],
          );
        }
        res.json({ success: true });
      } catch (err) {
        if (filePath) fs.unlink(filePath, () => {});
        console.error('[settings] nonprofit-docs error:', err.message);
        res.status(500).json({ success: false, error: 'Server error' });
      }
    },
  );

  return router;
};
