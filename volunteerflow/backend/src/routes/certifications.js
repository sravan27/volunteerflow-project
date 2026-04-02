'use strict';

/**
 * Certification Tracking Routes
 *
 * Mounted at /api/certifications by index.js:
 *   app.use('/api/certifications', createCertificationsRouter({ pool, requireAuth, requirePlan, supabase, SUPABASE_BUCKET, upload }))
 *
 * All routes require a valid admin/owner JWT.
 * Volunteers may only read/upload their own certifications.
 */

const { Router } = require('express');
const { certStatus, computeExpiry, getComplianceSummary } = require('../services/certificationEngine');
const { sendEmail } = require('../mailer');

// ── Helpers ───────────────────────────────────────────────────────────────────

function mapCertType(row) {
  return {
    id:               row.id,
    orgId:            row.org_id,
    name:             row.name,
    description:      row.description,
    issuingAuthority: row.issuing_authority,
    validityDays:     row.validity_days,
    isMandatory:      row.is_mandatory,
    alertDays:        row.alert_days,
    documentUrl:      row.document_url,
    isActive:         row.is_active,
    createdBy:        row.created_by,
    createdAt:        row.created_at,
    updatedAt:        row.updated_at,
  };
}

function mapVolCert(row) {
  const status = certStatus(row.expiry_date, row.alert_days || [30, 14, 7]);
  return {
    id:            row.id,
    orgId:         row.org_id,
    volunteerId:   row.volunteer_id,
    volunteerName: row.volunteer_name,
    certTypeId:    row.cert_type_id,
    certTypeName:  row.cert_type_name,
    isMandatory:   row.is_mandatory,
    issueDate:     row.issue_date,
    expiryDate:    row.expiry_date,
    documentUrl:   row.document_url,
    documentName:  row.document_name,
    notes:         row.notes,
    verified:      row.verified,
    verifiedBy:    row.verified_by,
    verifiedAt:    row.verified_at,
    status,
    createdBy:     row.created_by,
    createdAt:     row.created_at,
    updatedAt:     row.updated_at,
  };
}

function isAdmin(req) {
  return req.user?.role && req.user.role !== 'volunteer';
}

// ── Factory ───────────────────────────────────────────────────────────────────

