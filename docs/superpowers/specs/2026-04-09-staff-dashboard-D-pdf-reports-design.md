# Staff Dashboard — Sub-project D: PDF Reports
**Date:** 2026-04-09  
**Status:** Approved  
**Scope:** Two server-side PDF reports (metrics summary + per-org profile) generated with PDFKit, streamed from a single new Express router, triggered by "Download PDF" buttons on existing pages

This is sub-project D of four (A: CRM → B: Alerts → C: Metrics → **D: PDF Reports**).

---

## 1. Permissions

No new permissions. Both endpoints reuse existing permissions:

| Endpoint | Required permission | Already seeded for |
|---|---|---|
| `GET /api/staff/reports/metrics` | `metrics.view` | Owner, Super Admin, Admin |
| `GET /api/staff/reports/org/:id` | `orgs.view` | Owner, Super Admin, Admin, Manager |

No migration file needed.

---

## 2. Backend

### New dependency

```bash
npm install pdfkit
```

Install in `volunteerflow/backend/`.

### New file: `backend/src/staff/reports.js`

Express router factory: `module.exports = function createReportsRouter(pool) { ... }`

Mounted at `/api/staff/reports` in `backend/src/staff/index.js`.

---

### Endpoint 1: `GET /api/staff/reports/metrics?range=30d|90d|12m`

**Auth:** `requireStaffAuth(pool)` + `requirePermission('metrics.view', pool)`

**Range validation:** Same `VALID_RANGES` as `metrics.js`. Return 400 on invalid range. Default: `30d`.

**Data:** Call `queryMetrics(pool, range)` from `./metrics` — no duplication of SQL.

**PDF content (A4, 50pt margins, Helvetica):**

1. **Header** (every page): "VolunteerFlow Staff Report" left, page N right
2. **Title block:**
   - H1: "Metrics Report"
   - Line: `Range: 30 Days | Generated: [date]`
3. **Section: Key Performance Indicators** (amber heading)
   - 2-column layout table with 6 rows:
     | Metric | Value |
     |---|---|
     | Active Orgs | N |
     | Active Trials | N |
     | New Signups ([range]) | N |
     | Churned ([range]) | N |
     | MRR (this month) | $X,XXX |
     | Avg Activity Score | N |
4. **Section: Org Health Snapshot** (amber heading)
   - Table: Active / Trial / Suspended / Cancelled counts
5. **Section: Signups over time** (amber heading)
   - Table: Period | Signups
6. **Section: MRR Trend** (amber heading)
   - Table: Period | MRR ($)
7. **Section: Plan Distribution** (amber heading)
   - Table: Period | Discover | Grow

**Response headers:**
```
Content-Type: application/pdf
Content-Disposition: attachment; filename="metrics-report-<range>-<YYYY-MM-DD>.pdf"
```

**Streaming:** `doc.pipe(res)` — no buffering.

---

### Endpoint 2: `GET /api/staff/reports/org/:id`

**Auth:** `requireStaffAuth(pool)` + `requirePermission('orgs.view', pool)`

**Data** (all fetched in parallel via `Promise.all`):

```js
const [orgResult, invoicesResult, notesResult, alertsResult, ticketsResult, onboardingResult] =
  await Promise.all([
    pool.query('SELECT * FROM users WHERE id = $1', [id]),
    pool.query(
      'SELECT amount_cents, currency, created_at, provider FROM invoices WHERE user_id = $1 AND status = $2 ORDER BY created_at DESC LIMIT 10',
      [id, 'paid']
    ),
    pool.query(
      `SELECT n.content, n.is_important, n.created_at, su.full_name AS author
       FROM org_notes n LEFT JOIN staff_users su ON su.id = n.created_by
       WHERE n.org_id = $1 AND n.is_deleted = false ORDER BY n.created_at DESC LIMIT 10`,
      [id]
    ),
    pool.query(
      'SELECT type, message, created_at, read_at FROM staff_alerts WHERE org_id = $1 ORDER BY created_at DESC LIMIT 10',
      [id]
    ),
    pool.query(
      'SELECT subject, status, priority, created_at FROM support_tickets WHERE org_id = $1 ORDER BY created_at DESC LIMIT 10',
      [id]
    ),
    pool.query(
      `SELECT COUNT(*) FILTER (WHERE completed = true)::int AS completed_steps,
              COUNT(*)::int AS total_steps
       FROM org_onboarding_progress WHERE org_id = $1`,
      [id]
    ),
  ]);
```

Return 404 if `orgResult.rows[0]` is empty.

**Onboarding %:** `Math.round((completed_steps / total_steps) * 100)` — default to `0` if `total_steps = 0`.

