# Guided Event Launch — Tier Differentiation Design

**Date:** 2026-04-14
**Status:** Approved
**Feature:** Per-plan tier differentiation for the Guided Event Launch add-on

---

## Overview

The Guided Event Launch add-on ($149, one-time) now delivers a different level of service depending on the purchasing org's plan tier. The price is the same across all tiers. Differentiation is in scheduling priority, session length, and post-session follow-up tracking.

| Tier | Positioning | Session | Scheduling | Follow-up |
|------|-------------|---------|------------|-----------|
| Launch | "Great for getting help when you need it" | 30–60 min | Standard queue | No |
| Flow | "Faster help with better event optimization" | 30–60 min | Priority | No |
| Impact | "Hands-on expert support for high-impact events" | 60 min | Top priority | Yes (tracked) |

---

## Data Model

### Migration: add `plan_tier` to `event_addon_purchases`

```sql
ALTER TABLE event_addon_purchases
  ADD COLUMN IF NOT EXISTS plan_tier TEXT NOT NULL DEFAULT 'launch';
```

`plan_tier` is snapshotted from `users.plan` at checkout initiation. It reflects what tier was active at purchase time — not the org's current tier if they later upgrade or downgrade.

---

## Workflow Statuses

The existing status sequence is extended with two optional follow-up states for Impact purchases:

```
purchased → intake_submitted → scheduling_requested → scheduled → completed
                                                                 ↘ canceled

completed → follow_up_scheduled → follow_up_completed   (Impact only)
```

`follow_up_scheduled` and `follow_up_completed` are valid status values for all purchases at the backend level. The staff UI restricts them to Impact-tier purchases in the status dropdown.

---

## Backend

### `backend/src/config/addons.js`

No price change. Add the two new statuses as a documented constant:

```js
const VALID_ADDON_STATUSES = [
  'purchased', 'intake_submitted', 'scheduling_requested',
  'scheduled', 'completed', 'canceled',
  'follow_up_scheduled', 'follow_up_completed',
];
module.exports = { ADDON_PRICES, VALID_ADDON_STATUSES };
```

### `backend/src/routes/event-addons.js`

**`VALID_STATUSES` array** — append `'follow_up_scheduled'` and `'follow_up_completed'`.

**Stripe checkout (`POST /stripe/checkout`)** — the existing `users` query already fetches `stripe_customer_id` and `email`. Add `plan` to that select:

```sql
SELECT stripe_customer_id, email, plan FROM users WHERE id = $1
```

Write `plan_tier` on the INSERT and the reset-to-pending UPDATE:

```sql
-- INSERT
INSERT INTO event_addon_purchases
  (id, org_id, event_id, addon_type, addon_name, price_cents, currency,
   purchased_by_user_id, payment_status, status, plan_tier, created_at, updated_at)
VALUES ($1,$2,$3,'guided_event_launch',$4,$5,$6,$7,'pending','purchased',$8,NOW(),NOW())
-- $8 = user.plan || 'launch'

-- Reset-to-pending UPDATE
UPDATE event_addon_purchases
  SET payment_status = 'pending', plan_tier = $1, updated_at = NOW()
WHERE id = $2
-- $1 = user.plan || 'launch'
```

**PayPal create-order (`POST /paypal/create-order`)** — add a `users` query (same as Stripe) to fetch `plan` and write `plan_tier` on INSERT and reset UPDATE identically.

No other route changes needed.

### `backend/src/staff/orgs.js`

No changes — `PATCH .../status` accepts any value; it already passes through to the DB. The two new statuses are automatically accepted once `VALID_STATUSES` is updated in the route module.

The staff GET (`/:orgId/addons`) already returns `p.*`, so `plan_tier` is included in the response automatically.

---

## Frontend

### `frontend/src/lib/addons.config.ts`

Add `ADDON_TIER_CONFIGS` alongside the existing `ADDON_CONFIGS`:

