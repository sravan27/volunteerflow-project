'use strict';

const { createAlert } = require('../staff/alertService');

function makeMockPool(rows = []) {
  return { query: jest.fn().mockResolvedValue({ rows }) };
}

function makeMockIo() {
  const emit = jest.fn();
  const to = jest.fn().mockReturnValue({ emit });
  return { to, emit };
}

describe('createAlert', () => {
  it('inserts an alert row and emits staff:alert:new', async () => {
    const fakeRow = {
      id: 'uuid-1',
      type: 'new_signup',
      org_id: 'org-uuid-1',
      org_name: 'Acme Corp',
      message: 'Acme Corp just signed up',
      metadata: {},
      created_at: new Date().toISOString(),
      read_at: null,
      read_by: null,
    };
    const pool = makeMockPool([fakeRow]);
    const io = makeMockIo();

    const result = await createAlert(pool, io, {
      type: 'new_signup',
      orgId: 'org-uuid-1',
      orgName: 'Acme Corp',
      message: 'Acme Corp just signed up',
      metadata: { email: 'admin@acme.com' },
    });

    expect(pool.query).toHaveBeenCalledTimes(1);
    const [sql, params] = pool.query.mock.calls[0];
    expect(sql).toMatch(/INSERT INTO staff_alerts/i);
    expect(params).toContain('new_signup');
    expect(params).toContain('Acme Corp just signed up');

    expect(io.to).toHaveBeenCalledWith('staff');
    expect(io.to('staff').emit).toHaveBeenCalledWith(
      'staff:alert:new',
      expect.objectContaining({ type: 'new_signup', orgName: 'Acme Corp' })
    );

    expect(result).toEqual(fakeRow);
  });

  it('skips emit when io is null', async () => {
    const fakeRow = { id: 'uuid-2', type: 'inactive', org_id: null, org_name: null, message: 'test', metadata: {}, created_at: new Date().toISOString(), read_at: null, read_by: null };
    const pool = makeMockPool([fakeRow]);

    const result = await createAlert(pool, null, { type: 'inactive', orgId: null, orgName: null, message: 'test' });
    expect(result).toEqual(fakeRow);
  });

  it('returns undefined and does not throw on db error', async () => {
    const pool = { query: jest.fn().mockRejectedValue(new Error('db down')) };
    const io = makeMockIo();

    const result = await createAlert(pool, io, { type: 'new_signup', orgId: 'org-1', orgName: 'X', message: 'y' });
    expect(result).toBeUndefined();
    expect(io.to).not.toHaveBeenCalled();
  });
});

const { runPeriodicAlerts } = require('../staff/alertService');

describe('runPeriodicAlerts dedup', () => {
  it('skips insert when a recent alert of same type+org already exists', async () => {
    const pool = {
      query: jest.fn()
        .mockResolvedValueOnce({ rows: [{ org_id: 'org-1', org_name: 'TestOrg', trial_end_date: new Date(Date.now() + 2 * 86400000).toISOString() }] })
        .mockResolvedValueOnce({ rows: [{ '?column?': 1 }] })  // dedup hit
        .mockResolvedValue({ rows: [] }),
    };
    const io = makeMockIo();

    await runPeriodicAlerts(pool, io);

    const insertCalls = pool.query.mock.calls.filter(([sql]) => /INSERT INTO staff_alerts/i.test(sql));
    expect(insertCalls).toHaveLength(0);
  });

  it('inserts when no recent alert exists for that type+org', async () => {
    const trialEndDate = new Date(Date.now() + 2 * 86400000).toISOString();
    const fakeRow = { id: 'uuid-x', type: 'trial_ending', org_id: 'org-2', org_name: 'NewOrg', message: 'trial ending', metadata: {}, created_at: new Date().toISOString(), read_at: null, read_by: null };
    const pool = {
      query: jest.fn()
        .mockResolvedValueOnce({ rows: [{ org_id: 'org-2', org_name: 'NewOrg', trial_end_date: trialEndDate }] })
        .mockResolvedValueOnce({ rows: [] })          // dedup check — no rows
        .mockResolvedValueOnce({ rows: [fakeRow] })   // INSERT
        .mockResolvedValue({ rows: [] }),
    };
    const io = makeMockIo();

    await runPeriodicAlerts(pool, io);

    const insertCalls = pool.query.mock.calls.filter(([sql]) => /INSERT INTO staff_alerts/i.test(sql));
    expect(insertCalls).toHaveLength(1);
    expect(io.to).toHaveBeenCalledWith('staff');
  });
});

const { runAlertCleanup } = require('../staff/alertService');

describe('runAlertCleanup', () => {
  it('deletes read alerts older than retention days from system_settings', async () => {
    const pool = {
      query: jest.fn()
        .mockResolvedValueOnce({ rows: [{ value: 30 }] })
        .mockResolvedValueOnce({ rows: [] }),
    };

    await runAlertCleanup(pool);

    expect(pool.query).toHaveBeenCalledTimes(2);
    const [deleteSql, deleteParams] = pool.query.mock.calls[1];
    expect(deleteSql).toMatch(/DELETE FROM staff_alerts/i);
    expect(deleteParams[0]).toBe(30);
  });

  it('defaults to 30 days when no setting exists', async () => {
    const pool = {
      query: jest.fn()
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [] }),
    };

    await runAlertCleanup(pool);

    const [, params] = pool.query.mock.calls[1];
    expect(params[0]).toBe(30);
  });
});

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
