export const PLAN_NAMES = {
  launch: 'Launch',
  flow: 'Flow',
  impact: 'Impact',
} as const;

export type PlanKey = keyof typeof PLAN_NAMES;
