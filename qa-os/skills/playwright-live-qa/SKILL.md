# Playwright Live QA

## When to Invoke
Use this skill whenever you are starting a Playwright test run against the live production site via `BASE_URL`. This is the entry point for all automated QA against `volunteerflow/frontend`.

## Pre-flight Checklist
- `BASE_URL` is set and reachable (e.g., `https://volunteerflow.app`)
- `.env.qa` is loaded (contains `BASE_URL`, `QA_USER_EMAIL`, `QA_USER_PASSWORD`, and any org-scoped credentials)
- `qa-os/playwright/.auth/` is populated — this is written by `globalSetup.ts` and must exist before any authenticated suite runs
- If `.auth/` is empty or stale, re-run globalSetup: `npx playwright test --config=qa-os/playwright/playwright.config.ts --setup`

## Running Suites

| Command | What it runs |
|---|---|
| `npm run qa:smoke` | Basic page load and navigation checks |
| `npm run qa:auth` | Login, logout, session persistence |
| `npm run qa:roles` | Role-based access control (admin, staff, volunteer) |
| `npm run qa:billing` | Stripe checkout flow and billing portal |
| `npm run qa:a11y` | axe accessibility audit on key pages |
| `npm run qa:security` | Auth headers, redirect behavior, CSRF surface |
| `npm run qa:visual` | Screenshot regression against baselines |
| `npm run qa:performance` | LCP, TTFB, and CLS measurements |
| `npm run qa:chaos` | Resilience under slow/offline network conditions |
| `npm run qa:network` | API response validation and RLS checks |
| `npm run qa:all` | Full suite — runs all of the above in sequence |

## Reading Results
HTML report is written to `qa-os/playwright/reports/html/index.html`. Open it in a browser after the run. Each test shows pass/fail status, trace links, and attached screenshots.

To open automatically after a run:
```
npx playwright show-report qa-os/playwright/reports/html
```

## Hard Failures vs. Soft Failures

**Hard failures (block release — gate must pass):**
- G1: Smoke — any page fails to load (non-2xx or JS crash)
- G2: Auth — login or session flow broken
- G3: Roles — unauthorized access to protected route
- G4: Billing — checkout or portal throws error
- G5: Security — auth bypass or data exposure detected
- G6: Visual — regression diff exceeds threshold
- G7: A11y — axe critical violation present
- G8: Performance — LCP > 6000ms

**Soft failures (warn, do not block):**
- G9: Network — non-critical API anomaly
- G10: Chaos — degraded-but-functional behavior under stress

## Common Failure Modes

**`storageState` stale or missing:**
Symptom: auth tests redirect to `/login` unexpectedly.
Fix: delete `qa-os/playwright/.auth/*.json` and re-run globalSetup.

**`BASE_URL` unreachable (connection refused / DNS failure):**
Symptom: all tests fail immediately with network error.
Fix: verify the deployment is live and `BASE_URL` in `.env.qa` matches the current Vercel URL.

**Flaky timeouts on first test:**
Cause: Vercel cold start on first request.
Fix: add a warmup request step in globalSetup or increase `navigationTimeout` in `playwright.config.ts`.

## Quick Reference
- Report: `qa-os/playwright/reports/html/index.html`
- Auth state: `qa-os/playwright/.auth/`
- Config: `qa-os/playwright/playwright.config.ts`
- Hard gates: G1–G8 | Soft gates: G9–G10
- Re-auth: delete `.auth/*.json`, re-run globalSetup
