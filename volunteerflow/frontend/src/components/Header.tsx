'use client';

import { Bell, Search, User, Moon, Sun, LogOut, MessageSquare, LifeBuoy, Menu } from 'lucide-react';
import { useTheme } from '@/context/ThemeContext';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import dynamic from 'next/dynamic';

const FeedbackModal = dynamic(() => import('./FeedbackModal'), { ssr: false });
const TicketsDropdown = dynamic(() => import('./TicketsDropdown'), { ssr: false });

interface UserInfo {
  name: string;
  email: string;
}

function getUserInfo(): UserInfo {
  if (typeof window === 'undefined') {
    return { name: 'Admin User', email: '' };
  }
  try {
    const stored = sessionStorage.getItem('vf_user');
    if (stored) {
      const parsed = JSON.parse(stored) as Partial<UserInfo>;
      return {
        name: parsed.name || 'Admin User',
        email: parsed.email || '',
      };
    }
  } catch {
    // Ignore parse errors
  }
  return { name: 'Admin User', email: '' };
}

interface HeaderProps {
  onMobileMenuClick?: () => void;
}

export default function Header({ onMobileMenuClick }: HeaderProps = {}) {
  const { theme, toggleTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [userInfo, setUserInfo] = useState<UserInfo>({ name: 'Admin User', email: '' });
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);
  const [isTicketsOpen, setIsTicketsOpen] = useState(false);
  const [activeTicketCount, setActiveTicketCount] = useState(0);
  const router = useRouter();

  useEffect(() => {
    setMounted(true);
    setUserInfo(getUserInfo());
  }, []);

  const handleLogout = async () => {
    sessionStorage.removeItem('vf_user');
    sessionStorage.removeItem('vf_role');
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }).catch(() => {});
    router.push('/');
  };

  return (
    <>
    <header
      className="bg-white dark:bg-neutral-900 px-6 py-3 transition-colors"
      style={{ boxShadow: '0 2px 12px rgba(0,0,0,0.06)' }}
    >
      <div className="flex items-center justify-between gap-4">
        {/* Mobile hamburger */}
        {onMobileMenuClick && (
          <button
            onClick={onMobileMenuClick}
            className="lg:hidden p-2 -ml-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full transition-colors"
            aria-label="Open navigation menu"
          >
            <Menu className="w-[20px] h-[20px] text-neutral-600 dark:text-neutral-300" />
          </button>
        )}
        {/* Search */}
        <div className="flex-1 max-w-md">
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400 dark:text-neutral-500" aria-hidden="true" />
            <input
              type="search"
              placeholder="Search coming soon..."
              aria-label="Search"
              disabled
              title="Search coming soon"
              className="w-full pl-10 pr-4 py-2 bg-neutral-100 dark:bg-neutral-800 border-0 rounded-full text-sm placeholder-neutral-400 dark:placeholder-neutral-500 transition-colors cursor-not-allowed opacity-60"
            />
          </div>
        </div>

        <div className="flex items-center gap-1">
          {/* Dark mode toggle */}
          {mounted && (
            <button
              onClick={toggleTheme}
              className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full transition-colors"
              aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            >
              {theme === 'light' ? (
                <Moon className="w-[18px] h-[18px] text-neutral-500 dark:text-neutral-400" />
              ) : (
                <Sun className="w-[18px] h-[18px] text-neutral-500 dark:text-neutral-400" />
              )}
            </button>
          )}

          {/* Feedback */}
          <button
            onClick={() => setIsFeedbackOpen(true)}
            className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full transition-colors"
            aria-label="Send feedback"
          >
            <MessageSquare className="w-[18px] h-[18px] text-neutral-500 dark:text-neutral-400" />
          </button>

          {/* Support tickets */}
          <div className="relative">
            <button
              onClick={() => setIsTicketsOpen(o => !o)}
              onMouseDown={e => e.stopPropagation()}
              className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full transition-colors relative"
              aria-label={`Support tickets${activeTicketCount > 0 ? ` (${activeTicketCount} active)` : ''}`}
              aria-expanded={isTicketsOpen}
              aria-haspopup="dialog"
            >
              <LifeBuoy className="w-[18px] h-[18px] text-neutral-500 dark:text-neutral-400" />
              {activeTicketCount > 0 && (
                <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-red-500" aria-hidden="true" />
              )}
            </button>
            <TicketsDropdown
              isOpen={isTicketsOpen}
              onClose={() => setIsTicketsOpen(false)}
              onActiveCountChange={setActiveTicketCount}
            />
          </div>

          {/* Notifications */}
          <button
            className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full transition-colors"
            aria-label="Notifications"
          >
            <Bell className="w-[18px] h-[18px] text-neutral-500 dark:text-neutral-400" />
          </button>

          {/* Logout */}
          <button
            onClick={handleLogout}
            className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full transition-colors"
            aria-label="Sign out"
          >
            <LogOut className="w-[18px] h-[18px] text-neutral-500 dark:text-neutral-400" />
          </button>

          {/* User avatar */}
          <div className="flex items-center gap-2.5 pl-2 ml-1 border-l border-neutral-200 dark:border-neutral-700" aria-label="Signed in user">
            <div className="w-8 h-8 bg-primary-100 dark:bg-primary-900/50 rounded-full flex items-center justify-center shrink-0" aria-hidden="true">
              <User className="w-4 h-4 text-primary-600 dark:text-primary-400" />
            </div>
            <div className="text-left hidden lg:block">
              <p className="text-sm font-medium text-neutral-800 dark:text-neutral-100 leading-tight">
                {mounted ? userInfo.name : 'Admin User'}
              </p>
              {mounted && userInfo.email && (
                <p className="text-xs text-neutral-400 dark:text-neutral-500 leading-tight">{userInfo.email}</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </header>
    <FeedbackModal isOpen={isFeedbackOpen} onClose={() => setIsFeedbackOpen(false)} />
    </>
  );
}
