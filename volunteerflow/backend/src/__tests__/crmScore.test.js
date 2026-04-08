'use strict';

const { computeScore } = require('../staff/crmScore');

function makeMockPool(responses) {
  let i = 0;
  return { query: jest.fn().mockImplementation(() => Promise.resolve(responses[i++])) };
}

describe('computeScore', () => {
  it('calculates correct score from known inputs', async () => {
    const lastLoginDate = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
    const mockPool = makeMockPool([
      { rows: [{ count: '5' }] },
      { rows: [{ count: '3' }] },
      { rows: [{ count: '10' }] },
      { rows: [{ last_login: lastLoginDate }] },
      { rows: [{ count: '7' }] },
    ]);
    // 12.5 + 15 + 10 + 20 + 7 = 64.5 → rounds to 65
    const score = await computeScore(mockPool, 'org-uuid-1');
    expect(score).toBe(65);
  });

  it('caps score at 100 when all factors are maxed', async () => {
    const lastLoginDate = new Date(Date.now() - 1 * 60 * 60 * 1000).toISOString();
    const mockPool = makeMockPool([
      { rows: [{ count: '100' }] },
      { rows: [{ count: '100' }] },
      { rows: [{ count: '100' }] },
      { rows: [{ last_login: lastLoginDate }] },
      { rows: [{ count: '100' }] },
    ]);
    const score = await computeScore(mockPool, 'org-uuid-2');
    expect(score).toBe(100);
  });

  it('returns 0 when org has no activity and never logged in', async () => {
    const mockPool = makeMockPool([
      { rows: [{ count: '0' }] },
      { rows: [{ count: '0' }] },
      { rows: [{ count: '0' }] },
      { rows: [{ last_login: null }] },
      { rows: [{ count: '0' }] },
    ]);
    const score = await computeScore(mockPool, 'org-uuid-3');
    expect(score).toBe(0);
  });

  it('scores login recency correctly', async () => {
    async function scoreWithLogin(daysAgo) {
      const loginDate = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000).toISOString();
      const pool = makeMockPool([
        { rows: [{ count: '0' }] },
        { rows: [{ count: '0' }] },
        { rows: [{ count: '0' }] },
        { rows: [{ last_login: loginDate }] },
        { rows: [{ count: '0' }] },
      ]);
      return computeScore(pool, 'org');
    }

    expect(await scoreWithLogin(1)).toBe(20);
    expect(await scoreWithLogin(5)).toBe(15);
    expect(await scoreWithLogin(10)).toBe(10);
    expect(await scoreWithLogin(20)).toBe(5);
    expect(await scoreWithLogin(40)).toBe(0);
  });
});
