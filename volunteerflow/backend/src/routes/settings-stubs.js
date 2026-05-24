'use strict';

// Stubs for Settings sub-pages whose backends are not yet implemented.
// The frontend Settings tabs already degrade gracefully (every call is wrapped
// in `.catch(() => {})` and `?? defaults`), but the unhandled 404s pollute the
// browser console. Returning empty 200s with the shapes the frontend expects
// keeps the console clean and the UI in a clean "not configured yet" state.
//
// NOTE: GET-only on purpose. POST/PUT/PATCH/DELETE for these endpoints would
// create the false impression that saving works. When the real features ship,
// delete this router and replace with the proper implementation.

const express = require('express');

module.exports = function createSettingsStubsRouter({ requireAuth }) {
  const router = express.Router();

  // /notifications and /data/retention now implemented in routes/org-settings.js; stubs removed.

  // /webhooks CRUD now implemented in routes/org-settings.js; stub removed.

  // /developer/keys CRUD now implemented in routes/org-settings.js; stub removed.

  // /sso is now implemented by routes/org-settings.js; stub removed.

  // /integrations/automation now implemented in routes/org-settings.js; stub removed.

  // /integrations/chat now implemented in routes/org-settings.js; stub removed.

  // /integrations/crm/:provider and /integrations/quickbooks now implemented in routes/org-settings.js; stubs removed.

  return router;
};
