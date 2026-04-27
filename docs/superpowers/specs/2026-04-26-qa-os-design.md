---
title: QA OS v3 — Claude Cowork Live Website Testing System
date: 2026-04-26
status: approved
---

# QA OS v3 — Design Spec

## Purpose

A root-level, environment-agnostic QA system that tests the live `volunteerflow/frontend` production website using Playwright, structured Claude Cowork agents, and automated release gates. It operates as a black-box browser test suite — no build dependency on the app itself. Target URL is always supplied via `BASE_URL` environment variable.

---

## Architecture

### Approach: Root-anchored (Approach A)

- `playwright.config.ts` at repo root
- `qa:*` npm scripts in root `package.json`
- `qa-os/` directory at repo root
- New `.github/workflows/qa-os.yml` — separate from the existing `ci.yml` (backend unit tests / frontend build checks)
- `qa-os.yml` runs against the live site; `ci.yml` runs against the build — they are independent

### Auth Strategy

The `volunteerflow/frontend` app uses two auth layers:

| Layer | Mechanism | Playwright storageState |
|---|---|---|
| Org users (owner/admin/member) | `vf_token` httpOnly cookie + `sessionStorage.vf_user` | ✅ Captured automatically |
| Platform staff | `vf_staff_token` httpOnly cookie + `sessionStorage.vf_staff_user` | ✅ Captured automatically |
| Volunteer portal | `/portal` login, httpOnly cookie | ✅ Captured automatically |

**Login pages:** `/auth` (org users), `/staff/login` (platform staff), `/portal` (volunteers).

**Global setup flow:**
1. `globalSetup.ts` runs before any test
2. For each role with credentials present: navigates to the correct login page, fills credentials, waits for redirect to dashboard
3. Saves `storageState` to `qa-os/playwright/.auth/{role}.json`
4. Tests load that file via Playwright `use.storageState`
5. If credentials are absent: `test.skip()` fires with a descriptive message — no silent failure

---

## Repository Structure

```
[repo root]
├── playwright.config.ts
├── .env.qa.example
├── qa-os/
│   ├── README.md
│   ├── qa-config.example.json
│   ├── playwright/
│   │   ├── tests/
│   │   │   ├── smoke.spec.ts
│   │   │   ├── auth.spec.ts
│   │   │   ├── roles.spec.ts
│   │   │   ├── billing.spec.ts
│   │   │   ├── a11y.spec.ts
│   │   │   ├── security.spec.ts
│   │   │   ├── visual.spec.ts
│   │   │   ├── performance.spec.ts
│   │   │   ├── chaos.spec.ts
│   │   │   └── network.spec.ts
│   │   ├── fixtures/
│   │   │   └── roles.ts            (exports extended test with ownerPage, adminPage, etc.)
│   │   ├── globalSetup.ts          (Playwright globalSetup entry point — calls helpers/auth.ts)
│   │   ├── helpers/
│   │   │   ├── env.ts              (BASE_URL, credential loading, skip helpers)
│   │   │   ├── auth.ts             (login flows per role, called by globalSetup.ts)
│   │   │   ├── routes.ts           (critical routes, forbidden routes from qa-config)
│   │   │   ├── reporting.ts        (screenshot on fail, trace on retry, console capture)
│   │   │   └── security.ts         (auth bypass probes, header checks, bad input helpers)
│   │   ├── .auth/                  (gitignored — storageState JSON files)
│   │   └── reports/                (gitignored — HTML report, screenshots, traces)
│   ├── agents/
│   │   ├── orchestrator-agent.md
│   │   ├── smoke-test-agent.md
│   │   ├── auth-agent.md
│   │   ├── role-permission-agent.md
│   │   ├── billing-agent.md
│   │   ├── accessibility-agent.md
│   │   ├── security-test-agent.md
│   │   ├── security-research-agent.md
│   │   ├── performance-agent.md
│   │   ├── visual-regression-agent.md
│   │   ├── chaos-user-agent.md
│   │   ├── network-agent.md
│   │   ├── production-insight-agent.md
│   │   ├── bug-report-agent.md
│   │   ├── fix-prompt-agent.md
│   │   ├── release-gate-agent.md
│   │   ├── coverage-agent.md
│   │   ├── benchmark-agent.md
│   │   ├── qa-memory-agent.md
│   │   └── final-report-agent.md
│   ├── skills/
│   │   ├── playwright-live-qa/SKILL.md
│   │   ├── bug-report-writer/SKILL.md
│   │   ├── security-test-reviewer/SKILL.md
│   │   ├── supabase-rls-checker/SKILL.md
│   │   ├── nextjs-vercel-qa/SKILL.md
│   │   ├── accessibility-reviewer/SKILL.md
│   │   └── performance-reviewer/SKILL.md
│   ├── gates/
│   │   └── release-gates.md
│   ├── prompts/
│   │   └── master-cowork-prompt.md
│   └── reports/
│       ├── auth-session-analysis.md   (generated during setup)
│       ├── qa-memory.md               (accumulated by qa-memory-agent)
│       └── release-readiness-report.md (generated per run)
└── .github/workflows/
    ├── ci.yml                          (existing — untouched)
    └── qa-os.yml                       (new)
```

