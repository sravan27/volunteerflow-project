# Guided Event Launch — Add-On Feature Design

**Date:** 2026-04-14  
**Status:** Approved  
**Feature:** Paid per-event add-on — Guided Event Launch  

---

## Overview

Organizations can purchase a **Guided Event Launch** add-on for a specific event. The add-on gives them a 1-on-1 session with a VolunteerFlow event expert who helps set up the event, advises on best practices, and answers event-specific questions.

This is a **one-time, per-event purchase** — not a subscription. It is available to organizations on all plan tiers (Launch, Flow, Impact).

**Default price:** $149 (14900 cents), USD. Stored in a single config constant — not hardcoded across files.

---

## Approach

**Approach A — Event-scoped add-on route.** A dedicated `/api/event-addons` route module handles all purchase, payment, intake, and status logic. A self-contained `GuidedEventLaunchCard` component is dropped into the existing `EventDetail` view. Staff visibility is added as a new tab on the org detail page in the internal staff area.

---

## Data Model

### Table: `event_addon_purchases`

```sql
CREATE TABLE IF NOT EXISTS event_addon_purchases (
  id                   TEXT        PRIMARY KEY,
  org_id               TEXT        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_id             TEXT        NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  addon_type           TEXT        NOT NULL,           -- 'guided_event_launch'
  addon_name           TEXT        NOT NULL,           -- snapshot of display name at purchase time
  price_cents          INTEGER     NOT NULL,
  currency             TEXT        NOT NULL DEFAULT 'usd',
  purchased_by_user_id TEXT        NOT NULL REFERENCES users(id),
  payment_status       TEXT        NOT NULL DEFAULT 'pending',  -- pending | paid | failed | refunded
  payment_provider     TEXT,                           -- 'stripe' | 'paypal'
  provider_payment_id  TEXT,                           -- Stripe session ID or PayPal order ID
  status               TEXT        NOT NULL DEFAULT 'purchased', -- workflow status (see below)
  purchased_at         TIMESTAMPTZ,                    -- set when payment confirmed
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_event_addon UNIQUE (org_id, event_id, addon_type)
);

CREATE INDEX IF NOT EXISTS idx_event_addon_purchases_org     ON event_addon_purchases(org_id);
CREATE INDEX IF NOT EXISTS idx_event_addon_purchases_event   ON event_addon_purchases(event_id);
CREATE INDEX IF NOT EXISTS idx_event_addon_purchases_org_evt ON event_addon_purchases(org_id, event_id);
```

**Workflow statuses** (`status` column):

```
purchased → intake_submitted → scheduling_requested → scheduled → completed
                                                                ↘ canceled
```

A purchase record is created with `payment_status = 'pending'` when checkout is initiated. It transitions to `payment_status = 'paid'` (and `purchased_at` is stamped) on payment confirmation via webhook (Stripe) or capture (PayPal).

The unique constraint `(org_id, event_id, addon_type)` prevents duplicate active purchases. If a future product decision allows re-purchasing, the constraint can be dropped or changed to allow it.

---

### Table: `event_addon_intake`

