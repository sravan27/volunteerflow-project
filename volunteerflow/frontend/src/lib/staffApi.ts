const BASE = `${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api'}/staff`;

export class StaffApiError extends Error {
  status: number;
  data: unknown;
  constructor(message: string, status: number, data: unknown) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

// Token is stored in an httpOnly cookie (vf_staff_token) set by the server.
// We do not read it from sessionStorage — the browser sends it automatically with credentials: 'include'.

function getSupportSessionId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem('vf_support_session');
    if (!raw) return null;
    return JSON.parse(raw).sessionId ?? null;
  } catch {
    return null;
  }
}

async function staffFetch(path: string, init: RequestInit = {}): Promise<unknown> {
  const supportSessionId = getSupportSessionId();

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(supportSessionId ? { 'X-Support-Session-Id': supportSessionId } : {}),
    ...(init.headers as Record<string, string> ?? {}),
  };

  // credentials: 'include' sends the httpOnly vf_staff_token cookie automatically
  const res = await fetch(`${BASE}${path}`, { ...init, headers, credentials: 'include' });

  if (res.status === 401) {
    // Session expired — clear display state and redirect to login
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem('vf_staff_user');
      window.location.href = '/staff/login';
      return;
    }
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new StaffApiError(data?.error ?? 'Request failed', res.status, data);

  // Unwrap { success: true, data: ... } envelope if present (mirrors api.ts behaviour)
  const envelope = data as { success?: boolean; data?: unknown };
  if (envelope?.success !== undefined && 'data' in envelope) return envelope.data;

  return data;
}

export const staffApi = {
  get:    (path: string)                    => staffFetch(path),
  post:   (path: string, body: unknown)     => staffFetch(path, { method: 'POST',   body: JSON.stringify(body) }),
  put:    (path: string, body: unknown)     => staffFetch(path, { method: 'PUT',    body: JSON.stringify(body) }),
  patch:  (path: string, body: unknown)     => staffFetch(path, { method: 'PATCH',  body: JSON.stringify(body) }),
  delete: (path: string)                    => staffFetch(path, { method: 'DELETE' }),
};
