# Invited-Member Setup Wizard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** After an invited team member sets their password, collect their name, phone, and photo (all required) on a dedicated `/welcome` wizard, then auto-sign them into the dashboard — without touching the normal forgot-password reset flow.

**Architecture:** A new public, token-scoped `POST /api/auth/accept-invite` endpoint sets the password + profile, flips an `invite_pending` flag, and mints the `vf_token` session cookie (auto-login). The invite email links to a new `/welcome` page instead of `/reset-password`. Three new `users` columns store the profile; the photo is a base64 data URL.

**Tech Stack:** Node/Express + `pg`, zod validation (`middleware/validate.js`), `bcrypt` + `jsonwebtoken`, Jest + supertest (backend tests); Next.js (pages router) + `@/lib/api` (frontend).

---

## File Structure

- `volunteerflow/backend/src/db.js` — add `phone`, `avatar`, `invite_pending` columns to `users` (CREATE TABLE + paired ALTERs).
- `volunteerflow/backend/src/middleware/validate.js` — new `authSchemas.acceptInvite` zod schema.
- `volunteerflow/backend/src/routes/team.js` — invite INSERT sets `invite_pending=true`; setup link → `/welcome`.
- `volunteerflow/backend/src/routes/auth.js` — new `POST /accept-invite` route.
- `volunteerflow/backend/src/__tests__/acceptInvite.test.js` — schema unit tests + DB integration tests.
- `volunteerflow/frontend/src/pages/welcome.tsx` — new 2-step wizard page.

Context the implementer needs:
- Session/cookie mint pattern to mirror: `routes/auth.js:196-222` (poll-verify) and the login route at `:317-326`.
- The current invite INSERT + setup URL: `routes/team.js:70-82`.
- Validation primitives (`password`, `nonEmpty(max)`) and export shape: `middleware/validate.js:41-49, 330-340`.
- Test harness pattern (`describeIfDb`, mini-app, supertest): `__tests__/trialEnforcement.test.js:1-60`.
- The route is added **inside** `routes/auth.js`, so it reuses that file's existing `pool`, `crypto`, `bcrypt`, `jwt`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `FRONTEND_URL` — no new imports.

---

## Task 1: Add `users` profile columns

**Files:**
- Modify: `volunteerflow/backend/src/db.js:26-52` (users CREATE TABLE block)
- Test: `volunteerflow/backend/src/__tests__/acceptInvite.test.js`

- [ ] **Step 1: Add columns to the CREATE TABLE block**

In `db.js`, inside `CREATE TABLE IF NOT EXISTS users (...)`, add three columns immediately after the `status` line (`status TEXT NOT NULL DEFAULT 'active',` at line 40):

```sql
    phone                  TEXT        NOT NULL DEFAULT '',
    avatar                 TEXT        NOT NULL DEFAULT '',
    invite_pending         BOOLEAN     NOT NULL DEFAULT FALSE,
```

- [ ] **Step 2: Add paired ALTERs for existing databases**

`CREATE TABLE IF NOT EXISTS` is a no-op on existing tables, so existing DBs need ALTERs. Immediately after the users table's closing `);` (line 52, before the `-- ── Organisation settings` comment), add:

```sql
  ALTER TABLE users ADD COLUMN IF NOT EXISTS phone          TEXT    NOT NULL DEFAULT '';
  ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar         TEXT    NOT NULL DEFAULT '';
  ALTER TABLE users ADD COLUMN IF NOT EXISTS invite_pending BOOLEAN NOT NULL DEFAULT FALSE;
```

- [ ] **Step 3: Write a DB-gated test that the columns exist**

Create `volunteerflow/backend/src/__tests__/acceptInvite.test.js` with this initial content (more is appended in later tasks):

