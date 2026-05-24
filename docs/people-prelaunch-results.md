# People Page Pre-Launch Test Results

Tested: https://www.volunteerflow.us/people
Date: 2026-05-22
Account: ppppowers17@gmail.com (admin, growth+ plan, empty org)

## Summary

| Section | Status | Notes |
|---------|--------|-------|
| 1. Auth & Access | ✅ PASS | Session cookie carried over, page loaded |
| 2. Tab Bar | ✅ PASS | Volunteers/Staff/Members + New Group all switch correctly |
| 3. VolunteersTab | ✅ PASS | Empty state + Add Person modal + search/filter |
| 4. StaffTab | ⚠️ MINOR | Owner card renders; raw `Role_admin` text shown instead of humanized "Admin" |
| 5. Groups CRUD | ✅ PASS | Create → success modal with invite link, tab appears + auto-selects, delete with inline confirm, falls back to Volunteers |
| 6. ImportWizard | ⏭️ NOT TESTED | No CSV uploaded this run |
| 7. SignupFormBuilder | ⏭️ NOT TESTED | "No form linked" — separate flow |
| 8. Multi-Tenant | ⏭️ SKIP | Single account |
| 9. Responsive | ✅ PASS | Mobile drawer + hamburger working on prod after deploy |
| 10. Performance | ✅ PASS | Tab switches instant, no layout shift |
| 11. Error States | ✅ PASS | 500 (now fixed) had clean red banner before |
| 12. Console | ✅ PASS | 0 errors after backend fix |

## Defects Found

### ❌ DB-1: Members tab 500 (FIXED + DEPLOYED)
- **Repro:** Click Members tab.
- **Observed:** `GET /api/people/groups/{id}/members` → 500. UI showed "Failed to load members. Please refresh the page."
- **Root cause:** routes/people.js queried `people_group_members` table; actual table in schema is `group_members`. Schema (db.js:486) and prior code (index.js.bak) all use `group_members` — only the new route used the wrong name.
- **Fix:** [routes/people.js](volunteerflow/backend/src/routes/people.js) — 4 table-name replacements `people_group_members` → `group_members`.
- **Commit:** `970482f`.
- **Verified:** post-deploy, Members tab renders empty state cleanly, 0 console errors.

### ⚠️ UX-2: Raw `Role_admin` displayed
- **Repro:** Staff tab → owner card.
- **Observed:** Badge text reads `Role_admin` (raw enum).
- **Expected:** Humanized "Admin" or "Owner Admin".
- **Likely fix:** Format in StaffTab.tsx — `role.replace(/^role_/, '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())`.

### ⚠️ A11Y-1: Delete-group button has only `title`, no `aria-label`
- **Repro:** Group tab → trash icon.
- **Observed:** `<button title="Delete group">` — no aria-label.
- **Impact:** Screen readers may announce only icon (none) or nothing.
- **Fix:** Add `aria-label="Delete group"` alongside title.

## Network Verified (200)

- /api/people/groups (list)
- /api/people/groups (POST create)
- /api/people/groups/{id} (DELETE)
- /api/people/groups/{id}/members (after fix)
- /api/volunteers
- /api/employees / /api/members

## Recommended

1. Fix UX-2 (raw role text) — 1-line format helper
2. Fix A11Y-1 (aria-label on icon-only delete button)
3. Test ImportWizard with sample CSV
4. Test SignupFormBuilder flow
5. Multi-tenant isolation: log in as second org, verify zero cross-leak
