'use strict';

async function computeScore(pool, orgId) {
  const windowStart = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  const [volunteersRes, eventsRes, applicationsRes, orgRes, hoursRes] = await Promise.all([
    pool.query(
      `SELECT COUNT(*) FROM volunteers WHERE org_id = $1 AND created_at >= $2`,
      [orgId, windowStart]
    ),
    pool.query(
      `SELECT COUNT(*) FROM events WHERE org_id = $1 AND created_at >= $2`,
      [orgId, windowStart]
    ),
    pool.query(
      `SELECT COUNT(*) FROM applications a
       JOIN events e ON a.event_id = e.id
       WHERE e.org_id = $1
         AND a.status IN ('approved', 'rejected')
         AND a.updated_at >= $2`,
      [orgId, windowStart]
    ),
    pool.query(
      `SELECT last_login FROM users WHERE id = $1`,
      [orgId]
    ),
    pool.query(
      `SELECT COUNT(*) FROM volunteer_hours_log WHERE org_id = $1 AND date >= $2`,
      [orgId, windowStart]
    ),
  ]);

  const volunteersAdded       = parseInt(volunteersRes.rows[0].count, 10);
  const eventsCreated         = parseInt(eventsRes.rows[0].count, 10);
  const applicationsProcessed = parseInt(applicationsRes.rows[0].count, 10);
  const lastLogin             = orgRes.rows[0]?.last_login ?? null;
  const hoursLogged           = parseInt(hoursRes.rows[0].count, 10);

  const volunteerScore   = (Math.min(volunteersAdded, 10) / 10) * 25;
  const eventScore       = (Math.min(eventsCreated, 5) / 5) * 25;
  const applicationScore = (Math.min(applicationsProcessed, 20) / 20) * 20;
  const hoursScore       = (Math.min(hoursLogged, 10) / 10) * 10;

  let loginScore = 0;
  if (lastLogin) {
    const daysSinceLogin = (Date.now() - new Date(lastLogin).getTime()) / (1000 * 60 * 60 * 24);
    if      (daysSinceLogin < 3)  loginScore = 20;
    else if (daysSinceLogin < 7)  loginScore = 15;
    else if (daysSinceLogin < 14) loginScore = 10;
    else if (daysSinceLogin < 30) loginScore = 5;
  }

  return Math.min(100, Math.round(volunteerScore + eventScore + applicationScore + loginScore + hoursScore));
}

async function refreshOrgScore(pool, orgId) {
  const score = await computeScore(pool, orgId);
  await pool.query(
    `UPDATE users SET activity_score = $1, activity_score_updated_at = NOW() WHERE id = $2`,
    [score, orgId]
  );
  return score;
}

async function refreshAllScores(pool) {
  const { rows } = await pool.query(
    `SELECT id FROM users WHERE status NOT IN ('cancelled') ORDER BY id`
  );

  const BATCH = 50;
  for (let i = 0; i < rows.length; i += BATCH) {
    const batch = rows.slice(i, i + BATCH);
    await Promise.all(batch.map(row => refreshOrgScore(pool, row.id)));
  }

  return rows.length;
}

module.exports = { computeScore, refreshOrgScore, refreshAllScores };
