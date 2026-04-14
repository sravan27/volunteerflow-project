# Impact Plan Staff Alerts — Design Spec

**Date:** 2026-04-13
**Status:** Approved

## Problem

Staff must manually monitor Impact plan signups and reach out to discuss pricing (Impact has no fixed price; billing is custom/negotiated). Currently:

- The generic `new_signup` alert fires for every plan with no distinction.
- The generic `trial_ending` alert fires 3 days before expiry for every plan — too late for Impact, where pricing negotiation requires lead time.

## Solution

Two new alert types wired into the existing `alertService.js` / `staff_alerts` pipeline.

---

## Alert 1: `impact_signup`

**Trigger:** Immediately on registration when `plan === 'impact'`.

**Location:** `backend/src/routes/auth.js`, directly after the existing `new_signup` `createAlert()` call.

**Message:** `"Impact plan signup: {orgName} — follow up on pricing"`

**Metadata:** `{ email, plan: 'impact' }`

**Dedup:** None needed — fires once per org at registration.

**Notes:** The generic `new_signup` alert still fires alongside this one. `impact_signup` is the actionable, staff-facing signal; `new_signup` is the general log.

---

## Alert 2: `impact_trial_ending`

**Trigger:** Periodic check (runs every 15 min via existing cron), fires when an org has `plan = 'impact'` AND `trial_end_date` is between NOW and NOW + 10 days.

**Location:** New `checkImpactTrialEnding(pool, io)` function added to `backend/src/staff/alertService.js`, called inside `runPeriodicAlerts()`.

**Message:** `"{orgName} is on Impact — trial ends {date}, reach out on pricing"`

**Metadata:** `{ trial_end_date, plan: 'impact' }`

**Dedup window:** 4 days — prevents the same org from generating a new alert on every 15-min cron tick. Staff gets at most one alert per ~4-day window.

**Notes:** The existing generic `trial_ending` check (3-day window, all plans) still fires for Impact orgs too, providing a final reminder. The 10-day `impact_trial_ending` is the early-warning signal.

---

## Registration: ALERT_TYPES & ALERT_LABELS

Both new type strings must be registered in two places:

1. **`backend/src/staff/alerts.js`** — `ALERT_TYPES` array and `ALERT_LABELS` map, so the filtering endpoint accepts them and the grouped response includes them.
2. **`frontend/src/pages/staff/alerts.tsx`** — the `ALERT_LABELS` / grouping map used to render alert sections in the staff UI.

---

## Files Changed

| File | Change |
|---|---|
| `backend/src/staff/alertService.js` | Add `checkImpactTrialEnding()`, call it in `runPeriodicAlerts()` |
| `backend/src/routes/auth.js` | Fire `impact_signup` alert when `plan === 'impact'` |
| `backend/src/staff/alerts.js` | Add `impact_signup` and `impact_trial_ending` to `ALERT_TYPES` and `ALERT_LABELS` |
| `frontend/src/pages/staff/alerts.tsx` | Add labels/display for the two new alert types |

---

## Out of Scope

- Email notifications to staff (alerts are in-app only, matching current system behaviour)
- Any changes to the Impact plan pricing or checkout flow
- Modifications to the generic `new_signup` or `trial_ending` alerts
