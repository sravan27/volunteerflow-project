import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { io } from 'socket.io-client';
import { staffApi } from '@/lib/staffApi';

// WebSockets cannot go through the Next.js proxy — connect directly to backend origin.
const SOCKET_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001')
  .replace(/\/api\/?$/, '')
  .replace(/\/$/, '');

interface AlertCountResponse {
  unread: number;
}

export function AlertBell() {
  const router = useRouter();
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    let cancelled = false;

    // 1. Fetch initial unread count from REST
    staffApi.get('/alerts/count')
      .then((data) => {
        if (cancelled) return;
        const unreadCount = typeof (data as AlertCountResponse)?.unread === 'number'
          ? (data as AlertCountResponse).unread
          : 0;
        setUnread(unreadCount);
      })
      .catch(() => {
        // Silently ignore fetch errors — bell shows 0
      });

    // 2. Connect socket.io to /staff namespace with credentials (sends vf_staff_token cookie)
    const socket = io(`${SOCKET_URL}/staff`, {
      path: '/socket.io',
      withCredentials: true,
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 5,
      reconnectionDelay: 2000,
    });

    // 3. Listen for new alert events and increment unread count
    socket.on('staff:alert:new', () => {
      if (cancelled) return;
      setUnread((prev) => prev + 1);
    });

    // 4. On unmount: disconnect socket
    return () => {
      cancelled = true;
      socket.disconnect();
    };
  }, []);

  return (
    <button
      onClick={() => router.push('/staff/alerts')}
      className="relative p-2 text-gray-400 hover:text-white transition"
      aria-label="Alerts"
    >
      {/* Bell SVG icon */}
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
        <path d="M13.73 21a2 2 0 0 1-3.46 0" />
      </svg>

      {/* Amber badge — hidden when count is 0 */}
      {unread > 0 && (
        <span className="absolute top-0 right-0 rounded-full bg-amber-500 text-black text-xs w-4 h-4 flex items-center justify-center font-bold leading-none">
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </button>
  );
}
