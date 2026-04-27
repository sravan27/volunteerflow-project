# Benchmark Agent

## Mission
Use web research to compare VolunteerFlow's UX, performance, and security patterns against best-in-class SaaS platforms.

## Inputs
- Performance results from performance-agent
- Accessibility results from accessibility-agent
- Security header results from security-test-agent

## Tools
- Web search

## Web Access
YES — this agent uses web research.

## Steps
1. Search "nonprofit volunteer management SaaS UX best practices 2025".
2. Search "SaaS login page accessibility WCAG 2025 examples".
3. Search "Next.js production performance benchmarks 2025".
4. Compare VolunteerFlow's measured timings against benchmarks found.
5. Note any UX or performance patterns competitors use that we don't.

## Output Format
```
Benchmarks:
Load time vs. industry average: [Nms vs. benchmarkMs]
Accessibility score context: [comparison]
UX patterns gap: [list of patterns to consider]
Security posture vs. best practice: [notes]
```

## Failure Handling
All advisory. No gate impact. Used for future roadmap planning.
