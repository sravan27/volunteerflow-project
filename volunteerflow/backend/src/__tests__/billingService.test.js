'use strict';

// Reset module cache between tests so the in-memory plan cache is cleared
beforeEach(() => {
  jest.resetModules();
});

function loadService() {
  return require('../services/billing.service');
}

function makePool(rows) {
  return { query: jest.fn().mockResolvedValue({ rows }) };
}

describe('getPlans', () => {
  test('returns rows from DB', async () => {
    const svc = loadService();
    const pool = makePool([{ id: 'discover', name: 'Discover', price_monthly: 5900, price_yearly: 60000 }]);
    const plans = await svc.getPlans(pool);
    expect(plans).toHaveLength(1);
    expect(plans[0].id).toBe('discover');
  });

  test('caches result — second call does not query DB', async () => {
    const svc = loadService();
    const pool = makePool([{ id: 'discover' }]);
    await svc.getPlans(pool);
    await svc.getPlans(pool);
    expect(pool.query).toHaveBeenCalledTimes(1);
  });

  test('invalidatePlansCache forces re-fetch', async () => {
    const svc = loadService();
    const pool = makePool([{ id: 'discover' }]);
    await svc.getPlans(pool);
    svc.invalidatePlansCache();
    await svc.getPlans(pool);
    expect(pool.query).toHaveBeenCalledTimes(2);
  });
});

describe('resolveStripePrice', () => {
  test('returns price ID from DB plan', async () => {
    const svc = loadService();
    const pool = makePool([{
      id: 'discover', active: true, sort_order: 0,
      stripe_price_ids: { monthly: 'price_abc', yearly: 'price_def' },
      paypal_plan_ids: {},
    }]);
    const priceId = await svc.resolveStripePrice(pool, 'discover', 'monthly');
    expect(priceId).toBe('price_abc');
  });

  test('returns null for unknown plan', async () => {
    const svc = loadService();
    const pool = makePool([]);
    const priceId = await svc.resolveStripePrice(pool, 'nonexistent', 'monthly');
    expect(priceId).toBeNull();
  });

  test('returns null when price ID is empty string', async () => {
    const svc = loadService();
    const pool = makePool([{
      id: 'discover', stripe_price_ids: { monthly: '', yearly: 'price_def' }, paypal_plan_ids: {},
    }]);
    const priceId = await svc.resolveStripePrice(pool, 'discover', 'monthly');
    expect(priceId).toBeNull();
  });
});

describe('resolvePayPalPlanId', () => {
  test('returns PayPal plan ID from DB', async () => {
    const svc = loadService();
    const pool = makePool([{
      id: 'grow', stripe_price_ids: {},
      paypal_plan_ids: { monthly: 'P-abc', yearly: 'P-def' },
    }]);
    const planId = await svc.resolvePayPalPlanId(pool, 'grow', 'yearly');
    expect(planId).toBe('P-def');
  });

  test('returns null for missing entry', async () => {
    const svc = loadService();
    const pool = makePool([{ id: 'grow', stripe_price_ids: {}, paypal_plan_ids: {} }]);
    const planId = await svc.resolvePayPalPlanId(pool, 'grow', 'monthly');
    expect(planId).toBeNull();
  });
});

describe('generateInvoicePdf', () => {
  test('returns a non-empty Buffer', async () => {
    const svc = loadService();
    const invoice = {
      id: 'in_test123',
      amount_cents: 5900,
      currency: 'usd',
      description: 'Discover plan — monthly',
      created_at: new Date().toISOString(),
      invoice_url: '',
    };
    const buf = await svc.generateInvoicePdf({ invoice, orgName: 'Acme Org', orgEmail: 'acme@example.com' });
    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(buf.length).toBeGreaterThan(1000);
  });

  test('PDF starts with %PDF header', async () => {
    const svc = loadService();
    const invoice = { id: 'inv_1', amount_cents: 24900, currency: 'usd', description: 'Grow plan', created_at: new Date().toISOString() };
    const buf = await svc.generateInvoicePdf({ invoice, orgName: 'Test Org', orgEmail: 'test@org.com' });
    expect(buf.slice(0, 4).toString()).toBe('%PDF');
  });
});

