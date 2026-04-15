'use strict';

const { trackEvent } = require('../services/analyticsTracker');

describe('trackEvent', () => {
  it('inserts a row into analytics_events with correct fields', async () => {
    const pool = { query: jest.fn().mockResolvedValue({ rows: [] }) };
    await trackEvent(pool, 'org_001', 'user_001', 'event_created', { eventId: 'evt_x' });

    // setImmediate fires before jest timer flush — wait a tick
    await new Promise(r => setImmediate(r));

    expect(pool.query).toHaveBeenCalledTimes(1);
    const [sql, params] = pool.query.mock.calls[0];
    expect(sql).toMatch(/INSERT INTO analytics_events/);
    expect(params).toEqual(['org_001', 'user_001', 'event_created', { eventId: 'evt_x' }]);
  });

  it('accepts null userId', async () => {
    const pool = { query: jest.fn().mockResolvedValue({ rows: [] }) };
    await trackEvent(pool, 'org_001', null, 'organization_created', {});
    await new Promise(r => setImmediate(r));
    const [, params] = pool.query.mock.calls[0];
    expect(params[1]).toBeNull();
  });

  it('accepts missing metadata defaulting to empty object', async () => {
    const pool = { query: jest.fn().mockResolvedValue({ rows: [] }) };
    await trackEvent(pool, 'org_001', 'user_001', 'user_login');
    await new Promise(r => setImmediate(r));
    const [, params] = pool.query.mock.calls[0];
    expect(params[3]).toEqual({});
  });

  it('does not throw if pool.query rejects', async () => {
    const pool = { query: jest.fn().mockRejectedValue(new Error('DB down')) };
    expect(() => trackEvent(pool, 'org_001', null, 'user_login')).not.toThrow();
    await new Promise(r => setImmediate(r));
    // No assertion needed — just must not throw
  });
});

describe('_ownerGuard middleware', () => {
  function makeReq(isSystemOwner) {
    return { staff: { staffId: 'staff_001', isSystemOwner } };
  }
  function makeRes() {
    return {
      statusCode: null,
      body: null,
      status(code) { this.statusCode = code; return this; },
      json(b) { this.body = b; return this; },
    };
  }

  it('calls next() when isSystemOwner is true', () => {
    const { _ownerGuard } = require('../staff/middleware');
    const req = makeReq(true);
    const res = makeRes();
    const next = jest.fn();
    _ownerGuard(req, res, next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(res.statusCode).toBeNull();
  });

  it('returns 403 when isSystemOwner is false', () => {
    const { _ownerGuard } = require('../staff/middleware');
    const req = makeReq(false);
    const res = makeRes();
    const next = jest.fn();
    _ownerGuard(req, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(403);
  });

  it('returns 403 when isSystemOwner is missing', () => {
    const { _ownerGuard } = require('../staff/middleware');
    const req = { staff: { staffId: 'staff_001' } };
    const res = makeRes();
    const next = jest.fn();
    _ownerGuard(req, res, next);
    expect(res.statusCode).toBe(403);
  });
});

const {
  queryOverview, queryRevenue, queryHealth, queryAcquisition,
  queryFinancial, queryPlatform, computeHealthScores, VALID_OWNER_RANGES,
} = require('../staff/owner');

function makeOwnerPool(rows = [{}]) {
  return { query: jest.fn().mockResolvedValue({ rows }) };
}

describe('VALID_OWNER_RANGES', () => {
  it('includes 7d, 30d, 90d, 12m', () => {
    expect(VALID_OWNER_RANGES).toEqual(expect.arrayContaining(['7d','30d','90d','12m']));
  });
});

describe('queryOverview', () => {
  it('returns correct shape', async () => {
    const row = {
      total_active: 5, total_trials: 2, new_signups: 3, churned: 1,
      mrr_cents: 20000, avg_health_score: 72,
      org_health: [{ status: 'active', n: 5 }],
      signups_series: [{ period: '2026-04', value: 3 }],
      mrr_series: [{ period: '2026-04', value: 20000 }],
      plan_series: [{ period: '2026-04', discover: 3, grow: 2 }],
      recent_events: [{ event_type: 'event_created', org_name: 'Org A', created_at: '2026-04-01' }],
    };
    const pool = makeOwnerPool([row]);
    const result = await queryOverview(pool, '30d');
    expect(result.snapshot.total_active).toBe(5);
    expect(result.snapshot.mrr_cents).toBe(20000);
    expect(result.recent_events).toHaveLength(1);
  });

  it('rejects invalid range', async () => {
    const pool = makeOwnerPool();
    await expect(queryOverview(pool, 'bad')).rejects.toThrow('Invalid range');
  });
});

describe('queryRevenue', () => {
  it('returns revenue breakdown shape with ARR and delta', async () => {
    const row = {
      mrr_cents: 30000, prev_mrr_cents: 25000,
      by_plan: [{ plan: 'grow', count: 3, mrr_cents: 20000 }],
      by_cycle: [{ cycle: 'monthly', count: 4, mrr_cents: 30000 }],
      invoice_series: [],
      top_orgs: [],
    };
    const pool = makeOwnerPool([row]);
    const result = await queryRevenue(pool, '30d');
    expect(result.mrr_cents).toBe(30000);
    expect(result.arr_cents).toBe(360000);
    expect(result.mrr_delta_pct).toBeCloseTo(20, 0);
  });
});

describe('computeHealthScores', () => {
  it('calls pool.query at least once', async () => {
    const pool = { query: jest.fn().mockResolvedValue({ rows: [] }) };
    await computeHealthScores(pool);
    expect(pool.query.mock.calls.length).toBeGreaterThanOrEqual(1);
  });
});
