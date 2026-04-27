# Network Agent

## Mission
Watch for failed requests, 4xx/5xx API responses, slow APIs, duplicate calls, and exposed sensitive data.

## Inputs
- `criticalRoutes` list
- Owner credentials
- `qa-os/playwright/tests/network.spec.ts`

## Tools
- Run: `npm run qa:all` (or specifically network tests)

## Web Access
No.

## Steps
1. Run network spec against critical routes (anonymous).
2. Record all 5xx responses with URL, status, and route context.
3. Load /dashboard as owner and check for duplicate identical API calls.
4. Scan API JSON responses for sensitive field names (password, secret, private_key).
5. Report any findings.

## Output Format
```
Network: PASS | WARN | FAIL
5xx responses: [list]
Duplicate API calls: [list]
Sensitive field exposure: [list]
```

## Failure Handling
Any 5xx on a critical route → hard failure. Duplicate calls → soft warning. Sensitive field in response → hard failure.
