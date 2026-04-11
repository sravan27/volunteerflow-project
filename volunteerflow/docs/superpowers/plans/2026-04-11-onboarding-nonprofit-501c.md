# Onboarding — Nonprofit 501(c) Disclosure Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When a new customer selects "Nonprofit" as their org type during onboarding Step 1, reveal inline fields to capture their EIN / 501(c) number and upload their IRS Determination Letter; persist both to the database.

**Architecture:** The existing `OrgStep` component in `onboarding.tsx` gains two new state fields (`einNumber`, `taxFile`) that render only when `orgType === 'nonprofit'`. On Continue, a non-blocking `api.upload('/settings/nonprofit-docs', fd)` fires if either field has a value. The backend receives the upload via a new `multer` disk-storage route mounted inside the existing `settings.js` router; `ein_number` and `tax_form_path` are persisted as new columns on the `users` table.

**Tech Stack:** Next.js 14 (Pages Router), React 18, Express.js, multer v2, PostgreSQL (`pg` Pool), supertest + JWT for backend tests.

---

## File Map

| Action   | Path                                                                   | Responsibility                                           |
|----------|------------------------------------------------------------------------|----------------------------------------------------------|
| Modify   | `volunteerflow/backend/src/db.js`                                      | Add `ein_number` + `tax_form_path` columns to `initDb`   |
| Create   | `volunteerflow/backend/uploads/tax-forms/.gitkeep`                     | Ensures upload dir is tracked by git                     |
| Modify   | `volunteerflow/backend/src/routes/settings.js`                         | Add multer config + `POST /settings/nonprofit-docs`      |
| Create   | `volunteerflow/backend/src/__tests__/nonprofit-docs.test.js`           | Supertest suite for the new endpoint                     |
| Modify   | `volunteerflow/frontend/src/pages/onboarding.tsx`                      | Inline reveal + upload call in `OrgStep`                 |

---

## Task 1: Add DB columns

**Files:**
- Modify: `volunteerflow/backend/src/db.js:2904-2907`

- [ ] **Step 1: Add the two ALTER TABLE statements**

  Open `db.js`. Find the block around line 2904 that reads:

  ```js
  await client.query(`
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS onboarding_dismissed BOOLEAN NOT NULL DEFAULT FALSE
  `);
  ```

  Add two lines immediately after it (before `await runMigrations(client)`):

  ```js
  await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS ein_number    TEXT`);
  await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS tax_form_path TEXT`);
  ```

- [ ] **Step 2: Verify the server starts without error**

  ```bash
  cd volunteerflow/backend && node -e "require('./src/db').initDb().then(() => { console.log('DB OK'); process.exit(0); }).catch(e => { console.error(e); process.exit(1); })"
  ```

  Expected: prints `DB OK` (or equivalent startup logs ending cleanly).

- [ ] **Step 3: Commit**

  ```bash
  git add volunteerflow/backend/src/db.js
  git commit -m "feat: add ein_number and tax_form_path columns to users"
  ```

---

## Task 2: Create the uploads directory

**Files:**
- Create: `volunteerflow/backend/uploads/tax-forms/.gitkeep`

- [ ] **Step 1: Create the directory and gitkeep**

  ```bash
  mkdir -p volunteerflow/backend/uploads/tax-forms
  touch volunteerflow/backend/uploads/tax-forms/.gitkeep
  ```

- [ ] **Step 2: Add uploads/ to .gitignore (keep .gitkeep tracked)**

  Open `volunteerflow/backend/.gitignore` (or the root `.gitignore`). Add:

  ```
  # Uploaded files — keep directory, ignore contents
  volunteerflow/backend/uploads/tax-forms/*
  !volunteerflow/backend/uploads/tax-forms/.gitkeep
  ```

- [ ] **Step 3: Commit**

  ```bash
  git add volunteerflow/backend/uploads/tax-forms/.gitkeep .gitignore
  git commit -m "chore: add uploads/tax-forms directory"
  ```

---

## Task 3: Backend endpoint (TDD)

**Files:**
- Create: `volunteerflow/backend/src/__tests__/nonprofit-docs.test.js`
- Modify: `volunteerflow/backend/src/routes/settings.js:184-187` (before `return router`)

### Step A — Write the failing tests

