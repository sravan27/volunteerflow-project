// src/components/events/types.ts
// Shared types used across event components

export interface ShiftPermissions {
  allowSelfSignup: boolean;
  requireLeaderApproval: boolean;
  restrictToRoles: string[];
  visibleToPublic: boolean;
  allowWaitlist: boolean;
}

export interface Shift {
  id: string;
  name: string;
  date: string;
  startTime: string;
  endTime: string;
  capacity: number;
  signedUp: number;
  role: string;
  description?: string;
  permissions: ShiftPermissions;
}

export type VolunteerStatus = 'approved' | 'pending' | 'rejected';

export interface EligibilitySettings {
  allowedStatuses: VolunteerStatus[];
  requireApplication: boolean;
  applicationTemplateId?: string;
  minimumAge?: number;
  requireBackgroundCheck: boolean;
  customRequirements: string[];
}

export interface ShiftSignupEntry {
  id: string;
  status: string;
  signedUpAt: string;
  volunteer: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    phone: string | null;
    avatar: string | null;
  };
}

export type EventStatus = 'draft' | 'published' | 'cancelled' | 'completed';
export type EventCategory =
  | 'community'
  | 'fundraising'
  | 'education'
  | 'environment'
  | 'health'
  | 'animals'
  | 'seniors'
  | 'youth'
  | 'disaster_relief'
  | 'other';

export interface VolunteerEvent {
  id: string;
  title: string;
  description: string;
  category: EventCategory;
  coverImage?: string;
  images: string[];
  location: string;
  address?: string;
  startDate: string;
  endDate: string;
  status: EventStatus;
  visibility: 'public' | 'private';
  maxVolunteers?: number;
  registrationDeadline?: string;
  shifts: Shift[];
  eligibility: EligibilitySettings;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
  notes?: string;
  needLead?: boolean;
  leadTag?: string;
  locationId?: string | null;
  programId?: string | null;
  recurrenceType?: 'daily' | 'weekly' | 'monthly' | 'yearly' | null;
  recurrenceInterval?: number;
  recurrenceDays?: string[];
  recurrenceEndDate?: string | null;
  recurrenceCount?: number;
  recurrenceSeriesId?: string | null;
  chatEnabled?: boolean;
  chatArchiveHours?: number;
}

// ─── Constants ───────────────────────────────────────────────────────────────

import {
  Users, Megaphone, FileText, Globe, Shield, AlertCircle, Tag, Calendar,
} from 'lucide-react';

export const CATEGORIES: { value: EventCategory; label: string; icon: typeof Calendar }[] = [
  { value: 'community', label: 'Community', icon: Users },
  { value: 'fundraising', label: 'Fundraising', icon: Megaphone },
  { value: 'education', label: 'Education', icon: FileText },
  { value: 'environment', label: 'Environment', icon: Globe },
  { value: 'health', label: 'Health', icon: Shield },
  { value: 'animals', label: 'Animals', icon: Shield },
  { value: 'seniors', label: 'Seniors', icon: Users },
  { value: 'youth', label: 'Youth', icon: Users },
  { value: 'disaster_relief', label: 'Disaster Relief', icon: AlertCircle },
  { value: 'other', label: 'Other', icon: Tag },
];

export const EVENT_STATUS_CONFIG: Record<EventStatus, { color: string; bg: string; label: string }> = {
  draft: { color: 'text-warning-600 dark:text-warning-400', bg: 'bg-warning-100 dark:bg-warning-900/40', label: 'Draft' },
  published: { color: 'text-success-600 dark:text-success-400', bg: 'bg-success-100 dark:bg-success-900/40', label: 'Published' },
  cancelled: { color: 'text-danger-600 dark:text-danger-400', bg: 'bg-danger-100 dark:bg-danger-900/40', label: 'Cancelled' },
  completed: { color: 'text-neutral-600 dark:text-neutral-400', bg: 'bg-neutral-100 dark:bg-neutral-700', label: 'Completed' },
};

import { UserCheck, Hourglass, UserX } from 'lucide-react';

export const VOLUNTEER_STATUS_CONFIG: Record<VolunteerStatus, { label: string; icon: typeof UserCheck; color: string }> = {
  approved: { label: 'Approved Volunteers', icon: UserCheck, color: 'text-success-600 dark:text-success-400' },
  pending: { label: 'Pending Volunteers', icon: Hourglass, color: 'text-warning-600 dark:text-warning-400' },
  rejected: { label: 'Rejected Volunteers', icon: UserX, color: 'text-danger-600 dark:text-danger-400' },
};

export const DEFAULT_ELIGIBILITY: EligibilitySettings = {
  allowedStatuses: ['approved'],
  requireApplication: false,
  requireBackgroundCheck: false,
  customRequirements: [],
};

export const APPLICATION_TEMPLATES = [
  { id: 'tmpl_1', name: 'General Volunteer Application' },
  { id: 'tmpl_2', name: 'Youth Mentorship Program' },
  { id: 'tmpl_3', name: 'Emergency Response Team' },
];

export const formatDate = (d: string | null | undefined) => {
  if (!d) return 'Date TBD';
  // Treat bare YYYY-MM-DD as a local-time date so toLocaleDateString doesn't
  // shift it by the user's UTC offset (e.g. '2026-06-15' would render as 'Jun 14'
  // for any timezone west of UTC if parsed as UTC midnight).
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T00:00:00` : d;
  const dt = new Date(iso);
  if (isNaN(dt.getTime())) return 'Date TBD';
  return dt.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
};

export const formatTime = (t: string) => {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  const ampm = h >= 12 ? 'PM' : 'AM';
  return `${h % 12 || 12}:${m.toString().padStart(2, '0')} ${ampm}`;
};

export const defaultShiftPermissions = (): ShiftPermissions => ({
  allowSelfSignup: true,
  requireLeaderApproval: false,
  restrictToRoles: [],
  visibleToPublic: true,
  allowWaitlist: false,
});

export const generateId = () => Math.random().toString(36).substring(2, 10);

// ─── API shape (as returned by backend) ──────────────────────────────────────

export interface ApiEvent {
  id: string;
  title: string;
  description?: string;
  category?: string;
  location?: string;
  address?: string;
  startDate?: string;
  endDate?: string;
  status: string;
  visibility?: string;
  maxVolunteers?: number;
  spotsAvailable?: number;
  tags?: string[];
  coverImage?: string;
  images?: string[];
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
  notes?: string;
  needLead?: boolean;
  leadTag?: string;
  registrationDeadline?: string;
  shifts?: Shift[];
  eligibility?: EligibilitySettings;
  createdAt?: string;
  updatedAt?: string;
  locationId?: string | null;
  programId?: string | null;
  recurrenceType?: string | null;
  recurrenceInterval?: number;
  recurrenceDays?: string[];
  recurrenceEndDate?: string | null;
  recurrenceSeriesId?: string | null;
  chatEnabled?: boolean;
  chatArchiveHours?: number;
  chat_enabled?: boolean;
  chat_archive_hours?: number;
}
