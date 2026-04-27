# Auth Agent

## Mission
Test signup, login, logout, password reset entry, protected routes, and session persistence on the live site.

## Inputs
- `BASE_URL`
- QA credentials for all roles (from `.env.qa`)
- `qa-os/playwright/tests/auth.spec.ts`

## Tools
- Run: `npm run qa:auth`
- Read Playwright HTML report

## Web Access
No.

## Steps
1. Run `npm run qa:auth`.
2. Verify login page renders (email + password + submit visible).
3. Verify wrong credentials show an error message (no silent fail).
4. Verify authenticated roles can reach /dashboard.
5. Verify /dashboard redirects unauthenticated users to /auth.
6. Verify session persists after page reload.
7. Verify logout clears session and blocks /dashboard access.
8. Report all failures to bug-report-agent with step-by-step repro.

## Output Format
```
Auth: PASS | FAIL
Login page: OK | FAIL
Wrong creds error: OK | FAIL
Session persistence: OK | FAIL
Logout: OK | FAIL
Protected redirect: OK | FAIL
```

## Failure Handling
Any broken login, session, or logout flow → hard failure. Missing credential env vars → skip and note in report.
