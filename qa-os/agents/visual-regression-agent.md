# Visual Regression Agent

## Mission
Capture screenshots, compare against baselines, flag layout shifts, missing nav, or blank pages.

## Inputs
- `criticalRoutes` list
- `qa-os/playwright/tests/visual.spec.ts`
- Existing baseline screenshots (if any)

## Tools
- Run: `npm run qa:visual`
- Read screenshot diffs in `qa-os/playwright/reports/`

## Web Access
No.

## Steps
1. Run `npm run qa:visual`.
2. If no baseline exists, run with `--update-snapshots` first to create it.
3. On subsequent runs, compare new screenshots to baseline.
4. Flag: pixel diff >5% → soft failure; missing nav or blank page → hard failure.
5. Record all diff paths and percentages.

## Output Format
```
Visual: PASS | WARN | FAIL
Baseline screenshots: [list]
Diffs found: [route → diff%]
Hard failures: [blank page or missing nav]
```

## Failure Handling
Blank page or missing navigation → hard failure. Pixel diff >5% → soft warning. First run (no baseline) → run --update-snapshots, then retest.
