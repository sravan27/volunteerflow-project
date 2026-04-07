export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: 'admin' | 'staff' | 'volunteer';
  orgId?: string;
  orgName?: string;
  plan?: string;
}

export interface LoginResponse {
  token: string;
  user: AuthUser;
}
