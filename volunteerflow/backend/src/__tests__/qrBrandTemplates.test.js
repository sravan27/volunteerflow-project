'use strict';
const request = require('supertest');
const express = require('express');
const crypto = require('crypto');

process.env.JWT_SECRET = 'test-jwt-secret-minimum-32-chars-xxxxxxxxxxxx';
const jwt = require('jsonwebtoken');

function makeToken(orgId = 'org1') {
  return jwt.sign({ sub: orgId, email: 'a@b.com', role: 'admin' }, process.env.JWT_SECRET, { expiresIn: '1h' });
}
function authMiddleware(req, res, next) {
  const header = req.headers.authorization || '';
  try {
    const decoded = jwt.verify(header.replace('Bearer ', ''), process.env.JWT_SECRET);
    req.userId = decoded.sub; req.orgId = decoded.sub;
    next();
  } catch { res.status(401).json({ success: false, error: 'Unauthorized' }); }
}

function makePool() {
  const templates = [];
  const codes = [];
  return {
    templates, codes,
    query: jest.fn(async (sql, params = []) => {
      // Brand templates
      if (/SELECT \* FROM qr_brand_templates WHERE org_id/i.test(sql)) {
        return { rows: templates.filter(t => t.org_id === params[0]) };
      }
      if (/INSERT INTO qr_brand_templates/i.test(sql)) {
        const row = {
          id: params[0], org_id: params[1], name: params[2], is_default: params[3],
          logo_src: params[4], logo_url: params[5], logo_size: params[6],
          dot_shape: params[7], corner_shape: params[8],
          fg_color: params[9], bg_color: params[10],
          frame: params[11], frame_color: params[12], caption: params[13],
          created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
        };
        templates.push(row);
        return { rows: [row] };
      }
      if (/UPDATE qr_brand_templates SET/i.test(sql)) {
        const id = params[params.length - 2];
        const orgId = params[params.length - 1];
        const t = templates.find(x => x.id === id && x.org_id === orgId);
        if (!t) return { rows: [] };
        Object.assign(t, {
          name: params[0], logo_src: params[1], logo_url: params[2], logo_size: params[3],
          dot_shape: params[4], corner_shape: params[5],
          fg_color: params[6], bg_color: params[7],
          frame: params[8], frame_color: params[9], caption: params[10],
          updated_at: new Date().toISOString(),
        });
        return { rows: [t] };
      }
      if (/DELETE FROM qr_brand_templates/i.test(sql)) {
        const idx = templates.findIndex(t => t.id === params[0] && t.org_id === params[1]);
        if (idx === -1) return { rows: [] };
        const removed = templates.splice(idx, 1)[0];
        return { rows: [removed] };
      }
      if (/COUNT.*qr_brand_templates/i.test(sql)) {
        return { rows: [{ count: String(templates.filter(t => t.org_id === params[0]).length) }] };
      }
      return { rows: [] };
    }),
  };
}

function buildApp(pool) {
  const app = express();
  app.use(express.json());
  const writeLimiter = (_req, _res, next) => next();
  const requirePlan = () => (_req, _res, next) => next();
  const router = require('../routes/qr')({
    pool, requireAuth: authMiddleware, writeLimiter, requirePlan,
    logAudit: jest.fn(),
    BACKEND_PUBLIC_URL: 'https://backend.test',
  });
  app.use('/api/qr', router);
  return app;
}

describe('QR brand templates', () => {
  test('GET /brand-templates auto-creates default if none exist', async () => {
    const pool = makePool();
    const res = await request(buildApp(pool))
      .get('/api/qr/brand-templates')
      .set('Authorization', `Bearer ${makeToken()}`);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.length).toBe(1);
    expect(res.body.data[0].name).toBe('Default');
    expect(res.body.data[0].isDefault).toBe(true);
  });

  test('POST /brand-templates creates a template', async () => {
    const pool = makePool();
    const res = await request(buildApp(pool))
      .post('/api/qr/brand-templates')
      .set('Authorization', `Bearer ${makeToken()}`)
      .send({ name: 'Pawprint Brand', dotShape: 'paw', fgColor: '#000', bgColor: '#fff' });
    expect(res.status).toBe(201);
    expect(res.body.data.dotShape).toBe('paw');
  });

  test('PUT /brand-templates/:id updates fields', async () => {
    const pool = makePool();
    const app = buildApp(pool);
    const created = await request(app)
      .post('/api/qr/brand-templates')
      .set('Authorization', `Bearer ${makeToken()}`)
      .send({ name: 'X', dotShape: 'paw', fgColor: '#000', bgColor: '#fff' });
    const res = await request(app)
      .put(`/api/qr/brand-templates/${created.body.data.id}`)
      .set('Authorization', `Bearer ${makeToken()}`)
      .send({ ...created.body.data, dotShape: 'heart' });
    expect(res.status).toBe(200);
    expect(res.body.data.dotShape).toBe('heart');
  });

  test('DELETE /brand-templates/:id rejects if it is the last template', async () => {
    const pool = makePool();
    const app = buildApp(pool);
    // Trigger auto-create of the default
    const list = await request(app).get('/api/qr/brand-templates').set('Authorization', `Bearer ${makeToken()}`);
    const id = list.body.data[0].id;
    const res = await request(app)
      .delete(`/api/qr/brand-templates/${id}`)
      .set('Authorization', `Bearer ${makeToken()}`);
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/last template/i);
  });
});
