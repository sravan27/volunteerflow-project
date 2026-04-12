# Trial Plan Selection & Enforcement Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When a user registers, store their chosen plan + billing cycle + a 30-day trial expiry date; enforce that expiry via a 402 middleware; surface a non-dismissible TrialExpiredModal on the frontend when the trial has lapsed and no active subscription exists.

**Architecture:** Backend changes are additive (new columns already exist from prior migrations, new middleware added to the existing factory, register handler extended). Frontend adds a 402 handler to the api client, updates the signup flow to forward the plan to the backend, and mounts a self-managing modal in Layout.

**Tech Stack:** Express.js, PostgreSQL (`pg` Pool), Zod validation, Next.js 14 Pages Router, TypeScript, React hooks

---

## File Map

| Action | Path |
|--------|------|
| Modify | `volunteerflow/backend/src/middleware/validate.js` |
| Modify | `volunteerflow/backend/src/routes/auth.js` |
| Modify | `volunteerflow/backend/src/middleware.js` |
| Modify | `volunteerflow/backend/src/index.js` |
| Create | `volunteerflow/backend/src/__tests__/trialEnforcement.test.js` |
| Modify | `volunteerflow/frontend/src/lib/api.ts` |
| Modify | `volunteerflow/frontend/src/pages/auth.tsx` |
| Create | `volunteerflow/frontend/src/components/TrialExpiredModal.tsx` |
| Modify | `volunteerflow/frontend/src/components/Layout.tsx` |

---

## Task 1: Extend register validation schema

**Files:**
- Modify: `volunteerflow/backend/src/middleware/validate.js:52-58`

The current schema only validates `fullName`, `email`, `password`, `orgName`. We need to add `plan`, `billingCycle`, and `referralSource` (auth.js already destructures `referralSource` but the schema strips it).

- [ ] **Step 1: Write the failing test**

Create `volunteerflow/backend/src/__tests__/trialEnforcement.test.js`:

```js
'use strict';
require('dotenv').config();
const request = require('supertest');
const express = require('express');
const { Pool } = require('pg');
const { validate, schemas } = require('../middleware/validate');

// ── Schema unit tests (no DB needed) ─────────────────────────────────────────

describe('register schema', () => {
  function buildApp() {
    const app = express();
    app.use(express.json());
    app.post('/register', validate(schemas.auth.register), (req, res) => {
      res.json({ body: req.body });
    });
    return app;
  }

  it('accepts plan and billingCycle', async () => {
    const res = await request(buildApp())
      .post('/register')
      .send({ fullName: 'Jane', email: 'jane@test.com', password: 'password123', orgName: 'Org', plan: 'flow', billingCycle: 'yearly' });
    expect(res.status).toBe(200);
    expect(res.body.body.plan).toBe('flow');
    expect(res.body.body.billingCycle).toBe('yearly');
  });

  it('defaults plan to launch and billingCycle to monthly', async () => {
    const res = await request(buildApp())
      .post('/register')
      .send({ fullName: 'Jane', email: 'jane@test.com', password: 'password123', orgName: 'Org' });
    expect(res.status).toBe(200);
    expect(res.body.body.plan).toBe('launch');
    expect(res.body.body.billingCycle).toBe('monthly');
  });

  it('rejects invalid plan value', async () => {
    const res = await request(buildApp())
      .post('/register')
      .send({ fullName: 'Jane', email: 'jane@test.com', password: 'password123', orgName: 'Org', plan: 'enterprise' });
    expect(res.status).toBe(400);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
cd volunteerflow/backend && npx jest trialEnforcement --no-coverage 2>&1 | head -40
```

Expected: FAIL — schema tests error because `plan` and `billingCycle` fields don't exist yet.

- [ ] **Step 3: Add plan, billingCycle, referralSource to register schema**

In `volunteerflow/backend/src/middleware/validate.js`, replace the register schema block at lines 52-58:

```js
  register: z.object({
    fullName     : nonEmpty(100),
    email,
    password,
    orgName      : nonEmpty(150),
    plan         : z.enum(['launch', 'flow', 'impact']).optional().default('launch'),
    billingCycle : z.enum(['monthly', 'yearly']).optional().default('monthly'),
    referralSource: z.string().max(100).optional().default(''),
  }),
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd volunteerflow/backend && npx jest trialEnforcement --no-coverage 2>&1 | head -40
```

