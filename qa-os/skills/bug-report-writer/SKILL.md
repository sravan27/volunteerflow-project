# Bug Report Writer

## When to Invoke
Use this skill after any test failure, before filing a GitHub issue or writing a fix prompt. A structured bug report ensures the right severity is assigned and gives developers everything they need to reproduce the issue.

## Required Fields

| Field | Description |
|---|---|
| **Title** | Short, factual summary — what broke and where |
| **Severity** | Critical / High / Medium / Low (see mapping below) |
| **Gate** | G1–G10 or N/A |
| **URL** | Full URL where the failure was observed |
| **Steps to Reproduce** | Numbered, minimal steps starting from a fresh session |
| **Expected** | What should have happened |
| **Actual** | What actually happened |
| **Evidence** | Path to screenshot and/or Playwright trace file |
| **Agent/Spec** | The agent name or spec file that caught the failure |

## Severity Mapping

| Severity | Criteria |
|---|---|
| **Critical** | Hard gate failure (G1–G8) — auth bypass, data exposure, page crash, LCP > 6000ms, axe critical violation |
| **High** | Soft gate failure (G9–G10) affecting real user experience — API returning wrong data, chaos scenario causes broken UI |
| **Medium** | Degraded experience that does not fail a gate — slow response, confusing error message, missing loading state |
| **Low** | Cosmetic or advisory — minor layout shift, non-critical console warning, informational security note |

## Example Bug Report

```markdown
## Bug Report

**Title:** Volunteer dashboard crashes on page load after login

**Severity:** Critical
**Gate:** G1 (Smoke)
**URL:** https://volunteerflow.app/dashboard

**Steps to Reproduce:**
1. Navigate to https://volunteerflow.app
2. Log in with a valid volunteer account
3. Observe the dashboard redirect

**Expected:** Dashboard loads and displays upcoming shifts

**Actual:** Page throws a React hydration error and shows a blank white screen

**Evidence:**
- Screenshot: qa-os/playwright/reports/screenshots/smoke-dashboard-crash.png
- Trace: qa-os/playwright/reports/traces/smoke-dashboard-crash.zip

**Agent/Spec:** smoke.spec.ts — "volunteer dashboard loads"
```

## Tips
- Keep Steps to Reproduce minimal — remove any step that does not affect the outcome
- Always include the trace file path for Critical and High bugs; it contains network requests and timeline
- If the failure is intermittent, note that in the title (e.g., "[Flaky]") and include the failure rate if known
- Reference the gate so triage knows immediately whether this blocks release

## Quick Reference
- Severity: Critical = hard gate | High = soft gate UX impact | Medium = degraded | Low = cosmetic
- Always attach: screenshot + trace for Critical/High
- Always include: Gate reference (G1–G10 or N/A)
