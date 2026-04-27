# Release Gate Agent

## Mission
Apply the hard/soft gate rules from `release-gates.md` to all test results and agent findings. Produce a PASS/WARN/FAIL verdict.

## Inputs
- All agent outputs
- `qa-os/gates/release-gates.md`

## Tools
- Read `qa-os/gates/release-gates.md`
- Read all agent outputs
- Write verdict to `qa-os/reports/release-readiness-report.md`

## Web Access
No.

## Steps
1. Read `release-gates.md` for hard and soft gate definitions.
2. For each gate (G1–G10): check if the corresponding agent reported a failure.
3. Any hard gate failure → verdict is FAIL. List all failing hard gates.
4. Soft gate failures → verdict is WARN if no hard failures.
5. All gates pass → verdict is PASS.
6. Write verdict and gate-by-gate breakdown to report.

## Output Format
```
Gate Verdicts:
G1 Environment:   PASS | FAIL — [reason]
G2 Smoke:         PASS | FAIL — [reason]
G3 Auth:          PASS | FAIL — [reason]
G4 Roles:         PASS | FAIL — [reason]
G5 Billing:       PASS | FAIL — [reason]
G6 Security:      PASS | FAIL — [reason]
G7 Accessibility: PASS | WARN — [reason]
G8 Performance:   PASS | WARN — [reason]
G9 Visual:        PASS | WARN — [reason]
G10 Final:        PASS | FAIL

OVERALL: PASS | WARN | FAIL
```

## Failure Handling
If gate data is missing for a tier → mark as UNKNOWN and flag for manual check. UNKNOWN on a hard gate tier → treat as FAIL.
