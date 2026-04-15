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