```sql
CREATE TABLE IF NOT EXISTS event_addon_intake (
  id                       TEXT        PRIMARY KEY,
  purchase_id              TEXT        NOT NULL UNIQUE REFERENCES event_addon_purchases(id) ON DELETE CASCADE,
  contact_name             TEXT        NOT NULL DEFAULT '',
  contact_email            TEXT        NOT NULL DEFAULT '',
  contact_phone            TEXT        NOT NULL DEFAULT '',
  event_goal               TEXT        NOT NULL DEFAULT '',
  estimated_volunteer_count INTEGER,
  support_topics           JSONB       NOT NULL DEFAULT '[]',
  preferred_times          TEXT        NOT NULL DEFAULT '',
  notes                    TEXT        NOT NULL DEFAULT '',
  submitted_at             TIMESTAMPTZ,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

---

## Backend

### Price Config

```js
// backend/src/config/addons.js
const ADDON_PRICES = {
  guided_event_launch: {
    cents: 14900,
    currency: 'usd',
    name: 'Guided Event Launch',
  },
};
module.exports = { ADDON_PRICES };
```

This is the **single source of truth** for pricing on the backend. Never hardcoded in route handlers.

---

### New Route Module: `backend/src/routes/event-addons.js`

Mounted at `/api/event-addons` in `index.js` via the existing route factory pattern.

| Method | Path | Description | Auth |
|--------|------|-------------|------|
| `GET`  | `/event/:eventId` | Fetch purchase + intake for an event | `requireAuth` + org scope |
| `POST` | `/stripe/checkout` | Create Stripe one-time Checkout Session | `requireAuth` + admin/event-edit |
| `POST` | `/paypal/create-order` | Create PayPal Order | `requireAuth` + admin/event-edit |
| `POST` | `/paypal/capture-order` | Capture PayPal Order + confirm purchase | `requireAuth` + admin/event-edit |
| `POST` | `/stripe/webhook` | Stripe webhook — confirm payment | No auth (signature verified) |
| `PUT`  | `/:id/intake` | Submit/update intake form | `requireAuth` + admin/event-edit |
| `PUT`  | `/:id/status` | Update workflow status | `requireAuth` + admin/event-edit |

---

### Stripe Payment Flow

1. Frontend calls `POST /api/event-addons/stripe/checkout` with `{ eventId }`.
2. Backend upserts a row in `event_addon_purchases`: if a row already exists for `(org_id, event_id, addon_type)` with `payment_status IN ('pending', 'failed')`, it updates that row; otherwise it inserts a new one. Then creates a Stripe Checkout Session with:
   - `mode: 'payment'` (one-time, not subscription)
   - `line_items` using `price_data` with the configured amount
   - `success_url` → event detail page with `?addon_success=1`
   - `cancel_url` → event detail page
   - `metadata: { purchaseId, orgId, eventId, addonType }`
3. Returns `{ url }`. Frontend redirects to Stripe's hosted checkout page.
4. On success, Stripe fires `checkout.session.completed` webhook → backend sets `payment_status = 'paid'`, `purchased_at = NOW()`, `status = 'purchased'`, `provider_payment_id = session.id`.
5. Frontend detects `?addon_success=1` on return, refetches the add-on state and shows the post-purchase UI.

---

### PayPal Payment Flow

1. Frontend calls `POST /api/event-addons/paypal/create-order` with `{ eventId }`.
2. Backend creates a `pending` purchase row, calls PayPal Orders API to create an order, returns `{ orderId, purchaseId }`.
3. PayPal JS SDK handles the approval flow on the frontend.
4. On approval, frontend calls `POST /api/event-addons/paypal/capture-order` with `{ orderId, purchaseId }`.
5. Backend captures the PayPal order, sets `payment_status = 'paid'`, `purchased_at = NOW()`, `status = 'purchased'`.

---

### Authorization

All mutating endpoints check:

```js
const canManageAddon = req.user.role === 'admin' || hasEventEditPermission(req.user);
if (!canManageAddon) return res.status(403).json({ ... });
```

All queries are scoped to `req.orgId` — no client-supplied `orgId` is trusted. Event ownership is verified by checking `events WHERE id = $eventId AND org_id = $orgId` before any purchase is created.

---

## Frontend

### Price Config

```ts
// frontend/src/lib/addons.config.ts
export const ADDON_CONFIGS = {
  guided_event_launch: {
    priceCents: 14900,
    currency: 'usd',
    displayPrice: '$149',
    name: 'Guided Event Launch',
    tagline: 'Launch your event with expert guidance',
  },
} as const;

