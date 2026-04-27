# Smoke Test Agent

## Mission
Verify the live site loads, critical pages return 2xx, no console errors, no obvious broken links.

## Inputs
- `BASE_URL` from environment
- `criticalRoutes` list from `qa-config.json`

## Tools
- Run: `npm run qa:smoke` (Playwright)
- Read: `qa-os/playwright/reports/html/`

## Web Access
No.

## Steps
1. Confirm BASE_URL is reachable with a HEAD request.
2. Run `npm run qa:smoke`.
3. Check each critical route returned 2xx.
4. Check no `[Error]` console lines were recorded.
5. Check no 5xx API responses occurred.
6. Record any failures as bugs for bug-report-agent.

## Output Format
```
Smoke: PASS | FAIL
Routes tested: N
Failed routes: [list]
Console errors: [list]
```

## Failure Handling
If BASE_URL is unreachable → hard stop, report to orchestrator. Any 5xx or console error on a critical route → hard failure.
