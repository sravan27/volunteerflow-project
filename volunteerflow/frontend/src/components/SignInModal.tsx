import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/router';
import { Eye, EyeOff, X } from 'lucide-react';

interface Props {
  open: boolean;
  onClose: () => void;
}

// Use the Next.js rewrite proxy so cookies are same-origin (not third-party)
const BASE_URL = typeof window !== 'undefined' ? '/api' : (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api').replace(/\/$/, '');

export function SignInModal({ open, onClose }: Props) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [unverified, setUnverified] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);

  // Focus email on open; Esc closes
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => emailRef.current?.focus(), 60);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => { clearTimeout(t); window.removeEventListener('keydown', onKey); };
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError('Please enter your email and password.');
      return;
    }
    setLoading(true);
    setError('');
    setUnverified(false);

    // 1. Try org login
    try {
      const res = await fetch(`${BASE_URL}/auth/login`, {
        method: 'POST',
        credentials: 'include', // receive httpOnly vf_token cookie
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (res.ok) {
        if (data?.data?.requiresTwoFactor) {
          // 2FA step exists on /auth — redirect there rather than crashing on missing user object
          onClose();
          router.replace('/auth?tfa=1');
          return;
        }
        const { user } = data.data ?? data;
        // Token is set as httpOnly cookie by the server — do not store in sessionStorage
        sessionStorage.setItem('vf_user', JSON.stringify({
          email: user.email,
          name: user.fullName,
          orgName: user.orgName ?? '',
        }));
        onClose();
        router.replace('/dashboard');
        return;
      }
      // Email not verified — show specific message; do not fall through to staff login
      if (data?.error === 'email_not_verified') {
        setUnverified(true);
        setLoading(false);
        return;
      }
      // Other org errors (wrong password, account not found) — fall through to try staff login
    } catch { /* network error — fall through to staff */ }

    // 2. Try staff login
    try {
      const res = await fetch(`${BASE_URL}/staff/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include', // receives httpOnly vf_staff_token cookie
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (res.ok) {
        // Token is in httpOnly cookie — only store display profile
        sessionStorage.setItem('vf_staff_user', JSON.stringify(data.user));
        onClose();
        router.replace('/staff');
        return;
      }
    } catch { /* both failed */ }

    setError('Invalid email or password. Please try again.');
    setLoading(false);
  };

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Sign in"
    >
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />

      {/* Panel */}
      <div
        className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="px-8 pt-8 pb-7">
          {/* Brand */}
          <div className="mb-6">
            <img src="/vf-logo-full.png" alt="VolunteerFlow" style={{ height: 36, width: 'auto', display: 'block' }} />
          </div>

          <h2 className="text-2xl font-bold text-gray-900 mb-1">Welcome back</h2>
          <p className="text-sm text-gray-500 mb-6">Sign in to continue to your dashboard</p>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">
                Email address
              </label>
              <input
                ref={emailRef}
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="you@nonprofit.org"
                className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent outline-none placeholder-gray-400 transition-colors"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-sm font-medium text-gray-700">Password</label>
                <button
                  type="button"
                  onClick={() => { onClose(); router.push('/forgot-password'); }}
                  className="text-xs text-emerald-600 hover:text-emerald-700 font-medium transition-colors"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <input
                  type={showPw ? 'text' : 'password'}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full px-3.5 py-2.5 pr-10 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent outline-none placeholder-gray-400 transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPw(v => !v)}
                  tabIndex={-1}
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
                >
                  {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {unverified && (
              <div className="text-sm bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-amber-800">
                Please verify your email before signing in.{' '}
                <button
                  type="button"
                  className="font-semibold underline hover:no-underline"
                  onClick={() => fetch(`${BASE_URL}/auth/resend-verification`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email }),
                  }).then(() => setError('Verification email resent — check your inbox.')).catch(() => {})}
                >
                  Resend verification email
                </button>
              </div>
            )}
            {error && (
              <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold rounded-lg transition-colors text-sm"
            >
              {loading ? 'Signing in…' : 'Sign In'}
            </button>
          </form>

          <p className="text-center text-sm text-gray-500 mt-5">
            New to VolunteerFlow?{' '}
            <a
              href="/signup"
              className="text-emerald-600 hover:text-emerald-700 font-semibold transition-colors"
            >
              Create a free account
            </a>
          </p>

          <div className="mt-6 pt-5 border-t border-gray-100">
            <p className="text-xs text-center text-gray-400 mb-3">Looking for a different portal?</p>
            <div className="flex gap-2">
              <a
                href="/volunteerportal"
                className="flex-1 py-2 text-center text-sm font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50 hover:border-gray-300 transition-colors"
              >
                Volunteer Portal
              </a>
              <a
                href="/kiosk"
                className="flex-1 py-2 text-center text-sm font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50 hover:border-gray-300 transition-colors"
              >
                Kiosk Portal
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
