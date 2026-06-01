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
