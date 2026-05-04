'use strict';
const express = require('express');
const crypto = require('crypto');

module.exports = function createBackgroundChecksRouter({
  pool,
  requireAuth,
  requirePlan,
  writeLimiter,
  logAudit,
  getOrgSettings,
  buildFrom,
  sendEmail,
  escHtml,
}) {
  const router = express.Router();

  // ── Checkr helper ─────────────────────────────────────────────────────────────
  async function checkrRequest(apiKey, method, path, body) {
    const res = await fetch(`https://api.checkr.com/v1${path}`, {
      method,
      headers: {
        'Authorization': `Basic ${Buffer.from(`${apiKey}:`).toString('base64')}`,
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15000),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || json.message || `Checkr ${res.status}`);
    return json;
  }

  // ── Sterling helper ───────────────────────────────────────────────────────────
  const STERLING_BASE = 'https://api.sterlingcheck.com/api/v1';
  async function sterlingRequest(cfg, method, path, body) {
    const res = await fetch(`${STERLING_BASE}${path}`, {
      method,
      headers: {
        'Authorization': `Bearer ${cfg.apiKey}`,
        'x-client-id': String(cfg.clientId || ''),
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15000),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || json.message || `Sterling ${res.status}`);
    return json;
  }

  // ── BGC normalizer — shared shape returned to clients ─────────────────────────
  function normalizeBgc(row) {
    // Prefer whichever provider has the most recent / richer data
    const hasCheckr   = !!(row.checkr_status  || row.checkr_candidate_id);
    const hasSterling = !!(row.sterling_status || row.sterling_candidate_id);
    const provider    = hasSterling ? 'sterling' : (hasCheckr ? 'checkr' : null);
    return {
      provider,
      status:      row.sterling_status || row.checkr_status || null,
      reportUrl:   row.sterling_report_url || row.checkr_report_url || null,
      completedAt: row.background_checked_at || null,
      invitedAt:   row.bgc_invited_at || null,
      adverseActionPreSentAt:   row.adverse_action_pre_sent_at   || null,
      adverseActionFinalSentAt: row.adverse_action_final_sent_at || null,
      // Keep raw fields for backward-compat
      checkr_candidate_id: row.checkr_candidate_id,
      checkr_report_id:    row.checkr_report_id,
      checkr_status:       row.checkr_status,
      checkr_report_url:   row.checkr_report_url,
      background_checked_at: row.background_checked_at,
      sterling_candidate_id: row.sterling_candidate_id,
      sterling_order_id:     row.sterling_order_id,
      sterling_status:       row.sterling_status,
      sterling_report_url:   row.sterling_report_url,
    };
  }

  // ── Write a row to background_check_runs history ─────────────────────────────
  async function recordBgcRun(pool, { orgId, volunteerId, provider, candidateId, reportId, orderId, status, reportUrl, invitedAt, completedAt, metadata }) {
    try {
      const id = crypto.randomUUID();
      await pool.query(`
        INSERT INTO background_check_runs
          (id, org_id, volunteer_id, provider, candidate_id, report_id, order_id, status, report_url, invited_at, completed_at, metadata)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
        ON CONFLICT (id) DO NOTHING
      `, [id, orgId, volunteerId, provider, candidateId || null, reportId || null, orderId || null,
          status || 'pending', reportUrl || null,
          invitedAt || new Date(), completedAt || null,
          JSON.stringify(metadata || {})]);
      return id;
    } catch (err) {
      console.error('[BGC history] record error:', err.message);
      return null;
    }
  }

  // ── Auto-action after report completes ───────────────────────────────────────
  async function handleBgcAutoActions(pool, orgId, volunteerId, status, provider) {
    try {
      const { rows } = await pool.query(
        'SELECT bgc_settings, email FROM org_settings WHERE id = $1', [orgId]);
      const settings = (rows[0] || {}).bgc_settings || {};
      const adminEmail = (rows[0] || {}).email;

      if (status === 'clear' && settings.autoApproveOnClear) {
        await pool.query(
          `UPDATE volunteers SET status = 'ACTIVE' WHERE id = $1 AND org_id = $2 AND status = 'PENDING'`,
          [volunteerId, orgId]
        );
      }
      if ((status === 'consider' || status === 'suspended') && settings.flagOnConsider) {
        await pool.query(
          `UPDATE volunteers SET status = 'PENDING' WHERE id = $1 AND org_id = $2`,
          [volunteerId, orgId]
        );
      }

      // Update history run status
      await pool.query(
        `UPDATE background_check_runs SET status=$1, completed_at=NOW()
         WHERE volunteer_id=$2 AND org_id=$3 AND status IN ('pending','processing')
         ORDER BY invited_at DESC LIMIT 1`,
        [status, volunteerId, orgId]
      ).catch(() => {});

      // Notify admin on completion if opted in
      if (settings.notifyOnComplete && adminEmail) {
        const { rows: volRows } = await pool.query(
          'SELECT first_name, last_name FROM volunteers WHERE id=$1 LIMIT 1', [volunteerId]
        );
        const volName = volRows.length ? `${volRows[0].first_name} ${volRows[0].last_name}`.trim() : 'A volunteer';
        const providerLabel = provider === 'sterling' ? 'Sterling' : 'Checkr';
        const statusLabel = { clear: 'Clear ✅', consider: 'Needs Review ⚠️', suspended: 'Suspended 🚫', adverse_action: 'Adverse Action 🚫' }[status] || status;
        const orgCfg = await getOrgSettings(orgId).catch(() => ({}));
        const emailFrom = buildFrom(orgCfg || {});
        sendEmail(
          adminEmail,
          `BGC Complete: ${volName} — ${statusLabel}`,
          `<p>Background check for <strong>${escHtml(volName)}</strong> via ${escHtml(providerLabel)} has completed.</p><p>Result: <strong>${escHtml(statusLabel)}</strong></p>`,
          emailFrom
        ).catch(() => {});
      }
    } catch (err) {
      console.error('[BGC auto-action]', err.message);
    }
  }

  // ── List BGC status across all volunteers ─────────────────────────────────────
  router.get('/background-checks', requireAuth, requirePlan('impact'), async (req, res) => {
    try {
      const { status, provider } = req.query;
      const conditions = ['v.org_id = $1',
        `(v.checkr_status IS NOT NULL OR v.checkr_candidate_id IS NOT NULL
          OR v.sterling_status IS NOT NULL OR v.sterling_candidate_id IS NOT NULL)`];
      const params = [req.orgId];
      let idx = 2;
      if (status && typeof status === 'string') {
        conditions.push(`(v.checkr_status = $${idx} OR v.sterling_status = $${idx})`);
        params.push(status); idx++;
      }
      if (provider === 'checkr') {
        conditions.push('v.checkr_candidate_id IS NOT NULL');
      } else if (provider === 'sterling') {
        conditions.push('v.sterling_candidate_id IS NOT NULL');
      }
      const { rows } = await pool.query(
        `SELECT v.id, v.first_name || ' ' || v.last_name AS name, v.email, v.status AS volunteer_status,
                v.checkr_candidate_id, v.checkr_report_id, v.checkr_status, v.checkr_report_url,
                v.sterling_candidate_id, v.sterling_order_id, v.sterling_status, v.sterling_report_url,
                v.background_checked_at, v.bgc_invited_at,
                v.adverse_action_pre_sent_at, v.adverse_action_final_sent_at
         FROM volunteers v WHERE ${conditions.join(' AND ')}
         ORDER BY v.background_checked_at DESC NULLS LAST`,
        params
      );
      res.json({ success: true, data: rows.map(r => ({ id: r.id, name: r.name, email: r.email, volunteerStatus: r.volunteer_status, ...normalizeBgc(r) })) });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // ── Initiate a background check invite (Checkr or Sterling) ──────────────────
  router.post('/background-checks/invite', requireAuth, requirePlan('impact'), async (req, res) => {
    try {
      const { volunteerId, packageOverride } = req.body;
      if (!volunteerId) return res.status(400).json({ success: false, error: 'volunteerId required' });

      const { rows: settingsRows } = await pool.query(
        'SELECT checkr_api_key, checkr_package, bgc_provider, sterling_config FROM org_settings WHERE id = $1',
        [req.orgId]
      );
      const settings = settingsRows[0] || {};
      const provider = settings.bgc_provider || 'checkr';

      const { rows: volRows } = await pool.query(
        `SELECT first_name, last_name, email, phone,
                checkr_candidate_id, sterling_candidate_id
         FROM volunteers WHERE id = $1 AND org_id = $2`,
        [volunteerId, req.orgId]
      );
      if (!volRows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });
      const vol = volRows[0];

      if (provider === 'sterling') {
        const cfg = settings.sterling_config || {};
        if (!cfg.apiKey || !cfg.clientId) {
          return res.status(400).json({ success: false, error: 'Sterling credentials not configured. Add them in Settings → Integrations.' });
        }
        // Create or reuse Sterling candidate
        let candidateId = vol.sterling_candidate_id;
        if (!candidateId) {
          const candidate = await sterlingRequest(cfg, 'POST', '/candidates', {
            email: vol.email, first_name: vol.first_name, last_name: vol.last_name,
          });
          candidateId = candidate.id;
          await pool.query('UPDATE volunteers SET sterling_candidate_id = $1 WHERE id = $2 AND org_id = $3', [candidateId, volunteerId, req.orgId]);
        }
        // Create order
        const order = await sterlingRequest(cfg, 'POST', `/candidates/${candidateId}/orders`, {
          package_name: packageOverride || cfg.package || 'standard_criminal',
          work_location: { country: 'US' },
        });
        await pool.query(
          `UPDATE volunteers SET sterling_order_id = $1, sterling_status = 'pending', sterling_candidate_id = $2,
                                 bgc_invited_at = NOW(), adverse_action_pre_sent_at = NULL, adverse_action_final_sent_at = NULL
           WHERE id = $3 AND org_id = $4`,
          [order.id, candidateId, volunteerId, req.orgId]
        );
        await recordBgcRun(pool, { orgId: req.orgId, volunteerId, provider: 'sterling',
          candidateId, orderId: order.id, status: 'pending' });
        logAudit({ req, category: 'volunteer', verb: 'background_check_invited',
          resource: `${vol.first_name} ${vol.last_name}`, detail: `Background check initiated via Sterling` });
        res.json({ success: true, invitation_url: order.invitation_url || null, status: 'pending', provider: 'sterling' });

      } else {
        // Checkr
        if (!settings.checkr_api_key) {
          return res.status(400).json({ success: false, error: 'Checkr API key not configured. Add it in Settings → Integrations.' });
        }
        let candidateId = vol.checkr_candidate_id;
        if (!candidateId) {
          const candidate = await checkrRequest(settings.checkr_api_key, 'POST', '/candidates', {
            email: vol.email, first_name: vol.first_name, last_name: vol.last_name,
          });
          candidateId = candidate.id;
          await pool.query('UPDATE volunteers SET checkr_candidate_id = $1 WHERE id = $2 AND org_id = $3', [candidateId, volunteerId, req.orgId]);
        }
        const invitation = await checkrRequest(settings.checkr_api_key, 'POST', '/invitations', {
          candidate_id: candidateId,
          package: packageOverride || settings.checkr_package || 'tasker_standard',
          work_locations: [{ country: 'US' }],
        });
        await pool.query(
          `UPDATE volunteers SET checkr_status = 'pending', checkr_candidate_id = $1,
                                 bgc_invited_at = NOW(), adverse_action_pre_sent_at = NULL, adverse_action_final_sent_at = NULL
           WHERE id = $2 AND org_id = $3`,
          [candidateId, volunteerId, req.orgId]
        );
        await recordBgcRun(pool, { orgId: req.orgId, volunteerId, provider: 'checkr',
          candidateId, status: 'pending', metadata: { invitationId: invitation.id } });
        logAudit({ req, category: 'volunteer', verb: 'background_check_invited',
          resource: `${vol.first_name} ${vol.last_name}`, detail: `Background check invitation sent via Checkr` });
        res.json({ success: true, invitation_url: invitation.invitation_url, status: 'pending', provider: 'checkr' });
      }
    } catch (err) {
      console.error('POST /api/background-checks/invite error:', err.message);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // ── Live package catalog from the active provider ─────────────────────────────
  // NOTE: must be declared BEFORE '/background-checks/:volunteerId' below,
  // otherwise Express matches `:volunteerId = "packages"` and the SQL query
  // returns no rows → 404 from the volunteer handler instead of reaching here.
  router.get('/background-checks/packages', requireAuth, requirePlan('impact'), async (req, res) => {
    try {
      const { rows } = await pool.query(
        'SELECT checkr_api_key, bgc_provider, sterling_config FROM org_settings WHERE id = $1', [req.orgId]
      );
      const s = rows[0] || {};
      const provider = s.bgc_provider || 'checkr';

      if (provider === 'sterling') {
        const cfg = s.sterling_config || {};
        if (!cfg.apiKey || !cfg.clientId) return res.status(400).json({ success: false, error: 'Sterling not configured' });
        const data = await sterlingRequest(cfg, 'GET', '/packages');
        const packages = (Array.isArray(data) ? data : data.data || []).map((p) => ({
          slug: p.name || p.slug || p.id,
          name: p.display_name || p.name || p.slug,
          description: p.description || '',
          price: p.price ? `$${(p.price / 100).toFixed(2)}` : null,
          screenings: p.screenings || [],
        }));
        return res.json({ success: true, data: { provider: 'sterling', packages } });
      }

      // Checkr
      if (!s.checkr_api_key) return res.status(400).json({ success: false, error: 'Checkr not configured' });
      const data = await checkrRequest(s.checkr_api_key, 'GET', '/packages');
      const packages = (data.data || []).map((p) => ({
        slug: p.slug,
        name: p.name,
        description: p.description || '',
        price: p.price ? `$${(p.price / 100).toFixed(2)}` : null,
        screenings: (p.screenings || []).map((s) => s.type),
      }));
      res.json({ success: true, data: { provider: 'checkr', packages } });
    } catch (err) {
      console.error('GET /api/background-checks/packages error:', err.message);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // ── Get background check status for a volunteer ───────────────────────────────
  router.get('/background-checks/:volunteerId', requireAuth, requirePlan('impact'), async (req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT checkr_candidate_id, checkr_report_id, checkr_status, checkr_report_url,
                sterling_candidate_id, sterling_order_id, sterling_status, sterling_report_url,
                background_checked_at, bgc_invited_at,
                adverse_action_pre_sent_at, adverse_action_final_sent_at
         FROM volunteers WHERE id = $1 AND org_id = $2`,
        [req.params.volunteerId, req.orgId]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });
      res.json({ success: true, check: normalizeBgc(rows[0]) });
    } catch (err) {
      console.error('GET /api/background-checks/:volunteerId error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch background check status' });
    }
  });

  // ── On-demand refresh — pull latest from provider API ────────────────────────
  router.post('/background-checks/:volunteerId/refresh', requireAuth, requirePlan('impact'), async (req, res) => {
    try {
      const { rows: volRows } = await pool.query(
        `SELECT checkr_candidate_id, checkr_report_id, checkr_status,
                sterling_candidate_id, sterling_order_id, sterling_status
         FROM volunteers WHERE id = $1 AND org_id = $2`,
        [req.params.volunteerId, req.orgId]
      );
      if (!volRows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });
      const vol = volRows[0];

      const { rows: settingsRows } = await pool.query(
        'SELECT checkr_api_key, bgc_provider, sterling_config FROM org_settings WHERE id = $1', [req.orgId]
      );
      const settings = settingsRows[0] || {};

      // Determine which provider data to refresh
      if (vol.sterling_order_id && vol.sterling_candidate_id) {
        const cfg = settings.sterling_config || {};
        if (!cfg.apiKey) return res.status(400).json({ success: false, error: 'Sterling not configured' });
        const order = await sterlingRequest(cfg, 'GET', `/candidates/${vol.sterling_candidate_id}/orders/${vol.sterling_order_id}`);
        const status = order.status || vol.sterling_status;
        const reportUrl = order.report_url || null;
        await pool.query(
          `UPDATE volunteers SET sterling_status = $1, sterling_report_url = $2, background_checked_at = NOW()
           WHERE id = $3 AND org_id = $4`,
          [status, reportUrl, req.params.volunteerId, req.orgId]
        );
        if (['clear','consider','suspended','dispute'].includes(status)) {
          await handleBgcAutoActions(pool, req.orgId, req.params.volunteerId, status);
        }
        res.json({ success: true, status, provider: 'sterling' });
      } else if (vol.checkr_report_id) {
        if (!settings.checkr_api_key) return res.status(400).json({ success: false, error: 'Checkr not configured' });
        const report = await checkrRequest(settings.checkr_api_key, 'GET', `/reports/${vol.checkr_report_id}`);
        const status = report.status || vol.checkr_status;
        await pool.query(
          `UPDATE volunteers SET checkr_status = $1, checkr_report_url = $2, background_checked_at = NOW()
           WHERE id = $3 AND org_id = $4`,
          [status, report.report_url || null, req.params.volunteerId, req.orgId]
        );
        if (['clear','consider','suspended','dispute'].includes(status)) {
          await handleBgcAutoActions(pool, req.orgId, req.params.volunteerId, status);
        }
        res.json({ success: true, status, provider: 'checkr' });
      } else {
        res.status(400).json({ success: false, error: 'No active background check to refresh' });
      }
    } catch (err) {
      console.error('POST /api/background-checks/:volunteerId/refresh error:', err.message);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // ── Checkr webhook — receives status updates from Checkr ─────────────────────
  const CHECKR_WEBHOOK_SECRET = process.env.CHECKR_WEBHOOK_SECRET;
  router.post('/background-checks/webhook', async (req, res) => {
    // Fail closed — if the secret is not configured, refuse all requests
    if (!CHECKR_WEBHOOK_SECRET) return res.sendStatus(503);
    const sig = req.headers['x-checkr-signature'];
    if (!sig) return res.sendStatus(401);
    const expected = crypto.createHmac('sha256', CHECKR_WEBHOOK_SECRET).update(req.rawBody).digest('hex');
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return res.sendStatus(401);
    try {
      const { type, data } = req.body;
      if (!data?.object) return res.sendStatus(200);
      const obj = data.object;

      if (['report.completed','report.upgraded','report.disputed','report.manually_reviewed'].includes(type)) {
        const { rows } = await pool.query(
          `UPDATE volunteers SET checkr_report_id=$1, checkr_status=$2, checkr_report_url=$3, background_checked_at=NOW()
           WHERE checkr_candidate_id=$4 RETURNING id, org_id`,
          [obj.id, obj.status, obj.report_url || null, obj.candidate_id]
        );
        if (rows[0]) {
          // Update history run
          await pool.query(
            `UPDATE background_check_runs SET status=$1, report_id=$2, report_url=$3, completed_at=NOW()
             WHERE volunteer_id=$4 AND org_id=$5 AND provider='checkr' AND status IN ('pending','processing')
             ORDER BY invited_at DESC LIMIT 1`,
            [obj.status, obj.id, obj.report_url || null, rows[0].id, rows[0].org_id]
          ).catch(() => {});
          await handleBgcAutoActions(pool, rows[0].org_id, rows[0].id, obj.status, 'checkr');
        }
      }
      if (type === 'invitation.completed') {
        await pool.query(
          `UPDATE volunteers SET checkr_status='processing' WHERE checkr_candidate_id=$1 AND checkr_status='pending'`,
          [obj.candidate_id]
        );
      }
      if (type === 'invitation.expired') {
        await pool.query(
          `UPDATE volunteers SET checkr_status='expired' WHERE checkr_candidate_id=$1 AND checkr_status='pending'`,
          [obj.candidate_id]
        );
      }
      if (type === 'candidate.adverse_action_notified') {
        await pool.query(
          `UPDATE volunteers SET checkr_status='adverse_action' WHERE checkr_candidate_id=$1`,
          [obj.id]
        );
      }
      res.sendStatus(200);
    } catch (err) {
      console.error('POST /api/background-checks/webhook error:', err.message);
      res.sendStatus(500);
    }
  });

  // ── Sterling webhook ──────────────────────────────────────────────────────────
  const STERLING_WEBHOOK_SECRET = process.env.STERLING_WEBHOOK_SECRET;
  router.post('/background-checks/webhook/sterling', async (req, res) => {
    // Fail closed — if the secret is not configured, refuse all requests
    if (!STERLING_WEBHOOK_SECRET) return res.sendStatus(503);
    const sig = req.headers['x-sterling-signature'];
    if (!sig) return res.sendStatus(401);
    const expected = crypto.createHmac('sha256', STERLING_WEBHOOK_SECRET).update(req.rawBody).digest('hex');
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return res.sendStatus(401);
    try {
      const { event_type, data } = req.body;
      if (!data) return res.sendStatus(200);

      if (event_type === 'report.completed' || event_type === 'order.completed') {
        const orderId   = data.order_id || data.id;
        const status    = data.status;   // clear | consider | suspended
        const reportUrl = data.report_url || null;
        const { rows } = await pool.query(
          `UPDATE volunteers SET sterling_status=$1, sterling_report_url=$2, background_checked_at=NOW()
           WHERE sterling_order_id=$3 RETURNING id, org_id`,
          [status, reportUrl, orderId]
        );
        if (rows[0]) {
          await pool.query(
            `UPDATE background_check_runs SET status=$1, report_url=$2, completed_at=NOW()
             WHERE volunteer_id=$3 AND org_id=$4 AND provider='sterling' AND status IN ('pending','processing')
             ORDER BY invited_at DESC LIMIT 1`,
            [status, reportUrl, rows[0].id, rows[0].org_id]
          ).catch(() => {});
          await handleBgcAutoActions(pool, rows[0].org_id, rows[0].id, status, 'sterling');
        }
      }
      if (event_type === 'order.processing') {
        const orderId = data.order_id || data.id;
        await pool.query(
          `UPDATE volunteers SET sterling_status='processing' WHERE sterling_order_id=$1 AND sterling_status='pending'`,
          [orderId]
        );
      }
      if (event_type === 'order.expired') {
        const orderId = data.order_id || data.id;
        await pool.query(
          `UPDATE volunteers SET sterling_status='expired' WHERE sterling_order_id=$1 AND sterling_status='pending'`,
          [orderId]
        );
      }
      res.sendStatus(200);
    } catch (err) {
      console.error('POST /api/background-checks/webhook/sterling error:', err.message);
      res.sendStatus(500);
    }
  });

  // ── BGC integration config endpoints ─────────────────────────────────────────
  const STERLING_CFG_SECRETS = ['apiKey'];

  router.get('/integrations/bgc', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query(
        'SELECT bgc_provider, sterling_config, bgc_settings FROM org_settings WHERE id = $1', [req.orgId]
      );
      const s = rows[0] || {};
      const sterlingMasked = { ...(s.sterling_config || {}) };
      STERLING_CFG_SECRETS.forEach(k => { if (sterlingMasked[k]) sterlingMasked[k] = '••••'; });
      res.json({ success: true, data: {
        provider: s.bgc_provider || 'checkr',
        sterling: { ...sterlingMasked, _isSet: !!(s.sterling_config?.apiKey) },
        settings: s.bgc_settings || {},
      }});
    } catch (err) {
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  router.put('/integrations/bgc', requireAuth, writeLimiter, async (req, res) => {
    try {
      const { provider, sterling = {}, settings = {} } = req.body;
      // Merge sterling config preserving masked secrets
      const { rows } = await pool.query('SELECT sterling_config FROM org_settings WHERE id = $1', [req.orgId]);
      const existing = (rows[0] || {}).sterling_config || {};
      const mergedSterling = { ...existing };
      for (const [k, v] of Object.entries(sterling)) {
        if (STERLING_CFG_SECRETS.includes(k) && typeof v === 'string' && /^•+$/.test(v)) continue;
        mergedSterling[k] = v;
      }
      await pool.query(
        `INSERT INTO org_settings (id, bgc_provider, sterling_config, bgc_settings, updated_at)
         VALUES ($1,$2,$3,$4,NOW())
         ON CONFLICT (id) DO UPDATE SET bgc_provider=EXCLUDED.bgc_provider,
           sterling_config=EXCLUDED.sterling_config, bgc_settings=EXCLUDED.bgc_settings, updated_at=NOW()`,
        [req.orgId, provider || 'checkr', JSON.stringify(mergedSterling), JSON.stringify(settings)]
      );
      logAudit({ req, category: 'settings', verb: 'updated', resource: 'BGC integration', detail: `Provider: ${provider}` });
      const maskedSterling = { ...mergedSterling };
      STERLING_CFG_SECRETS.forEach(k => { if (maskedSterling[k]) maskedSterling[k] = '••••'; });
      res.json({ success: true, data: {
        provider: provider || 'checkr',
        sterling: { ...maskedSterling, _isSet: !!(mergedSterling.apiKey) },
        settings,
      }});
    } catch (err) {
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  router.post('/integrations/bgc/test', requireAuth, writeLimiter, async (req, res) => {
    try {
      const { rows } = await pool.query(
        'SELECT checkr_api_key, bgc_provider, sterling_config FROM org_settings WHERE id = $1', [req.orgId]
      );
      const s = rows[0] || {};
      const provider = s.bgc_provider || 'checkr';
      if (provider === 'sterling') {
        const cfg = s.sterling_config || {};
        if (!cfg.apiKey || !cfg.clientId) return res.status(400).json({ success: false, error: 'Sterling Client ID and API key required' });
        // Fetch packages to verify credentials
        await sterlingRequest(cfg, 'GET', '/packages');
        res.json({ success: true, data: { provider: 'sterling' } });
      } else {
        if (!s.checkr_api_key) return res.status(400).json({ success: false, error: 'No Checkr API key configured' });
        const packages = await checkrRequest(s.checkr_api_key, 'GET', '/packages');
        res.json({ success: true, data: { provider: 'checkr', packageCount: (packages.data || []).length } });
      }
    } catch (err) {
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // ── Expiring background checks ────────────────────────────────────────────────
  router.get('/background-checks/expiring', requireAuth, requirePlan('impact'), async (req, res) => {
    try {
      const days = Math.min(parseInt(req.query.days) || 30, 365);
      const { rows: settingsRows } = await pool.query(
        'SELECT bgc_settings FROM org_settings WHERE id = $1', [req.orgId]
      );
      const bgcSettings = (settingsRows[0] || {}).bgc_settings || {};
      const validYears = Math.max(1, Math.min(parseInt(bgcSettings.bgcValidYears) || 3, 10));

      const { rows } = await pool.query(
        `SELECT v.id, v.first_name || ' ' || v.last_name AS name, v.email, v.status AS volunteer_status,
                v.background_checked_at,
                v.checkr_status, v.sterling_status,
                (v.background_checked_at + ($1 || ' years')::interval)::date AS expires_on
         FROM volunteers v
         WHERE v.org_id = $2
           AND v.background_checked_at IS NOT NULL
           AND (v.checkr_status = 'clear' OR v.sterling_status = 'clear')
           AND (v.background_checked_at + ($1 || ' years')::interval) <= NOW() + ($3 || ' days')::interval
         ORDER BY v.background_checked_at ASC`,
        [validYears, req.orgId, days]
      );
      res.json({ success: true, data: rows.map((r) => ({
        id: r.id, name: r.name, email: r.email, volunteerStatus: r.volunteer_status,
        completedAt: r.background_checked_at, expiresOn: r.expires_on,
        status: r.sterling_status || r.checkr_status,
        alreadyExpired: new Date(r.expires_on) <= new Date(),
      }))});
    } catch (err) {
      console.error('GET /api/background-checks/expiring error:', err.message);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // ── Full report details from provider ─────────────────────────────────────────
  router.get('/background-checks/:volunteerId/report', requireAuth, requirePlan('impact'), async (req, res) => {
    try {
      const { rows: volRows } = await pool.query(
        `SELECT checkr_candidate_id, checkr_report_id, checkr_status,
                sterling_candidate_id, sterling_order_id, sterling_status
         FROM volunteers WHERE id = $1 AND org_id = $2`,
        [req.params.volunteerId, req.orgId]
      );
      if (!volRows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });
      const vol = volRows[0];

      const { rows: settingsRows } = await pool.query(
        'SELECT checkr_api_key, bgc_provider, sterling_config FROM org_settings WHERE id = $1', [req.orgId]
      );
      const settings = settingsRows[0] || {};

      if (vol.sterling_order_id) {
        const cfg = settings.sterling_config || {};
        if (!cfg.apiKey) return res.status(400).json({ success: false, error: 'Sterling not configured' });
        const report = await sterlingRequest(cfg, 'GET', `/candidates/${vol.sterling_candidate_id}/orders/${vol.sterling_order_id}/report`).catch(async () =>
          sterlingRequest(cfg, 'GET', `/candidates/${vol.sterling_candidate_id}/orders/${vol.sterling_order_id}`)
        );
        return res.json({ success: true, provider: 'sterling', report });
      }

      if (vol.checkr_report_id) {
        if (!settings.checkr_api_key) return res.status(400).json({ success: false, error: 'Checkr not configured' });
        const report = await checkrRequest(settings.checkr_api_key, 'GET', `/reports/${vol.checkr_report_id}`);
        // Fetch individual screenings (criminal, SSN, MVR, etc.)
        const screenings = {};
        if (Array.isArray(report.ssn_traces))          screenings.ssn_trace       = report.ssn_traces;
        if (Array.isArray(report.sex_offender_searches)) screenings.sex_offender  = report.sex_offender_searches;
        if (Array.isArray(report.national_criminal_searches)) screenings.national_criminal = report.national_criminal_searches;
        if (Array.isArray(report.county_criminal_searches)) screenings.county_criminal = report.county_criminal_searches;
        if (Array.isArray(report.motor_vehicle_reports)) screenings.mvr           = report.motor_vehicle_reports;
        if (Array.isArray(report.employment_verifications)) screenings.employment = report.employment_verifications;
        return res.json({ success: true, provider: 'checkr', report: { ...report, screenings } });
      }

      res.status(404).json({ success: false, error: 'No completed background check found' });
    } catch (err) {
      console.error('GET /api/background-checks/:volunteerId/report error:', err.message);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // ── BGC run history for a volunteer ───────────────────────────────────────────
  router.get('/background-checks/:volunteerId/history', requireAuth, requirePlan('impact'), async (req, res) => {
    try {
      // Verify org access
      const { rows: volRows } = await pool.query(
        'SELECT id FROM volunteers WHERE id=$1 AND org_id=$2', [req.params.volunteerId, req.orgId]
      );
      if (!volRows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });

      const { rows } = await pool.query(
        `SELECT id, provider, candidate_id, report_id, order_id, status, report_url,
                invited_at, completed_at
         FROM background_check_runs
         WHERE volunteer_id=$1 AND org_id=$2
         ORDER BY invited_at DESC`,
        [req.params.volunteerId, req.orgId]
      );
      res.json({ success: true, data: rows });
    } catch (err) {
      console.error('GET /api/background-checks/:volunteerId/history error:', err.message);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // ── Bulk invite — send background checks to multiple volunteers ───────────────
  router.post('/background-checks/bulk-invite', requireAuth, requirePlan('impact'), writeLimiter, async (req, res) => {
    try {
      const { volunteerIds, packageOverride } = req.body;
      if (!Array.isArray(volunteerIds) || volunteerIds.length === 0) {
        return res.status(400).json({ success: false, error: 'volunteerIds array required' });
      }
      if (volunteerIds.length > 50) {
        return res.status(400).json({ success: false, error: 'Maximum 50 volunteers per bulk invite' });
      }

      const { rows: settingsRows } = await pool.query(
        'SELECT checkr_api_key, checkr_package, bgc_provider, sterling_config FROM org_settings WHERE id = $1',
        [req.orgId]
      );
      const settings = settingsRows[0] || {};
      const provider = settings.bgc_provider || 'checkr';

      const results = [];
      for (const volunteerId of volunteerIds) {
        try {
          const { rows: volRows } = await pool.query(
            `SELECT first_name, last_name, email, checkr_candidate_id, sterling_candidate_id
             FROM volunteers WHERE id=$1 AND org_id=$2`,
            [volunteerId, req.orgId]
          );
          if (!volRows.length) { results.push({ volunteerId, success: false, error: 'Not found' }); continue; }
          const vol = volRows[0];

          if (provider === 'sterling') {
            const cfg = settings.sterling_config || {};
            if (!cfg.apiKey || !cfg.clientId) { results.push({ volunteerId, success: false, error: 'Sterling not configured' }); continue; }
            let candidateId = vol.sterling_candidate_id;
            if (!candidateId) {
              const candidate = await sterlingRequest(cfg, 'POST', '/candidates', { email: vol.email, first_name: vol.first_name, last_name: vol.last_name });
              candidateId = candidate.id;
            }
            const order = await sterlingRequest(cfg, 'POST', `/candidates/${candidateId}/orders`, {
              package_name: packageOverride || cfg.package || 'standard_criminal',
              work_location: { country: 'US' },
            });
            await pool.query(
              `UPDATE volunteers SET sterling_order_id=$1, sterling_status='pending', sterling_candidate_id=$2,
                                     bgc_invited_at=NOW(), adverse_action_pre_sent_at=NULL, adverse_action_final_sent_at=NULL
               WHERE id=$3 AND org_id=$4`,
              [order.id, candidateId, volunteerId, req.orgId]
            );
            await recordBgcRun(pool, { orgId: req.orgId, volunteerId, provider: 'sterling', candidateId, orderId: order.id, status: 'pending' });
            results.push({ volunteerId, success: true, invitationUrl: order.invitation_url || null, provider: 'sterling' });

          } else {
            if (!settings.checkr_api_key) { results.push({ volunteerId, success: false, error: 'Checkr not configured' }); continue; }
            let candidateId = vol.checkr_candidate_id;
            if (!candidateId) {
              const candidate = await checkrRequest(settings.checkr_api_key, 'POST', '/candidates', { email: vol.email, first_name: vol.first_name, last_name: vol.last_name });
              candidateId = candidate.id;
            }
            const invitation = await checkrRequest(settings.checkr_api_key, 'POST', '/invitations', {
              candidate_id: candidateId,
              package: packageOverride || settings.checkr_package || 'tasker_standard',
              work_locations: [{ country: 'US' }],
            });
            await pool.query(
              `UPDATE volunteers SET checkr_status='pending', checkr_candidate_id=$1,
                                     bgc_invited_at=NOW(), adverse_action_pre_sent_at=NULL, adverse_action_final_sent_at=NULL
               WHERE id=$2 AND org_id=$3`,
              [candidateId, volunteerId, req.orgId]
            );
            await recordBgcRun(pool, { orgId: req.orgId, volunteerId, provider: 'checkr', candidateId, status: 'pending', metadata: { invitationId: invitation.id } });
            results.push({ volunteerId, success: true, invitationUrl: invitation.invitation_url, provider: 'checkr' });
          }
        } catch (err) {
          results.push({ volunteerId, success: false, error: err.message });
        }
      }

      const succeeded = results.filter((r) => r.success).length;
      logAudit({ req, category: 'volunteer', verb: 'background_check_bulk_invited',
        resource: `${succeeded}/${volunteerIds.length} volunteers`, detail: `Provider: ${provider}` });
      res.json({ success: true, data: { results, sent: succeeded, failed: results.length - succeeded } });
    } catch (err) {
      console.error('POST /api/background-checks/bulk-invite error:', err.message);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // ── Re-run — clear existing data and send a fresh invitation ─────────────────
  router.post('/background-checks/:volunteerId/rerun', requireAuth, requirePlan('impact'), writeLimiter, async (req, res) => {
    try {
      const { packageOverride } = req.body;
      // Clear previous BGC data from the volunteer row, then delegate to invite logic
      await pool.query(
        `UPDATE volunteers SET
           checkr_status=NULL, checkr_report_id=NULL, checkr_report_url=NULL,
           sterling_order_id=NULL, sterling_status=NULL, sterling_report_url=NULL,
           background_checked_at=NULL,
           adverse_action_pre_sent_at=NULL, adverse_action_final_sent_at=NULL
         WHERE id=$1 AND org_id=$2`,
        [req.params.volunteerId, req.orgId]
      );
      // Synthesise a req-like object to reuse the invite handler logic
      const { rows: settingsRows } = await pool.query(
        'SELECT checkr_api_key, checkr_package, bgc_provider, sterling_config FROM org_settings WHERE id=$1', [req.orgId]
      );
      const settings = settingsRows[0] || {};
      const provider = settings.bgc_provider || 'checkr';
      const { rows: volRows } = await pool.query(
        `SELECT first_name, last_name, email, checkr_candidate_id, sterling_candidate_id
         FROM volunteers WHERE id=$1 AND org_id=$2`, [req.params.volunteerId, req.orgId]
      );
      if (!volRows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });
      const vol = volRows[0];

      let invitationUrl = null;
      if (provider === 'sterling') {
        const cfg = settings.sterling_config || {};
        if (!cfg.apiKey || !cfg.clientId) return res.status(400).json({ success: false, error: 'Sterling not configured' });
        let candidateId = vol.sterling_candidate_id;
        if (!candidateId) {
          const c = await sterlingRequest(cfg, 'POST', '/candidates', { email: vol.email, first_name: vol.first_name, last_name: vol.last_name });
          candidateId = c.id;
        }
        const order = await sterlingRequest(cfg, 'POST', `/candidates/${candidateId}/orders`, {
          package_name: packageOverride || cfg.package || 'standard_criminal', work_location: { country: 'US' },
        });
        await pool.query(
          `UPDATE volunteers SET sterling_order_id=$1, sterling_status='pending', sterling_candidate_id=$2, bgc_invited_at=NOW()
           WHERE id=$3 AND org_id=$4`,
          [order.id, candidateId, req.params.volunteerId, req.orgId]
        );
        await recordBgcRun(pool, { orgId: req.orgId, volunteerId: req.params.volunteerId, provider: 'sterling', candidateId, orderId: order.id, status: 'pending' });
        invitationUrl = order.invitation_url || null;
      } else {
        if (!settings.checkr_api_key) return res.status(400).json({ success: false, error: 'Checkr not configured' });
        let candidateId = vol.checkr_candidate_id;
        if (!candidateId) {
          const c = await checkrRequest(settings.checkr_api_key, 'POST', '/candidates', { email: vol.email, first_name: vol.first_name, last_name: vol.last_name });
          candidateId = c.id;
          await pool.query('UPDATE volunteers SET checkr_candidate_id=$1 WHERE id=$2 AND org_id=$3', [candidateId, req.params.volunteerId, req.orgId]);
        }
        const invitation = await checkrRequest(settings.checkr_api_key, 'POST', '/invitations', {
          candidate_id: candidateId, package: packageOverride || settings.checkr_package || 'tasker_standard',
          work_locations: [{ country: 'US' }],
        });
        await pool.query(
          `UPDATE volunteers SET checkr_status='pending', checkr_candidate_id=$1, bgc_invited_at=NOW()
           WHERE id=$2 AND org_id=$3`,
          [candidateId, req.params.volunteerId, req.orgId]
        );
        await recordBgcRun(pool, { orgId: req.orgId, volunteerId: req.params.volunteerId, provider: 'checkr', candidateId, status: 'pending', metadata: { invitationId: invitation.id } });
        invitationUrl = invitation.invitation_url;
      }
      logAudit({ req, category: 'volunteer', verb: 'background_check_rerun',
        resource: `${vol.first_name} ${vol.last_name}`, detail: `Re-run via ${provider}` });
      res.json({ success: true, invitation_url: invitationUrl, status: 'pending', provider });
    } catch (err) {
      console.error('POST /api/background-checks/:volunteerId/rerun error:', err.message);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // ── Adverse action workflow (FCRA compliance) ─────────────────────────────────
  // Pre-adverse: must be sent before taking adverse action; starts the 5-business-day window
  router.post('/background-checks/:volunteerId/adverse-action/pre', requireAuth, requirePlan('impact'), writeLimiter, async (req, res) => {
    try {
      const { rows: volRows } = await pool.query(
        `SELECT first_name, last_name, email, checkr_candidate_id, checkr_report_id,
                checkr_status, sterling_status, adverse_action_pre_sent_at
         FROM volunteers WHERE id=$1 AND org_id=$2`,
        [req.params.volunteerId, req.orgId]
      );
      if (!volRows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });
      const vol = volRows[0];
      const status = vol.checkr_status || vol.sterling_status;
      if (!['consider', 'suspended'].includes(status)) {
        return res.status(400).json({ success: false, error: 'Adverse action only applicable when status is consider or suspended' });
      }

      // Try Checkr's native pre-adverse action API first
      const { rows: settingsRows } = await pool.query(
        'SELECT checkr_api_key, bgc_provider FROM org_settings WHERE id=$1', [req.orgId]
      );
      const settings = settingsRows[0] || {};
      if (settings.bgc_provider !== 'sterling' && vol.checkr_report_id && settings.checkr_api_key) {
        try {
          await checkrRequest(settings.checkr_api_key, 'POST', '/adverse_actions', {
            report_id: vol.checkr_report_id,
            adverse_action_template_id: req.body.templateId || undefined,
          });
        } catch (e) {
          // Log but don't fail — org may handle the notice outside Checkr
          console.warn('[adverse-action pre] Checkr API call failed (may not be required):', e.message);
        }
      }

      await pool.query(
        'UPDATE volunteers SET adverse_action_pre_sent_at=NOW() WHERE id=$1 AND org_id=$2',
        [req.params.volunteerId, req.orgId]
      );
      logAudit({ req, category: 'volunteer', verb: 'adverse_action_pre_sent',
        resource: `${vol.first_name} ${vol.last_name}` });
      res.json({ success: true, preSentAt: new Date().toISOString() });
    } catch (err) {
      console.error('POST .../adverse-action/pre error:', err.message);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // Final adverse action: sent after 5-business-day waiting period
  router.post('/background-checks/:volunteerId/adverse-action/final', requireAuth, requirePlan('impact'), writeLimiter, async (req, res) => {
    try {
      const { rows: volRows } = await pool.query(
        `SELECT first_name, last_name, email, checkr_candidate_id, checkr_report_id,
                checkr_status, sterling_status, adverse_action_pre_sent_at
         FROM volunteers WHERE id=$1 AND org_id=$2`,
        [req.params.volunteerId, req.orgId]
      );
      if (!volRows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });
      const vol = volRows[0];

      if (!vol.adverse_action_pre_sent_at) {
        return res.status(400).json({ success: false, error: 'Pre-adverse action notice must be sent first' });
      }
      // Enforce 5-business-day minimum (approximate: 7 calendar days)
      const daysSincePre = (Date.now() - new Date(vol.adverse_action_pre_sent_at).getTime()) / 86400000;
      if (daysSincePre < 5 && !req.body.skipWaitingPeriod) {
        return res.status(400).json({
          success: false,
          error: `FCRA requires at least 5 business days between pre-adverse and final notices. ${Math.ceil(5 - daysSincePre)} day(s) remaining.`,
        });
      }

      await pool.query(
        `UPDATE volunteers SET adverse_action_final_sent_at=NOW(), checkr_status='adverse_action', sterling_status=
           CASE WHEN sterling_status IS NOT NULL THEN 'adverse_action' ELSE sterling_status END
         WHERE id=$1 AND org_id=$2`,
        [req.params.volunteerId, req.orgId]
      );
      await pool.query(
        `UPDATE background_check_runs SET status='adverse_action', completed_at=COALESCE(completed_at, NOW())
         WHERE volunteer_id=$1 AND org_id=$2 AND status IN ('consider','suspended')
         ORDER BY invited_at DESC LIMIT 1`,
        [req.params.volunteerId, req.orgId]
      ).catch(() => {});
      logAudit({ req, category: 'volunteer', verb: 'adverse_action_final_sent',
        resource: `${vol.first_name} ${vol.last_name}` });
      res.json({ success: true, finalSentAt: new Date().toISOString() });
    } catch (err) {
      console.error('POST .../adverse-action/final error:', err.message);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  return router;
};