**PDF content:**

1. **Header** (every page): "VolunteerFlow Staff Report" left, page N right
2. **Title block:**
   - H1: `"Org Report — [org_name]"`
   - Line: `Generated: [date]`
3. **Section: Basic Information** (amber heading)
   - Table:
     | Field | Value |
     |---|---|
     | Plan | discover / grow |
     | Status | active / trial / etc. |
     | Contact Email | email |
     | Contact Name | name |
     | Created | formatted date |
     | Last Login | formatted date or "Never" |
     | Activity Score | N / 100 |
     | Onboarding | N% complete |
4. **Section: Billing History** (amber heading)
   - Table: Date | Provider | Amount
   - "No billing history" if empty
5. **Section: Recent Staff Notes** (amber heading)
   - For each note: date + author + `[IMPORTANT]` flag if is_important + content (truncated at 300 chars)
   - "No notes" if empty
6. **Section: Recent Alerts** (amber heading)
   - Table: Date | Type | Message (truncated at 80 chars) | Status (Read / Unread)
   - "No alerts" if empty
7. **Section: Support Tickets** (amber heading)
   - Table: Date | Subject (truncated at 60 chars) | Priority | Status
   - "No tickets" if empty

**Response headers:**
```
Content-Type: application/pdf
Content-Disposition: attachment; filename="org-report-<org_id>-<YYYY-MM-DD>.pdf"
```

---

### Shared PDF helpers (within reports.js)

```js
function addPageHeader(doc, pageLabel) { ... }   // "VolunteerFlow Staff Report" + page N
function addSectionHeading(doc, title) { ... }   // amber #f59e0b, 13pt bold
function addTable(doc, headers, rows) { ... }    // simple text-based table with column widths
function fmtDate(iso) { ... }                    // "Apr 9, 2026"
function fmtMoney(cents, currency) { ... }       // "$4,850"
```

These are module-private functions (not exported) inside `reports.js`.

---

## 3. Testing

### New file: `backend/src/__tests__/reports.test.js`

Uses supertest + mock pool. Tests:

1. **Metrics PDF — valid range `30d`** — returns `Content-Type: application/pdf`, `Content-Disposition` contains `metrics-report`, status 200
2. **Metrics PDF — invalid range** — returns 400
3. **Metrics PDF — missing permission** — returns 403
4. **Org PDF — valid org** — returns `Content-Type: application/pdf`, `Content-Disposition` contains `org-report`, status 200
5. **Org PDF — unknown org** — returns 404
6. **Org PDF — missing permission** — returns 403
7. **Org PDF — DB error** — returns 500

**Mock strategy:** Mock `queryMetrics` from `./metrics` using `jest.mock`. Mock pool returns minimal valid row shapes. Since PDFKit streams bytes, the test only needs to check headers and status — not parse the PDF content.

---

## 4. Frontend

### Modified: `frontend/src/pages/staff/metrics.tsx`

Add a "Download PDF" button to the existing header row (right of the range selector):

```tsx
<a
  href={`/api/staff/reports/metrics?range=${range}`}
  target="_blank"
  rel="noopener noreferrer"
  className="rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-300 text-sm px-4 py-2 transition-colors border border-gray-700 whitespace-nowrap"
>
  Download PDF
</a>
```

Uses `<a>` tag with `target="_blank"` — browser handles the download natively, no fetch needed.

### Modified: `frontend/src/pages/staff/orgs/[id].tsx`

Add a "Download PDF" button in the org detail header area (alongside existing action buttons). Read the file first to find the exact insertion point.

```tsx
<a
  href={`/api/staff/reports/org/${orgId}`}
  target="_blank"
  rel="noopener noreferrer"
  className="rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-300 text-sm px-4 py-2 transition-colors border border-gray-700 whitespace-nowrap"
>
  Download PDF
</a>
```

---

## 5. File Map

### Backend — new files
```
backend/src/staff/reports.js               -- PDFKit router, both endpoints
backend/src/__tests__/reports.test.js      -- unit/integration tests
```

### Backend — modified files
```
backend/src/staff/index.js                 -- mount reports router
backend/package.json                       -- add pdfkit dependency
```

### Frontend — modified files
```
frontend/src/pages/staff/metrics.tsx       -- add Download PDF button
frontend/src/pages/staff/orgs/[id].tsx    -- add Download PDF button
```

---

## 6. Out of Scope
- Email delivery of reports
- Scheduled/automated report generation
- Chart images in PDFs (requires headless browser)
- CSV export from metrics page (separate feature)
- Custom date range beyond the three range options
