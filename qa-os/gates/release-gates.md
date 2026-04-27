# Release Gates

This document defines the hard and soft failure criteria for the QA OS release pipeline. It is the authoritative reference for the `release-gate-agent`.

---

## Hard Failures (block release)

All gates below must be green for a release to proceed. A single red gate causes G10 to fail and blocks the release.

| Gate | Name | Condition | Spec source |
|---|---|---|---|
| G1 | Environment | `BASE_URL` unreachable or DNS failure | smoke-test-agent |
| G2 | Smoke | Any critical page returns non-2xx | smoke-test-agent |
| G3 | Auth | Login or logout broken; session not persisted after reload | auth-agent |
| G4 | Roles | Any role can access a forbidden route | role-permission-agent |
| G5 | Billing | Pricing page down; checkout entry point broken | billing-agent |
| G6 | Security | Auth bypass found; RLS assumption violated; protected API exposed without token | security-test-agent |
| G7 | Accessibility | axe `critical` violations on any page | accessibility-agent |
| G8 | Performance | LCP >6000ms on mobile | performance-agent |
| G9 | Visual | Layout completely broken (missing nav, blank page) | visual-regression-agent |
| G10 | Final | Any hard failure unresolved at end of run | release-gate-agent |

---

## Soft Failures (warn, don't block)

The following issues are logged and included in the QA report but do not block a release. They should be triaged and addressed in a follow-up cycle.

- Minor visual spacing drift
- axe `serious` or `moderate` violations
- Non-critical console warnings
- LCP 3000–6000ms; missing lazy load
- UX friction (extra clicks, confusing copy)
- Billing portal slow but functional
- Duplicate API calls on dashboard
- Missing security headers on non-sensitive pages

---

## Release Decision Matrix

### Green path

All G1–G9 hard gates must be green. When every gate passes:

- G10 = **PASS**
- Release is **allowed**

### Red path

Any single G1–G9 hard gate is red. When one or more gates fail:

- G10 = **FAIL**
- Release is **blocked**
- The failing gate(s) must be resolved and the relevant agent(s) re-run before re-evaluation

### Soft failures

Soft failures accumulate in the QA report under a "Warnings" section. They are visible to the team but never cause G10 to fail. A release may ship with open soft failures provided they are acknowledged and tracked.
