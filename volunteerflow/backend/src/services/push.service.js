const webPush = require('web-push');
const { pool } = require('../db');

if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
  webPush.setVapidDetails(
    'mailto:' + (process.env.VAPID_EMAIL || 'admin@volunteerflow.us'),
    process.env.VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY,
  );
}

async function sendPush(orgId, volunteerId, payload) {
  const { rows } = await pool.query(
    'SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE volunteer_id=$1 AND org_id=$2',
    [volunteerId, orgId],
  );
  const results = await Promise.allSettled(
    rows.map(sub =>
      webPush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify(payload),
      ),
    ),
  );
  // Remove expired subscriptions (410 Gone)
  for (let i = 0; i < results.length; i++) {
    if (results[i].status === 'rejected' && results[i].reason?.statusCode === 410) {
      await pool.query('DELETE FROM push_subscriptions WHERE endpoint=$1', [rows[i].endpoint]).catch(() => {});
    }
  }
}

async function broadcastPush(orgId, payload) {
  const { rows } = await pool.query(
    'SELECT DISTINCT ON (volunteer_id) volunteer_id, endpoint, p256dh, auth FROM push_subscriptions WHERE org_id=$1',
    [orgId],
  );
  await Promise.allSettled(
    rows.map(sub =>
      webPush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify(payload),
      ).catch(async err => {
        if (err.statusCode === 410) {
          await pool.query('DELETE FROM push_subscriptions WHERE endpoint=$1', [sub.endpoint]).catch(() => {});
        }
      }),
    ),
  );
}

module.exports = { sendPush, broadcastPush };
