# Billing System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a DB-driven plans table, dual-provider billing (Stripe + PayPal simultaneously), pdfkit invoice generation, receipt emails, and a `/staff/billing` dashboard with a plans manager and revenue metrics.

**Architecture:** `billing.service.js` owns plan resolution (DB cache), PDF generation, and email dispatch. The existing `billing.js` router calls the service instead of reading hardcoded env var objects. A new `staff/billing.js` router provides metrics, invoice/subscription tables, and plans CRUD. Both Stripe and PayPal are always enabled; the `PAYMENT_PROVIDER` single-provider gate is removed.

**Tech Stack:** Node.js/Express (backend), `pdfkit` (PDF), Resend REST API (email), Supabase Storage (PDF upload), PostgreSQL (plans table), Next.js Pages Router + Tailwind (frontend staff page)

---

## File Map

| File | Action | Responsibility |
|------|--------|----------------|
| `backend/src/services/billing.service.js` | **CREATE** | Plan resolution cache, PDF generation, Supabase upload, email dispatch |
| `backend/src/staff/billing.js` | **CREATE** | Staff router: metrics, invoices, subscriptions, plans CRUD |
| `frontend/src/pages/staff/billing.tsx` | **CREATE** | Staff billing dashboard page (4 tabs) |
| `backend/src/__tests__/billingService.test.js` | **CREATE** | Unit tests for billing.service.js |
| `backend/src/__tests__/staff/billing.test.js` | **CREATE** | Integration tests for staff billing router |
| `backend/src/db.js` | **MODIFY** | Add migration v7 to MIGRATIONS array |
| `backend/src/routes/billing.js` | **MODIFY** | Remove provider gate, use service for ID resolution, add PDF/email hooks |
| `backend/src/index.js` | **MODIFY** | Remove PAYMENT_PROVIDER/requirePaymentProvider/STRIPE_PRICE_IDS/PAYPAL_PLAN_IDS; add billingService to router call |
| `backend/src/staff/index.js` | **MODIFY** | Mount new billing router |
| `frontend/src/lib/staffPermissions.ts` | **MODIFY** | Add BILLING_VIEW + BILLING_MANAGE constants |
| `frontend/src/components/staff/StaffSidebar.tsx` | **MODIFY** | Add Billing nav entry |
| `frontend/src/components/settings/BillingTab.tsx` | **MODIFY** | Load prices from `/api/billing/plans`, fall back to pricing.config |
| `frontend/src/components/PaymentGatewayModal.tsx` | **MODIFY** | Remove dead `PAYPAL_CLIENT_ID` conditional guard |

---

## Task 1: Install pdfkit

**Files:**
- Modify: `backend/package.json` (via npm)

- [ ] **Step 1: Install pdfkit**

```bash
cd volunteerflow/backend
npm install pdfkit
```

Expected output: `added 1 package` (pdfkit has no native deps)

- [ ] **Step 2: Verify install**

```bash
node -e "const PDFDocument = require('pdfkit'); console.log('pdfkit ok:', typeof PDFDocument)"
```

Expected: `pdfkit ok: function`

- [ ] **Step 3: Commit**

```bash
git add volunteerflow/backend/package.json volunteerflow/backend/package-lock.json
git commit -m "chore: install pdfkit for invoice PDF generation"
```

---

## Task 2: DB Migration v7 — plans table + paypal dedup + permissions

**Files:**
- Modify: `volunteerflow/backend/src/db.js`

- [ ] **Step 1: Locate the end of the MIGRATIONS array**

Open `volunteerflow/backend/src/db.js`. Find line 1523 (end of the array, after the closing `},` of migration v6):
```js
  },
];
```

- [ ] **Step 2: Add migration v7 before the closing `];`**

Insert this block immediately before the `];` that closes the MIGRATIONS array:

```js
  {
    version: 7,
    name: 'billing_plans_system',
    description: 'Adds plans table for DB-driven pricing, paypal_webhook_events dedup table, and billing permissions on staff roles.',
    up: async (client) => {
      // ── plans table ──────────────────────────────────────────────────────────
      await client.query(`
        CREATE TABLE IF NOT EXISTS plans (
          id               TEXT    PRIMARY KEY,
          name             TEXT    NOT NULL,
          price_monthly    INTEGER NOT NULL DEFAULT 0,
          price_yearly     INTEGER NOT NULL DEFAULT 0,
          features         JSONB   NOT NULL DEFAULT '{}',
          stripe_price_ids JSONB   NOT NULL DEFAULT '{}',
          paypal_plan_ids  JSONB   NOT NULL DEFAULT '{}',
          active           BOOLEAN NOT NULL DEFAULT true,
          sort_order       INTEGER NOT NULL DEFAULT 0,
          created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);

      // ── paypal_webhook_events dedup table ────────────────────────────────────
      await client.query(`
        CREATE TABLE IF NOT EXISTS paypal_webhook_events (
          id           TEXT PRIMARY KEY,
          event_type   TEXT NOT NULL,
          processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);

      // ── seed plans from env vars (idempotent) ────────────────────────────────
      await client.query(
        `INSERT INTO plans (id, name, price_monthly, price_yearly, stripe_price_ids, paypal_plan_ids, active, sort_order)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (id) DO NOTHING`,
        ['discover', 'Discover', 5900, 60000,
         JSON.stringify({ monthly: process.env.STRIPE_PRICE_DISCOVER_MONTHLY || '', yearly: process.env.STRIPE_PRICE_DISCOVER_YEARLY || '' }),
         JSON.stringify({ monthly: process.env.PAYPAL_PLAN_DISCOVER_MONTHLY || '', yearly: process.env.PAYPAL_PLAN_DISCOVER_YEARLY || '' }),
         true, 0]
      );
      await client.query(
        `INSERT INTO plans (id, name, price_monthly, price_yearly, stripe_price_ids, paypal_plan_ids, active, sort_order)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (id) DO NOTHING`,
        ['grow', 'Grow', 24900, 250000,
         JSON.stringify({ monthly: process.env.STRIPE_PRICE_GROW_MONTHLY || '', yearly: process.env.STRIPE_PRICE_GROW_YEARLY || '' }),
         JSON.stringify({ monthly: process.env.PAYPAL_PLAN_GROW_MONTHLY || '', yearly: process.env.PAYPAL_PLAN_GROW_YEARLY || '' }),
         true, 1]
      );
      await client.query(
        `INSERT INTO plans (id, name, price_monthly, price_yearly, stripe_price_ids, paypal_plan_ids, active, sort_order)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (id) DO NOTHING`,
        ['enterprise', 'Enterprise', 0, 0, '{}', '{}', true, 2]
      );

      // ── billing permissions on staff roles ───────────────────────────────────
      await client.query(`
        UPDATE staff_roles SET permissions = permissions || '{"billing.view":true,"billing.manage":true}'::jsonb
        WHERE id IN ('role_owner','role_super_admin','role_billing')
      `);
      await client.query(`
        UPDATE staff_roles SET permissions = permissions || '{"billing.view":true}'::jsonb
        WHERE id IN ('role_admin','role_manager')
      `);
    },
  },
```

- [ ] **Step 3: Verify the MIGRATIONS array still closes correctly**

The array should end with:
```js
  },   // ← end of v7
];     // ← closes MIGRATIONS
```

- [ ] **Step 4: Commit**

```bash
git add volunteerflow/backend/src/db.js
git commit -m "feat(db): migration v7 — plans table, paypal_webhook_events dedup, billing permissions"
```

---

## Task 3: `billing.service.js` — plan resolution (TDD)

**Files:**
- Create: `volunteerflow/backend/src/services/billing.service.js`
- Create: `volunteerflow/backend/src/__tests__/billingService.test.js`

- [ ] **Step 1: Write the failing tests for plan resolution**

Create `volunteerflow/backend/src/__tests__/billingService.test.js`:

```js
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
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd volunteerflow/backend
npx jest --forceExit --runInBand src/__tests__/billingService.test.js
```

Expected: `Cannot find module '../services/billing.service'`

- [ ] **Step 3: Create `billing.service.js` with plan resolution**

Create `volunteerflow/backend/src/services/billing.service.js`:

```js
'use strict';

// ── Plan cache ────────────────────────────────────────────────────────────────
// 60-second TTL — avoids a DB round-trip on every checkout while staying fresh
// enough for staff edits to propagate without a deploy.
let _plansCache    = null;
let _plansCacheExp = 0;

async function getPlans(pool) {
  if (_plansCache && Date.now() < _plansCacheExp) return _plansCache;
  const { rows } = await pool.query(
    'SELECT * FROM plans WHERE active = true ORDER BY sort_order'
  );
  _plansCache    = rows;
  _plansCacheExp = Date.now() + 60_000;
  return rows;
}

function invalidatePlansCache() {
  _plansCache    = null;
  _plansCacheExp = 0;
}

async function resolveStripePrice(pool, planId, cycle) {
  const plans = await getPlans(pool);
  const plan  = plans.find(p => p.id === planId);
  const id    = plan?.stripe_price_ids?.[cycle];
  return id || null;
}

async function resolvePayPalPlanId(pool, planId, cycle) {
  const plans = await getPlans(pool);
  const plan  = plans.find(p => p.id === planId);
  const id    = plan?.paypal_plan_ids?.[cycle];
  return id || null;
}

module.exports = {
  getPlans,
  invalidatePlansCache,
  resolveStripePrice,
  resolvePayPalPlanId,
};
```

- [ ] **Step 4: Run tests — verify they pass**

```bash
npx jest --forceExit --runInBand src/__tests__/billingService.test.js
```

Expected: `Tests: 7 passed`

- [ ] **Step 5: Commit**

```bash
git add volunteerflow/backend/src/services/billing.service.js \
        volunteerflow/backend/src/__tests__/billingService.test.js
git commit -m "feat(billing): billing.service.js — plan resolution with 60s cache (TDD)"
```

---

## Task 4: `billing.service.js` — PDF generation (TDD)

**Files:**
- Modify: `volunteerflow/backend/src/services/billing.service.js`
- Modify: `volunteerflow/backend/src/__tests__/billingService.test.js`

- [ ] **Step 1: Add PDF tests to `billingService.test.js`**

Append to the end of `volunteerflow/backend/src/__tests__/billingService.test.js`:

```js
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
```

- [ ] **Step 2: Run tests — verify the new tests fail**

```bash
npx jest --forceExit --runInBand src/__tests__/billingService.test.js
```

Expected: `TypeError: svc.generateInvoicePdf is not a function`

- [ ] **Step 3: Add `generateInvoicePdf` to `billing.service.js`**

Add at the top of `billing.service.js` (after `'use strict';`):

```js
const PDFDocument = require('pdfkit');
```

Add the function before `module.exports`:

```js
async function generateInvoicePdf({ invoice, orgName, orgEmail }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    const chunks = [];
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('end',  () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header — company name
    doc.font('Helvetica-Bold').fontSize(20).fillColor('#111827')
       .text('VolunteerFlow', 50, 50);
    doc.font('Helvetica').fontSize(10).fillColor('#6b7280')
       .text('billing@volunteerflow.us', 50, 76);

    // Invoice label + short ID (right-aligned)
    const shortId = invoice.id.startsWith('in_')
      ? invoice.id.slice(0, 14).toUpperCase()
      : `#${invoice.id.slice(0, 8).toUpperCase()}`;
    doc.font('Helvetica-Bold').fontSize(20).fillColor('#111827')
       .text('INVOICE', 0, 50, { align: 'right' });
    doc.font('Helvetica').fontSize(10).fillColor('#6b7280')
       .text(shortId, 0, 76, { align: 'right' });
    doc.text(
      new Date(invoice.created_at).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }),
      0, 90, { align: 'right' }
    );

    // Divider
    doc.moveTo(50, 115).lineTo(545, 115).strokeColor('#e5e7eb').lineWidth(1).stroke();

    // Bill To
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#6b7280').text('BILL TO', 50, 130);
    doc.font('Helvetica-Bold').fontSize(11).fillColor('#111827').text(orgName, 50, 145);
    doc.font('Helvetica').fontSize(10).fillColor('#6b7280').text(orgEmail || '', 50, 161);

    // Line item table
    const tableTop = 220;
    const currency = (invoice.currency || 'usd').toUpperCase();
    const amount = new Intl.NumberFormat('en-US', { style: 'currency', currency })
      .format(invoice.amount_cents / 100);

    doc.font('Helvetica-Bold').fontSize(9).fillColor('#6b7280');
    doc.text('DESCRIPTION', 50, tableTop);
    doc.text('AMOUNT', 0, tableTop, { align: 'right' });
    doc.moveTo(50, tableTop + 14).lineTo(545, tableTop + 14).strokeColor('#e5e7eb').lineWidth(0.5).stroke();

    const rowY = tableTop + 24;
    doc.font('Helvetica').fontSize(10).fillColor('#111827')
       .text(invoice.description || 'VolunteerFlow subscription', 50, rowY, { width: 380 });
    doc.text(amount, 0, rowY, { align: 'right' });

    // Total
    const totalY = rowY + 50;
    doc.moveTo(350, totalY - 6).lineTo(545, totalY - 6).strokeColor('#e5e7eb').lineWidth(0.5).stroke();
    doc.font('Helvetica-Bold').fontSize(11).fillColor('#111827').text('Total', 350, totalY);
    doc.text(amount, 0, totalY, { align: 'right' });

    // Footer
    doc.font('Helvetica').fontSize(8).fillColor('#9ca3af').text(
      'Thank you for your business. Questions? Contact billing@volunteerflow.us',
      50, 720, { align: 'center', width: 495 }
    );

    doc.end();
  });
}
```

Add `generateInvoicePdf` to `module.exports`:

```js
module.exports = {
  getPlans,
  invalidatePlansCache,
  resolveStripePrice,
  resolvePayPalPlanId,
  generateInvoicePdf,
};
```

- [ ] **Step 4: Run all billing service tests — verify they pass**

```bash
npx jest --forceExit --runInBand src/__tests__/billingService.test.js
```

Expected: `Tests: 9 passed`

- [ ] **Step 5: Commit**

```bash
git add volunteerflow/backend/src/services/billing.service.js \
        volunteerflow/backend/src/__tests__/billingService.test.js
