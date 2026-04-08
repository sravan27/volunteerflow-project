'use strict';

const { computeAutoTags } = require('../staff/crmAutoTags');

function daysFromNow(days) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

function daysAgo(days) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

describe('computeAutoTags', () => {
  it('returns Trial Ending Soon when trial ends within 3 days', () => {
    const org = { status: 'trial', trial_end_date: daysFromNow(2), activity_score: 0, last_login: null, paid_status: false };
    const tags = computeAutoTags(org);
    expect(tags.map(t => t.name)).toContain('Trial Ending Soon');
  });

  it('does not return Trial Ending Soon when trial ends in 5 days', () => {
    const org = { status: 'trial', trial_end_date: daysFromNow(5), activity_score: 0, last_login: null, paid_status: false };
    const tags = computeAutoTags(org);
    expect(tags.map(t => t.name)).not.toContain('Trial Ending Soon');
  });

  it('does not return Trial Ending Soon when status is not trial', () => {
    const org = { status: 'active', trial_end_date: daysFromNow(1), activity_score: 0, last_login: null, paid_status: true };
    const tags = computeAutoTags(org);
    expect(tags.map(t => t.name)).not.toContain('Trial Ending Soon');
  });

  it('returns Inactive when score < 20 and last login > 14 days ago', () => {
    const org = { status: 'active', trial_end_date: null, activity_score: 10, last_login: daysAgo(20), paid_status: false };
    const tags = computeAutoTags(org);
    expect(tags.map(t => t.name)).toContain('Inactive');
  });

  it('does not return Inactive when last login is recent', () => {
    const org = { status: 'active', trial_end_date: null, activity_score: 10, last_login: daysAgo(5), paid_status: false };
    const tags = computeAutoTags(org);
    expect(tags.map(t => t.name)).not.toContain('Inactive');
  });

  it('returns High Value when paid and score >= 70', () => {
    const org = { status: 'active', trial_end_date: null, activity_score: 80, last_login: daysAgo(1), paid_status: true };
    const tags = computeAutoTags(org);
    expect(tags.map(t => t.name)).toContain('High Value');
  });

  it('returns Hot Lead when trial and score >= 50', () => {
    const org = { status: 'trial', trial_end_date: daysFromNow(10), activity_score: 60, last_login: daysAgo(1), paid_status: false };
    const tags = computeAutoTags(org);
    expect(tags.map(t => t.name)).toContain('Hot Lead');
  });

  it('all tags have auto: true', () => {
    const org = { status: 'trial', trial_end_date: daysFromNow(1), activity_score: 60, last_login: daysAgo(1), paid_status: true };
    const tags = computeAutoTags(org);
    expect(tags.every(t => t.auto === true)).toBe(true);
  });

  it('returns empty array for a normal healthy active org', () => {
    const org = { status: 'active', trial_end_date: null, activity_score: 55, last_login: daysAgo(3), paid_status: false };
    const tags = computeAutoTags(org);
    expect(tags).toHaveLength(0);
  });
});
