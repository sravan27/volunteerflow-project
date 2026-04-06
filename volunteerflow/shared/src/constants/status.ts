export const EVENT_STATUSES = [
  'draft', 'published', 'upcoming', 'active', 'completed', 'cancelled',
] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];

export const APPLICATION_STATUSES = [
  'pending', 'approved', 'rejected', 'withdrawn',
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const HOURS_STATUSES = ['confirmed', 'pending', 'flagged'] as const;
export type HoursStatus = (typeof HOURS_STATUSES)[number];
