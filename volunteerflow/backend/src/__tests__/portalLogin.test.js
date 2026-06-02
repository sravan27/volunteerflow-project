'use strict';
/**
 * Portal login multi-org behaviour. Uses a fake pool (no DB) and real bcryptjs.
 * Guards the fix where the same email exists as a volunteer in multiple orgs,
 * each with its own password — login must authenticate against whichever row's
 * password matches, not an arbitrary LIMIT 1 row.
 */
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-at-least-32-chars-long-xx';

const request = require('supertest');
const express = require('express');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcryptjs');
const createPortalRouter = require('../routes/portal');

const passthrough = (req, res, next) => next();
const fakeUpload = { single: () => passthrough, array: () => passthrough };

// Two volunteer rows for the same email, different orgs, different passwords.
const ORG_A = { id: 'vol-a', email: 'dup@x.com', first_name: 'Dup', last_name: 'A', org_id: 'org-a', password_hash: bcrypt.hashSync('passwordA', 4), login_attempts: 0, locked_until: null };
const ORG_B = { id: 'vol-b', email: 'dup@x.com', first_name: 'Dup', last_name: 'B', org_id: 'org-b', password_hash: bcrypt.hashSync('passwordB', 4), login_attempts: 0, locked_until: null };

function buildApp(candidates) {
  const calls = [];
  const pool = {
    query: jest.fn(async (sql, params) => {
      calls.push({ sql, params });
      if (sql.includes('FROM volunteers WHERE LOWER(email)')) return { rows: candidates };
      if (sql.includes('FROM users WHERE LOWER(email)')) return { rows: [] };
      return { rows: [] }; // session insert, lockout updates, etc.
    }),
  };
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/portal', createPortalRouter({
    pool,
    requireAuth: passthrough,
    writeLimiter: passthrough,
    loginLimiter: passthrough,
    logAudit: () => {},
    generateId: () => 'gen',
    upload: fakeUpload,
    avatarUpload: fakeUpload,
  }));
  return { app, pool, calls };
}

describe('POST /api/portal/login — multi-org', () => {
  test("authenticates against org B's password even when org A row sorts first", async () => {
    const { app } = buildApp([ORG_A, ORG_B]);
    const res = await request(app).post('/api/portal/login').send({ email: 'dup@x.com', password: 'passwordB' });
    expect(res.status).toBe(200);
    expect(res.body.data.user.id).toBe('vol-b'); // matched the right row, not LIMIT 1's vol-a
  });

  test("authenticates against org A's password", async () => {
    const { app } = buildApp([ORG_A, ORG_B]);
    const res = await request(app).post('/api/portal/login').send({ email: 'dup@x.com', password: 'passwordA' });
    expect(res.status).toBe(200);
    expect(res.body.data.user.id).toBe('vol-a');
  });

  test('rejects a password that matches no org row and bumps every password-bearing row', async () => {
    const { app, calls } = buildApp([ORG_A, ORG_B]);
    const res = await request(app).post('/api/portal/login').send({ email: 'dup@x.com', password: 'neither' });
    expect(res.status).toBe(401);
    const bump = calls.find((c) => c.sql.includes('login_attempts = COALESCE'));
    expect(bump).toBeTruthy();
    expect(bump.params[1]).toEqual(['vol-a', 'vol-b']); // lockout increments across all rows
  });

  test('returns no_password when no candidate row has a usable hash', async () => {
    const noPw = [{ ...ORG_A, password_hash: null }, { ...ORG_B, password_hash: '' }];
    const { app } = buildApp(noPw);
    const res = await request(app).post('/api/portal/login').send({ email: 'dup@x.com', password: 'whatever' });
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('no_password');
  });
});
