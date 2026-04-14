'use strict';

/**
 * Centralized add-on pricing config.
 * Single source of truth for the backend — never hardcode prices in route handlers.
 */
const ADDON_PRICES = {
  guided_event_launch: {
    cents: 14900,
    currency: 'usd',
    name: 'Guided Event Launch',
  },
};

const VALID_ADDON_STATUSES = [
  'purchased', 'intake_submitted', 'scheduling_requested',
  'scheduled', 'completed', 'canceled',
  'follow_up_scheduled', 'follow_up_completed',
];

module.exports = { ADDON_PRICES, VALID_ADDON_STATUSES };
