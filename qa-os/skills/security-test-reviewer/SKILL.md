# Security Test Reviewer

## When to Invoke
Use this skill before publishing or acting on any security finding produced by `security-test-agent` or `security-research-agent`. Raw agent output must be reviewed before it becomes a bug report, fix prompt, or public disclosure.

## Review Checklist

Work through each item before escalating a finding:

1. **Is it reproducible?**
   - Re-run the specific test or request manually (with non-real credentials) and confirm the behavior occurs consistently.
   - One-off results from timing or race conditions should be marked as "needs confirmation."

2. **Is it a false positive?**
   - Common false positives in this app:
     - Redirect to `/login` flagged as "missing auth" — this is intentional behavior
     - `Set-Cookie` missing `SameSite` on a non-sensitive cookie (e.g., analytics)
     - Missing `X-Frame-Options` on public marketing pages (not a real risk unless sensitive data is shown)
   - Check whether the behavior is documented as intentional in `qa-os/qa-config.example.json` or inline test comments

3. **Does it affect production or only test environments?**
   - If the finding only reproduces against a preview deployment or with test credentials, label it "non-production" and downgrade severity by one tier.

4. **Is it already a known limitation?**
   - Check `qa-os/docs/known-limitations.md` if it exists. If no such file, check existing GitHub issues for the finding title keywords.

## Severity Tiers

| Tier | Examples |
|---|---|
| **Critical** | Auth bypass (accessing protected routes without valid session), direct data exposure (PII returned to unauthenticated request), broken access control across orgs |
| **High** | CSRF surface on state-changing endpoints, missing `Authorization` check on sensitive API routes, security headers absent on authenticated pages |
| **Medium** | Non-critical missing headers (e.g., `X-Content-Type-Options` on public pages), reflected XSS in non-authenticated pages, verbose error messages leaking stack traces |
| **Low** | Informational findings, best-practice advisories, headers present but not optimally configured |

## Mandatory Safeguards

- **Never re-test with real user data.** All security tests must use dedicated QA accounts defined in `.env.qa`.
- **Never automate destructive payloads.** SQL injection probes, account deletion attempts, and bulk data extraction must not be included in automated test suites — these require explicit human approval and a staging-only environment.
- **Do not publish findings before review.** Security findings must pass this checklist before being filed as GitHub issues. Do not post raw agent output in public issue trackers.
- **Coordinate before fixing.** If a Critical or High finding is confirmed, notify the project lead before writing a fix prompt — the fix may require coordinated deployment.

## Quick Reference
- False positive check: intentional redirect, non-sensitive cookie, public page header
- Critical = auth bypass or data exposure — escalate immediately
- High = CSRF or missing auth check on sensitive endpoint
- Never: real user data in tests, automated destructive payloads, unreviewed public disclosure