describe('uploadInvoicePdf', () => {
  test('calls supabase upload and returns public URL', async () => {
    const svc = loadService();
    const fakePublicUrl = 'https://storage.supabase.co/invoices/inv_1.pdf';
    const storageMock = {
      from: jest.fn().mockReturnValue({
        upload: jest.fn().mockResolvedValue({ error: null }),
        getPublicUrl: jest.fn().mockReturnValue({ data: { publicUrl: fakePublicUrl } }),
      }),
    };
    const supabase = { storage: storageMock };
    const url = await svc.uploadInvoicePdf(supabase, 'volunteerflow-files', Buffer.from('pdf'), 'inv_1');
    expect(url).toBe(fakePublicUrl);
    expect(storageMock.from).toHaveBeenCalledWith('volunteerflow-files');
  });

  test('throws when supabase upload fails', async () => {
    const svc = loadService();
    const storageMock = {
      from: jest.fn().mockReturnValue({
        upload: jest.fn().mockResolvedValue({ error: { message: 'bucket not found' } }),
        getPublicUrl: jest.fn(),
      }),
    };
    await expect(
      svc.uploadInvoicePdf({ storage: storageMock }, 'bucket', Buffer.from('x'), 'inv_2')
    ).rejects.toThrow('bucket not found');
  });
});

describe('sendReceiptEmail', () => {
  test('calls sendEmail with billing@ from address', async () => {
    const svc = loadService();
    const sendEmailMock = jest.fn().mockResolvedValue(undefined);
    await svc.sendReceiptEmail({
      sendEmail: sendEmailMock,
      orgEmail: 'org@example.com',
      orgName: 'Test Org',
      invoice: { id: 'inv_1', amount_cents: 5900, currency: 'usd', description: 'Discover plan', created_at: new Date().toISOString(), invoice_url: '' },
      pdfUrl: 'https://storage.example.com/inv_1.pdf',
    });
    expect(sendEmailMock).toHaveBeenCalledTimes(1);
    const [to, subject, , from] = sendEmailMock.mock.calls[0];
    expect(to).toBe('org@example.com');
    expect(subject).toContain('receipt');
    expect(from).toContain('billing@volunteerflow.us');
  });
});

describe('sendPaymentFailedEmail', () => {
  test('calls sendEmail with billing@ from address', async () => {
    const svc = loadService();
    const sendEmailMock = jest.fn().mockResolvedValue(undefined);
    await svc.sendPaymentFailedEmail({
      sendEmail: sendEmailMock,
      orgEmail: 'org@example.com',
      orgName: 'Test Org',
    });
    expect(sendEmailMock).toHaveBeenCalledTimes(1);
    const [to, , , from] = sendEmailMock.mock.calls[0];
    expect(to).toBe('org@example.com');
    expect(from).toContain('billing@volunteerflow.us');
  });
});

describe('sendTrialEndingEmail', () => {
  test('calls sendEmail with trial end date in subject', async () => {
    const svc = loadService();
    const sendEmailMock = jest.fn().mockResolvedValue(undefined);
    const trialEndDate = new Date('2026-05-01').toISOString();
    await svc.sendTrialEndingEmail({
      sendEmail: sendEmailMock,
      orgEmail: 'org@example.com',
      orgName: 'Test Org',
      trialEndDate,
    });
    expect(sendEmailMock).toHaveBeenCalledTimes(1);
    const [to, subject, , from] = sendEmailMock.mock.calls[0];
    expect(to).toBe('org@example.com');
    expect(subject).toContain('trial ends');
    expect(from).toContain('billing@volunteerflow.us');
  });
});
