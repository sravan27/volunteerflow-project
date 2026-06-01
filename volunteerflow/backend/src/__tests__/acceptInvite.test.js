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