Expected: 3 schema tests PASS.

- [ ] **Step 5: Commit**

```bash
cd volunteerflow && git add backend/src/middleware/validate.js backend/src/__tests__/trialEnforcement.test.js
git commit -m "feat: add plan + billingCycle + referralSource to register validation schema"
```

---

## Task 2: Update register handler and /me endpoint

**Files:**
- Modify: `volunteerflow/backend/src/routes/auth.js:43-123` (register handler)
- Modify: `volunteerflow/backend/src/routes/auth.js:211-225` (/me endpoint)

The register INSERT doesn't include `plan`, `billing_cycle`, or `trial_end_date`. The `/me` SELECT doesn't return `plan` or `trial_end_date`.

- [ ] **Step 1: Write the failing tests**

Add to `volunteerflow/backend/src/__tests__/trialEnforcement.test.js`:

```js
// ── Integration tests (need real DB) ─────────────────────────────────────────
// These tests register a user and verify the response + DB state.

const bcrypt   = require('bcryptjs');
const jwt      = require('jsonwebtoken');
const crypto   = require('crypto');
const { generateId } = require('../helpers');

let pool;

beforeAll(async () => {
  pool = new Pool({ connectionString: process.env.DATABASE_URL });
});
afterAll(async () => {
  if (pool) await pool.end();
});

// Build a minimal express app that mounts only the auth router
function buildAuthApp(pool) {
  const { createMiddleware } = require('../middleware');
  const { requireAuth } = createMiddleware(pool);
  const rateLimit = require('express-rate-limit');
  const writeLimiter = rateLimit({ windowMs: 60_000, max: 100, skip: () => true });
  const createAuthRouter = require('../routes/auth');
  const app = express();
  app.use(express.json());
  require('cookie-parser') && app.use(require('cookie-parser')());
  app.use('/api/auth', createAuthRouter({
    pool,
    requireAuth,
    writeLimiter,
    seedOrgMessageTemplates: () => Promise.resolve(),
    io: { to: () => ({ emit: () => {} }) },
  }));
  return app;
}

describe('register endpoint', () => {
  let app;
  const testEmail = `trial_test_${Date.now()}@test.com`;

  beforeAll(() => {
    app = buildAuthApp(pool);
  });

  afterAll(async () => {
    await pool.query('DELETE FROM users WHERE email = $1', [testEmail]);
  });

  it('stores plan and trial_end_date on register', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ fullName: 'Trial User', email: testEmail, password: 'password123', orgName: 'Test Org', plan: 'flow', billingCycle: 'yearly' });
    expect(res.status).toBe(201);
    expect(res.body.data.user.plan).toBe('flow');
    expect(res.body.data.user.trialEndDate).toBeTruthy();

    const { rows } = await pool.query('SELECT plan, billing_cycle, trial_end_date FROM users WHERE email = $1', [testEmail]);
    expect(rows[0].plan).toBe('flow');
    expect(rows[0].billing_cycle).toBe('yearly');
    expect(rows[0].trial_end_date).toBeTruthy();
    const trialEnd = new Date(rows[0].trial_end_date);
    const daysDiff = (trialEnd - Date.now()) / (1000 * 60 * 60 * 24);
    expect(daysDiff).toBeGreaterThan(28);
    expect(daysDiff).toBeLessThan(31);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

```bash
cd volunteerflow/backend && npx jest trialEnforcement --no-coverage 2>&1 | head -60
```

Expected: FAIL — register response missing `trialEndDate`, DB columns missing.

- [ ] **Step 3: Update register handler in auth.js**

In `volunteerflow/backend/src/routes/auth.js`, make three changes:

**Change A** — destructure plan and billingCycle (line 53):
```js
const { fullName, email, password, orgName, referralSource, plan, billingCycle } = req.body;
```

**Change B** — replace the INSERT query (lines 68-73) with:
```js
const { rows } = await pool.query(
  `INSERT INTO users (id, email, password_hash, full_name, org_name, org_id,
    email_verified, email_verification_token, email_verification_expires,
    contact_name, contact_email, referral_source, plan, billing_cycle, trial_end_date)
   VALUES ($1, $2, $3, $4, $5, $1, false, $6, $7, $4, $2, $8, $9, $10,
     NOW() + INTERVAL '30 days')
   RETURNING id, email, full_name, org_name, plan, role, org_id, trial_end_date`,
  [id, email.trim().toLowerCase(), hash, fullName.trim(), (orgName || '').trim(),
   verifyTokenHash, verifyExpires, (referralSource || '').trim(), plan, billingCycle]
);
```

**Change C** — update the register response (lines 112-115) to include plan and trialEndDate:
```js
res.status(201).json({
  success: true,
  data: {
    user: {
      id: user.id,
      email: user.email,
      fullName: user.full_name,
      orgName: user.org_name,
      role: user.role,
      plan: user.plan,
      onboardingCompleted: false,
      trialEndDate: user.trial_end_date,
    },
  },
});
```

- [ ] **Step 4: Update /me endpoint in auth.js**

Replace the SELECT at line 214 with:
```js
const { rows } = await pool.query(
  'SELECT id, email, full_name, org_name, role, managed_program_id, onboarding_completed, plan, trial_end_date FROM users WHERE id = $1',
  [req.user.sub]
);
```

Replace the response at line 220 with:
```js
res.json({
  success: true,
  data: {
    id: u.id,
    email: u.email,
    fullName: u.full_name,
    orgName: u.org_name,
    role: u.role,
    managedProgramId: u.managed_program_id || null,
    onboardingCompleted: !!u.onboarding_completed,
    plan: u.plan ?? 'launch',
    trialEndDate: u.trial_end_date ?? null,
  }
});
```

- [ ] **Step 5: Run tests to verify they pass**

```bash
cd volunteerflow/backend && npx jest trialEnforcement --no-coverage 2>&1 | head -60
```

Expected: all tests PASS.

- [ ] **Step 6: Commit**

```bash
cd volunteerflow && git add backend/src/routes/auth.js backend/src/__tests__/trialEnforcement.test.js
git commit -m "feat: store plan, billing_cycle, trial_end_date at registration; return from /me"
```

---

## Task 3: Add requireActiveSubscription middleware

**Files:**
- Modify: `volunteerflow/backend/src/middleware.js:280-293`

Add the new middleware function inside `createMiddleware` and export it.

- [ ] **Step 1: Write the failing test**

Add to `volunteerflow/backend/src/__tests__/trialEnforcement.test.js`:

```js
describe('requireActiveSubscription middleware', () => {
  const { createMiddleware } = require('../middleware');
  const jwt = require('jsonwebtoken');
  const JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

  function buildProtectedApp(pool) {
    const { requireAuth, requireActiveSubscription } = createMiddleware(pool);
    const app = express();
    app.use(express.json());
    require('cookie-parser') && app.use(require('cookie-parser')());
    app.use(requireAuth);
    app.use(requireActiveSubscription);
    app.get('/api/data', (req, res) => res.json({ ok: true }));
    return app;
  }

  function mintToken(userId) {
    return jwt.sign({ sub: userId, orgId: userId, role: 'admin', email: 'x@test.com' }, JWT_SECRET, { expiresIn: '1h' });
  }

  it('returns 402 when trial is expired and no active subscription', async () => {
    const userId = `trial_mw_${Date.now()}`;
    await pool.query(
      `INSERT INTO users (id, email, password_hash, full_name, org_name, org_id, role, plan, trial_end_date, email_verified)
       VALUES ($1, $2, 'hash', 'Test', 'TestOrg', $1, 'admin', 'launch', NOW() - INTERVAL '1 day', true)`,
      [userId, `${userId}@test.com`]
    );
    const app = buildProtectedApp(pool);
    const res = await request(app)
      .get('/api/data')
      .set('Authorization', `Bearer ${mintToken(userId)}`);
    expect(res.status).toBe(402);
    expect(res.body.error).toBe('trial_expired');
    await pool.query('DELETE FROM users WHERE id = $1', [userId]);
  });

  it('allows through when trial is still active', async () => {
    const userId = `trial_active_${Date.now()}`;
    await pool.query(
      `INSERT INTO users (id, email, password_hash, full_name, org_name, org_id, role, plan, trial_end_date, email_verified)
       VALUES ($1, $2, 'hash', 'Test', 'TestOrg', $1, 'admin', 'launch', NOW() + INTERVAL '10 days', true)`,
      [userId, `${userId}@test.com`]
    );
    const app = buildProtectedApp(pool);
    const res = await request(app)
      .get('/api/data')
      .set('Authorization', `Bearer ${mintToken(userId)}`);
    expect(res.status).toBe(200);
    await pool.query('DELETE FROM users WHERE id = $1', [userId]);
  });

  it('allows through when subscription is active (even if trial expired)', async () => {
    const userId = `trial_subbed_${Date.now()}`;
    await pool.query(
      `INSERT INTO users (id, email, password_hash, full_name, org_name, org_id, role, plan, trial_end_date, subscription_status, email_verified)
       VALUES ($1, $2, 'hash', 'Test', 'TestOrg', $1, 'admin', 'launch', NOW() - INTERVAL '5 days', 'active', true)`,
      [userId, `${userId}@test.com`]
    );
    const app = buildProtectedApp(pool);
    const res = await request(app)
      .get('/api/data')
      .set('Authorization', `Bearer ${mintToken(userId)}`);
    expect(res.status).toBe(200);
    await pool.query('DELETE FROM users WHERE id = $1', [userId]);
  });

  it('allows through when no trial_end_date is set (legacy accounts)', async () => {
    const userId = `trial_legacy_${Date.now()}`;
    await pool.query(
      `INSERT INTO users (id, email, password_hash, full_name, org_name, org_id, role, plan, email_verified)
       VALUES ($1, $2, 'hash', 'Test', 'TestOrg', $1, 'admin', 'launch', true)`,
      [userId, `${userId}@test.com`]
    );
    const app = buildProtectedApp(pool);
    const res = await request(app)
      .get('/api/data')
      .set('Authorization', `Bearer ${mintToken(userId)}`);
    expect(res.status).toBe(200);
    await pool.query('DELETE FROM users WHERE id = $1', [userId]);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

```bash
cd volunteerflow/backend && npx jest trialEnforcement --no-coverage 2>&1 | head -60
```

Expected: FAIL — `requireActiveSubscription` is not exported from createMiddleware.

- [ ] **Step 3: Add requireActiveSubscription to middleware.js**

In `volunteerflow/backend/src/middleware.js`, insert the new function before the `return` statement at line 292. Add after `requireOrgContext`:

```js
  async function requireActiveSubscription(req, res, next) {
    // Skip: no user context (let requireAuth handle it), API keys, volunteers
    if (!req.user || req.user.role === 'volunteer') return next();

    try {
      const { rows } = await pool.query(
        'SELECT trial_end_date, subscription_status, plan FROM users WHERE id = $1',
        [req.user.sub]
      );
      const user = rows[0];
      if (!user) return next(); // let downstream handle missing user

      const trialEnd   = user.trial_end_date ? new Date(user.trial_end_date) : null;
      const isSubscribed = ['active', 'trialing'].includes(user.subscription_status);

      // No trial set (legacy/admin accounts) → pass
      if (!trialEnd) return next();

      // Trial still active → pass
      if (trialEnd > new Date()) return next();

      // Trial expired and no active subscription → block
      if (!isSubscribed) {
        return res.status(402).json({
          success: false,
          error: 'trial_expired',
          trialPlan: user.plan,
          trialEndDate: user.trial_end_date,
        });
      }

      next();
    } catch (err) {
      console.error('[requireActiveSubscription] error:', err.message);
      next(); // fail open — don't lock users out on DB errors
    }
  }
```

Then update the return statement at line 292 to export the new function:

```js
  return { requireAuth, requireAdmin, requirePlan, requireOrgContext, requireActiveSubscription };
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd volunteerflow/backend && npx jest trialEnforcement --no-coverage 2>&1 | head -60
```

Expected: all middleware tests PASS.

- [ ] **Step 5: Commit**

```bash
cd volunteerflow && git add backend/src/middleware.js backend/src/__tests__/trialEnforcement.test.js
git commit -m "feat: add requireActiveSubscription middleware — 402 on expired trial"
```

---

## Task 4: Mount requireActiveSubscription in index.js

**Files:**
- Modify: `volunteerflow/backend/src/index.js:344`

Wire the new middleware into the Express app with the correct exemptions.

- [ ] **Step 1: Write the test (manual verification only — no new test file needed)**

The integration test in Task 3 already covers the middleware behavior in isolation. Mount-level test would require a full app boot — verify by running the existing test suite.

- [ ] **Step 2: Update the createMiddleware destructure at line 344**

```js
const { requireAuth, requirePlan, requireOrgContext, requireActiveSubscription } = createMiddleware(pool);
```

- [ ] **Step 3: Add the middleware mount after the existing `generalLimiter` application**

Find where routes are mounted (after `createMiddleware` destructure, before `app.use('/api/auth', ...)`). Insert this block:

```js
// Block expired-trial users from all data routes. Auth/billing/onboarding are exempt.
// NOTE: mounted at /api, so req.path is relative — '/auth/...' not '/api/auth/...'
app.use('/api', (req, res, next) => {
  const exempt = ['/auth', '/billing', '/onboarding', '/portal', '/public', '/push', '/staff'];
  if (exempt.some(p => req.path.startsWith(p))) return next();
  requireActiveSubscription(req, res, next);
});
```

- [ ] **Step 4: Start the backend and manually verify**

```bash
cd volunteerflow/backend && node src/index.js
```

Expected: server starts without errors.

- [ ] **Step 5: Commit**

```bash
cd volunteerflow && git add backend/src/index.js
git commit -m "feat: mount requireActiveSubscription on /api with billing/auth/onboarding exemptions"
```

---

## Task 5: Add 402 handler to api.ts

**Files:**
- Modify: `volunteerflow/frontend/src/lib/api.ts:77-90` (`request()` function)
- Modify: `volunteerflow/frontend/src/lib/api.ts:132-142` (`upload()` method)

Both the `request()` function and the `upload()` method handle 401 by redirecting. They need a parallel 402 handler that sets a sessionStorage flag but does NOT redirect — the TrialExpiredModal will appear on its own.

- [ ] **Step 1: Add 402 handler inside `request()` function**

In `volunteerflow/frontend/src/lib/api.ts`, find the `if (!response.ok)` block inside `request()` (around lines 77-90). Add the 402 handler immediately after the 401 block, before the `throw new ApiError` line:

```ts
  if (!response.ok) {
    // 401: session expired — clear UI state and redirect to login
    if (response.status === 401 && typeof window !== 'undefined' && !_redirecting) {
      _redirecting = true;
      window.addEventListener('pageshow', () => { _redirecting = false; }, { once: true });
      sessionStorage.setItem('vf_auth_message', 'Your session has expired. Please sign in again.');
      sessionStorage.removeItem('vf_user');
      window.location.href = `/?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
    }
    // 402: trial expired — set flag and let TrialExpiredModal render; do NOT redirect
    if (response.status === 402 && typeof window !== 'undefined') {
      const body = json as { trialPlan?: string; trialEndDate?: string };
      sessionStorage.setItem('vf_trial_expired', JSON.stringify({
        trialPlan: body.trialPlan ?? '',
        trialEndDate: body.trialEndDate ?? '',
      }));
    }
    const message =
      (json as { error?: string })?.error ?? `HTTP ${response.status}: ${response.statusText}`;
    throw new ApiError(response.status, message, json);
  }
```

- [ ] **Step 2: Add 402 handler inside `upload()` method**

In `volunteerflow/frontend/src/lib/api.ts`, find the `if (!response.ok)` block inside `upload()` (around lines 132-142). Add the 402 handler after the 401 block:

```ts
    if (!response.ok) {
      if (response.status === 401 && typeof window !== 'undefined' && !_redirecting) {
        _redirecting = true;
        window.addEventListener('pageshow', () => { _redirecting = false; }, { once: true });
        sessionStorage.setItem('vf_auth_message', 'Your session has expired. Please sign in again.');
        sessionStorage.removeItem('vf_user');
        window.location.href = `/?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
      }
      // 402: trial expired — set flag and let TrialExpiredModal render; do NOT redirect
      if (response.status === 402 && typeof window !== 'undefined') {
        const body = json as { trialPlan?: string; trialEndDate?: string };
        sessionStorage.setItem('vf_trial_expired', JSON.stringify({
          trialPlan: body.trialPlan ?? '',
          trialEndDate: body.trialEndDate ?? '',
        }));
      }
      const message = (json as { error?: string })?.error ?? `HTTP ${response.status}: ${response.statusText}`;
      throw new ApiError(response.status, message, json);
    }
```

- [ ] **Step 3: Verify TypeScript compiles**

```bash
cd volunteerflow/frontend && npx tsc --noEmit 2>&1 | head -20
```

Expected: no errors.

- [ ] **Step 4: Commit**

```bash
cd volunteerflow && git add frontend/src/lib/api.ts
git commit -m "feat: handle 402 in api.ts — set vf_trial_expired sessionStorage flag"
```

---

## Task 6: Update auth.tsx — SignUpPage props and register call

**Files:**
- Modify: `volunteerflow/frontend/src/pages/auth.tsx:720` (SignUpPage signature)
- Modify: `volunteerflow/frontend/src/pages/auth.tsx:751-755` (handleSubmit register call + sessionStorage)
- Modify: `volunteerflow/frontend/src/pages/auth.tsx:1104-1108` (AuthPage → SignUpPage mount)

`SignUpPage` needs to accept `trialPlan` and `trialYearly` props, forward them in the register call, and persist `trialEndDate` + `plan` to sessionStorage. `AuthPage` needs to pass `selectedPlan` and `yearly` to `SignUpPage`.

- [ ] **Step 1: Update SignUpPage function signature (line 720)**

```tsx
function SignUpPage({ onSuccess, onGoSignIn, trialPlan, trialYearly }: {
  onSuccess: () => void;
  onGoSignIn: () => void;
  trialPlan: PlanKey;
  trialYearly: boolean;
}) {
```

- [ ] **Step 2: Update the register API call inside handleSubmit (lines 751-755)**

Replace:
```ts
      const data = await api.post<{ token: string; user: { email: string; fullName: string; role: string } }>(
        '/auth/register', { fullName: form.fullName, email: form.email, password: form.password, orgName: form.orgName }
      );
      // Token is set as httpOnly cookie by the server — do not store in sessionStorage
      sessionStorage.setItem('vf_user', JSON.stringify({ email: data.user.email, name: data.user.fullName, onboardingCompleted: false }));
```

With:
```ts
      const data = await api.post<{ user: { email: string; fullName: string; role: string; plan?: string; trialEndDate?: string } }>(
        '/auth/register', {
          fullName: form.fullName,
          email: form.email,
          password: form.password,
          orgName: form.orgName,
          plan: trialPlan,
          billingCycle: trialYearly ? 'yearly' : 'monthly',
        }
      );
      // Token is set as httpOnly cookie by the server — do not store in sessionStorage
      sessionStorage.setItem('vf_user', JSON.stringify({
        email: data.user.email,
        name: data.user.fullName,
        onboardingCompleted: false,
        plan: data.user.plan ?? trialPlan,
        trialEndDate: data.user.trialEndDate ?? '',
      }));
```

- [ ] **Step 3: Update AuthPage to pass trialPlan and trialYearly to SignUpPage (lines 1104-1108)**

Replace:
```tsx
      {screen === "signup" && (
        <SignUpPage
          onSuccess={() => setScreen("pricing")}
          onGoSignIn={() => setSignInOpen(true)}
        />
      )}
```

With:
```tsx
      {screen === "signup" && (
        <SignUpPage
          trialPlan={selectedPlan}
          trialYearly={yearly}
          onSuccess={() => setScreen("pricing")}
          onGoSignIn={() => setSignInOpen(true)}
        />
      )}
```

- [ ] **Step 4: Verify TypeScript compiles**

```bash
cd volunteerflow/frontend && npx tsc --noEmit 2>&1 | head -20
```

Expected: no errors.

- [ ] **Step 5: Commit**

```bash
cd volunteerflow && git add frontend/src/pages/auth.tsx
git commit -m "feat: forward trialPlan/trialYearly through SignUpPage to register API call"
```

---

## Task 7: Create TrialExpiredModal component

**Files:**
- Create: `volunteerflow/frontend/src/components/TrialExpiredModal.tsx`

Self-contained component. Reads `vf_trial_expired` from sessionStorage on mount. Calls `GET /api/billing/plan` to check if subscription became active. If expired flag present and not subscribed, renders a non-dismissible modal.

- [ ] **Step 1: Check what /api/billing/plan returns**

The route already exists. It returns `{ subscriptionStatus, plan, features }`. We need `subscriptionStatus === 'active'` to clear the modal.

Verify the response shape:
```bash
grep -n "subscriptionStatus\|subscription_status" volunteerflow/backend/src/routes/billing.js | head -20
```

- [ ] **Step 2: Create the component**

Create `volunteerflow/frontend/src/components/TrialExpiredModal.tsx`:

```tsx
import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { api } from '@/lib/api';

interface TrialExpiredData {
  trialPlan: string;
  trialEndDate: string;
}

const PLAN_NAMES: Record<string, string> = {
  launch: 'Launch',
  flow: 'Flow',
  impact: 'Impact',
};

export default function TrialExpiredModal() {
  const router = useRouter();
  const [data, setData] = useState<TrialExpiredData | null>(null);

  useEffect(() => {
    const raw = sessionStorage.getItem('vf_trial_expired');
    if (!raw) return;

    let parsed: TrialExpiredData;
    try {
      parsed = JSON.parse(raw);
    } catch {
      sessionStorage.removeItem('vf_trial_expired');
      return;
    }

    // Check if subscription became active (user may have paid and navigated back)
    api.get<{ subscriptionStatus?: string }>('/billing/plan')
      .then(res => {
        if ((res as any)?.subscriptionStatus === 'active') {
          sessionStorage.removeItem('vf_trial_expired');
        } else {
          setData(parsed);
        }
      })
      .catch(() => {
        // If billing/plan fails (e.g. on an auth error), still show the modal
        setData(parsed);
      });
  }, []);

  if (!data) return null;

  const planName = PLAN_NAMES[data.trialPlan] ?? data.trialPlan;

  const daysExpired = data.trialEndDate
    ? Math.max(0, Math.floor((Date.now() - new Date(data.trialEndDate).getTime()) / (1000 * 60 * 60 * 24)))
    : 0;

  const expiredLine = daysExpired === 0
    ? 'Your trial ended today.'
    : daysExpired === 1
      ? 'Your trial ended 1 day ago.'
      : `Your trial ended ${daysExpired} days ago.`;

  return (
    <>
      {/* Backdrop */}
      <div
        style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)',
          zIndex: 9998, backdropFilter: 'blur(2px)',
        }}
      />
      {/* Modal */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="trial-expired-title"
        style={{
          position: 'fixed', top: '50%', left: '50%',
          transform: 'translate(-50%, -50%)',
          background: '#fff', borderRadius: 16, padding: '40px 36px',
          maxWidth: 460, width: '90vw', zIndex: 9999,
          boxShadow: '0 24px 64px rgba(0,0,0,0.18)',
          textAlign: 'center',
        }}
      >
        <div style={{ fontSize: 40, marginBottom: 16 }}>⏰</div>
        <h2 id="trial-expired-title" style={{ fontSize: 22, fontWeight: 700, marginBottom: 12, color: '#1a1a1a' }}>
          Your free trial has ended
        </h2>
        <p style={{ color: '#555', lineHeight: 1.6, marginBottom: 8 }}>
          Your 30-day trial of the <strong>{planName}</strong> plan has expired.
          To keep using VolunteerFlow, choose a payment method below.
        </p>
        <p style={{ color: '#888', fontSize: 13, marginBottom: 28 }}>{expiredLine}</p>
        <button
          onClick={() => router.push('/settings?tab=billing')}
          style={{
            background: '#1a3a2a', color: '#fff', border: 'none',
            borderRadius: 8, padding: '13px 32px', fontSize: 16,
            fontWeight: 600, cursor: 'pointer', width: '100%',
          }}
        >
          Choose a Plan →
        </button>
      </div>
    </>
  );
}
```

- [ ] **Step 3: Verify TypeScript compiles**

```bash
cd volunteerflow/frontend && npx tsc --noEmit 2>&1 | head -20
```

Expected: no errors.

- [ ] **Step 4: Commit**

```bash
cd volunteerflow && git add frontend/src/components/TrialExpiredModal.tsx
git commit -m "feat: add TrialExpiredModal — non-dismissible overlay when trial has expired"
```

---

## Task 8: Mount TrialExpiredModal in Layout.tsx

**Files:**
- Modify: `volunteerflow/frontend/src/components/Layout.tsx:178-185` (the authenticated render return)

Mount `<TrialExpiredModal />` unconditionally inside the authenticated layout. It self-manages visibility.

- [ ] **Step 1: Add the import**

At the top of `volunteerflow/frontend/src/components/Layout.tsx`, add:

```tsx
import TrialExpiredModal from '@/components/TrialExpiredModal';
```

- [ ] **Step 2: Mount the component**

In the return block of Layout.tsx (line 178 onward, inside the authenticated `return (...)`), add `<TrialExpiredModal />` immediately after the opening `<div>`:

```tsx
  return (
    <div className="h-screen bg-neutral-50 dark:bg-neutral-900 flex transition-colors overflow-hidden">
      <TrialExpiredModal />
      <IdleWarningModal
        ...
```

- [ ] **Step 3: Also update the /me slow-path in Layout.tsx to persist trialEndDate and plan**

In the slow-path `fetch /auth/me` handler (around lines 83-88), update the sessionStorage hydration:

```ts
        sessionStorage.setItem('vf_user', JSON.stringify({
          email: user.email,
          name: user.fullName,
          orgName: user.orgName ?? '',
          onboardingCompleted: user.onboardingCompleted ?? true,
          plan: user.plan ?? 'launch',
          trialEndDate: user.trialEndDate ?? '',
        }));
```

- [ ] **Step 4: Verify TypeScript compiles**

```bash
cd volunteerflow/frontend && npx tsc --noEmit 2>&1 | head -20
```

Expected: no errors.

- [ ] **Step 5: Run full backend test suite**

```bash
cd volunteerflow/backend && npx jest --no-coverage 2>&1 | tail -20
```

Expected: all tests pass, no regressions.

- [ ] **Step 6: Commit**

```bash
cd volunteerflow && git add frontend/src/components/Layout.tsx
git commit -m "feat: mount TrialExpiredModal in Layout; hydrate plan + trialEndDate in /me slow path"
```

---

## Self-Review

**Spec coverage check:**

| Spec requirement | Covered by |
|---|---|
| `plan` + `billingCycle` in register request | Task 6 (frontend) + Task 1 (validate) + Task 2 (auth.js) |
| `trial_end_date = NOW() + 30 days` at INSERT | Task 2 |
| `trialEndDate` in register response | Task 2 |
| `plan` + `trial_end_date` in `/me` response | Task 2 |
| `requireActiveSubscription` middleware (402) | Task 3 |
| Middleware mounted with exemptions | Task 4 |
| 402 handler in `api.ts` `request()` | Task 5 |
| 402 handler in `api.ts` `upload()` | Task 5 |
| `vf_trial_expired` sessionStorage key set | Task 5 |
| `SignUpPage` receives `trialPlan` + `trialYearly` | Task 6 |
| `AuthPage` passes `selectedPlan` + `yearly` | Task 6 |
| `vf_user` includes `trialEndDate` + `plan` | Task 6 + Task 8 |
| `TrialExpiredModal` — non-dismissible | Task 7 |
| Modal clears if `subscriptionStatus === 'active'` | Task 7 |
| Modal CTA → `/settings?tab=billing` | Task 7 |
| `<TrialExpiredModal />` in Layout | Task 8 |
| Legacy accounts (no `trial_end_date`) pass through | Task 3 — `if (!trialEnd) return next()` |
| Volunteers bypass the middleware | Task 3 — `if (req.user.role === 'volunteer') return next()` |

**All spec requirements covered. No placeholders.**