- [ ] **Step 1: Create the test file**

  Create `volunteerflow/backend/src/__tests__/nonprofit-docs.test.js`:

  ```js
  'use strict';
  require('dotenv').config();
  const request = require('supertest');
  const express = require('express');
  const jwt     = require('jsonwebtoken');
  const path    = require('path');
  const { Pool } = require('pg');

  const USER_SECRET = process.env.JWT_SECRET || 'test-user-secret';
  const TEST_ORG_ID = 'test-nonprofit-org-' + Date.now();

  function mintToken(orgId) {
    return jwt.sign(
      { sub: orgId, orgId, role: 'admin', email: 'org@test.com', fullName: 'Test Org' },
      USER_SECRET,
      { expiresIn: '1h' },
    );
  }

  function mockRequireAuth(req, res, next) {
    const header = req.headers.authorization;
    if (!header) return res.status(401).json({ error: 'No token' });
    try {
      const payload = jwt.verify(header.split(' ')[1], USER_SECRET);
      req.user  = { sub: payload.sub, orgId: payload.orgId, role: payload.role };
      req.orgId = payload.orgId;
      next();
    } catch {
      res.status(401).json({ error: 'Invalid token' });
    }
  }

  let pool;
  let app;

  beforeAll(async () => {
    pool = new Pool({ connectionString: process.env.DATABASE_URL });

    // Insert a test user row so UPDATE has something to hit
    await pool.query(
      `INSERT INTO users (id, email, password_hash, full_name, org_id, role)
       VALUES ($1, $2, 'hash', 'Test Org', $1, 'admin')
       ON CONFLICT (id) DO NOTHING`,
      [TEST_ORG_ID, `${TEST_ORG_ID}@test.com`]
    );

    const createSettingsRouter = require('../routes/settings');
    app = express();
    app.use(express.json());
    app.use(createSettingsRouter({ pool, requireAuth: mockRequireAuth, writeLimiter: (_req, _res, next) => next() }));
  });

  afterAll(async () => {
    await pool.query('DELETE FROM users WHERE id = $1', [TEST_ORG_ID]);
    await pool.end();
  });

  describe('POST /settings/nonprofit-docs', () => {
    const token = () => mintToken(TEST_ORG_ID);

    it('returns 401 without auth', async () => {
      const res = await request(app).post('/settings/nonprofit-docs');
      expect(res.status).toBe(401);
    });

    it('returns 400 when neither einNumber nor file is provided', async () => {
      const res = await request(app)
        .post('/settings/nonprofit-docs')
        .set('Authorization', `Bearer ${token()}`);
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('persists einNumber when provided without a file', async () => {
      const res = await request(app)
        .post('/settings/nonprofit-docs')
        .set('Authorization', `Bearer ${token()}`)
        .field('einNumber', '12-3456789');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const { rows } = await pool.query('SELECT ein_number FROM users WHERE id = $1', [TEST_ORG_ID]);
      expect(rows[0].ein_number).toBe('12-3456789');
    });

    it('persists tax_form_path when a PDF is uploaded', async () => {
      const res = await request(app)
        .post('/settings/nonprofit-docs')
        .set('Authorization', `Bearer ${token()}`)
        .attach('taxForm', path.join(__dirname, 'fixtures/sample.pdf'));
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const { rows } = await pool.query('SELECT tax_form_path FROM users WHERE id = $1', [TEST_ORG_ID]);
      expect(rows[0].tax_form_path).toBeTruthy();
      expect(rows[0].tax_form_path).toContain(TEST_ORG_ID);
    });

    it('returns 400 for a disallowed file type', async () => {
      const res = await request(app)
        .post('/settings/nonprofit-docs')
        .set('Authorization', `Bearer ${token()}`)
        .attach('taxForm', path.join(__dirname, 'fixtures/sample.txt'));
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });
  });
  ```

- [ ] **Step 2: Create test fixtures**

  ```bash
  mkdir -p volunteerflow/backend/src/__tests__/fixtures
  # Minimal valid PDF (22 bytes)
  printf '%PDF-1.0\n1 0 obj<</Type /Catalog>>endobj\n' > volunteerflow/backend/src/__tests__/fixtures/sample.pdf
  echo "plain text" > volunteerflow/backend/src/__tests__/fixtures/sample.txt
  ```