git commit -m "feat(billing): add generateInvoicePdf with pdfkit (TDD)"
```

---

## Task 5: `billing.service.js` — Supabase upload + email functions (TDD)

**Files:**
- Modify: `volunteerflow/backend/src/services/billing.service.js`
- Modify: `volunteerflow/backend/src/__tests__/billingService.test.js`

- [ ] **Step 1: Add upload + email tests**

Append to `volunteerflow/backend/src/__tests__/billingService.test.js`:

```js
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
```

- [ ] **Step 2: Run tests — verify the new ones fail**

```bash
npx jest --forceExit --runInBand src/__tests__/billingService.test.js
```

Expected: `TypeError: svc.uploadInvoicePdf is not a function`

- [ ] **Step 3: Add upload + email functions to `billing.service.js`**

Add after `generateInvoicePdf` and before `module.exports`:

```js
const BILLING_FROM = 'VolunteerFlow Billing <billing@volunteerflow.us>';

async function uploadInvoicePdf(supabase, bucket, buffer, invoiceId) {
  const path = `invoices/${invoiceId}.pdf`;
  const storageRef = supabase.storage.from(bucket);
  const { error } = await storageRef.upload(path, buffer, {
    contentType: 'application/pdf',
    upsert: true,
  });
  if (error) throw new Error(`Supabase upload failed: ${error.message}`);
  const { data } = storageRef.getPublicUrl(path);
  return data.publicUrl;
}

async function sendReceiptEmail({ sendEmail, orgEmail, orgName, invoice, pdfUrl }) {
  const currency = (invoice.currency || 'usd').toUpperCase();
  const amount   = new Intl.NumberFormat('en-US', { style: 'currency', currency })
    .format(invoice.amount_cents / 100);
  const subject  = `Your VolunteerFlow receipt — ${amount}`;
  const invoiceLink = pdfUrl || invoice.invoice_url || '';
  const text = [
    `Hi ${orgName},`,
    '',
    `Thank you for your payment of ${amount}. Your VolunteerFlow subscription is active.`,
    invoiceLink ? `View your invoice: ${invoiceLink}` : '',
    '',
    'Questions? Reply to this email or contact billing@volunteerflow.us',
    '',
    'The VolunteerFlow Team',
  ].join('\n');
  const html = `<p>Hi <strong>${orgName}</strong>,</p>
<p>Thank you for your payment of <strong>${amount}</strong>. Your VolunteerFlow subscription is active.</p>
${invoiceLink ? `<p><a href="${invoiceLink}">Download your invoice (PDF)</a></p>` : ''}
<p>Questions? Contact <a href="mailto:billing@volunteerflow.us">billing@volunteerflow.us</a></p>
<p>The VolunteerFlow Team</p>`;
  await sendEmail(orgEmail, subject, text, BILLING_FROM, html);
}

async function sendPaymentFailedEmail({ sendEmail, orgEmail, orgName }) {
  const subject = 'Action required: VolunteerFlow payment failed';
  const text = [
    `Hi ${orgName},`,
    '',
    'We were unable to process your most recent VolunteerFlow payment.',
    'Please update your payment method to keep your subscription active.',
    '',
    'Contact billing@volunteerflow.us if you need help.',
    '',
    'The VolunteerFlow Team',
  ].join('\n');
  const html = `<p>Hi <strong>${orgName}</strong>,</p>
<p>We were unable to process your most recent VolunteerFlow payment. Please update your payment method to keep your subscription active.</p>
<p>Contact <a href="mailto:billing@volunteerflow.us">billing@volunteerflow.us</a> if you need help.</p>
<p>The VolunteerFlow Team</p>`;
  await sendEmail(orgEmail, subject, text, BILLING_FROM, html);
}
```

Update `module.exports` to include all functions:

```js
module.exports = {
  getPlans,
  invalidatePlansCache,
  resolveStripePrice,
  resolvePayPalPlanId,
  generateInvoicePdf,
  uploadInvoicePdf,
  sendReceiptEmail,
  sendPaymentFailedEmail,
};
```

- [ ] **Step 4: Run all billing service tests — verify all pass**

```bash
npx jest --forceExit --runInBand src/__tests__/billingService.test.js
```

Expected: `Tests: 14 passed`

- [ ] **Step 5: Commit**

```bash
git add volunteerflow/backend/src/services/billing.service.js \
        volunteerflow/backend/src/__tests__/billingService.test.js
