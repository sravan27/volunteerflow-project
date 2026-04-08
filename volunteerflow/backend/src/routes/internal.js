'use strict';
const express = require('express');

module.exports = function createInternalRouter({
  pool,
  requireInternalSecret,
  checkAndAwardMilestones,
  processScheduledMessages,
  processAutoReminders,
  processScheduledReports,
}) {
  const router = express.Router();

  // POST /api/internal/webhook/hours-log
  router.post('/webhook/hours-log', requireInternalSecret, async (req, res) => {
    try {
      const row = req.body?.record;
      if (!row?.volunteer_id || !row?.org_id) return res.json({ ok: true });
      await checkAndAwardMilestones(pool, row.org_id, row.volunteer_id);
      res.json({ ok: true });
    } catch (err) {
      console.error('[webhook] hours-log milestone check error:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  // POST /api/internal/cron/scheduled-messages
  router.post('/cron/scheduled-messages', requireInternalSecret, async (req, res) => {
    try {
      await processScheduledMessages();
      res.json({ ok: true });
    } catch (err) {
      console.error('[cron] scheduled-messages error:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  // POST /api/internal/cron/auto-reminders
  router.post('/cron/auto-reminders', requireInternalSecret, async (req, res) => {
    try {
      await processAutoReminders();
      res.json({ ok: true });
    } catch (err) {
      console.error('[cron] auto-reminders error:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  // POST /api/internal/cron/scheduled-reports
  router.post('/cron/scheduled-reports', requireInternalSecret, async (req, res) => {
    try {
      await processScheduledReports();
      res.json({ ok: true });
    } catch (err) {
      console.error('[cron] scheduled-reports error:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  return router;
};
