export interface Volunteer {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  status: 'active' | 'inactive' | 'pending';
  location?: string;
  joinDate?: string;
  avatar?: string;
  totalHours?: number;
  skills?: string[];
  notes?: string;
}

export interface VolunteerFilters {
  search?: string;
  status?: string;
}