git commit -m "feat(billing): add uploadInvoicePdf and email functions to billing.service.js (TDD)"
```

---

## Task 6: `billing.js` — remove provider gate, add plans route, use service for price resolution

**Files:**
- Modify: `volunteerflow/backend/src/routes/billing.js`
- Modify: `volunteerflow/backend/src/index.js`

- [ ] **Step 1: Update the factory function signature in `billing.js`**

In `volunteerflow/backend/src/routes/billing.js`, replace the destructured parameters at the top of `createBillingRouter`:

```js
// BEFORE:
module.exports = function createBillingRouter({
  pool, requireAuth, requirePaymentProvider,
  stripe, STRIPE_PRICE_IDS, STRIPE_WEBHOOK_SECRET,
  PAYPAL_PLAN_IDS, PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET,
  getPayPalAccessToken, verifyPayPalSubscription, PAYPAL_API_BASE,
  io,
}) {
```

```js
// AFTER:
module.exports = function createBillingRouter({
  pool, requireAuth,
  stripe, STRIPE_WEBHOOK_SECRET,
  PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET,
  getPayPalAccessToken, verifyPayPalSubscription, PAYPAL_API_BASE,
  io,
  billingService, supabase, SUPABASE_BUCKET, sendEmail,
}) {
```

- [ ] **Step 2: Add `GET /plans` route (no auth — public)**

Add this route immediately after `const logAuditBound = ...` and before `// GET /api/billing/plan`:

```js
  // GET /api/billing/plans — public, used by frontend to display DB prices
  router.get('/plans', async (_req, res) => {
    try {
      const plans = await billingService.getPlans(pool);
      res.json({ success: true, data: plans });
    } catch (err) {
      console.error('GET /api/billing/plans error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch plans' });
    }
  });
```

- [ ] **Step 3: Replace hardcoded Stripe price ID lookup in `POST /stripe/checkout`**

Find the checkout route. Replace:
```js
router.post('/stripe/checkout', requireAuth, requirePaymentProvider('stripe'), async (req, res) => {
  if (!stripe) return res.status(503).json({ success: false, error: 'Stripe is not configured on this server' });
  try {
    const { plan, billingCycle } = req.body;
    const priceId = STRIPE_PRICE_IDS[plan]?.[billingCycle];
    if (!priceId) return res.status(400).json({ success: false, error: 'No Stripe price configured for this plan/cycle' });
```

With:
```js
  router.post('/stripe/checkout', requireAuth, async (req, res) => {
    if (!stripe) return res.status(503).json({ success: false, error: 'Stripe is not configured on this server' });
    try {
      const { plan, billingCycle } = req.body;
      const priceId = await billingService.resolveStripePrice(pool, plan, billingCycle);
      if (!priceId) return res.status(400).json({ success: false, error: 'No Stripe price configured for this plan/cycle' });
```

- [ ] **Step 4: Remove `requirePaymentProvider` from `POST /stripe/portal`**

Find:
```js
  router.post('/stripe/portal', requireAuth, requirePaymentProvider('stripe'), async (req, res) => {
    if (!stripe) return res.status(503).json({ success: false, error: 'Stripe is not configured on this server' });
```

Replace with:
```js
  router.post('/stripe/portal', requireAuth, async (req, res) => {
    if (!stripe) return res.status(503).json({ success: false, error: 'Stripe is not configured on this server' });
```

- [ ] **Step 5: Remove `requirePaymentProvider` from `POST /stripe/webhook`**

Find:
```js
  router.post('/stripe/webhook', requirePaymentProvider('stripe'), async (req, res) => {
```

Replace with:
```js
  router.post('/stripe/webhook', async (req, res) => {
    if (!stripe || !STRIPE_WEBHOOK_SECRET) return res.status(400).send('Stripe not configured');
```

(Remove the duplicate `if (!stripe || !STRIPE_WEBHOOK_SECRET)` check that was already the first line of the handler body, since it's now in the guard above — or simply remove `requirePaymentProvider('stripe')` from the route args and keep the existing body check as-is.)

- [ ] **Step 6: Replace hardcoded PayPal plan ID lookup in `GET /paypal/plan-id`**

Find:
```js
  router.get('/paypal/plan-id', requireAuth, requirePaymentProvider('paypal'), (req, res) => {
    const { plan, cycle } = req.query;
    const planId = PAYPAL_PLAN_IDS[plan]?.[cycle];
    if (!planId) return res.status(400).json({ success: false, error: 'No PayPal plan configured for this plan/cycle' });
    res.json({ success: true, data: { planId } });
  });
```

Replace with:
```js
  router.get('/paypal/plan-id', requireAuth, async (req, res) => {
    if (!PAYPAL_CLIENT_ID) return res.status(503).json({ success: false, error: 'PayPal not configured' });
    const { plan, cycle } = req.query;
    const planId = await billingService.resolvePayPalPlanId(pool, plan, cycle);
    if (!planId) return res.status(400).json({ success: false, error: 'No PayPal plan configured for this plan/cycle' });
    res.json({ success: true, data: { planId } });
  });
```

- [ ] **Step 7: Remove `requirePaymentProvider` from `POST /paypal/activate` and `POST /paypal/webhook`**

Find `router.post('/paypal/activate', requireAuth, requirePaymentProvider('paypal'),` → replace with `router.post('/paypal/activate', requireAuth,`

Find `router.post('/paypal/webhook', requirePaymentProvider('paypal'),` → replace with `router.post('/paypal/webhook',`

In `/paypal/activate` body, the existing check:
```js
if (!PAYPAL_CLIENT_ID || !PAYPAL_CLIENT_SECRET) {
  return res.status(503).json({ success: false, error: 'PayPal not configured' });
}
```
is already there — leave it as the inline credential guard.

Also replace the hardcoded lookup inside `/paypal/activate`:
```js
// BEFORE:
const expectedPlanId = PAYPAL_PLAN_IDS[plan]?.[billingCycle];

// AFTER:
const expectedPlanId = await billingService.resolvePayPalPlanId(pool, plan, billingCycle);
```

- [ ] **Step 8: Update `index.js` — remove dead constants + update router call**

In `volunteerflow/backend/src/index.js`:

**Remove** these lines (~143–175):
```js
const PAYMENT_PROVIDER = (process.env.PAYMENT_PROVIDER || '').toLowerCase();

function requirePaymentProvider(provider) {
  return (_req, res, next) => {
    if (PAYMENT_PROVIDER !== provider) {
      return res.status(503).json({ success: false, error: `${provider} billing is not enabled on this server` });
    }
    next();
  };
}
```

**Remove** these objects (~162–170):
```js
const STRIPE_PRICE_IDS = {
  discover: { monthly: process.env.STRIPE_PRICE_DISCOVER_MONTHLY, yearly: process.env.STRIPE_PRICE_DISCOVER_YEARLY },
  grow:     { monthly: process.env.STRIPE_PRICE_GROW_MONTHLY,     yearly: process.env.STRIPE_PRICE_GROW_YEARLY     },
};

const PAYPAL_PLAN_IDS = {
  discover: { monthly: process.env.PAYPAL_PLAN_DISCOVER_MONTHLY, yearly: process.env.PAYPAL_PLAN_DISCOVER_YEARLY },
  grow:     { monthly: process.env.PAYPAL_PLAN_GROW_MONTHLY,     yearly: process.env.PAYPAL_PLAN_GROW_YEARLY     },
};
```

**Also remove** the PAYMENT_PROVIDER warning block (~83–91):
```js
  if (!process.env.PAYMENT_PROVIDER) {
    const msg = '...';
    ...
  }
```

**Add** billingService require near the other requires at top of file (~line 390):
```js
const billingService = require('./services/billing.service');
```

**Find** the `createBillingRouter` call at line ~943 and replace it:
```js
// BEFORE:
app.use('/api/billing', createBillingRouter({ pool, requireAuth, requirePaymentProvider, stripe, STRIPE_PRICE_IDS, STRIPE_WEBHOOK_SECRET, PAYPAL_PLAN_IDS, PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET, getPayPalAccessToken, verifyPayPalSubscription, PAYPAL_API_BASE, io: staffNs }));

// AFTER:
app.use('/api/billing', createBillingRouter({ pool, requireAuth, stripe, STRIPE_WEBHOOK_SECRET, PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET, getPayPalAccessToken, verifyPayPalSubscription, PAYPAL_API_BASE, io: staffNs, billingService, supabase, SUPABASE_BUCKET, sendEmail }));
```

- [ ] **Step 9: Start server and verify no startup errors**

```bash
cd volunteerflow/backend
node src/index.js 2>&1 | head -20
```

Expected: server starts without `TypeError` or `ReferenceError`. Stop with Ctrl+C.

- [ ] **Step 10: Commit**

```bash
git add volunteerflow/backend/src/routes/billing.js \
        volunteerflow/backend/src/index.js
git commit -m "feat(billing): remove single-provider gate; use billing.service for price resolution"
```

---

## Task 7: `billing.js` — webhook PDF/email hooks + PayPal dedup

**Files:**
- Modify: `volunteerflow/backend/src/routes/billing.js`

- [ ] **Step 1: Add PayPal webhook dedup guard**

In `POST /paypal/webhook`, add the dedup check immediately after signature verification succeeds (before the `try { const { event_type, resource } = req.body` block):

```js
    // ── Idempotency guard (mirrors Stripe dedup) ────────────────────────────
    try {
      const dedupResult = await pool.query(
        'INSERT INTO paypal_webhook_events (id, event_type) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING',
        [req.headers['paypal-transmission-id'], req.body?.event_type || 'unknown']
      );
      if (dedupResult.rowCount === 0) {
        return res.json({ received: true, duplicate: true });
      }
    } catch (dedupErr) {
      console.warn('PayPal webhook dedup unavailable, proceeding without dedup:', dedupErr.message);
    }
```

- [ ] **Step 2: Add PDF + email after Stripe `invoice.paid`**

Find the `case 'invoice.paid':` block. After the `createAlert(...)` call and before the `break;`, add:

```js
          // Generate PDF invoice and email receipt
          try {
            const orgRow = rows[0]; // already fetched above: { id, org_name }
            const { rows: emailRows } = await pool.query('SELECT email FROM users WHERE id = $1', [orgRow.id]);
            const orgEmail = emailRows[0]?.email || '';
            const pdfBuffer = await billingService.generateInvoicePdf({
              invoice: {
                id: inv.id,
                amount_cents: inv.amount_paid,
                currency: inv.currency || 'usd',
                description: inv.lines?.data?.[0]?.description || inv.description || 'VolunteerFlow subscription',
                created_at: new Date().toISOString(),
                invoice_url: inv.hosted_invoice_url || '',
              },
              orgName: orgRow.org_name,
              orgEmail,
            });
            const pdfUrl = await billingService.uploadInvoicePdf(supabase, SUPABASE_BUCKET, pdfBuffer, inv.id);
            await pool.query('UPDATE invoices SET invoice_pdf = $1 WHERE id = $2', [pdfUrl, inv.id]);
            billingService.sendReceiptEmail({ sendEmail, orgEmail, orgName: orgRow.org_name, invoice: { ...inv, amount_cents: inv.amount_paid }, pdfUrl }).catch(() => {});
          } catch (pdfErr) {
            console.error('Invoice PDF/email failed (non-fatal):', pdfErr.message);
          }
```

- [ ] **Step 3: Add payment failed email after `invoice.payment_failed`**

Find `case 'invoice.payment_failed':`. After the `UPDATE users SET subscription_status = 'past_due'` query and before `break;`, add:

```js
          try {
            const { rows: failRows } = await pool.query('SELECT email, org_name FROM users WHERE stripe_customer_id = $1', [inv.customer]);
            if (failRows.length) {
              billingService.sendPaymentFailedEmail({ sendEmail, orgEmail: failRows[0].email, orgName: failRows[0].org_name }).catch(() => {});
            }
          } catch (emailErr) {
            console.error('Payment failed email error (non-fatal):', emailErr.message);
          }
```

- [ ] **Step 4: Add PDF + email after PayPal `PAYMENT.SALE.COMPLETED`**

Find the `case 'PAYMENT.SALE.COMPLETED':` block. After the `INSERT INTO invoices` query and before the closing `}`, add:

```js
            // Generate PDF + email receipt
            try {
              const { rows: orgRows } = await pool.query('SELECT org_name, email FROM users WHERE id = $1', [rows[0].id]);
              if (orgRows.length) {
                const amountCents = Math.round(parseFloat(resource.amount?.total || '0') * 100);
                const pdfBuffer = await billingService.generateInvoicePdf({
                  invoice: {
                    id: resource.id,
                    amount_cents: amountCents,
                    currency: (resource.amount?.currency || 'usd').toLowerCase(),
                    description: 'PayPal subscription payment',
                    created_at: new Date().toISOString(),
                  },
                  orgName: orgRows[0].org_name,
                  orgEmail: orgRows[0].email,
                });
                const pdfUrl = await billingService.uploadInvoicePdf(supabase, SUPABASE_BUCKET, pdfBuffer, resource.id);
                await pool.query('UPDATE invoices SET invoice_pdf = $1 WHERE id = $2', [pdfUrl, resource.id]);
                billingService.sendReceiptEmail({
                  sendEmail,
                  orgEmail: orgRows[0].email,
                  orgName: orgRows[0].org_name,
                  invoice: { id: resource.id, amount_cents: amountCents, currency: (resource.amount?.currency || 'usd').toLowerCase(), description: 'PayPal subscription payment', created_at: new Date().toISOString() },
                  pdfUrl,
                }).catch(() => {});
              }
            } catch (pdfErr) {
              console.error('PayPal invoice PDF/email failed (non-fatal):', pdfErr.message);
            }
```

- [ ] **Step 5: Commit**

```bash
git add volunteerflow/backend/src/routes/billing.js
git commit -m "feat(billing): PDF invoice generation + receipt email + PayPal webhook dedup"
```

---

## Task 8: `staff/billing.js` — new staff billing router (TDD)

**Files:**
- Create: `volunteerflow/backend/src/staff/billing.js`
- Create: `volunteerflow/backend/src/__tests__/staff/billing.test.js`

- [ ] **Step 1: Write the failing tests**

Create `volunteerflow/backend/src/__tests__/staff/billing.test.js`:

```js
'use strict';
const request = require('supertest');
const express = require('express');
process.env.STAFF_JWT_SECRET = 'test-staff-secret-minimum-64-chars-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx';
const jwt = require('jsonwebtoken');

function buildApp(pool) {
  const app = express();
  app.use(express.json());
  app.use('/api/staff/billing', require('../../staff/billing')(pool));
  return app;
}

function makeToken(permissions = ['billing.view']) {
  return jwt.sign(
    { staffId: 'su1', email: 'a@b.com', name: 'A', roleId: 'role_billing', permissions, sessionId: 'sess1' },
    process.env.STAFF_JWT_SECRET, { expiresIn: '8h' }
  );
}

// Mock pool with auth middleware queries pre-loaded, then extra results
function authPool(extras = []) {
  const pool = { query: jest.fn() };
  pool.query
    .mockResolvedValueOnce({ rows: [] })                          // stale cleanup
    .mockResolvedValueOnce({ rows: [{ is_active: true }] })       // session check
    .mockResolvedValueOnce({ rows: [] });                         // last_seen update
  extras.forEach(r => pool.query.mockResolvedValueOnce(r));
  return pool;
}

describe('GET /api/staff/billing/metrics', () => {
  test('rejects unauthenticated', async () => {
    const pool = { query: jest.fn().mockResolvedValue({ rows: [] }) };
    const res = await request(buildApp(pool)).get('/api/staff/billing/metrics');
    expect(res.status).toBe(401);
  });

  test('returns metrics object', async () => {
    const pool = authPool([
      { rows: [{ total_revenue_cents: 100000, mrr_cents: 24900, active_subscriptions: 5, failed_payments: 1 }] },
    ]);
    const res = await request(buildApp(pool))
      .get('/api/staff/billing/metrics')
      .set('Authorization', `Bearer ${makeToken()}`);
    expect(res.status).toBe(200);
    expect(res.body.data.active_subscriptions).toBe(5);
    expect(res.body.data.mrr_cents).toBe(24900);
  });
});

describe('GET /api/staff/billing/invoices', () => {
  test('returns paginated invoices with total', async () => {
    const pool = authPool([
      { rows: [{ id: 'inv_1', amount_cents: 5900, provider: 'stripe', status: 'paid', org_name: 'Acme' }] },
      { rows: [{ total: 1 }] },
    ]);
    const res = await request(buildApp(pool))
      .get('/api/staff/billing/invoices')
      .set('Authorization', `Bearer ${makeToken()}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.total).toBe(1);
  });
});

