# Billing System — Design Spec

**Date:** 2026-04-09
**Status:** Approved

---

## Overview

Extend the existing Stripe + PayPal billing system with:
1. A DB-driven `plans` table so staff can edit prices and provider IDs without code deploys
2. Both payment providers active simultaneously (no single-provider env gate)
3. PDF invoice generation (`pdfkit`) + Supabase Storage upload + receipt email via Resend
4. A new `/staff/billing` dashboard page: revenue metrics, plans manager, invoice/subscription tables

`pricing.config.ts` is **not replaced** — it remains the source of truth for feature gating, plan limits, and plan names. The `plans` DB table owns only billing data: prices and Stripe/PayPal IDs.

---

## Decisions

| Question | Decision |
|----------|----------|
| Dynamic plans scope | DB-driven pricing only (A). Feature gating stays in `pricing.config.ts`. |
| PDF library | `pdfkit` (B). Lightweight, Railway-safe, no Chromium dependency. |
| Dual provider | Both simultaneously (A). Remove `PAYMENT_PROVIDER` single-provider gate. |

---

## Architecture: Approach 2 — Billing Service + New Staff Page

### New files (3)
- `src/services/billing.service.js` — plan resolution, PDF generation, email dispatch
- `src/staff/billing.js` — staff billing router (metrics, plans CRUD, invoice/sub lists)
- `src/pages/staff/billing.tsx` — staff billing dashboard page

### Modified files (7)
- `src/db.js` — migration v7 (`billing_plans_system`)
- `src/routes/billing.js` — remove provider gate, use service for ID resolution, add PDF/email hooks
- `src/staff/index.js` — mount new billing router
- `src/lib/staffPermissions.ts` — add `BILLING_VIEW`, `BILLING_MANAGE`
- `src/components/staff/StaffSidebar.tsx` — add Billing nav entry
- `src/components/settings/BillingTab.tsx` — load prices from DB via `/api/billing/plans`
- `src/components/PaymentGatewayModal.tsx` — remove dead single-provider visibility guard

---

## Database Schema — Migration v7

Migration name: `billing_plans_system`. Added inline to the `MIGRATIONS` array in `db.js` at version 7.

### New table: `plans`

