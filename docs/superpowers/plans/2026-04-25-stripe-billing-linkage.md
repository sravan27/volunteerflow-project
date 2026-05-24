# Stripe Billing Linkage Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Wire every user to a Stripe Customer at registration, and fix Greenwood CC's missing `stripe_customer_id` today so payments are never invisible.

**Architecture:** Extract an `ensureStripeCustomer` helper into `billing.service.js`, call it fire-and-forget inside the auth register handler (after adding `stripe` to its factory signature), and call it from the checkout route instead of the current inline duplicate. A backfill script handles all existing orgs that slipped through with NULL customer IDs.

**Tech Stack:** Node.js / Express, `stripe` npm SDK, `pg` (node-postgres), dotenv

---

## Root Cause Summary

| Gap | Where | Effect |
|-----|--------|--------|
| `createAuthRouter` never receives `stripe` | `index.js:901` | No Stripe customer created at signup |
| Checkout creates customer lazily | `billing.js:182–198` | Orgs manually set to paid plan (e.g. Greenwood CC) never get a customer |
| Webhook matches on `stripe_customer_id` | `billing.js:292` | Payment on org with NULL ID never updates the DB |

---

## File Map

| File | Action | Purpose |
|------|--------|---------|
| `volunteerflow/backend/src/services/billing.service.js` | Modify | Add exported `ensureStripeCustomer(stripe, pool, orgId)` |
| `volunteerflow/backend/src/routes/billing.js` | Modify | Replace inline customer-creation block with `billingService.ensureStripeCustomer` |
| `volunteerflow/backend/src/routes/auth.js` | Modify | Accept `stripe` in factory; call `ensureStripeCustomer` fire-and-forget after INSERT |
| `volunteerflow/backend/src/index.js` | Modify | Pass `stripe` to `createAuthRouter` |
| `volunteerflow/backend/scripts/backfill-stripe-customers.js` | Create | One-time script to create Stripe customers for all orgs with NULL `stripe_customer_id` |

---

## Task 1: Add `ensureStripeCustomer` to billing.service.js

**Files:**
- Modify: `volunteerflow/backend/src/services/billing.service.js` (after line 38, before `generateInvoicePdf`)

- [ ] **Step 1.1: Add the helper function**

Open `volunteerflow/backend/src/services/billing.service.js` and insert the following function after the `resolvePayPalPlanId` function (around line 38), before `generateInvoicePdf`:

```js
/**
 * Idempotently create-or-fetch a Stripe customer for an org.
 * Uses an atomic UPDATE with AND stripe_customer_id IS NULL to prevent
 * duplicate customers under concurrent requests.
 * Returns the stripe_customer_id string.
 */
async function ensureStripeCustomer(stripe, pool, orgId) {
  const { rows } = await pool.query(
    'SELECT stripe_customer_id, email, full_name, tax_exempt FROM users WHERE id = $1',
    [orgId]
  );
  if (!rows.length) throw new Error(`ensureStripeCustomer: org ${orgId} not found`);
  const user = rows[0];
  if (user.stripe_customer_id) return user.stripe_customer_id;

  const customer = await stripe.customers.create({
    email: user.email,
    name:  user.full_name,
    ...(user.tax_exempt ? { tax_exempt: 'exempt' } : {}),
  });

  const claim = await pool.query(
    'UPDATE users SET stripe_customer_id = $1 WHERE id = $2 AND stripe_customer_id IS NULL RETURNING stripe_customer_id',
    [customer.id, orgId]
  );
  if (claim.rowCount === 0) {
    // Concurrent request claimed the slot first — use whatever is in DB now
    const { rows: refetch } = await pool.query(
      'SELECT stripe_customer_id FROM users WHERE id = $1', [orgId]
    );
    return refetch[0]?.stripe_customer_id ?? customer.id;
  }
  return customer.id;
}
```

- [ ] **Step 1.2: Export the new function**

Find the `module.exports` block at the bottom of `billing.service.js` and add `ensureStripeCustomer`:

