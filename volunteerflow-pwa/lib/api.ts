const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public body?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('vf_portal_token');
}

// All backend portal responses use { success: true, data: T }.
// This helper unwraps that envelope transparently.
function unwrap<T>(json: unknown): T {
  if (
    json !== null &&
    typeof json === 'object' &&
    'success' in json &&
    'data' in json
  ) {
    return (json as { data: T }).data;
  }
  return json as T;
}

async function request<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string>),
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });

  if (!res.ok) {
    let body: unknown;
    try { body = await res.json(); } catch { /* ignore */ }
    if (res.status === 401) {
      localStorage.removeItem('vf_portal_token');
      localStorage.removeItem('vf_portal_user');
      window.location.href = '/login';
    }
    const msg =
      (body as { error?: string })?.error ?? `HTTP ${res.status}`;
    throw new ApiError(res.status, msg, body);
  }

  if (res.status === 204) return undefined as T;
  const json = await res.json();
  return unwrap<T>(json);
}

export const api = {
  get:    <T>(path: string) => request<T>(path),
  post:   <T>(path: string, data?: unknown) =>
    request<T>(path, { method: 'POST', body: JSON.stringify(data) }),
  put:    <T>(path: string, data?: unknown) =>
    request<T>(path, { method: 'PUT', body: JSON.stringify(data) }),
  patch:  <T>(path: string, data?: unknown) =>
    request<T>(path, { method: 'PATCH', body: JSON.stringify(data) }),
  delete: <T>(path: string, data?: unknown) =>
    request<T>(path, {
      method: 'DELETE',
      ...(data ? { body: JSON.stringify(data) } : {}),
    }),
};

export function saveAuth(token: string, user: Record<string, unknown>) {
  localStorage.setItem('vf_portal_token', token);
  localStorage.setItem('vf_portal_user', JSON.stringify(user));
}

export function clearAuth() {
  localStorage.removeItem('vf_portal_token');
  localStorage.removeItem('vf_portal_user');
}

export function getStoredUser(): Record<string, unknown> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem('vf_portal_user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
