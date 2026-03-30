import { useState, useEffect } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
const BASE_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api').replace(/\/$/, '');

async function publicFetch<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const json = await res.json().catch(() => ({})) as { success?: boolean; data?: T; error?: string };
  if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
  return (json?.success !== undefined && 'data' in json ? json.data : json) as T;
}

interface EventInfo {
  tokenId: string;
  eventId: string;
  eventTitle: string;
  startDate: string | null;
  endDate: string | null;
  location: string;
  orgName: string;
  label: string;
}

interface CheckinResult {
  checkinId: string;
  alreadyCheckedIn: boolean;
  checkedInAt: string;
}

function formatDate(iso: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'long', day: 'numeric' }) +
    ' · ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

export default function CheckinPage() {
  const router = useRouter();
  const token = router.query.token as string | undefined;

  const [eventInfo, setEventInfo]   = useState<EventInfo | null>(null);
  const [loadError, setLoadError]   = useState<string | null>(null);
  const [loading, setLoading]       = useState(true);

  const [email, setEmail]           = useState('');
  const [name, setName]             = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [result, setResult]         = useState<CheckinResult | null>(null);
  const [checkedOut, setCheckedOut] = useState(false);
  const [checkingOut, setCheckingOut] = useState(false);

  useEffect(() => {
    if (!token) return;
    publicFetch<EventInfo>('GET', `/checkin/public/${token}`)
      .then(data => setEventInfo(data))
      .catch(err => setLoadError(err.message))
      .finally(() => setLoading(false));
  }, [token]);

  const handleCheckin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !token) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const data = await publicFetch<CheckinResult>('POST', `/checkin/public/${token}`, {
        email: email.trim().toLowerCase(),
        name: name.trim(),
      });
      setResult(data);
    } catch (err) {
      setSubmitError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckout = async () => {
    if (!result || !token) return;
    setCheckingOut(true);
    try {
      await publicFetch('POST', `/checkin/public/${token}/checkout`, { checkinId: result.checkinId });
      setCheckedOut(true);
    } catch (err) {
      setSubmitError((err as Error).message);
    } finally {
      setCheckingOut(false);
    }
  };

  const orgDisplay = eventInfo?.orgName ?? 'VolunteerFlow';

  return (
    <>
      <Head>
        <title>{eventInfo ? `Check in — ${eventInfo.eventTitle}` : 'Event Check-in'}</title>
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
      </Head>

      <div className="min-h-screen bg-neutral-50 flex flex-col items-center px-4 py-10">
        {/* Loading */}
        {loading && (
          <div className="flex-1 flex items-center justify-center">
            <div className="w-8 h-8 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
          </div>
        )}

        {/* Error loading event */}
        {!loading && loadError && (
          <div className="max-w-sm w-full mt-10 text-center">
            <div className="w-16 h-16 rounded-full bg-red-100 flex items-center justify-center mx-auto mb-4">
              <svg className="w-8 h-8 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
              </svg>
            </div>
            <p className="text-lg font-bold text-neutral-800 mb-1">Link unavailable</p>
            <p className="text-sm text-neutral-500">{loadError}</p>
          </div>
        )}

        {/* Check-in form */}
        {!loading && eventInfo && !result && (
          <div className="max-w-sm w-full space-y-5">
            {/* Org / branding */}
            <div className="flex flex-col items-center gap-2 mb-1">
              <img src="/vf-logo-full.png" alt="VolunteerFlow" className="h-6 w-auto opacity-70" />
              <p className="text-xs font-semibold text-neutral-400 uppercase tracking-widest">{orgDisplay}</p>
            </div>

            {/* Event card */}
            <div className="bg-white rounded-2xl shadow-sm border border-neutral-200 p-5">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-primary-100 flex items-center justify-center shrink-0">
                  <svg className="w-5 h-5 text-primary-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-neutral-900 text-base leading-tight">{eventInfo.eventTitle}</p>
                  {eventInfo.label && <p className="text-xs text-neutral-500 mt-0.5">{eventInfo.label}</p>}
                </div>
              </div>
              {(eventInfo.startDate || eventInfo.location) && (
                <div className="mt-4 space-y-2">
                  {eventInfo.startDate && (
                    <p className="text-sm text-neutral-600 flex items-center gap-2">
                      <svg className="w-4 h-4 text-neutral-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      {formatDate(eventInfo.startDate)}
                    </p>
                  )}
                  {eventInfo.location && (
                    <p className="text-sm text-neutral-600 flex items-center gap-2">
                      <svg className="w-4 h-4 text-neutral-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                      </svg>
                      {eventInfo.location}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Form */}
            <div className="bg-white rounded-2xl shadow-sm border border-neutral-200 p-5">
              <p className="text-sm font-bold text-neutral-800 mb-4">Sign in to check in</p>
              <form onSubmit={handleCheckin} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-neutral-500 mb-1">Email address *</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full px-3 py-2.5 text-sm border border-neutral-300 rounded-lg bg-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none placeholder-neutral-400 transition-colors"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-500 mb-1">Your name</label>
                  <input
                    type="text"
                    value={name}
                    onChange={e => setName(e.target.value)}
                    placeholder="First Last"
                    className="w-full px-3 py-2.5 text-sm border border-neutral-300 rounded-lg bg-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none placeholder-neutral-400 transition-colors"
                  />
                  <p className="text-[10px] text-neutral-400 mt-1">Only needed if you&apos;re not already registered</p>
                </div>
                {submitError && (
                  <p className="text-xs text-red-600 bg-red-50 rounded-lg px-3 py-2">{submitError}</p>
                )}
                <button
                  type="submit"
                  disabled={submitting || !email.trim()}
                  className="w-full py-3 bg-primary-600 hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-bold rounded-xl transition-colors"
                >
                  {submitting ? 'Checking in…' : 'Check In'}
                </button>
              </form>
            </div>

            <p className="text-center text-[11px] text-neutral-400">
              Powered by <span className="font-semibold">VolunteerFlow</span>
            </p>
          </div>
        )}

        {/* Success state */}
        {!loading && result && !checkedOut && (
          <div className="max-w-sm w-full space-y-5">
            <p className="text-center text-xs font-semibold text-neutral-400 uppercase tracking-widest">{orgDisplay}</p>

            <div className="bg-white rounded-2xl shadow-sm border border-neutral-200 p-6 text-center">
              <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-4">
                <svg className="w-8 h-8 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <p className="text-xl font-bold text-neutral-900 mb-1">
                {result.alreadyCheckedIn ? 'Already checked in' : "You're checked in!"}
              </p>
              <p className="text-sm text-neutral-500 mb-1">{eventInfo?.eventTitle}</p>
              <p className="text-xs text-neutral-400">
                {new Date(result.checkedInAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
              </p>
            </div>

            <div className="bg-white rounded-2xl shadow-sm border border-neutral-200 p-5">
              <p className="text-xs text-neutral-500 mb-3 text-center">When you&apos;re done volunteering, check out to log your hours.</p>
              <button
                onClick={handleCheckout}
                disabled={checkingOut}
                className="w-full py-2.5 border border-neutral-300 hover:bg-neutral-50 disabled:opacity-50 text-neutral-700 text-sm font-semibold rounded-xl transition-colors"
              >
                {checkingOut ? 'Checking out…' : 'Check Out'}
              </button>
              {submitError && <p className="text-xs text-red-600 mt-2 text-center">{submitError}</p>}
            </div>

            <p className="text-center text-[11px] text-neutral-400">
              Powered by <span className="font-semibold">VolunteerFlow</span>
            </p>
          </div>
        )}

        {/* Checked out state */}
        {!loading && checkedOut && (
          <div className="max-w-sm w-full space-y-5">
            <p className="text-center text-xs font-semibold text-neutral-400 uppercase tracking-widest">{orgDisplay}</p>

            <div className="bg-white rounded-2xl shadow-sm border border-neutral-200 p-6 text-center">
              <div className="w-16 h-16 rounded-full bg-primary-100 flex items-center justify-center mx-auto mb-4">
                <svg className="w-8 h-8 text-primary-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <p className="text-xl font-bold text-neutral-900 mb-1">Thanks for volunteering!</p>
              <p className="text-sm text-neutral-500">{eventInfo?.eventTitle}</p>
              <p className="text-xs text-neutral-400 mt-1">Your hours have been recorded.</p>
            </div>

            <p className="text-center text-[11px] text-neutral-400">
              Powered by <span className="font-semibold">VolunteerFlow</span>
            </p>
          </div>
        )}
      </div>
    </>
  );
}