describe('GET /api/staff/billing/plans', () => {
  test('returns all plans', async () => {
    const pool = authPool([
      { rows: [{ id: 'discover', name: 'Discover', price_monthly: 5900 }] },
    ]);
    const res = await request(buildApp(pool))
      .get('/api/staff/billing/plans')
      .set('Authorization', `Bearer ${makeToken()}`);
    expect(res.status).toBe(200);
    expect(res.body.data[0].id).toBe('discover');
  });
});

describe('PUT /api/staff/billing/plans/:id', () => {
  test('requires billing.manage permission', async () => {
    const pool = authPool([]);
    const res = await request(buildApp(pool))
      .put('/api/staff/billing/plans/discover')
      .set('Authorization', `Bearer ${makeToken(['billing.view'])}`) // view only
      .send({ price_monthly: 6900 });
    expect(res.status).toBe(403);
  });

  test('updates plan and returns updated row', async () => {
    const pool = authPool([
      { rows: [{ id: 'discover', name: 'Discover', price_monthly: 6900 }] },
    ]);
    // Mock billingService.invalidatePlansCache to avoid module side-effects
    jest.resetModules();
    const billingService = require('../../services/billing.service');
    billingService.invalidatePlansCache = jest.fn();

    const res = await request(buildApp(pool))
      .put('/api/staff/billing/plans/discover')
      .set('Authorization', `Bearer ${makeToken(['billing.view', 'billing.manage'])}`)
      .send({ price_monthly: 6900 });
    expect(res.status).toBe(200);
    expect(res.body.data.price_monthly).toBe(6900);
  });

  test('returns 404 for unknown plan', async () => {
    const pool = authPool([{ rows: [] }]);
    const res = await request(buildApp(pool))
      .put('/api/staff/billing/plans/nonexistent')
      .set('Authorization', `Bearer ${makeToken(['billing.view', 'billing.manage'])}`)
      .send({ name: 'New Name' });
    expect(res.status).toBe(404);
  });
});

