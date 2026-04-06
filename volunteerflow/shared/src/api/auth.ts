import type { Fetcher } from '../types/fetcher';
import type { AuthUser, LoginResponse } from '../types/auth';

export function createAuthApi(fetcher: Fetcher) {
  return {
    login: (email: string, password: string) =>
      fetcher.post<LoginResponse>('/auth/login', { email, password }),

    /** Volunteer portal login — separate JWT issued by /portal/login. */
    portalLogin: (email: string, password: string) =>
      fetcher.post<LoginResponse>('/portal/login', { email, password }),

    logout: () =>
      fetcher.delete<void>('/auth/sessions/current'),

    me: () =>
      fetcher.get<AuthUser>('/auth/me'),
  };
}
