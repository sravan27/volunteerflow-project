'use strict';
const { buildVettingPatch } = require('../lib/vettingPatch');

describe('buildVettingPatch', () => {
  test('empty body yields no columns and no error', () => {
    const out = buildVettingPatch({});
    expect(out.error).toBeUndefined();
    expect(out.columns).toEqual({});
  });

  test('plain status update passes through', () => {
    const out = buildVettingPatch({ status: 'APPROVED' });
    expect(out.columns).toEqual({ status: 'APPROVED' });
  });

  test('vettingStage approved coerces status to APPROVED', () => {
    const out = buildVettingPatch({ vettingStage: 'approved' });
    expect(out.columns.vetting_stage).toBe('approved');
    expect(out.columns.status).toBe('APPROVED');
  });

  test('vettingStage rejected coerces status to REJECTED', () => {
    const out = buildVettingPatch({ vettingStage: 'rejected' });
    expect(out.columns.status).toBe('REJECTED');
  });

  test('non-terminal stage leaves status untouched', () => {
    const out = buildVettingPatch({ vettingStage: 'screening' });
    expect(out.columns.vetting_stage).toBe('screening');
    expect(out.columns.status).toBeUndefined();
  });

  test('rating is clamped to 1..5 and coerced to int', () => {
    expect(buildVettingPatch({ rating: 9 }).columns.rating).toBe(5);
    expect(buildVettingPatch({ rating: 0 }).columns.rating).toBe(1);
    expect(buildVettingPatch({ rating: '3' }).columns.rating).toBe(3);
  });

  test('rating null clears the column', () => {
    expect(buildVettingPatch({ rating: null }).columns.rating).toBeNull();
  });

  test('flagged coerced to boolean', () => {
    expect(buildVettingPatch({ flagged: true }).columns.flagged).toBe(true);
  });

  test('notes serialized to a JSON string, capped at 200', () => {
    const many = Array.from({ length: 250 }, (_, i) => ({ id: `n${i}`, author: 'a', body: 'b', createdAt: 'd' }));
    const out = buildVettingPatch({ notes: many });
    const parsed = JSON.parse(out.columns.notes);
    expect(parsed).toHaveLength(200);
  });

  test('invalid status -> error', () => {
    expect(buildVettingPatch({ status: 'MAYBE' }).error).toMatch(/status/);
  });

  test('invalid vettingStage -> error', () => {
    expect(buildVettingPatch({ vettingStage: 'pondering' }).error).toMatch(/stage/i);
  });
});
