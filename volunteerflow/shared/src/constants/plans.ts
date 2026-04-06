export const PLAN_NAMES = {
  discover: 'Discover',
  grow: 'Grow',
  enterprise: 'Enterprise',
} as const;

export type PlanKey = keyof typeof PLAN_NAMES;
