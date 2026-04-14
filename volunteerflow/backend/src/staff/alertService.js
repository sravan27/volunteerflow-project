'use strict';

const crypto = require('crypto');

/**
 * createAlert — insert a staff alert and emit to the /staff socket room.
 * Never throws: errors are caught and logged internally.
 *
 * @param {object} pool  pg Pool
 * @param {object|null} io  socket.io /staff namespace (or null to skip emit)
 * @param {{ type: string, orgId?: string|null, orgName?: string|null, message: string, metadata?: object }} opts
 * @returns {Promise<object|undefined>} the inserted row, or undefined on error
 */
async function createAlert(pool, io, { type, orgId = null, orgName = null, message, metadata = {} }) {
  try {
    const id = crypto.randomUUID();
    const { rows } = await pool.query(
      `INSERT INTO staff_alerts (id, type, org_id, org_name, message, metadata)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [id, type, orgId || null, orgName || null, message, JSON.stringify(metadata)]
    );
    const alert = rows[0];
    if (io) {
      io.to('staff').emit('staff:alert:new', {
        id: alert.id,
        type: alert.type,
        orgName: alert.org_name,
        message: alert.message,
        created_at: alert.created_at,
      });
    }
    return alert;
  } catch (err) {
    console.error('[alertService] createAlert error:', err.message);
    return undefined;
  }
}

async function checkTrialEnding(pool, io) {
  const DEDUP_DAYS = 3;
  const { rows } = await pool.query(`
    SELECT id AS org_id, org_name, trial_end_date
    FROM users
    WHERE role = 'admin'
      AND status = 'trial'
      AND trial_end_date IS NOT NULL
      AND trial_end_date > NOW()
      AND trial_end_date <= NOW() + INTERVAL '3 days'
  `);

  for (const org of rows) {
    const { rows: dup } = await pool.query(
      `SELECT 1 FROM staff_alerts
       WHERE type = 'trial_ending' AND org_id = $1
         AND created_at > NOW() - ($2::int) * INTERVAL '1 day'
       LIMIT 1`,
      [org.org_id, DEDUP_DAYS]
    );
    if (dup.length) continue;

    const endDate = new Date(org.trial_end_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    await createAlert(pool, io, {
      type: 'trial_ending',
      orgId: org.org_id,
      orgName: org.org_name,
      message: `${org.org_name} trial ends on ${endDate}`,
      metadata: { trial_end_date: org.trial_end_date },
    });
  }
}

async function checkInactive(pool, io) {
  const DEDUP_DAYS = 7;
  const { rows } = await pool.query(`
    SELECT id AS org_id, org_name, activity_score, last_login
    FROM users
    WHERE role = 'admin'
      AND activity_score < 20
      AND last_login IS NOT NULL
      AND last_login < NOW() - INTERVAL '14 days'
  `);

  for (const org of rows) {
    const { rows: dup } = await pool.query(
      `SELECT 1 FROM staff_alerts
       WHERE type = 'inactive' AND org_id = $1
         AND created_at > NOW() - ($2::int) * INTERVAL '1 day'
       LIMIT 1`,
      [org.org_id, DEDUP_DAYS]
    );
    if (dup.length) continue;

    const lastLogin = new Date(org.last_login).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    await createAlert(pool, io, {
      type: 'inactive',
      orgId: org.org_id,
      orgName: org.org_name,
      message: `${org.org_name} is inactive (score: ${org.activity_score}, last login: ${lastLogin})`,
      metadata: { activity_score: org.activity_score, last_login: org.last_login },
    });
  }
}

async function checkStuckOnboarding(pool, io) {
  const DEDUP_DAYS = 14;
  const { rows } = await pool.query(`
    SELECT u.id AS org_id, u.org_name,
      (SELECT COUNT(*)::int FROM org_onboarding_progress op
       WHERE op.org_id = u.id AND op.completed = true) AS steps_done
    FROM users u
    WHERE u.role = 'admin'
      AND u.created_at < NOW() - INTERVAL '7 days'
      AND u.onboarding_status = 'setup_in_progress'
      AND (
        SELECT COUNT(*) FROM org_onboarding_progress
        WHERE org_id = u.id AND completed = true
      ) < 3
  `);

  for (const org of rows) {
    const { rows: dup } = await pool.query(
      `SELECT 1 FROM staff_alerts
       WHERE type = 'stuck_onboarding' AND org_id = $1
         AND created_at > NOW() - ($2::int) * INTERVAL '1 day'
       LIMIT 1`,
      [org.org_id, DEDUP_DAYS]
    );
    if (dup.length) continue;

    await createAlert(pool, io, {
      type: 'stuck_onboarding',
      orgId: org.org_id,
      orgName: org.org_name,
      message: `${org.org_name} has completed only ${org.steps_done}/5 onboarding steps after 7+ days`,
      metadata: { steps_done: org.steps_done },
    });
  }
}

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

async function runPeriodicAlerts(pool, io) {
  await checkTrialEnding(pool, io).catch(err => console.error('[alertService] checkTrialEnding error:', err.message));
  await checkInactive(pool, io).catch(err => console.error('[alertService] checkInactive error:', err.message));
  await checkStuckOnboarding(pool, io).catch(err => console.error('[alertService] checkStuckOnboarding error:', err.message));
  await checkImpactTrialEnding(pool, io).catch(err => console.error('[alertService] checkImpactTrialEnding error:', err.message));
}

async function runAlertCleanup(pool) {
  const { rows } = await pool.query(
    `SELECT value FROM system_settings WHERE key = 'alert_retention_days'`
  );
  const val = rows[0]?.value;
  const retentionDays = (typeof val === 'number' ? val : parseInt(String(val ?? ''), 10)) || 30;

  await pool.query(
    `DELETE FROM staff_alerts
     WHERE read_at IS NOT NULL
       AND read_at < NOW() - ($1::int) * INTERVAL '1 day'`,
    [retentionDays]
  );
}

module.exports = { createAlert, runPeriodicAlerts, runAlertCleanup };
