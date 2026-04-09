const express = require('express');
const crypto = require('crypto');

module.exports = function createIncidentsRouter({ pool, requireAuth, requirePlan, writeLimiter, logAudit, getOrgSettings, upload, storageEnabled, supabase, SUPABASE_BUCKET }) {
  const router = express.Router();

  // Helpers
  async function logHipaaAccess(req, action, resource, resourceId) {
    try {
      const s = await getOrgSettings(req.orgId);
      if (s.hipaa_mode_enabled) {
        logAudit({ req, category: 'hipaa', verb: action, resource, detail: `HIPAA access: ${action} ${resource} ${resourceId || ''}` });
      }
    } catch { /* non-fatal */ }
  }

  async function checkFeatureEnabled(orgId, flag) {
    const s = await getOrgSettings(orgId);
    return s[flag] === true;
  }

  // Mappers
  function mapIncident(r) {
    return {
      id: r.id, volunteerId: r.volunteer_id, eventId: r.event_id,
      volunteerName: r.first_name ? `${r.first_name} ${r.last_name}`.trim() : undefined,
      type: r.type, description: r.description, severity: r.severity,
      occurredAt: r.occurred_at, location: r.location, witnesses: r.witnesses,
      medicalAttention: r.medical_attention, reportedBy: r.reported_by,
      followUpRequired: r.follow_up_required, followUpNotes: r.follow_up_notes,
      status: r.status, createdAt: r.created_at, updatedAt: r.updated_at,
    };
  }

  function mapHealthCert(r) {
    return {
      id: r.id, volunteerId: r.volunteer_id,
      certType: r.cert_type, certName: r.cert_name,
      issuedDate: r.issued_date, expiryDate: r.expiry_date,
      issuedBy: r.issued_by, fileUrl: r.file_url, fileName: r.file_name,
      notes: r.notes, status: r.status,
      createdAt: r.created_at, updatedAt: r.updated_at,
    };
  }

  function mapInsuranceCert(r) {
    return {
      id: r.id, volunteerId: r.volunteer_id,
      insurer: r.insurer, policyNumber: r.policy_number, coverageType: r.coverage_type,
      startDate: r.start_date, expiryDate: r.expiry_date,
      fileUrl: r.file_url, fileName: r.file_name, fileSize: r.file_size,
      notes: r.notes, uploadedAt: r.uploaded_at,
    };
  }

  // ── Incidents ──────────────────────────────────────────────────────────────────

  router.get('/incidents', requireAuth, requirePlan('flow'), async (req, res) => {
    try {
      if (!await checkFeatureEnabled(req.orgId, 'incident_reporting_enabled')) return res.status(403).json({ success: false, error: 'Incident reporting not enabled' });
      await logHipaaAccess(req, 'list', 'incidents', null);
      const { rows } = await pool.query(
        `SELECT i.*, v.first_name, v.last_name
         FROM incidents i
         LEFT JOIN volunteers v ON v.id = i.volunteer_id
         WHERE i.org_id = $1
         ORDER BY i.occurred_at DESC`,
        [req.orgId]
      );
      res.json({ success: true, data: rows.map(r => mapIncident(r)) });
    } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
  });

  router.get('/volunteers/:id/incidents', requireAuth, async (req, res) => {
    try {
      if (!await checkFeatureEnabled(req.orgId, 'incident_reporting_enabled')) return res.status(403).json({ success: false, error: 'Incident reporting not enabled' });
      await logHipaaAccess(req, 'view', 'incidents', req.params.id);
      const { rows } = await pool.query(
        'SELECT * FROM incidents WHERE org_id=$1 AND volunteer_id=$2 ORDER BY occurred_at DESC',
        [req.orgId, req.params.id]
      );
      res.json({ success: true, data: rows.map(r => mapIncident(r)) });
    } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
  });

  router.post('/volunteers/:id/incidents', requireAuth, writeLimiter, async (req, res) => {
    try {
      if (!await checkFeatureEnabled(req.orgId, 'incident_reporting_enabled')) return res.status(403).json({ success: false, error: 'Incident reporting not enabled' });
      const { type, description, severity, occurredAt, location, witnesses, medicalAttention, reportedBy, followUpRequired, followUpNotes } = req.body;
      if (!description?.trim()) return res.status(400).json({ success: false, error: 'Description required' });
      const id = crypto.randomUUID();
      await pool.query(
        `INSERT INTO incidents (id, org_id, volunteer_id, type, description, severity, occurred_at, location, witnesses, medical_attention, reported_by, follow_up_required, follow_up_notes, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'open')`,
        [id, req.orgId, req.params.id, type || 'injury', description.trim(), severity || 'minor',
         occurredAt || new Date().toISOString(), location || '', witnesses || '',
         medicalAttention === true, reportedBy || '', followUpRequired === true, followUpNotes || '']
      );
      await logHipaaAccess(req, 'create', 'incident', id);
      logAudit({ req, category: 'compliance', verb: 'created', resource: 'Incident', detail: `Incident reported for volunteer ${req.params.id}: ${(description || '').slice(0, 80)}` });
      const { rows } = await pool.query('SELECT * FROM incidents WHERE id=$1', [id]);
      res.json({ success: true, data: mapIncident(rows[0]) });
    } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
  });

  router.patch('/incidents/:id', requireAuth, requirePlan('flow'), writeLimiter, async (req, res) => {
    try {
      const { rows: existing } = await pool.query('SELECT * FROM incidents WHERE id=$1 AND org_id=$2', [req.params.id, req.orgId]);
      if (!existing.length) return res.status(404).json({ success: false, error: 'Not found' });
      const cur = existing[0];
      const next = {
        type:              req.body.type              ?? cur.type,
        description:       req.body.description       ?? cur.description,
        severity:          req.body.severity          ?? cur.severity,
        occurred_at:       req.body.occurredAt        ?? cur.occurred_at,
        location:          req.body.location          ?? cur.location,
        witnesses:         req.body.witnesses         ?? cur.witnesses,
        medical_attention: req.body.medicalAttention  !== undefined ? req.body.medicalAttention === true : cur.medical_attention,
        reported_by:       req.body.reportedBy        ?? cur.reported_by,
        follow_up_required: req.body.followUpRequired !== undefined ? req.body.followUpRequired === true : cur.follow_up_required,
        follow_up_notes:   req.body.followUpNotes     ?? cur.follow_up_notes,
        status:            req.body.status            ?? cur.status,
      };
      await pool.query(
        `UPDATE incidents SET type=$2, description=$3, severity=$4, occurred_at=$5, location=$6, witnesses=$7,
           medical_attention=$8, reported_by=$9, follow_up_required=$10, follow_up_notes=$11, status=$12, updated_at=NOW()
         WHERE id=$1`,
        [req.params.id, next.type, next.description, next.severity, next.occurred_at, next.location, next.witnesses,
         next.medical_attention, next.reported_by, next.follow_up_required, next.follow_up_notes, next.status]
      );
      await logHipaaAccess(req, 'update', 'incident', req.params.id);
      logAudit({ req, category: 'compliance', verb: 'updated', resource: 'Incident', detail: `Incident ${req.params.id} updated: status=${next.status}` });
      const { rows } = await pool.query('SELECT * FROM incidents WHERE id=$1', [req.params.id]);
      res.json({ success: true, data: mapIncident(rows[0]) });
    } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
  });

  router.delete('/incidents/:id', requireAuth, requirePlan('flow'), writeLimiter, async (req, res) => {
    try {
      const { rows } = await pool.query('SELECT id FROM incidents WHERE id=$1 AND org_id=$2', [req.params.id, req.orgId]);
      if (!rows.length) return res.status(404).json({ success: false, error: 'Not found' });
      await pool.query('DELETE FROM incidents WHERE id=$1', [req.params.id]);
      logAudit({ req, category: 'compliance', verb: 'deleted', resource: 'Incident', detail: `Incident ${req.params.id} deleted` });
      res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
  });

  // ── Health certifications ──────────────────────────────────────────────────────

  router.get('/volunteers/:id/health-certs', requireAuth, async (req, res) => {
    try {
      if (!await checkFeatureEnabled(req.orgId, 'health_certs_enabled')) return res.status(403).json({ success: false, error: 'Health certs not enabled' });
      await logHipaaAccess(req, 'view', 'health_certs', req.params.id);
      const { rows } = await pool.query(
        'SELECT * FROM health_certs WHERE org_id=$1 AND volunteer_id=$2 ORDER BY created_at DESC',
        [req.orgId, req.params.id]
      );
      res.json({ success: true, data: rows.map(r => mapHealthCert(r)) });
    } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
  });

  router.post('/volunteers/:id/health-certs', requireAuth, writeLimiter, async (req, res) => {
    try {
      if (!await checkFeatureEnabled(req.orgId, 'health_certs_enabled')) return res.status(403).json({ success: false, error: 'Health certs not enabled' });
      const { certType, certName, issuedDate, expiryDate, issuedBy, fileUrl, fileName, notes } = req.body;
      if (!certName?.trim()) return res.status(400).json({ success: false, error: 'Cert name required' });
      const id = crypto.randomUUID();
      await pool.query(
        `INSERT INTO health_certs (id, org_id, volunteer_id, cert_type, cert_name, issued_date, expiry_date, issued_by, file_url, file_name, notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [id, req.orgId, req.params.id, certType || 'vaccination', certName.trim(),
         issuedDate || '', expiryDate || '', issuedBy || '', fileUrl || '', fileName || '', notes || '']
      );
      await logHipaaAccess(req, 'create', 'health_cert', id);
      logAudit({ req, category: 'compliance', verb: 'created', resource: 'HealthCert', detail: `Health cert added for volunteer ${req.params.id}: ${certName}` });
      const { rows } = await pool.query('SELECT * FROM health_certs WHERE id=$1', [id]);
      res.json({ success: true, data: mapHealthCert(rows[0]) });
    } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
  });

  router.patch('/health-certs/:id', requireAuth, writeLimiter, async (req, res) => {
    try {
      const { rows: existing } = await pool.query('SELECT * FROM health_certs WHERE id=$1 AND org_id=$2', [req.params.id, req.orgId]);
      if (!existing.length) return res.status(404).json({ success: false, error: 'Not found' });
      const cur = existing[0];
      await pool.query(
        `UPDATE health_certs SET cert_type=$2, cert_name=$3, issued_date=$4, expiry_date=$5, issued_by=$6, file_url=$7, file_name=$8, notes=$9, status=$10, updated_at=NOW()
         WHERE id=$1`,
        [req.params.id,
         req.body.certType   ?? cur.cert_type,   req.body.certName    ?? cur.cert_name,
         req.body.issuedDate ?? cur.issued_date,  req.body.expiryDate  ?? cur.expiry_date,
         req.body.issuedBy   ?? cur.issued_by,    req.body.fileUrl     ?? cur.file_url,
         req.body.fileName   ?? cur.file_name,    req.body.notes       ?? cur.notes,
         req.body.status     ?? cur.status]
      );
      await logHipaaAccess(req, 'update', 'health_cert', req.params.id);
      const { rows } = await pool.query('SELECT * FROM health_certs WHERE id=$1', [req.params.id]);
      res.json({ success: true, data: mapHealthCert(rows[0]) });
    } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
  });

  router.delete('/health-certs/:id', requireAuth, writeLimiter, async (req, res) => {
    try {
      const { rows } = await pool.query('SELECT id FROM health_certs WHERE id=$1 AND org_id=$2', [req.params.id, req.orgId]);
      if (!rows.length) return res.status(404).json({ success: false, error: 'Not found' });
      await pool.query('DELETE FROM health_certs WHERE id=$1', [req.params.id]);
      logAudit({ req, category: 'compliance', verb: 'deleted', resource: 'HealthCert', detail: `Health cert ${req.params.id} deleted` });
      res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
  });

  // ── Insurance certificates ─────────────────────────────────────────────────────

  router.get('/volunteers/:id/insurance-certs', requireAuth, async (req, res) => {
    try {
      if (!await checkFeatureEnabled(req.orgId, 'insurance_certs_enabled')) return res.status(403).json({ success: false, error: 'Insurance certs not enabled' });
      const { rows } = await pool.query(
        'SELECT * FROM volunteer_insurance_certs WHERE org_id=$1 AND volunteer_id=$2 ORDER BY uploaded_at DESC',
        [req.orgId, req.params.id]
      );
      res.json({ success: true, data: rows.map(r => mapInsuranceCert(r)) });
    } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
  });

  router.post('/volunteers/:id/insurance-certs', requireAuth, writeLimiter, upload.single('file'), async (req, res) => {
    try {
      if (!await checkFeatureEnabled(req.orgId, 'insurance_certs_enabled')) return res.status(403).json({ success: false, error: 'Insurance certs not enabled' });
      const { insurer, policyNumber, coverageType, startDate, expiryDate, notes } = req.body;
      let fileUrl = '', fileName = '', fileSize = 0;
      if (req.file && storageEnabled) {
        const ext = req.file.originalname.split('.').pop();
        const key = `insurance-certs/${req.orgId}/${req.params.id}/${Date.now()}.${ext}`;
        const { error } = await supabase.storage.from(SUPABASE_BUCKET).upload(key, req.file.buffer, { contentType: req.file.mimetype, upsert: false });
        if (!error) {
          const { data } = supabase.storage.from(SUPABASE_BUCKET).getPublicUrl(key);
          fileUrl = data?.publicUrl || '';
          fileName = req.file.originalname;
          fileSize = req.file.size;
        }
      }
      const id = crypto.randomUUID();
      await pool.query(
        `INSERT INTO volunteer_insurance_certs (id, org_id, volunteer_id, insurer, policy_number, coverage_type, start_date, expiry_date, file_url, file_name, file_size, notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [id, req.orgId, req.params.id, insurer || '', policyNumber || '', coverageType || '', startDate || '', expiryDate || '', fileUrl, fileName, fileSize, notes || '']
      );
      logAudit({ req, category: 'compliance', verb: 'created', resource: 'InsuranceCert', detail: `Insurance cert added for volunteer ${req.params.id}` });
      const { rows } = await pool.query('SELECT * FROM volunteer_insurance_certs WHERE id=$1', [id]);
      res.json({ success: true, data: mapInsuranceCert(rows[0]) });
    } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
  });

  router.delete('/insurance-certs/:id', requireAuth, writeLimiter, async (req, res) => {
    try {
      const { rows } = await pool.query('SELECT id FROM volunteer_insurance_certs WHERE id=$1 AND org_id=$2', [req.params.id, req.orgId]);
      if (!rows.length) return res.status(404).json({ success: false, error: 'Not found' });
      await pool.query('DELETE FROM volunteer_insurance_certs WHERE id=$1', [req.params.id]);
      logAudit({ req, category: 'compliance', verb: 'deleted', resource: 'InsuranceCert', detail: `Insurance cert ${req.params.id} deleted` });
      res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
  });

  return router;
};
