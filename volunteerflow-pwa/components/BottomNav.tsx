'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutDashboard, Calendar, QrCode, MessageSquare, User } from 'lucide-react';
import clsx from 'clsx';
import { useAnnouncements } from '@/hooks/useMessages';

const NAV_ITEMS = [
  { href: '/dashboard', label: 'Home',     icon: LayoutDashboard },
  { href: '/schedule',  label: 'Schedule', icon: Calendar },
  { href: '/scan',      label: 'Scan',     icon: QrCode },
  { href: '/messages',  label: 'Updates',  icon: MessageSquare },
  { href: '/profile',   label: 'Profile',  icon: User },
] as const;

export default function BottomNav() {
  const pathname = usePathname();
  const { data: announcements } = useAnnouncements();
  const unread = (announcements ?? []).filter((a) => !a.isRead).length;

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-40 border-t border-gray-100 bg-white"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div className="flex">
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          const showBadge = href === '/messages' && unread > 0;
          return (
            <Link
              key={href}
              href={href}
              className={clsx(
                'relative flex flex-1 flex-col items-center gap-1 py-2.5 text-[11px] font-medium transition',
                active ? 'text-blue-600' : 'text-gray-400',
              )}
              aria-current={active ? 'page' : undefined}
            >
              <span className="relative">
                <Icon className="h-5 w-5" strokeWidth={active ? 2.5 : 1.8} />
                {showBadge && (
                  <span className="absolute -right-1.5 -top-1.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-red-500 text-[9px] font-bold text-white">
                    {unread > 9 ? '9+' : unread}
                  </span>
                )}
              </span>
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
