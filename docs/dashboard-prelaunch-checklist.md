# Dashboard Pre-Launch Test Checklist

Source: `volunteerflow/frontend/src/pages/dashboard.tsx`
Date: 2026-05-22

## 1. Auth & Access Gating
- [ ] Unauthenticated visit to `/dashboard` redirects to `/?next=/dashboard` (SSR check on `vf_token` cookie).
- [ ] Expired/invalid `vf_token` returns to login (no infinite 401 loop).
- [ ] After login, `?next=/dashboard` honored.
- [ ] Cross-org isolation: log in as Org A, confirm zero Org B rows in stats/events/apps/volunteers (verify `org_id` filter on every endpoint).
- [ ] Logout clears `sessionStorage` (`vf_user`, `vf_feedback_dismissed`) and removes cookie.

## 2. Plan Gating
- [ ] `launch` plan: Applications card hidden, upgrade CTA visible (`showAppsUpgrade`), no `/applications` SWR call fires (Network tab).
- [ ] `growth`/`pro`/etc.: Applications card visible with data.
- [ ] `planReady` false on first paint: no flash of upgrade prompt or apps card.

## 3. KPI Stats (`/dashboard/stats`)
- [ ] Renders: totalVolunteers, activeVolunteers, totalHours, totalEvents, upcomingEvents, totalApplications, pending/approved/rejected.
- [ ] Zero-data org renders `0` (not `NaN`, blank, or `Infinity`).
- [ ] Locale formatting (`fmtNum`) works for >1000.
- [ ] Skeleton shows while `statsLoading`.
- [ ] Error state renders when `statsError` (500 from backend).

## 4. Trends Chart (`/dashboard/trends`)
- [ ] Three tabs work: newVolunteers, hours, signups — chart updates.
- [ ] Retention rate, engagementScore, engagementTrend display correctly.
- [ ] `trendDirections` shows up/down arrows based on last vs prev month.
- [ ] `hasData: false` → empty state, not broken chart.
- [ ] Sparkline + ApplicationPieChart render (dynamic imports load).
- [ ] BAR_COLORS palette covers all eventsByCategory entries.

## 5. Lists
### Upcoming Events (`/events?status=UPCOMING,PUBLISHED&sort=start_date_asc&limit=3`)
- [ ] Max 3 events shown, sorted by start date ascending.
- [ ] Title, date (parsed correctly with/without `T`), location, participant ratio.
- [ ] Spots progress bar capped at 100%, hidden when `spotsAvailable === 0`.
- [ ] Empty state when no events.

### Recent Applications (`/applications?limit=4&sort=created_at_desc`)
- [ ] Max 4, status badge color matches (pending/approved/rejected/other).
- [ ] Falls back to `volunteerId` / `eventId` when relations missing.
- [ ] `createdAt` missing → renders `—` not `Invalid Date`.

### Top Volunteers (`/volunteers?limit=5&sort=hours_desc`)
- [ ] Max 5, ranked 1-5, sorted by hours descending.
- [ ] Active/inactive dot color + aria-label correct.
- [ ] Hours formatted with locale separators.

## 6. Quick Actions
- [ ] All 6 links navigate correctly: `/people`, `/events`, `/applications?status=PENDING`, `/vetting`, `/messages`, `/qr`.
- [ ] Icons + colors render in light + dark mode.
- [ ] Touch targets meet 44x44px minimum.

## 7. Onboarding Checklist + Feedback Modal
- [ ] `/onboarding/checklist` fetched on mount.
- [ ] `feedbackPending: true` → `FeedbackRequestModal` opens.
- [ ] `sessionStorage.vf_feedback_dismissed` blocks modal on subsequent loads.
- [ ] Closing modal sets dismissed flag.

## 8. Refresh & Caching (SWR)
- [ ] `revalidateOnFocus` refetches on tab refocus.
- [ ] Staggered refresh intervals (270s/300s/330s) — verify no thundering herd in Network tab.
- [ ] `dedupingInterval: 30s` prevents duplicate calls on quick rerenders.
- [ ] `errorRetryCount: 3` caps retries on 500 (check after killing backend).
- [ ] `lastUpdated` timestamp updates after each successful refresh; relative time (`timeAgo`) updates.

## 9. Date / Time Handling
- [ ] `todayLabel` rolls over at local midnight (test by mocking system clock or check `msUntilMidnight` setTimeout).
- [ ] Dates render in user's locale, not server TZ.
- [ ] `timeAgo` covers: just now, mins, hours, days.

## 10. Theme & Branding
- [ ] Dark mode: every card, badge, chart, skeleton readable (no white-on-white).
- [ ] BrandingContext: org logo + primary color applied.
- [ ] System theme toggle live-updates without reload.

## 11. Error Boundary
- [ ] `ErrorBoundary` catches thrown render errors → fallback UI, not blank page.
- [ ] Failed SWR call doesn't crash siblings (e.g., apps error doesn't blank events list).

## 12. Performance
- [ ] First Contentful Paint < 2s on cold load (Lighthouse).
- [ ] Largest Contentful Paint < 2.5s.
- [ ] Lazy-loaded charts (`dynamic` imports) don't block initial paint.
- [ ] No layout shift after skeletons resolve.
- [ ] Memoized cards (`EventCard`, `ApplicationCard`, `VolunteerCard`) don't re-render on `trendTab` change — verify via React DevTools profiler.

## 13. Responsive
- [ ] Mobile 360px: cards stack, no horizontal scroll.
- [ ] Tablet 768px: 2-col grid behaves.
- [ ] Desktop 1440px+: max-width container centered.
- [ ] Sidebar/Layout collapse on small screens.

## 14. Accessibility
- [ ] Keyboard tab order traverses quick actions, tabs, list items.
- [ ] Tab buttons have `aria-selected` / `role="tab"`.
- [ ] Active/inactive dot has `aria-label`.
- [ ] Color contrast AA on status badges in both themes.
- [ ] Skeleton blocks have `aria-busy` or hidden from AT.

## 15. Idle Timer
- [ ] After idle timeout, `IdleWarningModal` opens.
- [ ] "Continue" resets timer; "Logout" calls logout endpoint and redirects.

## 16. Multi-Tenant / Data Integrity (post org_id fix)
- [ ] Newly created org sees empty dashboard (no admin-1 leakage).
- [ ] Owner with `org_id = id` sees only own data.
- [ ] Team member (`org_id = owner.id`) sees owner's data, not theirs alone.

## 17. Backend Smoke
- [ ] `/dashboard/stats` returns 200 + valid JSON shape.
- [ ] `/dashboard/trends` returns 200; `months` array length ≥ 1.
- [ ] All 5 dashboard endpoints under 500ms p95.
- [ ] No 401 spam in browser console (pre-auth fix should hold).

## 18. Console & Network Hygiene
- [ ] Zero red errors in console on cold load.
- [ ] Zero `Warning: ` React warnings (key, hydration mismatch).
- [ ] No 404s for icons, fonts, sourcemaps.
- [ ] No PII or tokens in console logs.

## 19. PWA / Offline (if shipping)
- [ ] Service worker registers (`@/lib/pwa`).
- [ ] Offline state → cached shell + offline banner, no crash.
- [ ] "Install app" prompt works on Chromium.

## 20. Regression Spot Checks
- [ ] Signup → first-time login → dashboard loads (no 401 storm, contrast fix held).
- [ ] Stripe `launch` user sees correct gating.
- [ ] Verify-email flow doesn't break dashboard render on return.