describe('DELETE /api/staff/billing/plans/:id', () => {
  test('soft-deletes plan (sets active=false)', async () => {
    const pool = authPool([{ rows: [{ id: 'discover' }] }]);
    const res = await request(buildApp(pool))
      .delete('/api/staff/billing/plans/discover')
      .set('Authorization', `Bearer ${makeToken(['billing.view', 'billing.manage'])}`);
    expect(res.status).toBe(200);
    // Verify the query used active=false
    const updateCall = pool.query.mock.calls.find(c => typeof c[0] === 'string' && c[0].includes('active = false'));
    expect(updateCall).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run tests — verify they fail**

```bash
npx jest --forceExit --runInBand src/__tests__/staff/billing.test.js
```

Expected: `Cannot find module '../../staff/billing'`

- [ ] **Step 3: Create `staff/billing.js`**

Create `volunteerflow/backend/src/staff/billing.js`:

```js
'use strict';
const express = require('express');
const { requireStaffAuth, requirePermission } = require('./middleware');
const billingService = require('../services/billing.service');

module.exports = function createBillingStaffRouter(pool) {
  const router = express.Router();
  router.use(requireStaffAuth(pool));
  router.use(requirePermission('billing.view'));

  // GET /api/staff/billing/metrics
  router.get('/metrics', async (_req, res) => {
    try {
      const { rows } = await pool.query(`
        SELECT
          COALESCE(SUM(i.amount_cents) FILTER (WHERE i.status = 'paid'), 0)::int              AS total_revenue_cents,
          COALESCE(SUM(i.amount_cents) FILTER (WHERE i.status = 'paid'
            AND i.created_at >= date_trunc('month', NOW())), 0)::int                           AS mrr_cents,
          COUNT(DISTINCT u.id) FILTER (WHERE u.subscription_status = 'active')::int           AS active_subscriptions,
          COUNT(DISTINCT u.id) FILTER (WHERE u.subscription_status = 'past_due')::int         AS failed_payments
        FROM invoices i
        JOIN users u ON u.id = i.user_id
      `);
      res.json({ success: true, data: rows[0] });
    } catch (err) {
      console.error('GET /staff/billing/metrics error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch metrics' });
    }
  });

  // GET /api/staff/billing/invoices?page=1&limit=25
  router.get('/invoices', async (req, res) => {
    try {
      const page   = Math.max(1, parseInt(req.query.page  || '1',  10));
      const limit  = Math.min(100, Math.max(1, parseInt(req.query.limit || '25', 10)));
      const offset = (page - 1) * limit;

      const [{ rows }, { rows: countRows }] = await Promise.all([
        pool.query(`
          SELECT i.id, i.provider, i.amount_cents, i.currency, i.status,
                 i.description, i.invoice_url, i.invoice_pdf, i.created_at,
                 u.org_name, u.email AS org_email
          FROM invoices i
          JOIN users u ON u.id = i.user_id
          ORDER BY i.created_at DESC
          LIMIT $1 OFFSET $2
        `, [limit, offset]),
        pool.query('SELECT COUNT(*)::int AS total FROM invoices'),
      ]);
      res.json({
        success: true, data: rows,
        total: countRows[0].total, page,
        pages: Math.ceil(countRows[0].total / limit),
      });
    } catch (err) {
      console.error('GET /staff/billing/invoices error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch invoices' });
    }
  });

  // GET /api/staff/billing/subscriptions?page=1&limit=25
  router.get('/subscriptions', async (req, res) => {
    try {
      const page   = Math.max(1, parseInt(req.query.page  || '1',  10));
      const limit  = Math.min(100, Math.max(1, parseInt(req.query.limit || '25', 10)));
      const offset = (page - 1) * limit;

      const [{ rows }, { rows: countRows }] = await Promise.all([
        pool.query(`
          SELECT id, org_name, email, plan, billing_cycle, subscription_status,
                 billing_provider, plan_updated_at
          FROM users
          WHERE subscription_status IS NOT NULL
          ORDER BY plan_updated_at DESC
          LIMIT $1 OFFSET $2
        `, [limit, offset]),
        pool.query("SELECT COUNT(*)::int AS total FROM users WHERE subscription_status IS NOT NULL"),
      ]);
      res.json({
        success: true, data: rows,
        total: countRows[0].total, page,
        pages: Math.ceil(countRows[0].total / limit),
      });
    } catch (err) {
      console.error('GET /staff/billing/subscriptions error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch subscriptions' });
    }
  });

  // GET /api/staff/billing/plans (all plans including inactive)
  router.get('/plans', async (_req, res) => {
    try {
      const { rows } = await pool.query('SELECT * FROM plans ORDER BY sort_order');
      res.json({ success: true, data: rows });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Failed to fetch plans' });
    }
  });

  // POST /api/staff/billing/plans
  router.post('/plans', requirePermission('billing.manage'), async (req, res) => {
    try {
      const { id, name, price_monthly, price_yearly, stripe_price_ids, paypal_plan_ids, active, sort_order } = req.body;
      if (!id || !name) return res.status(400).json({ success: false, error: 'id and name are required' });
      if (typeof price_monthly !== 'number' || price_monthly < 0)
        return res.status(400).json({ success: false, error: 'price_monthly must be a non-negative integer (cents)' });
      if (typeof price_yearly !== 'number' || price_yearly < 0)
        return res.status(400).json({ success: false, error: 'price_yearly must be a non-negative integer (cents)' });

      const { rows } = await pool.query(
        `INSERT INTO plans (id, name, price_monthly, price_yearly, stripe_price_ids, paypal_plan_ids, active, sort_order)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
        [id, name, price_monthly, price_yearly,
         JSON.stringify(stripe_price_ids || {}),
         JSON.stringify(paypal_plan_ids  || {}),
         active ?? true, sort_order ?? 0]
      );
      billingService.invalidatePlansCache();
      res.status(201).json({ success: true, data: rows[0] });
    } catch (err) {
      if (err.code === '23505') return res.status(409).json({ success: false, error: 'Plan with this id already exists' });
      console.error('POST /staff/billing/plans error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to create plan' });
    }
  });

  // PUT /api/staff/billing/plans/:id
  router.put('/plans/:id', requirePermission('billing.manage'), async (req, res) => {
    try {
      const { name, price_monthly, price_yearly, stripe_price_ids, paypal_plan_ids, active, sort_order } = req.body;
      const { rows } = await pool.query(
        `UPDATE plans SET
           name             = COALESCE($1, name),
           price_monthly    = COALESCE($2, price_monthly),
           price_yearly     = COALESCE($3, price_yearly),
           stripe_price_ids = COALESCE($4, stripe_price_ids),
           paypal_plan_ids  = COALESCE($5, paypal_plan_ids),
           active           = COALESCE($6, active),
           sort_order       = COALESCE($7, sort_order),
           updated_at       = NOW()
         WHERE id = $8 RETURNING *`,
        [name ?? null, price_monthly ?? null, price_yearly ?? null,
         stripe_price_ids ? JSON.stringify(stripe_price_ids) : null,
         paypal_plan_ids  ? JSON.stringify(paypal_plan_ids)  : null,
         active ?? null, sort_order ?? null, req.params.id]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Plan not found' });
      billingService.invalidatePlansCache();
      res.json({ success: true, data: rows[0] });
    } catch (err) {
      console.error('PUT /staff/billing/plans/:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to update plan' });
    }
  });

  // DELETE /api/staff/billing/plans/:id — soft delete
  router.delete('/plans/:id', requirePermission('billing.manage'), async (req, res) => {
    try {
      const { rows } = await pool.query(
        'UPDATE plans SET active = false, updated_at = NOW() WHERE id = $1 RETURNING id',
        [req.params.id]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Plan not found' });
      billingService.invalidatePlansCache();
      res.json({ success: true });
    } catch (err) {
      console.error('DELETE /staff/billing/plans/:id error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to delete plan' });
    }
  });

  return router;
};
```

- [ ] **Step 4: Run tests — verify they pass**

```bash
npx jest --forceExit --runInBand src/__tests__/staff/billing.test.js
```

Expected: `Tests: 8 passed`

- [ ] **Step 5: Run full test suite — no regressions**

```bash
npx jest --forceExit --runInBand
```

Expected: all previously passing tests still pass.

- [ ] **Step 6: Commit**

```bash
git add volunteerflow/backend/src/staff/billing.js \
        volunteerflow/backend/src/__tests__/staff/billing.test.js
