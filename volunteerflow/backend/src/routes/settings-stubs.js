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

  // NotificationsTab: setPrefs({ ...NOTIF_DEFAULTS, ...data }) — empty obj is safe
  router.get('/notifications', requireAuth, (_req, res) => {
    res.json({});
  });

  // DataTab: setRetention(data) — replaces state, must match RetentionSettings shape
  router.get('/data/retention', requireAuth, (_req, res) => {
    res.json({ volunteers: '12', events: '36', applications: '24' });
  });

  // IntegrationsTab webhooks: setWebhooks(d.data ?? [])
  router.get('/webhooks', requireAuth, (_req, res) => {
    res.json({ data: [] });
  });

  // ApiAccessTab: expects { data: ApiKey[] }
  router.get('/developer/keys', requireAuth, (_req, res) => {
    res.json({ data: [] });
  });

  // SsoTab: setSsoConfig(d.data ?? SSO_DEFAULTS)
  router.get('/sso', requireAuth, (_req, res) => {
    res.json({ data: null });
  });

  // IntegrationsTab Zapier/Make: { zapierApiKeySet, makeWebhookUrlSet, makeWebhookUrl? }
  router.get('/integrations/automation', requireAuth, (_req, res) => {
    res.json({ zapierApiKeySet: false, makeWebhookUrlSet: false });
  });

  // IntegrationsTab Slack/Teams: { data: { slack: ChatConfig, teams: ChatConfig } }
  router.get('/integrations/chat', requireAuth, (_req, res) => {
    const empty = { webhookUrl: '', webhookSet: false, events: [] };
    res.json({ data: { slack: empty, teams: empty } });
  });

  // IntegrationsTab CRM (mailchimp, bloomerang, salesforce, donorperfect):
  // setCrmConfigs(prev => ({ ...prev, [p]: data ?? {} }))
  router.get('/integrations/crm/:provider', requireAuth, (_req, res) => {
    res.json({ data: {} });
  });

  // IntegrationsTab QuickBooks: setQbConfig(data ?? {})
  router.get('/integrations/quickbooks', requireAuth, (_req, res) => {
    res.json({ data: {} });
  });

  return router;
};
