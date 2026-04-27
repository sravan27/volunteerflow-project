# Master Cowork Prompt — Full QA OS Run

Paste this prompt into Claude Code to kick off a complete QA OS run. This prompt bootstraps the orchestrator, which drives every sub-agent in sequence and culminates in a release readiness verdict. All findings are written to `qa-os/reports/` as the run progresses.

---

## Prerequisites

Before starting, verify the following are in place:

1. `BASE_URL` must be set in `.env.qa` — the entire run fails at G1 without a reachable base URL.
2. `qa-os/playwright/.auth/` must be populated with valid auth state files. Run `npm run qa:setup` (or the `globalSetup` script directly) if the directory is empty or stale.

---

## Prompt (copy everything below this line)

---

Read `qa-os/agents/orchestrator-agent.md` first.

Execute the orchestrator's Steps in order, invoking each sub-agent file exactly as specified in the orchestrator. Do not skip or reorder steps.

Apply the following skills at the phases indicated:

- **Before any Playwright run**: invoke `qa-os/skills/playwright-live-qa/SKILL.md`
- **Before publishing security findings**: invoke `qa-os/skills/security-test-reviewer/SKILL.md`
- **When writing bug reports**: invoke `qa-os/skills/bug-report-writer/SKILL.md`
- **When interpreting axe results**: invoke `qa-os/skills/accessibility-reviewer/SKILL.md`
- **When interpreting performance numbers**: invoke `qa-os/skills/performance-reviewer/SKILL.md`

When all agents have completed, read `qa-os/agents/release-gate-agent.md` and produce the final release readiness verdict.
