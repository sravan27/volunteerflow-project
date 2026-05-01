const express = require('express');
const crypto = require('crypto');

module.exports = function createQrRouter({ pool, requireAuth, writeLimiter, requirePlan, logAudit, BACKEND_PUBLIC_URL }) {
  const router = express.Router();

  // Helpers
  function hashIp(ip) {
    return crypto.createHash('sha256').update(ip + 'vf_qr_v1').digest('hex').slice(0, 16);
  }

  function detectDevice(ua) {
    if (!ua) return 'unknown';
    const lower = ua.toLowerCase();
    if (/tablet|ipad/.test(lower)) return 'Tablet';
    if (/mobile|android|iphone|ipod|blackberry|windows phone/.test(lower)) return 'Mobile';
    return 'Desktop';
  }

  const { resolveQrStyle, DEFAULT_STYLE } = require('../lib/resolveQrStyle');

  // Mappers
  function mapQrCampaign(row) {
    return {
      id: row.id,
      name: row.name,
      description: row.description || '',
      color: row.color,
      status: row.status,
      createdAt: row.created_at,
    };
  }

  function mapQrCode(row, resolvedStyle = null) {
    return {
      id: row.id,
      name: row.name,
      type: row.type,
      content: row.content,
      displayValue: row.display_value,
      // Per-QR overrides (raw, nullable)
      fgColor: row.fg_color,
      bgColor: row.bg_color,
      style: row.style,                 // legacy
      dotShape: row.dot_shape,
      cornerShape: row.corner_shape,
      logoSrc: row.logo_src,
      logoUrl: row.logo_url,
      logoSize: row.logo_size,
      frame: row.frame,
      frameColor: row.frame_color,
      caption: row.caption,
      templateId: row.template_id || undefined,
      // Other
      size: row.size,
      includeMargin: row.include_margin,
      status: row.status,
      campaignId: row.campaign_id || undefined,
      totalScans: row.total_scans,
      lastScannedAt: row.last_scanned_at || undefined,
      createdAt: row.created_at,
      // Server-resolved render style — frontend trusts this
      resolvedStyle: resolvedStyle || DEFAULT_STYLE,
    };
  }

  async function resolveBatch(rows, orgId) {
    if (!rows.length) return [];
    // Look up org logo once
    const { rows: orgRows } = await pool.query(
      'SELECT logo_url, logo_base64 FROM org_settings WHERE id = $1',
      [orgId]
    );
    const orgLogoUrl = orgRows[0]?.logo_base64 || orgRows[0]?.logo_url || '';

    // Look up the org's default template once
    const { rows: tplRows } = await pool.query(
      'SELECT * FROM qr_brand_templates WHERE org_id = $1 AND is_default = true LIMIT 1',
      [orgId]
    );
    const defaultTemplate = tplRows[0] || null;

    // Look up referenced templates if any QR has a non-default templateId
    const refIds = [...new Set(rows.map(r => r.template_id).filter(Boolean))];
    let templatesById = {};
    if (refIds.length) {
      const { rows: refRows } = await pool.query(
        `SELECT * FROM qr_brand_templates WHERE org_id = $1 AND id = ANY($2::text[])`,
        [orgId, refIds]
      );
      templatesById = Object.fromEntries(refRows.map(t => [t.id, t]));
    }

    return rows.map(r => {
      const tpl = (r.template_id && templatesById[r.template_id]) || defaultTemplate;
      const resolved = resolveQrStyle(r, tpl, { orgLogoUrl });
      return mapQrCode(r, resolved);
    });
  }

  function mapBrandTemplate(row) {
    return {
      id: row.id,
      name: row.name,
      isDefault: row.is_default,
      logoSrc: row.logo_src,
      logoUrl: row.logo_url,
      logoSize: row.logo_size,
      dotShape: row.dot_shape,
      cornerShape: row.corner_shape,
      fgColor: row.fg_color,
      bgColor: row.bg_color,
      frame: row.frame,
      frameColor: row.frame_color,
      caption: row.caption,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  // ── QR BRAND TEMPLATES ──────────────────────────────────────────────────────

  async function ensureDefaultTemplate(orgId) {
    const sel = await pool.query(
      'SELECT * FROM qr_brand_templates WHERE org_id = $1 ORDER BY is_default DESC, created_at ASC',
      [orgId]
    );
    if (sel.rows.length > 0) return sel.rows;
    const id = crypto.randomUUID();
    try {
      const { rows: created } = await pool.query(
        `INSERT INTO qr_brand_templates
           (id, org_id, name, is_default, logo_src, logo_url, logo_size,
            dot_shape, corner_shape, fg_color, bg_color, frame, frame_color, caption)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
        [id, orgId, 'Default', true, 'org', '', 0.22,
         'rounded', 'rounded', '#1e3a5f', '#ffffff', false, '#1e3a5f', '']
      );
      return created;
    } catch (err) {
      // 23505 = unique_violation — another request created the default first; re-select
      if (err && err.code === '23505') {
        const reSel = await pool.query(
          'SELECT * FROM qr_brand_templates WHERE org_id = $1 ORDER BY is_default DESC, created_at ASC',
          [orgId]
        );
        return reSel.rows;
      }
      throw err;
    }
  }

  router.get('/brand-templates', requireAuth, async (req, res) => {
    try {
      const rows = await ensureDefaultTemplate(req.orgId);
      res.json({ success: true, data: rows.map(mapBrandTemplate) });
    } catch (err) {
      console.error('GET /api/qr/brand-templates error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch brand templates' });
    }
  });

  router.post('/brand-templates', requireAuth, writeLimiter, async (req, res) => {
    try {
      const b = req.body || {};
      const id = crypto.randomUUID();
      const { rows } = await pool.query(
        `INSERT INTO qr_brand_templates
           (id, org_id, name, is_default, logo_src, logo_url, logo_size,
            dot_shape, corner_shape, fg_color, bg_color, frame, frame_color, caption)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
        [id, req.orgId,
         (b.name || 'Untitled').slice(0, 100),
         // is_default forced false on POST; only ensureDefaultTemplate sets it true
         false,
         b.logoSrc === 'custom' || b.logoSrc === 'none' ? b.logoSrc : 'org',
         (b.logoUrl || '').slice(0, 2000000),
         clampLogoSize(b.logoSize),
         (b.dotShape || 'rounded').slice(0, 20),
         (b.cornerShape || 'rounded').slice(0, 20),
         (b.fgColor || '#1e3a5f').slice(0, 9),
         (b.bgColor || '#ffffff').slice(0, 9),
         !!b.frame,
         (b.frameColor || '#1e3a5f').slice(0, 9),
         (b.caption || '').slice(0, 40)]
      );
      logAudit({ req, category: 'qr', verb: 'created', resource: 'QR Brand Template', detail: rows[0].name });
      res.status(201).json({ success: true, data: mapBrandTemplate(rows[0]) });
    } catch (err) {
      console.error('POST /api/qr/brand-templates error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to create brand template' });
    }
  });

  router.put('/brand-templates/:id', requireAuth, writeLimiter, async (req, res) => {
    try {
      const b = req.body || {};
      const { rows } = await pool.query(
        `UPDATE qr_brand_templates SET
           name=$1, logo_src=$2, logo_url=$3, logo_size=$4,
           dot_shape=$5, corner_shape=$6, fg_color=$7, bg_color=$8,
           frame=$9, frame_color=$10, caption=$11, updated_at=NOW()
         WHERE id=$12 AND org_id=$13 RETURNING *`,
        [(b.name || 'Untitled').slice(0, 100),
         b.logoSrc === 'custom' || b.logoSrc === 'none' ? b.logoSrc : 'org',
         (b.logoUrl || '').slice(0, 2000000),
         clampLogoSize(b.logoSize),
         (b.dotShape || 'rounded').slice(0, 20),
         (b.cornerShape || 'rounded').slice(0, 20),
         (b.fgColor || '#1e3a5f').slice(0, 9),
         (b.bgColor || '#ffffff').slice(0, 9),
         !!b.frame,
         (b.frameColor || '#1e3a5f').slice(0, 9),
         (b.caption || '').slice(0, 40),
         req.params.id, req.orgId]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Brand template not found' });
      logAudit({ req, category: 'qr', verb: 'updated', resource: 'QR Brand Template', detail: rows[0].name });
      res.json({ success: true, data: mapBrandTemplate(rows[0]) });
    } catch (err) {
      console.error('PUT /api/qr/brand-templates/:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to update brand template' });
    }
  });

  router.delete('/brand-templates/:id', requireAuth, async (req, res) => {
    try {
      const { rows: countRows } = await pool.query(
        'SELECT COUNT(*) FROM qr_brand_templates WHERE org_id = $1',
        [req.orgId]
      );
      const count = parseInt(countRows[0].count, 10);
      if (count <= 1) {
        return res.status(409).json({ success: false, error: 'Cannot delete the last template' });
      }
      const { rows } = await pool.query(
        'DELETE FROM qr_brand_templates WHERE id = $1 AND org_id = $2 RETURNING *',
        [req.params.id, req.orgId]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Brand template not found' });
      logAudit({ req, category: 'qr', verb: 'deleted', resource: 'QR Brand Template', detail: req.params.id });
      res.json({ success: true });
    } catch (err) {
      console.error('DELETE /api/qr/brand-templates/:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to delete brand template' });
    }
  });

  function clampLogoSize(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return 0.22;
    return Math.max(0.15, Math.min(0.30, n));
  }

  // ── QR CAMPAIGNS ────────────────────────────────────────────────────────────

  router.get('/campaigns', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query('SELECT * FROM qr_campaigns WHERE org_id = $1 ORDER BY created_at DESC', [req.orgId]);
      res.json({ success: true, data: rows.map(mapQrCampaign) });
    } catch (err) {
      console.error('GET /api/qr/campaigns error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch campaigns' });
    }
  });

  router.post('/campaigns', requireAuth, writeLimiter, async (req, res) => {
    try {
      const { name, description, color, status } = req.body;
      if (!name || typeof name !== 'string' || !name.trim()) {
        return res.status(400).json({ success: false, error: 'name is required' });
      }
      const id = crypto.randomUUID();
      const { rows } = await pool.query(
        'INSERT INTO qr_campaigns (id, org_id, name, description, color, status) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
        [id,
         req.orgId,
         name.trim().slice(0, 200),
         typeof description === 'string' ? description.trim().slice(0, 500) : '',
         typeof color === 'string' ? color.trim() : '#3b82f6',
         typeof status === 'string' ? status : 'active']
      );
      logAudit({ req, category: 'qr', verb: 'created', resource: 'QR Campaign', detail: rows[0].name });
      res.status(201).json({ success: true, data: mapQrCampaign(rows[0]) });
    } catch (err) {
      console.error('POST /api/qr/campaigns error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to create campaign' });
    }
  });

  router.put('/campaigns/:id', requireAuth, writeLimiter, async (req, res) => {
    try {
      const { name, description, color, status } = req.body;
      const { rows } = await pool.query(
        'UPDATE qr_campaigns SET name=$1, description=$2, color=$3, status=$4 WHERE id=$5 AND org_id=$6 RETURNING *',
        [typeof name === 'string' ? name.trim().slice(0, 200) : '',
         typeof description === 'string' ? description.trim().slice(0, 500) : '',
         typeof color === 'string' ? color.trim() : '#3b82f6',
         typeof status === 'string' ? status : 'active',
         req.params.id, req.orgId]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Campaign not found' });
      logAudit({ req, category: 'qr', verb: 'updated', resource: 'QR Campaign', detail: rows[0].name });
      res.json({ success: true, data: mapQrCampaign(rows[0]) });
    } catch (err) {
      console.error('PUT /api/qr/campaigns/:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to update campaign' });
    }
  });

  router.delete('/campaigns/:id', requireAuth, async (req, res) => {
    try {
      // Unlink QR codes from this campaign before deleting (only this org's codes)
      await pool.query('UPDATE qr_codes SET campaign_id = NULL WHERE campaign_id = $1 AND org_id = $2', [req.params.id, req.orgId]);
      await pool.query('DELETE FROM qr_campaigns WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
      logAudit({ req, category: 'qr', verb: 'deleted', resource: 'QR Campaign', detail: req.params.id });
      res.json({ success: true, message: 'Campaign deleted' });
    } catch (err) {
      console.error('DELETE /api/qr/campaigns/:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to delete campaign' });
    }
  });

  // ── QR CODES ────────────────────────────────────────────────────────────────

  router.get('/codes', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query('SELECT * FROM qr_codes WHERE org_id = $1 ORDER BY created_at DESC', [req.orgId]);
      const data = await resolveBatch(rows, req.orgId);
      res.json({ success: true, data });
    } catch (err) {
      console.error('GET /api/qr/codes error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch QR codes' });
    }
  });

  router.post('/codes', requireAuth, writeLimiter, async (req, res) => {
    try {
      const b = req.body || {};
      if (!b.content || typeof b.content !== 'string' || !b.content.trim()) {
        return res.status(400).json({ success: false, error: 'content is required' });
      }
      const qrType = typeof b.type === 'string' ? b.type : 'URL';
      const id = crypto.randomUUID();
      // URL-type QR codes use a tracking redirect so scans are recorded.
      // All other types (WIFI, VCARD, EMAIL, PHONE, TEXT) embed content directly.
      const effectiveContent = qrType === 'URL'
        ? `${BACKEND_PUBLIC_URL}/api/qr/redirect/${id}`
        : b.content.trim();

      const { rows } = await pool.query(
        `INSERT INTO qr_codes
           (id, org_id, name, type, content, display_value,
            fg_color, bg_color, style, size, include_margin, status, campaign_id,
            template_id, dot_shape, corner_shape, logo_src, logo_url, logo_size,
            frame, frame_color, caption)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)
         RETURNING *`,
        [id, req.orgId,
         (b.name || 'QR Code').slice(0, 200),
         qrType,
         effectiveContent,
         (b.displayValue || b.content).trim(),
         b.fgColor ?? null, b.bgColor ?? null,
         b.style ?? null,
         Number.isInteger(b.size) ? b.size : 256,
         b.includeMargin !== false,
         b.status || 'active',
         b.campaignId || null,
         b.templateId || null,
         b.dotShape ?? null, b.cornerShape ?? null,
         b.logoSrc ?? null, b.logoUrl ?? null,
         b.logoSize ?? null,
         b.frame ?? null, b.frameColor ?? null,
         b.caption ?? null]
      );
      logAudit({ req, category: 'qr', verb: 'created', resource: 'QR Code', detail: rows[0].name });
      const [resolved] = await resolveBatch(rows, req.orgId);
      res.status(201).json({ success: true, data: resolved });
    } catch (err) {
      console.error('POST /api/qr/codes error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to create QR code' });
    }
  });

  router.patch('/codes/:id', requireAuth, writeLimiter, async (req, res) => {
    try {
      const sets = [];
      const vals = [];
      let idx = 1;

      const fieldMap = {
        name: 'name', status: 'status', campaignId: 'campaign_id',
        totalScans: 'total_scans', lastScannedAt: 'last_scanned_at',
        templateId: 'template_id',
        fgColor: 'fg_color', bgColor: 'bg_color',
        dotShape: 'dot_shape', cornerShape: 'corner_shape',
        logoSrc: 'logo_src', logoUrl: 'logo_url', logoSize: 'logo_size',
        frame: 'frame', frameColor: 'frame_color', caption: 'caption',
      };
      for (const [jsKey, colKey] of Object.entries(fieldMap)) {
        if (req.body[jsKey] !== undefined) {
          sets.push(`${colKey} = $${idx++}`);
          vals.push(req.body[jsKey] ?? null);
        }
      }
      if (!sets.length) return res.status(400).json({ success: false, error: 'No fields to update' });
      vals.push(req.params.id);
      vals.push(req.orgId);
      const { rows } = await pool.query(
        `UPDATE qr_codes SET ${sets.join(', ')} WHERE id = $${idx} AND org_id = $${idx + 1} RETURNING *`,
        vals
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'QR code not found' });
      logAudit({ req, category: 'qr', verb: 'updated', resource: 'QR Code', detail: rows[0].name });
      const [resolved] = await resolveBatch(rows, req.orgId);
      res.json({ success: true, data: resolved });
    } catch (err) {
      console.error('PATCH /api/qr/codes/:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to update QR code' });
    }
  });

  router.delete('/codes/:id', requireAuth, async (req, res) => {
    try {
      await pool.query('DELETE FROM qr_codes WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
      logAudit({ req, category: 'qr', verb: 'deleted', resource: 'QR Code', detail: req.params.id });
      res.json({ success: true, message: 'QR code deleted' });
    } catch (err) {
      console.error('DELETE /api/qr/codes/:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to delete QR code' });
    }
  });

  // ── QR SCAN REDIRECT (public — no auth) ────────────────────────────────────

  router.get('/redirect/:id', async (req, res) => {
    try {
      const { rows } = await pool.query('SELECT * FROM qr_codes WHERE id = $1', [req.params.id]);
      if (!rows.length) {
        return res.status(404).send('QR code not found.');
      }
      const qr = rows[0];
      if (qr.status === 'paused' || qr.status === 'archived') {
        return res.status(410).send('This QR code is no longer active.');
      }

      // Record scan asynchronously — redirect immediately, don't block on DB write
      const ip = ((req.headers['x-forwarded-for'] || '') + '').split(',')[0].trim()
        || (req.socket && req.socket.remoteAddress) || '';
      const ua   = (req.headers['user-agent'] || '').slice(0, 500);
      const ref  = (req.headers['referer'] || '').slice(0, 500);
      const scanId = crypto.randomUUID();

      pool.query(
        'INSERT INTO qr_scans (id, qr_id, ip_hash, user_agent, device_type, referrer) VALUES ($1,$2,$3,$4,$5,$6)',
        [scanId, qr.id, hashIp(ip), ua, detectDevice(ua), ref]
      ).then(() =>
        pool.query(
          'UPDATE qr_codes SET total_scans = total_scans + 1, last_scanned_at = NOW() WHERE id = $1',
          [qr.id]
        )
      ).catch((err) => console.error('[QR scan] record error:', err.message));

      res.redirect(302, qr.display_value);
    } catch (err) {
      console.error('GET /api/qr/redirect/:id error:', err.message);
      res.status(500).send('Internal server error.');
    }
  });

  // ── QR ANALYTICS ────────────────────────────────────────────────────────────

  router.get('/codes/:id/analytics', requireAuth, requirePlan('flow'), async (req, res) => {
    try {
      const qrId = req.params.id;
      const { rows: check } = await pool.query('SELECT id FROM qr_codes WHERE id = $1 AND org_id = $2', [qrId, req.orgId]);
      if (!check.length) return res.status(404).json({ success: false, error: 'QR code not found' });

      const [totalsRes, timelineRes, devicesRes, referrersRes, hourlyRes] = await Promise.all([
        // Totals: all-time + today + this week
        pool.query(`
          SELECT
            COUNT(*)                                                                     AS total,
            COUNT(DISTINCT ip_hash)                                                      AS unique_count,
            COUNT(*) FILTER (WHERE DATE(scanned_at AT TIME ZONE 'UTC') = CURRENT_DATE)  AS today,
            COUNT(*) FILTER (WHERE scanned_at >= date_trunc('week', NOW() AT TIME ZONE 'UTC')) AS this_week
          FROM qr_scans WHERE qr_id = $1
        `, [qrId]),

        // Timeline — last 30 days, zero-filled
        pool.query(`
          WITH dates AS (
            SELECT generate_series(
              CURRENT_DATE - INTERVAL '29 days',
              CURRENT_DATE,
              '1 day'::interval
            )::date AS date
          ),
          daily AS (
            SELECT DATE(scanned_at AT TIME ZONE 'UTC') AS date, COUNT(*) AS scans
            FROM qr_scans
            WHERE qr_id = $1 AND scanned_at >= NOW() - INTERVAL '30 days'
            GROUP BY DATE(scanned_at AT TIME ZONE 'UTC')
          )
          SELECT d.date::text, COALESCE(dl.scans, 0)::int AS scans
          FROM dates d LEFT JOIN daily dl ON d.date = dl.date
          ORDER BY d.date
        `, [qrId]),

        // Device breakdown
        pool.query(`
          SELECT device_type AS name, COUNT(*)::int AS value
          FROM qr_scans WHERE qr_id = $1
          GROUP BY device_type
          ORDER BY value DESC
        `, [qrId]),

        // Top referrers
        pool.query(`
          SELECT
            CASE WHEN referrer = '' THEN 'Direct scan' ELSE referrer END AS source,
            COUNT(*)::int AS scans
          FROM qr_scans WHERE qr_id = $1
          GROUP BY referrer
          ORDER BY scans DESC
          LIMIT 8
        `, [qrId]),

        // Hourly heatmap (hour 0–23), zero-filled
        pool.query(`
          WITH hours AS (SELECT generate_series(0, 23) AS hour),
          hourly AS (
            SELECT EXTRACT(HOUR FROM scanned_at AT TIME ZONE 'UTC')::int AS hour, COUNT(*)::int AS count
            FROM qr_scans WHERE qr_id = $1
            GROUP BY EXTRACT(HOUR FROM scanned_at AT TIME ZONE 'UTC')::int
          )
          SELECT h.hour, COALESCE(hd.count, 0)::int AS count
          FROM hours h LEFT JOIN hourly hd ON h.hour = hd.hour
          ORDER BY h.hour
        `, [qrId]),
      ]);

      const t = totalsRes.rows[0];
      const DEVICE_COLORS = { Mobile: '#3b82f6', Desktop: '#8b5cf6', Tablet: '#10b981', unknown: '#6b7280' };

      res.json({
        success: true,
        data: {
          qrId,
          totalScans:    parseInt(t.total,        10),
          uniqueScans:   parseInt(t.unique_count, 10),
          scansToday:    parseInt(t.today,        10),
          scansThisWeek: parseInt(t.this_week,    10),
          timeline:      timelineRes.rows,
          devices:       devicesRes.rows.map((r) => ({
            name:  r.name,
            value: r.value,
            fill:  DEVICE_COLORS[r.name] || '#6b7280',
          })),
          topLocations:  [],  // Requires geo-IP service
          topReferrers:  referrersRes.rows,
          hourlyHeatmap: hourlyRes.rows.map((r) => r.count),
        },
      });
    } catch (err) {
      console.error('GET /api/qr/codes/:id/analytics error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch analytics' });
    }
  });

  return router;
};
