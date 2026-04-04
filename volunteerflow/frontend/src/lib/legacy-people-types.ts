// Legacy types originally exported from pages/people.tsx.
// These types are used by the Members and Employees subsystems.

export type MembershipType = 'standard' | 'premium' | 'corporate';
export type MemberStatus   = 'active' | 'expired' | 'pending' | 'suspended';
export interface Member {
  id: string; memberId: string; name: string; email: string; phone: string;
  location: string; joinDate: string; renewalDate: string;
  membershipType: MembershipType; status: MemberStatus; notes?: string;
}
export const mockMembers: Member[] = [];

export type EmploymentType = 'full-time' | 'part-time' | 'contractor';
export type EmployeeStatus = 'active' | 'inactive' | 'on-leave';
export interface Employee {
  id: string; employeeId: string; name: string; email: string; phone: string;
  department: string; title: string; employmentType: EmploymentType;
  startDate: string; status: EmployeeStatus; notes?: string;
}
export const mockEmployees: Employee[] = [];
