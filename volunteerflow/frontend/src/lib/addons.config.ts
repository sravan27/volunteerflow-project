/**
 * Frontend add-on display config.
 * Keep priceCents in sync with backend/src/config/addons.js.
 */
export const ADDON_CONFIGS = {
  guided_event_launch: {
    priceCents: 14900,
    currency: 'usd',
    displayPrice: '$149',
    name: 'Guided Event Launch',
    tagline: 'Launch your event with expert guidance',
    description:
      'Get a 1-on-1 session with a VolunteerFlow event expert to help set up your event, review best practices, and answer your questions.',
    bullets: [
      'Personalized event setup guidance',
      'Advice to improve volunteer turnout and coordination',
      'Live Q&A for your specific event',
    ],
  },
} as const;

export type AddonType = keyof typeof ADDON_CONFIGS;

export const ADDON_TIER_CONFIGS = {
  launch: {
    tagline: 'Great for getting help when you need it',
    sessionLength: '30–60 min guided session',
    bullets: [
      'Standard booking queue',
      'Normal response time',
      'Personalized session with a VolunteerFlow expert',
    ],
    followUp: false,
  },
  flow: {
    tagline: 'Faster help with better event optimization',
    sessionLength: '30–60 min guided session',
    bullets: [
      'Priority scheduling',
      'Faster turnaround',
      'Light optimization guidance',
    ],
    followUp: false,
  },
  impact: {
    tagline: 'Hands-on expert support for high-impact events',
    sessionLength: '60 min session',
    bullets: [
      'Top priority scheduling',
      'Fastest turnaround',
      'Deeper strategy discussion',
      'Optional follow-up guidance',
    ],
    followUp: true,
  },
} as const;

export type PlanTier = keyof typeof ADDON_TIER_CONFIGS;
