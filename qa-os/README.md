# QA OS v3 — Claude Cowork Live Website Testing System

Black-box Playwright test suite + Claude Cowork agents for testing the live `volunteerflow/frontend` production website. Operates independently of the frontend build — no build dependency.

---

## Quick Start

```bash
# 1. Copy and fill in credentials
cp .env.qa.example .env.qa

# 2. Install Playwright browsers (first time only)
npm run qa:install

# 3. Run smoke tests (no auth required)
BASE_URL=https://your-site.com npm run qa:smoke

# 4. Run full suite (auth required)
npm run qa:all
```

Auth state is saved automatically to `qa-os/playwright/.auth/` before tests run.

---

## Environment Variables

Copy `.env.qa.example` to `.env.qa` (gitignored) and fill in:

| Variable | Required | Purpose |
|---|---|---|
| `BASE_URL` | Always | Target site URL |
| `QA_OWNER_EMAIL` / `QA_OWNER_PASSWORD` | Auth tests | Org owner account |
| `QA_ADMIN_EMAIL` / `QA_ADMIN_PASSWORD` | Auth tests | Org admin account |
| `QA_MEMBER_EMAIL` / `QA_MEMBER_PASSWORD` | Auth tests | Org member account |
| `QA_VOLUNTEER_EMAIL` / `QA_VOLUNTEER_PASSWORD` | Auth tests | Volunteer portal account |
| `QA_ALLOW_DESTRUCTIVE_TESTS` | Optional | Set `true` to enable chaos tests (default: `false`) |

---

## Test Suites

| Script | Spec | Auth required | Notes |
|---|---|---|---|
| `npm run qa:smoke` | `smoke.spec.ts` | No | Critical routes, 2xx, no JS errors |
| `npm run qa:auth` | `auth.spec.ts` | Yes (all roles) | Login, logout, session |
| `npm run qa:roles` | `roles.spec.ts` | Yes (all roles) | Forbidden route enforcement |
| `npm run qa:billing` | `billing.spec.ts` | Yes (owner) | Pricing page, checkout entry |
| `npm run qa:a11y` | `a11y.spec.ts` | No + optional owner | WCAG 2.1 AA axe scan |
| `npm run qa:security` | `security.spec.ts` | Yes (member) + anon | Headers, auth probing |
| `npm run qa:visual` | `visual.spec.ts` | No + optional owner | Layout integrity, screenshot diff |
| `npm run qa:performance` | `performance.spec.ts` | No | LCP, TTFB on mobile + desktop |
| `npm run qa:chaos` | `chaos.spec.ts` | Optional | Rapid nav, back/forward, reload |
| `npm run qa:network` | `network.spec.ts` | Optional (owner) | 5xx detection, sensitive field scan |
| `npm run qa:all` | All specs | Varies | Full suite |

---

## Release Gates

Hard failures block release. Soft failures warn only.

| Gate | Condition |
|---|---|
| G1 Environment | `BASE_URL` unreachable |
| G2 Smoke | Any critical page returns non-2xx |
| G3 Auth | Login/logout broken; session lost after reload |
| G4 Roles | Any role can access a forbidden route |
| G5 Billing | Pricing page down; checkout entry broken |
| G6 Security | Auth bypass; RLS violated; protected API exposed |
| G7 Accessibility | axe `critical` violations |
| G8 Performance | LCP >6000ms on mobile |
| G9 Visual | Layout completely broken (missing nav, blank page) |
| G10 Final | Any G1–G9 unresolved |

Full gate definitions: [gates/release-gates.md](gates/release-gates.md)

---

## Claude Cowork Agents

Paste the contents of [prompts/master-cowork-prompt.md](prompts/master-cowork-prompt.md) into Claude Code to run a full AI-assisted QA session.

Agents are in [agents/](agents/) — 20 agents across 7 tiers:

| Tier | Agents | Release impact |
|---|---|---|
| 1 — Environment | orchestrator, coverage | Hard gate |
| 2 — Critical paths | smoke, auth, role-permission, billing | Hard gate |
| 3 — Security | security-test, security-research | Hard gate |
| 4 — Quality | accessibility, performance, visual-regression, network | Soft gate |
| 5 — Chaos | chaos-user | Soft gate |
| 6 — Research | benchmark | Advisory |
| 7 — Reporting | bug-report, fix-prompt, qa-memory, final-report, release-gate, production-insight | Output only |

---

## Directory Structure

```
qa-os/
├── agents/          20 Claude Cowork agent definitions
├── skills/          7 skill reference guides
├── gates/           Release gate definitions
├── prompts/         Master cowork prompt
├── reports/         Generated reports (gitignored except templates)
└── playwright/
    ├── tests/       10 Playwright specs
    ├── helpers/     env, auth, routes, reporting, security
    ├── fixtures/    Role fixtures (ownerPage, adminPage, memberPage, volunteerPage)
    ├── globalSetup.ts
    ├── .auth/       Auth state files (gitignored)
    └── reports/     HTML report, screenshots, traces (gitignored)
```

---

## Safety Rules

1. Never hardcode a domain — always use `BASE_URL`
2. Never click a final payment or purchase button
3. Never delete production data
4. Never submit destructive forms unless `QA_ALLOW_DESTRUCTIVE_TESTS=true`
5. `qa-os/playwright/.auth/` and `qa-os/playwright/reports/` are gitignored
6. No secrets in committed files — use `.env.qa` or GitHub Actions secrets only

---

## CI/CD

`qa-os.yml` runs on:
- **Scheduled daily (6am UTC):** smoke + auth + roles
- **`workflow_dispatch`:** any suite or full run

Independent from `ci.yml` (backend unit tests / frontend build). They do not share triggers or outputs.

Required GitHub Secrets: `QA_BASE_URL` + credential pairs for each role.