```js
module.exports = {
  getPlans,
  invalidatePlansCache,
  resolveStripePrice,
  resolvePayPalPlanId,
  ensureStripeCustomer,
  generateInvoicePdf,
  uploadInvoicePdf,
  sendInvoiceEmail,
};
```

- [ ] **Step 1.3: Verify module.exports currently exists and what it exports**

Run: `grep -n "module.exports" volunteerflow/backend/src/services/billing.service.js`

Check that every previously-exported symbol is still present in the updated exports block.

- [ ] **Step 1.4: Commit**

```bash
git add volunteerflow/backend/src/services/billing.service.js
git commit -m "feat(billing): extract ensureStripeCustomer into billing.service"
```

---

## Task 2: Refactor billing.js checkout to use the shared helper

**Files:**
- Modify: `volunteerflow/backend/src/routes/billing.js:181–198`

- [ ] **Step 2.1: Replace the inline customer block in the checkout route**

Locate the block in `POST /api/billing/stripe/checkout` (lines 181–198) that reads:

```js
      let { stripe_customer_id } = rows[0];
      if (!stripe_customer_id) {
        // Guard against concurrent requests creating duplicate Stripe customers.
        const customer = await stripe.customers.create({
          email: rows[0].email,
          name: rows[0].full_name,
          ...(rows[0].tax_exempt ? { tax_exempt: 'exempt' } : {}),
        });
        const claimResult = await pool.query(
          'UPDATE users SET stripe_customer_id = $1 WHERE id = $2 AND stripe_customer_id IS NULL RETURNING stripe_customer_id',
          [customer.id, req.orgId]
        );
        if (claimResult.rowCount === 0) {
          const { rows: refetch } = await pool.query('SELECT stripe_customer_id FROM users WHERE id = $1', [req.orgId]);
          stripe_customer_id = refetch[0]?.stripe_customer_id ?? customer.id;
        } else {
          stripe_customer_id = customer.id;
        }
      }
```

Replace it with:

```js
      const stripe_customer_id = await billingService.ensureStripeCustomer(stripe, pool, req.orgId);
```

Note: the `SELECT` at the top of the route (line 128) fetches `stripe_customer_id, email, full_name, custom_price_cents, tax_exempt`. After this refactor, the `SELECT` no longer needs `email`, `full_name`, or `tax_exempt` for customer creation, but leaving them in the query is harmless — do not remove them, as they may be used elsewhere in the route.

- [ ] **Step 2.2: Verify the route still compiles**

```bash
node -e "require('./volunteerflow/backend/src/routes/billing.js')" 2>&1 | head -20
```

Expected: no output (require succeeds silently).

- [ ] **Step 2.3: Commit**

```bash
git add volunteerflow/backend/src/routes/billing.js
git commit -m "refactor(billing): use billingService.ensureStripeCustomer in checkout"
```

---

## Task 3: Pass `stripe` to `createAuthRouter` and create customer on register

**Files:**
- Modify: `volunteerflow/backend/src/index.js:901`
- Modify: `volunteerflow/backend/src/routes/auth.js`

### 3a — Update index.js

- [ ] **Step 3a.1: Add `stripe` to the `createAuthRouter` call**

Find line 901 in `volunteerflow/backend/src/index.js`:

```js
app.use('/api/auth', createAuthRouter({ pool, requireAuth, writeLimiter, seedOrgMessageTemplates, io: staffNs }));
```

Replace with:

```js
app.use('/api/auth', createAuthRouter({ pool, requireAuth, writeLimiter, seedOrgMessageTemplates, io: staffNs, stripe }));
```

### 3b — Update auth.js register handler

- [ ] **Step 3b.1: Accept `stripe` in the factory signature**

Find line 28 in `volunteerflow/backend/src/routes/auth.js`:

```js
module.exports = function createAuthRouter({ pool, requireAuth, writeLimiter, seedOrgMessageTemplates, io }) {
```

Replace with:

```js
module.exports = function createAuthRouter({ pool, requireAuth, writeLimiter, seedOrgMessageTemplates, io, stripe }) {
```

