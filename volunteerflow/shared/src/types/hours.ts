export interface HoursEntry {
  id: string;
  volunteer_id: string;
  volunteer_name: string;
  volunteer_avatar?: string;
  event_id: string | null;
  event_name: string | null;
  event_category: string | null;
  program_id: string | null;
  program_name: string | null;
  date: string;
  hours_logged: number;
  check_in: string;
  check_out: string;
  status: 'confirmed' | 'pending' | 'flagged';
  notes: string;
}

export interface HoursFilters {
  volunteer_id?: string;
  status?: string;
  start_date?: string;
  end_date?: string;
}

export interface CreateHoursPayload {
  volunteer_id: string;
  date: string;
  hours_logged: number;
  notes?: string;
  event_id?: string;
}
