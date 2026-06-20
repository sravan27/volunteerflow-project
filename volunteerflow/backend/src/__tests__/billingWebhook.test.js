'use strict';

const express = require('express');
const request = require('supertest');

jest.mock('../staff/alertService', () => ({
  createAlert: jest.fn().mockResolvedValue(undefined),
}));

const { createAlert } = require('../staff/alertService');
const createBillingRouter = require('../routes/billing');

function makeInvoicePaidEvent() {
  return {
    id: 'evt_invoice_paid_1',
    type: 'invoice.paid',
    data: {
      object: {
        id: 'in_1',
        customer: 'cus_founder',
        subscription: 'sub_1',
        amount_paid: 9900,
        currency: 'usd',
        hosted_invoice_url: 'https://stripe.test/in_1',
        invoice_pdf: '',
        period_start: 1770000000,
        period_end: 1772592000,
        lines: { data: [{ description: 'VolunteerFlow Flow monthly' }] },
      },
    },
  };
}

function makeBillingService() {
  return {
    getPlans: jest.fn().mockResolvedValue([]),
    resolvePayPalPlanId: jest.fn(),
    generateInvoicePdf: jest.fn().mockResolvedValue(Buffer.from('%PDF-test')),
    uploadInvoicePdf: jest.fn().mockResolvedValue('https://storage.test/in_1.pdf'),
    sendReceiptEmail: jest.fn().mockResolvedValue(undefined),
    sendPaymentFailedEmail: jest.fn().mockResolvedValue(undefined),
  };
}

function makeClient({
  brandUpdateError = null,
  brandRows = [{ founders_circle_remaining: 24, founders_circle_closed_at: null }],
  userRows = [{ id: 'org_1' }],
} = {}) {
  return {
    query: jest.fn(async (sql) => {
      const text = String(sql);
      if (text === 'BEGIN' || text === 'COMMIT' || text === 'ROLLBACK') {
        return { rowCount: null, rows: [] };
      }
      if (text.includes('UPDATE users') && text.includes('fc_counter_decremented_at')) {
        return { rowCount: userRows.length ? 1 : 0, rows: userRows };
      }
      if (text.includes('UPDATE brand_state')) {
        if (brandUpdateError) throw brandUpdateError;
        return { rowCount: brandRows.length ? 1 : 0, rows: brandRows };
      }
      throw new Error(`Unexpected transaction query: ${text}`);
    }),
    release: jest.fn(),
  };
}

function makePool(client) {
  return {
    connect: jest.fn().mockResolvedValue(client),
    query: jest.fn(async (sql) => {
      const text = String(sql);
      if (text.includes('INSERT INTO stripe_webhook_events')) {
        return { rowCount: 1, rows: [] };
      }
      if (text.includes('SELECT id, org_name FROM users')) {
        return { rowCount: 1, rows: [{ id: 'org_1', org_name: 'Founders Org' }] };
      }
      if (text.includes("UPDATE users SET subscription_status = 'active'")) {
        return { rowCount: 1, rows: [] };
      }
      if (text.includes('INSERT INTO invoices')) {
        return { rowCount: 1, rows: [] };
      }
      if (text.includes('SELECT email FROM users')) {
        return { rowCount: 1, rows: [{ email: 'billing@founders.test' }] };
      }
      if (text.includes('UPDATE invoices SET invoice_pdf')) {
        return { rowCount: 1, rows: [] };
      }
      throw new Error(`Unexpected pool query: ${text}`);
    }),
  };
}

function buildApp({ pool, billingService = makeBillingService(), stripeEvent = makeInvoicePaidEvent() }) {
  const app = express();
  app.use(express.json({
    verify: (req, _res, buf) => { req.rawBody = buf; },
  }));
  const stripe = {
    webhooks: {
      constructEvent: jest.fn().mockReturnValue(stripeEvent),
    },
  };
  app.use('/api/billing', createBillingRouter({
    pool,
    requireAuth: (_req, _res, next) => next(),
    stripe,
    STRIPE_WEBHOOK_SECRET: 'whsec_test',
    PAYPAL_CLIENT_ID: '',
    PAYPAL_CLIENT_SECRET: '',
    getPayPalAccessToken: jest.fn(),
    verifyPayPalSubscription: jest.fn(),
    PAYPAL_API_BASE: 'https://api-m.sandbox.paypal.com',
    io: null,
    billingService,
    supabase: {},
    SUPABASE_BUCKET: 'invoices',
    sendEmail: jest.fn(),
  }));
  return { app, stripe, billingService };
}

