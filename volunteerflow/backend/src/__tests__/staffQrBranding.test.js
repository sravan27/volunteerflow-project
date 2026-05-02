'use strict';
const request = require('supertest');
const express = require('express');
const crypto = require('crypto');

process.env.STAFF_JWT_SECRET = 'test-staff-jwt-secret-minimum-32-chars-xx';
const jwt = require('jsonwebtoken');

function makeStaffToken(opts = {}) {
  const payload = {
    staffId: opts.staffId || 'staff-1',
    sessionId: opts.sessionId || 'sess-1',
    email: 'staff@vf.test',
    name: 'Test Staff',
    roleId: 'role-1',
    permissions: opts.permissions || ['qr_branding.manage'],
  };
  return jwt.sign(payload, process.env.STAFF_JWT_SECRET, { expiresIn: '1h' });
}

// Mocks the staff middleware's two DB lookups (session + role/permissions hydration).
function makePool(opts = {}) {
  const templates = [];
  const orgs = opts.orgs || [{ id: 'org-1', name: 'Test Org', plan: 'flow' }];
  return {
    templates,
    query: jest.fn(async (sql, params = []) => {
      if (/SELECT is_active, last_seen, created_at FROM staff_sessions/i.test(sql)) {
        return { rows: [{ is_active: true, last_seen: new Date(), created_at: new Date() }] };
      }
      if (/UPDATE staff_sessions SET is_active = false/i.test(sql)) return { rows: [] };
      if (/SELECT su\.role_id, su\.is_system_owner/i.test(sql)) {
        return { rows: [{
          role_id: 'role-1',
          is_system_owner: false,
          is_active: true,
          role_exists: 'role-1',
          permissions: opts.permissionsLive || { 'qr_branding.manage': true },
        }] };
      }
      if (/UPDATE staff_sessions SET last_seen/i.test(sql)) return { rows: [] };
      if (/SELECT id, org_name AS name, plan\s+FROM users/i.test(sql)) {
        return { rows: orgs };
      }
      if (/SELECT \* FROM qr_brand_templates WHERE org_id/i.test(sql)) {
        return { rows: templates.filter((t) => t.org_id === params[0]) };
      }
      if (/INSERT INTO qr_brand_templates/i.test(sql)) {
        const row = {
          id: params[0], org_id: params[1], name: params[2], is_default: params[3],
          logo_src: params[4], logo_url: params[5], logo_size: params[6],
          dot_shape: params[7], corner_shape: params[8],
          fg_color: params[9], bg_color: params[10],
          frame: params[11], frame_color: params[12], caption: params[13],
          silhouette: params[14],
          created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
        };
        templates.push(row);
        return { rows: [row] };
      }
      if (/UPDATE qr_brand_templates SET/i.test(sql)) {
        const id = params[params.length - 2];
        const orgId = params[params.length - 1];
        const t = templates.find((x) => x.id === id && x.org_id === orgId);
        if (!t) return { rows: [] };
        Object.assign(t, {
          name: params[0], logo_src: params[1], logo_url: params[2], logo_size: params[3],
          dot_shape: params[4], corner_shape: params[5],
          fg_color: params[6], bg_color: params[7],
          frame: params[8], frame_color: params[9], caption: params[10],
          silhouette: params[11],
          updated_at: new Date().toISOString(),
        });
        return { rows: [t] };
      }
      if (/INSERT INTO staff_audit_logs/i.test(sql)) return { rows: [] };
      return { rows: [] };
    }),
  };
}

function buildApp(pool) {
  const app = express();
  app.use(express.json());
  // Mock cookie parser → just read from header for tests
  app.use((req, _res, next) => { req.cookies = {}; next(); });
  const router = require('../staff/qrBranding')(pool);
  app.use('/api/staff/qr-branding', router);
  return app;
}

describe('Staff QR Branding', () => {
  test('GET /orgs returns org list (with permission)', async () => {
    const pool = makePool();
    const res = await request(buildApp(pool))
      .get('/api/staff/qr-branding/orgs')
      .set('Authorization', `Bearer ${makeStaffToken()}`);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.orgs)).toBe(true);
    expect(res.body.orgs[0].id).toBe('org-1');
  });

  test('GET /orgs rejects without qr_branding.manage permission', async () => {
    const pool = makePool({ permissionsLive: {} });
    const res = await request(buildApp(pool))
      .get('/api/staff/qr-branding/orgs')
      .set('Authorization', `Bearer ${makeStaffToken({ permissions: [] })}`);
    expect(res.status).toBe(403);
  });

  test('GET /template/:orgId returns the org default template (auto-creates if missing)', async () => {
    const pool = makePool();
    const res = await request(buildApp(pool))
      .get('/api/staff/qr-branding/template/org-1')
      .set('Authorization', `Bearer ${makeStaffToken()}`);
    expect(res.status).toBe(200);
    expect(res.body.template.name).toBe('Default');
    expect(res.body.template.silhouette).toBe('none');
    expect(res.body.template.isDefault).toBe(true);
  });

  test('PUT /template/:orgId updates the default template (incl. silhouette)', async () => {
    const pool = makePool();
    const app = buildApp(pool);
    // Auto-create default first
    const init = await request(app)
      .get('/api/staff/qr-branding/template/org-1')
      .set('Authorization', `Bearer ${makeStaffToken()}`);
    const tpl = init.body.template;

    const res = await request(app)
      .put('/api/staff/qr-branding/template/org-1')
      .set('Authorization', `Bearer ${makeStaffToken()}`)
      .send({ ...tpl, silhouette: 'paw', dotShape: 'rounded', fgColor: '#000000' });
    expect(res.status).toBe(200);
    expect(res.body.template.silhouette).toBe('paw');
    expect(res.body.template.fgColor).toBe('#000000');
  });
});
