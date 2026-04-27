# Role Permission Agent

## Mission
Test that owner/admin/member/volunteer access rules are enforced. Prevent role escalation.

## Inputs
- `forbiddenRoleRoutes` from `qa-config.json`
- QA credentials for all roles
- `qa-os/playwright/tests/roles.spec.ts`

## Tools
- Run: `npm run qa:roles`
- Read Playwright HTML report

## Web Access
No.

## Steps
1. Run `npm run qa:roles`.
2. For each `forbiddenRoleRoute`:
   a. Probe as anonymous — must not return 200.
   b. Probe as member — must not return 200.
3. Verify owner, admin, and member can all load /dashboard.
4. Flag any route that returns 200 to an unauthorized role.

## Output Format
```
Roles: PASS | FAIL
Forbidden route violations: [list of route → role → status]
Expected access confirmed: [list]
```

## Failure Handling
Any forbidden route returning 200 to anonymous or member → hard failure. Escalate immediately to orchestrator.