describe('Stripe invoice.paid Founders Circle accounting', () => {
  let warnSpy;
  let logSpy;

  beforeEach(() => {
    createAlert.mockClear();
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    warnSpy.mockRestore();
    logSpy.mockRestore();
  });

  test('commits the FC user marker and global counter decrement in one transaction', async () => {
    const client = makeClient();
    const pool = makePool(client);
    const { app, stripe } = buildApp({ pool });

    const res = await request(app)
      .post('/api/billing/stripe/webhook')
      .set('stripe-signature', 'sig_test')
      .send({});

    expect(res.status).toBe(200);
    expect(stripe.webhooks.constructEvent).toHaveBeenCalledWith(expect.any(Buffer), 'sig_test', 'whsec_test');
    expect(pool.connect).toHaveBeenCalledTimes(1);
    expect(client.release).toHaveBeenCalledTimes(1);

    const statements = client.query.mock.calls.map(([sql]) => String(sql));
    expect(statements[0]).toBe('BEGIN');
    expect(statements[1]).toContain('UPDATE users');
    expect(statements[1]).toContain('fc_counter_decremented_at');
    expect(statements[2]).toContain('UPDATE brand_state');
    expect(statements[3]).toBe('COMMIT');

    const commitCall = client.query.mock.calls.findIndex(([sql]) => String(sql) === 'COMMIT');
    const invoiceInsertCall = pool.query.mock.calls.findIndex(([sql]) => String(sql).includes('INSERT INTO invoices'));
    expect(commitCall).toBeGreaterThan(-1);
    expect(invoiceInsertCall).toBeGreaterThan(-1);
    expect(client.query.mock.invocationCallOrder[commitCall]).toBeLessThan(pool.query.mock.invocationCallOrder[invoiceInsertCall]);
  });

  test('rolls back the FC marker if the global counter update fails', async () => {
    const client = makeClient({ brandUpdateError: new Error('brand_state write failed') });
    const pool = makePool(client);
    const { app } = buildApp({ pool });

    const res = await request(app)
      .post('/api/billing/stripe/webhook')
      .set('stripe-signature', 'sig_test')
      .send({});

    expect(res.status).toBe(200);
    expect(client.release).toHaveBeenCalledTimes(1);

    const statements = client.query.mock.calls.map(([sql]) => String(sql));
    expect(statements).toContain('BEGIN');
    expect(statements).toContain('ROLLBACK');
    expect(statements).not.toContain('COMMIT');
    expect(pool.query).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO invoices'), expect.any(Array));
  });

  test('commits and logs underflow when the FC counter is already exhausted', async () => {
    const client = makeClient({ brandRows: [] });
    const pool = makePool(client);
    const { app } = buildApp({ pool });

    const res = await request(app)
      .post('/api/billing/stripe/webhook')
      .set('stripe-signature', 'sig_test')
      .send({});

    expect(res.status).toBe(200);
    expect(client.release).toHaveBeenCalledTimes(1);

    const statements = client.query.mock.calls.map(([sql]) => String(sql));
    expect(statements).toContain('BEGIN');
    expect(statements.some(sql => sql.includes('UPDATE users') && sql.includes('fc_counter_decremented_at'))).toBe(true);
    expect(statements.some(sql => sql.includes('UPDATE brand_state'))).toBe(true);
    expect(statements).toContain('COMMIT');
    expect(statements).not.toContain('ROLLBACK');
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('FC counter underflow'));
    const closeAlerts = createAlert.mock.calls.filter(([, , alert]) => (
      alert?.type === 'founders_circle_closed'
    ));
    expect(closeAlerts).toHaveLength(0);
    expect(pool.query).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO invoices'), expect.any(Array));
  });

  test('skips the global counter update when the invoice was already counted', async () => {
    const client = makeClient({ userRows: [] });
    const pool = makePool(client);
    const { app } = buildApp({ pool });

    const res = await request(app)
      .post('/api/billing/stripe/webhook')
      .set('stripe-signature', 'sig_test')
      .send({});

    expect(res.status).toBe(200);
    expect(client.release).toHaveBeenCalledTimes(1);

    const statements = client.query.mock.calls.map(([sql]) => String(sql));
    expect(statements).toContain('BEGIN');
    expect(statements.some(sql => sql.includes('UPDATE users') && sql.includes('fc_counter_decremented_at'))).toBe(true);
    expect(statements.some(sql => sql.includes('UPDATE brand_state'))).toBe(false);
    expect(statements).toContain('COMMIT');
    expect(statements).not.toContain('ROLLBACK');
    const closeAlerts = createAlert.mock.calls.filter(([, , alert]) => (
      alert?.type === 'founders_circle_closed'
    ));
    expect(closeAlerts).toHaveLength(0);
    expect(pool.query).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO invoices'), expect.any(Array));
  });

  test('raises the Founders Circle closed alert after the final counter decrement commits', async () => {
    const closedAt = '2026-06-06T12:00:00.000Z';
    const client = makeClient({
      brandRows: [{ founders_circle_remaining: 0, founders_circle_closed_at: closedAt }],
    });
    const pool = makePool(client);
    const { app } = buildApp({ pool });

    const res = await request(app)
      .post('/api/billing/stripe/webhook')
      .set('stripe-signature', 'sig_test')
      .send({});

    expect(res.status).toBe(200);

    const statements = client.query.mock.calls.map(([sql]) => String(sql));
    expect(statements).toContain('BEGIN');
    expect(statements).toContain('COMMIT');
    expect(statements).not.toContain('ROLLBACK');
    expect(createAlert).toHaveBeenCalledWith(pool, null, expect.objectContaining({
      type: 'founders_circle_closed',
      orgId: 'org_1',
      orgName: 'Founders Org',
      metadata: { closed_at: closedAt },
    }));

    const commitCall = client.query.mock.calls.findIndex(([sql]) => String(sql) === 'COMMIT');
    const closeAlertCall = createAlert.mock.calls.findIndex(([, , alert]) => (
      alert?.type === 'founders_circle_closed'
    ));
    expect(commitCall).toBeGreaterThan(-1);
    expect(closeAlertCall).toBeGreaterThan(-1);
    expect(client.query.mock.invocationCallOrder[commitCall]).toBeLessThan(
      createAlert.mock.invocationCallOrder[closeAlertCall]
    );
  });
});
