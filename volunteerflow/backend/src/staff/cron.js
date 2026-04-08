'use strict';

const cron = require('node-cron');
const { refreshAllScores } = require('./crmScore');
const { runPeriodicAlerts, runAlertCleanup } = require('./alertService');

function startCronJobs(pool, io) {
  cron.schedule('0 2 * * *', async () => {
    const start = Date.now();
    console.log('[cron] Starting nightly activity score refresh...');
    try {
      const count = await refreshAllScores(pool);
      console.log(`[cron] Activity score refresh complete — ${count} orgs updated in ${Date.now() - start}ms`);
    } catch (err) {
      console.error('[cron] Activity score refresh failed:', err.message);
    }
  });

  cron.schedule('*/15 * * * *', async () => {
    console.log('[cron] Running periodic alerts check...');
    try {
      await runPeriodicAlerts(pool, io);
      console.log('[cron] Periodic alerts check complete');
    } catch (err) {
      console.error('[cron] Periodic alerts check failed:', err.message);
    }
  });

  cron.schedule('0 3 * * *', async () => {
    console.log('[cron] Running nightly alert cleanup...');
    try {
      await runAlertCleanup(pool);
      console.log('[cron] Nightly alert cleanup complete');
    } catch (err) {
      console.error('[cron] Nightly alert cleanup failed:', err.message);
    }
  });

  console.log('[cron] Scheduled: nightly activity score refresh at 02:00');
  console.log('[cron] Scheduled: periodic alerts check every 15 minutes');
  console.log('[cron] Scheduled: nightly alert cleanup at 03:00');
}

module.exports = { startCronJobs };