- [ ] **Step 3b.2: Import `billingService` at the top of auth.js**

Add after the existing `require` statements (around line 24, after the `trackEvent` import):

```js
const billingService = require('../services/billing.service');
```

- [ ] **Step 3b.3: Call ensureStripeCustomer fire-and-forget after user INSERT**

Locate the block in the register handler that starts fire-and-forget side effects (around line 101, where `pool.query('INSERT INTO org_settings...')` is called).

Add the Stripe customer creation immediately after line 103 (`trackEvent(...)`) and before the staff alert block:

```js
      // Create Stripe customer immediately so checkout and webhooks can link payments.
      // Fire-and-forget: registration must not fail if Stripe is unavailable.
      if (stripe) {
        billingService.ensureStripeCustomer(stripe, pool, user.id).catch((err) =>
          console.error('[auth] ensureStripeCustomer error:', err.message),
        );
      }
```

The surrounding context should look like:

```js
      pool.query('INSERT INTO org_settings (id) VALUES ($1) ON CONFLICT (id) DO NOTHING', [user.id]).catch(() => {});
      seedOrgMessageTemplates(user.id).catch(() => {});
      trackEvent(pool, user.id, user.id, 'organization_created', { plan: user.plan });

      // Create Stripe customer immediately so checkout and webhooks can link payments.
      // Fire-and-forget: registration must not fail if Stripe is unavailable.
      if (stripe) {
        billingService.ensureStripeCustomer(stripe, pool, user.id).catch((err) =>
          console.error('[auth] ensureStripeCustomer error:', err.message),
        );
      }

      // Fire staff alert: new org signed up
      createAlert(pool, io, { ...
```

- [ ] **Step 3b.4: Verify auth.js still compiles**

```bash
node -e "
  const pool = { query: () => Promise.resolve({ rows: [] }) };
  const fn = require('./volunteerflow/backend/src/routes/auth.js');
  fn({ pool, requireAuth: () => {}, writeLimiter: () => {}, seedOrgMessageTemplates: () => {}, io: {} });
  console.log('OK');
"
```

Expected output: `OK`

- [ ] **Step 3b.5: Commit**

```bash
git add volunteerflow/backend/src/routes/auth.js volunteerflow/backend/src/index.js
git commit -m "feat(auth): create Stripe customer on registration (fire-and-forget)"
```

---

## Task 4: Backfill existing orgs (fix Greenwood CC today)

**Files:**
- Create: `volunteerflow/backend/scripts/backfill-stripe-customers.js`

- [ ] **Step 4.1: Create the backfill script**

Create `volunteerflow/backend/scripts/backfill-stripe-customers.js` with the following content:

