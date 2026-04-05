'use client';

import { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { useStore } from '@/store';
import { useMySignups } from '@/hooks/useEvents';
import { useProfile, useBadges } from '@/hooks/useProfile';
import { useAnnouncements } from '@/hooks/useMessages';
import ShiftCard from '@/components/ShiftCard';
import { Skeleton } from '@/components/Skeleton';
import { safeFormatDistance } from '@/lib/dateUtils';
import { Bell, Calendar, Clock, Star, AlertCircle } from 'lucide-react';
import Link from 'next/link';

const NotificationCenter = dynamic(
  () => import('@/components/NotificationCenter'),
  { ssr: false },
);

export default function DashboardPage() {
  const user = useStore((s) => s.user);
  const { data: profile, isLoading: profileLoading, isError: profileError } = useProfile();
  const { data: badges } = useBadges();
  const { data: signups, isLoading: signupsLoading, isError: signupsError } = useMySignups();
  const { data: announcements } = useAnnouncements();
  const [showNotifs, setShowNotifs] = useState(false);

  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const allUpcomingShifts = useMemo(
    () =>
      (signups ?? []).filter(
        (s) => !s.checkedIn && s.date >= today,
      ),
    [signups, today],
  );

  const upcomingShifts = useMemo(() => allUpcomingShifts.slice(0, 3), [allUpcomingShifts]);

  const unreadCount = useMemo(
    () => (announcements ?? []).filter((a) => !a.isRead).length,
    [announcements],
  );

  return (
    <div className="min-h-full px-4 py-6">
      {/* Header */}
      <div className="mb-6 flex items-start justify-between">
        <div>
          <p className="text-sm text-gray-500">Good to see you,</p>
          <h1 className="text-xl font-bold text-gray-900">
            {user?.name?.split(' ')[0] ?? 'Volunteer'}
          </h1>
        </div>
        <button
          onClick={() => setShowNotifs(true)}
          className="relative rounded-xl bg-white p-2.5 shadow-sm ring-1 ring-gray-100"
          aria-label="Notifications"
        >
          <Bell className="h-5 w-5 text-gray-600" />
          {unreadCount > 0 && (
            <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>
      </div>

      {/* Stats row */}
      <div className="mb-6 grid grid-cols-3 gap-3">
        {profileLoading ? (
          <>
            <Skeleton className="h-20 rounded-2xl" />
            <Skeleton className="h-20 rounded-2xl" />
            <Skeleton className="h-20 rounded-2xl" />
          </>
        ) : profileError ? (
          <div className="col-span-3 flex items-center gap-2 rounded-2xl bg-red-50 p-3 text-xs text-red-600 ring-1 ring-red-100">
            <AlertCircle className="h-4 w-4 shrink-0" />
            Could not load your stats — pull to refresh.
          </div>
        ) : (
          <>
            <StatCard
              icon={<Clock className="h-4 w-4 text-blue-600" />}
              label="Hours"
              value={profile?.totalHours ?? 0}
            />
            <StatCard
              icon={<Star className="h-4 w-4 text-yellow-500" />}
              label="Badges"
              value={badges?.length ?? 0}
            />
            <StatCard
              icon={<Calendar className="h-4 w-4 text-green-600" />}
              label="Upcoming"
              value={allUpcomingShifts.length}
            />
          </>
        )}
      </div>

      {/* Upcoming shifts */}
      <section className="mb-6">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-500">
          Upcoming shifts
        </h2>
        {signupsLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-24 rounded-2xl" />
            <Skeleton className="h-24 rounded-2xl" />
            <Skeleton className="h-24 rounded-2xl" />
          </div>
        ) : signupsError ? (
          <div className="flex items-center gap-2 rounded-2xl bg-red-50 p-4 text-sm text-red-600 ring-1 ring-red-100">
            <AlertCircle className="h-4 w-4 shrink-0" />
            Could not load your shifts — check your connection.
          </div>
        ) : upcomingShifts.length === 0 ? (
          <div className="rounded-2xl bg-white p-5 text-center text-sm text-gray-400 shadow-sm ring-1 ring-gray-100">
            No upcoming shifts — browse the schedule to sign up!
          </div>
        ) : (
          <div className="space-y-3">
            {upcomingShifts.map((s) => (
              <ShiftCard key={s.id} signup={s} />
            ))}
          </div>
        )}
      </section>

      {/* Recent announcements */}
      {announcements && announcements.length > 0 && (
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500">
              Recent updates
            </h2>
            {announcements.length > 2 && (
              <Link
                href="/messages"
                className="text-xs font-medium text-blue-600 hover:underline"
              >
                View all
              </Link>
            )}
          </div>
          <div className="space-y-2">
            {announcements.slice(0, 2).map((a) => (
              <div
                key={a.id}
                className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-100"
              >
                <div className="flex items-start gap-3">
                  {!a.isRead && (
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-blue-500" />
                  )}
                  <div className={!a.isRead ? '' : 'pl-5'}>
                    <p className="text-sm font-medium text-gray-900">{a.title}</p>
                    <p className="mt-0.5 text-xs text-gray-500">
                      {safeFormatDistance(a.postedAt)}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {showNotifs && (
        <NotificationCenter onClose={() => setShowNotifs(false)} />
      )}
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl bg-white p-3 shadow-sm ring-1 ring-gray-100">
      {icon}
      <p className="mt-1 text-xl font-bold text-gray-900">{value}</p>
      <p className="text-[11px] text-gray-500">{label}</p>
    </div>
  );
}
