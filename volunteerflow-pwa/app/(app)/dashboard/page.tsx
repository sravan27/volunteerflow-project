'use client';

import { useStore } from '@/store';
import { useMySignups } from '@/hooks/useEvents';
import { useProfile, useBadges } from '@/hooks/useProfile';
import { useAnnouncements } from '@/hooks/useMessages';
import ShiftCard from '@/components/ShiftCard';
import { Skeleton } from '@/components/Skeleton';
import NotificationCenter from '@/components/NotificationCenter';
import { formatDistanceToNow } from 'date-fns';
import { Bell, Calendar, Clock, Star } from 'lucide-react';
import { useState } from 'react';

export default function DashboardPage() {
  const user = useStore((s) => s.user);
  const { data: profile, isLoading: profileLoading } = useProfile();
  const { data: badges } = useBadges();
  const { data: signups, isLoading: signupsLoading } = useMySignups();
  const { data: announcements } = useAnnouncements();
  const [showNotifs, setShowNotifs] = useState(false);

  const upcomingShifts = (signups ?? [])
    .filter((s) => !s.checkedIn && new Date(s.date) >= new Date())
    .slice(0, 3);

  const unreadCount = (announcements ?? []).filter((a) => !a.isRead).length;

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
              value={upcomingShifts.length}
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
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-500">
            Recent updates
          </h2>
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
                      {formatDistanceToNow(new Date(a.postedAt), {
                        addSuffix: true,
                      })}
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