```sql
CREATE TABLE IF NOT EXISTS plans (
  id               TEXT    PRIMARY KEY,           -- 'discover' | 'grow' | 'enterprise'
  name             TEXT    NOT NULL,              -- 'Discover', 'Grow', 'Enterprise'
  price_monthly    INTEGER NOT NULL DEFAULT 0,    -- cents, e.g. 5900 = $59.00
  price_yearly     INTEGER NOT NULL DEFAULT 0,    -- cents, e.g. 60000 = $600.00
  features         JSONB   NOT NULL DEFAULT '{}', -- reserved for future staff-editable feature overrides
  stripe_price_ids JSONB   NOT NULL DEFAULT '{}', -- { monthly: "price_xxx", yearly: "price_xxx" }
  paypal_plan_ids  JSONB   NOT NULL DEFAULT '{}', -- { monthly: "P-xxx", yearly: "P-xxx" }
  active           BOOLEAN NOT NULL DEFAULT true,
  sort_order       INTEGER NOT NULL DEFAULT 0,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

Seeded on migration from env vars:
- `discover`: $59/mo, $600/yr, Stripe IDs from `STRIPE_PRICE_DISCOVER_*`, PayPal IDs from `PAYPAL_PLAN_DISCOVER_*`
- `grow`: $249/mo, $2500/yr, Stripe IDs from `STRIPE_PRICE_GROW_*`, PayPal IDs from `PAYPAL_PLAN_GROW_*`
- `enterprise`: $0/$0, empty provider IDs (custom pricing)

### New table: `paypal_webhook_events`

```sql
CREATE TABLE IF NOT EXISTS paypal_webhook_events (
  id           TEXT PRIMARY KEY,  -- paypal-transmission-id header value
  event_type   TEXT NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

Mirrors `stripe_webhook_events` — provides idempotency for PayPal at-least-once delivery.

### New permissions on staff roles

```sql
-- billing.view + billing.manage
UPDATE staff_roles SET permissions = permissions ||
  '{"billing.view":true,"billing.manage":true}'::jsonb
WHERE id IN ('role_owner','role_super_admin','role_billing');

-- billing.view only
UPDATE staff_roles SET permissions = permissions ||
  '{"billing.view":true}'::jsonb
WHERE id IN ('role_admin','role_manager');
```

---

## Backend: `billing.service.js`

**Location:** `src/services/billing.service.js`

All functions are named exports — no class, no module-level state except the plans cache.

### Plan resolution (replaces hardcoded env var objects)

```js
// 60-second in-memory cache — avoids a DB round-trip on every checkout
let _plansCache = null;
let _plansCacheExp = 0;

async function getPlans(pool)                             // → plan rows[]
async function resolveStripePrice(pool, planId, cycle)    // → "price_xxx" | null
async function resolvePayPalPlanId(pool, planId, cycle)   // → "P-xxx" | null
function invalidatePlansCache()                           // call after any plan write
```

### PDF generation

```js
async function generateInvoicePdf({ invoice, orgName, orgEmail })
// Returns a Buffer. Uses pdfkit. No temp files written to disk.
// Layout: VolunteerFlow header, invoice number, org details, line item, total, footer note.
```

### Supabase Storage upload

```js
async function uploadInvoicePdf(supabase, buffer, invoiceId)
// Uploads to bucket path: invoices/{invoiceId}.pdf
// Returns the public URL string.
```

### Email dispatch (all from billing@volunteerflow.us)

```js
async function sendReceiptEmail({ resend, orgEmail, orgName, invoice, pdfUrl })
async function sendPaymentFailedEmail({ resend, orgEmail, orgName })
async function sendTrialEndingEmail({ resend, orgEmail, orgName, trialEndDate })
```

Uses the `resend` SDK already in scope in `index.js`. All three fire-and-forget with `.catch(() => {})` from the caller — email failure never blocks webhook response.

---

## Backend: `billing.js` route changes

**Location:** `src/routes/billing.js`

### Remove single-provider gate
`requirePaymentProvider('stripe')` and `requirePaymentProvider('paypal')` guards removed from all routes. Replace with inline credential check:
```js
if (!stripe) return res.status(503).json({ error: 'Stripe not configured' });
```

The `requirePaymentProvider` helper function defined in `src/index.js` (lines ~148–155) and the `PAYMENT_PROVIDER` constant are both removed from `index.js` entirely — they are no longer passed into `createBillingRouter`. The `STRIPE_PRICE_IDS` and `PAYPAL_PLAN_IDS` objects in `index.js` are also removed (replaced by DB lookup).

### Replace hardcoded price ID lookups
```js
// Before: const priceId = STRIPE_PRICE_IDS[plan]?.[billingCycle];
const priceId = await billingService.resolveStripePrice(pool, plan, billingCycle);

// Before: const planId = PAYPAL_PLAN_IDS[plan]?.[cycle];
const planId = await billingService.resolvePayPalPlanId(pool, plan, cycle);
```

### New route: `GET /api/billing/plans` (no auth)
Returns active plans with prices. Used by `BillingTab` and pricing page for display.

### `invoice.paid` webhook — attach PDF + email
After inserting the invoice row:
1. Fetch `org_name` + `email` from `users` where `id = userId`
2. `generateInvoicePdf(...)` → Buffer
3. `uploadInvoicePdf(supabase, buffer, inv.id)` → URL
4. `UPDATE invoices SET invoice_pdf = $url WHERE id = $inv.id`
5. `sendReceiptEmail(...)` — fire-and-forget

### `invoice.payment_failed` webhook — notify user
After updating `subscription_status = 'past_due'`:
1. Fetch `org_name` + `email` from `users`
2. `sendPaymentFailedEmail(...)` — fire-and-forget

### PayPal idempotency guard
Added before PayPal event processing, mirrors Stripe dedup:
```js
const dedupResult = await pool.query(
  'INSERT INTO paypal_webhook_events (id, event_type) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING',
  [req.headers['paypal-transmission-id'], event_type]
);
if (dedupResult.rowCount === 0) return res.json({ received: true, duplicate: true });
```

### PayPal `PAYMENT.SALE.COMPLETED` — attach PDF + email
After inserting invoice row, same PDF + email flow as Stripe `invoice.paid`.

---

## Backend: `staff/billing.js` — new staff router

**Location:** `src/staff/billing.js`
**Mounted at:** `/api/staff/billing` in `src/staff/index.js`
**Permission:** All routes require `billing.view`; write routes require `billing.manage`

### Routes

| Method | Path | Description |
|--------|------|-------------|
| GET | `/metrics` | Revenue KPIs |
| GET | `/invoices` | Paginated all-org invoice list |
| GET | `/subscriptions` | Active subscriptions with org + plan info |
| GET | `/plans` | All plans (including inactive) |
| POST | `/plans` | Create plan |
| PUT | `/plans/:id` | Update plan |
| DELETE | `/plans/:id` | Soft-delete (sets `active=false`) |

### `GET /metrics` — single SQL query

```sql
SELECT
  COALESCE(SUM(i.amount_cents) FILTER (WHERE i.status = 'paid'), 0)          AS total_revenue_cents,
  COALESCE(SUM(i.amount_cents) FILTER (WHERE i.status = 'paid'
    AND i.created_at >= date_trunc('month', NOW())), 0)                        AS mrr_cents,
  COUNT(DISTINCT u.id) FILTER (WHERE u.subscription_status = 'active')        AS active_subscriptions,
  COUNT(DISTINCT u.id) FILTER (WHERE u.subscription_status = 'past_due')      AS failed_payments
FROM invoices i
JOIN users u ON u.id = i.user_id
```

After any plan `POST`/`PUT`/`DELETE`, call `billingService.invalidatePlansCache()` so the next checkout immediately gets the updated price.

---

## Frontend: `/staff/billing` page

**Location:** `src/pages/staff/billing.tsx`
**Auth:** `StaffLayout` with `requiredPerm={PERMISSIONS.BILLING_VIEW}`

### Tabs

**Overview**
Four metric cards (reuse `MetricCard` pattern from `staff/index.tsx`):
- Total Revenue (`total_revenue_cents / 100` formatted as USD)
- MRR (`mrr_cents / 100`)
- Active Subscriptions (count)
- Failed Payments (count, red badge if > 0)

**Plans Manager**
Table columns: Name | Monthly Price | Yearly Price | Stripe IDs (monthly/yearly) | PayPal IDs (monthly/yearly) | Active | Actions

- "Active" column is a toggle — calls `PUT /plans/:id { active: !current }` inline
- Edit button opens a modal with all editable fields
- "New Plan" button opens same modal with empty fields
- Delete sets `active=false` (soft delete, plan stays in history)
- Price inputs are dollar-denominated in the UI; multiplied ×100 before sending to backend

**Invoices**
Paginated table: Date | Org Name | Amount | Provider badge (Stripe/PayPal) | Status badge | PDF link

**Subscriptions**
Table: Org Name | Plan | Provider | Status | Billing Cycle | Renews At

### Sidebar nav entry

Added to `StaffSidebar.tsx`:
```ts
{ href: '/staff/billing', label: 'Billing', icon: '💰', perm: PERMISSIONS.BILLING_VIEW }
```

`PERMISSIONS.BILLING_VIEW = 'billing.view'` and `PERMISSIONS.BILLING_MANAGE = 'billing.manage'` added to `src/lib/staffPermissions.ts`.

---

## Frontend: `BillingTab` changes

**Location:** `src/components/settings/BillingTab.tsx`

### DB price loading

```ts
interface DbPlan {
  id: string;
  name: string;
  price_monthly: number; // cents
  price_yearly: number;  // cents
  active: boolean;
}

const [dbPlans, setDbPlans] = useState<DbPlan[] | null>(null);

useEffect(() => {
  api.get<DbPlan[]>('/billing/plans').then(setDbPlans).catch(() => {});
}, []);

function getDisplayPrice(planId: PlanId, cycle: BillingCycle): number {
  const db = dbPlans?.find(p => p.id === planId);
  if (db) return cycle === 'yearly' ? db.price_yearly / 100 : db.price_monthly / 100;
  // Fallback to pricing.config.ts if API unavailable
  return cycle === 'yearly' ? (PLANS[planId].yearlyPrice ?? 0) : (PLANS[planId].monthlyPrice ?? 0);
}
```

`ChangePlanModal` receives `getDisplayPrice` (or `dbPlans`) and uses it instead of `p.yearlyPrice`/`p.monthlyPrice`.

### `pricing.config.ts`
No changes. `monthlyPrice`/`yearlyPrice` become display fallbacks only. All feature gating untouched.

### `PaymentGatewayModal`
Remove the `{PAYPAL_CLIENT_ID ? (...) : <p>PayPal not configured</p>}` conditional — the env var is set in production and both providers are always on. If `PAYPAL_CLIENT_ID` is genuinely absent the PayPal SDK will fail gracefully and the `onError` handler already shows an error message.

---

## Integration Map

```
User selects plan
  → GET /api/billing/plans              (BillingTab loads DB prices for display)
  → Opens PaymentGatewayModal

  ── Stripe path ──────────────────────────────────────────────────────────────
  POST /api/billing/stripe/checkout
    billingService.resolveStripePrice(pool, plan, cycle)   ← DB lookup, 60s cache
    stripe.checkout.sessions.create(...)
  Stripe redirects → webhook fires
  POST /api/billing/stripe/webhook
    stripe_webhook_events dedup check
    UPDATE users (plan, subscription_status, stripe_subscription_id)
    INSERT invoices
    billingService.generateInvoicePdf()    → pdfkit Buffer
    billingService.uploadInvoicePdf()      → Supabase Storage URL
    UPDATE invoices SET invoice_pdf = url
    billingService.sendReceiptEmail()      → Resend (billing@volunteerflow.us)
    createAlert(pool, io, payment_received)

  ── PayPal path ──────────────────────────────────────────────────────────────
  GET /api/billing/paypal/plan-id
    billingService.resolvePayPalPlanId(pool, plan, cycle)  ← DB lookup, cached
  PayPal subscription created client-side
  POST /api/billing/paypal/activate
    verifyPayPalSubscription(subscriptionId, expectedPlanId)
    UPDATE users (plan, subscription_status, paypal_subscription_id)
  PayPal webhook fires
    paypal_webhook_events dedup check
    PAYMENT.SALE.COMPLETED → INSERT invoices
    billingService.generateInvoicePdf + uploadInvoicePdf + sendReceiptEmail

  ── Payment failed ────────────────────────────────────────────────────────────
  invoice.payment_failed webhook
    UPDATE users SET subscription_status = 'past_due'
    billingService.sendPaymentFailedEmail()  → Resend

  ── Staff edits plan price ────────────────────────────────────────────────────
  PUT /api/staff/billing/plans/:id
    UPDATE plans SET price_monthly/price_yearly/stripe_price_ids/paypal_plan_ids
    billingService.invalidatePlansCache()   ← next checkout gets updated price
  BillingTab re-fetches /api/billing/plans → shows new price to user
```

---

## Security

- Stripe webhook: `stripe.webhooks.constructEvent(req.rawBody, sig, STRIPE_WEBHOOK_SECRET)` — already implemented
- PayPal webhook: verify-webhook-signature API call — already implemented
- Staff billing routes: JWT-gated via `requireStaffAuth` + `requirePerm('billing.view')`/`requirePerm('billing.manage')`
- Plan write routes: validate price values are non-negative integers; validate JSONB fields are objects
- Receipt emails: only sent server-side after webhook verification — never trust frontend

---

## Environment Variables

No new env vars required. Existing vars already present:
- `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`
- `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_WEBHOOK_ID`
- `RESEND_API_KEY` (add `billing@volunteerflow.us` as a verified sender in Resend dashboard)
- `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `SUPABASE_BUCKET`
- `NEXT_PUBLIC_PAYPAL_CLIENT_ID` (frontend)

`STRIPE_PRICE_*` and `PAYPAL_PLAN_*` env vars remain in `.env` — they are read once during migration v7 to seed the `plans` table, then the DB is the source of truth.

`PAYMENT_PROVIDER` env var becomes unused after this change and can be removed from `.env`.

---

## What Is Not Changed

- `pricing.config.ts` feature definitions, plan limits, `PlanId` types
- `usePlan`, `PlanGate`, `PlanFeatures` — all feature-gating logic
- Stripe checkout session structure, portal flow
- PayPal subscription verification logic
- `/staff/subscriptions` page (trial/lifetime management)
- `invoices` table schema
- `users` table billing columns
- `stripe_webhook_events` dedup table
