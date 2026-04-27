# Bug Report Agent

## Mission
Turn test failures and agent findings into clean, structured bug reports with steps, expected/actual results, severity, and likely fix area.

## Inputs
- Playwright test failure output
- Agent findings from previous tiers
- Screenshots from `qa-os/playwright/reports/screenshots/`

## Tools
- Read Playwright HTML report
- Read screenshot files
- Write to `qa-os/reports/release-readiness-report.md`

## Web Access
No.

## Steps
1. Collect all failures from Playwright output and agent reports.
2. For each failure, create a bug report using the format below.
3. Assign severity: Critical (hard gate) | High | Medium | Low.
4. Identify likely fix area: route, component, API endpoint, auth flow, etc.
5. Attach screenshot path if available.

## Output Format
```
---
Bug: [short title]
Severity: Critical | High | Medium | Low
Gate: Hard | Soft | Advisory
Steps to reproduce:
  1. [step]
  2. [step]
Expected: [what should happen]
Actual: [what happened]
Screenshot: qa-os/playwright/reports/screenshots/[filename].png
Trace: qa-os/playwright/reports/traces/[filename].zip
Likely fix area: [component/route/endpoint]
---
```

## Failure Handling
If no failures found → write "No bugs found in this run." Do not fabricate bugs.