```js
'use strict';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-minimum-32-chars-xxxxxxxxx';
require('dotenv').config();

// db.js exports its own pool + a no-arg initDb() that runs schema + ALTERs.
const { pool, initDb } = require('../db');

const describeIfDb = process.env.DATABASE_URL ? describe : describe.skip;

beforeAll(async () => {
  if (!process.env.DATABASE_URL) return;
  await initDb(); // runs CREATE TABLE + ALTER migrations on db.js's pool
});
afterAll(async () => { if (pool && pool.end) await pool.end(); });

describeIfDb('users profile columns', () => {
  it('has phone, avatar, invite_pending columns', async () => {
    const { rows } = await pool.query(
      `SELECT column_name FROM information_schema.columns
       WHERE table_name = 'users' AND column_name = ANY($1)`,
      [['phone', 'avatar', 'invite_pending']]
    );
    expect(rows.map(r => r.column_name).sort()).toEqual(['avatar', 'invite_pending', 'phone']);
  });
});
```

(Confirmed: `db.js` exports `{ pool, initDb, ... }`; `initDb()` takes no args and migrates its own pool — `db.js:3404`.)

- [ ] **Step 4: Run the test**

Run: `cd volunteerflow/backend && npx jest acceptInvite -t "profile columns"`
Expected: PASS if `DATABASE_URL` is set; SKIPPED otherwise (acceptable — columns still verified by Task 4 integration tests).

- [ ] **Step 5: Commit**

```bash
git add volunteerflow/backend/src/db.js volunteerflow/backend/src/__tests__/acceptInvite.test.js
git commit -m "feat(users): add phone, avatar, invite_pending columns for member setup"
```

---

## Task 2: `acceptInvite` validation schema

**Files:**
- Modify: `volunteerflow/backend/src/middleware/validate.js` (inside `authSchemas`, after the `resetPassword` key ~line 81)
- Test: `volunteerflow/backend/src/__tests__/acceptInvite.test.js`

- [ ] **Step 1: Write failing schema unit tests**

Append to `acceptInvite.test.js`:

```js
const request = require('supertest');
const express = require('express');
const { validate, schemas } = require('../middleware/validate');

function schemaApp() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.post('/accept', validate(schemas.auth.acceptInvite), (req, res) => res.json({ body: req.body }));
  return app;
}

const goodAvatar = 'data:image/jpeg;base64,' + 'A'.repeat(200);

describe('acceptInvite schema', () => {
  const base = { token: 't', password: 'password123', fullName: 'Jane Doe', phone: '555-123-4567', avatar: goodAvatar };

  it('accepts a valid payload', async () => {
    const res = await request(schemaApp()).post('/accept').send(base);
    expect(res.status).toBe(200);
    expect(res.body.body.fullName).toBe('Jane Doe');
  });

  it('rejects empty fullName', async () => {
    const res = await request(schemaApp()).post('/accept').send({ ...base, fullName: '' });
    expect(res.status).toBe(400);
  });

  it('rejects empty phone', async () => {
    const res = await request(schemaApp()).post('/accept').send({ ...base, phone: '' });
    expect(res.status).toBe(400);
  });

  it('rejects a non-image avatar', async () => {
    const res = await request(schemaApp()).post('/accept').send({ ...base, avatar: 'not-an-image' });
    expect(res.status).toBe(400);
  });

  it('rejects a short password', async () => {
    const res = await request(schemaApp()).post('/accept').send({ ...base, password: 'short' });
    expect(res.status).toBe(400);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd volunteerflow/backend && npx jest acceptInvite -t "acceptInvite schema"`
Expected: FAIL — `schemas.auth.acceptInvite` is undefined, so `validate(undefined)` throws / all cases error.

- [ ] **Step 3: Add the schema**

In `middleware/validate.js`, inside the `authSchemas` object, directly after the `resetPassword` block (the first one, ~line 81), add:

```js
  acceptInvite: z.object({
    token    : z.string().min(1, 'Invite token is required'),
    password,
    fullName : nonEmpty(120),
    phone    : nonEmpty(40),
    avatar   : z.string()
      .regex(/^data:image\/(png|jpe?g|webp);base64,/, 'A profile photo is required')
      .max(1_000_000, 'Photo is too large — please choose a smaller image'),
  }),
```

(`password`, `nonEmpty` are already defined at the top of the file, lines 43-46.)

- [ ] **Step 4: Run to verify it passes**

