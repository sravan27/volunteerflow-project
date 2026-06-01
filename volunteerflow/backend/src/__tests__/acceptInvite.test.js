'use strict';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-minimum-32-chars-xxxxxxxxx';
require('dotenv').config();

// db.js exports its own pool + a no-arg initDb() that runs schema + ALTERs.
const { pool, initDb } = require('../db');

const describeIfDb = process.env.DATABASE_URL ? describe : describe.skip;

beforeAll(async () => {
  if (!process.env.DATABASE_URL) return;
  await initDb(); // runs CREATE TABLE + ALTER migrations on db.js's pool
}, 60000);
afterAll(async () => { if (pool && pool.end) await pool.end(); });

describeIfDb('users profile columns', () => {
  it('has phone, avatar, invite_pending columns', async () => {
    const { rows } = await pool.query(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'users' AND column_name = ANY($1)`,
      [['phone', 'avatar', 'invite_pending']]
    );
    expect(rows.map(r => r.column_name).sort()).toEqual(['avatar', 'invite_pending', 'phone']);
  });
});

const request = require('supertest');
const express = require('express');
const { validate, schemas } = require('../middleware/validate');

function schemaApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));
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

  it('rejects an oversize avatar', async () => {
    const big = 'data:image/jpeg;base64,' + 'A'.repeat(800_001);
    const res = await request(schemaApp()).post('/accept').send({ ...base, avatar: big });
    expect(res.status).toBe(400);
  });
});

const cryptoLib = require('crypto');
// Project ships bcryptjs (drop-in for bcrypt); route hashes with it, so verify with the same lib.
const bcrypt = require('bcryptjs');

describeIfDb('POST /accept-invite', () => {
  let app;
  const orgId = 'org_' + cryptoLib.randomBytes(4).toString('hex');

  beforeAll(() => {
    const createAuthRouter = require('../routes/auth');
    app = express();
    app.use(express.json({ limit: '1mb' }));
    // createAuthRouter signature (auth.js:29):
    //   createAuthRouter({ pool, requireAuth, writeLimiter, seedOrgMessageTemplates, io, stripe })
    // accept-invite needs pool + writeLimiter (+ validate/schemas already required in auth.js).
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
    const id = 'usr_' + cryptoLib.randomBytes(6).toString('hex');
    const email = `invitee_${cryptoLib.randomBytes(4).toString('hex')}@test.com`;
    const rawToken = cryptoLib.randomBytes(32).toString('hex');
    const tokenHash = cryptoLib.createHash('sha256').update(rawToken).digest('hex');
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
      'SELECT full_name, phone, avatar, invite_pending, password_reset_token, onboarding_completed FROM users WHERE id=$1', [id]
    );
    expect(rows[0].full_name).toBe('Real Name');
    expect(rows[0].phone).toBe('555-9000');
    expect(rows[0].avatar).toBe(avatar);
    expect(rows[0].invite_pending).toBe(false);
    expect(rows[0].password_reset_token).toBeNull();
    expect(rows[0].onboarding_completed).toBe(true);
    const { rows: pw } = await pool.query('SELECT password_hash FROM users WHERE id=$1', [id]);
    expect(await bcrypt.compare('newpassword1', pw[0].password_hash)).toBe(true);

    const { rows: sess } = await pool.query('SELECT 1 FROM user_sessions WHERE user_id=$1', [id]);
    expect(sess.length).toBeGreaterThan(0);
  });

  it('rejects a non-invite (invite_pending=false) token', async () => {
    const { id, rawToken } = await seedInvite();
    await pool.query('UPDATE users SET invite_pending=false WHERE id=$1', [id]);
    const res = await request(app).post('/api/auth/accept-invite').send({
      token: rawToken, password: 'newpassword1', fullName: 'X Y', phone: '555-9000', avatar,
    });
    expect(res.status).toBe(400);
  });

  it('rejects an expired token', async () => {
    const { id, rawToken } = await seedInvite();
    await pool.query("UPDATE users SET password_reset_expires = NOW() - INTERVAL '1 day' WHERE id=$1", [id]);
    const res = await request(app).post('/api/auth/accept-invite').send({
      token: rawToken, password: 'newpassword1', fullName: 'X Y', phone: '555-9000', avatar,
    });
    expect(res.status).toBe(400);
  });

  it('does not let an invite token drive the normal /reset-password route', async () => {
    const { id, rawToken } = await seedInvite();
    const res = await request(app).post('/api/auth/reset-password').send({
      token: rawToken, password: 'newpassword1',
    });
    expect(res.status).toBe(400);
    // invite must remain unconsumed by the wrong route
    const { rows } = await pool.query('SELECT invite_pending FROM users WHERE id=$1', [id]);
    expect(rows[0].invite_pending).toBe(true);
  });
});
