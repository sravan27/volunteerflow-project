# Impact Plan Staff Alerts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fire dedicated staff alerts when an Impact plan org signs up and when their trial is 10 days from expiring, so staff can reach out to negotiate pricing.

**Architecture:** Two new alert types (`impact_signup`, `impact_trial_ending`) are added to the existing `alertService.js` / `staff_alerts` pipeline. `impact_signup` fires immediately at registration in `auth.js`. `impact_trial_ending` is checked every 15 min by the existing `node-cron` job via a new `checkImpactTrialEnding()` function added to `runPeriodicAlerts()`. The frontend already renders alerts generically from backend labels — no frontend changes needed.

**Tech Stack:** Node.js/Express backend, PostgreSQL, `staff_alerts` table, `alertService.js`, Jest tests.

---

## File Map

| File | Change |
|---|---|
| `backend/src/staff/alertService.js` | Add `checkImpactTrialEnding()`, call it in `runPeriodicAlerts()` |
| `backend/src/routes/auth.js` | Fire `impact_signup` alert after existing `new_signup` when `plan === 'impact'` |
| `backend/src/staff/alerts.js` | Register `impact_signup` and `impact_trial_ending` in `ALERT_TYPES` and `ALERT_LABELS` |
| `backend/src/__tests__/alertService.test.js` | Add tests for `checkImpactTrialEnding` dedup behaviour |

---

## Task 1: Register the two new alert types in `alerts.js`

**Files:**
- Modify: `backend/src/staff/alerts.js:5-13`

- [ ] **Step 1: Add the two new types to `ALERT_TYPES` and `ALERT_LABELS`**

Open `backend/src/staff/alerts.js`. The current top of the file is:

```js
const ALERT_TYPES = ['new_signup', 'trial_ending', 'payment_received', 'inactive', 'stuck_onboarding', 'negative_feedback'];
const ALERT_LABELS = {
  new_signup:        'New Signups',
  trial_ending:      'Trial Ending Soon',
  payment_received:  'Payment Received',
  inactive:          'Inactive Orgs',
  stuck_onboarding:  'Stuck in Onboarding',
  negative_feedback: 'Negative Feedback',
};
```

Replace with:

```js
const ALERT_TYPES = ['new_signup', 'trial_ending', 'payment_received', 'inactive', 'stuck_onboarding', 'negative_feedback', 'impact_signup', 'impact_trial_ending'];
const ALERT_LABELS = {
  new_signup:           'New Signups',
  trial_ending:         'Trial Ending Soon',
  payment_received:     'Payment Received',
  inactive:             'Inactive Orgs',
  stuck_onboarding:     'Stuck in Onboarding',
  negative_feedback:    'Negative Feedback',
  impact_signup:        'Impact Plan Signups',
  impact_trial_ending:  'Impact Trial Ending',
};
```

- [ ] **Step 2: Commit**

```bash
cd volunteerflow/backend
git add src/staff/alerts.js
git commit -m "feat: register impact_signup and impact_trial_ending alert types"
```

---

## Task 2: Write failing tests for `checkImpactTrialEnding`

**Files:**
- Modify: `backend/src/__tests__/alertService.test.js`

- [ ] **Step 1: Add the two new test cases at the end of the file**

Append to `backend/src/__tests__/alertService.test.js` (after the `runAlertCleanup` describe block):

