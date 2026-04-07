export interface EventShift {
  id: string;
  name: string;
  date: string;
  startTime: string;
  endTime: string;
  capacity: number;
  signedUp: number;
  role: string;
  description?: string;
}

/** Named VFEvent to avoid conflict with the global DOM `Event` type. */
export interface VFEvent {
  id: string;
  title: string;
  description?: string;
  status: 'draft' | 'published' | 'upcoming' | 'active' | 'completed' | 'cancelled';
  startDate: string | null;
  endDate: string | null;
  location?: string;
  address?: string;
  maxVolunteers?: number;
  participantCount: number;
  spotsAvailable?: number;
  tags?: string[];
  category?: string;
  shifts: EventShift[];
  coverImage?: string;
}

export interface EventFilters {
  search?: string;
  status?: string;
}
