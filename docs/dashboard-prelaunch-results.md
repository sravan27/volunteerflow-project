# Dashboard Pre-Launch Test Results

Tested: https://www.volunteerflow.us/dashboard
Date: 2026-05-22
Account: ppppowers17@gmail.com (admin, org id `72f4cf86…`, plan: growth+, empty org — no data yet)
Browser: Chromium 148 via Playwright MCP

## Summary

| Section | Status | Notes |
|---------|--------|-------|
| 1. Auth & Access | ✅ PASS | Redirect, cookie, login flow all green |
| 2. Plan Gating | ✅ PASS | Apps card visible, on non-launch plan |
| 3. KPI Stats | ✅ PASS | 0s render, no NaN, locale fmt |
| 4. Trends Chart | ✅ PASS | 3 tabs respond, area chart renders 12 months |
| 5. Lists | ✅ PASS | All empty states clean with CTAs |
| 6. Quick Actions | ⚠️ MINOR | 6 hrefs correct, but onboarding "Add Volunteers" → /volunteers vs quick action "Add Volunteer" → /people (both 200, inconsistent UX) |
| 7. Onboarding + Feedback | ✅ PASS | Checklist visible, 40% complete, feedback modal API called |
| 8. SWR Refresh | ✅ PASS | 5 endpoints + onboarding all 200 |
| 9. Date/Time | ✅ PASS | "Friday, May 22, 2026" + "just now" |
| 10. Theme | ✅ PASS | Dark mode toggle works, html.dark applied, ls persisted |
| 11. Error Boundary | ⏭️ SKIP | No forced error path tested |
| 12. Performance | ⏭️ SKIP | No Lighthouse run |
| 13. Responsive | ❌ FAIL | Mobile 375px: sidebar doesn't collapse, main content clipped |
| 14. Accessibility | ⏭️ PARTIAL | aria-label present on theme + nav; full a11y audit not run |
| 15. Idle Timer | ⏭️ SKIP | Long-wait test |
| 16. Multi-Tenant | ⏭️ SKIP | Only one account tested |
| 17. Backend Smoke | ✅ PASS | All 5 endpoints 200 in <1s |
| 18. Console Hygiene | ⚠️ MINOR | 1 Next/Image aspect-ratio warning on `/vf-logo-full.png` |
| 19. PWA | ⏭️ SKIP | Not exercised |
| 20. Regression | ✅ PASS | Login flow + dashboard render clean |

## Network Verified (200)

- /api/dashboard/stats
- /api/dashboard/trends
- /api/events?status=UPCOMING,PUBLISHED&sort=start_date_asc&limit=3
- /api/applications?limit=4&sort=created_at_desc
- /api/volunteers?limit=5&sort=hours_desc
- /api/onboarding/checklist (2× — mount + feedback gate)

## Defects Found

### ❌ MOBILE-1: Sidebar doesn't collapse at 375px
- **Repro:** Resize viewport to 375×812 on `/dashboard`.
- **Observed:** Sidebar nav (Dashboard/People/Events/...) stays full width, pushes main content off-screen. KPI cards, Quick Actions clipped to ~50% visible.
- **Expected:** Sidebar collapses to hamburger or off-canvas drawer below ~768px.
- **Impact:** Dashboard unusable on phones.
- **Likely fix:** Add `lg:flex hidden` to sidebar + hamburger trigger in Layout component.

### ⚠️ UX-1: Two "Add Volunteer" destinations
- **Repro:** Compare onboarding checklist link vs Quick Actions grid.
- **Onboarding:** `/volunteers`
- **Quick Actions:** `/people`
- **Impact:** Inconsistent destination for same intent. Both routes 200 but UX confusing.
- **Fix:** Pick one canonical route, update the other.

### ⚠️ CONSOLE-1: Image aspect-ratio warning
- **Repro:** Any page load.
- **Warning:** `Image with src "/vf-logo-full.png" has either width or height modified, but not the other.`
- **Impact:** Minor, no user-visible breakage; clutters console.
- **Fix:** Add `style={{width:'auto'}}` or `style={{height:'auto'}}` to Next/Image element rendering the logo.

## Local Dev Side-Quest (not a dashboard bug)

Frontend dev server proxies `/api/*` to `NEXT_PUBLIC_API_URL` (prod Railway URL), so localhost dev can't hit the local backend. Prod CORS rejects `http://localhost:3000` (correct). Fix for local dev: set `NEXT_PUBLIC_API_URL=http://localhost:3001` in `volunteerflow/frontend/.env.local`.

## Recommended Before Launch

1. **Fix MOBILE-1** — blocking for any mobile user.
2. Fix UX-1 — one of the two "Add Volunteer" links.
3. Fix CONSOLE-1 — clean console signals quality.
4. Run Lighthouse (perf §12) and a11y audit (§14) — not covered here.
5. Verify multi-tenant isolation (§16) by logging in as a second org account.