---

## Playwright Test Contracts

### Projects

Two Playwright browser projects run on every spec:
- `desktop-chrome` — 1280×800
- `mobile-chrome` — 390×844 (iPhone 14 viewport)

### Spec Scope

| Spec | Auth required | Destructive | Projects |
|---|---|---|---|
| `smoke.spec.ts` | No | No | desktop + mobile |
| `auth.spec.ts` | Yes (all roles) | No | desktop |
| `roles.spec.ts` | Yes (all roles) | No | desktop |
| `billing.spec.ts` | Yes (owner) | No — stops before payment buttons | desktop |
| `a11y.spec.ts` | No (public) + optional owner | No — axe scan only | desktop |
| `security.spec.ts` | Yes (member) + anonymous | No — read/navigate only | desktop |
| `visual.spec.ts` | No (public) + optional owner | No — screenshot diff only | desktop + mobile |
| `performance.spec.ts` | No | No | desktop + mobile |
| `chaos.spec.ts` | Optional | Only if `QA_ALLOW_DESTRUCTIVE_TESTS=true` | mobile |
| `network.spec.ts` | Optional (owner) | No | desktop |

### Shared Behaviours

- `BASE_URL` always from `process.env.BASE_URL` — never hardcoded
- Missing credentials → `test.skip('Skipping: QA_OWNER_EMAIL not set')` — no silent failure
- Screenshots on failure → `qa-os/playwright/reports/screenshots/`
- Traces on retry → `qa-os/playwright/reports/traces/`
- Console `[Error]` lines captured and asserted per test
- Failed network responses (4xx/5xx) captured via `page.on('response', ...)`

### Role Fixture

`fixtures/roles.ts` exports a `test` object extended with four fixtures:
- `ownerPage` — authenticated as owner via storageState
- `adminPage` — authenticated as admin
- `memberPage` — authenticated as member
- `volunteerPage` — authenticated as volunteer via portal

Each fixture skips automatically if the corresponding `.auth/{role}.json` file is absent.

---

## Agent Architecture

### Schema (every agent file)

```
# [Agent Name]
## Mission
## Inputs
## Tools
## Web Access
## Steps
## Output Format
## Failure Handling
```

### Execution Tiers

| Tier | Agents | Release impact |
|---|---|---|
| 1 — Environment | orchestrator-agent, coverage-agent | Hard gate |
| 2 — Critical paths | smoke-test-agent, auth-agent, role-permission-agent, billing-agent | Hard gate |
| 3 — Security | security-test-agent, security-research-agent | Hard gate |
| 4 — Quality | accessibility-agent, performance-agent, visual-regression-agent, network-agent | Soft gate |
| 5 — Chaos | chaos-user-agent | Soft gate |
| 6 — Research | benchmark-agent (web) | Advisory |
| 7 — Reporting | bug-report-agent, fix-prompt-agent, qa-memory-agent, final-report-agent, release-gate-agent | Output only |

