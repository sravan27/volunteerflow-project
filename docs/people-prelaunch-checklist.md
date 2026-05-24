# People Page Pre-Launch Test Checklist

Source: `volunteerflow/frontend/src/pages/people.tsx`
Tabs: Volunteers (fixed), Staff (fixed), dynamic Groups

## 1. Auth & Access
- [ ] Unauth `/people` → redirect to `/?next=/people`
- [ ] After login resumes at `/people`
- [ ] Plan-gated tabs respect `usePlan().can(...)`

## 2. Tab Bar
- [ ] `role="tablist"` + `role="tab"` + `aria-selected` correct
- [ ] Default tab `volunteers` active on mount
- [ ] Click Staff → switches tab, content swaps
- [ ] Dynamic group tabs render with color swatches
- [ ] Create new group → new tab appears + auto-selects (line 522)
- [ ] Delete active group → falls back to `volunteers` (line 527)
- [ ] Keyboard arrow keys / tab navigation through tablist

## 3. VolunteersTab
- [ ] Empty state when zero volunteers
- [ ] Add Volunteer button opens modal/form
- [ ] Required fields validated (name, email)
- [ ] Duplicate email rejected
- [ ] Created volunteer appears in list immediately (optimistic or refetch)
- [ ] Search/filter works
- [ ] Pagination or infinite scroll if >50
- [ ] Row click → volunteer detail page
- [ ] Bulk actions (select, delete, export)
- [ ] CSV import via ImportWizard

## 4. StaffTab
- [ ] Empty state
- [ ] Invite staff flow (email + role)
- [ ] Role dropdown shows correct options
- [ ] Permission gate respected per role (PermissionGate)
- [ ] Audit log entries when staff added/removed
- [ ] Member vs Employee subtabs (if present)

## 5. Groups
- [ ] Create group: name + color picker (GROUP_COLORS)
- [ ] Rename group
- [ ] Delete group with confirm
- [ ] Add members to group
- [ ] Remove members
- [ ] Color swatch correct in tab bar

## 6. ImportWizard
- [ ] Drag-drop CSV
- [ ] Column mapping UI
- [ ] Preview rows
- [ ] Validation errors surface (bad email, missing required)
- [ ] Partial success report
- [ ] Org_id correctly stamped on imports

## 7. SignupFormBuilder
- [ ] Form fields draggable/orderable
- [ ] Field types: text, email, phone, dropdown, checkbox, etc.
- [ ] Save persists, public URL works
- [ ] Submitted signups land in people list

## 8. Multi-Tenant Isolation
- [ ] Org A cannot see Org B people
- [ ] Backend filters every list/create by `org_id`
- [ ] Group memberships scoped by org

## 9. Responsive
- [ ] Mobile 375px: sidebar collapses (verify fix held), tab bar scrolls horizontally
- [ ] Table → card stack on mobile
- [ ] Modals fullscreen on small viewport

## 10. Performance
- [ ] Initial list load <500ms
- [ ] No layout shift on tab switch
- [ ] Large lists (>1000 rows) virtualized or paginated

## 11. Error States
- [ ] Network failure → toast or inline error
- [ ] 401 → redirect to login (no infinite loop)
- [ ] 403 → permission denied message
- [ ] 500 → friendly fallback, not blank

## 12. Console & Network
- [ ] Zero console errors
- [ ] No 404s on assets
- [ ] All API calls 200/2xx (except expected 4xx for validation)
