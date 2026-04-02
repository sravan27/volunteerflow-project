'use client';

import { ReactNode, useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import Header from './Header';
import Sidebar from './Sidebar';
import { useIdleTimer } from '@/hooks/useIdleTimer';
import IdleWarningModal from '@/components/IdleWarningModal';

interface LayoutProps {
  children: ReactNode;
}

export default function Layout({ children }: LayoutProps) {
  const router = useRouter();
  // 'checking' avoids the blank-flash while we read localStorage
  const [authState, setAuthState] = useState<'checking' | 'authed' | 'redirecting'>('checking');

  const isAuthed = authState === 'authed';

  async function orgLogout() {
    sessionStorage.removeItem('vf_user');
    // Clear the httpOnly cookie server-side
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }).catch(() => {});
    window.location.href = '/landing';
  }

  const { isWarning, secondsLeft, reset } = useIdleTimer({
    warningMs: 9 * 60 * 1000,
    timeoutMs: 10 * 60 * 1000,
    onTimeout: orgLogout,
    disabled: !isAuthed,
  });

  useEffect(() => {
    // Auth is determined by the httpOnly cookie (verified server-side).
    // Client-side, we use vf_user presence as a fast-path UI signal.
    // Any expired/invalid cookie will yield a 401 on the first API call, which redirects to /landing.
    const raw = sessionStorage.getItem('vf_user');
    if (!raw) {
      setAuthState('redirecting');
      router.replace('/landing');
      return;
    }
    try {
      const user = JSON.parse(raw);
      // Redirect new orgs (role=admin, not a team member) to onboarding if not yet completed
      if (user.onboardingCompleted === false) {
        setAuthState('redirecting');
        router.replace('/onboarding');
        return;
      }
      setAuthState('authed');
    } catch {
      sessionStorage.removeItem('vf_user');
      setAuthState('redirecting');
      router.replace('/landing');
    }
  }, [router]);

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