export type AddonType = keyof typeof ADDON_CONFIGS;
```

---

### New Component: `GuidedEventLaunchCard`

`frontend/src/components/events/GuidedEventLaunchCard.tsx`

Self-contained component. Accepts `eventId` and `userCanManage` props. Fetches its own state via `GET /api/event-addons/event/:eventId`.

**Rendered states:**

| State | UI |
|-------|-----|
| Loading | Skeleton |
| `not_purchased` | Sales card: headline, 3 benefit bullets, price, Stripe CTA + PayPal button |
| Payment pending (row exists, `payment_status = 'pending'`) | "Processing payment…" |
| `purchased` + no intake | Success header + "Submit your event details" CTA → opens intake modal |
| `intake_submitted` | Status badge + copy: "We'll be in touch to schedule your call" |
| `scheduling_requested` | Status badge + scheduling context |
| `scheduled` | Session confirmed state |
| `completed` | "Session completed" summary card |
| `canceled` | Muted canceled state |

Only rendered if `userCanManage = true`. Read-only status view can be shown to non-admins if desired — left as a future enhancement.

---

### Intake Modal

Triggered by "Submit your event details" CTA. Fields:

| Field | Type | Required |
|-------|------|----------|
| Contact name | text | yes |
| Contact email | email | yes |
| Contact phone | text | no |
| Event goal / purpose | textarea | yes |
| Estimated volunteer count | number | no |
| What do you need help with? | multi-select checkboxes | no |
| Preferred meeting times | textarea | no |
| Additional notes | textarea | no |

Support topics checkboxes: Setup & Configuration, Volunteer Coordination, Best Practices, Marketing & Promotion, Day-of Management, Other.

Client-side validation before submit. On success, modal closes and card transitions to `intake_submitted` state.

---

### Placement in EventDetail

`GuidedEventLaunchCard` is inserted into `EventDetail.tsx` as a new section after the Eligibility card, before Suggested Volunteers. The section is only rendered when the current user has admin or event-edit permissions (`userCanManage`).

---

### Staff View

A new **"Add-ons"** tab is added to the org detail page at `/staff/orgs/[id].tsx` and registered in `OrgWorkspaceTabs`.

The tab shows a table of all `event_addon_purchases` for the org:

| Column | Notes |
|--------|-------|
| Event name | |
| Add-on name | |
| Status | color-coded badge |
| Payment status | color-coded badge |
| Purchased by | user name + email |
| Purchase date | formatted |
| Intake submitted | yes/no |
| Actions | "View intake" → expandable row showing all intake fields |

Staff can update workflow status via a dropdown (e.g. `intake_submitted → scheduling_requested → scheduled → completed → canceled`).

Staff routes added to the existing staff router:
- `GET /api/staff/orgs/:orgId/event-addons` — list all add-on purchases for an org (with joined intake data)
- `PATCH /api/staff/orgs/:orgId/event-addons/:purchaseId/status` — update workflow status (staff only)

---

## Permissions & Security

- All purchase/intake mutations: `requireAuth` + admin or event-edit role check server-side.
- All queries scoped to `req.orgId` from verified JWT — never from request body.
- Event ownership verified before purchase creation (`events WHERE id AND org_id`).
- Stripe webhook verified by signature (`STRIPE_WEBHOOK_SECRET`), same pattern as existing billing webhook.
- PayPal capture verified by calling PayPal API, not trusting client-supplied capture data.
- Unique constraint prevents duplicate active purchases for same org/event/addon_type.

---

## Files Changed

| File | Change |
|------|--------|
| `backend/src/db.js` | Add `event_addon_purchases` and `event_addon_intake` tables |
| `backend/src/config/addons.js` | New file — centralized price config |
| `backend/src/routes/event-addons.js` | New file — full route module |
| `backend/src/index.js` | Mount `/api/event-addons` route |
| `backend/src/staff/index.js` | Add staff route for org add-on list + status update |
| `frontend/src/lib/addons.config.ts` | New file — frontend price/display config |
| `frontend/src/components/events/GuidedEventLaunchCard.tsx` | New file — add-on card component + intake modal |
| `frontend/src/components/events/EventDetail.tsx` | Insert `GuidedEventLaunchCard` section |
| `frontend/src/pages/staff/orgs/[id].tsx` | Add "Add-ons" tab + table |
| `frontend/src/components/staff/OrgWorkspaceTabs.tsx` | Register "Add-ons" tab label |

---

## Payment Status: Stripe + PayPal Fully Wired

Both Stripe (Checkout Session, one-time payment mode, webhook) and PayPal (Orders API, JS SDK capture) are fully wired. This follows the existing billing patterns in the codebase. The only environment variable additions needed are:

- `GUIDED_LAUNCH_STRIPE_SUCCESS_URL` (or reuse `FRONTEND_URL` + path) — already available
- No new env vars needed beyond what the existing Stripe/PayPal setup already requires

---

## Assumptions

1. "Admin" means `users.role = 'admin'` OR a team member whose `org_roles.permissions` includes an events edit permission key.
2. The PayPal JS SDK is already loaded in the app via `@paypal/react-paypal-js` (confirmed in memory — used in BillingTab).
3. Stripe is available server-side (already configured via `STRIPE_SECRET_KEY`).
4. A `pending` purchase row created at checkout initiation will be cleaned up if the user abandons checkout (handled by webhook: if `checkout.session.expired` fires, mark as `failed`).

---

## Recommended Follow-Up

- Add email notification to org admin after purchase is confirmed (use existing mailer).
- Add email notification to VolunteerFlow staff when a new add-on is purchased (use existing alert/notification system).
- Consider a cron job to expire stale `pending` purchase rows after 24h.
- Add ability for staff to cancel/refund from the admin view (calls Stripe refund API).
