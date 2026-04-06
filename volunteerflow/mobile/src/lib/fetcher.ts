import * as SecureStore from 'expo-secure-store';
import type { Fetcher } from '@vf/shared/types/fetcher';

const BASE_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3001/api').replace(/\/$/, '');

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = await SecureStore.getItemAsync('vf_token');

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

  if (res.status === 401) {
    // Lazy import to avoid circular dependency
    const { useAuthStore } = await import('../store/auth');
    await useAuthStore.getState().clearAuth();
    throw new Error('Session expired. Please sign in again.');
  }

  if (!res.ok) {
    const json = await res.json().catch(() => ({})) as { error?: string };
    throw new Error(json.error ?? `HTTP ${res.status}`);
  }

  const json = await res.json();
  // Unwrap { success: true, data: ... } envelope if present
  const envelope = json as { success?: boolean; data?: T };
  if (envelope?.success !== undefined && 'data' in envelope) return envelope.data as T;
  return json as T;
}

export const mobileFetcher: Fetcher = {
  get:    (path)       => request('GET',    path),
  post:   (path, body) => request('POST',   path, body),
  put:    (path, body) => request('PUT',    path, body),
  patch:  (path, body) => request('PATCH',  path, body),
  delete: (path)       => request('DELETE', path),
};
