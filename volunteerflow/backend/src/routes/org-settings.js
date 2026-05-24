const express = require('express');
const rateLimit = require('express-rate-limit');
const crypto = require('crypto');

module.exports = function createOrgSettingsRouter({ pool, requireAuth, writeLimiter, logAudit, getOrgSettings, buildFrom, NODE_ENV }) {
  const router = express.Router();

  // Mapper
  function mapOrgSettings(s) {
    return {
      emailFromName:    s.email_from_name    || '',
      emailFromAddress: buildFrom(s).match(/<(.+)>/)?.[1] ?? buildFrom(s),
      smsFromName:      s.sms_from_name      || '',
      orgName:          s.org_name           || '',
      website:          s.website            || '',
      orgEmail:         s.org_email          || '',
      phone:            s.phone              || '',
      address:          s.address            || '',
      timezone:         s.timezone           || 'America/New_York',
      language:         s.language           || 'English (US)',
      description:      s.description        || '',
      taxId:            s.tax_id             || '',
      logoUrl:          s.logo_url           || '',
      logoBase64:       s.logo_base64        || '',
      // Checkr API key is masked — only return whether it is set, not the actual value
      checkrApiKeySet:        !!(s.checkr_api_key),
      checkrPackage:          s.checkr_package          || 'tasker_standard',
      skillsMatchingEnabled:  s.skills_matching_enabled === true,
    };
  }

  // ── General Org Settings ──────────────────────────────────────────────────────

  router.get('/settings', requireAuth, async (req, res) => {
    try {
      const s = await getOrgSettings(req.orgId);
      res.json(mapOrgSettings(s));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.put('/settings', requireAuth, async (req, res) => {
    const {
      emailFromName, emailFromAddress, smsFromName,
      orgName, website, orgEmail, phone, address, timezone, language, description, taxId, logoUrl,
      logoBase64,
    } = req.body;
    try {
      await pool.query(
        `INSERT INTO org_settings (id, email_from_name, email_from_address, sms_from_name,
             org_name, website, org_email, phone, address, timezone, language, description, tax_id, logo_url, logo_base64, updated_at)
         VALUES ($14,$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$15,NOW())
         ON CONFLICT (id) DO UPDATE SET
             email_from_name    = EXCLUDED.email_from_name,
             email_from_address = EXCLUDED.email_from_address,
             sms_from_name      = EXCLUDED.sms_from_name,
             org_name           = EXCLUDED.org_name,
             website            = EXCLUDED.website,
             org_email          = EXCLUDED.org_email,
             phone              = EXCLUDED.phone,
             address            = EXCLUDED.address,
             timezone           = EXCLUDED.timezone,
             language           = EXCLUDED.language,
             description        = EXCLUDED.description,
             tax_id             = EXCLUDED.tax_id,
             logo_url           = EXCLUDED.logo_url,
             logo_base64        = EXCLUDED.logo_base64,
             updated_at         = NOW()`,
        [
          (emailFromName    || '').trim().slice(0, 100),
          (emailFromAddress || '').trim().slice(0, 200),
          (smsFromName      || '').trim().slice(0, 20),
          (orgName          || '').trim().slice(0, 200),
          (website          || '').trim().slice(0, 500),
          (orgEmail         || '').trim().slice(0, 200),
          (phone            || '').trim().slice(0, 50),
          (address          || '').trim().slice(0, 500),
          (timezone         || 'America/New_York').trim().slice(0, 100),
          (language         || 'English (US)').trim().slice(0, 50),
          (description      || '').trim().slice(0, 2000),
          (taxId            || '').trim().slice(0, 50),
          (logoUrl          || '').slice(0, 2000000), // base64 data URL ≤ ~1.5 MB image
          req.orgId,
          String(logoBase64 || '').slice(0, 500000), // org logo base64
        ]
      );
      logAudit({ req, category: 'settings', verb: 'updated',
        resource: 'Organization', detail: 'Settings updated' });
      const s = await getOrgSettings(req.orgId);
      res.json(mapOrgSettings(s));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── Help & Documentation ──────────────────────────────────────────────────────

  router.get('/help', requireAuth, async (req, res) => {
    try {
      const result = await pool.query(
        `SELECT id, type, title, body, category, sort_order
         FROM help_content
         WHERE published = true
         ORDER BY type, sort_order, created_at`
      );
      res.json({ success: true, data: result.rows });
    } catch (err) {
      console.error('GET /api/help error:', err.message);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // ── Volunteer Signup Form ─────────────────────────────────────────────────────

  router.get('/settings/volunteer-form', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query("SELECT volunteer_form_id FROM org_settings WHERE id = $1", [req.orgId]);
      res.json({ success: true, data: { volunteerFormId: rows[0]?.volunteer_form_id ?? null } });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  router.put('/settings/volunteer-form', requireAuth, writeLimiter, async (req, res) => {
    try {
      const { volunteerFormId } = req.body;
      const formId = typeof volunteerFormId === 'string' && volunteerFormId ? volunteerFormId : null;
      await pool.query(
        "INSERT INTO org_settings (id, volunteer_form_id) VALUES ($2, $1) ON CONFLICT (id) DO UPDATE SET volunteer_form_id = EXCLUDED.volunteer_form_id",
        [formId, req.orgId]
      );
      logAudit({ req, category: 'settings', verb: 'updated', resource: 'Volunteer Signup Form', detail: formId ? 'Form linked' : 'Form unlinked' });
      res.json({ success: true, data: { volunteerFormId: formId } });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // ── Feature flags ─────────────────────────────────────────────────────────────

  router.get('/settings/features', requireAuth, async (req, res) => {
    try {
      const s = await getOrgSettings(req.orgId);
      res.json({ success: true, data: {
        skillsMatchingEnabled:       s.skills_matching_enabled       === true,
        onboardingWorkflowEnabled:   s.onboarding_workflow_enabled   === true,
        referenceChecksEnabled:      s.reference_checks_enabled      === true,
        orientationTrackingEnabled:  s.orientation_tracking_enabled  === true,
        publicBoardEnabled:          s.public_board_enabled          === true,
        mapViewEnabled:              s.map_view_enabled              === true,
        embeddableWidgetEnabled:     s.embeddable_widget_enabled     === true,
        incidentReportingEnabled:    s.incident_reporting_enabled    === true,
        healthCertsEnabled:          s.health_certs_enabled          === true,
        insuranceCertsEnabled:       s.insurance_certs_enabled       === true,
        hipaaModeEnabled:            s.hipaa_mode_enabled            === true,
        chatEnabled:                 s.chat_enabled                  === true,
        orgId:                       req.orgId,
      }});
    } catch (err) {
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  router.put('/settings/features', requireAuth, writeLimiter, async (req, res) => {
    try {
      const { skillsMatchingEnabled, onboardingWorkflowEnabled, referenceChecksEnabled, orientationTrackingEnabled,
              publicBoardEnabled, mapViewEnabled, embeddableWidgetEnabled,
              incidentReportingEnabled, healthCertsEnabled, insuranceCertsEnabled, hipaaModeEnabled,
              chatEnabled } = req.body;
      const s = await getOrgSettings(req.orgId);
      const nextSkills      = skillsMatchingEnabled      !== undefined ? skillsMatchingEnabled      === true : s.skills_matching_enabled      === true;
      const nextOnboarding  = onboardingWorkflowEnabled  !== undefined ? onboardingWorkflowEnabled  === true : s.onboarding_workflow_enabled  === true;
      const nextRefChecks   = referenceChecksEnabled     !== undefined ? referenceChecksEnabled     === true : s.reference_checks_enabled     === true;
      const nextOrientation = orientationTrackingEnabled !== undefined ? orientationTrackingEnabled === true : s.orientation_tracking_enabled !== undefined ? s.orientation_tracking_enabled === true : false;
      const nextPublicBoard = publicBoardEnabled         !== undefined ? publicBoardEnabled         === true : s.public_board_enabled         === true;
      const nextMapView     = mapViewEnabled             !== undefined ? mapViewEnabled             === true : s.map_view_enabled             === true;
      const nextWidget      = embeddableWidgetEnabled    !== undefined ? embeddableWidgetEnabled    === true : s.embeddable_widget_enabled    === true;
      const nextIncidents   = incidentReportingEnabled   !== undefined ? incidentReportingEnabled   === true : s.incident_reporting_enabled   === true;
      const nextHealthCerts = healthCertsEnabled         !== undefined ? healthCertsEnabled         === true : s.health_certs_enabled         === true;
      const nextInsurance   = insuranceCertsEnabled      !== undefined ? insuranceCertsEnabled      === true : s.insurance_certs_enabled      === true;
      const nextHipaa       = hipaaModeEnabled           !== undefined ? hipaaModeEnabled           === true : s.hipaa_mode_enabled           === true;
      const nextChat        = chatEnabled                !== undefined ? chatEnabled                === true : s.chat_enabled                === true;
      await pool.query(
        `INSERT INTO org_settings (id, skills_matching_enabled, onboarding_workflow_enabled, reference_checks_enabled, orientation_tracking_enabled,
           public_board_enabled, map_view_enabled, embeddable_widget_enabled,
           incident_reporting_enabled, health_certs_enabled, insurance_certs_enabled, hipaa_mode_enabled, chat_enabled, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW())
         ON CONFLICT (id) DO UPDATE SET
           skills_matching_enabled      = EXCLUDED.skills_matching_enabled,
           onboarding_workflow_enabled  = EXCLUDED.onboarding_workflow_enabled,
           reference_checks_enabled     = EXCLUDED.reference_checks_enabled,
           orientation_tracking_enabled = EXCLUDED.orientation_tracking_enabled,
           public_board_enabled         = EXCLUDED.public_board_enabled,
           map_view_enabled             = EXCLUDED.map_view_enabled,
           embeddable_widget_enabled    = EXCLUDED.embeddable_widget_enabled,
           incident_reporting_enabled   = EXCLUDED.incident_reporting_enabled,
           health_certs_enabled         = EXCLUDED.health_certs_enabled,
           insurance_certs_enabled      = EXCLUDED.insurance_certs_enabled,
           hipaa_mode_enabled           = EXCLUDED.hipaa_mode_enabled,
           chat_enabled                 = EXCLUDED.chat_enabled,
           updated_at                   = NOW()`,
        [req.orgId, nextSkills, nextOnboarding, nextRefChecks, nextOrientation, nextPublicBoard, nextMapView, nextWidget, nextIncidents, nextHealthCerts, nextInsurance, nextHipaa, nextChat]
      );
      logAudit({ req, category: 'settings', verb: 'updated', resource: 'Features',
        detail: `features updated: incidents=${nextIncidents} healthCerts=${nextHealthCerts} insurance=${nextInsurance} hipaa=${nextHipaa} chat=${nextChat}` });
      res.json({ success: true, data: { skillsMatchingEnabled: nextSkills, onboardingWorkflowEnabled: nextOnboarding, referenceChecksEnabled: nextRefChecks, orientationTrackingEnabled: nextOrientation,
        publicBoardEnabled: nextPublicBoard, mapViewEnabled: nextMapView, embeddableWidgetEnabled: nextWidget,
        incidentReportingEnabled: nextIncidents, healthCertsEnabled: nextHealthCerts, insuranceCertsEnabled: nextInsurance, hipaaModeEnabled: nextHipaa, chatEnabled: nextChat } });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // ── Branding settings ─────────────────────────────────────────────────────────

  router.get('/branding', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT portal_name, portal_subdomain, brand_primary, brand_accent,
                welcome_heading, welcome_subtext, footer_text, show_powered_by,
                public_profiles_enabled, referral_tracking_enabled
         FROM org_settings WHERE id = $1 LIMIT 1`,
        [req.orgId]
      );
      const r = rows[0] ?? {};
      res.json({ success: true, data: {
        portalName:              r.portal_name              ?? '',
        subdomain:               r.portal_subdomain          ?? '',
        primaryColor:            r.brand_primary             ?? '#10b981',
        accentColor:             r.brand_accent              ?? '#0d9488',
        welcomeHeading:          r.welcome_heading           ?? '',
        welcomeSubtext:          r.welcome_subtext           ?? '',
        footerText:              r.footer_text               ?? '',
        showPoweredBy:           r.show_powered_by           ?? true,
        publicProfilesEnabled:   r.public_profiles_enabled   ?? false,
        referralTrackingEnabled: r.referral_tracking_enabled ?? false,
      }});
    } catch (err) {
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  router.put('/branding', requireAuth, writeLimiter, async (req, res) => {
    try {
      const {
        portalName, subdomain, primaryColor, accentColor,
        welcomeHeading, welcomeSubtext, footerText, showPoweredBy,
        publicProfilesEnabled, referralTrackingEnabled,
      } = req.body;
      await pool.query(
        `INSERT INTO org_settings (id, portal_name, portal_subdomain, brand_primary, brand_accent,
           welcome_heading, welcome_subtext, footer_text, show_powered_by,
           public_profiles_enabled, referral_tracking_enabled, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW())
         ON CONFLICT (id) DO UPDATE SET
           portal_name               = EXCLUDED.portal_name,
           portal_subdomain          = EXCLUDED.portal_subdomain,
           brand_primary             = EXCLUDED.brand_primary,
           brand_accent              = EXCLUDED.brand_accent,
           welcome_heading           = EXCLUDED.welcome_heading,
           welcome_subtext           = EXCLUDED.welcome_subtext,
           footer_text               = EXCLUDED.footer_text,
           show_powered_by           = EXCLUDED.show_powered_by,
           public_profiles_enabled   = EXCLUDED.public_profiles_enabled,
           referral_tracking_enabled = EXCLUDED.referral_tracking_enabled,
           updated_at                = NOW()`,
        [
          req.orgId,
          (portalName    || '').trim().slice(0, 200),
          (subdomain     || '').trim().slice(0, 100),
          (primaryColor  || '#10b981').trim().slice(0, 20),
          (accentColor   || '#0d9488').trim().slice(0, 20),
          (welcomeHeading || '').trim().slice(0, 500),
          (welcomeSubtext || '').trim().slice(0, 2000),
          (footerText    || '').trim().slice(0, 500),
          showPoweredBy !== false,
          publicProfilesEnabled === true,
          referralTrackingEnabled === true,
        ]
      );
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // ── Org goals ─────────────────────────────────────────────────────────────────

  function mapGoal(r) {
    return { id: r.id, title: r.title, targetHours: r.target_hours, period: r.period, isActive: r.is_active };
  }

  router.get('/settings/goals', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query(
        'SELECT * FROM org_goals WHERE org_id = $1 ORDER BY sort_order, created_at',
        [req.orgId]
      );
      res.json({ success: true, data: rows.map(mapGoal) });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  router.post('/settings/goals', requireAuth, writeLimiter, async (req, res) => {
    try {
      const { title, targetHours, period } = req.body;
      if (!title?.trim()) return res.status(400).json({ success: false, error: 'Title required' });
      const hours = parseInt(targetHours, 10);
      if (!hours || hours <= 0) return res.status(400).json({ success: false, error: 'Target hours must be positive' });
      const { rows: cnt } = await pool.query('SELECT COUNT(*) FROM org_goals WHERE org_id = $1', [req.orgId]);
      const sortOrder = parseInt(cnt[0].count, 10);
      const id = crypto.randomUUID();
      const { rows } = await pool.query(
        `INSERT INTO org_goals (id, org_id, title, target_hours, period, sort_order)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
        [id, req.orgId, title.trim().slice(0, 200), hours, (period || 'all_time').trim(), sortOrder]
      );
      res.status(201).json({ success: true, data: mapGoal(rows[0]) });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  router.delete('/settings/goals/:id', requireAuth, writeLimiter, async (req, res) => {
    try {
      await pool.query('DELETE FROM org_goals WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // ── Public opportunity board (no auth) ────────────────────────────────────────

  const publicBoardLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, error: 'Too many requests, please try again later.' },
    skip: () => NODE_ENV === 'test',
  });

  router.get('/public/:orgId/board/config', publicBoardLimiter, async (req, res) => {
    try {
      const { orgId } = req.params;
      const { rows } = await pool.query(
        `SELECT org_name, logo_base64, brand_primary, brand_accent, portal_name,
                public_board_enabled, map_view_enabled, embeddable_widget_enabled
         FROM org_settings WHERE id = $1 LIMIT 1`,
        [orgId]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Organization not found' });
      const r = rows[0];
      if (!r.public_board_enabled) return res.status(403).json({ success: false, error: 'Public board not enabled' });
      res.json({ success: true, data: {
        orgName:        r.org_name     || r.portal_name || '',
        logoBase64:     r.logo_base64  || '',
        primaryColor:   r.brand_primary || '#10b981',
        accentColor:    r.brand_accent  || '#0d9488',
        mapViewEnabled: r.map_view_enabled === true,
      }});
    } catch (err) {
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  router.get('/public/:orgId/board/opportunities', publicBoardLimiter, async (req, res) => {
    try {
      const { orgId } = req.params;
      // Verify board is enabled
      const { rows: cfgRows } = await pool.query(
        'SELECT public_board_enabled FROM org_settings WHERE id = $1 LIMIT 1',
        [orgId]
      );
      if (!cfgRows.length || !cfgRows[0].public_board_enabled) {
        return res.status(403).json({ success: false, error: 'Public board not enabled' });
      }
      const { q, category } = req.query;
      let sql = `SELECT e.id, e.title, e.description, e.category, e.location, e.address,
                        e.start_date, e.end_date, e.spots_available, e.cover_image,
                        e.tags, e.contact_name, e.lat, e.lng,
                        (SELECT COUNT(*) FROM applications a WHERE a.event_id = e.id AND a.status = 'APPROVED') AS filled
                 FROM events e
                 WHERE e.org_id = $1
                   AND e.status = 'ACTIVE'
                   AND e.visibility = 'PUBLIC'
                   AND (e.start_date IS NULL OR e.start_date >= TO_CHAR(NOW() - INTERVAL '1 day', 'YYYY-MM-DD'))`;
      const params = [orgId];
      if (q) { params.push(`%${q}%`); sql += ` AND (e.title ILIKE $${params.length} OR e.description ILIKE $${params.length} OR e.location ILIKE $${params.length})`; }
      if (category && category !== 'all') { params.push(category); sql += ` AND e.category = $${params.length}`; }
      sql += ' ORDER BY e.start_date ASC NULLS LAST LIMIT 100';
      const { rows } = await pool.query(sql, params);
      res.json({ success: true, data: rows.map(r => ({
        id:           r.id,
        title:        r.title,
        description:  r.description,
        category:     r.category,
        location:     r.location,
        address:      r.address,
        startDate:    r.start_date,
        endDate:      r.end_date,
        spotsAvailable: r.spots_available,
        spotsLeft:    Math.max(0, r.spots_available - Number(r.filled)),
        coverImage:   r.cover_image,
        tags:         r.tags || [],
        contactName:  r.contact_name,
        lat:          r.lat ? Number(r.lat) : null,
        lng:          r.lng ? Number(r.lng) : null,
      }))});
    } catch (err) {
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // ── SSO config (read/write) ───────────────────────────────────────────────────
  // Stored as an opaque JSONB blob on org_settings.sso_config. The actual SAML
  // assertion flow (POST /sso/callback, GET /sso/metadata) lives elsewhere; these
  // routes only persist the IdP configuration the org enters in Settings → SSO.

  const SSO_DEFAULTS = {
    isEnabled:      false,
    provider:       'custom',
    metadataUrl:    '',
    entityId:       '',
    ssoUrl:         '',
    sloUrl:         '',
    x509Cert:       '',
    nameIdFormat:   'email',
    attrEmail:      'email',
    attrName:       'name',
  };

  router.get('/sso', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query(
        'SELECT sso_config FROM org_settings WHERE id = $1',
        [req.orgId]
      );
      const stored = rows[0]?.sso_config && typeof rows[0].sso_config === 'object'
        ? rows[0].sso_config
        : {};
      res.json({ success: true, data: { ...SSO_DEFAULTS, ...stored } });
    } catch (err) {
      console.error('GET /api/sso error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to load SSO config' });
    }
  });

  // ── Notification preferences (NotificationsTab) ──────────────────────────────

  router.get('/notifications', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query(
        'SELECT notif_prefs FROM org_settings WHERE id = $1',
        [req.orgId]
      );
      const prefs = rows[0]?.notif_prefs && typeof rows[0].notif_prefs === 'object'
        ? rows[0].notif_prefs
        : {};
      res.json(prefs);
    } catch (err) {
      console.error('GET /api/notifications error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to load notification preferences' });
    }
  });

  router.put('/notifications', requireAuth, writeLimiter, async (req, res) => {
    try {
      const prefs = (req.body && typeof req.body === 'object') ? req.body : {};
      await pool.query(
        `INSERT INTO org_settings (id, notif_prefs) VALUES ($1, $2::jsonb)
         ON CONFLICT (id) DO UPDATE SET notif_prefs = EXCLUDED.notif_prefs`,
        [req.orgId, JSON.stringify(prefs)]
      );
      if (typeof logAudit === 'function') {
        logAudit({ req, category: 'settings', verb: 'updated', resource: 'notif_prefs' });
      }
      res.json({ success: true, data: prefs });
    } catch (err) {
      console.error('PUT /api/notifications error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to save notification preferences' });
    }
  });

  // ── Data retention (DataTab) ─────────────────────────────────────────────────

  router.get('/data/retention', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query(
        'SELECT retention_volunteers, retention_events, retention_applications FROM org_settings WHERE id = $1',
        [req.orgId]
      );
      const r = rows[0] || {};
      res.json({
        volunteers:   r.retention_volunteers   || '12',
        events:       r.retention_events       || '36',
        applications: r.retention_applications || '24',
      });
    } catch (err) {
      console.error('GET /api/data/retention error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to load retention settings' });
    }
  });

  router.put('/data/retention', requireAuth, writeLimiter, async (req, res) => {
    try {
      const { volunteers, events, applications } = req.body || {};
      const v = String(volunteers ?? '12').slice(0, 16);
      const e = String(events ?? '36').slice(0, 16);
      const a = String(applications ?? '24').slice(0, 16);
      await pool.query(
        `INSERT INTO org_settings (id, retention_volunteers, retention_events, retention_applications)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (id) DO UPDATE SET
           retention_volunteers   = EXCLUDED.retention_volunteers,
           retention_events       = EXCLUDED.retention_events,
           retention_applications = EXCLUDED.retention_applications`,
        [req.orgId, v, e, a]
      );
      if (typeof logAudit === 'function') {
        logAudit({ req, category: 'settings', verb: 'updated', resource: 'data_retention' });
      }
      res.json({ success: true, data: { volunteers: v, events: e, applications: a } });
    } catch (err) {
      console.error('PUT /api/data/retention error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to save retention settings' });
    }
  });

  // ── CRM integrations (mailchimp / bloomerang / salesforce / donorperfect) ────

  const CRM_PROVIDERS = new Set(['mailchimp', 'bloomerang', 'salesforce', 'donorperfect']);

  router.get('/integrations/crm/:provider', requireAuth, async (req, res) => {
    if (!CRM_PROVIDERS.has(req.params.provider)) {
      return res.status(400).json({ success: false, error: 'Unsupported CRM provider' });
    }
    try {
      const { rows } = await pool.query(
        'SELECT crm_configs FROM org_settings WHERE id = $1',
        [req.orgId]
      );
      const all = (rows[0]?.crm_configs && typeof rows[0].crm_configs === 'object') ? rows[0].crm_configs : {};
      res.json({ data: all[req.params.provider] || {} });
    } catch (err) {
      console.error('GET /api/integrations/crm/:provider error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to load CRM config' });
    }
  });

  router.put('/integrations/crm/:provider', requireAuth, writeLimiter, async (req, res) => {
    if (!CRM_PROVIDERS.has(req.params.provider)) {
      return res.status(400).json({ success: false, error: 'Unsupported CRM provider' });
    }
    try {
      const incoming = (req.body && typeof req.body === 'object') ? req.body : {};
      const { rows } = await pool.query(
        'SELECT crm_configs FROM org_settings WHERE id = $1',
        [req.orgId]
      );
      const all = (rows[0]?.crm_configs && typeof rows[0].crm_configs === 'object') ? { ...rows[0].crm_configs } : {};
      all[req.params.provider] = incoming;
      await pool.query(
        `INSERT INTO org_settings (id, crm_configs) VALUES ($1, $2::jsonb)
         ON CONFLICT (id) DO UPDATE SET crm_configs = EXCLUDED.crm_configs`,
        [req.orgId, JSON.stringify(all)]
      );
      if (typeof logAudit === 'function') {
        logAudit({ req, category: 'integrations', verb: 'updated', resource: 'crm.' + req.params.provider });
      }
      res.json({ data: incoming });
    } catch (err) {
      console.error('PUT /api/integrations/crm/:provider error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to save CRM config' });
    }
  });

  router.post('/integrations/crm/:provider/test', requireAuth, writeLimiter, (req, res) => {
    res.status(501).json({ success: false, error: `${req.params.provider} test connection is not yet implemented.` });
  });

  // ── QuickBooks integration ───────────────────────────────────────────────────

  router.get('/integrations/quickbooks', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query(
        'SELECT quickbooks_config FROM org_settings WHERE id = $1',
        [req.orgId]
      );
      res.json({ data: (rows[0]?.quickbooks_config && typeof rows[0].quickbooks_config === 'object') ? rows[0].quickbooks_config : {} });
    } catch (err) {
      console.error('GET /api/integrations/quickbooks error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to load QuickBooks config' });
    }
  });

  router.put('/integrations/quickbooks', requireAuth, writeLimiter, async (req, res) => {
    try {
      const incoming = (req.body && typeof req.body === 'object') ? req.body : {};
      await pool.query(
        `INSERT INTO org_settings (id, quickbooks_config) VALUES ($1, $2::jsonb)
         ON CONFLICT (id) DO UPDATE SET quickbooks_config = EXCLUDED.quickbooks_config`,
        [req.orgId, JSON.stringify(incoming)]
      );
      if (typeof logAudit === 'function') {
        logAudit({ req, category: 'integrations', verb: 'updated', resource: 'quickbooks' });
      }
      res.json({ data: incoming });
    } catch (err) {
      console.error('PUT /api/integrations/quickbooks error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to save QuickBooks config' });
    }
  });

  router.post('/integrations/quickbooks/test', requireAuth, writeLimiter, (_req, res) => {
    res.status(501).json({ success: false, error: 'QuickBooks test connection is not yet implemented.' });
  });

  // ── Automation integrations (Zapier / Make) ──────────────────────────────────

  router.get('/integrations/automation', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query(
        'SELECT zapier_api_key, make_webhook_url FROM org_settings WHERE id = $1',
        [req.orgId]
      );
      const r = rows[0] || {};
      res.json({
        zapierApiKeySet:    !!r.zapier_api_key,
        makeWebhookUrlSet:  !!r.make_webhook_url,
        // makeWebhookUrl is returned because the UI shows it to the admin who already
        // configured it (it's not a high-value secret in the way an API key is).
        makeWebhookUrl:     r.make_webhook_url || '',
      });
    } catch (err) {
      console.error('GET /api/integrations/automation error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to load automation integrations' });
    }
  });

  router.put('/integrations/automation', requireAuth, writeLimiter, async (req, res) => {
    try {
      const body = req.body || {};
      // Read current row so we don't wipe a column the caller omitted.
      const { rows } = await pool.query(
        'SELECT zapier_api_key, make_webhook_url FROM org_settings WHERE id = $1',
        [req.orgId]
      );
      const cur = rows[0] || {};
      const zapierKey   = typeof body.zapierApiKey   === 'string' ? body.zapierApiKey.slice(0, 500)   : (cur.zapier_api_key   || '');
      const makeWebhook = typeof body.makeWebhookUrl === 'string' ? body.makeWebhookUrl.slice(0, 500) : (cur.make_webhook_url || '');
      await pool.query(
        `INSERT INTO org_settings (id, zapier_api_key, make_webhook_url)
         VALUES ($1, $2, $3)
         ON CONFLICT (id) DO UPDATE SET
           zapier_api_key   = EXCLUDED.zapier_api_key,
           make_webhook_url = EXCLUDED.make_webhook_url`,
        [req.orgId, zapierKey, makeWebhook]
      );
      if (typeof logAudit === 'function') {
        logAudit({ req, category: 'integrations', verb: 'updated', resource: 'automation' });
      }
      res.json({ success: true });
    } catch (err) {
      console.error('PUT /api/integrations/automation error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to save automation integrations' });
    }
  });

  router.post('/integrations/automation/:platform/test', requireAuth, writeLimiter, async (req, res) => {
    if (req.params.platform === 'make') {
      try {
        const { rows } = await pool.query(
          'SELECT make_webhook_url FROM org_settings WHERE id = $1',
          [req.orgId]
        );
        const url = rows[0]?.make_webhook_url || '';
        if (!url) {
          return res.status(400).json({ success: false, error: 'Save a Make webhook URL before sending a test.' });
        }
        const r = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ event: 'test', source: 'volunteerflow', message: 'VolunteerFlow test event' }),
        });
        if (!r.ok) {
          const txt = (await r.text()).slice(0, 200);
          return res.status(502).json({ success: false, error: `Webhook returned ${r.status}: ${txt}` });
        }
        return res.json({ success: true });
      } catch (err) {
        console.error('POST /api/integrations/automation/make/test error:', err.message);
        return res.status(500).json({ success: false, error: 'Failed to send Make test webhook' });
      }
    }
    // Zapier doesn't expose a generic outbound test webhook from our side — the trigger
    // URL is per-Zap and configured inside Zapier itself.
    res.status(501).json({ success: false, error: `${req.params.platform} test delivery is not implemented (no outbound URL configured for this provider).` });
  });

  // ── Chat integrations (Slack / Teams) ────────────────────────────────────────

  function maskChatConfig(cfg) {
    const c = (cfg && typeof cfg === 'object') ? cfg : {};
    return {
      webhookUrl: '',
      webhookSet: !!c.webhookUrl,
      events:     Array.isArray(c.events) ? c.events : [],
    };
  }

  router.get('/integrations/chat', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query(
        'SELECT slack_config, teams_config FROM org_settings WHERE id = $1',
        [req.orgId]
      );
      const r = rows[0] || {};
      res.json({ data: { slack: maskChatConfig(r.slack_config), teams: maskChatConfig(r.teams_config) } });
    } catch (err) {
      console.error('GET /api/integrations/chat error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to load chat integrations' });
    }
  });

  router.put('/integrations/chat', requireAuth, writeLimiter, async (req, res) => {
    try {
      const body = req.body || {};
      // Load current so we don't wipe webhookUrl when caller omits it.
      const { rows } = await pool.query(
        'SELECT slack_config, teams_config FROM org_settings WHERE id = $1',
        [req.orgId]
      );
      const cur = rows[0] || {};
      function merge(existing, incoming) {
        const e = (existing && typeof existing === 'object') ? existing : {};
        const i = (incoming && typeof incoming === 'object') ? incoming : {};
        return {
          webhookUrl: typeof i.webhookUrl === 'string' ? i.webhookUrl.slice(0, 500) : (e.webhookUrl || ''),
          events:     Array.isArray(i.events) ? i.events.filter((x) => typeof x === 'string').slice(0, 50) : (e.events || []),
        };
      }
      const slack = merge(cur.slack_config, body.slack);
      const teams = merge(cur.teams_config, body.teams);
      await pool.query(
        `INSERT INTO org_settings (id, slack_config, teams_config)
         VALUES ($1, $2::jsonb, $3::jsonb)
         ON CONFLICT (id) DO UPDATE SET
           slack_config = EXCLUDED.slack_config,
           teams_config = EXCLUDED.teams_config`,
        [req.orgId, JSON.stringify(slack), JSON.stringify(teams)]
      );
      if (typeof logAudit === 'function') {
        logAudit({ req, category: 'integrations', verb: 'updated', resource: 'chat' });
      }
      res.json({ data: { slack: maskChatConfig(slack), teams: maskChatConfig(teams) } });
    } catch (err) {
      console.error('PUT /api/integrations/chat error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to save chat integrations' });
    }
  });

  router.post('/integrations/chat/test', requireAuth, writeLimiter, async (req, res) => {
    const platform = (req.body && req.body.platform) || '';
    if (platform !== 'slack' && platform !== 'teams') {
      return res.status(400).json({ success: false, error: 'platform must be "slack" or "teams"' });
    }
    try {
      const col = platform === 'slack' ? 'slack_config' : 'teams_config';
      const { rows } = await pool.query(
        `SELECT ${col} AS cfg FROM org_settings WHERE id = $1`,
        [req.orgId]
      );
      const cfg = rows[0]?.cfg && typeof rows[0].cfg === 'object' ? rows[0].cfg : {};
      if (!cfg.webhookUrl) {
        return res.status(400).json({ success: false, error: `Save a ${platform} webhook URL before sending a test.` });
      }
      // Slack incoming-webhooks accept { text }. Teams incoming-webhooks accept
      // either { text } or a MessageCard; { text } works for both.
      const body = { text: 'VolunteerFlow test notification — your integration is wired correctly.' };
      const r = await fetch(cfg.webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!r.ok) {
        const txt = (await r.text()).slice(0, 200);
        return res.status(502).json({ success: false, error: `Webhook returned ${r.status}: ${txt}` });
      }
      res.json({ success: true });
    } catch (err) {
      console.error('POST /api/integrations/chat/test error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to send test webhook' });
    }
  });

  // ── Developer API keys (ApiAccessTab) ────────────────────────────────────────

  function mapApiKey(k) {
    return {
      id:         k.id,
      name:       k.name,
      keyPrefix:  k.key_prefix,
      isActive:   k.is_active === true,
      createdAt:  k.created_at,
      lastUsedAt: k.last_used_at,
    };
  }

  router.get('/developer/keys', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query(
        'SELECT * FROM api_keys WHERE org_id = $1 ORDER BY created_at DESC',
        [req.orgId]
      );
      res.json({ data: rows.map(mapApiKey) });
    } catch (err) {
      console.error('GET /api/developer/keys error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to load API keys' });
    }
  });

  router.post('/developer/keys', requireAuth, writeLimiter, async (req, res) => {
    try {
      const name = String(req.body?.name || '').trim();
      if (!name) return res.status(400).json({ success: false, error: 'name is required' });
      const id = crypto.randomUUID();
      // Generate a 32-byte random token, display as base64url.
      const rawBytes = crypto.randomBytes(32);
      const rawKey   = 'vf_live_' + rawBytes.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
      const keyHash  = crypto.createHash('sha256').update(rawKey).digest('hex');
      const keyPrefix = rawKey.slice(0, 12);
      const { rows } = await pool.query(
        `INSERT INTO api_keys (id, org_id, name, key_hash, key_prefix, is_active)
         VALUES ($1, $2, $3, $4, $5, TRUE)
         RETURNING *`,
        [id, req.orgId, name.slice(0, 100), keyHash, keyPrefix]
      );
      if (typeof logAudit === 'function') {
        logAudit({ req, category: 'api_keys', verb: 'created', resource: name });
      }
      // rawKey is returned once and never again — frontend must surface it to the user immediately.
      res.status(201).json({ data: { ...mapApiKey(rows[0]), rawKey } });
    } catch (err) {
      console.error('POST /api/developer/keys error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to create API key' });
    }
  });

  router.delete('/developer/keys/:id', requireAuth, writeLimiter, async (req, res) => {
    try {
      const { rowCount } = await pool.query(
        'DELETE FROM api_keys WHERE id = $1 AND org_id = $2',
        [req.params.id, req.orgId]
      );
      if (rowCount === 0) return res.status(404).json({ success: false, error: 'API key not found' });
      if (typeof logAudit === 'function') {
        logAudit({ req, category: 'api_keys', verb: 'deleted', resource: req.params.id });
      }
      res.json({ success: true });
    } catch (err) {
      console.error('DELETE /api/developer/keys/:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to delete API key' });
    }
  });

  // ── Outbound webhooks (Integrations tab) ─────────────────────────────────────

  function mapWebhook(w) {
    return {
      id: w.id,
      url: w.url,
      events: w.events || [],
      secret: w.secret || '',
      isActive: w.is_active === true,
      createdAt: w.created_at,
      lastTriggeredAt: w.last_triggered_at,
      lastStatus: w.last_status,
    };
  }

  router.get('/webhooks', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query(
        'SELECT * FROM webhooks WHERE org_id = $1 ORDER BY created_at DESC',
        [req.orgId]
      );
      res.json({ data: rows.map(mapWebhook) });
    } catch (err) {
      console.error('GET /api/webhooks error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to load webhooks' });
    }
  });

  router.post('/webhooks', requireAuth, writeLimiter, async (req, res) => {
    try {
      const { url, events, secret = '' } = req.body || {};
      if (!url || typeof url !== 'string' || !/^https?:\/\//i.test(url)) {
        return res.status(400).json({ success: false, error: 'Valid http(s) url is required' });
      }
      const eventList = Array.isArray(events) ? events.filter((e) => typeof e === 'string').slice(0, 50) : [];
      const id = crypto.randomUUID();
      const { rows } = await pool.query(
        `INSERT INTO webhooks (id, org_id, url, events, secret, is_active)
         VALUES ($1, $2, $3, $4, $5, TRUE)
         RETURNING *`,
        [id, req.orgId, url.slice(0, 500), eventList, String(secret).slice(0, 200)]
      );
      if (typeof logAudit === 'function') {
        logAudit({ req, category: 'webhooks', verb: 'created', resource: url });
      }
      res.status(201).json({ data: mapWebhook(rows[0]) });
    } catch (err) {
      console.error('POST /api/webhooks error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to create webhook' });
    }
  });

  router.patch('/webhooks/:id', requireAuth, writeLimiter, async (req, res) => {
    try {
      const body = req.body || {};
      const sets = [];
      const args = [];
      if (typeof body.url === 'string' && /^https?:\/\//i.test(body.url)) {
        args.push(body.url.slice(0, 500));
        sets.push(`url = $${args.length}`);
      }
      if (Array.isArray(body.events)) {
        args.push(body.events.filter((e) => typeof e === 'string').slice(0, 50));
        sets.push(`events = $${args.length}`);
      }
      if (typeof body.secret === 'string') {
        args.push(body.secret.slice(0, 200));
        sets.push(`secret = $${args.length}`);
      }
      if (typeof body.isActive === 'boolean') {
        args.push(body.isActive);
        sets.push(`is_active = $${args.length}`);
      }
      if (sets.length === 0) {
        return res.status(400).json({ success: false, error: 'No updatable fields supplied' });
      }
      args.push(req.params.id, req.orgId);
      const { rows } = await pool.query(
        `UPDATE webhooks SET ${sets.join(', ')} WHERE id = $${args.length - 1} AND org_id = $${args.length} RETURNING *`,
        args
      );
      if (!rows[0]) return res.status(404).json({ success: false, error: 'Webhook not found' });
      res.json({ data: mapWebhook(rows[0]) });
    } catch (err) {
      console.error('PATCH /api/webhooks/:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to update webhook' });
    }
  });

  router.delete('/webhooks/:id', requireAuth, writeLimiter, async (req, res) => {
    try {
      const { rowCount } = await pool.query(
        'DELETE FROM webhooks WHERE id = $1 AND org_id = $2',
        [req.params.id, req.orgId]
      );
      if (rowCount === 0) return res.status(404).json({ success: false, error: 'Webhook not found' });
      if (typeof logAudit === 'function') {
        logAudit({ req, category: 'webhooks', verb: 'deleted', resource: req.params.id });
      }
      res.json({ success: true });
    } catch (err) {
      console.error('DELETE /api/webhooks/:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to delete webhook' });
    }
  });

  // The SAML assertion flow itself is not implemented yet. Return a documented 501
  // so that misconfigured IdPs see a clear "not yet" instead of a generic 404 that
  // looks like a routing bug. Both endpoints are public on purpose — IdPs hit them
  // without an auth cookie.
  router.post('/sso/callback', (_req, res) => {
    res.status(501).json({
      success: false,
      error: 'SSO assertion endpoint is not yet implemented. Configure your IdP without enabling SAML login until this is shipped.',
    });
  });

  router.get('/sso/metadata', (_req, res) => {
    res.status(501).json({
      success: false,
      error: 'SP metadata endpoint is not yet implemented. SAML login is not yet available.',
    });
  });

  router.put('/sso', requireAuth, writeLimiter, async (req, res) => {
    try {
      const body = req.body || {};
      const next = {};
      for (const key of Object.keys(SSO_DEFAULTS)) {
        if (key in body) next[key] = body[key];
      }
      const merged = { ...SSO_DEFAULTS, ...next };
      await pool.query(
        `INSERT INTO org_settings (id, sso_config) VALUES ($1, $2::jsonb)
         ON CONFLICT (id) DO UPDATE SET sso_config = EXCLUDED.sso_config`,
        [req.orgId, JSON.stringify(merged)]
      );
      if (typeof logAudit === 'function') {
        logAudit({ req, category: 'settings', verb: 'updated', resource: 'sso_config' });
      }
      res.json({ success: true, data: merged });
    } catch (err) {
      console.error('PUT /api/sso error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to save SSO config' });
    }
  });

  return router;
};
