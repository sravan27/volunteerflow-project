/**
 * Centralized API client for the VolunteerFlow backend.
 *
 * Usage:
 *   import { api } from '@/lib/api';
 *   const data = await api.get('/volunteers');
 *   const created = await api.post('/volunteers', { firstName: 'Jane', ... });
 */
import toast from 'react-hot-toast';

// Always use the Next.js rewrite proxy (/api → backend) so cookies are same-origin.
// Direct calls to the backend domain set third-party cookies that browsers block.
// NEXT_PUBLIC_API_URL is only kept for server-side rendering and local dev without the proxy.
const BASE_URL = (() => {
  if (typeof window !== 'undefined') {
    // Browser: always go through the Next.js rewrite proxy (same origin, cookies work)
    return '/api';
  }
  // SSR / local dev: use the configured backend URL
  const url = process.env.NEXT_PUBLIC_API_URL;
  if (!url && process.env.NODE_ENV === 'production') {
    console.error(
      '[VolunteerFlow] NEXT_PUBLIC_API_URL is not set. SSR API calls will fail in production.',
    );
  }
  return (url ?? 'http://localhost:3001/api').replace(/\/$/, '');
})();


export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly data?: unknown
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type RequestOptions = Omit<RequestInit, 'body'> & {
  body?: unknown;
};

// Guard against multiple concurrent 401 redirects (e.g. when all SWR calls expire at once)
let _redirecting = false;

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { body, headers, ...rest } = options;

  const init: RequestInit = {
    ...rest,
    credentials: 'include', // send httpOnly vf_token cookie automatically
    headers: {
      'Content-Type': 'application/json',
      ...(headers as Record<string, string>),
    },
  };

  if (body !== undefined) {
    init.body = JSON.stringify(body);
  }

  const url = path.startsWith('http') ? path : `${BASE_URL}${path}`;
  const response = await fetch(url, init);

  let json: unknown;
  try {
    json = await response.json();
  } catch {
    if (!response.ok) {
      throw new ApiError(response.status, `HTTP ${response.status}: ${response.statusText}`);
    }
    // Non-JSON success response (rare)
    return {} as T;
  }

  if (!response.ok) {
    // 401: session expired — clear UI state and redirect to login
    if (response.status === 401 && typeof window !== 'undefined' && !_redirecting) {
      _redirecting = true;
      // Reset on back-navigation (bfcache restore) so re-login works without a full reload
      window.addEventListener('pageshow', () => { _redirecting = false; }, { once: true });
      sessionStorage.setItem('vf_auth_message', 'Your session has expired. Please sign in again.');
      sessionStorage.removeItem('vf_user');
      window.location.href = `/?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
    }
    // 402: trial expired — set flag and let TrialExpiredModal render; do NOT redirect
    if (response.status === 402 && typeof window !== 'undefined') {
      const body = json as { trialPlan?: string; trialEndDate?: string };
      sessionStorage.setItem('vf_trial_expired', JSON.stringify({
        trialPlan: body.trialPlan ?? '',
        trialEndDate: body.trialEndDate ?? '',
      }));
    }
    // 503: billing/DB transient error — surface a toast so the user knows to retry.
    // typeof window guard: in SSR (getServerSideProps) toast is not available and
    // the ApiError(503) will propagate to the caller. Any getServerSideProps that
    // calls a billing-gated route must catch ApiError with status 503 and return a
    // user-friendly props/redirect rather than letting Next.js render a 500 page.
    // Currently no billing-gated SSR routes exist in this codebase — enforce this
    // convention if any are added in future.
    if (response.status === 503 && typeof window !== 'undefined') {
      const msg =
        (json as { error?: string })?.error ??
        'Service temporarily unavailable. Please try again in a moment.';
      toast.error(msg, { id: 'vf-503', duration: 6000 });
    }
    const message =
      (json as { error?: string })?.error ?? `HTTP ${response.status}: ${response.statusText}`;
    throw new ApiError(response.status, message, json);
  }

  // Unwrap { success: true, data: ... } envelope if present
  const envelope = json as { success?: boolean; data?: T };
  if (envelope?.success !== undefined && 'data' in envelope) {
    return envelope.data as T;
  }

  return json as T;
}

export const api = {
  get: <T>(path: string, options?: RequestOptions) =>
    request<T>(path, { method: 'GET', ...options }),

  post: <T>(path: string, body: unknown, options?: RequestOptions) =>
    request<T>(path, { method: 'POST', body, ...options }),

  put: <T>(path: string, body: unknown, options?: RequestOptions) =>
    request<T>(path, { method: 'PUT', body, ...options }),

  patch: <T>(path: string, body: unknown, options?: RequestOptions) =>
    request<T>(path, { method: 'PATCH', body, ...options }),

  delete: <T>(path: string, options?: RequestOptions) =>
    request<T>(path, { method: 'DELETE', ...options }),

  /** Upload a file as multipart/form-data. Do NOT set Content-Type — the browser sets it with the boundary. */
  upload: async <T>(path: string, formData: FormData): Promise<T> => {
    const url = path.startsWith('http') ? path : `${BASE_URL}${path}`;
    const response = await fetch(url, {
      method: 'POST',
      credentials: 'include', // send httpOnly vf_token cookie automatically
      body: formData,
    });

    let json: unknown;
    try { json = await response.json(); } catch {
      if (!response.ok) throw new ApiError(response.status, `HTTP ${response.status}: ${response.statusText}`);
      return {} as T;
    }

    if (!response.ok) {
      if (response.status === 401 && typeof window !== 'undefined' && !_redirecting) {
        _redirecting = true;
        window.addEventListener('pageshow', () => { _redirecting = false; }, { once: true });
        sessionStorage.setItem('vf_auth_message', 'Your session has expired. Please sign in again.');
        sessionStorage.removeItem('vf_user');
        window.location.href = `/?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
      }
      // 402: trial expired — set flag and let TrialExpiredModal render; do NOT redirect
      if (response.status === 402 && typeof window !== 'undefined') {
        const body = json as { trialPlan?: string; trialEndDate?: string };
        sessionStorage.setItem('vf_trial_expired', JSON.stringify({
          trialPlan: body.trialPlan ?? '',
          trialEndDate: body.trialEndDate ?? '',
        }));
      }
      // 503: billing/DB transient error — surface a toast so the user knows to retry
      if (response.status === 503 && typeof window !== 'undefined') {
        const msg =
          (json as { error?: string })?.error ??
          'Service temporarily unavailable. Please try again in a moment.';
        toast.error(msg, { id: 'vf-503', duration: 6000 });
      }
      const message = (json as { error?: string })?.error ?? `HTTP ${response.status}: ${response.statusText}`;
      throw new ApiError(response.status, message, json);
    }

    const envelope = json as { success?: boolean; data?: T };
    if (envelope?.success !== undefined && 'data' in envelope) return envelope.data as T;
    return json as T;
  },
};

/** Build a query string from an object, omitting undefined/null values. */
export function buildQuery(params: Record<string, string | number | boolean | undefined | null>): string {
  const q = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      q.set(key, String(value));
    }
  }
  const str = q.toString();
  return str ? `?${str}` : '';
}
