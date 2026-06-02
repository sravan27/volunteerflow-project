# Saved Reports — Design Spec

**Date:** 2026-06-02
**Status:** Approved pending spec review
**Area:** Reports page (`volunteerflow/frontend/src/pages/grant-report.tsx`), reports backend

## Problem

The Reports page runs reports across 5 tabs (Grant, Impact, Programs, Year-End, Custom Builder). Every run is ephemeral — results render on screen / print, then vanish. Users cannot revisit or re-print a report they generated earlier.

## Goal

When any of the 5 report tabs runs a report, automatically save a **frozen snapshot** of exactly what was generated. Each tab shows its own list of saved runs inline below the builder. Clicking a saved run re-renders the original report (same numbers, same layout) and lets the user re-print it.

Decisions captured from brainstorming:
- **What to save:** frozen snapshot (re-print exactly what was made; no live re-query).
- **Scope:** all 5 report tabs (grant, impact, programs, yearend, custom). Scheduled tab is config, not a run — excluded.
- **Save trigger:** auto-save every successful run.
- **Saved UI:** inline per tab — each tab lists its own saved runs.

## Architecture

### Database

New table via the next migration version in `volunteerflow/backend/src/db.js` MIGRATIONS[] array (verify current highest version at implementation time; add as next entry, not inline ALTER):

```sql
CREATE TABLE IF NOT EXISTS saved_reports (
  id         TEXT        PRIMARY KEY,
  org_id     TEXT        NOT NULL,
  kind       TEXT        NOT NULL,              -- grant | impact | programs | yearend | custom
  title      TEXT        NOT NULL DEFAULT 'Report',
  params     JSONB       NOT NULL DEFAULT '{}', -- from/to/funder/type/fields/filters/etc.
  snapshot   JSONB       NOT NULL DEFAULT '{}', -- the ReportData or CustomResult payload rendered
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_saved_reports_org_kind
  ON saved_reports(org_id, kind, created_at DESC);
```

`kind` selects which Print component the viewer mounts. `snapshot` is the full rendered payload so re-view never re-queries.

### Backend

New router `volunteerflow/backend/src/routes/saved-reports.js`, mounted at `/api` in index.js (same pattern as the reports router). All routes use `requireAuth` and scope by `req.orgId`.

- `POST /api/saved-reports` — body `{ kind, title, params, snapshot }`. Validates `kind` against allowlist. Inserts row with `crypto.randomUUID()` id and `created_by = req.userId` (or equivalent). Returns `{ data: row-without-snapshot }`.
- `GET /api/saved-reports?kind=<kind>` — list metadata only (`id, kind, title, params, created_by, created_at`) for the org, optionally filtered by `kind`, newest first. **Excludes the snapshot blob** to keep the list light.
- `GET /api/saved-reports/:id` — full row including `snapshot`, org-scoped. 404 if not found.
- `DELETE /api/saved-reports/:id` — org-scoped delete. 404 if not found.

Validation: reject unknown `kind`; cap `title` length; tolerate large `snapshot` (JSONB).

### Frontend (`grant-report.tsx`)

**Snapshot shapes per kind:**
- `grant` / `programs` / `yearend`: `snapshot = ReportData`; `params = { from, to }`.
- `impact`: `snapshot = ReportData`; `params = { from, to, funder }`.
- `custom`: `snapshot = CustomResult`; `params = { type, from, to, status, category, min_hours, fields }` (store enabled field keys so columns restore exactly).

**Shared save helper** — small function that POSTs `{ kind, title, params, snapshot }` to `/api/saved-reports`, fire-and-forget, silent failure (never blocks the user-visible result). Auto-titles e.g. `"Impact Report · 2026-01-01 to 2026-06-02"`.

Each of the 5 panels calls the helper after its fetch succeeds:
- Grant tab `generate()` (main page) — after `setReport(data)`.
- `ImpactReportPanel.generate()` — after `setData(d)`.
- `ProgramBreakdownPanel.generate()` — after `setData(...)`.
- `YearEndPanel.generate()` — after `setData(...)`.
- `CustomBuilderPanel.run()` — after `setResult(data)`.

**Shared `SavedRunsList` component** — props: `kind`, `onLoad(fullRow)`, and a refresh trigger (incremented after each save so the list reloads). Behavior:
- On mount + on refresh: `GET /api/saved-reports?kind=<kind>` → render list of cards (title, date range from `params`, created date, delete button).
- Click a card → `GET /api/saved-reports/:id` → call `onLoad(fullRow)`.
- Delete → `DELETE /api/saved-reports/:id` → drop from list (confirm first).
- Empty state: small "No saved reports yet" hint.

Rendered inline at the bottom of each of the 5 panels.

**Loading a saved run** — each panel's `onLoad` restores state from the snapshot so the existing Print component renders unchanged:
- ReportData panels: `setData(row.snapshot)`, `setFrom(row.params.from)`, `setTo(row.params.to)` (+ `setFunder` for impact). Existing render path shows it; existing Print button re-prints.
- Custom panel: `setResult(row.snapshot)`, restore `type` + filters + `enabled` field set from `row.params`.

## Data Flow

1. User clicks Generate/Run on a tab → fetch results → render (unchanged).
2. On success, save helper POSTs `{kind, title, params, snapshot}` → row stored; refresh trigger bumps.
3. `SavedRunsList` for that kind reloads, new run appears at top.
4. User later clicks a saved card → GET full row → panel restores snapshot → renders + re-prints exactly.

## Error Handling

- Save is non-blocking: if POST fails, the on-screen result is unaffected; log to console only.
- List/get/delete failures show a small inline error or silently no-op (match existing panel patterns, e.g. ScheduledPanel swallows load errors).
- Backend rejects unknown `kind` (400) and returns 404 for missing/cross-org ids.

## Testing

- Backend: POST then GET list (kind filter) then GET by id (snapshot present) then DELETE then GET 404. Cross-org isolation (org B cannot read org A's id). Unknown kind rejected.
- Frontend: run each tab → saved row appears inline; reload page → list persists; click saved card → identical render; print works; delete removes it.

## Scope / Non-Goals

- No retention cap or auto-cleanup in v1 (manual delete only). Can add later.
- Scheduled tab unchanged (it configures, does not run).
- No edit/rename of saved reports in v1 (auto-title only).
- No sharing/export of the saved-report record itself beyond the existing per-report CSV/Print.

## Files Touched

- `volunteerflow/backend/src/db.js` — new migration entry for `saved_reports`.
- `volunteerflow/backend/src/routes/saved-reports.js` — new router (CRUD).
- `volunteerflow/backend/src/index.js` — mount the router.
- `volunteerflow/frontend/src/pages/grant-report.tsx` — save helper, `SavedRunsList`, wire into 5 panels, restore-on-load.
