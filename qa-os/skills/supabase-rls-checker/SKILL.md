# Supabase RLS Checker

## When to Invoke
Use this skill when `network-agent` or `security-test-agent` flags a Supabase-backed API endpoint as a potential data isolation issue. Use it before filing any RLS-related bug report.

## What RLS Means
Row Level Security (RLS) is a Postgres feature that restricts which rows a user can read or write based on the authenticated session. In VolunteerFlow, every Supabase query must be:
1. **Authenticated** — the request must carry a valid Supabase JWT in the `Authorization: Bearer <token>` header
2. **Org-scoped** — the policy must ensure users can only access rows belonging to their own organization (`org_id` match)

If either condition is violated, data from one organization can leak to another user.

## Test Approach

Run each scenario against the flagged endpoint:

### Scenario 1 — Anonymous request
Make the API request with no `Authorization` header (or a clearly invalid token).
- Pass: `401 Unauthorized` or `403 Forbidden`, empty data array
- Fail: `200 OK` with any real data rows

### Scenario 2 — Org A member accessing Org A data
Authenticate as a valid member of Org A and request Org A resources.
- Pass: `200 OK` with correct, org-scoped data
- Fail: `403`, empty response, or data from other orgs mixed in

### Scenario 3 — Org A member attempting to access Org B data
Authenticate as a member of Org A and construct a request targeting Org B resources (e.g., change an `org_id` query param or request a known Org B resource ID).
- Pass: `403 Forbidden`, `404 Not Found`, or empty data
- Fail: `200 OK` with Org B data visible to Org A user

## Red Flags (automatic High/Critical finding)
- `200` response with data rows returned to an anonymous (unauthenticated) request
- Org A data rows visible in a response authenticated as Org B
- `Authorization` header is not sent on a request that returns user-scoped data (check network tab or Playwright `request.headers()`)
- Response includes `org_id` values that do not match the authenticated user's org

## Important Constraints
This is a **black-box check via HTTP only** — the QA OS has no direct database access. Do not attempt to query Supabase tables directly or use the Supabase service role key in tests. All checks are performed by inspecting HTTP request/response behavior.

## Quick Reference
- Anonymous 200 + data = Critical (RLS not enforced)
- Org A sees Org B data = Critical (cross-org data leak)
- Missing `Authorization` header on data request = High
- Tools: Playwright `request` fixture, `network-agent` HAR capture
