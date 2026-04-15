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
