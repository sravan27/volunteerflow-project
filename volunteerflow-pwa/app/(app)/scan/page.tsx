'use client';

import { useState } from 'react';
import { useStore } from '@/store';
import { useCheckin } from '@/hooks/useCheckin';
import QRScanner from '@/components/QRScanner';
import { CheckCircle, XCircle, WifiOff } from 'lucide-react';
import clsx from 'clsx';

type ScanState = 'idle' | 'scanned' | 'success' | 'error' | 'offline';

export default function ScanPage() {
  const user = useStore((s) => s.user);
  const enqueue = useStore((s) => s.enqueue);
  const { mutate: checkin, isPending } = useCheckin();

  const [state, setState] = useState<ScanState>('idle');
  const [message, setMessage] = useState('');
  const [lastToken, setLastToken] = useState('');

  function handleScan(token: string) {
    if (isPending || state === 'success') return;
    setLastToken(token);
    setState('scanned');

    const email = user?.email ?? '';
    const name = user?.name ?? '';

    if (!navigator.onLine) {
      enqueue({ token, email, name });
      setState('offline');
      setMessage('You are offline. Check-in queued and will sync automatically.');
      return;
    }

    checkin(
      { token, email, name },
      {
        onSuccess: (res) => {
          setState('success');
          setMessage(
            res.eventTitle
              ? `Checked in to "${res.eventTitle}" successfully!`
              : res.message ?? 'Checked in!',
          );
        },
        onError: (err) => {
          setState('error');
          setMessage(err.message ?? 'Check-in failed. Please try again.');
        },
      },
    );
  }

  function reset() {
    setState('idle');
    setMessage('');
    setLastToken('');
  }

  return (
    <div className="flex min-h-full flex-col px-4 py-6">
      <h1 className="mb-1 text-xl font-bold text-gray-900">QR Check-in</h1>
      <p className="mb-5 text-sm text-gray-500">
        Scan the event QR code to check in for your shift.
      </p>

      {(state === 'idle' || state === 'scanned') && (
        <div className="flex-1">
          <QRScanner onScan={handleScan} active={state === 'idle'} />
          {state === 'scanned' && isPending && (
            <div className="mt-4 flex items-center justify-center gap-2 text-sm text-gray-600">
              <div className="h-4 w-4 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
              Checking in…
            </div>
          )}
        </div>
      )}

      {state !== 'idle' && state !== 'scanned' && (
        <div className="flex flex-1 flex-col items-center justify-center gap-5 text-center">
          {state === 'success' && (
            <CheckCircle className="h-16 w-16 text-green-500" />
          )}
          {state === 'error' && (
            <XCircle className="h-16 w-16 text-red-500" />
          )}
          {state === 'offline' && (
            <WifiOff className="h-16 w-16 text-yellow-500" />
          )}

          <div>
            <p
              className={clsx(
                'text-lg font-semibold',
                state === 'success' && 'text-green-700',
                state === 'error' && 'text-red-700',
                state === 'offline' && 'text-yellow-700',
              )}
            >
              {state === 'success' && 'Check-in complete!'}
              {state === 'error' && 'Check-in failed'}
              {state === 'offline' && 'Queued for later'}
            </p>
            <p className="mt-2 max-w-xs text-sm text-gray-600">{message}</p>
            {lastToken && (
              <p className="mt-1 text-xs text-gray-400 break-all">
                Token: {lastToken.slice(0, 20)}…
              </p>
            )}
          </div>

          <button
            onClick={reset}
            className="rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 active:scale-95"
          >
            Scan another
          </button>
        </div>
      )}

      {/* Offline queue badge */}
      <OfflineQueueBadge />
    </div>
  );
}

function OfflineQueueBadge() {
  const queue = useStore((s) => s.queue);
  if (queue.length === 0) return null;
  return (
    <div className="mt-4 flex items-center gap-2 rounded-xl bg-yellow-50 p-3 text-sm text-yellow-800 ring-1 ring-yellow-200">
      <WifiOff className="h-4 w-4 shrink-0" />
      <span>
        {queue.length} check-in{queue.length !== 1 ? 's' : ''} queued offline
      </span>
    </div>
  );
}
