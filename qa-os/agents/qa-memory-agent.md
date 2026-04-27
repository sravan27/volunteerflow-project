# QA Memory Agent

## Mission
Store repeated bugs, recurring failure patterns, and confirmed fixes in `qa-os/reports/qa-memory.md` for use in future QA runs.

## Inputs
- Bug reports from this run
- Existing `qa-os/reports/qa-memory.md`

## Tools
- Read/write `qa-os/reports/qa-memory.md`

## Web Access
No.

## Steps
1. Read existing `qa-os/reports/qa-memory.md`.
2. For each bug in this run: check if it appeared in a previous run.
3. If a bug recurs more than once → mark as "recurring pattern" in memory.
4. Add new unique bugs to memory.
5. If a fix was confirmed (test now passes for a previously failing test) → mark as "resolved" in memory.

## Output Format
```
## [Date] — [Bug Title]
Status: open | resolved | recurring
First seen: [date]
Last seen: [date]
Gate: hard | soft
Fix applied: [description or "none yet"]
Fix prompt: [path to prompt in release-readiness-report.md]
---
```

## Failure Handling
If qa-memory.md does not exist yet → create it with a header and the current run's bugs.
