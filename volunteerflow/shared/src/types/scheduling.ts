export interface ShiftAssignment {
  id: string;
  shiftId: string;
  volunteerId: string;
  volunteerName?: string;
  volunteerEmail?: string;
  status: 'confirmed' | 'pending' | 'cancelled';
}
