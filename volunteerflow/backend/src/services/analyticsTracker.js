'use strict';

/**
 * trackEvent — fire-and-forget analytics event insertion.
 * Never blocks the calling request. Errors are logged but not propagated.
 *
 * @param {object} pool     - pg Pool
 * @param {string} orgId    - users.id of the org
 * @param {string|null} userId - the user who triggered the event (or null)
 * @param {string} eventType - e.g. 'event_created', 'user_login'
 * @param {object} [metadata={}] - arbitrary JSON payload
 */
function trackEvent(pool, orgId, userId = null, eventType, metadata = {}) {
  setImmediate(() => {
    pool.query(
      `INSERT INTO analytics_events (org_id, user_id, event_type, metadata)
       VALUES ($1, $2, $3, $4)`,
      [orgId, userId ?? null, eventType, metadata],
    ).catch(err => {
      console.error('[analytics] trackEvent failed:', err.message);
    });
  });
}

module.exports = { trackEvent };
