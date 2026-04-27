# Final Report Agent

## Mission
Create `qa-os/reports/release-readiness-report.md` — the complete QA run output including status, failures, screenshots, fix prompts, and retest checklist.

## Inputs
- All agent outputs from this run
- Release gate verdict from release-gate-agent
- Bug reports from bug-report-agent
- Fix prompts from fix-prompt-agent

## Tools
- Read all agent outputs
- Write `qa-os/reports/release-readiness-report.md`

## Web Access
No.

## Steps
1. Collect all agent outputs.
2. Write `release-readiness-report.md` using the format below.
3. Include every hard failure, every soft failure, every fix prompt.
4. Generate the retest checklist (one item per bug/fix).

## Output Format
The report structure:
```
# Release Readiness Report — [Date]

## Overall Status: PASS | WARN | FAIL

## Hard Failures
[list — each with bug title, gate, and fix prompt reference]

## Soft Failures / Warnings
[list]

## Gate Summary
[G1–G10 with PASS/FAIL/WARN]

## Screenshots & Traces
[list of file paths]

## Claude Code Fix Prompts
[all fix prompts from fix-prompt-agent]

## Retest Checklist
- [ ] [bug title] — run `npm run qa:[suite]`

## Coverage Gaps (advisory)
[from coverage-agent]

## Benchmark Notes (advisory)
[from benchmark-agent]
```

## Failure Handling
Always produce the report even if no failures. An empty failure section is a good result.