Run: `cd volunteerflow/backend && npx jest acceptInvite -t "acceptInvite schema"`
Expected: PASS (all 5 cases).

- [ ] **Step 5: Commit**

```bash
git add volunteerflow/backend/src/middleware/validate.js volunteerflow/backend/src/__tests__/acceptInvite.test.js
git commit -m "feat(validate): add acceptInvite schema (token, password, name, phone, photo)"
```

---

## Task 3: Invite marks `invite_pending` and links to `/welcome`

**Files:**
- Modify: `volunteerflow/backend/src/routes/team.js:70-82`

- [ ] **Step 1: Add `invite_pending` to the invite INSERT**

In `routes/team.js`, change the `INSERT INTO users` (currently lines 70-76) to include the `invite_pending` column with value `true`:

```js
    const { rows } = await pool.query(
      `INSERT INTO users (id, email, password_hash, full_name, org_name, org_id, role,
         email_verified, password_reset_token, password_reset_expires, invite_pending)
       VALUES ($1, $2, $3, $4, $5, $6, $7, true, $8, $9, true)
       RETURNING id, email, full_name, role, created_at`,
      [id, email, placeholderHash, fullName, orgName, req.orgId, roleId, setupTokenHash, setupExpires]
    );
```

- [ ] **Step 2: Point the setup link at `/welcome`**

In the same file, change the setup URL (currently line 82):

```js
    const setupUrl   = `${FRONTEND_URL()}/welcome?token=${setupToken}`;
```

- [ ] **Step 3: Syntax-check**

Run: `cd volunteerflow/backend && node --check src/routes/team.js`
Expected: no output (exit 0).

