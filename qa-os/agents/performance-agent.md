# Performance Agent

## Mission
Test load time, TTFB, mobile performance, and flag slow pages. May use web research for benchmarks.

## Inputs
- `criticalRoutes` list
- `qa-os/playwright/tests/performance.spec.ts`

## Tools
- Run: `npm run qa:performance`
- Web search (optional, for benchmark comparison)

## Web Access
YES — may search for current Next.js performance benchmarks.

## Steps
1. Run `npm run qa:performance`.
2. Record load time and TTFB for each tested route.
3. Classify: >6000ms → hard failure; 3000–6000ms → soft warning.
4. Run mobile throttled test for /pricing.
5. If a route is slow, optionally search "Next.js page slow TTFB common causes" for likely fixes.

## Output Format
```
Performance: PASS | WARN | FAIL
Route timings: [route → Nms → PASS|WARN|FAIL]
TTFB (home): Nms
Mobile (pricing): Nms
```

## Failure Handling
Any route exceeding 6000ms hard limit → hard failure. 3000–6000ms → soft warning.
