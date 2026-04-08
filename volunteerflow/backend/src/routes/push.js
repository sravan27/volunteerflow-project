'use strict';
const express = require('express');

module.exports = function createPushRouter({
  pool,
  requireAuth,
}) {
  const router = express.Router();

  // POST /api/push/subscribe
  router.post('/subscribe', requireAuth, async (req, res) => {
    try {
      const { endpoint, keys } = req.body;
      const p256dh = keys?.p256dh;
      const auth   = keys?.auth;
      if (!endpoint || !p256dh || !auth) {
        return res.status(400).json({ success: false, error: 'endpoint, keys.p256dh, and keys.auth are required' });
      }
      const subscriberId = req.user.volunteer_id || req.user.sub;
      const orgId        = req.orgId;
      await pool.query(
        `INSERT INTO push_subscriptions (volunteer_id, org_id, endpoint, p256dh, auth)
         VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (endpoint) DO UPDATE SET p256dh=$4, auth=$5`,
        [subscriberId, orgId, endpoint, p256dh, auth],
      );
      res.json({ success: true });
    } catch (err) {
      console.error('POST /api/push/subscribe error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to save push subscription' });
    }
  });

  // DELETE /api/push/unsubscribe
  router.delete('/unsubscribe', requireAuth, async (req, res) => {
    try {
      const { endpoint } = req.body;
      if (!endpoint) return res.status(400).json({ success: false, error: 'endpoint is required' });
      await pool.query('DELETE FROM push_subscriptions WHERE endpoint=$1', [endpoint]);
      res.json({ success: true });
    } catch (err) {
      console.error('DELETE /api/push/unsubscribe error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to remove push subscription' });
    }
  });

  // GET /api/push/vapid-public-key
  router.get('/vapid-public-key', (req, res) => {
    res.json({ key: process.env.VAPID_PUBLIC_KEY || '' });
  });

  return router;
};