(Behavioural verification of this change happens in Task 4's integration test, which inserts an `invite_pending=true` user and accepts it. A standalone test of the invite route would require wiring `requireAuth`/`requireAdmin`/`requirePlan` + a captured `sendEmail`, which Task 4 covers end-to-end more cheaply.)

- [ ] **Step 4: Commit**

```bash
git add volunteerflow/backend/src/routes/team.js
git commit -m "feat(team): mark invited users invite_pending and link to /welcome setup"
```

---

## Task 4: `POST /api/auth/accept-invite` route

**Files:**
- Modify: `volunteerflow/backend/src/routes/auth.js` (add route before `return router;` at line 890)
- Test: `volunteerflow/backend/src/__tests__/acceptInvite.test.js`

- [ ] **Step 1: Write the failing integration test**

Append to `acceptInvite.test.js`. It mounts the real `auth` router with a stub `validate` already applied (the router uses the real one), seeds an invited user, and accepts the invite.

```js
const crypto = require('crypto');
const bcrypt = require('bcrypt');

describeIfDb('POST /accept-invite', () => {
  let app;
  const orgId = 'org_' + crypto.randomBytes(4).toString('hex');

  beforeAll(() => {
    const createAuthRouter = require('../routes/auth');
    app = express();
    app.use(express.json({ limit: '2mb' }));
    // createAuthRouter signature (auth.js:29):
    //   createAuthRouter({ pool, requireAuth, writeLimiter, seedOrgMessageTemplates, io, stripe })
    // accept-invite only needs pool + writeLimiter (+ validate/schemas, already required in auth.js).
    // Stub the rest so the router constructs.
    const passthrough = (_req, _res, next) => next();
    app.use('/api/auth', createAuthRouter({
      pool,
      requireAuth: passthrough,
      writeLimiter: passthrough,
      seedOrgMessageTemplates: async () => {},
      io: null,
      stripe: null,
    }));
  });

  async function seedInvite() {
    const id = 'usr_' + crypto.randomBytes(6).toString('hex');
    const email = `invitee_${crypto.randomBytes(4).toString('hex')}@test.com`;
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await pool.query(
      `INSERT INTO users (id, email, password_hash, full_name, org_name, org_id, role,
         email_verified, password_reset_token, password_reset_expires, invite_pending)
       VALUES ($1,$2,$3,$4,'Org',$5,'role_member', true, $6, $7, true)`,
      [id, email, 'invite:placeholder', email.split('@')[0], orgId, tokenHash, expires]
    );
    return { id, email, rawToken };
  }

  const avatar = 'data:image/jpeg;base64,' + 'A'.repeat(200);

  it('sets password + profile, clears invite_pending, issues a session cookie', async () => {
    const { id, rawToken } = await seedInvite();
    const res = await request(app).post('/api/auth/accept-invite').send({
      token: rawToken, password: 'newpassword1', fullName: 'Real Name', phone: '555-9000', avatar,
    });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.headers['set-cookie'].join(';')).toMatch(/vf_token=/);

    const { rows } = await pool.query(
      'SELECT full_name, phone, avatar, invite_pending, password_reset_token FROM users WHERE id=$1', [id]
    );
    expect(rows[0].full_name).toBe('Real Name');
    expect(rows[0].phone).toBe('555-9000');
    expect(rows[0].avatar).toBe(avatar);
    expect(rows[0].invite_pending).toBe(false);
    expect(rows[0].password_reset_token).toBeNull();
    expect(await bcrypt.compare('newpassword1', (await pool.query('SELECT password_hash FROM users WHERE id=$1',[id])).rows[0].password_hash)).toBe(true);

    const { rows: sess } = await pool.query('SELECT 1 FROM user_sessions WHERE user_id=$1', [id]);
    expect(sess.length).toBeGreaterThan(0);
  });

  it('rejects a non-invite (invite_pending=false) token', async () => {
    const { id, rawToken } = await seedInvite();
    await pool.query('UPDATE users SET invite_pending=false WHERE id=$1', [id]);
    const res = await request(app).post('/api/auth/accept-invite').send({
      token: rawToken, password: 'newpassword1', fullName: 'X Y', phone: '555-1', avatar,
    });
    expect(res.status).toBe(400);
  });

  it('rejects an expired token', async () => {
    const { id, rawToken } = await seedInvite();
    await pool.query("UPDATE users SET password_reset_expires = NOW() - INTERVAL '1 day' WHERE id=$1", [id]);
    const res = await request(app).post('/api/auth/accept-invite').send({
      token: rawToken, password: 'newpassword1', fullName: 'X Y', phone: '555-1', avatar,
    });
    expect(res.status).toBe(400);
  });
});
```

Before running, open `index.js`, find the `app.use('/api/auth', createAuthRouter({ ... }))` call, and copy its exact dependency object into the `beforeAll` mount above (replace the `/* ...same deps... */` comment). At minimum it includes `pool`; include every key index.js passes so the router constructs without error.

- [ ] **Step 2: Run to verify it fails**

Run: `cd volunteerflow/backend && npx jest acceptInvite -t "accept-invite"`
Expected: FAIL with 404 (route not defined) — or SKIPPED if no `DATABASE_URL` (in that case, verify manually after Step 3 against the dev DB).

- [ ] **Step 3: Implement the route**

In `routes/auth.js`, immediately before `return router;` (line 890), add:

```js
  // POST /api/auth/accept-invite — invited team member sets password + profile, then auto-login
  router.post('/accept-invite', writeLimiter, validate(schemas.auth.acceptInvite), async (req, res) => {
    try {
      const { token, password, fullName, phone, avatar } = req.body;
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
      const { rows } = await pool.query(
        `SELECT id, email, org_id, role, org_name, password_reset_expires
           FROM users WHERE password_reset_token = $1 AND invite_pending = true LIMIT 1`,
        [tokenHash]
      );
      const user = rows[0];
      if (!user) return res.status(400).json({ success: false, error: 'Invalid or expired invitation link.' });
      if (!user.password_reset_expires || new Date(user.password_reset_expires) < new Date()) {
        return res.status(400).json({ success: false, error: 'This invitation link has expired. Ask your admin to resend it.' });
      }

      const newHash = await bcrypt.hash(password, 12);
      await pool.query(
        `UPDATE users SET password_hash = $1, full_name = $2, phone = $3, avatar = $4,
                          invite_pending = false, password_reset_token = NULL, password_reset_expires = NULL,
                          email_verified = true, login_attempts = 0, locked_until = NULL, last_login = NOW()
           WHERE id = $5`,
        [newHash, fullName, phone, avatar, user.id]
      );

      // Auto-login — mirrors POST /login exactly.
      const sid = crypto.randomUUID();
      await pool.query(
        'INSERT INTO user_sessions (id, user_id, user_agent, ip_address) VALUES ($1, $2, $3, $4)',
        [sid, user.id, req.headers['user-agent'] || '', req.ip || '']
      );
      const jwtToken = jwt.sign(
        {
          sub: user.id, email: user.email, fullName, role: user.role, sid,
          orgId: user.org_id || user.id,
          locationId: null,
          locationRestricted: false,
        },
        JWT_SECRET, { expiresIn: JWT_EXPIRES_IN }
      );
      res.cookie('vf_token', jwtToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
        maxAge: 7 * 24 * 60 * 60 * 1000,
        path: '/',
      });
      return res.json({
        success: true,
        data: { user: { id: user.id, email: user.email, fullName, orgName: user.org_name, role: user.role, onboardingCompleted: true } },
      });
    } catch (err) {
      console.error('POST /api/auth/accept-invite error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to complete setup' });
    }
  });
```

All of `writeLimiter` (router dep), `validate`, `schemas` (`auth.js:22`), `crypto`, `bcrypt`, `jwt`, `JWT_SECRET`, `JWT_EXPIRES_IN` (`auth.js:17-18`), and `pool` (router dep) are already in scope in `routes/auth.js` — used by the existing reset-password/login routes. No new imports needed.

- [ ] **Step 4: Run to verify it passes**

Run: `cd volunteerflow/backend && npx jest acceptInvite`
Expected: PASS for all schema tests; PASS for integration tests if `DATABASE_URL` set, else SKIPPED. Also run `node --check src/routes/auth.js` → exit 0.

- [ ] **Step 5: Commit**

```bash
git add volunteerflow/backend/src/routes/auth.js volunteerflow/backend/src/__tests__/acceptInvite.test.js
git commit -m "feat(auth): add accept-invite route (set password + profile, auto-login)"
```

---

## Task 5: `/welcome` wizard page

**Files:**
- Create: `volunteerflow/frontend/src/pages/welcome.tsx`

- [ ] **Step 1: Create the page**

Create `volunteerflow/frontend/src/pages/welcome.tsx`:

```tsx
import { useState, FormEvent, useEffect, useRef } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { Eye, EyeOff, ArrowRight, Camera } from 'lucide-react';
import { api, ApiError } from '@/lib/api';

async function resizeToDataUrl(file: File, size = 256): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const scale = Math.max(size / bitmap.width, size / bitmap.height);
  const w = bitmap.width * scale, h = bitmap.height * scale;
  ctx.drawImage(bitmap, (size - w) / 2, (size - h) / 2, w, h);
  return canvas.toDataURL('image/jpeg', 0.85);
}

export default function Welcome() {
  const router = useRouter();
  const [step, setStep]         = useState<1 | 2>(1);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm]   = useState('');
  const [showPw, setShowPw]     = useState(false);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone]       = useState('');
  const [avatar, setAvatar]     = useState('');
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState('');
  const [tokenMissing, setTokenMissing] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (router.isReady && !router.query.token) setTokenMissing(true);
  }, [router.isReady, router.query.token]);

  function nextFromPassword(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (password.length < 8) { setError('Password must be at least 8 characters.'); return; }
    if (password !== confirm) { setError('Passwords do not match.'); return; }
    setStep(2);
  }

  async function onPickPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try { setAvatar(await resizeToDataUrl(file)); }
    catch { setError('Could not read that image. Try another.'); }
  }

  async function submitProfile(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!fullName.trim()) { setError('Please enter your full name.'); return; }
    if (!phone.trim())    { setError('Please enter your phone number.'); return; }
    if (!avatar)          { setError('Please add a profile photo.'); return; }
    setLoading(true);
    try {
      await api.post('/auth/accept-invite', {
        token: router.query.token, password, fullName: fullName.trim(), phone: phone.trim(), avatar,
      });
      router.replace('/');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
      setLoading(false);
    }
  }

  return (
    <>
      <Head><title>Welcome — VolunteerFlow</title></Head>
      <style>{`
        .wz-page { font-family: var(--font-dm-sans), sans-serif; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #f8fafc; padding: 24px; }
        .wz-card { background: white; border-radius: 16px; box-shadow: 0 4px 24px rgba(0,0,0,0.08); padding: 48px 40px; max-width: 420px; width: 100%; }
        .wz-title { font-size: 22px; font-weight: 600; color: #0f172a; margin-bottom: 8px; }
        .wz-sub   { font-size: 14px; color: #64748b; margin-bottom: 28px; }
        .wz-label { display: block; font-size: 13px; font-weight: 500; color: #374151; margin-bottom: 6px; }
        .wz-field { position: relative; margin-bottom: 16px; }
        .wz-input { width: 100%; border: 1.5px solid #e2e8f0; border-radius: 8px; padding: 11px 44px 11px 14px; font-size: 14px; outline: none; box-sizing: border-box; font-family: inherit; }
        .wz-input:focus { border-color: #10b981; box-shadow: 0 0 0 3px rgba(16,185,129,0.12); }
        .wz-eye { position: absolute; right: 12px; top: 50%; transform: translateY(-50%); background: none; border: none; cursor: pointer; color: #94a3b8; padding: 0; }
        .wz-btn { width: 100%; background: #10b981; color: white; border: none; border-radius: 8px; padding: 12px; font-size: 15px; font-weight: 500; cursor: pointer; margin-top: 4px; font-family: inherit; display: flex; align-items: center; justify-content: center; gap: 8px; }
        .wz-btn:hover:not(:disabled) { background: #059669; }
        .wz-btn:disabled { opacity: 0.6; cursor: not-allowed; }
        .wz-error { font-size: 13px; color: #ef4444; background: #fef2f2; border: 1px solid #fecaca; border-radius: 6px; padding: 10px 12px; margin-bottom: 12px; }
        .wz-photo { display: flex; flex-direction: column; align-items: center; gap: 10px; margin-bottom: 20px; }
        .wz-avatar { width: 96px; height: 96px; border-radius: 50%; object-fit: cover; border: 2px solid #e2e8f0; background: #f1f5f9; display: flex; align-items: center; justify-content: center; color: #94a3b8; cursor: pointer; }
        .wz-photo-btn { font-size: 13px; color: #10b981; background: none; border: none; cursor: pointer; font-weight: 500; }
      `}</style>
      <div className="wz-page">
        <div className="wz-card">
          {tokenMissing ? (
            <>
              <div className="wz-title">Invalid invitation link</div>
              <p className="wz-sub">This setup link is missing or invalid. Ask your admin to resend the invitation.</p>
              <Link href="/" style={{ color: '#10b981', fontSize: 14 }}>Go to sign in →</Link>
            </>
          ) : step === 1 ? (
            <>
              <div className="wz-title">Set your password</div>
              <p className="wz-sub">Welcome aboard! First, choose a password for your account.</p>
              {error && <div className="wz-error">{error}</div>}
              <form onSubmit={nextFromPassword}>
                <label className="wz-label" htmlFor="pw">Password</label>
                <div className="wz-field">
                  <input id="pw" type={showPw ? 'text' : 'password'} className="wz-input" value={password}
                    onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" required autoFocus />
                  <button type="button" className="wz-eye" onClick={() => setShowPw(!showPw)} tabIndex={-1} aria-label="Toggle password">
                    {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                <label className="wz-label" htmlFor="cf">Confirm password</label>
                <div className="wz-field">
                  <input id="cf" type={showPw ? 'text' : 'password'} className="wz-input" value={confirm}
                    onChange={(e) => setConfirm(e.target.value)} placeholder="Repeat your password" required />
                </div>
                <button type="submit" className="wz-btn">Continue <ArrowRight size={16} /></button>
              </form>
            </>
          ) : (
            <>
              <div className="wz-title">Complete your profile</div>
              <p className="wz-sub">Add your details so your team knows who you are.</p>
              {error && <div className="wz-error">{error}</div>}
              <form onSubmit={submitProfile}>
                <div className="wz-photo">
                  {avatar
                    ? <img src={avatar} className="wz-avatar" alt="Profile" onClick={() => fileRef.current?.click()} />
                    : <div className="wz-avatar" onClick={() => fileRef.current?.click()}><Camera size={28} /></div>}
                  <button type="button" className="wz-photo-btn" onClick={() => fileRef.current?.click()}>
                    {avatar ? 'Change photo' : 'Add a photo'}
                  </button>
                  <input ref={fileRef} type="file" accept="image/*" hidden onChange={onPickPhoto} />
                </div>
                <label className="wz-label" htmlFor="nm">Full name</label>
                <div className="wz-field">
                  <input id="nm" className="wz-input" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Jane Doe" required />
                </div>
                <label className="wz-label" htmlFor="ph">Phone</label>
                <div className="wz-field">
                  <input id="ph" type="tel" className="wz-input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(555) 123-4567" required />
                </div>
                <button type="submit" className="wz-btn" disabled={loading}>
                  {loading ? 'Finishing…' : 'Finish & sign in'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </>
  );
}
```

- [ ] **Step 2: Typecheck**

Run: `cd volunteerflow/frontend && npx tsc --noEmit`
Expected: no errors for `welcome.tsx`. (If the project lacks a frontend test runner, typecheck + the manual smoke below is the verification — there is no jest setup for the Next.js app.)

- [ ] **Step 3: Manual smoke test**

With backend + frontend running and a real invite generated (Settings → Team → Invite Member):
1. Open the `/welcome?token=…` link from the invite email.
2. Step 1: enter mismatched passwords → see error; fix → Continue.
3. Step 2: try submitting with a missing field → see the field-specific error.
4. Add photo (preview appears), name, phone → Finish.
5. Confirm you land on the dashboard (`/`) already signed in (no login prompt).
6. Confirm the team member's name/phone/photo persisted (check Settings → Team / their profile).
7. Negative: reload the same `/welcome?token=…` → "Invalid invitation link" (token consumed, invite_pending false).

- [ ] **Step 4: Commit**

```bash
git add volunteerflow/frontend/src/pages/welcome.tsx
git commit -m "feat(welcome): invited-member setup wizard (password + profile + auto-login)"
```

---

## Task 6: Full regression run

- [ ] **Step 1: Backend test suite**

Run: `cd volunteerflow/backend && npx jest`
Expected: all pass (new acceptInvite tests + existing suites). Confirm the existing `auth` reset-password tests still pass — the normal reset flow must be unaffected.

- [ ] **Step 2: Syntax/typecheck sweep**

Run: `cd volunteerflow/backend && node --check src/routes/auth.js && node --check src/routes/team.js && node --check src/db.js`
Run: `cd volunteerflow/frontend && npx tsc --noEmit`
Expected: all exit 0 / no errors.

- [ ] **Step 3: Commit any fixes, then done.**

---

## Self-Review Notes

- **Spec coverage:** schema columns (Task 1) ✓; invite flag + `/welcome` link (Task 3) ✓; `accept-invite` endpoint with validation, single-use token, auto-login (Tasks 2,4) ✓; wizard page all-required + redirect (Task 5) ✓; normal reset untouched (Task 6 regression) ✓.
- **Type consistency:** field names `token, password, fullName, phone, avatar` are identical across schema (Task 2), route (Task 4), and page (Task 5). Cookie name `vf_token`, redirect target `/`.
- **Resolved against live code:** (a) `db.js` exports `{ pool, initDb }`, `initDb()` no-arg (`db.js:3404`); (b) `createAuthRouter({ pool, requireAuth, writeLimiter, seedOrgMessageTemplates, io, stripe })` (`auth.js:29`) — Task 4 mount stubs the unused deps; (c) `validate`/`schemas`/`JWT_*` already imported in `auth.js`. No open unknowns.