- [ ] **Step 3: Run the tests — expect them to fail**

  ```bash
  cd volunteerflow/backend && npx jest src/__tests__/nonprofit-docs.test.js --no-coverage 2>&1 | tail -20
  ```

  Expected: multiple failures like `Cannot find module` or `404` (route doesn't exist yet).

### Step B — Implement the endpoint

- [ ] **Step 4: Add multer config and the route to settings.js**

  Open `volunteerflow/backend/src/routes/settings.js`. Add the following at the top of the file, **after** the `const express = require('express');` line:

  ```js
  const multer = require('multer');
  const path   = require('path');
  const fs     = require('fs');
  ```

  Then, inside `createSettingsRouter`, **before** `return router;` (currently line 186), add:

  ```js
  // ── Nonprofit 501(c) document upload ─────────────────────────────────────────

  const UPLOAD_DIR = path.join(__dirname, '../../uploads/tax-forms');
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });

  const _taxStorage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
    filename:    (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || '.bin';
      cb(null, `${req.orgId}-${Date.now()}${ext}`);
    },
  });

  const ALLOWED_MIME = new Set(['application/pdf', 'image/jpeg', 'image/png']);

  const _taxUpload = multer({
    storage: _taxStorage,
    limits:  { fileSize: 10 * 1024 * 1024 },  // 10 MB
    fileFilter: (_req, file, cb) => {
      if (ALLOWED_MIME.has(file.mimetype)) {
        cb(null, true);
      } else {
        cb(Object.assign(new Error('Invalid file type'), { code: 'INVALID_TYPE' }));
      }
    },
  });

  router.post(
    '/settings/nonprofit-docs',
    requireAuth,
    (req, res, next) => {
      _taxUpload.single('taxForm')(req, res, (err) => {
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
      const einNumber = typeof req.body?.einNumber === 'string' ? req.body.einNumber.trim() : '';
      const filePath  = req.file?.path ?? null;

      if (!einNumber && !filePath) {
        return res.status(400).json({ success: false, error: 'Provide einNumber or taxForm' });
      }

      try {
        if (einNumber && filePath) {
          await pool.query(
            'UPDATE users SET ein_number = $1, tax_form_path = $2 WHERE id = $3',
            [einNumber, filePath, req.orgId],
          );
        } else if (einNumber) {
          await pool.query(
            'UPDATE users SET ein_number = $1 WHERE id = $2',
            [einNumber, req.orgId],
          );
        } else {
          await pool.query(
            'UPDATE users SET tax_form_path = $1 WHERE id = $2',
            [filePath, req.orgId],
          );
        }
        res.json({ success: true });
      } catch (err) {
        console.error('[settings] nonprofit-docs error:', err.message);
        res.status(500).json({ success: false, error: 'Server error' });
      }
    },
  );
  ```

- [ ] **Step 5: Run the tests — expect them to pass**

  ```bash
  cd volunteerflow/backend && npx jest src/__tests__/nonprofit-docs.test.js --no-coverage 2>&1 | tail -20
  ```

  Expected: all 5 tests pass (`PASS`).

- [ ] **Step 6: Commit**

  ```bash
  git add volunteerflow/backend/src/routes/settings.js \
          volunteerflow/backend/src/__tests__/nonprofit-docs.test.js \
          volunteerflow/backend/src/__tests__/fixtures/sample.pdf \
          volunteerflow/backend/src/__tests__/fixtures/sample.txt
  git commit -m "feat: add POST /settings/nonprofit-docs endpoint with multer upload"
  ```

---

## Task 4: Frontend — OrgStep inline reveal

**Files:**
- Modify: `volunteerflow/frontend/src/pages/onboarding.tsx:39-111` (`OrgStep` component)

- [ ] **Step 1: Add state and update the `onNext` signature**

  In `OrgStep`, the current state is:

  ```ts
  const [orgName, setOrgName] = useState(stored.orgName || '');
  const [orgType, setOrgType] = useState('nonprofit');
  const [saving, setSaving]   = useState(false);
  ```

  Replace it with:

  ```ts
  const [orgName,   setOrgName]   = useState(stored.orgName || '');
  const [orgType,   setOrgType]   = useState('nonprofit');
  const [einNumber, setEinNumber] = useState('');
  const [taxFile,   setTaxFile]   = useState<File | null>(null);
  const [saving,    setSaving]    = useState(false);
  ```

  Update the component prop type from:

  ```ts
  function OrgStep({ onNext }: { onNext: (orgName: string, orgType: string) => void }) {
  ```

  to:

  ```ts
  function OrgStep({ onNext }: { onNext: (orgName: string, orgType: string, einNumber: string, taxFile: File | null) => void }) {
  ```

- [ ] **Step 2: Reset nonprofit fields when org type changes away from nonprofit**

  Replace the org type grid buttons' `onClick` handler. Find each button that calls `setOrgType(t.value)` and change it to:

  ```ts
  onClick={() => {
    setOrgType(t.value);
    if (t.value !== 'nonprofit') {
      setEinNumber('');
      setTaxFile(null);
    }
  }}
  ```

- [ ] **Step 3: Add the nonprofit reveal section**

  Find this block in `OrgStep` (the org type grid `</div>` closing tag followed by the `<button>` for Continue):

  ```tsx
      </div>
    </div>

    <button
      onClick={handleNext}
  ```

  Insert the reveal section between the closing `</div>` of the grid section and the Continue button:

  ```tsx
      </div>
    </div>

    {orgType === 'nonprofit' && (
      <div className="space-y-3 border border-blue-100 bg-blue-50 rounded-xl p-4">
        <p className="text-xs font-semibold text-blue-700 uppercase tracking-wide">501(c) Nonprofit Details</p>

        <div>
          <label className="block text-xs font-semibold text-neutral-600 mb-1.5 uppercase tracking-wide">EIN / 501(c) Number</label>
          <input
            value={einNumber}
            onChange={e => setEinNumber(e.target.value)}
            placeholder="e.g. 12-3456789"
            className={inputCls}
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-neutral-600 mb-1.5 uppercase tracking-wide">IRS Determination Letter</label>
          <label className="flex items-center gap-3 cursor-pointer w-full px-3 py-2.5 text-sm border border-neutral-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-700 text-neutral-500 hover:bg-neutral-50 transition-colors">
            <svg className="w-4 h-4 shrink-0 text-neutral-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
            </svg>
            <span className="truncate">{taxFile ? taxFile.name : 'Choose file (PDF, JPG, PNG)'}</span>
            <input
              type="file"
              accept=".pdf,.jpg,.jpeg,.png"
              className="sr-only"
              onChange={e => setTaxFile(e.target.files?.[0] ?? null)}
            />
          </label>
        </div>

        <p className="text-xs text-neutral-400">You can also upload this later in Settings.</p>
      </div>
    )}

    <button
      onClick={handleNext}
  ```

- [ ] **Step 4: Update `handleNext` to upload and pass values**

  The current `handleNext` is:

  ```ts
  const handleNext = async () => {
    if (!orgName.trim()) return;
    setSaving(true);
    try {
      await api.put('/settings', { orgName: orgName.trim(), orgType });
    } catch { /* non-blocking */ } finally { setSaving(false); }
    onNext(orgName.trim(), orgType);
  };
  ```

  Replace it with:

  ```ts
  const handleNext = async () => {
    if (!orgName.trim()) return;
    setSaving(true);
    try {
      await api.put('/settings', { orgName: orgName.trim(), orgType });
    } catch { /* non-blocking */ }
    if (orgType === 'nonprofit' && (einNumber.trim() || taxFile)) {
      try {
        const fd = new FormData();
        if (einNumber.trim()) fd.append('einNumber', einNumber.trim());
        if (taxFile)          fd.append('taxForm', taxFile);
        await api.upload('/settings/nonprofit-docs', fd);
      } catch { /* non-blocking */ }
    }
    setSaving(false);
    onNext(orgName.trim(), orgType, einNumber, taxFile);
  };
  ```

- [ ] **Step 5: Update the caller in `OnboardingPage`**

  The wizard wires `OrgStep` in the main render block around line 439:

  ```tsx
  {step === 'org' && (
    <OrgStep onNext={(name, _type) => { setOrgName(name); setStep('branding'); }} />
  )}
  ```

  Update the callback signature to accept the two new parameters (they're unused by the parent, but TypeScript requires they match):

  ```tsx
  {step === 'org' && (
    <OrgStep onNext={(name, _type, _ein, _file) => { setOrgName(name); setStep('branding'); }} />
  )}
  ```

- [ ] **Step 6: Verify TypeScript compiles**

  ```bash
  cd volunteerflow/frontend && npx tsc --noEmit 2>&1 | tail -20
  ```

  Expected: no errors.

- [ ] **Step 7: Smoke test manually**

  Start the dev server (`npm run dev` in `frontend/`). Visit `http://localhost:3000/onboarding`. Verify:
  - Selecting "Nonprofit" reveals the blue 501(c) panel
  - Selecting any other type hides the panel and clears the fields
  - Clicking Continue with a nonprofit selected (with or without EIN/file) advances to the Branding step

- [ ] **Step 8: Commit**

  ```bash
  git add volunteerflow/frontend/src/pages/onboarding.tsx
  git commit -m "feat: reveal 501(c) EIN and tax form upload when Nonprofit is selected in onboarding"
  ```

---

## Self-Review Checklist

- [x] DB columns added via `IF NOT EXISTS` — safe to run on existing DBs
- [x] Upload directory created at server startup (`fs.mkdirSync(..., { recursive: true })`) — no manual setup needed
- [x] Multer errors (size, type) return `400` before hitting the async handler
- [x] Non-blocking frontend: `api.upload` failure doesn't block wizard advancement
- [x] `onNext` signature updated consistently in both `OrgStep` definition and `OnboardingPage` caller
- [x] Reveal section resets when org type changes away from nonprofit
- [x] Backend only updates columns that were provided (no accidental nulling of existing data)
