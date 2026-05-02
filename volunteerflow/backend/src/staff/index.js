'use strict';
const express = require('express');

module.exports = function createStaffRouter(pool, io) {
  const router = express.Router();
  const { startCronJobs } = require('./cron');
  startCronJobs(pool, io);
  router.use('/auth',            require('./auth')(pool));
  router.use('/orgs',            require('./orgs')(pool));
  router.use('/support',         require('./support')(pool));
  router.use('/audit',           require('./audit')(pool));
  router.use('/feedback',        require('./feedback')(pool));
  router.use('/employees',       require('./employees')(pool));
  router.use('/roles',           require('./roles')(pool));
  router.use('/help',            require('./help')(pool));
  router.use('/settings',        require('./settings')(pool));
  router.use('/tickets',         require('./tickets')(pool));
  router.use('/onboarding',      require('./onboarding')(pool));
  router.use('/email-templates', require('./templates')(pool));
  router.use('/crm',             require('./crm')(pool));
  router.use('/tags',            require('./tags')(pool));
  router.use('/alerts',          require('./alerts')(pool));
  router.use('/metrics',         require('./metrics')(pool));
  router.use('/reports',         require('./reports')(pool));
  router.use('/billing',         require('./billing')(pool));
  router.use('/qr-branding',     require('./qrBranding')(pool));
  router.use('/owner',           require('./owner')(pool));
  return router;
};
