# Runbook: Billing Service 503 During DB Outage

## What happens

When the database is unavailable, `requireActiveSubscription` and `requirePlan` in
`backend/src/middleware.js` fail closed: they return HTTP 503 with a
`Retry-After: <BILLING_RETRY_AFTER_SECONDS>` header (default 30 s) rather than
granting access. This is intentional — a DB error on a billing check must never
silently allow access.

## Who is affected

| Account type | Behaviour during DB outage |
|---|---|
| Active subscriber (any plan) | 503 — blocked until DB recovers |
| Trial still active | 503 — blocked until DB recovers |
| Trial expired, no subscription | 503 — blocked until DB recovers (was 402 normally) |
| **Legacy / admin** (no `trial_end_date`) | 503 — **blocked** until DB recovers |
| Volunteer portal users | Unaffected — exempt from this middleware |

> **Important for support:** Legacy and admin accounts that were provisioned without
> a `trial_end_date` (pre-billing era) are now blocked during DB outages. This is a
> deliberate security trade-off introduced in April 2026. The resolution is always
> **DB recovery**, not a rollback. Do not roll back this behaviour.

## API key access

API keys are subject to the same subscription check as browser sessions. An org with
an expired trial cannot bypass the gate via API key. This was a gap prior to April 2026.

## Symptoms

- All authenticated admin requests return `{ "success": false, "error": "Billing service temporarily unavailable. Please try again in a moment." }` with HTTP 503.
- Frontend shows a toast: *"Billing service temporarily unavailable. Please try again in a moment."*
- Backend logs show structured entries like:
  ```json
  {"ts":"...","level":"error","msg":"requireActiveSubscription DB error — blocking request","userId":"...","orgId":"...","err":"..."}
  ```

## Resolution steps

1. Confirm the DB is the root cause: check your database host's status page and connection pool metrics.
2. Restore the DB connection.
3. Once the DB is healthy, requests resume normally — no redeploy needed.
4. If the outage lasted > `BILLING_RETRY_AFTER_SECONDS` (default 30 s), clients will have already retried. No manual cache-busting required.

## Tuning `Retry-After`

Set `BILLING_RETRY_AFTER_SECONDS` in the backend environment to override the default
of `30`. A higher value (e.g. `60`) reduces thundering-herd risk on DB recovery at
the cost of a longer wait for users. Change takes effect on next process restart.