```js
describe('checkImpactTrialEnding', () => {
  it('skips insert when a recent impact_trial_ending alert already exists for the org', async () => {
    // runPeriodicAlerts calls 4 check functions in order:
    //   checkTrialEnding   → query 1 (returns empty → no more calls)
    //   checkInactive      → query 2 (returns empty → no more calls)
    //   checkStuckOnboarding → query 3 (returns empty → no more calls)
    //   checkImpactTrialEnding → query 4 (returns 1 org) → query 5 (dedup hit)
    const trialEndDate = new Date(Date.now() + 8 * 86400000).toISOString(); // 8 days out
    const pool = {
      query: jest.fn()
        .mockResolvedValueOnce({ rows: [] }) // checkTrialEnding — no orgs
        .mockResolvedValueOnce({ rows: [] }) // checkInactive — no orgs
        .mockResolvedValueOnce({ rows: [] }) // checkStuckOnboarding — no orgs
        .mockResolvedValueOnce({ rows: [{ org_id: 'org-impact-1', org_name: 'ImpactCo', trial_end_date: trialEndDate }] }) // checkImpactTrialEnding — 1 org
        .mockResolvedValueOnce({ rows: [{ '?column?': 1 }] }) // dedup check — hit
        .mockResolvedValue({ rows: [] }),
    };
    const io = makeMockIo();

    await runPeriodicAlerts(pool, io);

    const insertCalls = pool.query.mock.calls.filter(([sql]) => /INSERT INTO staff_alerts/i.test(sql));
    expect(insertCalls).toHaveLength(0);
  });

  it('inserts impact_trial_ending alert when no recent dedup exists', async () => {
    const trialEndDate = new Date(Date.now() + 8 * 86400000).toISOString(); // 8 days out
    const fakeRow = {
      id: 'uuid-impact-1',
      type: 'impact_trial_ending',
      org_id: 'org-impact-2',
      org_name: 'ImpactOrg',
      message: 'ImpactOrg is on Impact — trial ends soon, reach out on pricing',
      metadata: {},
      created_at: new Date().toISOString(),
      read_at: null,
      read_by: null,
    };
    const pool = {
      query: jest.fn()
        .mockResolvedValueOnce({ rows: [] }) // checkTrialEnding — no orgs
        .mockResolvedValueOnce({ rows: [] }) // checkInactive — no orgs
        .mockResolvedValueOnce({ rows: [] }) // checkStuckOnboarding — no orgs
        .mockResolvedValueOnce({ rows: [{ org_id: 'org-impact-2', org_name: 'ImpactOrg', trial_end_date: trialEndDate }] }) // checkImpactTrialEnding — 1 org
        .mockResolvedValueOnce({ rows: [] })          // dedup check — no hit
        .mockResolvedValueOnce({ rows: [fakeRow] })   // INSERT
        .mockResolvedValue({ rows: [] }),
    };
    const io = makeMockIo();

    await runPeriodicAlerts(pool, io);

    const insertCalls = pool.query.mock.calls.filter(([sql]) => /INSERT INTO staff_alerts/i.test(sql));
    expect(insertCalls).toHaveLength(1);
    const [, params] = insertCalls[0];
    expect(params).toContain('impact_trial_ending');
    expect(params).toContain('org-impact-2');
    expect(io.to).toHaveBeenCalledWith('staff');
  });
});
```

- [ ] **Step 2: Run the tests to confirm they fail**

```bash
cd volunteerflow/backend
npx jest --testPathPattern="alertService" --no-coverage
```

Expected: the two new `checkImpactTrialEnding` tests **FAIL** (function not yet added). Existing tests should still **PASS**.

---

## Task 3: Implement `checkImpactTrialEnding` in `alertService.js`

**Files:**
- Modify: `backend/src/staff/alertService.js`

- [ ] **Step 1: Add `checkImpactTrialEnding` function after `checkStuckOnboarding`**

In `backend/src/staff/alertService.js`, insert the following function after the closing brace of `checkStuckOnboarding` (around line 139, before `async function runPeriodicAlerts`):

```js
async function checkImpactTrialEnding(pool, io) {
  const DEDUP_DAYS = 4;
  const { rows } = await pool.query(`
    SELECT id AS org_id, org_name, trial_end_date
    FROM users
    WHERE role = 'admin'
      AND plan = 'impact'
      AND trial_end_date IS NOT NULL
      AND trial_end_date > NOW()
      AND trial_end_date <= NOW() + INTERVAL '10 days'
  `);

  for (const org of rows) {
    const { rows: dup } = await pool.query(
      `SELECT 1 FROM staff_alerts
       WHERE type = 'impact_trial_ending' AND org_id = $1
         AND created_at > NOW() - ($2::int) * INTERVAL '1 day'
       LIMIT 1`,
      [org.org_id, DEDUP_DAYS]
    );
    if (dup.length) continue;

    const endDate = new Date(org.trial_end_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    await createAlert(pool, io, {
      type: 'impact_trial_ending',
      orgId: org.org_id,
      orgName: org.org_name,
      message: `${org.org_name} is on Impact — trial ends ${endDate}, reach out on pricing`,
      metadata: { trial_end_date: org.trial_end_date, plan: 'impact' },
    });
  }
}
```

- [ ] **Step 2: Wire `checkImpactTrialEnding` into `runPeriodicAlerts`**

The current `runPeriodicAlerts` function is:

