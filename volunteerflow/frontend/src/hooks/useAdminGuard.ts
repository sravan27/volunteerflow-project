import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';

type State = 'loading' | 'allowed' | 'denied';

/**
 * Verifies the current user is an org admin.
 * Redirects to /dashboard if not. Returns loading state while checking.
 */
export function useAdminGuard(): State {
  const router = useRouter();
  const [state, setState] = useState<State>('loading');

  useEffect(() => {
    let cancelled = false;

    fetch('/api/auth/me', { credentials: 'include' })
      .then(async (res) => {
        if (cancelled) return;
        if (!res.ok) {
          router.replace('/');
          return;
        }
        const json = await res.json();
        const role = (json?.data ?? json)?.role;
        if (role === 'admin') {
          setState('allowed');
        } else {
          setState('denied');
          router.replace('/dashboard');
        }
      })
      .catch(() => {
        if (!cancelled) router.replace('/');
      });

    return () => { cancelled = true; };
  }, [router]);

  return state;
}