function createCertificationsRouter({ pool, requireAuth, requirePlan, requireOrgContext, supabase, SUPABASE_BUCKET, upload }) {
  const router = Router();

  // Verify :orgId params (if any) match the authenticated org — defense in depth
  router.use(requireAuth, requireOrgContext);

  // ── Certification Types ──────────────────────────────────────────────────────

  // GET /api/certifications/types
  router.get('/types', requireAuth, requirePlan('discover'), async (req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT * FROM certification_types WHERE org_id = $1 AND is_active = TRUE ORDER BY is_mandatory DESC, name`,
        [req.orgId],
      );
      res.json({ success: true, data: rows.map(mapCertType) });
    } catch (err) {
      console.error('[Certs] GET /types error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch certification types' });
    }
  });

  // POST /api/certifications/types
  router.post('/types', requireAuth, requirePlan('grow'), async (req, res) => {
    try {
      const {
        name, description = '', issuingAuthority = '', validityDays = null,
        isMandatory = false, alertDays = [30, 14, 7],
      } = req.body;

      if (!name?.trim()) return res.status(400).json({ success: false, error: 'name is required' });
      if (name.trim().length > 200) return res.status(400).json({ success: false, error: 'name must be 200 characters or fewer' });
      if (description.length > 2000) return res.status(400).json({ success: false, error: 'description must be 2000 characters or fewer' });
      if (issuingAuthority.length > 500) return res.status(400).json({ success: false, error: 'issuingAuthority must be 500 characters or fewer' });
      if (alertDays && !Array.isArray(alertDays))
        return res.status(400).json({ success: false, error: 'alertDays must be an array' });

      const { rows: [row] } = await pool.query(
        `INSERT INTO certification_types
           (org_id, name, description, issuing_authority, validity_days, is_mandatory, alert_days, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         RETURNING *`,
        [req.orgId, name.trim(), description.trim(), issuingAuthority.trim(),
         validityDays || null, Boolean(isMandatory), alertDays, req.user.id],
      );
      res.status(201).json({ success: true, data: mapCertType(row) });
    } catch (err) {
      console.error('[Certs] POST /types error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to create certification type' });
    }
  });

  // PUT /api/certifications/types/:id
  router.put('/types/:id', requireAuth, requirePlan('grow'), async (req, res) => {
    try {
      const {
        name, description, issuingAuthority, validityDays,
        isMandatory, alertDays, isActive,
      } = req.body;

      const { rows: [existing] } = await pool.query(
        `SELECT id FROM certification_types WHERE id = $1 AND org_id = $2`,
        [req.params.id, req.orgId],
      );
      if (!existing) return res.status(404).json({ success: false, error: 'Not found' });

      const { rows: [row] } = await pool.query(
        `UPDATE certification_types SET
           name              = COALESCE($3, name),
           description       = COALESCE($4, description),
           issuing_authority = COALESCE($5, issuing_authority),
           validity_days     = $6,
           is_mandatory      = COALESCE($7, is_mandatory),
           alert_days        = COALESCE($8, alert_days),
           is_active         = COALESCE($9, is_active),
           updated_at        = NOW()
         WHERE id = $1 AND org_id = $2
         RETURNING *`,
        [req.params.id, req.orgId,
         name?.trim() || null, description?.trim() ?? null, issuingAuthority?.trim() ?? null,
         validityDays !== undefined ? (validityDays || null) : undefined,
         isMandatory !== undefined ? Boolean(isMandatory) : null,
         alertDays || null,
         isActive  !== undefined ? Boolean(isActive) : null],
      );
      res.json({ success: true, data: mapCertType(row) });
    } catch (err) {
      console.error('[Certs] PUT /types/:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to update certification type' });
    }
  });

  // DELETE /api/certifications/types/:id  (soft delete)
  router.delete('/types/:id', requireAuth, requirePlan('grow'), async (req, res) => {
    try {
      const { rowCount } = await pool.query(
        `UPDATE certification_types SET is_active = FALSE, updated_at = NOW()
         WHERE id = $1 AND org_id = $2`,
        [req.params.id, req.orgId],
      );
      if (!rowCount) return res.status(404).json({ success: false, error: 'Not found' });
      res.json({ success: true });
    } catch (err) {
      console.error('[Certs] DELETE /types/:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to delete certification type' });
    }
  });

  // ── Volunteer Certifications ───────────────────────────────────────────────

  const CERT_SELECT = `
    SELECT
      vc.*,
      ct.name         AS cert_type_name,
      ct.is_mandatory,
      ct.alert_days,
      COALESCE(v.first_name || ' ' || v.last_name, v.email) AS volunteer_name,
      v.email         AS volunteer_email
    FROM volunteer_certifications vc
    JOIN certification_types ct ON ct.id = vc.cert_type_id
    JOIN volunteers v            ON v.id  = vc.volunteer_id
  `;

  // GET /api/certifications  (admin: all; volunteer: own) — available to all plans (view-only for Discover)
  router.get('/', requireAuth, requirePlan('discover'), async (req, res) => {
    try {
      const { volunteerId, certTypeId, status: statusFilter, limit = 100, offset = 0 } = req.query;

      // Non-admin can only see their own
      const effectiveVolunteerId = isAdmin(req) ? (volunteerId || null) : req.user.volunteerId || req.user.sub;

      let where = 'WHERE vc.org_id = $1';
      const params = [req.orgId];
      let p = 2;

      if (effectiveVolunteerId) {
        where += ` AND vc.volunteer_id = $${p++}`;
        params.push(effectiveVolunteerId);
      }
      if (certTypeId) {
        where += ` AND vc.cert_type_id = $${p++}`;
        params.push(certTypeId);
      }

      const { rows } = await pool.query(
        `${CERT_SELECT} ${where} ORDER BY vc.expiry_date ASC NULLS LAST, ct.name LIMIT $${p++} OFFSET $${p++}`,
        [...params, parseInt(limit, 10) || 100, parseInt(offset, 10) || 0],
      );

      let data = rows.map(mapVolCert);

      // Client-side status filter (post-map)
      if (statusFilter && statusFilter !== 'all') {
        data = data.filter((c) => c.status === statusFilter);
      }

      const { rows: [{ count }] } = await pool.query(
        `SELECT COUNT(*) FROM volunteer_certifications vc ${where}`,
        params,
      );

      res.json({ success: true, data, total: parseInt(count, 10) });
    } catch (err) {
      console.error('[Certs] GET / error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch certifications' });
    }
  });

  // GET /api/certifications/compliance  (admin only)
  router.get('/compliance', requireAuth, requirePlan('grow'), async (req, res) => {
    try {
      if (!isAdmin(req)) return res.status(403).json({ success: false, error: 'Admin only' });
      const summary = await getComplianceSummary(pool, req.orgId);
      res.json({ success: true, data: summary });
    } catch (err) {
      console.error('[Certs] GET /compliance error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch compliance summary' });
    }
  });

  // GET /api/certifications/export  (CSV)
  router.get('/export', requireAuth, requirePlan('grow'), async (req, res) => {
    try {
      if (!isAdmin(req)) return res.status(403).json({ success: false, error: 'Admin only' });

      const { rows } = await pool.query(
        `${CERT_SELECT} WHERE vc.org_id = $1 ORDER BY volunteer_name, cert_type_name`,
        [req.orgId],
      );

      const escape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const header = ['Volunteer', 'Certification', 'Mandatory', 'Issue Date', 'Expiry Date', 'Status', 'Verified', 'Notes'];
      const lines  = [header.map(escape).join(',')];

      for (const r of rows) {
        const mapped = mapVolCert(r);
        lines.push([
          mapped.volunteerName, mapped.certTypeName,
          mapped.isMandatory ? 'Yes' : 'No',
          mapped.issueDate ?? '',
          mapped.expiryDate ?? '',
          mapped.status,
          mapped.verified ? 'Yes' : 'No',
          mapped.notes,
        ].map(escape).join(','));
      }

      const csv = lines.join('\r\n');
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="certifications-${Date.now()}.csv"`);
      res.send(csv);
    } catch (err) {
      console.error('[Certs] GET /export error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to export' });
    }
  });

  // GET /api/certifications/:id — available to all plans
  router.get('/:id', requireAuth, requirePlan('discover'), async (req, res) => {
    try {
      const { rows: [row] } = await pool.query(
        `${CERT_SELECT} WHERE vc.id = $1 AND vc.org_id = $2`,
        [req.params.id, req.orgId],
      );
      if (!row) return res.status(404).json({ success: false, error: 'Not found' });

      // Volunteer can only view own
      if (!isAdmin(req)) {
        const volId = req.user.volunteerId || req.user.sub;
        if (row.volunteer_id !== volId) return res.status(403).json({ success: false, error: 'Forbidden' });
      }
      res.json({ success: true, data: mapVolCert(row) });
    } catch (err) {
      console.error('[Certs] GET /:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch certification' });
    }
  });

  // POST /api/certifications
  router.post('/', requireAuth, requirePlan('grow'), async (req, res) => {
    try {
      const { volunteerId, certTypeId, issueDate, expiryDate, notes = '' } = req.body;

      // Non-admin can only add their own
      const effectiveVolId = isAdmin(req)
        ? volunteerId
        : (req.user.volunteerId || req.user.sub);

      if (!effectiveVolId) return res.status(400).json({ success: false, error: 'volunteerId required' });
      if (!certTypeId)     return res.status(400).json({ success: false, error: 'certTypeId required' });
      if (!issueDate)      return res.status(400).json({ success: false, error: 'issueDate required' });

      // Verify cert type belongs to org
      const { rows: [ct] } = await pool.query(
        `SELECT id, validity_days FROM certification_types WHERE id = $1 AND org_id = $2 AND is_active = TRUE`,
        [certTypeId, req.orgId],
      );
      if (!ct) return res.status(404).json({ success: false, error: 'Certification type not found' });

      // Compute expiry if not provided
      const finalExpiry = expiryDate || computeExpiry(issueDate, ct.validity_days);

      const { rows: [row] } = await pool.query(
        `INSERT INTO volunteer_certifications
           (org_id, volunteer_id, cert_type_id, issue_date, expiry_date, notes, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         RETURNING *`,
        [req.orgId, effectiveVolId, certTypeId, issueDate, finalExpiry || null, notes.trim(), req.user.id],
      );

      // Re-query to get joined fields
      const { rows: [joined] } = await pool.query(
        `${CERT_SELECT} WHERE vc.id = $1`,
        [row.id],
      );
      res.status(201).json({ success: true, data: mapVolCert(joined) });
    } catch (err) {
      console.error('[Certs] POST / error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to create certification' });
    }
  });

  // PUT /api/certifications/:id
  router.put('/:id', requireAuth, requirePlan('grow'), async (req, res) => {
    try {
      const { issueDate, expiryDate, notes, verified } = req.body;

      const { rows: [existing] } = await pool.query(
        `SELECT vc.*, ct.validity_days FROM volunteer_certifications vc
         JOIN certification_types ct ON ct.id = vc.cert_type_id
         WHERE vc.id = $1 AND vc.org_id = $2`,
        [req.params.id, req.orgId],
      );
      if (!existing) return res.status(404).json({ success: false, error: 'Not found' });

      // Volunteer can only update own
      if (!isAdmin(req)) {
        const volId = req.user.volunteerId || req.user.sub;
        if (existing.volunteer_id !== volId) return res.status(403).json({ success: false, error: 'Forbidden' });
      }

      const newIssueDate  = issueDate  ?? existing.issue_date;
      const newExpiryDate = expiryDate !== undefined
        ? (expiryDate || computeExpiry(newIssueDate, existing.validity_days))
        : existing.expiry_date;

      const verifiedBy = (verified === true && !existing.verified) ? req.user.id : existing.verified_by;
      const verifiedAt = (verified === true && !existing.verified) ? 'NOW()' : null;

      const { rows: [row] } = await pool.query(
        `UPDATE volunteer_certifications SET
           issue_date  = $3,
           expiry_date = $4,
           notes       = COALESCE($5, notes),
           verified    = COALESCE($6, verified),
           verified_by = $7,
           verified_at = CASE WHEN $6 = TRUE AND NOT verified THEN NOW() ELSE verified_at END,
           updated_at  = NOW()
         WHERE id = $1 AND org_id = $2
         RETURNING *`,
        [req.params.id, req.orgId, newIssueDate, newExpiryDate || null,
         notes?.trim() ?? null, verified !== undefined ? Boolean(verified) : null,
         verifiedBy || null],
      );

      const { rows: [joined] } = await pool.query(`${CERT_SELECT} WHERE vc.id = $1`, [row.id]);
      res.json({ success: true, data: mapVolCert(joined) });
    } catch (err) {
      console.error('[Certs] PUT /:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to update certification' });
    }
  });

  // DELETE /api/certifications/:id
  router.delete('/:id', requireAuth, requirePlan('grow'), async (req, res) => {
    try {
      const { rowCount } = await pool.query(
        `DELETE FROM volunteer_certifications WHERE id = $1 AND org_id = $2`,
        [req.params.id, req.orgId],
      );
      if (!rowCount) return res.status(404).json({ success: false, error: 'Not found' });
      res.json({ success: true });
    } catch (err) {
      console.error('[Certs] DELETE /:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to delete certification' });
    }
  });

  // ── Document upload ────────────────────────────────────────────────────────

  // POST /api/certifications/:id/document
  router.post('/:id/document', requireAuth, requirePlan('grow'), upload.single('file'), async (req, res) => {
    try {
      const { rows: [cert] } = await pool.query(
        `SELECT * FROM volunteer_certifications WHERE id = $1 AND org_id = $2`,
        [req.params.id, req.orgId],
      );
      if (!cert) return res.status(404).json({ success: false, error: 'Not found' });

      // Volunteer can only upload for own cert
      if (!isAdmin(req)) {
        const volId = req.user.volunteerId || req.user.sub;
        if (cert.volunteer_id !== volId) return res.status(403).json({ success: false, error: 'Forbidden' });
      }

      if (!req.file) return res.status(400).json({ success: false, error: 'No file provided' });

      let fileUrl = '';
      let fileName = req.file.originalname;

      if (supabase && SUPABASE_BUCKET) {
        const safeName   = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
        const storagePath = `certs/${req.orgId}/${req.params.id}-${Date.now()}-${safeName}`;
        const { error: uploadError } = await supabase.storage
          .from(SUPABASE_BUCKET)
          .upload(storagePath, req.file.buffer, {
            contentType: req.file.mimetype,
            upsert: true,
          });
        if (uploadError) {
          console.error('[Certs] Supabase upload error:', uploadError.message);
          return res.status(500).json({ success: false, error: 'File upload failed' });
        }
        const { data: signData } = await supabase.storage
          .from(SUPABASE_BUCKET)
          .createSignedUrl(storagePath, 60 * 60 * 24 * 365); // 1 year
        fileUrl = signData?.signedUrl ?? storagePath;
      } else {
        fileUrl = `/uploads/${req.params.id}-${fileName}`;
      }

      const { rows: [updated] } = await pool.query(
        `UPDATE volunteer_certifications
         SET document_url = $3, document_name = $4, updated_at = NOW()
         WHERE id = $1 AND org_id = $2 RETURNING *`,
        [req.params.id, req.orgId, fileUrl, fileName],
      );

      const { rows: [joined] } = await pool.query(`${CERT_SELECT} WHERE vc.id = $1`, [updated.id]);
      res.json({ success: true, data: mapVolCert(joined) });
    } catch (err) {
      console.error('[Certs] POST /:id/document error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to upload document' });
    }
  });

  // ── Bulk remind ────────────────────────────────────────────────────────────

  // POST /api/certifications/remind
  router.post('/remind', requireAuth, requirePlan('grow'), async (req, res) => {
    try {
      if (!isAdmin(req)) return res.status(403).json({ success: false, error: 'Admin only' });

      const { certIds } = req.body; // array of volunteer_certification IDs, or omit for all expiring
      let query;
      let params = [req.orgId];

      if (certIds && certIds.length > 0) {
        query = `${CERT_SELECT} WHERE vc.org_id = $1 AND vc.id = ANY($2::text[])`;
        params.push(certIds);
      } else {
        // Default: all certs expiring in 30 days or already expired
        query = `${CERT_SELECT} WHERE vc.org_id = $1
                 AND vc.expiry_date IS NOT NULL
                 AND vc.expiry_date <= CURRENT_DATE + INTERVAL '30 days'`;
      }

      const { rows } = await pool.query(query, params);
      let sent = 0;

      const { rows: [settings] } = await pool.query(
        `SELECT org_name FROM org_settings WHERE org_id = $1`,
        [req.orgId],
      );
      const orgName = settings?.org_name ?? 'Your organisation';

      for (const r of rows) {
        // volunteer_email is already included in CERT_SELECT via the volunteers JOIN
        if (!r.volunteer_email) continue;
        const mapped = mapVolCert(r);

        const expiresIn = mapped.expiryDate
          ? Math.floor((new Date(mapped.expiryDate) - new Date()) / (1000 * 60 * 60 * 24))
          : null;

        const subject = mapped.expiryDate
          ? `Reminder: ${mapped.certTypeName} expires in ${expiresIn} day${expiresIn !== 1 ? 's' : ''}`
          : `Reminder: Please upload your ${mapped.certTypeName} certification`;

        const body = [
          `Hi ${mapped.volunteerName},`,
          '',
          mapped.expiryDate
            ? `This is a reminder that your ${mapped.certTypeName} certification for ${orgName} expires on ${mapped.expiryDate}.`
            : `This is a reminder that your ${mapped.certTypeName} certification for ${orgName} has not been uploaded.`,
          '',
          'Please log in and update your certification to maintain compliance.',
        ].join('\n');

        await sendEmail(r.volunteer_email, subject, body).catch(() => {});
        sent++;
      }

      res.json({ success: true, data: { sent } });
    } catch (err) {
      console.error('[Certs] POST /remind error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to send reminders' });
    }
  });

  return router;
}

module.exports = { createCertificationsRouter };
