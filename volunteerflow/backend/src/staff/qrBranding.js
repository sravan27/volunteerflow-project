'use strict';
const express = require('express');
const { requireStaffAuth, requirePermission, logStaffAudit } = require('./middleware');
const qrRoutes = require('../routes/qr');

const PERM = 'qr_branding.manage';
const ALLOWED_SILHOUETTES = new Set(['none', 'paw', 'heart', 'leaf', 'star', 'shield']);
const ALLOWED_DOT_SHAPES = new Set(['square', 'rounded', 'dots', 'classy']);
const ALLOWED_CORNER_SHAPES = new Set(['square', 'rounded', 'dots', 'leaf']);

module.exports = function staffQrBrandingRouter(pool) {
  const router = express.Router();
  const ensureDefaultTemplate = qrRoutes.ensureDefaultTemplate(pool);
  const { clampLogoSize, mapBrandTemplate } = qrRoutes;

  // GET /orgs — list customer organizations the staff can apply designs to
  router.get(
    '/orgs',
    requireStaffAuth(pool),
    requirePermission(PERM, pool),
    async (req, res) => {
      try {
        // In this codebase each row in `users` IS a customer organization
        // (org_name, plan, status). Staff users live in staff_users.
        const { rows } = await pool.query(
          `SELECT id, org_name AS name, plan
             FROM users
            WHERE org_name IS NOT NULL AND org_name <> ''
            ORDER BY org_name ASC
            LIMIT 500`
        );
        res.json({ orgs: rows });
      } catch (err) {
        console.error('[staff/qr-branding] GET /orgs error:', err.message);
        res.status(500).json({ error: 'Failed to fetch orgs' });
      }
    }
  );

  // GET /template/:orgId — fetch (auto-create) the org's default brand template
  router.get(
    '/template/:orgId',
    requireStaffAuth(pool),
    requirePermission(PERM, pool),
    async (req, res) => {
      try {
        const rows = await ensureDefaultTemplate(req.params.orgId);
        const def = rows.find((r) => r.is_default) || rows[0];
        res.json({ template: mapBrandTemplate(def) });
      } catch (err) {
        console.error('[staff/qr-branding] GET /template/:orgId error:', err.message);
        res.status(500).json({ error: 'Failed to fetch template' });
      }
    }
  );

  // PUT /template/:orgId — apply a design to the org's default brand template
  router.put(
    '/template/:orgId',
    requireStaffAuth(pool),
    requirePermission(PERM, pool),
    async (req, res) => {
      try {
        const orgId = req.params.orgId;
        // Ensure a default exists so we have a row to update
        const rows = await ensureDefaultTemplate(orgId);
        const def = rows.find((r) => r.is_default) || rows[0];

        const b = req.body || {};
        const { rows: updated } = await pool.query(
          `UPDATE qr_brand_templates SET
             name=$1, logo_src=$2, logo_url=$3, logo_size=$4,
             dot_shape=$5, corner_shape=$6, fg_color=$7, bg_color=$8,
             frame=$9, frame_color=$10, caption=$11, silhouette=$12, updated_at=NOW()
           WHERE id=$13 AND org_id=$14 RETURNING *`,
          [
            (b.name || 'Default').slice(0, 100),
            b.logoSrc === 'custom' || b.logoSrc === 'none' ? b.logoSrc : 'org',
            (b.logoUrl || '').slice(0, 2000000),
            clampLogoSize(b.logoSize),
            ALLOWED_DOT_SHAPES.has(b.dotShape) ? b.dotShape : 'rounded',
            ALLOWED_CORNER_SHAPES.has(b.cornerShape) ? b.cornerShape : 'rounded',
            (b.fgColor || '#1e3a5f').slice(0, 9),
            (b.bgColor || '#ffffff').slice(0, 9),
            !!b.frame,
            (b.frameColor || '#1e3a5f').slice(0, 9),
            (b.caption || '').slice(0, 40),
            ALLOWED_SILHOUETTES.has(b.silhouette) ? b.silhouette : 'none',
            def.id,
            orgId,
          ]
        );
        if (!updated.length) return res.status(404).json({ error: 'Template not found' });

        logStaffAudit(pool, {
          staffUserId: req.staff.staffId,
          staffUserName: req.staff.name,
          staffRole: req.staff.roleId,
          targetOrgId: orgId,
          category: 'qr_branding',
          action: 'apply_template',
          resourceType: 'qr_brand_template',
          resourceId: def.id,
          metadata: { silhouette: b.silhouette, dotShape: b.dotShape, fgColor: b.fgColor },
          ipAddress: req.ip,
          staffSessionId: req.staff.sessionId,
        }).catch(() => {});

        res.json({ template: mapBrandTemplate(updated[0]) });
      } catch (err) {
        console.error('[staff/qr-branding] PUT /template/:orgId error:', err.message);
        res.status(500).json({ error: 'Failed to apply template' });
      }
    }
  );

  // GET /recent — last 10 designs applied across all orgs
  router.get(
    '/recent',
    requireStaffAuth(pool),
    requirePermission(PERM, pool),
    async (req, res) => {
      try {
        const { rows } = await pool.query(
          `SELECT al.id, al.created_at, al.staff_user_name, al.target_org_id, al.target_org_name, al.metadata
             FROM staff_audit_logs al
            WHERE al.category = 'qr_branding' AND al.action = 'apply_template'
            ORDER BY al.created_at DESC
            LIMIT 10`
        );
        res.json({ recent: rows });
      } catch (err) {
        console.error('[staff/qr-branding] GET /recent error:', err.message);
        res.status(500).json({ error: 'Failed to fetch recent designs' });
      }
    }
  );

  return router;
};
