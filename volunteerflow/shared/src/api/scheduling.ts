import type { Fetcher } from '../types/fetcher';
import type { ShiftAssignment } from '../types/scheduling';

export function createSchedulingApi(fetcher: Fetcher) {
  return {
    getShiftAssignments: (eventId: string, shiftId: string) =>
      fetcher.get<ShiftAssignment[]>(`/events/${eventId}/shifts/${shiftId}/assignments`),

    assign: (eventId: string, shiftId: string, volunteerId: string) =>
      fetcher.post<ShiftAssignment>(
        `/events/${eventId}/shifts/${shiftId}/assignments`,
        { volunteerId },
      ),

    unassign: (eventId: string, shiftId: string, volunteerId: string) =>
      fetcher.delete<void>(
        `/events/${eventId}/shifts/${shiftId}/assignments/${volunteerId}`,
      ),

    /** Volunteer portal: sign up for a shift. */
    portalSignup: (shiftId: string) =>
      fetcher.post<void>(`/portal/shifts/${shiftId}/signup`, {}),

    /** Volunteer portal: withdraw from a shift. */
    portalWithdraw: (shiftId: string) =>
      fetcher.delete<void>(`/portal/shifts/${shiftId}/signup`),
  };
}
