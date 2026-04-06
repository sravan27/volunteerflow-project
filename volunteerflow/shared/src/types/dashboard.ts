export interface DashboardStats {
  totalVolunteers: number;
  activeVolunteers: number;
  totalHours: number;
  totalEvents: number;
  upcomingEvents: number;
  totalApplications: number;
  pendingApplications: number;
  approvedApplications: number;
  rejectedApplications: number;
  eventsByCategory: { category: string; count: number }[];
}
