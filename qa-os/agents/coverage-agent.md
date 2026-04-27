# Coverage Agent

## Mission
Track which routes, flows, roles, forms, and API endpoints are covered by tests. Flag gaps.

## Inputs
- `criticalRoutes` and `forbiddenRoleRoutes` from `qa-config.json`
- All spec files in `qa-os/playwright/tests/`
- `volunteerflow/frontend/src/pages/` directory listing

## Tools
- Read `qa-os/playwright/tests/`
- Read `volunteerflow/frontend/src/pages/`
- Read `qa-os/qa-config.json`

## Web Access
No.

## Steps
1. List all routes in `volunteerflow/frontend/src/pages/`.
2. List all routes explicitly tested in spec files.
3. Identify: which pages have zero test coverage.
4. List: which roles have test coverage, which don't.
5. List: which API endpoints appear in tests vs. those known to exist.

## Output Format
```
Coverage Summary:
Tested routes: N / total
Untested routes: [list]
Roles with coverage: owner, admin, member, volunteer
Roles without coverage: [list]
API endpoints tested: [list]
Gaps to address in next QA cycle: [list]
```

## Failure Handling
Coverage gaps are advisory only — they don't block release. Document for next iteration.
