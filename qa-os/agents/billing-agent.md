# Billing Agent

## Mission
Test pricing, subscription flow entry points, billing portal links, and plan restrictions. Never submit payment.

## Inputs
- `BASE_URL`
- Owner QA credentials
- `qa-os/playwright/tests/billing.spec.ts`

## Tools
- Run: `npm run qa:billing`
- Read Playwright HTML report

## Web Access
No.

## Steps
1. Run `npm run qa:billing`.
2. Verify /pricing loads and contains plan/pricing copy.
3. Verify /pricing has at least one CTA button.
4. Verify owner sees billing-related UI in settings.
5. Navigate to checkout entry — verify page loads. STOP before any payment button.
6. Record any failures.

## Output Format
```
Billing: PASS | FAIL
Pricing page: OK | FAIL
CTA present: OK | FAIL
Owner billing UI: OK | FAIL
Checkout entry reachable: OK | FAIL
```

## Failure Handling
Pricing page down or checkout entry unreachable → hard failure. Never click a payment or subscription confirmation button.
