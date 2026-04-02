'use client';

import { useState } from 'react';
import { useEvents, useMySignups, useSignUp } from '@/hooks/useEvents';
import { Skeleton } from '@/components/Skeleton';
import { format, parseISO, isAfter } from 'date-fns';
import { MapPin, Calendar, Users, ChevronDown, ChevronUp } from 'lucide-react';
import clsx from 'clsx';

type Tab = 'upcoming' | 'mine';

export default function SchedulePage() {
  const [tab, setTab] = useState<Tab>('upcoming');
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);

  const { data: events, isLoading: eventsLoading } = useEvents();
  const { data: mySignups, isLoading: myLoading } = useMySignups();
  const { mutate: signUp, isPending: signingUp } = useSignUp();

  const filteredEvents = (events ?? []).filter(
    (e) =>
      isAfter(parseISO(e.date), new Date()) &&
      (search === '' ||
        e.title.toLowerCase().includes(search.toLowerCase()) ||
        (e.location ?? '').toLowerCase().includes(search.toLowerCase())),
  );

  const upcomingSignups = (mySignups ?? []).filter((s) =>
    isAfter(parseISO(s.date), new Date()),
  );

  const pastSignups = (mySignups ?? []).filter(
    (s) => !isAfter(parseISO(s.date), new Date()),
  );

  return (
    <div className="min-h-full px-4 py-6">
      <h1 className="mb-4 text-xl font-bold text-gray-900">Schedule</h1>

      {/* Tabs */}
      <div className="mb-4 flex rounded-xl bg-gray-100 p-1">
        {(['upcoming', 'mine'] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={clsx(
              'flex-1 rounded-lg py-2 text-sm font-medium transition',
              tab === t
                ? 'bg-white text-gray-900 shadow-sm'
                : 'text-gray-500',
            )}
          >
            {t === 'upcoming' ? 'Browse events' : 'My schedule'}
          </button>
        ))}
      </div>

      {tab === 'upcoming' && (
        <>
          {/* Search */}
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search events..."
            className="mb-4 w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          />

          {eventsLoading ? (
            <div className="space-y-3">
              {[...Array(4)].map((_, i) => (
                <Skeleton key={i} className="h-32 rounded-2xl" />
              ))}
            </div>
          ) : filteredEvents.length === 0 ? (
            <EmptyState message="No events found." />
          ) : (
            <div className="space-y-3">
              {filteredEvents.map((event) => (
                <div
                  key={event.id}
                  className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-gray-100"
                >
                  {event.coverImage && (
                    <img
                      src={event.coverImage}
                      alt={event.title}
                      className="h-32 w-full object-cover"
                    />
                  )}
                  <div className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1">
                        <h3 className="font-semibold text-gray-900">
                          {event.title}
                        </h3>
                        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-500">
                          <span className="flex items-center gap-1">
                            <Calendar className="h-3 w-3" />
                            {format(parseISO(event.date), 'MMM d, yyyy')}
                          </span>
                          {event.location && (
                            <span className="flex items-center gap-1">
                              <MapPin className="h-3 w-3" />
                              {event.location}
                            </span>
                          )}
                        </div>
                      </div>
                      {!event.isSignedUp && (
                        <button
                          onClick={() =>
                            signUp({ eventId: event.id })
                          }
                          disabled={signingUp}
                          className="shrink-0 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:opacity-50"
                        >
                          Sign up
                        </button>
                      )}
                      {event.isSignedUp && (
                        <span className="shrink-0 rounded-xl bg-green-100 px-3 py-2 text-xs font-semibold text-green-700">
                          Signed up
                        </span>
                      )}
                    </div>

                    {/* Shifts accordion */}
                    {event.shifts && event.shifts.length > 0 && (
                      <>
                        <button
                          onClick={() =>
                            setExpanded(expanded === event.id ? null : event.id)
                          }
                          className="mt-3 flex w-full items-center gap-1 text-xs font-medium text-blue-600"
                        >
                          {event.shifts.length} shift
                          {event.shifts.length !== 1 ? 's' : ''}
                          {expanded === event.id ? (
                            <ChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                        </button>
                        {expanded === event.id && (
                          <div className="mt-2 space-y-2">
                            {event.shifts.map((shift) => (
                              <div
                                key={shift.id}
                                className="flex items-center justify-between rounded-xl bg-gray-50 px-3 py-2 text-xs"
                              >
                                <span className="text-gray-700">
                                  {shift.startTime
                                    ? format(new Date(shift.startTime), 'h:mm a')
                                    : '—'}
                                  {' – '}
                                  {shift.endTime
                                    ? format(new Date(shift.endTime), 'h:mm a')
                                    : '—'}
                                </span>
                                <span className="flex items-center gap-1 text-gray-500">
                                  <Users className="h-3 w-3" />
                                  {shift.currentVolunteers}/
                                  {shift.maxVolunteers}
                                </span>
                                {!event.isSignedUp && (
                                  <button
                                    onClick={() =>
                                      signUp({
                                        eventId: event.id,
                                        shiftId: shift.id,
                                      })
                                    }
                                    disabled={
                                      signingUp ||
                                      shift.currentVolunteers >=
                                        shift.maxVolunteers
                                    }
                                    className="rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white disabled:opacity-40"
                                  >
                                    {shift.currentVolunteers >= shift.maxVolunteers
                                      ? 'Full'
                                      : 'Pick'}
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {tab === 'mine' && (
        <div className="space-y-6">
          {myLoading ? (
            <Skeleton className="h-48 rounded-2xl" />
          ) : (
            <>
              {upcomingSignups.length > 0 && (
                <section>
                  <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
                    Upcoming
                  </h2>
                  <div className="space-y-2">
                    {upcomingSignups.map((s) => (
                      <MyShiftRow key={s.id} signup={s} />
                    ))}
                  </div>
                </section>
              )}

              {pastSignups.length > 0 && (
                <section>
                  <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
                    Past
                  </h2>
                  <div className="space-y-2">
                    {pastSignups.map((s) => (
                      <MyShiftRow key={s.id} signup={s} past />
                    ))}
                  </div>
                </section>
              )}

              {upcomingSignups.length === 0 && pastSignups.length === 0 && (
                <EmptyState message="You haven't signed up for any events yet." />
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function MyShiftRow({
  signup,
  past,
}: {
  signup: {
    id: string;
    eventTitle: string;
    date: string;
    location?: string;
    shiftStart?: string;
    shiftEnd?: string;
    checkedIn: boolean;
    status: string;
  };
  past?: boolean;
}) {
  return (
    <div
      className={clsx(
        'rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-100',
        past && 'opacity-60',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-gray-900">
            {signup.eventTitle}
          </p>
          <p className="mt-0.5 text-xs text-gray-500">
            {format(parseISO(signup.date), 'EEE, MMM d')}
            {signup.shiftStart && (
              <>
                {' · '}
                {format(new Date(signup.shiftStart), 'h:mm a')}–
                {format(new Date(signup.shiftEnd!), 'h:mm a')}
              </>
            )}
          </p>
          {signup.location && (
            <p className="mt-0.5 flex items-center gap-1 text-xs text-gray-400">
              <MapPin className="h-3 w-3" /> {signup.location}
            </p>
          )}
        </div>
        <span
          className={clsx(
            'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold',
            signup.checkedIn
              ? 'bg-green-100 text-green-700'
              : past
                ? 'bg-gray-100 text-gray-500'
                : 'bg-blue-100 text-blue-700',
          )}
        >
          {signup.checkedIn ? 'Checked in' : past ? 'Past' : 'Upcoming'}
        </span>
      </div>
    </div>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="rounded-2xl bg-white p-8 text-center text-sm text-gray-400 shadow-sm ring-1 ring-gray-100">
      {message}
    </div>
  );
}
