'use client';

import { ReactNode, useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import Header from './Header';
import Sidebar from './Sidebar';
import { useIdleTimer } from '@/hooks/useIdleTimer';
import IdleWarningModal from '@/components/IdleWarningModal';
import { usePlan } from '@/context/usePlan';
import type { PlanId, PlanFeatures } from '@/lib/pricing.config';

interface LayoutProps {
  children: ReactNode;
}

const API_BASE = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api').replace(/\/$/, '');

export default function Layout({ children }: LayoutProps) {
  const router = useRouter();
  // 'checking' avoids the blank-flash while we verify auth
  const [authState, setAuthState] = useState<'checking' | 'authed' | 'redirecting'>('checking');
  const { planReady, _loadFromServer } = usePlan();

  const isAuthed = authState === 'authed';

  async function orgLogout() {
    sessionStorage.removeItem('vf_user');
    // Clear the httpOnly cookie server-side
    await fetch(`${API_BASE}/auth/logout`, { method: 'POST', credentials: 'include' }).catch(() => {});
    window.location.href = '/landing';
  }

  const { isWarning, secondsLeft, reset } = useIdleTimer({
    warningMs: 9 * 60 * 1000,
    timeoutMs: 10 * 60 * 1000,
    onTimeout: orgLogout,
    disabled: !isAuthed,
  });

  useEffect(() => {
    const raw = sessionStorage.getItem('vf_user');

    if (raw) {
      // Fast path: sessionStorage already has user data (same tab / same session)
      try {
        const user = JSON.parse(raw);
        if (user.onboardingCompleted === false) {
          setAuthState('redirecting');
          router.replace('/onboarding');
          return;
        }
        setAuthState('authed');
        return;
      } catch {
        sessionStorage.removeItem('vf_user');
        // Fall through to cookie verification below
      }
    }

    // Slow path: sessionStorage is empty (new tab, page refresh, browser restart).
    // The httpOnly cookie may still be valid — verify with the server before redirecting.
    fetch(`${API_BASE}/auth/me`, { credentials: 'include' })
      .then(async (res) => {
        if (!res.ok) {
          setAuthState('redirecting');
          router.replace('/landing');
          return;
        }
        const json = await res.json();
        const user = json?.data ?? json;
        // Hydrate sessionStorage so subsequent in-tab navigations use the fast path
        sessionStorage.setItem('vf_user', JSON.stringify({
          email: user.email,
          name: user.fullName,
          orgName: user.orgName ?? '',
          onboardingCompleted: user.onboardingCompleted ?? true,
        }));
        if (user.onboardingCompleted === false) {
          setAuthState('redirecting');
          router.replace('/onboarding');
          return;
        }
        setAuthState('authed');
      })
      .catch(() => {
        setAuthState('redirecting');
        router.replace('/landing');
      });
  }, [router]);

  // Fetch the org's billing plan as soon as auth is confirmed.
  // Runs whenever authState flips to 'authed' and the plan hasn't been loaded yet.
  useEffect(() => {
    if (authState !== 'authed' || planReady) return;
    fetch(`${API_BASE}/billing/plan`, { credentials: 'include' })
      .then(r => r.ok ? r.json() : null)
      .then(json => {
        const plan = json?.data?.plan as PlanId | undefined;
        const features = json?.data?.features as Partial<PlanFeatures> | undefined;
        if (plan === 'discover' || plan === 'grow' || plan === 'enterprise') {
          _loadFromServer(plan, features ?? {});
        }
      })
      .catch(() => {});
  }, [authState, planReady, _loadFromServer]);

  if (authState === 'checking') {
    return (
      <div className="min-h-screen bg-neutral-50 dark:bg-neutral-900 flex items-center justify-center">
        <div className="animate-pulse text-neutral-400 dark:text-neutral-500 text-sm">Loading...</div>
      </div>
    );
  }

  if (authState === 'redirecting') {
    return null;
  }

  return (
    <div className="min-h-screen bg-neutral-50 dark:bg-neutral-900 flex transition-colors">
      <IdleWarningModal
        variant="org"
        isWarning={isWarning}
        secondsLeft={secondsLeft}
        onStay={reset}
        onLogout={orgLogout}
      />
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0">
        <Header />
        <main className="flex-1 p-6 overflow-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
