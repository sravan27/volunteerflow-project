'use strict';
/**
 * Public nonprofit-status endpoint — no auth required.
 * Called during sign-up onboarding before the user's email is verified.
 * Saves is_nonprofit, has_501c, ein_number, and tax_exempt to the user row,
 * and optionally uploads the 501(c)(3) determination letter to Supabase storage.
 *
 * Mounted at /api in index.js → final path: POST /api/auth/nonprofit-status
 */
const express = require('express');
const multer  = require('multer');

const ALLOWED_MIME = new Set(['application/pdf', 'image/jpeg', 'image/png']);

module.exports = function createNonprofitRouter({ pool, supabase, SUPABASE_BUCKET }) {
  const router = express.Router();

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB
    fileFilter: (_req, file, cb) => {
      if (ALLOWED_MIME.has(file.mimetype)) return cb(null, true);
      cb(Object.assign(new Error('Invalid file type'), { code: 'INVALID_TYPE' }));
    },
  });

  router.post(
    '/auth/nonprofit-status',
    (req, res, next) => {
      upload.single('taxForm')(req, res, (err) => {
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
      try {
        const orgId      = typeof req.body?.orgId === 'string'      ? req.body.orgId.trim()      : '';
        const isNonprofit = req.body?.isNonprofit === 'true'         || req.body?.isNonprofit === true;
        const has501c     = req.body?.has501c     === 'true'         || req.body?.has501c     === true;
        const einNumber   = typeof req.body?.einNumber === 'string'  ? req.body.einNumber.trim() : '';

        if (!orgId) {
          return res.status(400).json({ success: false, error: 'orgId is required' });
        }

        // Verify the org exists (no auth, but validate orgId is real)
        const { rows } = await pool.query('SELECT id FROM users WHERE id = $1', [orgId]);
        if (!rows.length) {
          return res.status(404).json({ success: false, error: 'Organization not found' });
        }

        // Upload determination letter to Supabase if provided
        let taxFormUrl = null;
        if (req.file && supabase && SUPABASE_BUCKET) {
          const safeName    = req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
          const storagePath = `nonprofit-docs/${orgId}/${Date.now()}-${safeName}`;
          const { error: uploadError } = await supabase.storage
            .from(SUPABASE_BUCKET)
            .upload(storagePath, req.file.buffer, {
              contentType: req.file.mimetype,
              upsert: true,
            });
          if (uploadError) {
            console.error('[nonprofit] Supabase upload error:', uploadError.message);
            return res.status(500).json({ success: false, error: 'File upload failed' });
          }
          // Long-lived signed URL (10 years) for internal staff review
          const { data: signData } = await supabase.storage
            .from(SUPABASE_BUCKET)
            .createSignedUrl(storagePath, 60 * 60 * 24 * 365 * 10);
          taxFormUrl = signData?.signedUrl ?? storagePath;
        }

        const taxExempt = isNonprofit && has501c && taxFormUrl !== null;

        await pool.query(
          `UPDATE users SET
            is_nonprofit  = $1,
            has_501c      = $2,
            tax_exempt    = $3,
            ein_number    = COALESCE(NULLIF($4, ''), ein_number),
            tax_form_path = COALESCE($5, tax_form_path)
           WHERE id = $6`,
          [isNonprofit, has501c, taxExempt, einNumber, taxFormUrl, orgId],
        );

        res.json({ success: true });
      } catch (err) {
        console.error('[nonprofit] status error:', err.message);
        res.status(500).json({ success: false, error: 'Server error' });
      }
    },
  );

  return router;
};
