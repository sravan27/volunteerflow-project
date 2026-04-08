'use strict';

const AUTO_TAG_DEFS = {
  TRIAL_ENDING: { id: 'auto-trial-ending-soon', name: 'Trial Ending Soon', color: '#f59e0b' },
  INACTIVE:     { id: 'auto-inactive',          name: 'Inactive',          color: '#6b7280' },
  HIGH_VALUE:   { id: 'auto-high-value',        name: 'High Value',        color: '#10b981' },
  HOT_LEAD:     { id: 'auto-hot-lead',          name: 'Hot Lead',          color: '#ef4444' },
};

function computeAutoTags(org) {
  const tags = [];
  const now = Date.now();

  if (org.status === 'trial' && org.trial_end_date) {
    const msUntilExpiry = new Date(org.trial_end_date).getTime() - now;
    const daysUntilExpiry = msUntilExpiry / (1000 * 60 * 60 * 24);
    if (daysUntilExpiry >= 0 && daysUntilExpiry <= 3) {
      tags.push({ ...AUTO_TAG_DEFS.TRIAL_ENDING, auto: true });
    }
  }

  const score = org.activity_score ?? 0;
  if (score < 20) {
    const daysSinceLogin = org.last_login
      ? (now - new Date(org.last_login).getTime()) / (1000 * 60 * 60 * 24)
      : Infinity;
    if (daysSinceLogin > 14) {
      tags.push({ ...AUTO_TAG_DEFS.INACTIVE, auto: true });
    }
  }

  if (org.paid_status && score >= 70) {
    tags.push({ ...AUTO_TAG_DEFS.HIGH_VALUE, auto: true });
  }

  if (org.status === 'trial' && score >= 50) {
    tags.push({ ...AUTO_TAG_DEFS.HOT_LEAD, auto: true });
  }

  return tags;
}

module.exports = { computeAutoTags };
