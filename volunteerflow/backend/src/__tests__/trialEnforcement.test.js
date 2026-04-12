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
