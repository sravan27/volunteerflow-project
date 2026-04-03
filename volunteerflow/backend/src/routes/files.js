'use strict';
/**
 * Files routes: folders CRUD and files CRUD.
 * Mounted at /api in index.js (handles /api/folders/* and /api/files/*).
 */
const express = require('express');
const {
  mapFolder, mapFile, generateId, formatBytes, logAudit,
} = require('../helpers');

module.exports = function createFilesRouter({
  pool, requireAuth, requirePlan, upload,
  supabase, SUPABASE_BUCKET, storageEnabled,
}) {
  const router = express.Router();

  const logAuditBound = (opts) => logAudit(pool, opts);

  // ── Folders ───────────────────────────────────────────────────────────────────

  // GET /api/folders
  router.get('/folders', requireAuth, requirePlan('grow'), async (req, res) => {
    try {
      const { rows } = await pool.query('SELECT * FROM folders WHERE org_id = $1 ORDER BY name ASC', [req.orgId]);
      res.json({ success: true, data: rows.map(mapFolder) });
    } catch (err) {
      console.error('GET /api/folders error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch folders' });
    }
  });

  // POST /api/folders
  router.post('/folders', requireAuth, requirePlan('grow'), async (req, res) => {
    try {
      const { name, color } = req.body;
      if (!name || typeof name !== 'string' || !name.trim()) {
        return res.status(400).json({ success: false, error: 'name is required' });
      }
      const id = generateId();
      const { rows } = await pool.query(
        'INSERT INTO folders (id, org_id, name, color) VALUES ($1, $2, $3, $4) RETURNING *',
        [id, req.orgId, name.trim().slice(0, 100), typeof color === 'string' ? color : '#6366f1']
      );
      logAuditBound({ req, category: 'file', verb: 'created', resource: 'Folder', detail: rows[0].name });
      res.status(201).json({ success: true, data: mapFolder(rows[0]) });
    } catch (err) {
      console.error('POST /api/folders error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to create folder' });
    }
  });

  // DELETE /api/folders/:id
  router.delete('/folders/:id', requireAuth, requirePlan('grow'), async (req, res) => {
    try {
      await pool.query('DELETE FROM folders WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
      logAuditBound({ req, category: 'file', verb: 'deleted', resource: 'Folder', detail: req.params.id });
      res.json({ success: true, message: 'Folder deleted' });
    } catch (err) {
      console.error('DELETE /api/folders/:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to delete folder' });
    }
  });

  // ── Files ─────────────────────────────────────────────────────────────────────

  // GET /api/files
  router.get('/files', requireAuth, requirePlan('grow'), async (req, res) => {
    try {
      const { folderId } = req.query;
      let query = 'SELECT * FROM files WHERE org_id = $1';
      const params = [req.orgId];
      if (folderId && typeof folderId === 'string') {
        query += ' AND folder_id = $2';
        params.push(folderId);
      }
      query += ' ORDER BY created_at DESC';
      const { rows } = await pool.query(query, params);
      const files = rows.map(mapFile);
      // Generate short-lived signed URLs for Supabase-hosted files so that
      // the bucket can be kept private (no permanent public access).
      if (storageEnabled && files.some(f => f.storagePath)) {
        await Promise.all(files.map(async (f) => {
          if (!f.storagePath) return;
          const { data, error } = await supabase.storage
            .from(SUPABASE_BUCKET)
            .createSignedUrl(f.storagePath, 3600); // 1-hour expiry
          if (!error && data?.signedUrl) f.url = data.signedUrl;
        }));
      }
      res.json({ success: true, data: files });
    } catch (err) {
      console.error('GET /api/files error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch files' });
    }
  });

  // POST /api/files
  router.post('/files', requireAuth, requirePlan('grow'), upload.single('file'), async (req, res) => {
    try {
      let fileUrl = '';
      let storagePath = '';
      let fileName = '';
      let fileType = 'other';
      let fileSize = '';
      let folderId = null;
      let uploadedBy = '';

      if (req.file) {
        // ── Real file upload ──────────────────────────────────────────────────
        if (!storageEnabled) {
          return res.status(503).json({ success: false, error: 'File storage is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_KEY.' });
        }

        const originalName = req.file.originalname || 'untitled';
        const safeName = originalName.replace(/[^a-zA-Z0-9.\-_]/g, '_').slice(0, 200);
        storagePath = `${req.user.id}/${generateId()}-${safeName}`;

        const { error: uploadError } = await supabase.storage
          .from(SUPABASE_BUCKET)
          .upload(storagePath, req.file.buffer, { contentType: req.file.mimetype, upsert: false });

        if (uploadError) {
          console.error('Supabase upload error:', uploadError.message);
          return res.status(500).json({ success: false, error: 'File upload to storage failed.' });
        }

        // Don't store a permanent public URL — signed URLs are generated on read.
        fileUrl = '';
        fileName = (typeof req.body.name === 'string' && req.body.name.trim()) || originalName;
        fileSize = formatBytes(req.file.size);
        folderId = req.body.folderId || null;
        uploadedBy = req.body.uploadedBy || '';

        // Guess type from original filename/mimetype
        const ext = originalName.split('.').pop()?.toLowerCase() ?? '';
        if (ext === 'pdf' || req.file.mimetype === 'application/pdf') fileType = 'pdf';
        else if (['doc', 'docx'].includes(ext)) fileType = 'doc';
        else if (['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext) || req.file.mimetype.startsWith('image/')) fileType = 'image';
        else if (ext === 'csv' || req.file.mimetype === 'text/csv') fileType = 'csv';

      } else {
        // ── URL / metadata only ───────────────────────────────────────────────
        const { name, type, size, url, uploadedBy: ub } = req.body;
        if (!name || typeof name !== 'string' || !name.trim()) {
          return res.status(400).json({ success: false, error: 'name is required' });
        }
        fileName = name.trim().slice(0, 255);
        fileType = typeof type === 'string' ? type : 'other';
        fileSize = typeof size === 'string' ? size.slice(0, 20) : '';
        folderId = req.body.folderId || null;
        fileUrl = typeof url === 'string' ? url.slice(0, 2000) : '';
        uploadedBy = typeof ub === 'string' ? ub.slice(0, 100) : '';
      }

      if (folderId) {
        const folderCheck = await pool.query('SELECT id FROM folders WHERE id = $1 AND org_id = $2', [folderId, req.orgId]);
        if (!folderCheck.rows.length) {
          // Clean up uploaded file if folder doesn't exist
          if (storagePath && supabase) await supabase.storage.from(SUPABASE_BUCKET).remove([storagePath]);
          return res.status(400).json({ success: false, error: 'Folder not found' });
        }
      }

      const id = generateId();
      const { rows } = await pool.query(
        'INSERT INTO files (id, org_id, name, type, size, folder_id, url, storage_path, uploaded_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *',
        [id, req.orgId, fileName, fileType, fileSize, folderId, fileUrl, storagePath, uploadedBy]
      );
      const f = rows[0];
      logAuditBound({ req, category: 'file', verb: 'uploaded',
        resource: f.name, detail: `Uploaded${f.size ? ` (${f.size})` : ''}` });
      res.status(201).json({ success: true, data: mapFile(f) });
    } catch (err) {
      console.error('POST /api/files error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to create file' });
    }
  });

  // DELETE /api/files/:id
  router.delete('/files/:id', requireAuth, requirePlan('grow'), async (req, res) => {
    try {
      const { rows } = await pool.query('SELECT name, storage_path FROM files WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
      if (rows.length && rows[0].storage_path && supabase) {
        const { error } = await supabase.storage.from(SUPABASE_BUCKET).remove([rows[0].storage_path]);
        if (error) console.warn('Storage delete warning:', error.message);
      }
      const fileName = rows[0]?.name || req.params.id;
      await pool.query('DELETE FROM files WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
      logAuditBound({ req, category: 'file', verb: 'deleted',
        resource: fileName, detail: 'File deleted' });
      res.json({ success: true, message: 'File deleted' });
    } catch (err) {
      console.error('DELETE /api/files/:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to delete file' });
    }
  });

  return router;
};
