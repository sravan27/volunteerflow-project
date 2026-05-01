# Branded QR Codes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a system where each org has a default branded QR template (themed module shapes, center logo, colors, optional frame+caption) that auto-applies to new QR codes, with per-QR overrides for any field.

**Architecture:** Custom thin SVG renderer for QR codes (using the `qrcode` npm package only for matrix generation). New `qr_brand_templates` table holds org defaults; `qr_codes` gains nullable per-QR override columns. Server merges template + overrides server-side and returns fully-resolved style to the frontend.

**Tech Stack:**
- Backend: Express, Postgres (`pg`), Jest + supertest (existing pattern)
- Frontend: Next.js 14, React, TypeScript, Tailwind, no test framework (no frontend unit tests in repo)
- New dep: `qrcode@^1.5.4` (matrix generator only — drop-in alongside existing `qrcode.react`)
- QR rendering: pure SVG, no canvas; reuses existing `downloadQr()` PNG/SVG/PDF helper

**Spec:** [docs/superpowers/specs/2026-05-01-branded-qr-codes-design.md](../specs/2026-05-01-branded-qr-codes-design.md)

---

## File Map

**New files:**
- `volunteerflow/frontend/src/components/qr/shapes.ts` — DOT_SHAPES, CORNER_SHAPES path-generator registries
- `volunteerflow/frontend/src/components/qr/resolveQrStyle.ts` — pure merge: defaults → template → override
- `volunteerflow/frontend/src/components/qr/scannabilityHint.ts` — `'good' | 'risky'` heuristic
- `volunteerflow/frontend/src/components/qr/BrandedQrCode.tsx` — single SVG component
- `volunteerflow/frontend/src/components/qr/BrandingControls.tsx` — shared form sub-component used by template editor and per-QR overrides
- `volunteerflow/frontend/src/components/settings/QrBrandingTab.tsx` — settings tab (template editor)
- `volunteerflow/backend/src/lib/resolveQrStyle.js` — server-side merge mirroring the client
- `volunteerflow/backend/src/__tests__/qrBrandTemplates.test.js` — Jest + supertest

**Modified files:**
- `volunteerflow/frontend/package.json` — add `qrcode` dep
- `volunteerflow/frontend/src/lib/qrManager.ts` — add types: `BrandTemplate`, `DotShape`, `CornerShape`, `BrandedQrStyle`, extend `SavedQrCode`
- `volunteerflow/frontend/src/pages/qr.tsx` — replace `QRCodeSVG` with `BrandedQrCode`; add Branding section to `QrCreator`
- `volunteerflow/frontend/src/pages/settings.tsx` — register `'qr_branding'` tab
- `volunteerflow/backend/src/db.js` — schema + ALTER TABLE migration
- `volunteerflow/backend/src/routes/qr.js` — brand-template routes; extend code routes with override fields + return resolved style

---

## Task 1: Database schema for brand templates

**Files:**
- Modify: `volunteerflow/backend/src/db.js`

- [ ] **Step 1: Add `qr_brand_templates` table to SCHEMA_SQL — BEFORE the `qr_codes` CREATE TABLE**

`qr_codes.template_id` references `qr_brand_templates(id)`, so the templates table must be created first or fresh DBs fail to boot. In the QR section of `SCHEMA_SQL`, add the new table *immediately after* `qr_campaigns` (around line 539) and *before* `qr_codes` (around line 541):

```sql
  -- ── QR brand templates ────────────────────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS qr_brand_templates (
    id            TEXT        PRIMARY KEY,
    org_id        TEXT        NOT NULL DEFAULT 'admin-1',
    name          TEXT        NOT NULL DEFAULT 'Default',
    is_default    BOOLEAN     NOT NULL DEFAULT false,
    logo_src      TEXT        NOT NULL DEFAULT 'org',
    logo_url      TEXT        NOT NULL DEFAULT '',
    logo_size     REAL        NOT NULL DEFAULT 0.22,
    dot_shape     TEXT        NOT NULL DEFAULT 'rounded',
    corner_shape  TEXT        NOT NULL DEFAULT 'rounded',
    fg_color      TEXT        NOT NULL DEFAULT '#1e3a5f',
    bg_color      TEXT        NOT NULL DEFAULT '#ffffff',
    frame         BOOLEAN     NOT NULL DEFAULT false,
    frame_color   TEXT        NOT NULL DEFAULT '#1e3a5f',
    caption       TEXT        NOT NULL DEFAULT '',
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE INDEX IF NOT EXISTS idx_qr_brand_templates_org_id ON qr_brand_templates(org_id);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_qr_brand_templates_one_default
    ON qr_brand_templates(org_id) WHERE is_default = true;
```

- [ ] **Step 2: Add nullable override columns to `qr_codes` in SCHEMA_SQL**

In the `qr_codes` `CREATE TABLE` block (around line 541), add these columns *before* `created_at`:

```sql
    template_id     TEXT        REFERENCES qr_brand_templates(id) ON DELETE SET NULL,
    dot_shape       TEXT,
    corner_shape    TEXT,
    logo_src        TEXT,
    logo_url        TEXT,
    logo_size       REAL,
    frame           BOOLEAN,
    frame_color     TEXT,
    caption         TEXT,
```

- [ ] **Step 3: Add backward-compat `ALTER TABLE` block**

In the "Backward-compat migrations" block in `SCHEMA_SQL` (around line 778), add at the bottom:

```sql
  -- QR branded templates (added 2026-05-01)
  ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS template_id   TEXT;
  ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS dot_shape     TEXT;
  ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS corner_shape  TEXT;
  ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS logo_src      TEXT;
  ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS logo_url      TEXT;
  ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS logo_size     REAL;
  ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS frame         BOOLEAN;
  ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS frame_color   TEXT;
  ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS caption       TEXT;
```

- [ ] **Step 4: Add runtime `ALTER TABLE` in db.js init function**

Per `MEMORY.md`, schema changes need a paired runtime ALTER. Find the existing runtime ALTER block (around line 1945, where `users.org_id` is altered) and add right after the existing alters:

```js
    await client.query(`CREATE TABLE IF NOT EXISTS qr_brand_templates (
      id TEXT PRIMARY KEY, org_id TEXT NOT NULL DEFAULT 'admin-1',
      name TEXT NOT NULL DEFAULT 'Default', is_default BOOLEAN NOT NULL DEFAULT false,
      logo_src TEXT NOT NULL DEFAULT 'org', logo_url TEXT NOT NULL DEFAULT '',
      logo_size REAL NOT NULL DEFAULT 0.22,
      dot_shape TEXT NOT NULL DEFAULT 'rounded', corner_shape TEXT NOT NULL DEFAULT 'rounded',
      fg_color TEXT NOT NULL DEFAULT '#1e3a5f', bg_color TEXT NOT NULL DEFAULT '#ffffff',
      frame BOOLEAN NOT NULL DEFAULT false, frame_color TEXT NOT NULL DEFAULT '#1e3a5f',
      caption TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_qr_brand_templates_org_id
      ON qr_brand_templates(org_id)`);
    await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_qr_brand_templates_one_default
      ON qr_brand_templates(org_id) WHERE is_default = true`);
    await client.query(`ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS template_id   TEXT`);
    // Add FK constraint on template_id idempotently — Postgres has no `ADD CONSTRAINT IF NOT EXISTS`
    await client.query(`DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'qr_codes_template_id_fkey') THEN
        ALTER TABLE qr_codes ADD CONSTRAINT qr_codes_template_id_fkey
          FOREIGN KEY (template_id) REFERENCES qr_brand_templates(id) ON DELETE SET NULL;
      END IF;
    END $$`);
    await client.query(`ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS dot_shape     TEXT`);
    await client.query(`ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS corner_shape  TEXT`);
    await client.query(`ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS logo_src      TEXT`);
    await client.query(`ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS logo_url      TEXT`);
    await client.query(`ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS logo_size     REAL`);
    await client.query(`ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS frame         BOOLEAN`);
    await client.query(`ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS frame_color   TEXT`);
    await client.query(`ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS caption       TEXT`);
```

- [ ] **Step 5: Boot the backend to verify the migration runs**

Run: `cd volunteerflow/backend && npm run dev`
Expected: server starts; logs show no "ALTER TABLE" errors. Stop with Ctrl+C.

- [ ] **Step 6: Commit**

```bash
git add volunteerflow/backend/src/db.js
git commit -m "feat(qr): add qr_brand_templates table and override columns"
```

---

## Task 2: Server-side style resolver

**Files:**
- Create: `volunteerflow/backend/src/lib/resolveQrStyle.js`

The resolver merges `defaults → template → per-QR override` and returns a fully-resolved style. Pure function, easy to unit-test, called by every QR-returning endpoint.

- [ ] **Step 1: Write failing test**

Create `volunteerflow/backend/src/__tests__/resolveQrStyle.test.js`:

```js
'use strict';
const { resolveQrStyle, DEFAULT_STYLE } = require('../lib/resolveQrStyle');

