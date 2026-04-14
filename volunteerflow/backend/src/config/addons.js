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

module.exports = { ADDON_PRICES };