git commit -m "feat(staff): staff billing router — metrics, invoices, subscriptions, plans CRUD (TDD)"
```

---

## Task 9: Wire up — mount router, add permissions, add sidebar nav

**Files:**
- Modify: `volunteerflow/backend/src/staff/index.js`
- Modify: `volunteerflow/frontend/src/lib/staffPermissions.ts`
- Modify: `volunteerflow/frontend/src/components/staff/StaffSidebar.tsx`

- [ ] **Step 1: Mount billing router in `staff/index.js`**

In `volunteerflow/backend/src/staff/index.js`, add one line inside `createStaffRouter`:

```js
  router.use('/billing', require('./billing')(pool));
```

Add it after the existing `router.use('/metrics', ...)` line:

```js
  router.use('/metrics',         require('./metrics')(pool));
  router.use('/reports',         require('./reports')(pool));
  router.use('/billing',         require('./billing')(pool));   // ← add this
  return router;
```

- [ ] **Step 2: Add BILLING permissions to `staffPermissions.ts`**

In `volunteerflow/frontend/src/lib/staffPermissions.ts`, add two entries inside the `PERMISSIONS` object, after `METRICS_VIEW`:

```ts
  METRICS_VIEW:    'metrics.view',
  BILLING_VIEW:    'billing.view',
  BILLING_MANAGE:  'billing.manage',
} as const;
```

- [ ] **Step 3: Add Billing nav entry to `StaffSidebar.tsx`**

Open `volunteerflow/frontend/src/components/staff/StaffSidebar.tsx`. Find the line:
```ts
{ href: '/staff/subscriptions',  label: 'Subscriptions',  icon: '💳',  perm: PERMISSIONS.ORGS_MANAGE_TRIAL },
```

Add the billing entry immediately after it:
```ts
{ href: '/staff/subscriptions',  label: 'Subscriptions',  icon: '💳',  perm: PERMISSIONS.ORGS_MANAGE_TRIAL },
{ href: '/staff/billing',        label: 'Billing',        icon: '💰',  perm: PERMISSIONS.BILLING_VIEW },
```

- [ ] **Step 4: Verify TypeScript compiles**

```bash
cd volunteerflow/frontend
npx tsc --noEmit
```

Expected: no errors on the two modified files.

- [ ] **Step 5: Commit**

```bash
git add volunteerflow/backend/src/staff/index.js \
        volunteerflow/frontend/src/lib/staffPermissions.ts \
        volunteerflow/frontend/src/components/staff/StaffSidebar.tsx
git commit -m "feat(staff): mount billing router; add BILLING_VIEW/MANAGE permissions; add sidebar nav"
```

---

## Task 10: `/staff/billing.tsx` — staff billing dashboard page

**Files:**
- Create: `volunteerflow/frontend/src/pages/staff/billing.tsx`

- [ ] **Step 1: Create the page**

Create `volunteerflow/frontend/src/pages/staff/billing.tsx`:

```tsx
import React, { useState, useEffect, useCallback } from 'react';
import { StaffLayout } from '@/components/staff/StaffLayout';
import { staffApi } from '@/lib/staffApi';
import { PERMISSIONS } from '@/lib/staffPermissions';

// ── Types ────────────────────────────────────────────────────────────────────

interface Metrics {
  total_revenue_cents: number;
  mrr_cents: number;
  active_subscriptions: number;
  failed_payments: number;
}

interface Invoice {
  id: string;
  provider: string;
  amount_cents: number;
  currency: string;
  status: string;
  description: string;
  invoice_pdf: string;
  invoice_url: string;
  created_at: string;
  org_name: string;
  org_email: string;
}

interface Subscription {
  id: string;
  org_name: string;
  email: string;
  plan: string;
  billing_cycle: string;
  subscription_status: string;
  billing_provider: string;
  plan_updated_at: string;
}

interface Plan {
  id: string;
  name: string;
  price_monthly: number;
  price_yearly: number;
  stripe_price_ids: { monthly?: string; yearly?: string };
  paypal_plan_ids: { monthly?: string; yearly?: string };
  active: boolean;
  sort_order: number;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtUSD(cents: number) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
}

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

function MetricCard({ label, value, sub, danger }: { label: string; value: React.ReactNode; sub?: string; danger?: boolean }) {
  return (
    <div className="rounded-xl border border-gray-800 bg-gray-900 p-4 flex flex-col justify-between min-h-[90px]">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500">{label}</h3>
      <div className="flex items-end gap-2 mt-2">
        <span className={`text-3xl font-bold ${danger ? 'text-red-400' : 'text-amber-400'}`}>{value}</span>
        {sub && <span className="text-sm text-gray-500 mb-0.5">{sub}</span>}
      </div>
    </div>
  );
}

// ── Edit Plan Modal ────────────────────────────────────────────────────────────