```ts
export const ADDON_TIER_CONFIGS = {
  launch: {
    tagline: 'Great for getting help when you need it',
    sessionLength: '30–60 min guided session',
    bullets: [
      'Standard booking queue',
      'Normal response time',
      'Personalized session with a VolunteerFlow expert',
    ],
    followUp: false,
  },
  flow: {
    tagline: 'Faster help with better event optimization',
    sessionLength: '30–60 min guided session',
    bullets: [
      'Priority scheduling',
      'Faster turnaround',
      'Light optimization guidance',
    ],
    followUp: false,
  },
  impact: {
    tagline: 'Hands-on expert support for high-impact events',
    sessionLength: '60 min session',
    bullets: [
      'Top priority scheduling',
      'Fastest turnaround',
      'Deeper strategy discussion',
      'Optional follow-up guidance',
    ],
    followUp: true,
  },
} as const;

export type PlanTier = keyof typeof ADDON_TIER_CONFIGS;
```

`ADDON_CONFIGS.guided_event_launch` (price, name, currency) is unchanged.

---

### `frontend/src/components/events/GuidedEventLaunchCard.tsx`

**Props** — unchanged (`eventId`, `userCanManage`). Plan is read internally.

**Sales card (not-purchased state)**

Read `usePlan().currentPlan` and look up `ADDON_TIER_CONFIGS[currentPlan]`. Render the tier's `tagline`, `bullets`, and `sessionLength` in place of the current static copy. Price ($149) remains hardcoded from `ADDON_CONFIGS`.

**`AddonPurchase` type** — add `planTier: 'launch' | 'flow' | 'impact'`.

**Post-purchase workflow states for `planTier === 'impact'`**

After `completed`, render follow-up state blocks:

| Status | Copy |
|--------|------|
| `completed` (Impact, `purchase.planTier === 'impact'`) | "Your session is done. Your expert may reach out with optional follow-up guidance." |
| `follow_up_scheduled` | "Follow-up session scheduled — check your calendar." |
| `follow_up_completed` | "Follow-up complete. Your expert support is finished." |

Non-Impact purchases: `completed` remains the terminal success state with existing copy.

**`STATUS_CONFIG`** — add entries for `follow_up_scheduled` and `follow_up_completed`:

```ts
follow_up_scheduled: { label: 'Follow-up Scheduled', color: 'text-primary-700 dark:text-primary-300', bg: 'bg-primary-50 dark:bg-primary-900/30' },
follow_up_completed: { label: 'Follow-up Complete',  color: 'text-success-700 dark:text-success-300', bg: 'bg-success-50 dark:bg-success-900/30' },
```

---

### `frontend/src/pages/staff/orgs/[id].tsx` — `AddonsTab`

**Plan tier badge** — each row shows a tier badge next to the status badge:

```ts
const PLAN_TIER_COLORS: Record<string, string> = {
  launch: 'bg-gray-700 text-gray-300',
  flow:   'bg-blue-900 text-blue-200',
  impact: 'bg-purple-900 text-purple-200',
};
```

**Status dropdown** — for `addon.planTier === 'impact'`, append `follow_up_scheduled` and `follow_up_completed` to the options list. For Launch/Flow rows, omit them entirely.

**`AddonPurchaseRow` interface** — add `planTier: string`.

---

## Files Changed

| File | Change |
|------|--------|
| `backend/src/config/addons.js` | Export `VALID_ADDON_STATUSES` with two new statuses |
| `backend/src/routes/event-addons.js` | Extend `VALID_STATUSES`; capture `plan_tier` in Stripe + PayPal purchase creation |
| `frontend/src/lib/addons.config.ts` | Add `ADDON_TIER_CONFIGS` and `PlanTier` type |
| `frontend/src/components/events/GuidedEventLaunchCard.tsx` | Tier-specific sales copy; follow-up states for Impact |
| `frontend/src/pages/staff/orgs/[id].tsx` | Plan tier badge; follow-up statuses in dropdown for Impact |

No DB migration file needed beyond the single `ALTER TABLE` statement (applied via `initDb` like all other schema changes).

---

## Assumptions

1. `users.plan` is always one of `'launch' | 'flow' | 'impact'`. The backend defaults `plan_tier` to `'launch'` if the value is missing or unrecognised.
2. The staff status dropdown restricts `follow_up_scheduled`/`follow_up_completed` to Impact purchases at the UI level only — no server-side enforcement (acceptable given staff are internal users).
3. A `plan_tier` snapshot on the purchase row is sufficient — no need to re-check the org's current plan after purchase.