describe('resolveQrStyle', () => {
  test('returns defaults when no template and no overrides', () => {
    const result = resolveQrStyle({}, null);
    expect(result.dotShape).toBe('rounded');
    expect(result.fgColor).toBe('#1e3a5f');
    expect(result.frame).toBe(false);
  });

  test('template overrides defaults', () => {
    const tpl = { dot_shape: 'paw', fg_color: '#ff0000', frame: true, frame_color: '#00ff00', caption: 'Scan me' };
    const result = resolveQrStyle({}, tpl);
    expect(result.dotShape).toBe('paw');
    expect(result.fgColor).toBe('#ff0000');
    expect(result.frame).toBe(true);
    expect(result.caption).toBe('Scan me');
  });

  test('per-QR override beats template', () => {
    const tpl = { dot_shape: 'paw', fg_color: '#ff0000' };
    const qr = { dot_shape: 'square', fg_color: '#0000ff' };
    const result = resolveQrStyle(qr, tpl);
    expect(result.dotShape).toBe('square');
    expect(result.fgColor).toBe('#0000ff');
  });

  test('null override field falls through to template', () => {
    const tpl = { dot_shape: 'paw', fg_color: '#ff0000' };
    const qr = { dot_shape: null, fg_color: '#0000ff' };
    const result = resolveQrStyle(qr, tpl);
    expect(result.dotShape).toBe('paw');
    expect(result.fgColor).toBe('#0000ff');
  });

  test('legacy style column maps to dotShape when dot_shape is null', () => {
    const qr = { style: 'dots', dot_shape: null };
    const result = resolveQrStyle(qr, null);
    expect(result.dotShape).toBe('dots');
  });

  test('logo_src=org resolves to org logo URL', () => {
    const tpl = { logo_src: 'org' };
    const result = resolveQrStyle({}, tpl, { orgLogoUrl: 'https://cdn/logo.png' });
    expect(result.logoSrc).toBe('https://cdn/logo.png');
  });

  test('logo_src=none yields empty logo regardless of org logo', () => {
    const tpl = { logo_src: 'none' };
    const result = resolveQrStyle({}, tpl, { orgLogoUrl: 'https://cdn/logo.png' });
    expect(result.logoSrc).toBe('');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd volunteerflow/backend && npx jest resolveQrStyle.test.js`
Expected: FAIL — "Cannot find module '../lib/resolveQrStyle'"

- [ ] **Step 3: Implement `resolveQrStyle`**

Create `volunteerflow/backend/src/lib/resolveQrStyle.js`:

```js
'use strict';

const DEFAULT_STYLE = Object.freeze({
  dotShape: 'rounded',
  cornerShape: 'rounded',
  fgColor: '#1e3a5f',
  bgColor: '#ffffff',
  logoSrc: '',
  logoSize: 0.22,
  frame: false,
  frameColor: '#1e3a5f',
  caption: '',
});

function pick(...vals) {
  for (const v of vals) {
    if (v !== null && v !== undefined && v !== '') return v;
  }
  return undefined;
}

/**
 * Merge defaults → template → per-QR override.
 * @param {object} qr   Row from qr_codes (snake_case fields). May be {} for preview.
 * @param {object|null} template Row from qr_brand_templates (snake_case). null = no template.
 * @param {object} ctx  { orgLogoUrl?: string }
 * @returns {object} Resolved style in camelCase.
 */
function resolveQrStyle(qr = {}, template = null, ctx = {}) {
  const t = template || {};
  const orgLogo = ctx.orgLogoUrl || '';

  // dot_shape resolution: per-QR > template > legacy `style` column > default
  const dotShape    = pick(qr.dot_shape,    t.dot_shape,    qr.style,         DEFAULT_STYLE.dotShape);
  const cornerShape = pick(qr.corner_shape, t.corner_shape, DEFAULT_STYLE.cornerShape);
  const fgColor     = pick(qr.fg_color,     t.fg_color,     DEFAULT_STYLE.fgColor);
  const bgColor     = pick(qr.bg_color,     t.bg_color,     DEFAULT_STYLE.bgColor);

  // Logo: source can be 'org' | 'custom' | 'none'
  const logoSrcChoice = pick(qr.logo_src, t.logo_src, 'org');
  const customLogoUrl = pick(qr.logo_url, t.logo_url, '');
  let logoSrc = '';
  if (logoSrcChoice === 'org')    logoSrc = orgLogo;
  if (logoSrcChoice === 'custom') logoSrc = customLogoUrl;
  // 'none' → '' (already)

  const logoSize = pick(qr.logo_size, t.logo_size, DEFAULT_STYLE.logoSize);

  // Frame is a boolean — `pick` skips false; handle explicitly
  const framePresent = qr.frame !== null && qr.frame !== undefined ? qr.frame
                     : (t.frame !== null && t.frame !== undefined ? t.frame
                     : DEFAULT_STYLE.frame);
  const frameColor = pick(qr.frame_color, t.frame_color, DEFAULT_STYLE.frameColor);
  const caption    = pick(qr.caption,     t.caption,     DEFAULT_STYLE.caption);

  return {
    dotShape, cornerShape,
    fgColor, bgColor,
    logoSrc, logoSize,
    frame: !!framePresent,
    frameColor,
    caption: caption || '',
  };
}

module.exports = { resolveQrStyle, DEFAULT_STYLE };
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd volunteerflow/backend && npx jest resolveQrStyle.test.js`
Expected: PASS — all 7 tests green.

- [ ] **Step 5: Commit**

```bash
git add volunteerflow/backend/src/lib/resolveQrStyle.js volunteerflow/backend/src/__tests__/resolveQrStyle.test.js
git commit -m "feat(qr): server-side brand style resolver"
```

---

## Task 3: Backend brand-template CRUD routes

**Files:**
- Modify: `volunteerflow/backend/src/routes/qr.js`
- Create: `volunteerflow/backend/src/__tests__/qrBrandTemplates.test.js`

- [ ] **Step 1: Write failing test**

Create `volunteerflow/backend/src/__tests__/qrBrandTemplates.test.js`:

```js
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd volunteerflow/backend && npx jest qrBrandTemplates.test.js`
Expected: FAIL — routes don't exist yet (404 on each request).

- [ ] **Step 3: Add brand-template routes to qr.js**

Open `volunteerflow/backend/src/routes/qr.js`. After the existing `mapQrCampaign` and `mapQrCode` mappers (around line 50), add a new mapper:

```js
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
```

Then add this section *before* the `// ── QR CAMPAIGNS` comment block:

```js
  // ── QR BRAND TEMPLATES ──────────────────────────────────────────────────────

  async function ensureDefaultTemplate(orgId) {
    const { rows } = await pool.query(
      'SELECT * FROM qr_brand_templates WHERE org_id = $1 ORDER BY is_default DESC, created_at ASC',
      [orgId]
    );
    if (rows.length > 0) return rows;
    const id = crypto.randomUUID();
    const { rows: created } = await pool.query(
      `INSERT INTO qr_brand_templates
         (id, org_id, name, is_default, logo_src, logo_url, logo_size,
          dot_shape, corner_shape, fg_color, bg_color, frame, frame_color, caption)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
      [id, orgId, 'Default', true, 'org', '', 0.22,
       'rounded', 'rounded', '#1e3a5f', '#ffffff', false, '#1e3a5f', '']
    );
    return created;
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
         !!b.isDefault,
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd volunteerflow/backend && npx jest qrBrandTemplates.test.js`
Expected: PASS — all 4 tests green.

- [ ] **Step 5: Commit**

```bash
git add volunteerflow/backend/src/routes/qr.js volunteerflow/backend/src/__tests__/qrBrandTemplates.test.js
git commit -m "feat(qr): brand-template CRUD endpoints"
```

---

## Task 4: Extend qr-codes endpoints with overrides + resolved style

**Files:**
- Modify: `volunteerflow/backend/src/routes/qr.js`

- [ ] **Step 1: Update `mapQrCode` to merge resolved style and accept context**

In `volunteerflow/backend/src/routes/qr.js`, replace the existing `mapQrCode(row)` function with one that takes a resolution context. Around line 32, change:

```js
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
      resolvedStyle: resolvedStyle || null,
    };
  }
```

- [ ] **Step 2: Add a helper to resolve a batch of QR codes**

After `mapQrCode`, add at the top of the router setup:

```js
  const { resolveQrStyle } = require('../lib/resolveQrStyle');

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
```

- [ ] **Step 3: Update `GET /codes` to use `resolveBatch`**

Replace the existing `router.get('/codes', ...)` body:

```js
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
```

- [ ] **Step 4: Update `POST /codes` to accept new override fields and return resolved style**

Find the existing `router.post('/codes', ...)` block. Replace with:

```js
  router.post('/codes', requireAuth, writeLimiter, async (req, res) => {
    try {
      const b = req.body || {};
      if (!b.content || typeof b.content !== 'string' || !b.content.trim()) {
        return res.status(400).json({ success: false, error: 'content is required' });
      }
      const qrType = typeof b.type === 'string' ? b.type : 'URL';
      const id = crypto.randomUUID();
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
```

- [ ] **Step 5: Update `PATCH /codes/:id` field map to include override fields**

Find the existing `fieldMap` object inside `router.patch('/codes/:id', ...)`. Replace:

```js
      const fieldMap = {
        name: 'name', status: 'status', campaignId: 'campaign_id',
        totalScans: 'total_scans', lastScannedAt: 'last_scanned_at',
        templateId: 'template_id',
        fgColor: 'fg_color', bgColor: 'bg_color',
        dotShape: 'dot_shape', cornerShape: 'corner_shape',
        logoSrc: 'logo_src', logoUrl: 'logo_url', logoSize: 'logo_size',
        frame: 'frame', frameColor: 'frame_color', caption: 'caption',
      };
```

And after the `RETURNING *` returns `rows`, replace the `res.json` call with:

```js
      const [resolved] = await resolveBatch(rows, req.orgId);
      res.json({ success: true, data: resolved });
```

- [ ] **Step 6: Run all qr-related tests**

Run: `cd volunteerflow/backend && npx jest qr`
Expected: PASS — `qrBrandTemplates.test.js` and `resolveQrStyle.test.js` both green.

- [ ] **Step 7: Smoke-test the API manually**

Start the backend: `cd volunteerflow/backend && npm run dev`. In a second terminal:

```bash
TOKEN=$(node -e "console.log(require('jsonwebtoken').sign({sub:'admin-1',email:'a@b.com',role:'admin'},'$JWT_SECRET',{expiresIn:'1h'}))")
curl -H "Authorization: Bearer $TOKEN" http://localhost:3001/api/qr/brand-templates
```

Expected: returns `{success:true,data:[{name:'Default',...}]}` (auto-creates the default).

Stop the backend with Ctrl+C.

- [ ] **Step 8: Commit**

```bash
git add volunteerflow/backend/src/routes/qr.js
git commit -m "feat(qr): return resolved brand style on /codes endpoints"
```

---

## Task 5: Frontend types

**Files:**
- Modify: `volunteerflow/frontend/src/lib/qrManager.ts`

- [ ] **Step 1: Add types and extend `SavedQrCode`**

At the top of `volunteerflow/frontend/src/lib/qrManager.ts`, after the existing type aliases (around line 6), add:

```ts
export type DotShape    = 'square' | 'rounded' | 'dots' | 'classy' | 'paw' | 'heart' | 'leaf' | 'star' | 'hexagon';
export type CornerShape = 'square' | 'rounded' | 'dots' | 'leaf';
export type LogoSrc     = 'org' | 'custom' | 'none';

export interface BrandTemplate {
  id: string;
  name: string;
  isDefault: boolean;
  logoSrc: LogoSrc;
  logoUrl: string;       // base64 data URL or http URL; only used when logoSrc='custom'
  logoSize: number;      // 0.15–0.30
  dotShape: DotShape;
  cornerShape: CornerShape;
  fgColor: string;
  bgColor: string;
  frame: boolean;
  frameColor: string;
  caption: string;
  createdAt: string;
  updatedAt: string;
}

export interface ResolvedQrStyle {
  dotShape: DotShape;
  cornerShape: CornerShape;
  fgColor: string;
  bgColor: string;
  logoSrc: string;       // resolved URL or '' (no logo)
  logoSize: number;
  frame: boolean;
  frameColor: string;
  caption: string;
}
```

- [ ] **Step 2: Extend `SavedQrCode` to include resolved style + override fields**

Replace the existing `SavedQrCode` interface (around line 67) with:

```ts
export interface SavedQrCode {
  id: string;
  name: string;
  type: QrType;
  content: string;
  displayValue: string;
  // Existing legacy + per-QR overrides (all nullable on the wire)
  fgColor?: string | null;
  bgColor?: string | null;
  style?: QrStyle | null;
  dotShape?: DotShape | null;
  cornerShape?: CornerShape | null;
  logoSrc?: LogoSrc | null;
  logoUrl?: string | null;
  logoSize?: number | null;
  frame?: boolean | null;
  frameColor?: string | null;
  caption?: string | null;
  templateId?: string;
  // Other
  size: number;
  includeMargin: boolean;
  status: QrStatus;
  createdAt: string;
  totalScans: number;
  lastScannedAt?: string;
  campaignId?: string;
  // Server-merged style — render directly from this
  resolvedStyle: ResolvedQrStyle;
}
```

Also update `SEED_QR_CODES` to include a `resolvedStyle` field — for each seed, add `resolvedStyle: { dotShape: 'rounded', cornerShape: 'rounded', fgColor: q.fgColor, bgColor: q.bgColor, logoSrc: '', logoSize: 0.22, frame: false, frameColor: '#1e3a5f', caption: '' }` (use the seed's actual `fgColor`/`bgColor`).

- [ ] **Step 3: Type-check**

Run: `cd volunteerflow/frontend && npx tsc --noEmit`
Expected: PASS (no type errors). If `qr.tsx` reports errors about missing `resolvedStyle` on QR codes, ignore for now — Task 8 fixes that. (If errors block, add `as any` to the offending QR-card JSX as a temporary measure, removed in Task 8.)

- [ ] **Step 4: Commit**

```bash
git add volunteerflow/frontend/src/lib/qrManager.ts
git commit -m "feat(qr): add BrandTemplate and ResolvedQrStyle types"
```

---

## Task 6: Shape registry

**Files:**
- Create: `volunteerflow/frontend/src/components/qr/shapes.ts`

The registry is two `Record`s: a function per shape that returns an SVG `d` string. Each function takes the module-cell rect: `(x, y, size)` where `size` is the cell width in pixels.

- [ ] **Step 1: Create the shape registry**

Create `volunteerflow/frontend/src/components/qr/shapes.ts`:

```ts
import type { DotShape, CornerShape } from '@/lib/qrManager';

// Each path generator returns an SVG `d` string drawing one module within
// the bounding box (x, y, size).
type PathFn = (x: number, y: number, size: number) => string;

// ─── Data-module dot shapes ───────────────────────────────────────────────────

export const DOT_SHAPES: Record<DotShape, PathFn> = {
  square: (x, y, s) =>
    `M${x} ${y}h${s}v${s}h-${s}z`,

  rounded: (x, y, s) => {
    const r = s * 0.3;
    return `M${x + r} ${y}h${s - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${s - 2 * r}a${r} ${r} 0 0 1 -${r} ${r}h-${s - 2 * r}a${r} ${r} 0 0 1 -${r} -${r}v-${s - 2 * r}a${r} ${r} 0 0 1 ${r} -${r}z`;
  },

  dots: (x, y, s) => {
    const r = s / 2;
    return `M${x + r} ${y}a${r} ${r} 0 1 0 0 ${s}a${r} ${r} 0 1 0 0 -${s}z`;
  },

  // Classy: rounded on TL+BR, sharp on TR+BL
  classy: (x, y, s) => {
    const r = s * 0.45;
    return `M${x + r} ${y}h${s - r}v${s - r}a${r} ${r} 0 0 1 -${r} ${r}h-${s - r}v-${s - r}a${r} ${r} 0 0 1 ${r} -${r}z`;
  },

  // ── Themed shapes — hand-tuned to scan reliably at QR module size ────────

  // Paw: a small pad with three "toe" bumps on top
  paw: (x, y, s) => {
    const cx = x + s / 2, cy = y + s * 0.62;
    const padR = s * 0.32;
    const toeR = s * 0.16;
    const toeY = y + s * 0.22;
    const toeOffset = s * 0.28;
    return [
      // Pad (rounded)
      `M${cx - padR} ${cy}a${padR} ${padR * 0.85} 0 1 0 ${padR * 2} 0a${padR} ${padR * 0.85} 0 1 0 -${padR * 2} 0z`,
      // Three toes
      `M${cx - toeR} ${toeY}a${toeR} ${toeR} 0 1 0 ${toeR * 2} 0a${toeR} ${toeR} 0 1 0 -${toeR * 2} 0z`,
      `M${cx - toeOffset - toeR} ${toeY + s * 0.05}a${toeR * 0.85} ${toeR * 0.85} 0 1 0 ${toeR * 1.7} 0a${toeR * 0.85} ${toeR * 0.85} 0 1 0 -${toeR * 1.7} 0z`,
      `M${cx + toeOffset - toeR * 0.85} ${toeY + s * 0.05}a${toeR * 0.85} ${toeR * 0.85} 0 1 0 ${toeR * 1.7} 0a${toeR * 0.85} ${toeR * 0.85} 0 1 0 -${toeR * 1.7} 0z`,
    ].join(' ');
  },

  // Heart
  heart: (x, y, s) => {
    const cx = x + s / 2, top = y + s * 0.18;
    return `M${cx} ${top + s * 0.16} C${cx - s * 0.5} ${top - s * 0.18}, ${cx - s * 0.5} ${top + s * 0.5}, ${cx} ${y + s} C${cx + s * 0.5} ${top + s * 0.5}, ${cx + s * 0.5} ${top - s * 0.18}, ${cx} ${top + s * 0.16}z`;
  },

  // Leaf: pointed oval tilted 45°
  leaf: (x, y, s) =>
    `M${x} ${y + s} Q${x} ${y}, ${x + s} ${y} Q${x + s} ${y + s}, ${x} ${y + s}z`,

  // Five-point star
  star: (x, y, s) => {
    const cx = x + s / 2, cy = y + s / 2;
    const outer = s * 0.5, inner = s * 0.22;
    let d = '';
    for (let i = 0; i < 10; i++) {
      const angle = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 === 0 ? outer : inner;
      const px = cx + r * Math.cos(angle);
      const py = cy + r * Math.sin(angle);
      d += (i === 0 ? 'M' : 'L') + px.toFixed(2) + ' ' + py.toFixed(2) + ' ';
    }
    return d + 'z';
  },

  // Regular hexagon, flat-top
  hexagon: (x, y, s) => {
    const cx = x + s / 2, cy = y + s / 2, r = s / 2;
    const h = (Math.sqrt(3) / 2) * r;
    return `M${cx - r} ${cy} L${cx - r / 2} ${cy - h} L${cx + r / 2} ${cy - h} L${cx + r} ${cy} L${cx + r / 2} ${cy + h} L${cx - r / 2} ${cy + h} z`;
  },
};

// ─── Finder-pattern (corner-square) shapes ───────────────────────────────────
// Each finder pattern is 7×7 modules: outer ring, inner space, inner 3×3 dot.
// We render the full 7s as a unit so we can shape it (rounded/leaf etc.).
// Function takes the top-left of the 7×7 area and the size of one module.

export const CORNER_OUTER_SHAPES: Record<CornerShape, PathFn> = {
  square: (x, y, s) => {
    const w = s * 7;
    const inner = s * 5; // hole
    const ix = x + s, iy = y + s;
    return `M${x} ${y}h${w}v${w}h-${w}z M${ix} ${iy}h${inner}v${inner}h-${inner}z`;
  },

  rounded: (x, y, s) => {
    const w = s * 7, r = s * 1.6;
    const ix = x + s, iy = y + s, iw = s * 5, ir = s * 1.0;
    return [
      `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${w - 2 * r}a${r} ${r} 0 0 1 -${r} ${r}h-${w - 2 * r}a${r} ${r} 0 0 1 -${r} -${r}v-${w - 2 * r}a${r} ${r} 0 0 1 ${r} -${r}z`,
      `M${ix + ir} ${iy}h${iw - 2 * ir}a${ir} ${ir} 0 0 1 ${ir} ${ir}v${iw - 2 * ir}a${ir} ${ir} 0 0 1 -${ir} ${ir}h-${iw - 2 * ir}a${ir} ${ir} 0 0 1 -${ir} -${ir}v-${iw - 2 * ir}a${ir} ${ir} 0 0 1 ${ir} -${ir}z`,
    ].join(' ');
  },

  dots: (x, y, s) => {
    // Outer: a circle ring (annulus) inscribed in the 7×7 box
    const cx = x + s * 3.5, cy = y + s * 3.5;
    const rOuter = s * 3.5, rInnerOfRing = s * 2.5;
    const rInnerDotOuter = s * 2.5, rInnerDotInner = s * 1.5;
    return [
      `M${cx + rOuter} ${cy}a${rOuter} ${rOuter} 0 1 1 -${rOuter * 2} 0a${rOuter} ${rOuter} 0 1 1 ${rOuter * 2} 0z`,
      `M${cx + rInnerOfRing} ${cy}a${rInnerOfRing} ${rInnerOfRing} 0 1 0 -${rInnerOfRing * 2} 0a${rInnerOfRing} ${rInnerOfRing} 0 1 0 ${rInnerOfRing * 2} 0z`,
    ].join(' ');
    // Note: inner-dot drawn separately by `CORNER_INNER_SHAPES`.
  },

  leaf: (x, y, s) => {
    // Outer: rounded square but only TL + BR rounded
    const w = s * 7, R = s * 2.4;
    const ix = x + s, iy = y + s, iw = s * 5, ir = s * 1.6;
    return [
      `M${x + R} ${y}h${w - R}v${w - R}a${R} ${R} 0 0 1 -${R} ${R}h-${w - R}v-${w - R}a${R} ${R} 0 0 1 ${R} -${R}z`,
      `M${ix + ir} ${iy}h${iw - ir}v${iw - ir}a${ir} ${ir} 0 0 1 -${ir} ${ir}h-${iw - ir}v-${iw - ir}a${ir} ${ir} 0 0 1 ${ir} -${ir}z`,
    ].join(' ');
  },
};

// Inner 3×3 dot (drawn on top of the outer ring, in fg color)
export const CORNER_INNER_SHAPES: Record<CornerShape, PathFn> = {
  square: (x, y, s) => {
    const ix = x + s * 2, iy = y + s * 2, w = s * 3;
    return `M${ix} ${iy}h${w}v${w}h-${w}z`;
  },
  rounded: (x, y, s) => {
    const ix = x + s * 2, iy = y + s * 2, w = s * 3, r = s * 0.7;
    return `M${ix + r} ${iy}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${w - 2 * r}a${r} ${r} 0 0 1 -${r} ${r}h-${w - 2 * r}a${r} ${r} 0 0 1 -${r} -${r}v-${w - 2 * r}a${r} ${r} 0 0 1 ${r} -${r}z`;
  },
  dots: (x, y, s) => {
    const cx = x + s * 3.5, cy = y + s * 3.5, r = s * 1.5;
    return `M${cx + r} ${cy}a${r} ${r} 0 1 1 -${r * 2} 0a${r} ${r} 0 1 1 ${r * 2} 0z`;
  },
  leaf: (x, y, s) => {
    const ix = x + s * 2, iy = y + s * 2, w = s * 3, r = s * 1.0;
    return `M${ix + r} ${iy}h${w - r}v${w - r}a${r} ${r} 0 0 1 -${r} ${r}h-${w - r}v-${w - r}a${r} ${r} 0 0 1 ${r} -${r}z`;
  },
};

export const DOT_SHAPE_LABELS: Record<DotShape, string> = {
  square:  'Square',
  rounded: 'Rounded',
  dots:    'Dots',
  classy:  'Classy',
  paw:     'Paw',
  heart:   'Heart',
  leaf:    'Leaf',
  star:    'Star',
  hexagon: 'Hexagon',
};

export const CORNER_SHAPE_LABELS: Record<CornerShape, string> = {
  square: 'Square',
  rounded: 'Rounded',
  dots:    'Circle',
  leaf:    'Leaf',
};
```

- [ ] **Step 2: Type-check**

Run: `cd volunteerflow/frontend && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add volunteerflow/frontend/src/components/qr/shapes.ts
git commit -m "feat(qr): SVG shape registry for branded QR modules"
```

---

## Task 7: Scannability hint helper

**Files:**
- Create: `volunteerflow/frontend/src/components/qr/scannabilityHint.ts`

- [ ] **Step 1: Create the helper**

```ts
import type { ResolvedQrStyle, DotShape } from '@/lib/qrManager';

const NOISY_SHAPES: DotShape[] = ['paw', 'heart', 'leaf'];

/**
 * Returns 'risky' when the combination of shape + logo is likely to
 * impair scanning. Used to surface a warning, not block save.
 */
export function scannabilityHint(style: ResolvedQrStyle): 'good' | 'risky' {
  const noisyShape = NOISY_SHAPES.includes(style.dotShape);
  const hasLogo = !!style.logoSrc;
  if (noisyShape && hasLogo && style.logoSize > 0.22) return 'risky';
  return 'good';
}
```

- [ ] **Step 2: Type-check**

Run: `cd volunteerflow/frontend && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add volunteerflow/frontend/src/components/qr/scannabilityHint.ts
git commit -m "feat(qr): scannabilityHint helper"
```

---

## Task 8: BrandedQrCode component

**Files:**
- Modify: `volunteerflow/frontend/package.json`
- Create: `volunteerflow/frontend/src/components/qr/BrandedQrCode.tsx`
- Modify: `volunteerflow/frontend/src/pages/qr.tsx` (small import & one render swap)

- [ ] **Step 1: Install the `qrcode` matrix-generator package**

Run: `cd volunteerflow/frontend && npm install qrcode@^1.5.4 && npm install -D @types/qrcode`

Verify `package.json` now lists `qrcode` in dependencies and `@types/qrcode` in devDependencies. Commit the lockfile in step 4.

- [ ] **Step 2: Create the component**

Create `volunteerflow/frontend/src/components/qr/BrandedQrCode.tsx`:

```tsx
import { useMemo } from 'react';
import QRCode from 'qrcode';
import type { ResolvedQrStyle } from '@/lib/qrManager';
import {
  DOT_SHAPES,
  CORNER_OUTER_SHAPES,
  CORNER_INNER_SHAPES,
} from './shapes';

interface BrandedQrCodeProps {
  value: string;
  size?: number;
  style: ResolvedQrStyle;
  /** id assigned to the inner SVG element so downloadQr() can target it */
  id?: string;
  /** Override error correction. Default 'H' if logo present, else 'M'. */
  errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H';
  className?: string;
}

interface ModuleGrid {
  size: number;        // grid dimension, e.g. 21, 25, 29 ...
  data: boolean[][];
}

function buildMatrix(value: string, ec: 'L' | 'M' | 'Q' | 'H'): ModuleGrid {
  const code = QRCode.create(value, { errorCorrectionLevel: ec });
  const dim = code.modules.size;
  const buf = code.modules.data;
  const data: boolean[][] = [];
  for (let row = 0; row < dim; row++) {
    const r: boolean[] = [];
    for (let col = 0; col < dim; col++) r.push(!!buf[row * dim + col]);
    data.push(r);
  }
  return { size: dim, data };
}

// 7×7 finder pattern at TL, TR, BL — recognized by their fixed position
function isFinderModule(row: number, col: number, dim: number): boolean {
  if (row < 7 && col < 7) return true;
  if (row < 7 && col >= dim - 7) return true;
  if (row >= dim - 7 && col < 7) return true;
  return false;
}

export default function BrandedQrCode({
  value,
  size = 256,
  style,
  id,
  errorCorrectionLevel,
  className,
}: BrandedQrCodeProps) {
  const ec: 'L' | 'M' | 'Q' | 'H' = errorCorrectionLevel ?? (style.logoSrc ? 'H' : 'M');

  const { matrix, modulePx } = useMemo(() => {
    const m = buildMatrix(value || ' ', ec);
    return { matrix: m, modulePx: size / (m.size + 2) }; // 1-module margin each side
  }, [value, ec, size]);

  const margin = modulePx; // 1-module margin
  const dotShape = DOT_SHAPES[style.dotShape] || DOT_SHAPES.square;
  const cornerOuter = CORNER_OUTER_SHAPES[style.cornerShape] || CORNER_OUTER_SHAPES.square;
  const cornerInner = CORNER_INNER_SHAPES[style.cornerShape] || CORNER_INNER_SHAPES.square;

  // Build path strings
  const dotPaths: string[] = [];
  for (let row = 0; row < matrix.size; row++) {
    for (let col = 0; col < matrix.size; col++) {
      if (!matrix.data[row][col]) continue;
      if (isFinderModule(row, col, matrix.size)) continue;
      const x = margin + col * modulePx;
      const y = margin + row * modulePx;
      dotPaths.push(dotShape(x, y, modulePx));
    }
  }
  const dotsD = dotPaths.join(' ');

  // Three finder patterns
  const finderPositions: Array<[number, number]> = [
    [0, 0],
    [0, matrix.size - 7],
    [matrix.size - 7, 0],
  ];
  const finderOuterPaths = finderPositions.map(([r, c]) =>
    cornerOuter(margin + c * modulePx, margin + r * modulePx, modulePx),
  ).join(' ');
  const finderInnerPaths = finderPositions.map(([r, c]) =>
    cornerInner(margin + c * modulePx, margin + r * modulePx, modulePx),
  ).join(' ');

  // Frame metrics
  const framePad = style.frame ? size * 0.06 : 0;
  const captionH = style.frame && style.caption ? size * 0.10 : 0;
  const totalW = size + framePad * 2;
  const totalH = size + framePad * 2 + captionH;

  // Logo overlay
  const logoBoxSize = size * style.logoSize;
  const logoX = framePad + (size - logoBoxSize) / 2;
  const logoY = framePad + (size - logoBoxSize) / 2;
  const logoPad = logoBoxSize * 0.08; // white halo so QR doesn't touch the logo

  return (
    <svg
      id={id}
      className={className}
      width={totalW}
      height={totalH}
      viewBox={`0 0 ${totalW} ${totalH}`}
      xmlns="http://www.w3.org/2000/svg"
    >
      {/* Frame */}
      {style.frame && (
        <rect
          x={0}
          y={0}
          width={totalW}
          height={totalH}
          rx={size * 0.04}
          fill={style.frameColor}
        />
      )}

      {/* QR background */}
      <rect
        x={framePad}
        y={framePad}
        width={size}
        height={size}
        rx={style.frame ? size * 0.02 : 0}
        fill={style.bgColor}
      />

      {/* QR modules — translate group into the framed area */}
      <g transform={`translate(${framePad}, ${framePad})`} fill={style.fgColor}>
        <path d={dotsD} />
        <path d={finderOuterPaths} />
        <path d={finderInnerPaths} />
      </g>

      {/* Logo overlay (with white halo) */}
      {style.logoSrc && (
        <g>
          <rect
            x={logoX - logoPad}
            y={logoY - logoPad}
            width={logoBoxSize + logoPad * 2}
            height={logoBoxSize + logoPad * 2}
            rx={logoBoxSize * 0.18}
            fill={style.bgColor}
          />
          <image
            href={style.logoSrc}
            x={logoX}
            y={logoY}
            width={logoBoxSize}
            height={logoBoxSize}
            preserveAspectRatio="xMidYMid meet"
          />
        </g>
      )}

      {/* Caption */}
      {style.frame && style.caption && (
        <text
          x={totalW / 2}
          y={framePad + size + captionH * 0.7}
          textAnchor="middle"
          fontFamily="ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto"
          fontSize={captionH * 0.6}
          fontWeight={600}
          fill={style.bgColor}
        >
          {style.caption}
        </text>
      )}
    </svg>
  );
}
```

- [ ] **Step 3: Verify visually — temporary smoke test**

Open `volunteerflow/frontend/src/pages/qr.tsx` and find the "Right: live preview" block (around line 448). Replace just the inner `<QRCodeSVG ... />` element with:

```tsx
            <BrandedQrCode
              id="qr-creator-svg"
              value={content}
              size={200}
              style={{
                dotShape: style as DotShape,
                cornerShape: 'rounded',
                fgColor, bgColor,
                logoSrc: '', logoSize: 0.22,
                frame: false, frameColor: fgColor, caption: '',
              }}
            />
```

And add the import at the top:

```tsx
import BrandedQrCode from '@/components/qr/BrandedQrCode';
import type { DotShape } from '@/lib/qrManager';
```

(Remove this temporary smoke test in Task 9 when we wire `resolvedStyle` properly. Keeping it here as a sanity check that the renderer works.)

Run: `cd volunteerflow/frontend && npm run dev` then open `/qr` → Create tab. Type a URL, switch through `square` / `rounded` / `dots` styles in the existing style picker.

Expected: live preview re-renders correctly for each style. Scan one with your phone — should resolve to the typed URL.

Stop with Ctrl+C.

- [ ] **Step 4: Commit**

```bash
git add volunteerflow/frontend/package.json volunteerflow/frontend/package-lock.json volunteerflow/frontend/src/components/qr/BrandedQrCode.tsx volunteerflow/frontend/src/pages/qr.tsx
git commit -m "feat(qr): BrandedQrCode SVG renderer + qrcode matrix dep"
```

---

## Task 9: Wire BrandedQrCode through `qr.tsx` (preview, card, download)

**Files:**
- Modify: `volunteerflow/frontend/src/pages/qr.tsx`

- [ ] **Step 1: Replace the QrCreator preview to use the resolved style**

In `QrCreator` (around line 260), add a new state for the resolved style derived from form fields. Replace the live preview block (around line 449–453) with:

```tsx
        <p className="text-xs font-semibold text-neutral-400 uppercase tracking-wider">Live Preview</p>
        <BrandedQrCode
          id="qr-creator-svg"
          value={content}
          size={220}
          style={{
            dotShape: (overrides.dotShape ?? defaultTemplate?.dotShape ?? 'rounded') as DotShape,
            cornerShape: (overrides.cornerShape ?? defaultTemplate?.cornerShape ?? 'rounded'),
            fgColor: fgColor,
            bgColor: bgColor,
            logoSrc: resolvedLogoSrc,
            logoSize: overrides.logoSize ?? defaultTemplate?.logoSize ?? 0.22,
            frame: overrides.frame ?? defaultTemplate?.frame ?? false,
            frameColor: overrides.frameColor ?? defaultTemplate?.frameColor ?? fgColor,
            caption: overrides.caption ?? defaultTemplate?.caption ?? '',
          }}
        />
```

(Where `overrides` and `defaultTemplate` come from Task 10. This step assumes Task 10 will add them — for now, until Task 10, you can hardcode `const overrides: Partial<BrandTemplate> = {};` and `const defaultTemplate = null;` at the top of `QrCreator` so this compiles. Task 10 fills them in.)

- [ ] **Step 2: Replace `QrCard` rendering to use `qr.resolvedStyle`**

Around line 598 in `QrCard`, replace both the hidden full-size SVG and the visible thumbnail. Replace the existing block:

```tsx
      <div className="hidden">
        <QRCodeSVG id={dlId} value={qr.content} size={512} fgColor={qr.fgColor} bgColor={qr.bgColor} level="M" includeMargin />
      </div>

      <div className="flex-shrink-0 p-2 rounded-xl" style={{ backgroundColor: qr.bgColor }}>
        <QRCodeSVG value={qr.content} size={64} fgColor={qr.fgColor} bgColor={qr.bgColor} level="M" includeMargin={false} />
      </div>
```

with:

```tsx
      <div className="hidden">
        <BrandedQrCode id={dlId} value={qr.content} size={512} style={qr.resolvedStyle} />
      </div>

      <div className="flex-shrink-0 p-2 rounded-xl" style={{ backgroundColor: qr.resolvedStyle.bgColor }}>
        <BrandedQrCode value={qr.content} size={64} style={qr.resolvedStyle} />
      </div>
```

Also remove the unused `QRCodeSVG` import block at the top of the file (around line 32–35) — `BrandedQrCode` replaces it everywhere.

- [ ] **Step 3: Type-check + visual verify**

Run: `cd volunteerflow/frontend && npx tsc --noEmit`
Expected: PASS.

Run: `npm run dev`. Open `/qr`. Confirm:
- All QR Codes tab: each card thumbnail renders via `BrandedQrCode` (visually identical to before since defaults match)
- Download menu still works: PNG/SVG/PDF all produce correct images
- Create tab live preview updates as you change style/colors

Stop with Ctrl+C.

- [ ] **Step 4: Commit**

```bash
git add volunteerflow/frontend/src/pages/qr.tsx
git commit -m "feat(qr): replace QRCodeSVG with BrandedQrCode in /qr page"
```

---

## Task 10: BrandingControls + per-QR overrides in QrCreator

**Files:**
- Create: `volunteerflow/frontend/src/components/qr/BrandingControls.tsx`
- Modify: `volunteerflow/frontend/src/pages/qr.tsx`

The `BrandingControls` component is shared between the org settings tab and the per-QR override section. It is a controlled form that emits a partial `BrandTemplate`.

- [ ] **Step 1: Create `BrandingControls`**

```tsx
// volunteerflow/frontend/src/components/qr/BrandingControls.tsx
import { useRef } from 'react';
import { Upload, AlertTriangle } from 'lucide-react';
import type { BrandTemplate, DotShape, CornerShape, LogoSrc } from '@/lib/qrManager';
import { DOT_SHAPE_LABELS, CORNER_SHAPE_LABELS } from './shapes';
import { scannabilityHint } from './scannabilityHint';
import BrandedQrCode from './BrandedQrCode';

interface Props {
  value: Partial<BrandTemplate>;
  onChange: (next: Partial<BrandTemplate>) => void;
  /** When provided, used to render the `Org logo` preview thumbnail. */
  orgLogoUrl?: string;
}

const inputCls = 'w-full px-3 py-2.5 text-sm border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 rounded-lg focus:ring-2 focus:ring-primary-500 outline-none';

export default function BrandingControls({ value, onChange, orgLogoUrl = '' }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const v = value;

  function set<K extends keyof BrandTemplate>(key: K, val: BrandTemplate[K]) {
    onChange({ ...v, [key]: val });
  }

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      onChange({ ...v, logoSrc: 'custom', logoUrl: reader.result as string });
    };
    reader.readAsDataURL(file);
  }

  // Compute resolved style for hint
  const resolved = {
    dotShape: (v.dotShape || 'rounded') as DotShape,
    cornerShape: (v.cornerShape || 'rounded') as CornerShape,
    fgColor: v.fgColor || '#1e3a5f',
    bgColor: v.bgColor || '#ffffff',
    logoSrc: v.logoSrc === 'org' ? orgLogoUrl : v.logoSrc === 'custom' ? (v.logoUrl || '') : '',
    logoSize: v.logoSize ?? 0.22,
    frame: v.frame ?? false,
    frameColor: v.frameColor || '#1e3a5f',
    caption: v.caption || '',
  };
  const hint = scannabilityHint(resolved);

  const dotShapes: DotShape[] = ['square', 'rounded', 'dots', 'classy', 'paw', 'heart', 'leaf', 'star', 'hexagon'];
  const cornerShapes: CornerShape[] = ['square', 'rounded', 'dots', 'leaf'];

  return (
    <div className="space-y-5">
      {/* Module shape gallery */}
      <div>
        <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-2 uppercase tracking-wide">Module Shape</label>
        <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
          {dotShapes.map((shape) => {
            const isActive = (v.dotShape || 'rounded') === shape;
            return (
              <button
                key={shape}
                type="button"
                onClick={() => set('dotShape', shape)}
                className={`p-2 rounded-xl border-2 transition-all ${isActive
                  ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20'
                  : 'border-neutral-200 dark:border-neutral-700 hover:border-neutral-300'}`}
              >
                <BrandedQrCode
                  value="https://x"
                  size={64}
                  style={{ ...resolved, dotShape: shape, logoSrc: '', frame: false }}
                />
                <div className="text-[10px] mt-1 text-center font-medium text-neutral-600 dark:text-neutral-300">
                  {DOT_SHAPE_LABELS[shape]}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Corner shape */}
      <div>
        <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-2 uppercase tracking-wide">Corner Shape</label>
        <div className="flex gap-2">
          {cornerShapes.map((shape) => (
            <button
              key={shape}
              type="button"
              onClick={() => set('cornerShape', shape)}
              className={`flex-1 py-2 rounded-lg border text-xs font-semibold transition-all ${
                (v.cornerShape || 'rounded') === shape
                  ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20 text-primary-600'
                  : 'border-neutral-200 dark:border-neutral-700 text-neutral-500'
              }`}
            >{CORNER_SHAPE_LABELS[shape]}</button>
          ))}
        </div>
      </div>

      {/* Colors */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1.5 uppercase tracking-wide">Foreground</label>
          <div className="flex items-center gap-2">
            <input type="color" value={v.fgColor || '#1e3a5f'} onChange={(e) => set('fgColor', e.target.value)} className="w-10 h-10 rounded-lg border cursor-pointer" />
            <input value={v.fgColor || '#1e3a5f'} onChange={(e) => set('fgColor', e.target.value)} className={inputCls + ' font-mono'} maxLength={7} />
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1.5 uppercase tracking-wide">Background</label>
          <div className="flex items-center gap-2">
            <input type="color" value={v.bgColor || '#ffffff'} onChange={(e) => set('bgColor', e.target.value)} className="w-10 h-10 rounded-lg border cursor-pointer" />
            <input value={v.bgColor || '#ffffff'} onChange={(e) => set('bgColor', e.target.value)} className={inputCls + ' font-mono'} maxLength={7} />
          </div>
        </div>
      </div>

      {/* Logo */}
      <div>
        <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-2 uppercase tracking-wide">Center Logo</label>
        <div className="flex gap-2 mb-2">
          {(['org', 'custom', 'none'] as LogoSrc[]).map((src) => (
            <button
              key={src}
              type="button"
              onClick={() => set('logoSrc', src)}
              className={`flex-1 py-2 rounded-lg border text-xs font-semibold ${
                (v.logoSrc || 'org') === src
                  ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20 text-primary-600'
                  : 'border-neutral-200 dark:border-neutral-700 text-neutral-500'
              }`}
            >{src === 'org' ? 'Org Logo' : src === 'custom' ? 'Upload' : 'None'}</button>
          ))}
        </div>
        {v.logoSrc === 'org' && !orgLogoUrl && (
          <p className="text-xs text-warning-600">No org logo set — upload one in Organization settings, or pick Upload here.</p>
        )}
        {v.logoSrc === 'custom' && (
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => fileRef.current?.click()} className="flex items-center gap-2 px-3 py-2 text-xs font-medium border border-neutral-300 dark:border-neutral-600 rounded-lg hover:bg-neutral-50 dark:hover:bg-neutral-700">
              <Upload className="w-3.5 h-3.5" /> {v.logoUrl ? 'Replace image' : 'Upload image'}
            </button>
            {v.logoUrl && <img src={v.logoUrl} alt="logo preview" className="w-8 h-8 object-contain rounded" />}
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onFile} />
          </div>
        )}
        {v.logoSrc !== 'none' && (
          <div className="mt-3">
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1 uppercase tracking-wide">Logo Size: {Math.round((v.logoSize ?? 0.22) * 100)}%</label>
            <input type="range" min={0.15} max={0.30} step={0.01} value={v.logoSize ?? 0.22} onChange={(e) => set('logoSize', parseFloat(e.target.value))} className="w-full" />
          </div>
        )}
      </div>

      {/* Frame */}
      <div>
        <label className="flex items-center gap-2 mb-2">
          <input type="checkbox" checked={!!v.frame} onChange={(e) => set('frame', e.target.checked)} />
          <span className="text-xs font-semibold text-neutral-600 dark:text-neutral-400 uppercase tracking-wide">Frame with caption</span>
        </label>
        {v.frame && (
          <div className="grid grid-cols-2 gap-3 pl-6">
            <div>
              <label className="block text-xs text-neutral-500 mb-1">Frame color</label>
              <div className="flex items-center gap-2">
                <input type="color" value={v.frameColor || '#1e3a5f'} onChange={(e) => set('frameColor', e.target.value)} className="w-8 h-8 rounded border cursor-pointer" />
                <input value={v.frameColor || '#1e3a5f'} onChange={(e) => set('frameColor', e.target.value)} className={inputCls + ' font-mono text-xs'} maxLength={7} />
              </div>
            </div>
            <div>
              <label className="block text-xs text-neutral-500 mb-1">Caption</label>
              <input value={v.caption || ''} onChange={(e) => set('caption', e.target.value)} placeholder="SCAN ME" maxLength={40} className={inputCls + ' text-xs'} />
            </div>
          </div>
        )}
      </div>

      {/* Scannability warning */}
      {hint === 'risky' && (
        <div className="flex items-start gap-2 p-3 bg-warning-50 dark:bg-warning-900/20 border border-warning-200 dark:border-warning-800 rounded-lg">
          <AlertTriangle className="w-4 h-4 text-warning-600 flex-shrink-0 mt-0.5" />
          <p className="text-xs text-warning-700 dark:text-warning-400">
            This combination of themed shape + large logo may be hard to scan. Consider reducing the logo size below 22% or switching to a simpler dot shape.
          </p>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Wire BrandingControls into QrCreator**

In `volunteerflow/frontend/src/pages/qr.tsx`, modify `QrCreator`:

1. Add imports at the top:
```tsx
import BrandingControls from '@/components/qr/BrandingControls';
import type { BrandTemplate, DotShape, CornerShape } from '@/lib/qrManager';
```

2. Inside `QrCreator`, fetch the default template + org logo on mount:
```tsx
  const [defaultTemplate, setDefaultTemplate] = useState<BrandTemplate | null>(null);
  const [orgLogoUrl,      setOrgLogoUrl]     = useState<string>('');
  const [overrides,       setOverrides]     = useState<Partial<BrandTemplate>>({});
  const [customizing,     setCustomizing]   = useState(false);

  useEffect(() => {
    api.get<BrandTemplate[]>('/qr/brand-templates')
      .then((tpls) => setDefaultTemplate(tpls.find((t) => t.isDefault) ?? tpls[0] ?? null))
      .catch(() => {});
    api.get<{ logoBase64?: string; logoUrl?: string }>('/settings/org')
      .then((s) => setOrgLogoUrl(s.logoBase64 || s.logoUrl || ''))
      .catch(() => {});
  }, []);
```

(If the `/settings/org` endpoint name differs in this codebase, use whichever endpoint `OrganizationTab` reads from. Search the file for `api.get` to confirm the path.)

3. Compute resolved logo and replace existing `fgColor`/`bgColor`/`style` UI with the BrandingControls (still allow the old top-level `fgColor`/`bgColor`/`style` state to drive overrides):

Replace the existing **Style** + **Colors** sections (~lines 397–428) of `QrCreator` with:

```tsx
        {/* Branding */}
        <div className="border border-neutral-200 dark:border-neutral-700 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-xs">
              <p className="font-semibold text-neutral-700 dark:text-neutral-200">
                {customizing ? 'Customizing this code' : `Using ${defaultTemplate?.name ?? 'default'} brand`}
              </p>
              <p className="text-neutral-400">
                {!customizing && defaultTemplate ? `${defaultTemplate.dotShape} · ${defaultTemplate.fgColor}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => { setCustomizing((c) => !c); setOverrides({}); }}
              className="text-xs font-semibold text-primary-600 hover:underline"
            >{customizing ? 'Use defaults' : 'Customize'}</button>
          </div>

          {customizing && (
            <BrandingControls
              value={{
                ...defaultTemplate,
                ...overrides,
              }}
              onChange={setOverrides}
              orgLogoUrl={orgLogoUrl}
            />
          )}
        </div>
```

4. Update the live preview block to drive from the merged style:

```tsx
      <div className="flex flex-col items-center justify-center gap-4">
        <p className="text-xs font-semibold text-neutral-400 uppercase tracking-wider">Live Preview</p>
        {(() => {
          const merged = { ...(defaultTemplate || {}), ...overrides };
          const previewStyle = {
            dotShape: (merged.dotShape || 'rounded') as DotShape,
            cornerShape: (merged.cornerShape || 'rounded') as CornerShape,
            fgColor: merged.fgColor || '#1e3a5f',
            bgColor: merged.bgColor || '#ffffff',
            logoSrc: merged.logoSrc === 'org' ? orgLogoUrl : merged.logoSrc === 'custom' ? (merged.logoUrl || '') : '',
            logoSize: merged.logoSize ?? 0.22,
            frame: merged.frame ?? false,
            frameColor: merged.frameColor || '#1e3a5f',
            caption: merged.caption || '',
          };
          return (
            <div className="p-6 rounded-2xl shadow-md" style={{ backgroundColor: previewStyle.bgColor }}>
              <BrandedQrCode id="qr-creator-svg" value={content} size={220} style={previewStyle} />
            </div>
          );
        })()}
        {destination && <p className="text-xs text-neutral-400 max-w-xs text-center break-all">{content}</p>}
      </div>
```

5. Update `handleSave` to include override fields when customizing:

```tsx
  async function handleSave() {
    if (!destination.trim() || saving) return;
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        name: name.trim() || `${typeInfo.label} QR`,
        type, content, displayValue: destination,
        size: 256, includeMargin: true, status: 'active',
        campaignId: campaignId || undefined,
        templateId: defaultTemplate?.id,
      };
      if (customizing) {
        Object.assign(payload, {
          dotShape:    overrides.dotShape    ?? null,
          cornerShape: overrides.cornerShape ?? null,
          fgColor:     overrides.fgColor     ?? null,
          bgColor:     overrides.bgColor     ?? null,
          logoSrc:     overrides.logoSrc     ?? null,
          logoUrl:     overrides.logoUrl     ?? null,
          logoSize:    overrides.logoSize    ?? null,
          frame:       overrides.frame       ?? null,
          frameColor:  overrides.frameColor  ?? null,
          caption:     overrides.caption     ?? null,
        });
      }
      const qr = await api.post<SavedQrCode>('/qr/codes', payload);
      setSaved(true);
      setTimeout(() => { setSaved(false); onCreated(qr); }, 700);
    } catch {
      toast.error('Failed to save QR code');
    } finally {
      setSaving(false);
    }
  }
```

6. Remove the obsolete top-level `fgColor`/`bgColor`/`style` state in QrCreator (now lives in `overrides` when customizing).

- [ ] **Step 3: Type-check + visual verify**

Run: `cd volunteerflow/frontend && npx tsc --noEmit`
Expected: PASS.

Run: `npm run dev`. Open `/qr` → Create tab.

Verify:
- "Using Default brand" pill shows the org's default
- Click "Customize" — the BrandingControls form appears, the live preview updates as fields change
- Save a paw-shape QR with a logo — confirm it stores and renders in the All QR Codes tab afterward

Stop with Ctrl+C.

- [ ] **Step 4: Commit**

```bash
git add volunteerflow/frontend/src/components/qr/BrandingControls.tsx volunteerflow/frontend/src/pages/qr.tsx
git commit -m "feat(qr): per-QR branding overrides in QrCreator"
```

---

## Task 11: QrBrandingTab — settings page editor

**Files:**
- Create: `volunteerflow/frontend/src/components/settings/QrBrandingTab.tsx`
- Modify: `volunteerflow/frontend/src/pages/settings.tsx`

- [ ] **Step 1: Create the settings tab**

```tsx
// volunteerflow/frontend/src/components/settings/QrBrandingTab.tsx
import { useEffect, useState } from 'react';
import { QrCode, Save } from 'lucide-react';
import Card from '@/components/Card';
import Button from '@/components/Button';
import BrandedQrCode from '@/components/qr/BrandedQrCode';
import BrandingControls from '@/components/qr/BrandingControls';
import { api } from '@/lib/api';
import type { BrandTemplate, DotShape, CornerShape } from '@/lib/qrManager';
import toast from 'react-hot-toast';

export default function QrBrandingTab() {
  const [tpl,    setTpl]    = useState<BrandTemplate | null>(null);
  const [draft,  setDraft]  = useState<Partial<BrandTemplate>>({});
  const [orgLogoUrl, setOrgLogoUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      api.get<BrandTemplate[]>('/qr/brand-templates'),
      api.get<{ logoBase64?: string; logoUrl?: string }>('/settings/org'),
    ])
      .then(([tpls, settings]) => {
        const def = tpls.find((t) => t.isDefault) ?? tpls[0];
        setTpl(def);
        setDraft(def);
        setOrgLogoUrl(settings.logoBase64 || settings.logoUrl || '');
      })
      .catch(() => toast.error('Failed to load brand template'))
      .finally(() => setLoading(false));
  }, []);

  async function save() {
    if (!tpl) return;
    setSaving(true);
    try {
      const updated = await api.put<BrandTemplate>(`/qr/brand-templates/${tpl.id}`, {
        ...tpl,
        ...draft,
      });
      setTpl(updated);
      setDraft(updated);
      toast.success('Brand template saved');
    } catch {
      toast.error('Failed to save');
    } finally {
      setSaving(false);
    }
  }

  if (loading || !tpl) {
    return <Card className="p-12 text-center"><div className="h-6 bg-neutral-100 dark:bg-neutral-700 rounded animate-pulse w-40 mx-auto" /></Card>;
  }

  const merged = { ...tpl, ...draft };
  const previewStyle = {
    dotShape: (merged.dotShape || 'rounded') as DotShape,
    cornerShape: (merged.cornerShape || 'rounded') as CornerShape,
    fgColor: merged.fgColor || '#1e3a5f',
    bgColor: merged.bgColor || '#ffffff',
    logoSrc: merged.logoSrc === 'org' ? orgLogoUrl : merged.logoSrc === 'custom' ? (merged.logoUrl || '') : '',
    logoSize: merged.logoSize ?? 0.22,
    frame: merged.frame ?? false,
    frameColor: merged.frameColor || '#1e3a5f',
    caption: merged.caption || '',
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold flex items-center gap-2">
          <QrCode className="w-5 h-5 text-primary-600" /> QR Branding
        </h2>
        <p className="text-sm text-neutral-500 mt-1">
          The default brand applied to every new QR code in this organization.
          Each individual QR can still override these values.
        </p>
      </div>

      <Card className="p-6">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <BrandingControls value={merged} onChange={setDraft} orgLogoUrl={orgLogoUrl} />
          <div className="flex flex-col items-center justify-start gap-3">
            <p className="text-xs font-semibold text-neutral-400 uppercase tracking-wider">Preview</p>
            <div className="p-6 rounded-2xl shadow-md" style={{ backgroundColor: previewStyle.bgColor }}>
              <BrandedQrCode value="https://volunteerflow.app" size={280} style={previewStyle} />
            </div>
          </div>
        </div>
        <div className="flex justify-end mt-6">
          <Button onClick={save} disabled={saving} variant="primary">
            <Save className="w-4 h-4 mr-1.5" /> {saving ? 'Saving…' : 'Save Brand Template'}
          </Button>
        </div>
      </Card>
    </div>
  );
}
```

- [ ] **Step 2: Register the tab in `settings.tsx`**

Open `volunteerflow/frontend/src/pages/settings.tsx`:

1. Add the dynamic import (around line 41):
```tsx
const QrBrandingTab = dynamic(() => import('@/components/settings/QrBrandingTab'), { ssr: false });
```

2. Add `'qr_branding'` to the `SettingsTab` type union (around line 45):
```tsx
type SettingsTab = ... | 'sso' | 'qr_branding';
```

3. Add the tab to `TAB_SECTIONS` (in the `Flow` section, around line 80):
```tsx
{ id: 'qr_branding', label: 'QR Branding', icon: QrCode, featureKey: 'custom_branding' },
```

(Import `QrCode` from `lucide-react` if not already imported.)

4. Add the case in `renderTab()` (around line 113):
```tsx
case 'qr_branding': return <QrBrandingTab />;
```

- [ ] **Step 3: Type-check + visual verify**

Run: `cd volunteerflow/frontend && npx tsc --noEmit`
Expected: PASS.

Run: `npm run dev`. Navigate to Settings → QR Branding tab.

Verify:
- Tab loads, shows the org's default template
- Editing any field updates the live preview
- Click "Save Brand Template" — toast confirms; refreshing the page reloads the saved values
- Go to `/qr` → Create tab → confirm "Using Default brand" pill now reflects the saved settings

Stop with Ctrl+C.

- [ ] **Step 4: Commit**

```bash
git add volunteerflow/frontend/src/components/settings/QrBrandingTab.tsx volunteerflow/frontend/src/pages/settings.tsx
git commit -m "feat(qr): QR Branding settings tab"
```

---

## Task 12: End-to-end smoke + scan test

**Files:** none — manual verification

- [ ] **Step 1: Run the full stack**

Run: `cd volunteerflow/backend && npm run dev` in one terminal, `cd volunteerflow/frontend && npm run dev` in another.

- [ ] **Step 2: Walk through the happy path**

In the browser at `localhost:3000`:

1. Sign in
2. Settings → QR Branding → set dot shape to **paw**, set fg to a brand color, save
3. `/qr` → Create tab → verify "Using Default brand (paw, ...)" pill
4. Type a real URL ("https://example.com"), save
5. All QR Codes tab → confirm thumbnail renders with paw shape
6. Download as PNG — open the image and verify it looks correct

- [ ] **Step 3: Scan with a phone**

Print or display the downloaded PNG full-size. Open your phone camera. Verify it scans and resolves to the expected URL.

If it fails to scan: try the same flow with `dotShape='rounded'`. If that scans and paw doesn't, the paw shape needs more tuning — adjust `DOT_SHAPES.paw` in `shapes.ts` (typically: simplify the toes, increase pad mass).

- [ ] **Step 4: Run all backend tests once more**

Run: `cd volunteerflow/backend && npm test`
Expected: PASS — full suite green, including new `qrBrandTemplates.test.js` and `resolveQrStyle.test.js`.

- [ ] **Step 5: Commit (if any tuning was applied)**

```bash
git add -p volunteerflow/frontend/src/components/qr/shapes.ts
git commit -m "fix(qr): tune paw-shape path for scannability"
```

---

## Self-review

- **Spec coverage:**
  - `qr_brand_templates` table — Task 1 ✓
  - Override columns on `qr_codes` — Task 1 ✓
  - Default template auto-creation — Task 3 (`ensureDefaultTemplate`) ✓
  - Server-side resolver — Tasks 2, 4 ✓
  - 9 dot shapes + 4 corner shapes — Task 6 ✓
  - `<BrandedQrCode>` component — Task 8 ✓
  - Logo overlay with white halo + auto error-correction bump to H — Task 8 ✓
  - Frame + caption — Task 8 ✓
  - Scannability hint — Task 7, surfaced in BrandingControls — Task 10 ✓
  - QR Branding settings tab — Task 11 ✓
  - Per-QR overrides in QrCreator with "Customize" toggle — Task 10 ✓
  - All `/qr` page rendering paths swapped to `BrandedQrCode` — Task 9 ✓
  - Backend brand-template CRUD with last-template guard — Task 3 ✓
  - Tests on backend (Jest+supertest) — Tasks 2, 3 ✓

- **Placeholder scan:** No "TBD" / "implement later" / "similar to". Each step contains the actual code or command.

- **Type consistency:** `BrandTemplate`, `ResolvedQrStyle`, `DotShape`, `CornerShape`, `LogoSrc` are defined once in Task 5 (`qrManager.ts`) and consumed identically across Tasks 6–11.