function EditPlanModal({ plan, onClose, onSaved }: { plan: Plan | null; onClose: () => void; onSaved: () => void }) {
  const isNew = plan === null;
  const [form, setForm] = useState<Partial<Plan>>(() =>
    plan ? { ...plan } : { id: '', name: '', price_monthly: 0, price_yearly: 0, stripe_price_ids: {}, paypal_plan_ids: {}, active: true, sort_order: 0 }
  );
  const [saving, setSaving] = useState(false);
  const [error, setError]   = useState('');

  function set(key: keyof Plan, val: unknown) {
    setForm(f => ({ ...f, [key]: val }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const body = {
        ...form,
        price_monthly: Math.round((form.price_monthly ?? 0) * 100),
        price_yearly:  Math.round((form.price_yearly  ?? 0) * 100),
      };
      if (isNew) {
        await staffApi.post('/billing/plans', body);
      } else {
        await staffApi.put(`/billing/plans/${plan!.id}`, body);
      }
      onSaved();
      onClose();
    } catch (err: unknown) {
      setError((err as { data?: { error?: string } })?.data?.error ?? 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div className="bg-gray-900 border border-gray-700 rounded-2xl p-6 w-full max-w-lg shadow-2xl" onClick={e => e.stopPropagation()}>
        <h2 className="text-lg font-bold text-white mb-4">{isNew ? 'New Plan' : `Edit — ${plan!.name}`}</h2>
        <form onSubmit={submit} className="space-y-3">
          {isNew && (
            <div>
              <label className="text-xs text-gray-400 block mb-1">Plan ID (slug, e.g. "grow")</label>
              <input className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm" value={form.id} onChange={e => set('id', e.target.value)} required />
            </div>
          )}
          <div>
            <label className="text-xs text-gray-400 block mb-1">Display Name</label>
            <input className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm" value={form.name} onChange={e => set('name', e.target.value)} required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-gray-400 block mb-1">Monthly price (USD)</label>
              <input type="number" min={0} step={0.01} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm"
                value={(form.price_monthly ?? 0) / 100} onChange={e => set('price_monthly', parseFloat(e.target.value) * 100)} />
            </div>
            <div>
              <label className="text-xs text-gray-400 block mb-1">Yearly price (USD)</label>
              <input type="number" min={0} step={0.01} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm"
                value={(form.price_yearly ?? 0) / 100} onChange={e => set('price_yearly', parseFloat(e.target.value) * 100)} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-gray-400 block mb-1">Stripe Price ID — Monthly</label>
              <input className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm font-mono text-xs"
                value={form.stripe_price_ids?.monthly ?? ''} onChange={e => set('stripe_price_ids', { ...form.stripe_price_ids, monthly: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-gray-400 block mb-1">Stripe Price ID — Yearly</label>
              <input className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm font-mono text-xs"
                value={form.stripe_price_ids?.yearly ?? ''} onChange={e => set('stripe_price_ids', { ...form.stripe_price_ids, yearly: e.target.value })} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-gray-400 block mb-1">PayPal Plan ID — Monthly</label>
              <input className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm font-mono text-xs"
                value={form.paypal_plan_ids?.monthly ?? ''} onChange={e => set('paypal_plan_ids', { ...form.paypal_plan_ids, monthly: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-gray-400 block mb-1">PayPal Plan ID — Yearly</label>
              <input className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm font-mono text-xs"
                value={form.paypal_plan_ids?.yearly ?? ''} onChange={e => set('paypal_plan_ids', { ...form.paypal_plan_ids, yearly: e.target.value })} />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <input type="checkbox" id="active" checked={form.active ?? true} onChange={e => set('active', e.target.checked)} className="accent-amber-500" />
            <label htmlFor="active" className="text-sm text-gray-300">Active</label>
          </div>
          {error && <p className="text-red-400 text-xs">{error}</p>}
          <div className="flex gap-2 pt-1">
            <button type="button" onClick={onClose} className="flex-1 py-2 rounded-lg border border-gray-700 text-gray-300 text-sm hover:bg-gray-800">Cancel</button>
            <button type="submit" disabled={saving} className="flex-1 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-gray-900 font-semibold text-sm disabled:opacity-50">
              {saving ? 'Saving…' : isNew ? 'Create Plan' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Tab: Overview ─────────────────────────────────────────────────────────────

function OverviewTab() {
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [error, setError]     = useState('');

  useEffect(() => {
    staffApi.get('/billing/metrics')
      .then((d: unknown) => setMetrics((d as { data: Metrics }).data))
      .catch(() => setError('Failed to load metrics'));
  }, []);

  if (error) return <p className="text-red-400 text-sm">{error}</p>;
  if (!metrics) return <div className="animate-pulse h-24 rounded-xl bg-gray-800" />;

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
      <MetricCard label="Total Revenue" value={fmtUSD(metrics.total_revenue_cents)} />
      <MetricCard label="MRR (this month)" value={fmtUSD(metrics.mrr_cents)} />
      <MetricCard label="Active Subscriptions" value={metrics.active_subscriptions} />
      <MetricCard label="Failed Payments" value={metrics.failed_payments} danger={metrics.failed_payments > 0} />
    </div>
  );
}

// ── Tab: Plans Manager ────────────────────────────────────────────────────────

function PlansTab() {
  const [plans, setPlans]         = useState<Plan[]>([]);
  const [editTarget, setEdit]     = useState<Plan | null | undefined>(undefined); // undefined = closed; null = new
  const [loading, setLoading]     = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    staffApi.get('/billing/plans')
      .then((d: unknown) => setPlans((d as { data: Plan[] }).data))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  async function toggleActive(plan: Plan) {
    await staffApi.put(`/billing/plans/${plan.id}`, { active: !plan.active });
    load();
  }

  if (loading) return <div className="animate-pulse h-40 rounded-xl bg-gray-800" />;

  return (
    <>
      <div className="flex justify-end mb-3">
        <button onClick={() => setEdit(null)} className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-gray-900 font-semibold text-sm">
          + New Plan
        </button>
      </div>
      <div className="rounded-xl border border-gray-800 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-900 border-b border-gray-800 text-left">
              {['Name', 'Monthly', 'Yearly', 'Stripe IDs', 'PayPal IDs', 'Active', ''].map(h => (
                <th key={h} className="px-4 py-3 text-xs text-gray-500 font-semibold uppercase tracking-wider">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-800">
            {plans.map(p => (
              <tr key={p.id} className="bg-gray-950 hover:bg-gray-900 transition">
                <td className="px-4 py-3 text-white font-medium">{p.name}<br /><span className="text-xs text-gray-600 font-mono">{p.id}</span></td>
                <td className="px-4 py-3 text-gray-300">{fmtUSD(p.price_monthly)}<span className="text-gray-600">/mo</span></td>
                <td className="px-4 py-3 text-gray-300">{fmtUSD(p.price_yearly)}<span className="text-gray-600">/yr</span></td>
                <td className="px-4 py-3 font-mono text-xs text-gray-500">
                  <div>{p.stripe_price_ids?.monthly || '—'}</div>
                  <div>{p.stripe_price_ids?.yearly  || '—'}</div>
                </td>
                <td className="px-4 py-3 font-mono text-xs text-gray-500">
                  <div>{p.paypal_plan_ids?.monthly || '—'}</div>
                  <div>{p.paypal_plan_ids?.yearly  || '—'}</div>
                </td>
                <td className="px-4 py-3">
                  <button onClick={() => toggleActive(p)}
                    className={`text-xs px-2 py-0.5 rounded font-semibold ${p.active ? 'bg-emerald-500/20 text-emerald-400' : 'bg-gray-700 text-gray-400'}`}>
                    {p.active ? 'Active' : 'Inactive'}
                  </button>
                </td>
                <td className="px-4 py-3">
                  <button onClick={() => setEdit(p)} className="text-xs px-2 py-1 rounded bg-gray-800 hover:bg-gray-700 text-gray-300">Edit</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editTarget !== undefined && (
        <EditPlanModal plan={editTarget} onClose={() => setEdit(undefined)} onSaved={load} />
      )}
    </>
  );
}

// ── Tab: Invoices ─────────────────────────────────────────────────────────────

function InvoicesTab() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [page, setPage]         = useState(1);
  const [pages, setPages]       = useState(1);
  const [total, setTotal]       = useState(0);
  const [loading, setLoading]   = useState(true);

  useEffect(() => {
    setLoading(true);
    staffApi.get(`/billing/invoices?page=${page}`)
      .then((d: unknown) => {
        const r = d as { data: Invoice[]; pages: number; total: number };
        setInvoices(r.data); setPages(r.pages); setTotal(r.total);
      })
      .finally(() => setLoading(false));
  }, [page]);

  return (
    <>
      <div className="rounded-xl border border-gray-800 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-900 border-b border-gray-800 text-left">
              {['Date', 'Org', 'Amount', 'Provider', 'Status', 'PDF'].map(h => (
                <th key={h} className="px-4 py-3 text-xs text-gray-500 font-semibold uppercase tracking-wider">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-800">
            {loading && <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-500">Loading…</td></tr>}
            {!loading && invoices.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-500">No invoices yet</td></tr>}
            {!loading && invoices.map(inv => (
              <tr key={inv.id} className="bg-gray-950 hover:bg-gray-900 transition">
                <td className="px-4 py-3 text-gray-400 whitespace-nowrap">{fmtDate(inv.created_at)}</td>
                <td className="px-4 py-3 text-white">{inv.org_name}<br /><span className="text-xs text-gray-600">{inv.org_email}</span></td>
                <td className="px-4 py-3 text-gray-200 font-semibold whitespace-nowrap">
                  {new Intl.NumberFormat('en-US', { style: 'currency', currency: (inv.currency || 'usd').toUpperCase() }).format(inv.amount_cents / 100)}
                </td>
                <td className="px-4 py-3">
                  <span className={`text-xs font-semibold px-2 py-0.5 rounded ${inv.provider === 'stripe' ? 'bg-blue-500/20 text-blue-400' : 'bg-yellow-500/20 text-yellow-400'}`}>
                    {inv.provider}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <span className={`text-xs font-semibold px-2 py-0.5 rounded ${inv.status === 'paid' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-gray-700 text-gray-400'}`}>
                    {inv.status}
                  </span>
                </td>
                <td className="px-4 py-3">
                  {inv.invoice_pdf ? (
                    <a href={inv.invoice_pdf} target="_blank" rel="noreferrer" className="text-xs text-amber-400 hover:underline">PDF</a>
                  ) : inv.invoice_url ? (
                    <a href={inv.invoice_url} target="_blank" rel="noreferrer" className="text-xs text-amber-400 hover:underline">View</a>
                  ) : <span className="text-gray-700">—</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="flex items-center justify-between text-sm text-gray-500 mt-3">
          <span>{total} invoices</span>
          <div className="flex gap-2">
            <button disabled={page <= 1} onClick={() => setPage(p => p - 1)} className="px-3 py-1 rounded bg-gray-800 hover:bg-gray-700 disabled:opacity-40">Prev</button>
            <span className="px-2 py-1">{page} / {pages}</span>
            <button disabled={page >= pages} onClick={() => setPage(p => p + 1)} className="px-3 py-1 rounded bg-gray-800 hover:bg-gray-700 disabled:opacity-40">Next</button>
          </div>
        </div>
      )}
    </>
  );
}

// ── Tab: Subscriptions ────────────────────────────────────────────────────────

function SubscriptionsTab() {
  const [subs, setSubs]     = useState<Subscription[]>([]);
  const [page, setPage]     = useState(1);
  const [pages, setPages]   = useState(1);
  const [total, setTotal]   = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    staffApi.get(`/billing/subscriptions?page=${page}`)
      .then((d: unknown) => {
        const r = d as { data: Subscription[]; pages: number; total: number };
        setSubs(r.data); setPages(r.pages); setTotal(r.total);
      })
      .finally(() => setLoading(false));
  }, [page]);

  const STATUS_COLORS: Record<string, string> = {
    active:    'bg-emerald-500/20 text-emerald-400',
    past_due:  'bg-red-500/20 text-red-400',
    canceled:  'bg-gray-700 text-gray-400',
    trialing:  'bg-blue-500/20 text-blue-400',
  };

  return (
    <>
      <div className="rounded-xl border border-gray-800 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-900 border-b border-gray-800 text-left">
              {['Org', 'Plan', 'Provider', 'Status', 'Cycle', 'Since'].map(h => (
                <th key={h} className="px-4 py-3 text-xs text-gray-500 font-semibold uppercase tracking-wider">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-800">
            {loading && <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-500">Loading…</td></tr>}
            {!loading && subs.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-500">No subscriptions</td></tr>}
            {!loading && subs.map(s => (
              <tr key={s.id} className="bg-gray-950 hover:bg-gray-900 transition">
                <td className="px-4 py-3 text-white">{s.org_name}<br /><span className="text-xs text-gray-600">{s.email}</span></td>
                <td className="px-4 py-3"><span className="capitalize text-gray-300">{s.plan}</span></td>
                <td className="px-4 py-3 text-gray-400 capitalize">{s.billing_provider || '—'}</td>
                <td className="px-4 py-3">
                  <span className={`text-xs font-semibold px-2 py-0.5 rounded ${STATUS_COLORS[s.subscription_status] ?? 'bg-gray-700 text-gray-400'}`}>
                    {s.subscription_status}
                  </span>
                </td>
                <td className="px-4 py-3 text-gray-400 capitalize">{s.billing_cycle}</td>
                <td className="px-4 py-3 text-gray-500 whitespace-nowrap">{fmtDate(s.plan_updated_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="flex items-center justify-between text-sm text-gray-500 mt-3">
          <span>{total} subscriptions</span>
          <div className="flex gap-2">
            <button disabled={page <= 1} onClick={() => setPage(p => p - 1)} className="px-3 py-1 rounded bg-gray-800 hover:bg-gray-700 disabled:opacity-40">Prev</button>
            <span className="px-2 py-1">{page} / {pages}</span>
            <button disabled={page >= pages} onClick={() => setPage(p => p + 1)} className="px-3 py-1 rounded bg-gray-800 hover:bg-gray-700 disabled:opacity-40">Next</button>
          </div>
        </div>
      )}
    </>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

type Tab = 'overview' | 'plans' | 'invoices' | 'subscriptions';

export default function BillingPage() {
  const [tab, setTab] = useState<Tab>('overview');

  const TABS: { id: Tab; label: string }[] = [
    { id: 'overview',       label: 'Overview' },
    { id: 'plans',          label: 'Plans Manager' },
    { id: 'invoices',       label: 'Invoices' },
    { id: 'subscriptions',  label: 'Subscriptions' },
  ];

  return (
    <StaffLayout requiredPerm={PERMISSIONS.BILLING_VIEW}>
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-white">Billing</h1>
          <p className="text-sm text-gray-500 mt-0.5">Revenue metrics, plan management, and subscription overview</p>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-gray-800">
          {TABS.map(t => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`px-4 py-2 text-sm font-medium border-b-2 transition ${tab === t.id ? 'border-amber-500 text-amber-400' : 'border-transparent text-gray-500 hover:text-gray-300'}`}>
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'overview'      && <OverviewTab />}
        {tab === 'plans'         && <PlansTab />}
        {tab === 'invoices'      && <InvoicesTab />}
        {tab === 'subscriptions' && <SubscriptionsTab />}
      </div>
    </StaffLayout>
  );
}
```

- [ ] **Step 2: Check TypeScript**

```bash
cd volunteerflow/frontend
npx tsc --noEmit
```

Expected: no errors on `src/pages/staff/billing.tsx`.

- [ ] **Step 3: Commit**

```bash
git add volunteerflow/frontend/src/pages/staff/billing.tsx
git commit -m "feat(staff): /staff/billing dashboard — overview, plans manager, invoices, subscriptions"
```

---

## Task 11: `BillingTab.tsx` — load prices from DB

**Files:**
- Modify: `volunteerflow/frontend/src/components/settings/BillingTab.tsx`

- [ ] **Step 1: Add `DbPlan` interface and `dbPlans` state**

In `BillingTab.tsx`, add the interface after the existing `Invoice` interface:

```ts
interface DbPlan {
  id: string;
  name: string;
  price_monthly: number; // cents
  price_yearly: number;  // cents
  active: boolean;
}
```

Inside `BillingTab()`, add state and fetch after the existing state declarations (after `const [pendingPlan, ...] = useState`):

```ts
const [dbPlans, setDbPlans] = useState<DbPlan[] | null>(null);

useEffect(() => {
  api.get<DbPlan[]>('/billing/plans').then(setDbPlans).catch(() => {});
}, []);
```

- [ ] **Step 2: Add `getDisplayPrice` helper**

Add this function inside `BillingTab()`, after the `formatAmount` helper:

```ts
const getDisplayPrice = useCallback((planId: PlanId, cycle: BillingCycle): number => {
  const db = dbPlans?.find(p => p.id === planId);
  if (db) return cycle === 'yearly' ? db.price_yearly / 100 : db.price_monthly / 100;
  return cycle === 'yearly'
    ? (PLANS[planId]?.yearlyPrice ?? 0)
    : (PLANS[planId]?.monthlyPrice ?? 0);
}, [dbPlans]);
```

Add `useCallback` to the existing imports at the top of the file if not already present.

- [ ] **Step 3: Thread `getDisplayPrice` into `ChangePlanModal`**

In `ChangePlanModal`, add `getDisplayPrice` as a prop:

```ts
function ChangePlanModal({
  isOpen,
  onClose,
  currentPlan,
  currentCycle,
  onSelectPlan,
  getDisplayPrice,   // ← add
}: {
  isOpen: boolean;
  onClose: () => void;
  currentPlan: PlanId;
  currentCycle: BillingCycle;
  onSelectPlan: (plan: PlanId, cycle: BillingCycle) => void;
  getDisplayPrice: (planId: PlanId, cycle: BillingCycle) => number;  // ← add
}) {
```

Inside the modal's plan cards, replace:
```ts
const price = cycle === 'yearly' ? p.yearlyPrice : p.monthlyPrice;
```
With:
```ts
const price = getDisplayPrice(planId, cycle);
```

- [ ] **Step 4: Pass `getDisplayPrice` at the call site**

Find the `<ChangePlanModal` usage in `BillingTab`'s return and add the prop:

```tsx
<ChangePlanModal
  isOpen={isChangePlanOpen}
  onClose={() => setIsChangePlanOpen(false)}
  currentPlan={(billingData?.plan ?? 'discover') as PlanId}
  currentCycle={billingData?.billingCycle ?? 'monthly'}
  onSelectPlan={handleSelectPlan}
  getDisplayPrice={getDisplayPrice}   // ← add
/>
```

- [ ] **Step 5: Check TypeScript**

```bash
cd volunteerflow/frontend
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add volunteerflow/frontend/src/components/settings/BillingTab.tsx
git commit -m "feat(billing): BillingTab loads plan prices from DB with pricing.config fallback"
```

---

## Task 12: `PaymentGatewayModal.tsx` — cleanup + final check

**Files:**
- Modify: `volunteerflow/frontend/src/components/PaymentGatewayModal.tsx`

- [ ] **Step 1: Remove the `PAYPAL_CLIENT_ID` conditional guard**

In `PaymentGatewayModal.tsx`, the PayPal card section currently has:
```tsx
{PAYPAL_CLIENT_ID ? (
  <PayPalScriptProvider ...>
    <PayPalButtons ... />
  </PayPalScriptProvider>
) : (
  <p className="text-xs text-neutral-400 italic">PayPal not configured</p>
)}
```

Replace with just the PayPal provider block (no conditional — `PAYPAL_CLIENT_ID` is set in production):
```tsx
<PayPalScriptProvider
  options={{ clientId: PAYPAL_CLIENT_ID || '', vault: true, intent: 'subscription', 'data-sdk-integration-source': 'button-factory' }}
>
  <PayPalButtons
    style={{ layout: 'horizontal', color: 'blue', shape: 'pill', label: 'paypal' }}
    createSubscription={async (_data, actions) => {
      const { planId } = await api.get<{ planId: string }>(
        `/billing/paypal/plan-id?plan=${plan}&cycle=${billingCycle}`
      );
      return actions.subscription.create({ plan_id: planId });
    }}
    onApprove={async (data) => {
      await onPayPalApprove(data as { subscriptionID: string | null });
      onClose();
    }}
    onError={() => {
      onPayPalError();
      onClose();
    }}
  />
</PayPalScriptProvider>
```

- [ ] **Step 2: TypeScript check**

```bash
cd volunteerflow/frontend
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Run full backend test suite one final time**

```bash
cd volunteerflow/backend
npx jest --forceExit --runInBand
```

Expected: all tests pass.

- [ ] **Step 4: Final commit**

```bash
git add volunteerflow/frontend/src/components/PaymentGatewayModal.tsx
git commit -m "fix(billing): remove dead PAYPAL_CLIENT_ID conditional guard in PaymentGatewayModal"
```

---

## Self-Review

**Spec coverage check:**

| Spec requirement | Task |
|-----------------|------|
| `plans` table with id/name/prices/features/active | Task 2 |
| Stripe price IDs stored in DB | Tasks 2+3 |
| PayPal plan IDs stored in DB | Tasks 2+3 |
| `billing.service.js` with plan cache | Task 3 |
| PDF invoice with pdfkit | Task 4 |
| Upload PDF to Supabase | Task 5 |
| Email receipt from billing@ | Task 5 |
| Remove single-provider gate (both simultaneously) | Task 6 |
| `GET /api/billing/plans` (public route) | Task 6 |
| Stripe webhook PDF+email | Task 7 |
| Payment failed email | Task 7 |
| PayPal webhook dedup | Task 7 |
| PayPal webhook PDF+email | Task 7 |
| Staff billing router (metrics, invoices, subs, plans CRUD) | Task 8 |
| `billing.view`/`billing.manage` permissions | Tasks 2+9 |
| Sidebar nav entry | Task 9 |
| `/staff/billing` page (4 tabs) | Task 10 |
| BillingTab loads DB prices | Task 11 |
| PaymentGatewayModal cleanup | Task 12 |
| `invalidatePlansCache()` after plan writes | Tasks 8+6 |
| `PAYMENT_PROVIDER` env var removed | Task 6 |

All spec requirements covered. No gaps found.
