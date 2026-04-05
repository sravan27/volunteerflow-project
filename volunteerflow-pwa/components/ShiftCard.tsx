'use client';

import { format, parseISO, isValid } from 'date-fns';
import { MapPin, Clock, CheckCircle } from 'lucide-react';
import { useCancelSignup } from '@/hooks/useEvents';
import type { MySignup } from '@/hooks/useEvents';
import clsx from 'clsx';

interface Props {
  signup: MySignup;
  showCancel?: boolean;
}

export default function ShiftCard({ signup, showCancel }: Props) {
  const { mutate: cancel, isPending } = useCancelSignup();

  const shiftDate = signup.date ? parseISO(signup.date) : null;
  const validDate = shiftDate && isValid(shiftDate);

  const startTime =
    signup.shiftStart ? new Date(signup.shiftStart) : null;
  const endTime =
    signup.shiftEnd ? new Date(signup.shiftEnd) : null;
  const validTimes =
    startTime && endTime && isValid(startTime) && isValid(endTime);

  return (
    <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-gray-100">
      <div className={clsx('h-1.5', signup.checkedIn ? 'bg-green-400' : 'bg-blue-500')} />
      <div className="p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 min-w-0">
            <p className="truncate font-semibold text-gray-900">{signup.eventTitle}</p>
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-gray-500">
              <span className="flex items-center gap-1">
                <Clock className="h-3 w-3 shrink-0" />
                {validDate ? format(shiftDate, 'EEE, MMM d') : 'Date TBD'}
                {validTimes && (
                  <>
                    {' · '}
                    {format(startTime, 'h:mm a')}–{format(endTime, 'h:mm a')}
                  </>
                )}
              </span>
              {signup.location && (
                <span className="flex items-center gap-1">
                  <MapPin className="h-3 w-3 shrink-0" />
                  {signup.location}
                </span>
              )}
            </div>
          </div>

          {signup.checkedIn ? (
            <div className="flex shrink-0 items-center gap-1 rounded-full bg-green-100 px-2.5 py-1 text-xs font-semibold text-green-700">
              <CheckCircle className="h-3.5 w-3.5" />
              In
            </div>
          ) : showCancel ? (
            <button
              onClick={() =>
                cancel({ eventId: signup.eventId, shiftId: signup.shiftId })
              }
              disabled={isPending}
              className="shrink-0 rounded-xl border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-50"
            >
              Cancel
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
