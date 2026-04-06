import type { EventShift } from './event';

export interface Badge {
  id: string;
  name: string;
  description?: string;
  imageUrl?: string;
  earnedAt: string;
}

export interface PortalVolunteer {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  orgId: string;
  totalHours: number;
  badges: Badge[];
}

export interface PortalEvent {
  id: string;
  title: string;
  description: string;
  category: string;
  location: string;
  startDate: string | null;
  endDate: string | null;
  spotsAvailable: number;
  participantCount: number;
  shifts: EventShift[];
}