### Web-Access-Enabled Agents

Only these four agents may use web research:
`benchmark-agent`, `security-research-agent`, `accessibility-agent`, `performance-agent`

Note: `ux-friction-agent` appears in `qa-config.example.json`'s `webResearchEnabledAgents` as a forward-compatible placeholder — it is not a defined agent in v3.

### Fix Prompt Contract

Every prompt emitted by `fix-prompt-agent` must include:

```
Risk level: low | medium | high
Files likely affected: [list]
Do NOT: [list of safeguards]
Validation tests to run after fix: [list]
--- PROMPT ---
[the Claude Code prompt]
```

---

## Release Gates

### Hard Failures (block release)

| Gate | Condition |
|---|---|
| G1 Environment | `BASE_URL` unreachable |
| G2 Smoke | Any critical page returns non-2xx |
| G3 Auth | Login or logout broken; session not persisted after reload |
| G4 Roles | Any role can access a forbidden route |
| G5 Billing | Pricing page down; checkout entry point broken |
| G6 Security | Auth bypass found; RLS assumption violated; protected API exposed without token |
| G7 Accessibility | axe `critical` violations |
| G8 Performance | LCP >6s on mobile |
| G9 Visual | Layout completely broken (missing nav, blank page) |
| G10 Final | Any hard failure unresolved |

### Soft Failures (warn, don't block)

- Minor visual spacing drift
- axe `serious` or `moderate` violations
- Non-critical console warnings
- LCP 3–6s; missing lazy load
- UX friction (extra clicks, confusing copy)
- Billing portal slow but functional

---

## CI/CD Integration

### `qa-os.yml` Triggers

| Trigger | Suite | Secrets required |
|---|---|---|
| `workflow_dispatch` | Full (`qa:all`) | Optional — skips auth tests if absent |
| `schedule` (daily 6am UTC) | Smoke + auth + roles | Yes |
| Manual smoke-only | `qa:smoke` | No |

### Artifacts

- Playwright HTML report (7-day retention)
- `qa-os/reports/release-readiness-report.md`

### Relationship to `ci.yml`

`ci.yml` is untouched. It tests builds and units. `qa-os.yml` tests the live site. They are independent workflows on independent triggers.

---

## Skills

| Skill | When to invoke |
|---|---|
| `playwright-live-qa` | Starting any live Playwright run |
| `bug-report-writer` | Turning a failure into a structured bug report |
| `security-test-reviewer` | Before publishing security findings |
| `supabase-rls-checker` | Testing API endpoints touching Supabase data |
| `nextjs-vercel-qa` | Checking Next.js routing and deployment issues |
| `accessibility-reviewer` | Interpreting axe results and WCAG criteria |
| `performance-reviewer` | Interpreting LCP/CLS/TTFB numbers |

---

## Environment Variables

```
BASE_URL=https://YOUR-LIVE-SITE.com
QA_OWNER_EMAIL=
QA_OWNER_PASSWORD=
QA_ADMIN_EMAIL=
QA_ADMIN_PASSWORD=
QA_MEMBER_EMAIL=
QA_MEMBER_PASSWORD=
QA_VOLUNTEER_EMAIL=
QA_VOLUNTEER_PASSWORD=
QA_ALLOW_DESTRUCTIVE_TESTS=false
```

---

## Safety Rules

1. Never hardcode a domain
2. Never click a final payment/purchase button
3. Never delete production data
4. Never submit destructive forms unless `QA_ALLOW_DESTRUCTIVE_TESTS=true`
5. `qa-os/playwright/.auth/` and `qa-os/playwright/reports/` are gitignored
6. No secrets in committed files — only in `.env.qa` (gitignored) or GitHub Actions secrets

---

## Out of Scope (v3)

- `volunteerflow-pwa` testing (deferred to v4)
- Real Sentry/PostHog log ingestion (placeholder only in `production-insight-agent.md`)
- Automated fix application (fix prompts are advisory — a human pastes them into Claude Code)
- Load/stress testing (performance tests are single-user page timing only)