```js
async function runPeriodicAlerts(pool, io) {
  await checkTrialEnding(pool, io).catch(err => console.error('[alertService] checkTrialEnding error:', err.message));
  await checkInactive(pool, io).catch(err => console.error('[alertService] checkInactive error:', err.message));
  await checkStuckOnboarding(pool, io).catch(err => console.error('[alertService] checkStuckOnboarding error:', err.message));
}
```

Replace with:

```js
async function runPeriodicAlerts(pool, io) {
  await checkTrialEnding(pool, io).catch(err => console.error('[alertService] checkTrialEnding error:', err.message));
  await checkInactive(pool, io).catch(err => console.error('[alertService] checkInactive error:', err.message));
  await checkStuckOnboarding(pool, io).catch(err => console.error('[alertService] checkStuckOnboarding error:', err.message));
  await checkImpactTrialEnding(pool, io).catch(err => console.error('[alertService] checkImpactTrialEnding error:', err.message));
}
```

- [ ] **Step 3: Run the tests — all should pass**

```bash
cd volunteerflow/backend
npx jest --testPathPattern="alertService" --no-coverage
```

Expected: all tests **PASS**, including the two new `checkImpactTrialEnding` cases.

- [ ] **Step 4: Commit**

```bash
git add src/staff/alertService.js src/__tests__/alertService.test.js
git commit -m "feat: add checkImpactTrialEnding — alerts staff 10 days before impact trial expires"
```

---

## Task 4: Fire `impact_signup` alert in `auth.js`

**Files:**
- Modify: `backend/src/routes/auth.js:89-96`

- [ ] **Step 1: Add the `impact_signup` alert directly after the existing `new_signup` alert**

Find this block in `backend/src/routes/auth.js`:

```js
      // Fire staff alert: new org signed up
      createAlert(pool, io, {
        type: 'new_signup',
        orgId: user.id,
        orgName: user.org_name,
        message: `${user.org_name} just signed up`,
        metadata: { email: user.email, plan: user.plan },
      }).catch(() => {});
```

Replace with:

```js
      // Fire staff alert: new org signed up
      createAlert(pool, io, {
        type: 'new_signup',
        orgId: user.id,
        orgName: user.org_name,
        message: `${user.org_name} just signed up`,
        metadata: { email: user.email, plan: user.plan },
      }).catch(() => {});

      // Impact plan: fire actionable alert so staff can follow up on pricing
      if (user.plan === 'impact') {
        createAlert(pool, io, {
          type: 'impact_signup',
          orgId: user.id,
          orgName: user.org_name,
          message: `Impact plan signup: ${user.org_name} — follow up on pricing`,
          metadata: { email: user.email, plan: 'impact' },
        }).catch(() => {});
      }
```

- [ ] **Step 2: Run the full backend test suite to check nothing broke**

```bash
cd volunteerflow/backend
npx jest --no-coverage
```

Expected: all tests **PASS**.

- [ ] **Step 3: Commit**

```bash
git add src/routes/auth.js
git commit -m "feat: fire impact_signup staff alert on Impact plan registration"
```

---

## Task 5: Smoke test end-to-end

- [ ] **Step 1: Verify `ALERT_TYPES` includes both new types**

```bash
grep "impact_signup\|impact_trial_ending" volunteerflow/backend/src/staff/alerts.js
```

Expected output (2 matches in `ALERT_TYPES` array, 2 in `ALERT_LABELS`):
```
const ALERT_TYPES = [..., 'impact_signup', 'impact_trial_ending'];
  impact_signup:        'Impact Plan Signups',
  impact_trial_ending:  'Impact Trial Ending',
```

- [ ] **Step 2: Verify `runPeriodicAlerts` calls all four check functions**

```bash
grep "check.*pool" volunteerflow/backend/src/staff/alertService.js
```

Expected — four lines, one per checker:
```
  await checkTrialEnding(pool, io)...
  await checkInactive(pool, io)...
  await checkStuckOnboarding(pool, io)...
  await checkImpactTrialEnding(pool, io)...
```

- [ ] **Step 3: Run full test suite one final time**

```bash
cd volunteerflow/backend
npx jest --no-coverage
```

Expected: all tests **PASS**.

- [ ] **Step 4: Final commit if anything was left unstaged**

```bash
cd g:/volunteerflow-project
git status
# commit any remaining changes
```
