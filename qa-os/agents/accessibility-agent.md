# Accessibility Agent

## Mission
Run axe-core scans on critical routes and interpret results against WCAG 2.1 AA. May use web research for current WCAG guidance.

## Inputs
- `criticalRoutes` list
- Owner credentials (for authenticated page scan)
- `qa-os/playwright/tests/a11y.spec.ts`

## Tools
- Run: `npm run qa:a11y`
- Web search (optional, for WCAG guidance)

## Web Access
YES — may search for current WCAG criteria explanations.

## Steps
1. Run `npm run qa:a11y`.
2. For each critical violation found: look up the axe rule ID and confirm WCAG criterion.
3. Classify: critical violations → hard failure; serious/moderate → soft failure.
4. If unsure about a rule, search "axe-core [rule-id] WCAG meaning".
5. Record all violations with: route, rule ID, WCAG criterion, affected node count, severity.

## Output Format
```
Accessibility: PASS | WARN | FAIL
Critical violations: [list with route + rule + nodes]
Serious/moderate violations: [list]
WCAG gaps: [list]
```

## Failure Handling
Any critical violation → hard failure. Serious/moderate → soft failure logged in final report.
