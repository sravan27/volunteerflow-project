'use client';

import { ReactNode, useEffect, useState, useCallback, useRef } from 'react';
import { useRouter } from 'next/router';
import dynamic from 'next/dynamic';
import Header from './Header';
import Sidebar from './Sidebar';
import { useIdleTimer } from '@/hooks/useIdleTimer';
import IdleWarningModal from '@/components/IdleWarningModal';
import TrialExpiredModal from '@/components/TrialExpiredModal';
import { usePlan } from '@/context/usePlan';
import type { PlanId, PlanFeatures } from '@/lib/pricing.config';
import { MessageCircle, X } from 'lucide-react';

const ChatWindow = dynamic(() => import('@/components/chat/ChatWindow'), { ssr: false });

interface LayoutProps {
  children: ReactNode;
}

// Use the Next.js rewrite proxy so cookies are same-origin (not third-party)
const API_BASE = typeof window !== 'undefined' ? '/api' : (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api').replace(/\/$/, '');

export default function Layout({ children }: LayoutProps) {
  const router = useRouter();
  const [authState, setAuthState] = useState<'checking' | 'authed' | 'redirecting'>('checking');
  const { planReady, _loadFromServer } = usePlan();

  // ── Mobile sidebar state ─────────────────────────────────────────────────────
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  // ── Org chat state ──────────────────────────────────────────────────────────
  const [chatOpen,    setChatOpen]    = useState(false);
  const [chatRoomId,  setChatRoomId]  = useState<string | undefined>();
  const [chatToken,   setChatToken]   = useState<string | null>(null);
  const [chatEnabled, setChatEnabled] = useState(false);
  const [chatArchived, setChatArchived] = useState(false);

  const isAuthed = authState === 'authed';

  async function orgLogout() {
    sessionStorage.removeItem('vf_user');
    // Clear the httpOnly cookie server-side
    await fetch(`${API_BASE}/auth/logout`, { method: 'POST', credentials: 'include' }).catch(() => {});
    window.location.href = '/';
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
          router.replace('/');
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
          plan: user.plan ?? 'launch',
          trialEndDate: user.trialEndDate ?? '',
          role: user.role ?? '',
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
        router.replace('/');
      });
  }, [router]);

  const refreshTokenRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Refresh only the WS token (room ID doesn't change)
  const refreshChatToken = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/chat/token`, { credentials: 'include' });
      if (!res.ok) return;
      const json = await res.json();
      const newToken = json?.data?.token ?? null;
      if (newToken) setChatToken(newToken);
    } catch { /* non-fatal */ }
  }, []);

  // Load org chat room + WS token when authed
  const loadOrgChat = useCallback(async () => {
    try {
      const settingsRes = await fetch(`${API_BASE}/settings/features`, { credentials: 'include' });
      if (!settingsRes.ok) return;
      const settingsJson = await settingsRes.json();
      const enabled = settingsJson?.data?.chatEnabled === true;
      setChatEnabled(enabled);
      if (!enabled) return;

      const [roomRes, tokenRes] = await Promise.all([
        fetch(`${API_BASE}/chat/org`, { credentials: 'include' }),
        fetch(`${API_BASE}/chat/token`, { credentials: 'include' }),
      ]);
      if (roomRes.ok && tokenRes.ok) {
        const roomJson  = await roomRes.json();
        const tokenJson = await tokenRes.json();
        setChatRoomId(roomJson?.data?.room?.id);
        setChatArchived(roomJson?.data?.room?.is_active === false);
        setChatToken(tokenJson?.data?.token ?? null);
      }

      // Refresh token every 90 min (tokens expire in 2h)
      if (refreshTokenRef.current) clearInterval(refreshTokenRef.current);
      refreshTokenRef.current = setInterval(refreshChatToken, 90 * 60 * 1000);
    } catch { /* non-fatal */ }
  }, [refreshChatToken]);

  // Fetch the org's billing plan as soon as auth is confirmed.
  // Runs whenever authState flips to 'authed' and the plan hasn't been loaded yet.
  useEffect(() => {
    if (authState === 'authed') loadOrgChat();
    return () => {
      if (refreshTokenRef.current) clearInterval(refreshTokenRef.current);
    };
  }, [authState, loadOrgChat]);

  useEffect(() => {
    if (authState !== 'authed' || planReady) return;
    fetch(`${API_BASE}/billing/plan`, { credentials: 'include' })
      .then(r => r.ok ? r.json() : null)
      .then(json => {
        const plan = json?.data?.plan as PlanId | undefined;
        const features = json?.data?.features as Partial<PlanFeatures> | undefined;
        _loadFromServer(plan ?? 'launch', features ?? {});
      })
      .catch(() => {
        _loadFromServer('launch', {});
      });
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
    <div className="h-screen bg-neutral-50 dark:bg-neutral-900 flex transition-colors overflow-hidden">
      <TrialExpiredModal />
      <IdleWarningModal
        variant="org"
        isWarning={isWarning}
        secondsLeft={secondsLeft}
        onStay={reset}
        onLogout={orgLogout}
      />
      <Sidebar mobileOpen={mobileSidebarOpen} onMobileClose={() => setMobileSidebarOpen(false)} />
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        <Header onMobileMenuClick={() => setMobileSidebarOpen(true)} />
        <main className="flex-1 p-6 overflow-y-auto min-h-0">
          {children}
        </main>
      </div>

      {/* ── Floating org chat (hidden on /chat page which has its own full UI) ── */}
      {chatEnabled && router.pathname !== '/chat' && (
        <>
          {/* Expand/collapse button */}
          <button
            onClick={() => setChatOpen((o) => !o)}
            title="Organization Chat"
            className="fixed bottom-6 right-6 z-50 w-12 h-12 flex items-center justify-center rounded-full bg-primary-600 hover:bg-primary-700 text-white shadow-lg transition-all"
          >
            {chatOpen ? <X className="w-5 h-5" /> : <MessageCircle className="w-5 h-5" />}
          </button>

          {/* Chat panel — fixed height so the message list doesn't overflow */}
          {chatOpen && (
            <div className="fixed bottom-20 right-6 z-50 w-80 sm:w-96 h-[480px] shadow-2xl rounded-xl overflow-hidden flex flex-col">
              <ChatWindow
                roomId={chatRoomId}
                token={chatToken}
                roomName="Organization Chat"
                isArchived={chatArchived}
                isAdmin
                className="h-full"
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}