```js
/**
 * Backfill Stripe customers for orgs with NULL stripe_customer_id.
 *
 * Usage (from volunteerflow/backend):
 *   node scripts/backfill-stripe-customers.js
 *   node scripts/backfill-stripe-customers.js --dry-run   # prints plan, no API calls
 *
 * Requires DATABASE_URL and STRIPE_SECRET_KEY in .env (or environment).
 * Safe to re-run — skips rows that already have a stripe_customer_id.
 */

'use strict';

require('dotenv').config();
const { Pool } = require('pg');
const Stripe   = require('stripe');

const DRY_RUN = process.argv.includes('--dry-run');

const pool   = new Pool({ connectionString: process.env.DATABASE_URL });
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, { apiVersion: '2024-06-20' });

async function main() {
  const { rows } = await pool.query(
    `SELECT id, email, full_name, tax_exempt, plan
     FROM users
     WHERE stripe_customer_id IS NULL
       AND org_id = id          -- owner rows only (not team members)
     ORDER BY created_at ASC`
  );

  if (rows.length === 0) {
    console.log('No orgs missing a Stripe customer. Nothing to do.');
    await pool.end();
    return;
  }

  console.log(`Found ${rows.length} org(s) without a Stripe customer${DRY_RUN ? ' (DRY RUN)' : ''}:`);
  rows.forEach(r => console.log(`  - ${r.id} | ${r.email} | plan=${r.plan}`));

  if (DRY_RUN) {
    console.log('\nDry run complete — no Stripe API calls made.');
    await pool.end();
    return;
  }

  let created = 0;
  let skipped = 0;
  let errors  = 0;

  for (const row of rows) {
    try {
      const customer = await stripe.customers.create({
        email:    row.email,
        name:     row.full_name,
        metadata: { orgId: row.id },
        ...(row.tax_exempt ? { tax_exempt: 'exempt' } : {}),
      });

      const claim = await pool.query(
        'UPDATE users SET stripe_customer_id = $1 WHERE id = $2 AND stripe_customer_id IS NULL RETURNING id',
        [customer.id, row.id]
      );

      if (claim.rowCount === 0) {
        console.log(`  SKIP  ${row.id} — stripe_customer_id set by concurrent process, Stripe customer ${customer.id} may be orphaned`);
        skipped++;
      } else {
        console.log(`  OK    ${row.id} → ${customer.id}`);
        created++;
      }
    } catch (err) {
      console.error(`  ERROR ${row.id}: ${err.message}`);
      errors++;
    }
  }

  console.log(`\nDone: ${created} created, ${skipped} skipped, ${errors} errors.`);
  await pool.end();
}

main().catch(err => {
  console.error('Fatal:', err.message);
  process.exit(1);
});
```

- [ ] **Step 4.2: Dry-run the script to confirm it sees Greenwood CC**

```bash
cd volunteerflow/backend && node scripts/backfill-stripe-customers.js --dry-run
```

Expected output includes a line like:
```
  - demo-greenwood-1 | demo@greenwoodcc.org | plan=impact
```

If Greenwood CC does NOT appear, it already has a `stripe_customer_id` — check with:
```bash
cd volunteerflow/backend && node -e "
  require('dotenv').config();
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  pool.query('SELECT id, email, plan, stripe_customer_id FROM users WHERE id = \$1', ['demo-greenwood-1'])
    .then(r => { console.log(r.rows); pool.end(); });
"
```

- [ ] **Step 4.3: Run the backfill for real**

```bash
cd volunteerflow/backend && node scripts/backfill-stripe-customers.js
```

Expected: each org line shows `OK  <orgId> → cus_XXXXXXXXXXXXXXXX`

- [ ] **Step 4.4: Verify Greenwood CC now has a Stripe customer in the DB**

```bash
cd volunteerflow/backend && node -e "
  require('dotenv').config();
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  pool.query('SELECT id, email, plan, stripe_customer_id FROM users WHERE id = \$1', ['demo-greenwood-1'])
    .then(r => { console.log(r.rows); pool.end(); });
"
```

Expected: `stripe_customer_id` is now a `cus_...` string, not `null`.

- [ ] **Step 4.5: Commit the script**

```bash
git add volunteerflow/backend/scripts/backfill-stripe-customers.js
git commit -m "feat(scripts): add backfill-stripe-customers for orgs missing Stripe customer ID"
```

---

## Self-Review Checklist

**Spec coverage:**
- [x] Stripe customer created on signup → Task 3
- [x] Customer creation is non-blocking (won't fail registration) → Task 3b.3 fire-and-forget `.catch()`
- [x] Concurrent-safe (atomic UPDATE with IS NULL guard) → Task 1 `ensureStripeCustomer`
- [x] Greenwood CC fixed today without a deploy → Task 4
- [x] Checkout still works after refactor → Task 2
- [x] No duplicate logic (DRY) → Tasks 1 and 2 both use same helper

**Type / name consistency:**
- `ensureStripeCustomer(stripe, pool, orgId)` — same signature used in Tasks 1, 2, 3
- `billingService.ensureStripeCustomer` — correct call site in both `billing.js` and `auth.js`
- `stripe_customer_id` — column name consistent throughout

**Placeholder scan:** None — all code blocks are complete and runnable.
