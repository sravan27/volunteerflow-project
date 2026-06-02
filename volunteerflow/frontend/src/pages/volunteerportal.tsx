import { useState, useEffect, useCallback, useRef } from 'react';
import { Camera } from 'lucide-react';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/router';

const ChatWindow = dynamic(() => import('@/components/chat/ChatWindow'), { ssr: false });

// ─── Portal API client (cookie-based auth via httpOnly token) ────────────────

import { apiBase as BASE_URL } from '@/lib/apiBase';
import { getEmbedUrl, isDirectVideo } from '@/lib/videoEmbed';
import { groupEventsBySeries } from '../lib/eventGrouping';

async function portalFetch<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const json = await res.json().catch(() => ({})) as { success?: boolean; data?: T; error?: string; code?: string };
  // Prefer code over error so structured signals (e.g. 'no_password') survive while error stays generic for API observers
  if (!res.ok) throw new Error(json.code ?? json.error ?? `HTTP ${res.status}`);
  return (json?.success !== undefined && 'data' in json ? json.data : json) as T;
}

const portalApi = {
  get:    <T,>(path: string)               => portalFetch<T>('GET',    path),
  post:   <T,>(path: string, body: unknown) => portalFetch<T>('POST',   path, body),
  put:    <T,>(path: string, body: unknown) => portalFetch<T>('PUT',    path, body),
  delete: <T,>(path: string)               => portalFetch<T>('DELETE', path),
};

// ─── Types ────────────────────────────────────────────────────────────────────

interface EventShift {
  id: string;
  name: string;
  date: string;
  startTime: string;
  endTime: string;
  capacity: number;
  signedUp: number;
  role: string;
  description?: string;
}

interface PortalEvent {
  id: string;
  title: string;
  description: string;
  category: string;
  location: string;
  startDate: string | null;
  endDate: string | null;
  spotsAvailable: number;
  participantCount: number;
  shifts: EventShift[];
  recurrenceSeriesId?: string | null;
}

interface QuizQuestion {
  id: string;
  type: 'multiple-choice' | 'true-false' | 'short-answer';
  question: string;
  options?: string[];
  required: boolean;
}

interface FormField {
  id: string;
  type: 'text' | 'textarea' | 'select' | 'checkbox' | 'date';
  label: string;
  placeholder?: string;
  options?: string[];
  required: boolean;
}

interface TrainingSection {
  id: string;
  title: string;
  type: 'text' | 'video' | 'file' | 'quiz' | 'form';
  content?: string;
  videoUrl?: string;
  videoCaption?: string;
  filePrompt?: string;
  fileTypes?: string;
  questions?: QuizQuestion[];
  fields?: FormField[];
  required: boolean;
}

interface PortalCourse {
  id: string;
  title: string;
  description: string;
  category: string;
  color: string;
  estimatedMinutes: number;
  sections: TrainingSection[];
  dueDate: string | null;
  completedSections: string[];
  completed: boolean;
}

interface PortalSignup {
  id: string;
  event_id: string;
  shift_id: string | null;
  status: string;
  waitlist_position: number | null;
  title: string;
  start_date: string | null;
  end_date: string | null;
  location: string;
  category: string;
  description: string;
  chat_enabled?: boolean;
  shift_name?: string | null;
  shift_date?: string | null;
  shift_start_time?: string | null;
  shift_end_time?: string | null;
}

interface Availability {
  days: string[];
  times: string[];
}

interface VolunteerProfile {
  id: string;
  firstName: string;
  lastName: string;
  name: string;
  email: string;
  phone: string;
  joinDate: string;
  hoursContributed: number;
  status: string;
  availability?: Availability | null;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  emergencyContactRelationship?: string;
  avatarUrl?: string | null;
}

interface PortalBadge {
  id: string;
  name: string;
  icon: string;
  color: string;
  description: string;
  note: string;
  issuedAt: string;
  expiresAt: string | null;
}

interface PortalWaiver {
  id: string;
  name: string;
  content: string;
  version: number;
  isRequired: boolean;
  signed: boolean;
  signedAt: string | null;
  signedVersion: number | null;
  requireSignature: boolean;
  requireDate: boolean;
}

// ─── Icons ────────────────────────────────────────────────────────────────────

const EyeIcon = ({ open }: { open: boolean }) => open ? (
  <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" />
  </svg>
) : (
  <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
    <line x1="1" y1="1" x2="23" y2="23" />
  </svg>
);

// ─── Helpers ──────────────────────────────────────────────────────────────────

const inputCls = 'w-full px-3 py-2.5 text-sm border border-neutral-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none placeholder-neutral-400 dark:placeholder-neutral-500 transition-colors';

function getInitials(name: string): string {
  return name.split(' ').filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');
}

function parseEventDate(dateStr: string | null): { month: string; day: string; timeStr: string } {
  if (!dateStr) return { month: '—', day: '—', timeStr: '' };
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return { month: '—', day: '—', timeStr: '' };
  return {
    month: d.toLocaleDateString('en-US', { month: 'short' }).toUpperCase(),
    day: String(d.getDate()),
    timeStr: d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }),
  };
}

function formatEventTime(startDate: string | null, endDate: string | null): string {
  if (!startDate) return '';
  const s = parseEventDate(startDate);
  const e = endDate ? parseEventDate(endDate) : null;
  if (!e || !endDate) return s.timeStr;
  const eTime = new Date(endDate).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return `${s.timeStr} – ${eTime}`;
}

function isUpcoming(dateStr: string | null): boolean {
  if (!dateStr) return true;
  // Compare date strings (YYYY-MM-DD) so today's events count as upcoming, not past
  const today = new Date();
  const todayStr = today.getFullYear() + '-' +
    String(today.getMonth() + 1).padStart(2, '0') + '-' +
    String(today.getDate()).padStart(2, '0');
  return dateStr.slice(0, 10) >= todayStr;
}

function formatJoinDate(dateStr: string): string {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

// ─── Portal Theme ─────────────────────────────────────────────────────────────

interface PortalColors {
  bg: string;
  header: string;
  headerText: string;
  accent: string;
  accentText: string;
  card: string;
  text: string;
  subtext: string;
  border: string;
}

const DEFAULT_COLORS: PortalColors = {
  bg: '#f8fafc',
  header: '#2563eb',
  headerText: '#ffffff',
  accent: '#2563eb',
  accentText: '#ffffff',
  card: '#ffffff',
  text: '#1e293b',
  subtext: '#64748b',
  border: '#e2e8f0',
};

function blendRgb(c1: number[], c2: number[], t: number): string {
  return c1.map((v, i) => Math.round(v + (c2[i] - v) * t)).join(' ');
}

function applyPrimaryPalette(accentHex: string) {
  if (typeof window === 'undefined') return;
  const h = accentHex.replace('#', '');
  if (h.length !== 6) return;
  const r = parseInt(h.substring(0, 2), 16);
  const g = parseInt(h.substring(2, 4), 16);
  const b = parseInt(h.substring(4, 6), 16);
  if (isNaN(r) || isNaN(g) || isNaN(b)) return;
  const color = [r, g, b];
  const white = [255, 255, 255];
  const black = [0, 0, 0];
  const vars: Record<string, string> = {
    '--primary-50':  blendRgb(white, color, 0.06),
    '--primary-100': blendRgb(white, color, 0.13),
    '--primary-200': blendRgb(white, color, 0.26),
    '--primary-300': blendRgb(white, color, 0.44),
    '--primary-400': blendRgb(white, color, 0.64),
    '--primary-500': color.join(' '),
    '--primary-600': blendRgb(color, black, 0.18),
    '--primary-700': blendRgb(color, black, 0.34),
    '--primary-800': blendRgb(color, black, 0.48),
    '--primary-900': blendRgb(color, black, 0.60),
  };
  Object.entries(vars).forEach(([prop, val]) => {
    document.documentElement.style.setProperty(prop, val);
  });
}

// ─── Login Page ───────────────────────────────────────────────────────────────

function LoginPage({ onLogin, portalColors, portalName }: { onLogin: (profile: VolunteerProfile) => void; portalColors: PortalColors; portalName: string }) {
  const router = useRouter();
  const [mode, setMode]         = useState<'login' | 'setup' | 'forgot'>('login');
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm]   = useState('');
  const [showPw, setShowPw]     = useState(false);
  const [errors, setErrors]     = useState<Record<string, string>>({});
  const [loading, setLoading]   = useState(false);
  const [loginError, setLoginError] = useState('');
  const [setupDone, setSetupDone]   = useState(false);
  const [forgotSent, setForgotSent] = useState(false);
  const setupTokenParam = router.query.setup_token ?? router.query.token;
  const setupToken = typeof setupTokenParam === 'string'
    ? setupTokenParam.trim()
    : Array.isArray(setupTokenParam)
      ? setupTokenParam[0]?.trim() ?? ''
      : '';

  useEffect(() => {
    if (!router.isReady || !setupToken) return;
    setMode('setup');
    setLoginError('');
  }, [router.isReady, setupToken]);

  const submitLogin = async () => {
    const e: Record<string, string> = {};
    if (!email) e.email = 'Email is required';
    else if (!/\S+@\S+\.\S+/.test(email)) e.email = 'Enter a valid email';
    if (!password) e.password = 'Password is required';
    setErrors(e);
    if (Object.keys(e).length) return;

    setLoading(true);
    setLoginError('');
    try {
      await portalFetch<{ user: { id: string; email: string; fullName: string } }>(
        'POST', '/portal/login', { email: email.trim().toLowerCase(), password }
      );
      const profile = await portalApi.get<VolunteerProfile>('/portal/profile');
      onLogin(profile);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Login failed';
      if (msg === 'no_password') {
        if (setupToken) {
          setLoginError('');
          setMode('setup');
        } else {
          setLoginError('No password is set for this account. Please use your invite link to create a password.');
        }
      } else if (msg.includes('profile not found')) {
        setLoginError('No volunteer account found for this email. Contact your organization.');
      } else if (msg.includes('organization account')) {
        setLoginError(msg);
      } else {
        setLoginError('Invalid email or password.');
      }
    } finally {
      setLoading(false);
    }
  };

  const submitSetup = async () => {
    const e: Record<string, string> = {};
    if (!setupToken) e.token = 'Invalid or expired setup link. Please contact your organization for a new invite.';
    if (password.length < 8) e.password = 'Password must be at least 8 characters';
    if (password !== confirm) e.confirm = 'Passwords do not match';
    setErrors(e);
    if (Object.keys(e).length) return;

    setLoading(true);
    setLoginError('');
    try {
      await portalFetch('POST', '/portal/setup-password', { token: setupToken, password });
      setSetupDone(true);
      setMode('login');
      setPassword('');
      setConfirm('');
      router.replace('/volunteerportal', undefined, { shallow: true }).catch(() => {});
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Failed to set password');
    } finally {
      setLoading(false);
    }
  };

  const submitForgot = async () => {
    const e: Record<string, string> = {};
    if (!email) e.email = 'Email is required';
    else if (!/\S+@\S+\.\S+/.test(email)) e.email = 'Enter a valid email';
    setErrors(e);
    if (Object.keys(e).length) return;

    setLoading(true);
    setLoginError('');
    try {
      await portalFetch('POST', '/portal/forgot-password', { email: email.trim().toLowerCase() });
      setForgotSent(true);
    } catch {
      // Always show success to avoid enumeration
      setForgotSent(true);
    } finally {
      setLoading(false);
    }
  };

  const leftPanel = (
    <div className="hidden md:flex md:w-[440px] lg:w-[480px] flex-shrink-0 flex-col justify-end p-12 relative overflow-hidden" style={{ backgroundColor: portalColors.header }}>
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute -top-36 -left-24 w-[500px] h-[500px] rounded-full bg-primary-500 opacity-10" />
        <div className="absolute bottom-20 -right-16 w-72 h-72 rounded-full bg-primary-400 opacity-10" />
      </div>
      <div className="absolute inset-0 pointer-events-none" style={{ backgroundImage: 'radial-gradient(circle, rgba(255,255,255,0.07) 1px, transparent 1px)', backgroundSize: '28px 28px' }} />
      <div className="relative z-10">
        <div className="inline-flex items-center gap-2 mb-6 px-3 py-1.5 rounded-full border border-white/15 bg-white/10 text-white/70 text-xs font-semibold uppercase tracking-wider">
          <div className="w-1.5 h-1.5 rounded-full bg-primary-400" />
          {portalName || 'Volunteer Portal'}
        </div>
        <h1 className="text-4xl font-bold text-white leading-tight mb-4">
          Make a <span className="text-primary-400 italic">real</span> difference<br />in your community.
        </h1>
        <p className="text-white/55 text-[15px] leading-relaxed mb-10">
          Sign in to access your upcoming events, track your hours, and connect with your nonprofit team.
        </p>
        <div className="flex gap-8 pt-8 border-t border-white/10">
          {[['3,200+', 'Active volunteers'], ['48k', 'Hours contributed'], ['890', 'Events completed']].map(([val, label]) => (
            <div key={label}>
              <div className="text-2xl font-bold text-white">{val}</div>
              <div className="text-xs text-white/45 font-medium mt-0.5">{label}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  if (mode === 'setup') {
    return (
      <div className="min-h-screen flex bg-neutral-50 dark:bg-neutral-950">
        {leftPanel}
        <div className="flex-1 flex items-center justify-center p-8">
          <div className="w-full max-w-[420px]">
            <div className="mb-10">
              <img src="/vf-logo-full.png" alt="VolunteerFlow" style={{ height: 200, width: 560, objectFit: 'contain', objectPosition: 'left', display: 'block' }} />
            </div>
            <h2 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100 mb-2">Create your password</h2>
            <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-6">Set a password using your secure invite link to access the portal.</p>
            {loginError && (
              <div className="mb-4 p-3 rounded-lg bg-danger-50 dark:bg-danger-900/20 border border-danger-200 dark:border-danger-800 text-danger-700 dark:text-danger-300 text-sm">{loginError}</div>
            )}
            {!setupToken && (
              <div className="mb-4 p-3 rounded-lg bg-danger-50 dark:bg-danger-900/20 border border-danger-200 dark:border-danger-800 text-danger-700 dark:text-danger-300 text-sm">
                Invalid or expired setup link. Please contact your organization for a new invite.
              </div>
            )}
            <div className="mb-4">
              <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">New Password</label>
              <div className="relative">
                <input type={showPw ? 'text' : 'password'} placeholder="At least 8 characters" value={password}
                  onChange={e => setPassword(e.target.value)} onKeyDown={e => e.key === 'Enter' && submitSetup()}
                  className={`${inputCls} pr-10${errors.password ? ' !border-danger-500 !ring-danger-500/30' : ''}`} />
                <button type="button" onClick={() => setShowPw(v => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300">
                  <EyeIcon open={showPw} />
                </button>
              </div>
              {errors.password && <p className="mt-1 text-xs text-danger-500 dark:text-danger-400">{errors.password}</p>}
            </div>
            {errors.token && <p className="mt-1 mb-4 text-xs text-danger-500 dark:text-danger-400">{errors.token}</p>}
            <div className="mb-6">
              <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">Confirm Password</label>
              <input type="password" placeholder="Repeat your password" value={confirm}
                onChange={e => setConfirm(e.target.value)} onKeyDown={e => e.key === 'Enter' && submitSetup()}
                className={`${inputCls}${errors.confirm ? ' !border-danger-500 !ring-danger-500/30' : ''}`} />
              {errors.confirm && <p className="mt-1 text-xs text-danger-500 dark:text-danger-400">{errors.confirm}</p>}
            </div>
            <button type="button" onClick={submitSetup} disabled={loading || !setupToken}
              className="w-full py-2.5 px-4 bg-primary-600 dark:bg-primary-500 hover:bg-primary-700 dark:hover:bg-primary-600 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors mb-3">
              {loading ? 'Setting up…' : 'Create Password →'}
            </button>
            <button type="button" onClick={() => { setMode('login'); setLoginError(''); }}
              className="w-full text-sm text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-300 text-center">
              Back to sign in
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'forgot') {
    return (
      <div className="min-h-screen flex bg-neutral-50 dark:bg-neutral-950">
        {leftPanel}
        <div className="flex-1 flex items-center justify-center p-8">
          <div className="w-full max-w-[420px]">
            <div className="mb-10">
              <img src="/vf-logo-full.png" alt="VolunteerFlow" style={{ height: 200, width: 560, objectFit: 'contain', objectPosition: 'left', display: 'block' }} />
            </div>
            {forgotSent ? (
              <>
                <div className="w-14 h-14 rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center mb-5">
                  <svg className="w-7 h-7 text-green-600 dark:text-green-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
                </div>
                <h2 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100 mb-2">Check your inbox</h2>
                <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-6">
                  If an account exists for <strong>{email}</strong>, we've sent a password reset link. Check your email and follow the instructions.
                </p>
                <p className="text-xs text-neutral-400 dark:text-neutral-500 mb-6">Didn't receive it? Check your spam folder or try again.</p>
              </>
            ) : (
              <>
                <h2 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100 mb-2">Reset your password</h2>
                <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-6">Enter your email address and we'll send you a link to reset your password.</p>
                {loginError && (
                  <div className="mb-4 p-3 rounded-lg bg-danger-50 dark:bg-danger-900/20 border border-danger-200 dark:border-danger-800 text-danger-700 dark:text-danger-300 text-sm">{loginError}</div>
                )}
                <div className="mb-6">
                  <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">Email Address</label>
                  <input type="email" placeholder="you@example.com" value={email}
                    onChange={e => setEmail(e.target.value)} onKeyDown={e => e.key === 'Enter' && submitForgot()}
                    className={`${inputCls}${errors.email ? ' !border-danger-500 !ring-danger-500/30' : ''}`} />
                  {errors.email && <p className="mt-1 text-xs text-danger-500 dark:text-danger-400">{errors.email}</p>}
                </div>
                <button type="button" onClick={submitForgot} disabled={loading}
                  className="w-full py-2.5 px-4 bg-primary-600 dark:bg-primary-500 hover:bg-primary-700 dark:hover:bg-primary-600 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors mb-3">
                  {loading ? 'Sending…' : 'Send reset link'}
                </button>
              </>
            )}
            <button type="button" onClick={() => { setMode('login'); setLoginError(''); setErrors({}); setForgotSent(false); }}
              className="w-full text-sm text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-300 text-center">
              Back to sign in
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-neutral-50 dark:bg-neutral-950">
      {leftPanel}
      {/* Right: form */}
      <div className="flex-1 flex items-center justify-center p-8">
        <div className="w-full max-w-[420px]">
          <div className="mb-10">
              <img src="/vf-logo-full.png" alt="VolunteerFlow" style={{ height: 200, width: 560, objectFit: 'contain', objectPosition: 'left', display: 'block' }} />
          </div>

          <h2 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100 mb-2">Welcome back</h2>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-6">Sign in to your volunteer account to get started.</p>

          {setupDone && (
            <div className="mb-4 p-3 rounded-lg bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 text-green-700 dark:text-green-300 text-sm">
              Password created! Sign in below.
            </div>
          )}

          {loginError && (
            <div className="mb-4 p-3 rounded-lg bg-danger-50 dark:bg-danger-900/20 border border-danger-200 dark:border-danger-800 text-danger-700 dark:text-danger-300 text-sm">
              {loginError}
            </div>
          )}

          <div className="mb-4">
            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">Email Address</label>
            <input type="email" placeholder="you@example.com" value={email}
              onChange={e => setEmail(e.target.value)} onKeyDown={e => e.key === 'Enter' && submitLogin()}
              className={`${inputCls}${errors.email ? ' !border-danger-500 !ring-danger-500/30' : ''}`} />
            {errors.email && <p className="mt-1 text-xs text-danger-500 dark:text-danger-400">{errors.email}</p>}
          </div>

          <div className="mb-6">
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300">Password</label>
              <button type="button" onClick={() => { setMode('forgot'); setLoginError(''); setErrors({}); }}
                className="text-xs text-primary-600 dark:text-primary-400 font-medium hover:underline">
                Forgot password?
              </button>
            </div>
            <div className="relative">
              <input type={showPw ? 'text' : 'password'} placeholder="Enter your password" value={password}
                onChange={e => setPassword(e.target.value)} onKeyDown={e => e.key === 'Enter' && submitLogin()}
                className={`${inputCls} pr-10${errors.password ? ' !border-danger-500 !ring-danger-500/30' : ''}`} />
              <button type="button" onClick={() => setShowPw(v => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300">
                <EyeIcon open={showPw} />
              </button>
            </div>
            {errors.password && <p className="mt-1 text-xs text-danger-500 dark:text-danger-400">{errors.password}</p>}
          </div>

          <button type="button" onClick={submitLogin} disabled={loading}
            className="w-full py-2.5 px-4 bg-primary-600 dark:bg-primary-500 hover:bg-primary-700 dark:hover:bg-primary-600 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors mb-4">
            {loading ? 'Signing in…' : 'Sign In →'}
          </button>

          <p className="text-center text-sm text-neutral-500 dark:text-neutral-400">
            First time? Use the secure invite link from your organization email to create your password.
          </p>
        </div>
      </div>
    </div>
  );
}

// ─── Top Bar ──────────────────────────────────────────────────────────────────

function TopBar({ profile, onLogout, portalColors, portalName }: { profile: VolunteerProfile; onLogout: () => void; portalColors: PortalColors; portalName: string }) {
  const isLight = isLightColor(portalColors.header);
  const textCls = isLight ? 'text-neutral-800' : 'text-white';
  const mutedCls = isLight ? 'text-neutral-500' : 'text-white/60';
  const avatarBg = isLight ? 'rgba(0,0,0,0.1)' : 'rgba(255,255,255,0.2)';
  return (
    <div className="h-14 flex items-center px-4 gap-3 sticky top-0 z-50" style={{ backgroundColor: portalColors.header }}>
      <span className={`text-sm font-bold mr-auto truncate ${textCls}`}>
        {portalName || 'Volunteer Portal'}
      </span>
      <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs border-2 ${textCls}`} style={{ backgroundColor: avatarBg, borderColor: isLight ? 'rgba(0,0,0,0.15)' : 'rgba(255,255,255,0.3)' }}>
        {getInitials(profile.name)}
      </div>
      <a href="/kiosk" className={`text-xs transition-colors px-2 py-1 ${mutedCls} hover:opacity-100`}>Kiosk</a>
      <a href="/" className={`text-xs transition-colors px-2 py-1 ${mutedCls} hover:opacity-100`}>Org Login</a>
      <button onClick={onLogout} className={`text-xs transition-colors px-2 py-1 ${mutedCls} hover:opacity-100`}>
        Sign out
      </button>
    </div>
  );
}

function isLightColor(hex: string): boolean {
  const h = hex.replace('#', '');
  if (h.length !== 6) return false;
  const r = parseInt(h.substring(0, 2), 16);
  const g = parseInt(h.substring(2, 4), 16);
  const b = parseInt(h.substring(4, 6), 16);
  // Perceived luminance (WCAG formula)
  return (r * 299 + g * 587 + b * 114) / 1000 > 155;
}

// ─── Bottom Nav ───────────────────────────────────────────────────────────────

type Tab = 'home' | 'events' | 'myevents' | 'training' | 'waivers' | 'surveys' | 'profile' | 'chat';

interface SwapRequest {
  id: string;
  eventId: string;
  eventTitle: string | null;
  shiftId: string;
  shiftName: string | null;
  shiftDate: string | null;
  shiftStartTime: string | null;
  shiftEndTime: string | null;
  requesterId: string;
  requesterName: string | null;
  acceptorId: string | null;
  acceptorName: string | null;
  reason: string;
  status: string;
  adminNote: string;
  createdAt: string;
}

// ─── Swaps Tab ─────────────────────────────────────────────────────────────────

function SwapsTab({ signups, showToast, portalColors }: { signups: PortalSignup[]; showToast: (m: string) => void; portalColors: PortalColors }) {
  const [mine, setMine]         = useState<SwapRequest[]>([]);
  const [open, setOpen]         = useState<SwapRequest[]>([]);
  const [loading, setLoading]   = useState(true);
  const [view, setView]         = useState<'open' | 'mine'>('open');
  const [creating, setCreating] = useState<PortalSignup | null>(null);
  const [reason, setReason]     = useState('');
  const [saving, setSaving]     = useState(false);

  const load = () => {
    setLoading(true);
    portalApi.get<{ mine: SwapRequest[]; open: SwapRequest[] }>('/portal/swap-requests')
      .then(d => { setMine(d.mine ?? []); setOpen(d.open ?? []); })
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const shiftsWithSignup = signups.filter(s => s.shift_id && s.status === 'APPROVED');

  const handleCreate = async () => {
    if (!creating) return;
    setSaving(true);
    try {
      await portalApi.post('/portal/swap-requests', { eventId: creating.event_id, shiftId: creating.shift_id, reason: reason.trim() });
      showToast('Swap request posted');
      setCreating(null);
      setReason('');
      load();
    } catch (err: unknown) {
      showToast((err instanceof Error ? err.message : null) ?? 'Failed to post swap request');
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = async (id: string) => {
    try {
      await portalApi.delete(`/portal/swap-requests/${id}`);
      showToast('Swap request cancelled');
      load();
    } catch (err: unknown) {
      showToast((err instanceof Error ? err.message : null) ?? 'Failed to cancel');
    }
  };

  const handleAccept = async (id: string) => {
    try {
      await portalApi.post(`/portal/swap-requests/${id}/accept`, {});
      showToast('Swap request accepted — awaiting admin approval');
      load();
    } catch (err: unknown) {
      showToast((err instanceof Error ? err.message : null) ?? 'Failed to accept');
    }
  };

  const fmtShiftTime = (s: SwapRequest) => {
    const parts = [s.shiftDate, s.shiftStartTime && s.shiftEndTime ? `${s.shiftStartTime}–${s.shiftEndTime}` : null].filter(Boolean);
    return parts.join(' · ') || null;
  };

  const statusPill = (status: string) => {
    const map: Record<string, { label: string; cls: string }> = {
      open:          { label: 'Open',           cls: 'bg-blue-100 text-blue-700' },
      pending_admin: { label: 'Pending Approval', cls: 'bg-amber-100 text-amber-700' },
      approved:      { label: 'Approved',        cls: 'bg-green-100 text-green-700' },
      rejected:      { label: 'Rejected',        cls: 'bg-red-100 text-red-700' },
      cancelled:     { label: 'Cancelled',        cls: 'bg-neutral-100 text-neutral-500' },
    };
    const s = map[status] ?? { label: status, cls: 'bg-neutral-100 text-neutral-500' };
    return <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-semibold ${s.cls}`}>{s.label}</span>;
  };

  const accent = portalColors.accent;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">Shift Swaps</h2>
        <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">Offer your shift or pick up one from another volunteer</p>
      </div>

      {/* Post a swap request */}
      {shiftsWithSignup.length > 0 && (
        <div className="rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 p-4 space-y-3">
          <p className="text-sm font-semibold text-neutral-700 dark:text-neutral-200">Offer one of your shifts</p>
          <div className="space-y-2">
            {shiftsWithSignup.map(s => {
              const alreadyOpen = mine.some(r => r.shiftId === s.shift_id && r.eventId === s.event_id && ['open', 'pending_admin'].includes(r.status));
              return (
                <div key={`${s.event_id}-${s.shift_id}`} className="flex items-center justify-between gap-3 p-3 rounded-xl bg-neutral-50 dark:bg-neutral-700/50">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-neutral-800 dark:text-neutral-100 truncate">{s.title}</p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                      {s.shift_name ?? s.shift_id}{s.shift_date ? ` · ${s.shift_date}` : ''}{s.shift_start_time ? ` · ${s.shift_start_time}–${s.shift_end_time}` : ''}
                    </p>
                  </div>
                  {alreadyOpen ? (
                    <span className="text-xs text-neutral-400 shrink-0">Requested</span>
                  ) : (
                    <button
                      onClick={() => { setCreating(s); setReason(''); }}
                      className="shrink-0 text-xs font-semibold px-3 py-1.5 rounded-lg text-white"
                      style={{ backgroundColor: accent }}
                    >
                      Offer Swap
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Create swap modal */}
      {creating && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-neutral-800 shadow-2xl p-5 space-y-4">
            <h3 className="text-base font-bold text-neutral-900 dark:text-neutral-100">Offer Shift for Swap</h3>
            <div className="rounded-xl bg-neutral-50 dark:bg-neutral-700/50 p-3">
              <p className="text-sm font-medium text-neutral-800 dark:text-neutral-100">{creating.title}</p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                {creating.shift_name ?? creating.shift_id}{creating.shift_date ? ` · ${creating.shift_date}` : ''}{creating.shift_start_time ? ` · ${creating.shift_start_time}–${creating.shift_end_time}` : ''}
              </p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">Reason (optional)</label>
              <textarea
                value={reason}
                onChange={e => setReason(e.target.value)}
                placeholder="e.g. conflict with another commitment…"
                rows={3}
                className="w-full text-sm border border-neutral-200 dark:border-neutral-600 rounded-xl p-3 bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 resize-none focus:outline-none focus:ring-2"
                style={{ '--tw-ring-color': accent } as React.CSSProperties}
              />
            </div>
            <div className="flex gap-2">
              <button onClick={() => setCreating(null)} className="flex-1 py-2.5 rounded-xl text-sm font-semibold border border-neutral-200 dark:border-neutral-600 text-neutral-700 dark:text-neutral-200">Cancel</button>
              <button onClick={handleCreate} disabled={saving} className="flex-1 py-2.5 rounded-xl text-sm font-semibold text-white disabled:opacity-60" style={{ backgroundColor: accent }}>
                {saving ? 'Posting…' : 'Post Request'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tab switcher */}
      <div className="flex gap-1 bg-neutral-100 dark:bg-neutral-700/60 rounded-xl p-1">
        {(['open', 'mine'] as const).map(v => (
          <button
            key={v}
            onClick={() => setView(v)}
            className={`flex-1 py-2 rounded-lg text-sm font-semibold transition-all ${view === v ? 'bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 shadow-sm' : 'text-neutral-500 dark:text-neutral-400'}`}
          >
            {v === 'open' ? `Open Requests (${open.length})` : `My Requests (${mine.length})`}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map(i => <div key={i} className="h-20 rounded-2xl bg-neutral-100 dark:bg-neutral-700 animate-pulse" />)}
        </div>
      ) : view === 'open' ? (
        open.length === 0 ? (
          <div className="text-center py-12 text-neutral-400 dark:text-neutral-500 text-sm">No open swap requests right now</div>
        ) : (
          <div className="space-y-3">
            {open.map(r => (
              <div key={r.id} className="rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 p-4">
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-neutral-800 dark:text-neutral-100 truncate">{r.eventTitle ?? r.eventId}</p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">{r.shiftName ?? r.shiftId}{fmtShiftTime(r) ? ` · ${fmtShiftTime(r)}` : ''}</p>
                  </div>
                  {statusPill(r.status)}
                </div>
                {r.requesterName && <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-1">Offered by <span className="font-medium text-neutral-700 dark:text-neutral-200">{r.requesterName}</span></p>}
                {r.reason && <p className="text-xs italic text-neutral-400 dark:text-neutral-500 mb-3">"{r.reason}"</p>}
                <button
                  onClick={() => handleAccept(r.id)}
                  className="w-full py-2 rounded-xl text-sm font-semibold text-white"
                  style={{ backgroundColor: accent }}
                >
                  Accept & Take This Shift
                </button>
              </div>
            ))}
          </div>
        )
      ) : (
        mine.length === 0 ? (
          <div className="text-center py-12 text-neutral-400 dark:text-neutral-500 text-sm">You haven't posted any swap requests</div>
        ) : (
          <div className="space-y-3">
            {mine.map(r => (
              <div key={r.id} className="rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 p-4">
                <div className="flex items-start justify-between gap-2 mb-1">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-neutral-800 dark:text-neutral-100 truncate">{r.eventTitle ?? r.eventId}</p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">{r.shiftName ?? r.shiftId}{fmtShiftTime(r) ? ` · ${fmtShiftTime(r)}` : ''}</p>
                  </div>
                  {statusPill(r.status)}
                </div>
                {r.acceptorName && <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-1">Accepted by <span className="font-medium text-neutral-700 dark:text-neutral-200">{r.acceptorName}</span></p>}
                {r.reason && <p className="text-xs italic text-neutral-400 dark:text-neutral-500 mb-2">"{r.reason}"</p>}
                {r.adminNote && <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-2">Admin note: {r.adminNote}</p>}
                {r.status === 'open' && (
                  <button onClick={() => handleCancel(r.id)} className="text-xs font-semibold text-red-500 hover:text-red-600">Cancel request</button>
                )}
              </div>
            ))}
          </div>
        )
      )}
    </div>
  );
}

function BottomNav({ tab, setTab, myCount, trainingCount, waiverCount, chatEnabled }: { tab: Tab; setTab: (t: Tab) => void; myCount: number; trainingCount: number; waiverCount: number; chatEnabled?: boolean }) {
  const baseItems: { id: Tab; emoji: string; label: string }[] = [
    { id: 'home',     emoji: '🏠', label: 'Home'      },
    { id: 'events',   emoji: '📅', label: 'Sign Up'   },
    { id: 'myevents', emoji: '✅', label: 'My Events' },
    { id: 'training', emoji: '🎓', label: 'Training'  },
    { id: 'waivers',  emoji: '📋', label: 'Waivers'   },
    { id: 'surveys',  emoji: '📝', label: 'Surveys'   },
    { id: 'profile',  emoji: '👤', label: 'Profile'   },
  ];
  const items = chatEnabled
    ? [...baseItems.slice(0, 5), { id: 'chat' as Tab, emoji: '💬', label: 'Chat' }, ...baseItems.slice(5)]
    : baseItems;
  return (
    <div className="fixed bottom-0 left-0 right-0 h-16 bg-white dark:bg-neutral-900 border-t border-neutral-200 dark:border-neutral-700 flex items-stretch z-50 shadow-[0_-4px_20px_rgba(0,0,0,0.08)]">
      {items.map(item => (
        <button
          key={item.id}
          onClick={() => setTab(item.id)}
          className={`flex-1 flex flex-col items-center justify-center gap-1 transition-colors relative ${tab === item.id ? 'text-neutral-900 dark:text-neutral-100' : 'text-neutral-400 dark:text-neutral-500 hover:text-neutral-600 dark:hover:text-neutral-300'}`}
        >
          <span className="text-xl leading-none relative">
            {item.emoji}
            {item.id === 'myevents' && myCount > 0 && tab !== 'myevents' && (
              <span className="absolute -top-1 -right-1.5 min-w-[14px] h-[14px] bg-danger-500 text-white text-[9px] font-bold rounded-full flex items-center justify-center px-0.5">{myCount}</span>
            )}
            {item.id === 'training' && trainingCount > 0 && tab !== 'training' && (
              <span className="absolute -top-1 -right-1.5 min-w-[14px] h-[14px] bg-primary-500 text-white text-[9px] font-bold rounded-full flex items-center justify-center px-0.5">{trainingCount}</span>
            )}
            {item.id === 'waivers' && waiverCount > 0 && tab !== 'waivers' && (
              <span className="absolute -top-1 -right-1.5 min-w-[14px] h-[14px] bg-amber-500 text-white text-[9px] font-bold rounded-full flex items-center justify-center px-0.5">{waiverCount}</span>
            )}
          </span>
          <span className="text-[10.5px] font-semibold">{item.label}</span>
          {tab === item.id && <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-primary-500" />}
        </button>
      ))}
    </div>
  );
}

// ─── Event Date Block ─────────────────────────────────────────────────────────

function DateBlock({ month, day, dark = false, muted = false }: { month: string; day: string; dark?: boolean; muted?: boolean }) {
  if (dark) return (
    <div className="flex-shrink-0 min-w-[54px] bg-neutral-800 dark:bg-neutral-700 rounded-lg px-3 py-2.5 text-center">
      <div className="text-[10px] font-bold uppercase tracking-wider text-white/50">{month}</div>
      <div className="text-xl font-bold text-white leading-none mt-0.5">{day}</div>
    </div>
  );
  if (muted) return (
    <div className="flex-shrink-0 min-w-[54px] bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg px-3 py-2.5 text-center">
      <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">{month}</div>
      <div className="text-xl font-bold text-neutral-500 leading-none mt-0.5">{day}</div>
    </div>
  );
  return (
    <div className="flex-shrink-0 min-w-[54px] bg-primary-50 dark:bg-primary-900/30 border border-primary-200 dark:border-primary-800 rounded-lg px-3 py-2.5 text-center">
      <div className="text-[10px] font-bold uppercase tracking-wider text-primary-500 dark:text-primary-400">{month}</div>
      <div className="text-xl font-bold text-primary-700 dark:text-primary-300 leading-none mt-0.5">{day}</div>
    </div>
  );
}

// ─── Home Tab ─────────────────────────────────────────────────────────────────

interface PortalAnnouncement {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  expiresAt: string | null;
  createdAt: string;
}

interface LeaderboardEntry {
  rank: number; id: string; name: string; avatar: string | null;
  hours: number; isYou: boolean;
}
interface OrgGoalProgress {
  id: string; title: string; targetHours: number;
  period: string; currentHours: number;
}

function HomeTab({
  profile, signups, events, setTab, portalColors, portalName,
}: {
  profile: VolunteerProfile;
  signups: PortalSignup[];
  events: PortalEvent[];
  setTab: (t: Tab) => void;
  portalColors: PortalColors;
  portalName: string;
}) {
  const [announcements, setAnnouncements] = useState<PortalAnnouncement[]>([]);
  const [expandedAnnId, setExpandedAnnId] = useState<string | null>(null);
  const [leaderboard, setLeaderboard] = useState<{ entries: LeaderboardEntry[]; myEntry: LeaderboardEntry | null } | null>(null);
  const [orgGoals, setOrgGoals] = useState<OrgGoalProgress[]>([]);
  const [personalGoal, setPersonalGoal] = useState<number | null>(null);
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalInput, setGoalInput] = useState('');
  const [shareCopied, setShareCopied] = useState(false);

  useEffect(() => {
    portalApi.get<PortalAnnouncement[]>('/portal/my/announcements')
      .then(data => setAnnouncements(Array.isArray(data) ? data : []))
      .catch(() => {});
    portalApi.get<{ entries: LeaderboardEntry[]; myEntry: LeaderboardEntry | null }>('/portal/leaderboard')
      .then(data => setLeaderboard(data ?? null))
      .catch(() => {});
    portalApi.get<{ orgGoals: OrgGoalProgress[]; personalGoal: number | null; myHours: number }>('/portal/goals')
      .then(data => {
        setOrgGoals(data?.orgGoals ?? []);
        setPersonalGoal(data?.personalGoal ?? null);
      })
      .catch(() => {});
  }, []);

  const handleSavePersonalGoal = async () => {
    const val = goalInput === '' ? null : parseInt(goalInput, 10);
    if (val !== null && (isNaN(val) || val <= 0)) return;
    try {
      await portalApi.put('/portal/profile/personal-goal', { goal: val });
      setPersonalGoal(val);
      setEditingGoal(false);
    } catch { /* ignore */ }
  };

  const now = new Date();
  const upcomingSignups = signups.filter(s => isUpcoming(s.start_date));
  const pastSignups     = signups.filter(s => !isUpcoming(s.start_date));
  const availableCount  = events.filter(ev => {
    const alreadySigned = signups.some(s => s.event_id === ev.id);
    return !alreadySigned && ev.participantCount < ev.spotsAvailable && isUpcoming(ev.startDate);
  }).length;

  const firstName = profile.firstName || profile.name.split(' ')[0] || 'there';
  const hour = now.getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  // Profile completion
  const profileChecks = [
    !!profile.phone?.trim(),
    !!profile.emergencyContactName?.trim(),
    !!profile.emergencyContactPhone?.trim(),
    !!profile.emergencyContactRelationship?.trim(),
    !!(profile.availability?.days?.length || profile.availability?.times?.length),
  ];
  const profilePct = Math.round((profileChecks.filter(Boolean).length / profileChecks.length) * 100);

  const PERIOD_LABELS: Record<string, string> = {
    this_month: 'this month', this_quarter: 'this quarter',
    this_year: 'this year', all_time: 'all time',
  };

  return (
    <div>
      {/* Hero */}
      <div className="rounded-2xl p-6 mb-5 relative overflow-hidden" style={{ backgroundColor: portalColors.header }}>
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute -top-12 -right-12 w-48 h-48 rounded-full bg-primary-500 opacity-10" />
          <div className="absolute -bottom-10 -left-10 w-40 h-40 rounded-full bg-primary-400 opacity-8" />
        </div>
        <div className="relative z-10">
          <p className="text-white/50 text-sm mb-1">{greeting} 👋</p>
          <p className="text-2xl font-bold text-white mb-5">Hello, <span className="text-primary-400">{firstName}</span></p>
          <div className="grid grid-cols-3 gap-3">
            {[
              [upcomingSignups.length,            'Upcoming'],
              [pastSignups.length,                'Completed'],
              [`${profile.hoursContributed}h`,   'Hours given'],
            ].map(([val, label]) => (
              <div key={String(label)} className="bg-white/7 border border-white/9 rounded-xl px-3 py-3.5 text-center">
                <div className="text-2xl font-bold text-white leading-none">{val}</div>
                <div className="text-[11px] text-white/45 font-medium mt-1">{label}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Next events */}
      {upcomingSignups.length > 0 && (
        <div className="mb-5">
          <h3 className="text-base font-semibold text-neutral-900 dark:text-neutral-100 mb-3">Your next events</h3>
          {upcomingSignups.slice(0, 2).map(s => {
            const { month, day } = parseEventDate(s.start_date);
            const time = formatEventTime(s.start_date, s.end_date);
            return (
              <div key={s.id} className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl p-4 mb-2.5 flex gap-3 items-center shadow-sm">
                <DateBlock month={month} day={day} dark />
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-sm text-neutral-900 dark:text-neutral-100 truncate">{s.title}</div>
                  {time && <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">⏰ {time}</div>}
                </div>
                <span className="flex items-center gap-1 px-2.5 py-1 bg-success-50 dark:bg-success-900/20 text-success-600 dark:text-success-400 text-[11px] font-bold rounded-full border border-success-200 dark:border-success-800">
                  ✓ Going
                </span>
              </div>
            );
          })}
          {upcomingSignups.length > 2 && (
            <button onClick={() => setTab('myevents')} className="w-full py-2 text-sm text-neutral-500 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-700 rounded-xl hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors">
              View all {upcomingSignups.length} events →
            </button>
          )}
        </div>
      )}

      {/* Announcements feed */}
      {announcements.length > 0 && (
        <div className="mb-5">
          <h3 className="text-base font-semibold text-neutral-900 dark:text-neutral-100 mb-3">Announcements</h3>
          <div className="space-y-2.5">
            {announcements.map(ann => {
              const isExpanded = expandedAnnId === ann.id;
              const isLong = ann.body.length > 140;
              return (
                <div key={ann.id} className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl p-4 shadow-sm">
                  <div className="flex items-start gap-2.5">
                    <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5" style={{ backgroundColor: portalColors.accent + '22' }}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={portalColors.accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
                      </svg>
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-0.5">
                        {ann.pinned && (
                          <span className="text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded" style={{ backgroundColor: portalColors.accent + '22', color: portalColors.accent }}>
                            📌 Pinned
                          </span>
                        )}
                        <span className="text-xs text-neutral-400 dark:text-neutral-500">
                          {new Date(ann.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 mb-1">{ann.title}</p>
                      {ann.body && (
                        <>
                          <p className={`text-sm text-neutral-600 dark:text-neutral-400 whitespace-pre-wrap ${isLong && !isExpanded ? 'line-clamp-2' : ''}`}>
                            {ann.body}
                          </p>
                          {isLong && (
                            <button
                              onClick={() => setExpandedAnnId(isExpanded ? null : ann.id)}
                              className="text-xs font-medium mt-1 hover:underline"
                              style={{ color: portalColors.accent }}
                            >
                              {isExpanded ? 'Show less' : 'Read more'}
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Profile completion nudge */}
      {profilePct < 100 && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 rounded-xl p-4 flex items-start gap-3">
          <div className="flex-shrink-0 w-8 h-8 rounded-full bg-amber-100 dark:bg-amber-900/50 flex items-center justify-center mt-0.5">
            <svg className="w-4 h-4 text-amber-600 dark:text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
            </svg>
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-amber-900 dark:text-amber-200 mb-0.5">
              Your profile is {profilePct}% complete
            </p>
            <p className="text-xs text-amber-700 dark:text-amber-400 mb-2">
              Add your phone, emergency contact, and availability so coordinators can reach you.
            </p>
            <div className="w-full bg-amber-200 dark:bg-amber-800/50 rounded-full h-1.5 mb-3">
              <div className="h-1.5 rounded-full bg-amber-500 dark:bg-amber-400 transition-all" style={{ width: `${profilePct}%` }} />
            </div>
            <button
              onClick={() => setTab('profile')}
              className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white transition-colors"
            >
              Complete profile →
            </button>
          </div>
        </div>
      )}

      {/* Goals */}
      {(orgGoals.length > 0 || personalGoal !== null || true) && (
        <div>
          <h3 className="text-base font-semibold text-neutral-900 dark:text-neutral-100 mb-3">Goals</h3>
          <div className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl p-5 shadow-sm space-y-5">
            {/* Org goals */}
            {orgGoals.length > 0 && (
              <div className="space-y-4">
                {orgGoals.map(goal => {
                  const pct = Math.min(100, Math.round((goal.currentHours / goal.targetHours) * 100));
                  return (
                    <div key={goal.id}>
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-sm font-medium text-neutral-800 dark:text-neutral-200">{goal.title}</span>
                        <span className="text-xs text-neutral-400 dark:text-neutral-500">
                          {goal.currentHours}h / {goal.targetHours}h {PERIOD_LABELS[goal.period] ?? goal.period}
                        </span>
                      </div>
                      <div className="w-full bg-neutral-100 dark:bg-neutral-700 rounded-full h-2">
                        <div
                          className="h-2 rounded-full transition-all"
                          style={{ width: `${pct}%`, backgroundColor: portalColors.accent }}
                        />
                      </div>
                      <p className="text-xs text-neutral-400 dark:text-neutral-500 mt-0.5">{pct}% of community goal reached</p>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Personal goal */}
            <div className="border-t border-neutral-100 dark:border-neutral-700 pt-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-neutral-800 dark:text-neutral-200">My personal goal</span>
                {!editingGoal && (
                  <button
                    onClick={() => { setEditingGoal(true); setGoalInput(personalGoal !== null ? String(personalGoal) : ''); }}
                    className="text-xs font-medium hover:underline"
                    style={{ color: portalColors.accent }}
                  >
                    {personalGoal !== null ? 'Edit' : 'Set a goal'}
                  </button>
                )}
              </div>
              {editingGoal ? (
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="1"
                    placeholder="e.g. 50"
                    value={goalInput}
                    onChange={e => setGoalInput(e.target.value)}
                    className="w-24 px-2 py-1.5 text-sm border border-neutral-200 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
                  />
                  <span className="text-sm text-neutral-500">hours</span>
                  <button onClick={handleSavePersonalGoal} className="text-xs font-semibold px-3 py-1.5 rounded-lg text-white transition-colors" style={{ backgroundColor: portalColors.accent }}>Save</button>
                  <button onClick={() => setEditingGoal(false)} className="text-xs font-medium text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300">Cancel</button>
                </div>
              ) : personalGoal !== null ? (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs text-neutral-400 dark:text-neutral-500">
                      {profile.hoursContributed}h / {personalGoal}h
                    </span>
                    <span className="text-xs text-neutral-400 dark:text-neutral-500">
                      {Math.min(100, Math.round((profile.hoursContributed / personalGoal) * 100))}%
                    </span>
                  </div>
                  <div className="w-full bg-neutral-100 dark:bg-neutral-700 rounded-full h-2">
                    <div
                      className="h-2 rounded-full transition-all"
                      style={{ width: `${Math.min(100, Math.round((profile.hoursContributed / personalGoal) * 100))}%`, backgroundColor: portalColors.accent }}
                    />
                  </div>
                </div>
              ) : (
                <p className="text-xs text-neutral-400 dark:text-neutral-500">Set a personal hours goal to track your progress.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Leaderboard */}
      {leaderboard && leaderboard.entries.length > 0 && (
        <div>
          <h3 className="text-base font-semibold text-neutral-900 dark:text-neutral-100 mb-3">Leaderboard</h3>
          <div className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl shadow-sm overflow-hidden">
            {leaderboard.entries.map((entry, i) => (
              <div
                key={entry.id}
                className={`flex items-center gap-3 px-4 py-3 ${i < leaderboard.entries.length - 1 ? 'border-b border-neutral-100 dark:border-neutral-700' : ''} ${entry.isYou ? 'dark:bg-neutral-700/40' : ''}`}
                style={entry.isYou ? { backgroundColor: portalColors.accent + '12' } : undefined}
              >
                <span className={`w-6 text-center text-sm font-bold ${entry.rank <= 3 ? 'text-amber-500' : 'text-neutral-400 dark:text-neutral-500'}`}>
                  {entry.rank <= 3 ? ['🥇','🥈','🥉'][entry.rank - 1] : entry.rank}
                </span>
                <div className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold text-white flex-shrink-0" style={{ backgroundColor: portalColors.accent }}>
                  {entry.avatar ? (
                    <img src={entry.avatar} alt="" className="w-7 h-7 rounded-full object-cover" />
                  ) : (
                    entry.name.charAt(0).toUpperCase()
                  )}
                </div>
                <span className={`flex-1 text-sm ${entry.isYou ? 'font-semibold' : 'font-medium'} text-neutral-800 dark:text-neutral-200`}>
                  {entry.isYou ? 'You' : entry.name}
                </span>
                <span className="text-sm font-semibold text-neutral-600 dark:text-neutral-300">{entry.hours}h</span>
              </div>
            ))}
            {leaderboard.myEntry && !leaderboard.entries.some(e => e.isYou) && (
              <>
                <div className="flex items-center gap-3 px-4 py-1.5 bg-neutral-50 dark:bg-neutral-750">
                  <span className="w-6 text-center text-neutral-300 dark:text-neutral-600 text-xs">•••</span>
                </div>
                <div
                  className="flex items-center gap-3 px-4 py-3 border-t border-neutral-100 dark:border-neutral-700"
                  style={{ backgroundColor: portalColors.accent + '12' }}
                >
                  <span className="w-6 text-center text-sm font-bold text-neutral-400 dark:text-neutral-500">{leaderboard.myEntry.rank}</span>
                  <div className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold text-white flex-shrink-0" style={{ backgroundColor: portalColors.accent }}>
                    {leaderboard.myEntry.name.charAt(0).toUpperCase()}
                  </div>
                  <span className="flex-1 text-sm font-semibold text-neutral-800 dark:text-neutral-200">You</span>
                  <span className="text-sm font-semibold text-neutral-600 dark:text-neutral-300">{leaderboard.myEntry.hours}h</span>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Social share */}
      {profile.hoursContributed > 0 && (
        <div className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl p-5 shadow-sm">
          <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 mb-1">Share your impact</p>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-3">
            "I've contributed {profile.hoursContributed} volunteer hour{profile.hoursContributed !== 1 ? 's' : ''} with {portalName}! 🙌"
          </p>
          <div className="flex flex-wrap gap-2">
            <a
              href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(`I've contributed ${profile.hoursContributed} volunteer hour${profile.hoursContributed !== 1 ? 's' : ''} with ${portalName}! 🙌 #Volunteer #Community`)}`}
              target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-black hover:bg-neutral-800 text-white transition-colors"
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.744l7.737-8.835L1.254 2.25H8.08l4.259 5.631 5.905-5.631zm-1.161 17.52h1.833L7.084 4.126H5.117z" /></svg>
              X / Twitter
            </a>
            <a
              href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent('https://volunteerflow.app')}&summary=${encodeURIComponent(`I've contributed ${profile.hoursContributed} volunteer hours with ${portalName}!`)}`}
              target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0A66C2] hover:bg-[#0958a8] text-white transition-colors"
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" /></svg>
              LinkedIn
            </a>
            <a
              href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent('https://volunteerflow.app')}&quote=${encodeURIComponent(`I've contributed ${profile.hoursContributed} volunteer hours with ${portalName}! 🙌`)}`}
              target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#1877F2] hover:bg-[#1565d8] text-white transition-colors"
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" /></svg>
              Facebook
            </a>
            <button
              onClick={() => {
                navigator.clipboard.writeText(`I've contributed ${profile.hoursContributed} volunteer hour${profile.hoursContributed !== 1 ? 's' : ''} with ${portalName}! 🙌`).then(() => {
                  setShareCopied(true);
                  setTimeout(() => setShareCopied(false), 2000);
                }).catch(() => {});
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-neutral-100 dark:bg-neutral-700 hover:bg-neutral-200 dark:hover:bg-neutral-600 text-neutral-700 dark:text-neutral-200 transition-colors"
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>
              {shareCopied ? 'Copied!' : 'Copy text'}
            </button>
          </div>
        </div>
      )}

      {/* Find opportunities */}
      <div>
        <h3 className="text-base font-semibold text-neutral-900 dark:text-neutral-100 mb-3">Find opportunities</h3>
        <div className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl p-5 shadow-sm">
          {availableCount > 0 ? (
            <>
              <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 mb-1">
                {availableCount} event{availableCount !== 1 ? 's' : ''} available to join
              </p>
              <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-4">Browse upcoming volunteer opportunities and sign up for events that fit your schedule.</p>
            </>
          ) : (
            <>
              <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 mb-1">No new events right now</p>
              <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-4">Check back soon — your organization will post new opportunities here.</p>
            </>
          )}
          <button onClick={() => setTab('events')} className="px-4 py-2 bg-primary-600 dark:bg-primary-500 hover:bg-primary-700 dark:hover:bg-primary-600 text-white text-sm font-semibold rounded-lg transition-colors">
            Browse Events →
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Availability helpers ─────────────────────────────────────────────────────

const AVAIL_DAYS = [
  { key: 'mon', label: 'Mon' }, { key: 'tue', label: 'Tue' }, { key: 'wed', label: 'Wed' },
  { key: 'thu', label: 'Thu' }, { key: 'fri', label: 'Fri' }, { key: 'sat', label: 'Sat' },
  { key: 'sun', label: 'Sun' },
];
const AVAIL_TIMES = [
  { key: 'morning',   label: 'Morning',   sub: 'Before noon' },
  { key: 'afternoon', label: 'Afternoon', sub: '12pm – 5pm'  },
  { key: 'evening',   label: 'Evening',   sub: 'After 5pm'   },
];

function parseTimeMins(t: string): number | null {
  const m = t.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  const ampm = (m[3] || '').toUpperCase();
  if (ampm === 'PM' && h !== 12) h += 12;
  if (ampm === 'AM' && h === 12) h = 0;
  return h * 60 + min;
}

function getAvailabilityHint(shift: EventShift, avail: Availability | null | undefined): string | null {
  if (!avail || (!avail.days.length && !avail.times.length)) return null;
  const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  let dayMismatch = false;
  let timeMismatch = false;
  if (avail.days.length && shift.date) {
    const shiftDay = DAY_KEYS[new Date(shift.date + 'T00:00').getDay()];
    dayMismatch = !avail.days.includes(shiftDay);
  }
  if (avail.times.length && shift.startTime) {
    const mins = parseTimeMins(shift.startTime);
    if (mins !== null) {
      const bucket = mins < 720 ? 'morning' : mins < 1020 ? 'afternoon' : 'evening';
      timeMismatch = !avail.times.includes(bucket);
    }
  }
  return (dayMismatch || timeMismatch) ? 'Outside your usual availability' : null;
}

// ─── Shift List View (drill-down from an event card) ─────────────────────────

function ShiftListView({
  event: initialEvent, signups, onBack, onSignup, onCancel, showToast, availability,
}: {
  event: PortalEvent;
  signups: PortalSignup[];
  onBack: () => void;
  onSignup: (eventId: string, shiftId?: string) => Promise<void>;
  onCancel: (eventId: string, shiftId?: string) => Promise<void>;
  showToast: (msg: string) => void;
  availability?: Availability | null;
}) {
  const [event, setEvent] = useState<PortalEvent>(initialEvent);
  // Only block rendering if we have no cached shifts yet — show immediately if list already had them
  const [loadingEvent, setLoadingEvent] = useState((initialEvent.shifts ?? []).length === 0);
  const [fetchError, setFetchError] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    portalApi.get<PortalEvent>(`/portal/events/${initialEvent.id}`)
      .then(fresh => { if (!cancelled) { setEvent(fresh); setFetchError(false); } })
      .catch(() => { if (!cancelled) setFetchError(true); })
      .finally(() => { if (!cancelled) setLoadingEvent(false); });
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialEvent.id]);

  const hasShifts = (event.shifts ?? []).length > 0;
  const signedShiftIds = new Set(
    signups.filter(s => s.event_id === event.id && s.shift_id).map(s => s.shift_id!)
  );
  const signedForWholeEvent = signups.some(s => s.event_id === event.id && !s.shift_id);

  const handleSignup = async (shiftId?: string) => {
    setBusy(shiftId ?? 'event');
    try {
      await onSignup(event.id, shiftId);
      showToast('🎉 You\'re signed up!');
    } catch (err) {
      showToast(`❌ ${err instanceof Error ? err.message : 'Sign-up failed'}`);
    } finally {
      setBusy(null);
    }
  };

  const handleCancel = async (shiftId?: string) => {
    setBusy(shiftId ?? 'event');
    try {
      await onCancel(event.id, shiftId);
      showToast('Signup cancelled');
    } catch {
      showToast('❌ Could not cancel signup');
    } finally {
      setBusy(null);
    }
  };

  const { month, day } = parseEventDate(event.startDate);
  const time = formatEventTime(event.startDate, event.endDate);

  return (
    <div>
      <button
        onClick={onBack}
        className="flex items-center gap-1.5 text-sm text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 mb-4 transition-colors"
      >
        ← Back to events
      </button>

      {loadingEvent ? (
        <div className="flex items-center justify-center gap-2 text-sm text-neutral-400 dark:text-neutral-500 py-12">
          <div className="w-5 h-5 border-2 border-primary-400 border-t-transparent rounded-full animate-spin" />
          Loading shifts…
        </div>
      ) : (
        <>
          {fetchError && !hasShifts && (
            <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl p-4 mb-4 text-sm text-red-600 dark:text-red-400">
              Could not load shift details. Please go back and try again.
            </div>
          )}

          {/* Event header */}
          <div className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl p-5 mb-5 shadow-sm relative overflow-hidden">
            <div className="absolute top-0 left-0 right-0 h-0.5 rounded-t-xl bg-gradient-to-r from-primary-400 to-warning-400" />
            <div className="flex gap-3 items-start">
              <DateBlock month={month} day={day} />
              <div className="flex-1">
                <p className="font-bold text-base text-neutral-900 dark:text-neutral-100 mb-1">{event.title}</p>
                <div className="flex flex-wrap gap-2">
                  {time && <span className="text-xs text-neutral-500 dark:text-neutral-400">⏰ {time}</span>}
                  {event.location && <span className="text-xs text-neutral-500 dark:text-neutral-400">📍 {event.location}</span>}
                  {event.category && (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-neutral-100 dark:bg-neutral-700 text-neutral-500 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-600">
                      {event.category}
                    </span>
                  )}
                </div>
                {event.description && (
                  <p className="text-[13px] text-neutral-500 dark:text-neutral-400 leading-relaxed mt-2">{event.description}</p>
                )}
                <div className="mt-3">
                  <PortalAddToCalendarMenu
                    title={event.title}
                    startDate={event.startDate}
                    endDate={event.endDate}
                    description={event.description}
                    location={event.location}
                    uid={event.id}
                  />
                </div>
              </div>
            </div>
          </div>

          {hasShifts ? (
            <>
              <h4 className="text-sm font-bold text-neutral-700 dark:text-neutral-300 mb-3">
                Available Shifts <span className="text-neutral-400 dark:text-neutral-500 font-normal">({event.shifts.length})</span>
              </h4>
              {event.shifts.map(shift => {
                const remaining = shift.capacity - shift.signedUp;
                const full = remaining <= 0;
                const signed = signedShiftIds.has(shift.id);
                const isBusy = busy === shift.id;
                const fillPct = Math.min(100, Math.round((shift.signedUp / Math.max(shift.capacity, 1)) * 100));
                return (
                  <div
                    key={shift.id}
                    className={`bg-white dark:bg-neutral-800 border rounded-xl p-4 mb-3 shadow-sm relative overflow-hidden ${
                      signed ? 'border-success-300 dark:border-success-700' : full ? 'border-neutral-200 dark:border-neutral-700 opacity-75' : 'border-neutral-200 dark:border-neutral-700'
                    }`}
                  >
                    <div className={`absolute top-0 left-0 right-0 h-0.5 rounded-t-xl ${signed ? 'bg-gradient-to-r from-success-400 to-primary-400' : full ? 'bg-neutral-200 dark:bg-neutral-700' : 'bg-gradient-to-r from-primary-400 to-warning-400'}`} />
                    <div className="mb-3">
                      <p className="font-semibold text-sm text-neutral-900 dark:text-neutral-100 mb-1.5">{shift.name}</p>
                      <div className="flex flex-wrap gap-3 text-xs text-neutral-500 dark:text-neutral-400">
                        {shift.date && (
                          <span>📅 {new Date(shift.date + 'T00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</span>
                        )}
                        {shift.startTime && shift.endTime && <span>⏰ {shift.startTime} – {shift.endTime}</span>}
                        {shift.role && <span>👤 {shift.role}</span>}
                      </div>
                      {shift.description && (
                        <p className="text-xs text-neutral-400 dark:text-neutral-500 mt-1.5 leading-relaxed">{shift.description}</p>
                      )}
                      {(() => { const hint = getAvailabilityHint(shift, availability); return hint ? (
                        <p className="mt-1.5 text-xs font-medium text-warning-600 dark:text-warning-400 flex items-center gap-1">
                          <span>⚠️</span>{hint}
                        </p>
                      ) : null; })()}
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex-1 min-w-[100px]">
                        <p className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mb-1">
                          {full ? 'Shift full' : `${remaining} spot${remaining !== 1 ? 's' : ''} remaining`}
                        </p>
                        <div className="h-1.5 bg-neutral-100 dark:bg-neutral-700 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${full ? 'bg-danger-400' : remaining > shift.capacity * 0.4 ? 'bg-success-400' : 'bg-warning-400'}`}
                            style={{ width: `${fillPct}%` }}
                          />
                        </div>
                      </div>
                      {signed ? (
                        <button
                          onClick={() => handleCancel(shift.id)}
                          disabled={isBusy}
                          className="flex items-center gap-1 px-3 py-1.5 bg-success-50 dark:bg-success-900/20 text-success-600 dark:text-success-400 text-xs font-bold rounded-full border border-success-200 dark:border-success-800 hover:bg-danger-50 hover:text-danger-600 hover:border-danger-200 dark:hover:bg-danger-900/20 dark:hover:text-danger-400 dark:hover:border-danger-800 transition-colors disabled:opacity-60"
                        >
                          {isBusy ? '…' : '✓ Signed up'}
                        </button>
                      ) : full ? (
                        <span className="flex items-center gap-1 px-3 py-1.5 bg-neutral-100 dark:bg-neutral-700 text-neutral-500 dark:text-neutral-400 text-xs font-bold rounded-full">🔒 Full</span>
                      ) : (
                        <button
                          onClick={() => handleSignup(shift.id)}
                          disabled={isBusy}
                          className="px-4 py-1.5 bg-primary-600 dark:bg-primary-500 hover:bg-primary-700 dark:hover:bg-primary-600 disabled:opacity-60 text-white text-xs font-semibold rounded-lg transition-colors"
                        >
                          {isBusy ? 'Signing up…' : 'Sign Up'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </>
          ) : (
            <div className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl p-5 shadow-sm">
              <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 mb-1">General Signup</p>
              <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-4">
                No specific shifts for this event — sign up to join as a volunteer.
              </p>
              <div className="flex items-center justify-between gap-3">
                <div className="flex-1">
                  {event.spotsAvailable > 0 && (
                    <>
                      <p className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mb-1">
                        {Math.max(0, event.spotsAvailable - event.participantCount)} spot{event.spotsAvailable - event.participantCount !== 1 ? 's' : ''} remaining
                      </p>
                      <div className="h-1.5 bg-neutral-100 dark:bg-neutral-700 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full bg-success-400 transition-all"
                          style={{ width: `${Math.min(100, Math.round((event.participantCount / Math.max(event.spotsAvailable, 1)) * 100))}%` }}
                        />
                      </div>
                    </>
                  )}
                </div>
                {signedForWholeEvent ? (
                  <button
                    onClick={() => handleCancel(undefined)}
                    disabled={busy === 'event'}
                    className="flex items-center gap-1 px-3 py-1.5 bg-success-50 dark:bg-success-900/20 text-success-600 dark:text-success-400 text-xs font-bold rounded-full border border-success-200 dark:border-success-800 hover:bg-danger-50 hover:text-danger-600 hover:border-danger-200 dark:hover:bg-danger-900/20 dark:hover:text-danger-400 dark:hover:border-danger-800 transition-colors disabled:opacity-60"
                  >
                    {busy === 'event' ? '…' : '✓ Signed up'}
                  </button>
                ) : (
                  <button
                    onClick={() => handleSignup(undefined)}
                    disabled={busy === 'event'}
                    className="px-4 py-1.5 bg-primary-600 dark:bg-primary-500 hover:bg-primary-700 dark:hover:bg-primary-600 disabled:opacity-60 text-white text-xs font-semibold rounded-lg transition-colors"
                  >
                    {busy === 'event' ? 'Signing up…' : 'Sign Up'}
                  </button>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ─── Events Tab ───────────────────────────────────────────────────────────────

// ─── Portal Calendar View ─────────────────────────────────────────────────────

function PortalCalendarView({
  events,
  signups,
  calViewMode,
  onSelect,
}: {
  events: PortalEvent[];
  signups: PortalSignup[];
  calViewMode: 'month' | 'week';
  onSelect: (ev: PortalEvent) => void;
}) {
  const [anchor, setAnchor] = useState<Date>(() => {
    const d = new Date(); d.setHours(0, 0, 0, 0); return d;
  });

  const toDateStr = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  const eventsOnDay = (day: Date): PortalEvent[] => {
    const ds = toDateStr(day);
    return events.filter(ev => {
      const start = (ev.startDate ?? '').slice(0, 10);
      const end   = (ev.endDate ?? start).slice(0, 10);
      return start <= ds && ds <= end;
    });
  };

  const today = toDateStr(new Date());

  if (calViewMode === 'month') {
    const year  = anchor.getFullYear();
    const month = anchor.getMonth();
    const firstDow    = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const monthLabel  = new Date(year, month, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

    const cells: (number | null)[] = [
      ...Array(firstDow).fill(null),
      ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
    ];
    while (cells.length % 7 !== 0) cells.push(null);

    return (
      <div className="bg-white dark:bg-neutral-800 rounded-2xl border border-neutral-200 dark:border-neutral-700 overflow-hidden shadow-sm">
        {/* Nav */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-neutral-100 dark:border-neutral-700">
          <button
            onClick={() => setAnchor(new Date(year, month - 1, 1))}
            className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-500 text-lg leading-none transition-colors"
          >‹</button>
          <span className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{monthLabel}</span>
          <button
            onClick={() => setAnchor(new Date(year, month + 1, 1))}
            className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-500 text-lg leading-none transition-colors"
          >›</button>
        </div>
        {/* DOW headers */}
        <div className="grid grid-cols-7 border-b border-neutral-100 dark:border-neutral-700">
          {['S','M','T','W','T','F','S'].map((d, i) => (
            <div key={i} className="py-1.5 text-center text-[10px] font-semibold text-neutral-400 dark:text-neutral-500">{d}</div>
          ))}
        </div>
        {/* Cells */}
        <div className="grid grid-cols-7 divide-x divide-y divide-neutral-100 dark:divide-neutral-700">
          {cells.map((day, i) => {
            if (!day) return <div key={`blank-${i}`} className="min-h-[72px] bg-neutral-50/60 dark:bg-neutral-900/30" />;
            const cellDate = new Date(year, month, day);
            const ds = toDateStr(cellDate);
            const isToday = ds === today;
            const evs = eventsOnDay(cellDate);
            return (
              <div key={ds} className="min-h-[72px] p-1 bg-white dark:bg-neutral-800">
                <div className={`text-[11px] font-semibold mb-1 w-5 h-5 flex items-center justify-center rounded-full mx-auto ${
                  isToday ? 'bg-primary-600 text-white' : 'text-neutral-400 dark:text-neutral-500'
                }`}>{day}</div>
                <div className="space-y-0.5">
                  {evs.slice(0, 2).map(ev => {
                    const signed = signups.some(s => s.event_id === ev.id);
                    return (
                      <button
                        key={ev.id}
                        onClick={() => onSelect(ev)}
                        title={ev.title}
                        className={`w-full text-left text-[9px] font-semibold px-1 py-0.5 rounded truncate leading-tight transition-opacity hover:opacity-75 ${
                          signed
                            ? 'bg-success-100 dark:bg-success-900/30 text-success-700 dark:text-success-300'
                            : 'bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300'
                        }`}
                      >
                        {ev.title}
                      </button>
                    );
                  })}
                  {evs.length > 2 && (
                    <div className="text-[9px] text-neutral-400 text-center">+{evs.length - 2}</div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // ── Week view ─────────────────────────────────────────────────────────────
  const weekStart = new Date(anchor);
  weekStart.setDate(anchor.getDate() - anchor.getDay());
  weekStart.setHours(0, 0, 0, 0);
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart); d.setDate(weekStart.getDate() + i); return d;
  });
  const weekLabel = `${weekDays[0].toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${weekDays[6].toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;

  return (
    <div className="bg-white dark:bg-neutral-800 rounded-2xl border border-neutral-200 dark:border-neutral-700 overflow-hidden shadow-sm">
      <div className="flex items-center justify-between px-4 py-3 border-b border-neutral-100 dark:border-neutral-700">
        <button
          onClick={() => { const d = new Date(anchor); d.setDate(d.getDate() - 7); setAnchor(d); }}
          className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-500 text-lg leading-none transition-colors"
        >‹</button>
        <span className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{weekLabel}</span>
        <button
          onClick={() => { const d = new Date(anchor); d.setDate(d.getDate() + 7); setAnchor(d); }}
          className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-500 text-lg leading-none transition-colors"
        >›</button>
      </div>
      <div className="grid grid-cols-7 divide-x divide-neutral-100 dark:divide-neutral-700">
        {weekDays.map(day => {
          const ds = toDateStr(day);
          const isToday = ds === today;
          const evs = eventsOnDay(day);
          return (
            <div key={ds} className="flex flex-col">
              <div className={`text-center py-2 border-b border-neutral-100 dark:border-neutral-700 ${isToday ? 'bg-primary-50 dark:bg-primary-900/20' : ''}`}>
                <div className="text-[9px] font-semibold text-neutral-400 dark:text-neutral-500 uppercase">{day.toLocaleDateString('en-US', { weekday: 'narrow' })}</div>
                <div className={`text-sm font-bold mt-0.5 ${isToday ? 'text-primary-600 dark:text-primary-400' : 'text-neutral-800 dark:text-neutral-200'}`}>{day.getDate()}</div>
              </div>
              <div className="p-1 space-y-1 min-h-[120px]">
                {evs.map(ev => {
                  const signed = signups.some(s => s.event_id === ev.id);
                  return (
                    <button
                      key={ev.id}
                      onClick={() => onSelect(ev)}
                      title={ev.title}
                      className={`w-full text-left text-[9px] font-semibold px-1 py-1 rounded leading-snug transition-opacity hover:opacity-75 ${
                        signed
                          ? 'bg-success-100 dark:bg-success-900/30 text-success-700 dark:text-success-300'
                          : 'bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300'
                      }`}
                    >
                      <div className="truncate">{ev.title}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function PortalSeriesCard({
  title,
  occurrences,
  signups,
  onPick,
}: {
  title: string;
  occurrences: PortalEvent[];
  signups: PortalSignup[];
  onPick: (ev: PortalEvent) => void;
}) {
  const [open, setOpen] = useState(false);
  const first = occurrences[0];
  const last = occurrences[occurrences.length - 1];
  const signedUpCount = occurrences.filter(o => signups.some(s => s.event_id === o.id)).length;
  const { month: m1, day: d1 } = parseEventDate(first.startDate);
  const { month: m2, day: d2 } = parseEventDate(last.startDate);

  return (
    <div className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl mb-3 shadow-sm overflow-hidden">
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full text-left p-5 flex gap-3 items-start hover:bg-neutral-50 dark:hover:bg-neutral-700/40 transition-colors"
      >
        <DateBlock month={m1} day={d1} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <p className="font-semibold text-sm text-neutral-900 dark:text-neutral-100 truncate">{title}</p>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-violet-50 dark:bg-violet-900/30 text-violet-600 dark:text-violet-400 border border-violet-200 dark:border-violet-700">
              🔁 {occurrences.length} dates
            </span>
          </div>
          <div className="flex flex-wrap gap-2 mt-1.5">
            <span className="text-xs text-neutral-500 dark:text-neutral-400">{m1} {d1} – {m2} {d2}</span>
            {first.location && <span className="text-xs text-neutral-500 dark:text-neutral-400">📍 {first.location}</span>}
            {signedUpCount > 0 && (
              <span className="text-xs font-medium text-success-600 dark:text-success-400">✓ signed up for {signedUpCount}</span>
            )}
          </div>
        </div>
        <div className="flex-shrink-0 text-neutral-400 dark:text-neutral-500 text-sm self-center">{open ? '▾' : '›'}</div>
      </button>

      {open && (
        <div className="border-t border-neutral-100 dark:border-neutral-700 max-h-80 overflow-y-auto">
          {occurrences.map(o => {
            const { month, day } = parseEventDate(o.startDate);
            const time = formatEventTime(o.startDate, o.endDate);
            const remaining = o.spotsAvailable - o.participantCount;
            const mine = signups.some(s => s.event_id === o.id);
            return (
              <button
                key={o.id}
                onClick={() => onPick(o)}
                className="w-full text-left px-5 py-3 flex items-center gap-3 border-b border-neutral-100 dark:border-neutral-700 last:border-b-0 hover:bg-neutral-50 dark:hover:bg-neutral-700/40 transition-colors"
              >
                <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 w-16 flex-shrink-0">{month} {day}</span>
                {time && <span className="text-xs text-neutral-500 dark:text-neutral-400 flex-1">⏰ {time}</span>}
                <span className="text-xs text-neutral-500 dark:text-neutral-400">{remaining > 0 ? `${remaining} spots` : 'Full'}</span>
                {mine && <span className="text-xs text-success-600 dark:text-success-400">✓</span>}
                <span className="text-neutral-400 dark:text-neutral-500 text-sm">›</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function EventsTab({
  events, signups, onSignup, onCancel, showToast, availability,
}: {
  events: PortalEvent[];
  signups: PortalSignup[];
  onSignup: (eventId: string, shiftId?: string) => Promise<void>;
  onCancel: (eventId: string, shiftId?: string) => Promise<void>;
  showToast: (msg: string) => void;
  availability?: Availability | null;
}) {
  const [selectedEvent, setSelectedEvent] = useState<PortalEvent | null>(null);
  const [viewMode, setViewMode] = useState<'list' | 'month' | 'week'>('list');

  // Keep selectedEvent in sync when the events list refreshes (e.g. after signup)
  useEffect(() => {
    if (selectedEvent) {
      const updated = events.find(e => e.id === selectedEvent.id);
      if (updated) setSelectedEvent(updated);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events]);

  if (selectedEvent) {
    return (
      <ShiftListView
        event={selectedEvent}
        signups={signups}
        onBack={() => setSelectedEvent(null)}
        onSignup={onSignup}
        onCancel={onCancel}
        showToast={showToast}
        availability={availability}
      />
    );
  }

  if (!events.length) return (
    <div className="text-center py-16 border-2 border-dashed border-neutral-200 dark:border-neutral-700 rounded-2xl bg-white dark:bg-neutral-800 mt-2">
      <div className="text-4xl mb-3">📭</div>
      <p className="font-semibold text-neutral-900 dark:text-neutral-100 mb-1">No events posted yet</p>
      <p className="text-sm text-neutral-500 dark:text-neutral-400">Check back soon — your organization will post opportunities here.</p>
    </div>
  );

  const renderSingle = (ev: PortalEvent) => {
    const anySignedUp = signups.some(s => s.event_id === ev.id);
    const shiftCount  = ev.shifts?.length ?? 0;
    const remaining   = ev.spotsAvailable - ev.participantCount;
    const full        = remaining <= 0 && !anySignedUp;
    const { month, day } = parseEventDate(ev.startDate);
    const time = formatEventTime(ev.startDate, ev.endDate);

    return (
      <button
        key={ev.id}
        onClick={() => setSelectedEvent(ev)}
        className={`w-full text-left bg-white dark:bg-neutral-800 border rounded-xl p-5 mb-3 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md active:scale-[0.99] relative overflow-hidden ${
          anySignedUp ? 'border-success-300 dark:border-success-700' : full ? 'border-neutral-200 dark:border-neutral-700 opacity-75' : 'border-neutral-200 dark:border-neutral-700'
        }`}
      >
        <div className={`absolute top-0 left-0 right-0 h-0.5 rounded-t-xl ${anySignedUp ? 'bg-gradient-to-r from-success-400 to-primary-400' : full ? 'bg-neutral-200 dark:bg-neutral-700' : 'bg-gradient-to-r from-primary-400 to-warning-400'}`} />

        <div className="flex gap-3 items-start">
          <DateBlock month={month} day={day} muted={full} />
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-sm text-neutral-900 dark:text-neutral-100 mb-1.5 truncate">{ev.title}</p>
            <div className="flex flex-wrap gap-2">
              {time && <span className="text-xs text-neutral-500 dark:text-neutral-400">⏰ {time}</span>}
              {ev.location && <span className="text-xs text-neutral-500 dark:text-neutral-400">📍 {ev.location}</span>}
              {ev.category && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-neutral-100 dark:bg-neutral-700 text-neutral-500 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-600">
                  {ev.category}
                </span>
              )}
            </div>
            {ev.description && (
              <p className="text-[13px] text-neutral-500 dark:text-neutral-400 leading-relaxed mt-2 line-clamp-2">{ev.description}</p>
            )}
          </div>
          <div className="flex-shrink-0 text-neutral-400 dark:text-neutral-500 text-sm self-center">›</div>
        </div>

        <div className="flex items-center justify-between gap-3 mt-3 pt-3 border-t border-neutral-100 dark:border-neutral-700">
          <div className="flex items-center gap-3 text-[11px] text-neutral-400 dark:text-neutral-500 font-medium">
            {shiftCount > 0 && (
              <span>🕐 {shiftCount} shift{shiftCount !== 1 ? 's' : ''}</span>
            )}
            {!full && ev.spotsAvailable > 0 && (
              <span>{remaining} spot{remaining !== 1 ? 's' : ''} left</span>
            )}
            {full && <span className="text-danger-400">Full</span>}
          </div>
          {anySignedUp && (
            <span className="flex items-center gap-1 px-2.5 py-1 bg-success-50 dark:bg-success-900/20 text-success-600 dark:text-success-400 text-[11px] font-bold rounded-full border border-success-200 dark:border-success-800">
              ✓ Signed up
            </span>
          )}
        </div>
      </button>
    );
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <div>
          <h3 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">Upcoming Events</h3>
          {viewMode === 'list' && <p className="text-sm text-neutral-500 dark:text-neutral-400">Tap an event to view shifts and sign up.</p>}
        </div>
        {/* View toggle */}
        <div className="flex items-center border border-neutral-200 dark:border-neutral-700 rounded-lg p-0.5 gap-0.5">
          {([
            { mode: 'list',  label: '≡' },
            { mode: 'month', label: '⊞' },
            { mode: 'week',  label: '⊟' },
          ] as const).map(({ mode, label }) => (
            <button
              key={mode}
              onClick={() => setViewMode(mode)}
              title={mode.charAt(0).toUpperCase() + mode.slice(1) + ' view'}
              className={`w-7 h-7 flex items-center justify-center rounded text-sm font-bold transition-colors ${
                viewMode === mode
                  ? 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900'
                  : 'text-neutral-500 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {viewMode !== 'list' ? (
        <PortalCalendarView
          events={events}
          signups={signups}
          calViewMode={viewMode}
          onSelect={setSelectedEvent}
        />
      ) : (
        groupEventsBySeries(events).map(group =>
          group.type === 'single'
            ? renderSingle(group.event)
            : <PortalSeriesCard
                key={`series-${group.seriesId}`}
                title={group.title}
                occurrences={group.occurrences}
                signups={signups}
                onPick={setSelectedEvent}
              />
        )
      )}
    </div>
  );
}

// ─── Calendar export helpers ─────────────────────────────────────────────────

function icsDateStr(dateStr: string | null): string {
  if (!dateStr) { const d = new Date(); return d.getFullYear().toString() + String(d.getMonth()+1).padStart(2,'0') + String(d.getDate()).padStart(2,'0'); }
  return dateStr.slice(0, 10).replace(/-/g, '');
}
function icsNextDay(dateStr: string | null): string {
  const base = dateStr ? dateStr.slice(0, 10) : new Date().toISOString().slice(0, 10);
  const d = new Date(base + 'T00:00:00');
  d.setDate(d.getDate() + 1);
  return d.getFullYear().toString() + String(d.getMonth()+1).padStart(2,'0') + String(d.getDate()).padStart(2,'0');
}
// timeStr like "09:00" → "090000"
function icsTimeCompact(t: string): string { return t.replace(/:/g,'').slice(0,4).padEnd(6,'0'); }

function getGoogleCalUrl(title: string, startDate: string | null, endDate: string | null, description: string, location: string, startTime?: string | null, endTime?: string | null): string {
  let start: string, end: string;
  if (startTime) {
    const sd = (startDate?.slice(0,10) ?? new Date().toISOString().slice(0,10)).replace(/-/g,'');
    const ed = ((endDate ?? startDate)?.slice(0,10) ?? '').replace(/-/g,'') || sd;
    start = `${sd}T${icsTimeCompact(startTime)}`;
    end   = endTime ? `${ed}T${icsTimeCompact(endTime)}` : start;
  } else {
    start = icsDateStr(startDate);
    end   = endDate ? icsDateStr(endDate) : icsNextDay(startDate);
  }
  return 'https://calendar.google.com/calendar/render?' + new URLSearchParams({ action: 'TEMPLATE', text: title, dates: start + '/' + end, details: description || '', location: location || '' }).toString();
}
function getOutlookUrl(title: string, startDate: string | null, endDate: string | null, description: string, location: string, startTime?: string | null, endTime?: string | null): string {
  const sd = startDate?.slice(0,10) ?? new Date().toISOString().slice(0,10);
  const ed = (endDate ?? startDate)?.slice(0,10) ?? sd;
  const startdt = startTime ? `${sd}T${startTime}:00` : sd;
  const enddt   = endTime   ? `${ed}T${endTime}:00`   : ed;
  return 'https://outlook.live.com/calendar/0/deeplink/compose?' + new URLSearchParams({ subject: title, startdt, enddt, body: description || '', location: location || '', path: '/calendar/action/compose', rru: 'addevent' }).toString();
}
function downloadICS(title: string, startDate: string | null, endDate: string | null, description: string, location: string, uid: string, startTime?: string | null, endTime?: string | null): void {
  const dtstamp = new Date().toISOString().replace(/[-:.]/g, '').slice(0, 15) + 'Z';
  const esc     = (s: string) => (s || '').replace(/\\/g,'\\\\').replace(/;/g,'\\;').replace(/,/g,'\\,').replace(/\n/g,'\\n');
  let dtStartLine: string, dtEndLine: string;
  if (startTime) {
    const sd = (startDate?.slice(0,10) ?? new Date().toISOString().slice(0,10)).replace(/-/g,'');
    const ed = ((endDate ?? startDate)?.slice(0,10) ?? '').replace(/-/g,'') || sd;
    const st = `${sd}T${icsTimeCompact(startTime)}`;
    const et = endTime ? `${ed}T${icsTimeCompact(endTime)}` : st;
    dtStartLine = `DTSTART:${st}`; dtEndLine = `DTEND:${et}`;
  } else {
    dtStartLine = `DTSTART;VALUE=DATE:${icsDateStr(startDate)}`;
    dtEndLine   = `DTEND;VALUE=DATE:${endDate ? icsNextDay(endDate) : icsNextDay(startDate)}`;
  }
  const lines = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//VolunteerFlow//EN','CALSCALE:GREGORIAN','METHOD:PUBLISH',
    'BEGIN:VEVENT', dtStartLine, dtEndLine,
    `SUMMARY:${esc(title)}`, description ? `DESCRIPTION:${esc(description)}` : '', location ? `LOCATION:${esc(location)}` : '',
    `UID:${uid}@volunteerflow`,`DTSTAMP:${dtstamp}`,'END:VEVENT','END:VCALENDAR'].filter(Boolean);
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url; a.download = title.replace(/[^a-z0-9]/gi, '-').toLowerCase() + '.ics';
  document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url);
}

// ─── Milestone popup ──────────────────────────────────────────────────────────

interface PendingMilestone {
  id: string;
  type: string;
  value: number;
  achieved_at: string;
}

const MILESTONE_META: Record<string, { icon: string; label: string }> = {
  'hours:10':       { icon: '🌱', label: '10 Hours Volunteered' },
  'hours:25':       { icon: '⭐', label: '25 Hours Volunteered' },
  'hours:50':       { icon: '🔥', label: '50 Hours Volunteered' },
  'hours:100':      { icon: '🏆', label: '100 Hours Volunteered' },
  'hours:250':      { icon: '💪', label: '250 Hours Volunteered' },
  'hours:500':      { icon: '💎', label: '500 Hours Volunteered' },
  'hours:1000':     { icon: '👑', label: '1,000 Hours Volunteered' },
  'events:5':       { icon: '🎯', label: '5 Events Completed' },
  'events:10':      { icon: '🎖️', label: '10 Events Completed' },
  'events:25':      { icon: '🌟', label: '25 Events Completed' },
  'events:50':      { icon: '🦸', label: '50 Events Completed' },
  'anniversary:1':  { icon: '🎂', label: '1-Year Anniversary' },
  'anniversary:2':  { icon: '🎂', label: '2-Year Anniversary' },
  'anniversary:3':  { icon: '🎉', label: '3-Year Anniversary' },
  'anniversary:5':  { icon: '🏅', label: '5-Year Anniversary' },
  'anniversary:10': { icon: '👑', label: '10-Year Anniversary' },
};

function MilestonePopup({ milestones, onClose }: { milestones: PendingMilestone[]; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className="bg-white dark:bg-neutral-800 rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden">
        <div className="h-1 bg-gradient-to-r from-primary-400 via-warning-400 to-success-400" />
        <div className="p-6 text-center">
          <div className="text-5xl mb-3">🎉</div>
          <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100 mb-1">
            {milestones.length === 1 ? 'New Milestone!' : `${milestones.length} New Milestones!`}
          </h2>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-5">
            You've hit some amazing marks since your last visit.
          </p>
          <div className="space-y-2.5 mb-6 max-h-64 overflow-y-auto">
            {milestones.map(m => {
              const meta = MILESTONE_META[`${m.type}:${m.value}`] ?? { icon: '🏆', label: `${m.value} ${m.type}` };
              return (
                <div key={m.id} className="flex items-center gap-3 bg-neutral-50 dark:bg-neutral-700/50 rounded-xl p-3 text-left">
                  <div className="w-10 h-10 flex items-center justify-center bg-white dark:bg-neutral-700 rounded-xl shadow-sm flex-shrink-0 text-2xl">
                    {meta.icon}
                  </div>
                  <div>
                    <p className="font-semibold text-sm text-neutral-900 dark:text-neutral-100">{meta.label}</p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      {new Date(m.achieved_at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
          <button onClick={onClose}
            className="w-full py-3 bg-primary-600 dark:bg-primary-500 hover:bg-primary-700 dark:hover:bg-primary-600 text-white font-bold rounded-xl transition-colors text-sm">
            Awesome! 🙌
          </button>
        </div>
      </div>
    </div>
  );
}

function PortalAddToCalendarMenu({ title, startDate, endDate, description, location, uid, startTime, endTime }: {
  title: string; startDate: string | null; endDate: string | null;
  description: string; location: string; uid: string;
  startTime?: string | null; endTime?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos]   = useState({ top: 0, left: 0 });
  const btnRef  = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const handleOpen = () => {
    if (btnRef.current) {
      const r = btnRef.current.getBoundingClientRect();
      setPos({ top: r.bottom + 6, left: r.right - 176 });
    }
    setOpen(o => !o);
  };

  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node) &&
          btnRef.current && !btnRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [open]);

  return (
    <div className="relative">
      <button ref={btnRef} onClick={handleOpen}
        className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-neutral-600 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-700 rounded-lg hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors">
        📅 Add to Calendar
      </button>
      {open && (
        <div
          ref={menuRef}
          style={{ position: 'fixed', top: pos.top, left: pos.left, zIndex: 9999 }}
          className="w-44 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl shadow-lg overflow-hidden py-1"
        >
          <a href={getGoogleCalUrl(title, startDate, endDate, description, location, startTime ?? undefined, endTime ?? undefined)} target="_blank" rel="noopener noreferrer"
            className="flex items-center gap-2.5 px-4 py-2 text-sm text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-700 transition-colors"
            onClick={() => setOpen(false)}>
            <span className="font-bold text-[#4285F4] w-4 text-center">G</span>Google Calendar
          </a>
          <a href={getOutlookUrl(title, startDate, endDate, description, location, startTime ?? undefined, endTime ?? undefined)} target="_blank" rel="noopener noreferrer"
            className="flex items-center gap-2.5 px-4 py-2 text-sm text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-700 transition-colors"
            onClick={() => setOpen(false)}>
            <span className="font-bold text-[#0072C6] w-4 text-center">O</span>Outlook
          </a>
          <button onClick={() => { downloadICS(title, startDate, endDate, description, location, uid, startTime ?? undefined, endTime ?? undefined); setOpen(false); }}
            className="w-full flex items-center gap-2.5 px-4 py-2 text-sm text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-700 transition-colors border-t border-neutral-100 dark:border-neutral-700">
            <span className="w-4 text-center text-neutral-400">↓</span>.ics file
          </button>
        </div>
      )}
    </div>
  );
}

// ─── My Events Tab ────────────────────────────────────────────────────────────

function MyEventsTab({
  signups, onCancel, showToast, portalColors, chatToken,
}: {
  signups: PortalSignup[];
  onCancel: (eventId: string, shiftId?: string) => Promise<void>;
  showToast: (msg: string) => void;
  portalColors: PortalColors;
  chatToken: string | null;
}) {
  const [subTab, setSubTab]       = useState<'upcoming' | 'past' | 'swaps'>('upcoming');
  const [busy, setBusy]           = useState<string | null>(null);
  const [swapTarget, setSwapTarget] = useState<PortalSignup | null>(null);
  const [swapReason, setSwapReason] = useState('');
  const [swapSaving, setSwapSaving] = useState(false);
  const [requestedSwaps, setRequestedSwaps] = useState<Set<string>>(new Set());
  const [calToken, setCalToken]   = useState<string | null>(null);
  const [calLoading, setCalLoading] = useState(false);
  const [calCopied, setCalCopied]  = useState(false);
  // Event chat state: eventId → { roomId, token, archived }
  const [eventChatOpen,   setEventChatOpen]   = useState<string | null>(null);
  const [eventChatRoomId, setEventChatRoomId] = useState<string | undefined>();
  const [eventChatArchived, setEventChatArchived] = useState(false);

  const openEventChat = async (eventId: string) => {
    if (eventChatOpen === eventId) { setEventChatOpen(null); return; }
    try {
      const r = await portalApi.get<{ room: { id: string; is_active: boolean } }>(`/portal/chat/event/${eventId}`);
      setEventChatRoomId(r?.room?.id);
      setEventChatArchived(r?.room?.is_active === false);
      setEventChatOpen(eventId);
    } catch {
      showToast('❌ Could not load event chat');
    }
  };

  const feedUrl   = calToken ? `${BASE_URL}/calendar/${calToken}/feed.ics` : null;
  const webcalUrl = feedUrl ? feedUrl.replace(/^https?:\/\//, 'webcal://') : null;

  const loadCalToken = async () => {
    setCalLoading(true);
    try {
      const data = await portalApi.get<{ token: string }>('/portal/calendar/token');
      setCalToken(data.token);
    } catch {
      showToast('❌ Could not get calendar link');
    } finally {
      setCalLoading(false);
    }
  };

  const copyFeedUrl = () => {
    if (!feedUrl) return;
    navigator.clipboard.writeText(feedUrl).then(() => {
      setCalCopied(true);
      setTimeout(() => setCalCopied(false), 2000);
    });
  };

  const upcomingList = signups.filter(s => isUpcoming(s.start_date));
  const pastList     = signups.filter(s => !isUpcoming(s.start_date));

  // Group upcoming signups by event so multiple shift signups collapse into one card
  const upcomingByEvent: { eventId: string; signups: PortalSignup[] }[] = [];
  for (const s of upcomingList) {
    const existing = upcomingByEvent.find(g => g.eventId === s.event_id);
    if (existing) existing.signups.push(s);
    else upcomingByEvent.push({ eventId: s.event_id, signups: [s] });
  }

  const handleCancel = async (signupId: string, eventId: string, shiftId?: string) => {
    setBusy(signupId);
    try {
      await onCancel(eventId, shiftId ?? undefined);
      showToast('Signup cancelled');
    } catch {
      showToast('❌ Could not cancel signup');
    } finally {
      setBusy(null);
    }
  };

  const handleRequestSwap = async () => {
    if (!swapTarget?.shift_id) return;
    setSwapSaving(true);
    try {
      await portalApi.post('/portal/swap-requests', {
        eventId: swapTarget.event_id,
        shiftId: swapTarget.shift_id,
        reason: swapReason.trim(),
      });
      setRequestedSwaps(prev => new Set(prev).add(`${swapTarget.event_id}:${swapTarget.shift_id}`));
      showToast('Swap request posted');
      setSwapTarget(null);
      setSwapReason('');
    } catch (err: unknown) {
      showToast((err instanceof Error ? err.message : null) ?? '❌ Failed to post swap request');
    } finally {
      setSwapSaving(false);
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">My Events</h3>
        {!calToken ? (
          <button
            onClick={loadCalToken}
            disabled={calLoading}
            className="flex items-center gap-1.5 text-xs font-medium text-primary-600 dark:text-primary-400 hover:underline disabled:opacity-50"
          >
            {calLoading ? '…' : '📅 Subscribe to Calendar'}
          </button>
        ) : (
          <div className="flex items-center gap-2">
            <a href={webcalUrl!} className="text-xs font-medium text-primary-600 dark:text-primary-400 hover:underline">Open in Calendar</a>
            <button onClick={copyFeedUrl} className="text-xs font-medium text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 transition-colors">
              {calCopied ? '✓ Copied' : 'Copy link'}
            </button>
          </div>
        )}
      </div>

      {calToken && feedUrl && (
        <div className="mb-3 flex items-center gap-2 bg-primary-50 dark:bg-primary-900/20 border border-primary-200 dark:border-primary-800 rounded-xl px-3 py-2">
          <span className="text-xs text-primary-700 dark:text-primary-300 truncate flex-1 font-mono">{feedUrl}</span>
          <button onClick={copyFeedUrl} className="text-xs font-semibold text-primary-600 dark:text-primary-400 hover:underline flex-shrink-0">
            {calCopied ? '✓' : 'Copy'}
          </button>
        </div>
      )}

      <div className="flex gap-2 mb-4 flex-wrap">
        {([
          ['upcoming', `Upcoming (${upcomingByEvent.length})`],
          ['past',     `Past (${pastList.length})`],
          ['swaps',    '🔄 Swap Board'],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setSubTab(id)}
            className={`px-4 py-1.5 rounded-full text-sm font-semibold border transition-colors ${
              subTab === id
                ? 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 border-neutral-900 dark:border-neutral-100'
                : 'bg-transparent text-neutral-500 dark:text-neutral-400 border-neutral-200 dark:border-neutral-700 hover:border-neutral-300 dark:hover:border-neutral-600'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {subTab === 'upcoming' && (
        upcomingByEvent.length === 0 ? (
          <div className="text-center py-12 border-2 border-dashed border-neutral-200 dark:border-neutral-700 rounded-2xl bg-white dark:bg-neutral-800">
            <div className="text-4xl mb-3">📭</div>
            <p className="font-semibold text-neutral-900 dark:text-neutral-100 mb-1">No upcoming events yet</p>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">Browse available opportunities and sign up for events that interest you.</p>
          </div>
        ) : (
          upcomingByEvent.map(({ eventId, signups: group }) => {
            // Use the first signup for event-level info
            const first = group[0];
            const { month, day } = parseEventDate(first.start_date);
            const time = formatEventTime(first.start_date, first.end_date);
            const hasActiveSignup = group.some(s => !['CANCELLED', 'REJECTED'].includes((s.status ?? '').toUpperCase()));
            const chatEnabled = first.chat_enabled;
            return (
              <div key={eventId} className="bg-white dark:bg-neutral-800 border border-success-200 dark:border-success-800 rounded-xl p-5 mb-3 shadow-sm relative overflow-hidden">
                <div className="absolute top-0 left-0 right-0 h-0.5 rounded-t-xl bg-gradient-to-r from-success-400 to-primary-400" />
                <div className="flex gap-3 items-start mb-3">
                  <DateBlock month={month} day={day} />
                  <div className="flex-1">
                    <p className="font-semibold text-sm text-neutral-900 dark:text-neutral-100 mb-1.5">{first.title}</p>
                    <div className="flex flex-wrap gap-2">
                      {time && <span className="text-xs text-neutral-500 dark:text-neutral-400">⏰ {time}</span>}
                      {first.location && <span className="text-xs text-neutral-500 dark:text-neutral-400">📍 {first.location}</span>}
                    </div>
                  </div>
                </div>
                {first.description && <p className="text-[13.5px] text-neutral-500 dark:text-neutral-400 leading-relaxed mb-3 line-clamp-2">{first.description}</p>}

                {/* Shift rows — one row per signup */}
                <div className="flex flex-col gap-2 mb-3">
                  {group.map(s => (
                    <div key={s.id} className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2 flex-wrap">
                        {s.status === 'WAITLISTED' ? (
                          <span className="flex items-center gap-1 px-2.5 py-1 bg-amber-50 dark:bg-amber-900/20 text-amber-600 dark:text-amber-400 text-xs font-bold rounded-full border border-amber-200 dark:border-amber-800">
                            ⏳ Waitlisted{s.waitlist_position ? ` (#${s.waitlist_position})` : ''}
                          </span>
                        ) : (
                          <span className="flex items-center gap-1 px-2.5 py-1 bg-success-50 dark:bg-success-900/20 text-success-600 dark:text-success-400 text-xs font-bold rounded-full border border-success-200 dark:border-success-800">✓ Going</span>
                        )}
                        {s.shift_name && (
                          <span className="text-xs text-neutral-600 dark:text-neutral-400 font-medium">
                            {s.shift_name}{s.shift_start_time ? ` · ${s.shift_start_time}–${s.shift_end_time ?? ''}` : ''}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {s.status !== 'WAITLISTED' && (
                          <PortalAddToCalendarMenu
                            title={s.shift_name ? `${first.title} — ${s.shift_name}` : first.title}
                            startDate={s.shift_date ?? first.start_date}
                            endDate={s.shift_date ?? first.end_date}
                            description={first.description}
                            location={first.location}
                            uid={s.id}
                            startTime={s.shift_start_time}
                            endTime={s.shift_end_time}
                          />
                        )}
                        {s.shift_id && s.status === 'APPROVED' && (
                          requestedSwaps.has(`${s.event_id}:${s.shift_id}`) ? (
                            <span className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800">
                              🔄 Swap requested
                            </span>
                          ) : (
                            <button
                              onClick={() => { setSwapTarget(s); setSwapReason(''); }}
                              className="px-2.5 py-1 border border-neutral-200 dark:border-neutral-600 text-neutral-600 dark:text-neutral-300 text-xs font-semibold rounded-lg hover:bg-neutral-50 dark:hover:bg-neutral-700 transition-colors"
                            >
                              🔄 Swap
                            </button>
                          )
                        )}
                        <button
                          onClick={() => handleCancel(s.id, s.event_id, s.shift_id ?? undefined)}
                          disabled={busy === s.id}
                          className="px-2.5 py-1 border border-danger-200 dark:border-danger-800 text-danger-600 dark:text-danger-400 text-xs font-semibold rounded-lg hover:bg-danger-50 dark:hover:bg-danger-900/20 transition-colors disabled:opacity-60"
                        >
                          {busy === s.id ? '…' : 'Cancel'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Event-level chat button (one per event, shown if signed up) */}
                {chatEnabled && hasActiveSignup && (
                  <div className="border-t border-neutral-100 dark:border-neutral-700 pt-3 mt-1">
                    <button
                      onClick={() => openEventChat(eventId)}
                      className={`px-3 py-1.5 border text-xs font-semibold rounded-lg transition-colors ${
                        eventChatOpen === eventId
                          ? 'bg-primary-600 border-primary-600 text-white'
                          : 'border-primary-200 dark:border-primary-800 text-primary-600 dark:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-900/20'
                      }`}
                    >
                      💬 {eventChatOpen === eventId ? 'Close chat' : 'Event chat'}
                    </button>
                  </div>
                )}
                {eventChatOpen === eventId && (
                  <div className="mt-3">
                    <ChatWindow
                      roomId={eventChatRoomId}
                      token={chatToken}
                      roomName={`${first.title} — Chat`}
                      isArchived={eventChatArchived}
                    />
                  </div>
                )}
              </div>
            );
          })
        )
      )}

      {subTab === 'past' && (
        pastList.length === 0 ? (
          <div className="text-center py-12 border-2 border-dashed border-neutral-200 dark:border-neutral-700 rounded-2xl bg-white dark:bg-neutral-800">
            <div className="text-4xl mb-3">📋</div>
            <p className="font-semibold text-neutral-900 dark:text-neutral-100 mb-1">No past events yet</p>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">Your completed events will appear here.</p>
          </div>
        ) : (
          pastList.map(s => {
            const { month, day } = parseEventDate(s.start_date);
            const time = formatEventTime(s.start_date, s.end_date);
            return (
              <div key={s.id} className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl p-5 mb-3 shadow-sm relative overflow-hidden opacity-80">
                <div className="absolute top-0 left-0 right-0 h-0.5 rounded-t-xl bg-neutral-200 dark:bg-neutral-700" />
                <div className="flex gap-3 items-start mb-3">
                  <DateBlock month={month} day={day} muted />
                  <div className="flex-1">
                    <p className="font-semibold text-sm text-neutral-900 dark:text-neutral-100 mb-1.5">{s.title}</p>
                    <div className="flex flex-wrap gap-2">
                      {time && <span className="text-xs text-neutral-500 dark:text-neutral-400">⏰ {time}</span>}
                      {s.location && <span className="text-xs text-neutral-500 dark:text-neutral-400">📍 {s.location}</span>}
                    </div>
                  </div>
                </div>
                {s.description && <p className="text-[13.5px] text-neutral-500 dark:text-neutral-400 leading-relaxed mb-3 line-clamp-2">{s.description}</p>}
                <span className="inline-flex items-center gap-1 px-3 py-1.5 bg-neutral-100 dark:bg-neutral-700 text-neutral-500 dark:text-neutral-400 text-xs font-bold rounded-full border border-neutral-200 dark:border-neutral-600">
                  ✓ Completed
                </span>
              </div>
            );
          })
        )
      )}

      {subTab === 'swaps' && (
        <SwapsTab signups={signups} showToast={showToast} portalColors={portalColors} />
      )}

      {/* Swap request modal */}
      {swapTarget && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-neutral-800 shadow-2xl p-5 space-y-4">
            <h3 className="text-base font-bold text-neutral-900 dark:text-neutral-100">Request Shift Swap</h3>
            <div className="rounded-xl bg-neutral-50 dark:bg-neutral-700/50 p-3 space-y-0.5">
              <p className="text-sm font-medium text-neutral-800 dark:text-neutral-100">{swapTarget.title}</p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                {swapTarget.shift_name ?? swapTarget.shift_id}
                {swapTarget.shift_date ? ` · ${swapTarget.shift_date}` : ''}
                {swapTarget.shift_start_time ? ` · ${swapTarget.shift_start_time}–${swapTarget.shift_end_time}` : ''}
              </p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                Reason <span className="font-normal text-neutral-400">(optional)</span>
              </label>
              <textarea
                value={swapReason}
                onChange={e => setSwapReason(e.target.value)}
                placeholder="e.g. conflict with another commitment…"
                rows={3}
                className="w-full text-sm border border-neutral-200 dark:border-neutral-600 rounded-xl p-3 bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 resize-none focus:outline-none focus:ring-2 focus:ring-blue-400"
              />
            </div>
            <p className="text-xs text-neutral-400 dark:text-neutral-500">
              Your swap request will be visible to other volunteers. An admin will approve before the swap is finalised.
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setSwapTarget(null)}
                className="flex-1 py-2.5 rounded-xl text-sm font-semibold border border-neutral-200 dark:border-neutral-600 text-neutral-700 dark:text-neutral-200"
              >
                Cancel
              </button>
              <button
                onClick={handleRequestSwap}
                disabled={swapSaving}
                className="flex-1 py-2.5 rounded-xl text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60"
              >
                {swapSaving ? 'Posting…' : 'Post Request'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Training Tab ─────────────────────────────────────────────────────────────

// Load the YouTube IFrame Player API once per page.
let ytApiPromise: Promise<any> | null = null;
function loadYouTubeApi(): Promise<any> {
  if (typeof window === 'undefined') return Promise.reject(new Error('no window'));
  const w = window as any;
  if (w.YT && w.YT.Player) return Promise.resolve(w.YT);
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve, reject) => {
    const prev = w.onYouTubeIframeAPIReady;
    w.onYouTubeIframeAPIReady = () => { try { prev?.(); } catch { /* ignore */ } resolve(w.YT); };
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    tag.onerror = () => reject(new Error('YT api failed to load'));
    document.head.appendChild(tag);
  });
  return ytApiPromise;
}

// Load the Vimeo Player SDK once per page.
let vimeoApiPromise: Promise<any> | null = null;
function loadVimeoApi(): Promise<any> {
  if (typeof window === 'undefined') return Promise.reject(new Error('no window'));
  const w = window as any;
  if (w.Vimeo && w.Vimeo.Player) return Promise.resolve(w.Vimeo);
  if (vimeoApiPromise) return vimeoApiPromise;
  vimeoApiPromise = new Promise((resolve, reject) => {
    const tag = document.createElement('script');
    tag.src = 'https://player.vimeo.com/api/player.js';
    tag.onload = () => resolve(w.Vimeo);
    tag.onerror = () => reject(new Error('Vimeo api failed to load'));
    document.head.appendChild(tag);
  });
  return vimeoApiPromise;
}

// Video player that reports when playback reaches the end, so the parent can
// gate section completion. Uses the official YouTube IFrame and Vimeo Player
// APIs (reliable `ended` + currentTime) and native events for direct files.
// "Done" = the ended event OR watched >= 95% (covers users who stop a hair
// before the very end). If a provider's API is blocked from loading we enable
// completion rather than trap the volunteer.
const WATCHED_THRESHOLD = 0.95;

function PortalVideo({ url, title, onEnded }: { url: string; title?: string; onEnded: () => void }) {
  const embed = getEmbedUrl(url);
  const containerRef = useRef<HTMLDivElement>(null);
  const onEndedRef = useRef(onEnded);
  useEffect(() => { onEndedRef.current = onEnded; }, [onEnded]);

  const isYT = !!embed && embed.includes('youtube.com/embed');
  const isVimeo = !!embed && embed.includes('player.vimeo.com');

  // YouTube
  useEffect(() => {
    if (!isYT || !embed) return;
    const videoId = embed.match(/embed\/([\w-]{11})/)?.[1];
    const host = containerRef.current;
    if (!videoId || !host) return;
    let player: any;
    let poll: ReturnType<typeof setInterval> | undefined;
    let cancelled = false;
    host.innerHTML = '';
    const mount = document.createElement('div');
    mount.className = 'w-full h-full';
    host.appendChild(mount);
    loadYouTubeApi().then((YT) => {
      if (cancelled) return;
      player = new YT.Player(mount, {
        videoId,
        width: '100%',
        height: '100%',
        playerVars: { rel: 0, modestbranding: 1, playsinline: 1 },
        events: {
          onStateChange: (e: any) => { if (e.data === YT.PlayerState.ENDED) onEndedRef.current?.(); },
          onReady: () => {
            poll = setInterval(() => {
              try {
                const d = player.getDuration?.() ?? 0;
                const t = player.getCurrentTime?.() ?? 0;
                if (d > 0 && t / d >= WATCHED_THRESHOLD) onEndedRef.current?.();
              } catch { /* ignore */ }
            }, 1000);
          },
        },
      });
    }).catch(() => { if (!cancelled) onEndedRef.current?.(); }); // API blocked → don't trap the user
    return () => { cancelled = true; if (poll) clearInterval(poll); try { player?.destroy?.(); } catch { /* ignore */ } };
  }, [isYT, embed]);

  // Vimeo
  useEffect(() => {
    if (!isVimeo || !embed) return;
    const host = containerRef.current;
    if (!host) return;
    let player: any;
    let cancelled = false;
    host.innerHTML = '';
    loadVimeoApi().then((Vimeo) => {
      if (cancelled) return;
      player = new Vimeo.Player(host, { url, responsive: true });
      player.on('ended', () => onEndedRef.current?.());
      player.on('timeupdate', (e: any) => { if ((e?.percent ?? 0) >= WATCHED_THRESHOLD) onEndedRef.current?.(); });
    }).catch(() => { if (!cancelled) onEndedRef.current?.(); }); // API blocked → don't trap the user
    return () => { cancelled = true; try { player?.destroy?.(); } catch { /* ignore */ } };
  }, [isVimeo, embed, url]);

  if (!embed) return (
    <div className="bg-neutral-100 dark:bg-neutral-700 rounded-lg p-4 text-sm text-neutral-500 dark:text-neutral-400 text-center">
      Video unavailable — invalid URL
    </div>
  );

  if (isDirectVideo(embed)) return (
    <video
      src={embed}
      controls
      className="w-full rounded-lg mb-2"
      onEnded={() => onEndedRef.current?.()}
      onTimeUpdate={(e) => {
        const v = e.currentTarget;
        if (v.duration > 0 && v.currentTime / v.duration >= WATCHED_THRESHOLD) onEndedRef.current?.();
      }}
    />
  );

  // YouTube / Vimeo: the API replaces this container with its player iframe.
  return (
    <div
      ref={containerRef}
      className="aspect-video rounded-lg overflow-hidden mb-2 [&>iframe]:w-full [&>iframe]:h-full"
      title={title}
    />
  );
}

function CourseViewer({
  course, onBack, onSectionComplete, onCourseComplete, showToast,
}: {
  course: PortalCourse;
  onBack: () => void;
  onSectionComplete: (courseId: string, sectionId: string) => Promise<void>;
  onCourseComplete: (courseId: string) => Promise<void>;
  showToast: (msg: string) => void;
}) {
  const [idx, setIdx] = useState(0);
  const [completing, setCompleting] = useState(false);
  const [completedSections, setCompletedSections] = useState<Set<string>>(new Set(course.completedSections));
  // answers keyed by `${sectionId}:${itemId}` — persists across section navigation within the session
  const [answers, setAnswers] = useState<Record<string, string | boolean>>({});
  // Video sections that have played to the end this session. Gates completion
  // so a volunteer cannot mark a video done before finishing it.
  const [videoEnded, setVideoEnded] = useState<Set<string>>(new Set());

  const markVideoEnded = useCallback((sectionId: string) => {
    setVideoEnded(prev => {
      if (prev.has(sectionId)) return prev;
      const next = new Set(prev);
      next.add(sectionId);
      return next;
    });
  }, []);

  const setAnswer = (sectionId: string, itemId: string, value: string | boolean) =>
    setAnswers(prev => ({ ...prev, [`${sectionId}:${itemId}`]: value }));

  const canSubmitSection = (s: TrainingSection): boolean => {
    if (s.type === 'quiz') {
      return (s.questions ?? []).filter(q => q.required).every(q => {
        const v = answers[`${s.id}:${q.id}`];
        return typeof v === 'string' && v.trim().length > 0;
      });
    }
    if (s.type === 'form') {
      return (s.fields ?? []).filter(f => f.required).every(f => {
        const v = answers[`${s.id}:${f.id}`];
        return f.type === 'checkbox' ? v === true : (typeof v === 'string' && v.trim().length > 0);
      });
    }
    if (s.type === 'video') {
      // Must watch to the end before completing (unless already completed).
      return completedSections.has(s.id) || videoEnded.has(s.id);
    }
    return true;
  };

  const sections = course.sections;
  const section = sections[idx] ?? null;
  const isLast = idx === sections.length - 1;
  const allRequiredDone = sections
    .filter(s => s.required)
    .every(s => completedSections.has(s.id));

  const markSection = async (sectionId: string) => {
    if (completedSections.has(sectionId)) return;
    setCompleting(true);
    try {
      await portalApi.post('/portal/training/progress', { courseId: course.id, sectionId });
      setCompletedSections(prev => new Set(Array.from(prev).concat(sectionId)));
    } catch {
      showToast('❌ Could not save progress');
    } finally {
      setCompleting(false);
    }
  };

  const completeCourse = async () => {
    setCompleting(true);
    try {
      await portalApi.post('/portal/training/complete', { courseId: course.id });
      await onCourseComplete(course.id);
      showToast('🎉 Course completed!');
      onBack();
    } catch {
      showToast('❌ Could not record completion');
    } finally {
      setCompleting(false);
    }
  };

  const progressPct = sections.length > 0
    ? Math.round((completedSections.size / sections.length) * 100)
    : 0;

  if (!section) return (
    <div className="text-center py-16">
      <p className="text-neutral-500 dark:text-neutral-400 text-sm">This course has no content yet.</p>
      <button onClick={onBack} className="mt-4 text-sm text-primary-600 dark:text-primary-400 font-semibold">← Back</button>
    </div>
  );

  const isDone = completedSections.has(section.id);

  return (
    <div>
      <button onClick={onBack} className="flex items-center gap-1.5 text-sm text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 mb-4 transition-colors">
        ← Back to training
      </button>

      {/* Course header */}
      <div className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl p-4 mb-4 shadow-sm">
        <div className="flex items-start gap-3 mb-3">
          <div className="w-3 h-3 rounded-full flex-shrink-0 mt-1" style={{ backgroundColor: course.color }} />
          <div className="flex-1 min-w-0">
            <p className="font-bold text-sm text-neutral-900 dark:text-neutral-100">{course.title}</p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              Section {idx + 1} of {sections.length}
            </p>
          </div>
        </div>
        <div className="h-1.5 bg-neutral-100 dark:bg-neutral-700 rounded-full overflow-hidden">
          <div className="h-full bg-primary-500 rounded-full transition-all" style={{ width: `${progressPct}%` }} />
        </div>
        <p className="text-[11px] text-neutral-400 dark:text-neutral-500 mt-1">{progressPct}% complete</p>
      </div>

      {/* Section content */}
      <div className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl p-5 mb-4 shadow-sm">
        <h3 className="font-semibold text-base text-neutral-900 dark:text-neutral-100 mb-3">{section.title}</h3>

        {section.type === 'text' && section.content && (
          <div className="text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed whitespace-pre-wrap">
            {section.content}
          </div>
        )}

        {section.type === 'video' && (
          <PortalVideo
            key={section.id}
            url={section.videoUrl ?? ''}
            title={section.title}
            onEnded={() => markVideoEnded(section.id)}
          />
        )}
        {section.type === 'video' && section.videoCaption && (
          <p className="text-xs text-neutral-400 dark:text-neutral-500 mt-1">{section.videoCaption}</p>
        )}
        {section.type === 'video' && !isDone && !videoEnded.has(section.id) && (
          <p className="text-xs text-neutral-400 dark:text-neutral-500 mt-2">Watch the video to the end to mark this section complete.</p>
        )}

        {section.type === 'file' && (
          <div className="bg-neutral-50 dark:bg-neutral-700/50 border border-dashed border-neutral-300 dark:border-neutral-600 rounded-lg p-4 text-center">
            <p className="text-sm text-neutral-700 dark:text-neutral-300 mb-1 font-medium">
              {section.filePrompt || 'Upload the required file to complete this section.'}
            </p>
            {section.fileTypes && (
              <p className="text-xs text-neutral-400 dark:text-neutral-500">Accepted: {section.fileTypes}</p>
            )}
          </div>
        )}

        {section.type === 'quiz' && (
          <div className="space-y-5">
            {(section.questions ?? []).length === 0 && (
              <p className="text-sm text-neutral-400 italic">No questions in this section.</p>
            )}
            {(section.questions ?? []).map((q, qi) => {
              const key = `${section.id}:${q.id}`;
              const val = answers[key] as string | undefined;
              return (
                <div key={q.id} className="space-y-2">
                  <p className="text-sm font-medium text-neutral-800 dark:text-neutral-200">
                    {qi + 1}. {q.question}
                    {q.required && <span className="text-danger-500 ml-0.5">*</span>}
                  </p>
                  {(q.type === 'multiple-choice') && (
                    <div className="space-y-1.5 pl-2">
                      {(q.options ?? []).map((opt, oi) => (
                        <label key={oi} className="flex items-center gap-2.5 cursor-pointer group">
                          <input
                            type="radio" name={key} value={opt} checked={val === opt}
                            onChange={() => setAnswer(section.id, q.id, opt)}
                            className="text-primary-600 focus:ring-primary-500"
                          />
                          <span className="text-sm text-neutral-700 dark:text-neutral-300 group-hover:text-neutral-900 dark:group-hover:text-neutral-100">{opt || `Option ${oi + 1}`}</span>
                        </label>
                      ))}
                    </div>
                  )}
                  {q.type === 'true-false' && (
                    <div className="flex gap-4 pl-2">
                      {['True', 'False'].map(opt => (
                        <label key={opt} className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="radio" name={key} value={opt} checked={val === opt}
                            onChange={() => setAnswer(section.id, q.id, opt)}
                            className="text-primary-600 focus:ring-primary-500"
                          />
                          <span className="text-sm text-neutral-700 dark:text-neutral-300">{opt}</span>
                        </label>
                      ))}
                    </div>
                  )}
                  {q.type === 'short-answer' && (
                    <input
                      type="text" value={val ?? ''}
                      onChange={e => setAnswer(section.id, q.id, e.target.value)}
                      placeholder="Your answer..."
                      className="w-full px-3 py-2 text-sm border border-neutral-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}

        {section.type === 'form' && (
          <div className="space-y-4">
            {(section.fields ?? []).length === 0 && (
              <p className="text-sm text-neutral-400 italic">No fields in this section.</p>
            )}
            {(section.fields ?? []).map((f) => {
              const key = `${section.id}:${f.id}`;
              const val = answers[key];
              const ic = 'w-full px-3 py-2 text-sm border border-neutral-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500';
              return (
                <div key={f.id} className="space-y-1">
                  <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300">
                    {f.label || 'Untitled field'}
                    {f.required && <span className="text-danger-500 ml-0.5">*</span>}
                  </label>
                  {f.type === 'text' && (
                    <input type="text" value={(val as string) ?? ''} onChange={e => setAnswer(section.id, f.id, e.target.value)} placeholder={f.placeholder ?? ''} className={ic} />
                  )}
                  {f.type === 'textarea' && (
                    <textarea value={(val as string) ?? ''} onChange={e => setAnswer(section.id, f.id, e.target.value)} placeholder={f.placeholder ?? ''} rows={3} className={ic + ' resize-none'} />
                  )}
                  {f.type === 'select' && (
                    <select value={(val as string) ?? ''} onChange={e => setAnswer(section.id, f.id, e.target.value)} className={ic}>
                      <option value="">Select…</option>
                      {(f.options ?? []).map((opt, oi) => <option key={oi} value={opt}>{opt}</option>)}
                    </select>
                  )}
                  {f.type === 'date' && (
                    <input type="date" value={(val as string) ?? ''} onChange={e => setAnswer(section.id, f.id, e.target.value)} className={ic} />
                  )}
                  {f.type === 'checkbox' && (
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={(val as boolean) ?? false} onChange={e => setAnswer(section.id, f.id, e.target.checked)} className="rounded text-primary-600 focus:ring-primary-500" />
                      <span className="text-sm text-neutral-600 dark:text-neutral-400">{f.placeholder || 'Check to confirm'}</span>
                    </label>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Navigation */}
      <div className="flex items-center gap-3">
        <button
          onClick={() => setIdx(i => Math.max(0, i - 1))}
          disabled={idx === 0}
          className="flex-1 py-2.5 border border-neutral-300 dark:border-neutral-600 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-700 disabled:opacity-40 text-sm font-semibold rounded-lg transition-colors"
        >
          ← Previous
        </button>

        {isDone ? (
          isLast ? (
            allRequiredDone && !course.completed ? (
              <button
                onClick={completeCourse}
                disabled={completing}
                className="flex-1 py-2.5 bg-success-600 hover:bg-success-700 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors"
              >
                {completing ? 'Saving…' : '🎉 Complete Course'}
              </button>
            ) : (
              <button
                onClick={onBack}
                className="flex-1 py-2.5 bg-primary-600 hover:bg-primary-700 text-white text-sm font-semibold rounded-lg transition-colors"
              >
                ✓ Finish
              </button>
            )
          ) : (
            <button
              onClick={() => setIdx(i => i + 1)}
              className="flex-1 py-2.5 bg-primary-600 hover:bg-primary-700 text-white text-sm font-semibold rounded-lg transition-colors"
            >
              Next →
            </button>
          )
        ) : (
          <button
            onClick={async () => {
              if (!canSubmitSection(section)) return;
              await markSection(section.id);
              if (!isLast) setIdx(i => i + 1);
            }}
            disabled={completing || !canSubmitSection(section)}
            className="flex-1 py-2.5 bg-primary-600 hover:bg-primary-700 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors"
          >
            {completing ? 'Saving…' : section.type === 'quiz' ? (isLast ? 'Submit Answers' : 'Submit & Next →') : section.type === 'form' ? (isLast ? 'Submit Form' : 'Submit & Next →') : isLast ? 'Mark Complete' : 'Mark Complete & Next →'}
          </button>
        )}
      </div>

      {/* Section dots */}
      {sections.length > 1 && (
        <div className="flex justify-center gap-1.5 mt-4">
          {sections.map((s, i) => (
            <button
              key={s.id}
              onClick={() => setIdx(i)}
              className={`w-2 h-2 rounded-full transition-all ${
                i === idx ? 'bg-primary-500 w-4' :
                completedSections.has(s.id) ? 'bg-success-400' :
                'bg-neutral-300 dark:bg-neutral-600'
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function TrainingTab({
  courses, onSectionComplete, onCourseComplete, showToast,
}: {
  courses: PortalCourse[];
  onSectionComplete: (courseId: string, sectionId: string) => Promise<void>;
  onCourseComplete: (courseId: string) => Promise<void>;
  showToast: (msg: string) => void;
}) {
  const [selectedCourse, setSelectedCourse] = useState<PortalCourse | null>(null);

  if (selectedCourse) {
    const fresh = courses.find(c => c.id === selectedCourse.id) ?? selectedCourse;
    return (
      <CourseViewer
        course={fresh}
        onBack={() => setSelectedCourse(null)}
        onSectionComplete={onSectionComplete}
        onCourseComplete={onCourseComplete}
        showToast={showToast}
      />
    );
  }

  if (!courses.length) return (
    <div className="text-center py-16 border-2 border-dashed border-neutral-200 dark:border-neutral-700 rounded-2xl bg-white dark:bg-neutral-800 mt-2">
      <div className="text-4xl mb-3">🎓</div>
      <p className="font-semibold text-neutral-900 dark:text-neutral-100 mb-1">No training assigned</p>
      <p className="text-sm text-neutral-500 dark:text-neutral-400">Your organization will post training courses here.</p>
    </div>
  );

  return (
    <div>
      <h3 className="text-base font-semibold text-neutral-900 dark:text-neutral-100 mb-1">Training</h3>
      <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-4">Complete your assigned courses.</p>

      {courses.map(course => {
        const total = course.sections.length;
        const done = course.completedSections.length;
        const pct = total > 0 ? Math.round((done / total) * 100) : 0;
        const overdue = course.dueDate && !course.completed && new Date(course.dueDate) < new Date();

        return (
          <button
            key={course.id}
            onClick={() => setSelectedCourse(course)}
            className={`w-full text-left bg-white dark:bg-neutral-800 border rounded-xl p-5 mb-3 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md active:scale-[0.99] relative overflow-hidden ${
              course.completed ? 'border-success-300 dark:border-success-700' :
              overdue ? 'border-danger-300 dark:border-danger-700' :
              'border-neutral-200 dark:border-neutral-700'
            }`}
          >
            <div className={`absolute top-0 left-0 right-0 h-0.5 rounded-t-xl`} style={{ backgroundColor: course.color }} />

            <div className="flex items-start gap-3 mb-3">
              <div className="w-3 h-3 rounded-full flex-shrink-0 mt-1" style={{ backgroundColor: course.color }} />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <p className="font-semibold text-sm text-neutral-900 dark:text-neutral-100 truncate">{course.title}</p>
                  {course.completed && (
                    <span className="flex-shrink-0 text-[11px] font-bold text-success-600 dark:text-success-400">✓ Done</span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 text-xs text-neutral-500 dark:text-neutral-400">
                  <span>{course.category}</span>
                  {course.estimatedMinutes > 0 && <span>⏱ {course.estimatedMinutes} min</span>}
                  {course.dueDate && (
                    <span className={overdue ? 'text-danger-500 font-semibold' : ''}>
                      Due {new Date(course.dueDate + 'T00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                    </span>
                  )}
                </div>
              </div>
              <div className="flex-shrink-0 text-neutral-400 dark:text-neutral-500 text-sm self-center">›</div>
            </div>

            {total > 0 && (
              <div>
                <div className="h-1.5 bg-neutral-100 dark:bg-neutral-700 rounded-full overflow-hidden mb-1">
                  <div
                    className={`h-full rounded-full transition-all ${course.completed ? 'bg-success-500' : 'bg-primary-500'}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <p className="text-[11px] text-neutral-400 dark:text-neutral-500">
                  {course.completed ? 'Completed' : done === 0 ? `${total} section${total !== 1 ? 's' : ''}` : `${done} / ${total} sections`}
                </p>
              </div>
            )}
          </button>
        );
      })}
    </div>
  );
}

// ─── Profile Tab ──────────────────────────────────────────────────────────────

function ProfileTab({ profile, onProfileUpdate, showToast, publicProfilesEnabled }: {
  profile: VolunteerProfile;
  onProfileUpdate: (updated: VolunteerProfile) => void;
  showToast: (msg: string) => void;
  publicProfilesEnabled: boolean;
}) {
  const [form, setForm]       = useState({ firstName: profile.firstName, lastName: profile.lastName, phone: profile.phone, ecName: profile.emergencyContactName ?? '', ecPhone: profile.emergencyContactPhone ?? '', ecRelationship: profile.emergencyContactRelationship ?? '' });
  const [ecError, setEcError] = useState('');
  const [pwForm, setPwForm]   = useState({ current: '', next: '', confirm: '' });
  const [showPws, setShowPws] = useState({ current: false, next: false, confirm: false });
  const [saving, setSaving]   = useState(false);
  const [savingPw, setSavingPw] = useState(false);
  const [availability, setAvailability] = useState<Availability>({
    days:  profile.availability?.days  ?? [],
    times: profile.availability?.times ?? [],
  });
  const [savingAvail, setSavingAvail] = useState(false);
  const [badges, setBadges]   = useState<PortalBadge[]>([]);
  const [shareToken, setShareToken] = useState<string | null>(null);
  const [shareLoading, setShareLoading] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const formData = new FormData();
    formData.append('avatar', file);
    setIsUploading(true);
    try {
      const res = await fetch(`${BASE_URL}/portal/profile/avatar`, {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });
      const json = await res.json().catch(() => ({})) as { success?: boolean; data?: { avatarUrl: string | null }; error?: string };
      if (!res.ok || !json.success) {
        showToast(`❌ ${json.error ?? 'Upload failed'}`);
        return;
      }
      onProfileUpdate({ ...profile, avatarUrl: json.data?.avatarUrl ?? null });
      showToast('✅ Profile photo updated!');
    } catch (err) {
      showToast(`❌ ${err instanceof Error ? err.message : 'Upload failed'}`);
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const getShareUrl = (token: string) =>
    `${typeof window !== 'undefined' ? window.location.origin : ''}/v/${token}`;

  const loadShareToken = async () => {
    if (shareToken) return;
    setShareLoading(true);
    try {
      const data = await portalApi.get<{ token: string }>('/portal/share-token');
      setShareToken(data.token);
    } catch {
      showToast('❌ Could not generate share link');
    } finally {
      setShareLoading(false);
    }
  };

  const copyShareLink = () => {
    if (!shareToken) return;
    navigator.clipboard.writeText(getShareUrl(shareToken));
    setShareCopied(true);
    setTimeout(() => setShareCopied(false), 2000);
  };

  useEffect(() => {
    portalApi.get<PortalBadge[]>('/portal/my-badges')
      .then(data => setBadges(data ?? []))
      .catch(() => {});
  }, []);

  const set   = (k: string) => (v: string) => setForm(f => ({ ...f, [k]: v }));
  const setPw = (k: string) => (v: string) => setPwForm(f => ({ ...f, [k]: v }));

  const save = async () => {
    setEcError('');
    // Prevent blanking out a field that already has a value
    const hadName = !!(profile.emergencyContactName);
    const hadPhone = !!(profile.emergencyContactPhone);
    const hadRel = !!(profile.emergencyContactRelationship);
    if ((hadName && !form.ecName.trim()) || (hadPhone && !form.ecPhone.trim()) || (hadRel && !form.ecRelationship.trim())) {
      setEcError('Emergency contact fields cannot be left blank once filled in.');
      return;
    }
    setSaving(true);
    try {
      await portalApi.put('/portal/profile', {
        firstName: form.firstName, lastName: form.lastName, phone: form.phone,
        emergencyContactName: form.ecName,
        emergencyContactPhone: form.ecPhone,
        emergencyContactRelationship: form.ecRelationship,
      });
      onProfileUpdate({ ...profile, firstName: form.firstName, lastName: form.lastName, name: `${form.firstName} ${form.lastName}`.trim(), phone: form.phone, emergencyContactName: form.ecName, emergencyContactPhone: form.ecPhone, emergencyContactRelationship: form.ecRelationship });
      showToast('✅ Profile saved!');
    } catch (err) {
      showToast(`❌ ${err instanceof Error ? err.message : 'Failed to save'}`);
    } finally {
      setSaving(false);
    }
  };

  const toggleAvail = (type: 'days' | 'times', key: string) =>
    setAvailability(a => ({
      ...a,
      [type]: a[type].includes(key) ? a[type].filter(k => k !== key) : [...a[type], key],
    }));

  const saveAvailability = async () => {
    setSavingAvail(true);
    try {
      await portalApi.put('/portal/profile', { availability });
      onProfileUpdate({ ...profile, availability });
      showToast('✅ Availability saved!');
    } catch (err) {
      showToast(`❌ ${err instanceof Error ? err.message : 'Failed to save'}`);
    } finally {
      setSavingAvail(false);
    }
  };

  const changePw = async () => {
    if (!pwForm.current) return showToast('❌ Enter your current password.');
    if (pwForm.next.length < 8) return showToast('❌ New password must be at least 8 characters.');
    if (pwForm.next !== pwForm.confirm) return showToast('❌ Passwords don\'t match.');
    setSavingPw(true);
    try {
      await portalApi.put('/auth/password', { currentPassword: pwForm.current, newPassword: pwForm.next });
      setPwForm({ current: '', next: '', confirm: '' });
      showToast('✅ Password updated!');
    } catch (err) {
      showToast(`❌ ${err instanceof Error ? err.message : 'Failed to update password'}`);
    } finally {
      setSavingPw(false);
    }
  };

  return (
    <div>
      {/* Profile hero */}
      <div className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-2xl p-6 mb-4 shadow-sm flex flex-col items-center text-center">
        <div className="relative mb-4">
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            ref={fileInputRef}
            onChange={handleAvatarChange}
            style={{ display: 'none' }}
          />
          {profile.avatarUrl ? (
            <img
              src={profile.avatarUrl}
              alt="Profile photo"
              className="w-20 h-20 rounded-full object-cover border-3 border-white dark:border-neutral-800 shadow-sm"
            />
          ) : (
            <div className="w-20 h-20 rounded-full bg-primary-100 dark:bg-primary-900/40 flex items-center justify-center text-primary-700 dark:text-primary-300 font-bold text-2xl border-3 border-white dark:border-neutral-800 shadow-sm">
              {getInitials(profile.name)}
            </div>
          )}
          {isUploading && (
            <div className="absolute inset-0 rounded-full bg-black/40 flex items-center justify-center">
              <svg className="animate-spin w-6 h-6 text-white" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
              </svg>
            </div>
          )}
          <button
            type="button"
            aria-label="Change profile photo"
            disabled={isUploading}
            onClick={() => fileInputRef.current?.click()}
            style={{ position: 'absolute', bottom: 0, right: 0, width: 24, height: 24, borderRadius: '50%', backgroundColor: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: isUploading ? 'not-allowed' : 'pointer', border: 'none', padding: 0 }}
          >
            <Camera size={14} color="white" />
          </button>
        </div>
        <p className="text-lg font-bold text-neutral-900 dark:text-neutral-100">{profile.name}</p>
        <p className="text-sm text-neutral-500 dark:text-neutral-400">{profile.email}</p>
        {profile.joinDate && (
          <p className="text-xs text-neutral-400 dark:text-neutral-500 mt-1 font-medium">Volunteer since {formatJoinDate(profile.joinDate)}</p>
        )}
      </div>

      {/* Service Letter */}
      <div className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl p-5 mb-3 shadow-sm">
        <p className="text-sm font-bold text-neutral-900 dark:text-neutral-100 mb-1">Certificate of Service</p>
        <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-3">
          Download a printable letter showing your volunteer hours for grant applications, school credit, or personal records.
        </p>
        <button
          type="button"
          onClick={async () => {
            const res = await fetch(`${BASE_URL}/volunteers/${profile.id}/service-letter`, {
              credentials: 'include',
            });
            if (!res.ok) return;
            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            const win = window.open(url, '_blank');
            win?.addEventListener('load', () => URL.revokeObjectURL(url), { once: true });
          }}
          className="flex items-center justify-center gap-2 w-full py-2 bg-primary-600 hover:bg-primary-700 text-white text-sm font-semibold rounded-lg transition-colors"
        >
          📄 Download Service Letter
        </button>
      </div>

      {/* Badges */}
      {badges.length > 0 && (
        <div className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl p-5 mb-3 shadow-sm">
          <p className="text-sm font-bold text-neutral-900 dark:text-neutral-100 mb-3">My Badges</p>
          <div className="flex flex-wrap gap-3">
            {badges.map(b => (
              <div
                key={b.id}
                title={b.description + (b.note ? ` — ${b.note}` : '')}
                className="flex flex-col items-center gap-1 w-16"
              >
                <div
                  className="w-12 h-12 rounded-2xl flex items-center justify-center text-2xl shadow-sm"
                  style={{ background: `${b.color}22`, border: `2px solid ${b.color}44` }}
                >
                  {b.icon}
                </div>
                <span className="text-[10px] font-semibold text-neutral-600 dark:text-neutral-400 text-center leading-tight line-clamp-2">{b.name}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Share Your Impact */}
      {publicProfilesEnabled && (
        <div className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl p-5 mb-3 shadow-sm">
          <p className="text-sm font-bold text-neutral-900 dark:text-neutral-100 mb-1">Share Your Impact</p>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-3">Share your volunteer profile publicly to show your hours and badges.</p>
          {!shareToken ? (
            <button
              onClick={loadShareToken}
              disabled={shareLoading}
              className="w-full py-2 bg-primary-600 hover:bg-primary-700 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors"
            >
              {shareLoading ? 'Generating…' : 'Get Share Link'}
            </button>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center gap-2 px-3 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-lg">
                <span className="flex-1 text-xs text-neutral-600 dark:text-neutral-300 font-mono truncate">{getShareUrl(shareToken)}</span>
                <button onClick={copyShareLink} className="text-xs font-semibold text-primary-600 dark:text-primary-400 shrink-0">
                  {shareCopied ? '✓ Copied' : 'Copy'}
                </button>
              </div>
              <div className="flex gap-2">
                <a
                  href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(`I've volunteered ${profile.hoursContributed} hours! Check out my impact profile:`)}&url=${encodeURIComponent(getShareUrl(shareToken))}`}
                  target="_blank" rel="noopener noreferrer"
                  className="flex-1 py-2 text-center text-xs font-semibold rounded-lg bg-neutral-900 text-white hover:bg-neutral-700 transition-colors"
                >
                  𝕏 / Twitter
                </a>
                <a
                  href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(getShareUrl(shareToken))}`}
                  target="_blank" rel="noopener noreferrer"
                  className="flex-1 py-2 text-center text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors"
                >
                  LinkedIn
                </a>
                <a
                  href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(getShareUrl(shareToken))}`}
                  target="_blank" rel="noopener noreferrer"
                  className="flex-1 py-2 text-center text-xs font-semibold rounded-lg bg-blue-500 text-white hover:bg-blue-600 transition-colors"
                >
                  Facebook
                </a>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Personal info */}
      <div className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl p-5 mb-3 shadow-sm">
        <p className="text-sm font-bold text-neutral-900 dark:text-neutral-100 mb-4">Personal Information</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
          <div>
            <label className="block text-xs font-semibold text-neutral-500 dark:text-neutral-400 mb-1.5">First Name</label>
            <input className={inputCls} value={form.firstName} onChange={e => set('firstName')(e.target.value)} />
          </div>
          <div>
            <label className="block text-xs font-semibold text-neutral-500 dark:text-neutral-400 mb-1.5">Last Name</label>
            <input className={inputCls} value={form.lastName} onChange={e => set('lastName')(e.target.value)} />
          </div>
        </div>
        <div className="mb-3">
          <label className="block text-xs font-semibold text-neutral-500 dark:text-neutral-400 mb-1.5">Phone (optional)</label>
          <input className={inputCls} value={form.phone} onChange={e => set('phone')(e.target.value)} placeholder="(555) 000-0000" />
        </div>
        <div className="mb-4">
          <label className="block text-xs font-semibold text-neutral-500 dark:text-neutral-400 mb-1.5">Email Address</label>
          <input className={`${inputCls} opacity-60 cursor-not-allowed`} type="email" value={profile.email} readOnly />
          <p className="mt-1 text-[11px] text-neutral-400 dark:text-neutral-500">Email cannot be changed here. Contact your organization to update it.</p>
        </div>
        <button onClick={save} disabled={saving} className="w-full py-2.5 bg-primary-600 dark:bg-primary-500 hover:bg-primary-700 dark:hover:bg-primary-600 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors">
          {saving ? 'Saving…' : 'Save Changes'}
        </button>
      </div>

      {/* Emergency Contact */}
      <div className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl p-5 mb-3 shadow-sm">
        <p className="text-sm font-bold text-neutral-900 dark:text-neutral-100 mb-1">Emergency Contact</p>
        <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-4">Who should we contact in case of emergency? Once filled in, these fields cannot be left blank.</p>
        <div className="space-y-3 mb-4">
          <div>
            <label className="block text-xs font-semibold text-neutral-500 dark:text-neutral-400 mb-1.5">Contact Name</label>
            <input className={inputCls} value={form.ecName} onChange={e => setForm(f => ({ ...f, ecName: e.target.value }))} placeholder="Full name" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-neutral-500 dark:text-neutral-400 mb-1.5">Contact Phone</label>
            <input className={inputCls} type="tel" value={form.ecPhone} onChange={e => setForm(f => ({ ...f, ecPhone: e.target.value }))} placeholder="+1 555-0000" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-neutral-500 dark:text-neutral-400 mb-1.5">Relationship</label>
            <input className={inputCls} value={form.ecRelationship} onChange={e => setForm(f => ({ ...f, ecRelationship: e.target.value }))} placeholder="e.g. Spouse, Parent, Friend" />
          </div>
        </div>
        {ecError && <p className="text-xs text-red-500 dark:text-red-400 mb-3">{ecError}</p>}
        <button onClick={save} disabled={saving} className="w-full py-2.5 bg-primary-600 dark:bg-primary-500 hover:bg-primary-700 dark:hover:bg-primary-600 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors">
          {saving ? 'Saving…' : 'Save Emergency Contact'}
        </button>
      </div>

      {/* Availability */}
      <div className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl p-5 mb-3 shadow-sm">
        <p className="text-sm font-bold text-neutral-900 dark:text-neutral-100 mb-1">My Availability</p>
        <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-4">We'll flag shifts outside these preferences — you can still sign up for any shift.</p>
        <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 mb-2">Days</p>
        <div className="flex flex-wrap gap-2 mb-4">
          {AVAIL_DAYS.map(({ key, label }) => {
            const on = availability.days.includes(key);
            return (
              <button key={key} onClick={() => toggleAvail('days', key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  on ? 'bg-primary-600 dark:bg-primary-500 border-primary-600 dark:border-primary-500 text-white'
                     : 'bg-white dark:bg-neutral-900 border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:border-primary-400 dark:hover:border-primary-500'
                }`}
              >{label}</button>
            );
          })}
        </div>
        <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 mb-2">Time of day</p>
        <div className="flex flex-wrap gap-2 mb-4">
          {AVAIL_TIMES.map(({ key, label, sub }) => {
            const on = availability.times.includes(key);
            return (
              <button key={key} onClick={() => toggleAvail('times', key)}
                className={`flex flex-col items-start px-3 py-2 rounded-lg text-xs border transition-colors ${
                  on ? 'bg-primary-600 dark:bg-primary-500 border-primary-600 dark:border-primary-500 text-white'
                     : 'bg-white dark:bg-neutral-900 border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:border-primary-400 dark:hover:border-primary-500'
                }`}
              >
                <span className="font-semibold">{label}</span>
                <span className={`text-[10px] ${on ? 'text-white/70' : 'text-neutral-400 dark:text-neutral-500'}`}>{sub}</span>
              </button>
            );
          })}
        </div>
        <button onClick={saveAvailability} disabled={savingAvail}
          className="w-full py-2.5 bg-primary-600 dark:bg-primary-500 hover:bg-primary-700 dark:hover:bg-primary-600 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors">
          {savingAvail ? 'Saving…' : 'Save Availability'}
        </button>
      </div>

      {/* Change password */}
      <div className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl p-5 shadow-sm">
        <p className="text-sm font-bold text-neutral-900 dark:text-neutral-100 mb-4">Change Password</p>
        {(['current', 'next', 'confirm'] as const).map((k, i) => {
          const labels = ['Current Password', 'New Password', 'Confirm New Password'];
          return (
            <div key={k} className="mb-3">
              <label className="block text-xs font-semibold text-neutral-500 dark:text-neutral-400 mb-1.5">{labels[i]}</label>
              <div className="relative">
                <input
                  type={showPws[k] ? 'text' : 'password'}
                  placeholder="••••••••"
                  value={pwForm[k]}
                  onChange={e => setPw(k)(e.target.value)}
                  className={`${inputCls} pr-10`}
                />
                <button type="button" onClick={() => setShowPws(s => ({ ...s, [k]: !s[k] }))} className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300">
                  <EyeIcon open={showPws[k]} />
                </button>
              </div>
            </div>
          );
        })}
        <button onClick={changePw} disabled={savingPw} className="w-full py-2.5 border border-neutral-300 dark:border-neutral-600 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-700 disabled:opacity-60 text-sm font-semibold rounded-lg transition-colors mt-1">
          {savingPw ? 'Updating…' : 'Update Password'}
        </button>
      </div>
    </div>
  );
}

// ─── Waivers Tab ──────────────────────────────────────────────────────────────

function SignaturePad({ onChange }: { onChange: (dataUrl: string) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing   = useRef(false);

  const getPos = (e: MouseEvent | TouchEvent, canvas: HTMLCanvasElement) => {
    const rect = canvas.getBoundingClientRect();
    if ('touches' in e) {
      return { x: e.touches[0].clientX - rect.left, y: e.touches[0].clientY - rect.top };
    }
    return { x: (e as MouseEvent).clientX - rect.left, y: (e as MouseEvent).clientY - rect.top };
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const start = (e: MouseEvent | TouchEvent) => {
      e.preventDefault();
      drawing.current = true;
      const { x, y } = getPos(e, canvas);
      ctx.beginPath();
      ctx.moveTo(x, y);
    };
    const move = (e: MouseEvent | TouchEvent) => {
      if (!drawing.current) return;
      e.preventDefault();
      const { x, y } = getPos(e, canvas);
      ctx.lineTo(x, y);
      ctx.stroke();
    };
    const end = () => {
      if (!drawing.current) return;
      drawing.current = false;
      onChange(canvas.toDataURL('image/png'));
    };

    canvas.addEventListener('mousedown', start);
    canvas.addEventListener('mousemove', move);
    canvas.addEventListener('mouseup', end);
    canvas.addEventListener('touchstart', start, { passive: false });
    canvas.addEventListener('touchmove', move, { passive: false });
    canvas.addEventListener('touchend', end);
    return () => {
      canvas.removeEventListener('mousedown', start);
      canvas.removeEventListener('mousemove', move);
      canvas.removeEventListener('mouseup', end);
      canvas.removeEventListener('touchstart', start);
      canvas.removeEventListener('touchmove', move);
      canvas.removeEventListener('touchend', end);
    };
  }, [onChange]);

  const clear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.getContext('2d')!.clearRect(0, 0, canvas.width, canvas.height);
    onChange('');
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <p className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Draw your signature below</p>
        <button type="button" onClick={clear} className="text-xs text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 underline">Clear</button>
      </div>
      <canvas
        ref={canvasRef}
        width={480}
        height={120}
        className="w-full h-28 border border-neutral-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 cursor-crosshair touch-none"
      />
    </div>
  );
}

// ─── Surveys Tab ──────────────────────────────────────────────────────────────

interface PortalSurvey {
  id: string;
  title: string;
  description: string;
  questions: { id: string; type: 'rating' | 'text' | 'yes_no' | 'choice'; question: string; options?: string[]; required: boolean }[];
  createdAt: string;
}

function SurveysTab({ showToast }: { showToast: (msg: string) => void }) {
  const [surveys, setSurveys] = useState<PortalSurvey[]>([]);
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState<PortalSurvey | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState<Set<string>>(new Set());

  useEffect(() => {
    portalApi.get<PortalSurvey[]>('/portal/surveys')
      .then(data => setSurveys(Array.isArray(data) ? data : []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const openSurvey = (sv: PortalSurvey) => {
    setActive(sv);
    setAnswers({});
  };

  const submit = async () => {
    if (!active) return;
    const missing = active.questions.filter(q => q.required && !answers[q.id]?.trim());
    if (missing.length) { showToast('Please answer all required questions.'); return; }
    setSubmitting(true);
    try {
      await portalApi.post(`/portal/surveys/${active.id}/respond`, { answers });
      setSubmitted(s => new Set(Array.from(s).concat(active.id)));
      setSurveys(sv => sv.filter(s => s.id !== active.id));
      setActive(null);
      showToast('✅ Response submitted — thank you!');
    } catch {
      showToast('❌ Failed to submit. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const inputCls = 'w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 rounded-lg focus:ring-2 focus:ring-primary-500 outline-none';

  if (active) {
    return (
      <div>
        <button onClick={() => setActive(null)} className="flex items-center gap-1.5 text-sm text-neutral-500 dark:text-neutral-400 mb-4 hover:text-neutral-700 dark:hover:text-neutral-200">
          ← Back
        </button>
        <div className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-2xl p-5 mb-4 shadow-sm">
          <h2 className="text-lg font-bold text-neutral-900 dark:text-neutral-100 mb-1">{active.title}</h2>
          {active.description && <p className="text-sm text-neutral-500 dark:text-neutral-400">{active.description}</p>}
        </div>
        <div className="space-y-4 mb-6">
          {active.questions.map((q, i) => (
            <div key={q.id} className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl p-4 shadow-sm">
              <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 mb-3">
                {i + 1}. {q.question}
                {q.required && <span className="text-danger-500 ml-1">*</span>}
              </p>
              {q.type === 'rating' && (
                <div className="flex gap-2">
                  {[1, 2, 3, 4, 5].map(n => (
                    <button
                      key={n}
                      onClick={() => setAnswers(a => ({ ...a, [q.id]: String(n) }))}
                      className={`flex-1 py-2.5 rounded-lg text-sm font-bold border-2 transition-colors ${answers[q.id] === String(n) ? 'bg-amber-400 border-amber-400 text-white' : 'border-neutral-200 dark:border-neutral-600 text-neutral-500 dark:text-neutral-400 hover:border-amber-300'}`}
                    >
                      {n} ★
                    </button>
                  ))}
                </div>
              )}
              {q.type === 'yes_no' && (
                <div className="flex gap-3">
                  {['yes', 'no'].map(v => (
                    <button
                      key={v}
                      onClick={() => setAnswers(a => ({ ...a, [q.id]: v }))}
                      className={`flex-1 py-2.5 rounded-lg text-sm font-bold border-2 capitalize transition-colors ${answers[q.id] === v ? 'bg-primary-600 border-primary-600 text-white' : 'border-neutral-200 dark:border-neutral-600 text-neutral-600 dark:text-neutral-300 hover:border-primary-400'}`}
                    >
                      {v === 'yes' ? 'Yes' : 'No'}
                    </button>
                  ))}
                </div>
              )}
              {q.type === 'choice' && (
                <div className="space-y-2">
                  {(q.options ?? []).map(opt => (
                    <button
                      key={opt}
                      onClick={() => setAnswers(a => ({ ...a, [q.id]: opt }))}
                      className={`w-full text-left px-4 py-2.5 rounded-lg text-sm border-2 transition-colors ${answers[q.id] === opt ? 'bg-primary-50 dark:bg-primary-900/30 border-primary-500 text-primary-700 dark:text-primary-300 font-semibold' : 'border-neutral-200 dark:border-neutral-600 text-neutral-700 dark:text-neutral-300 hover:border-primary-300'}`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              )}
              {q.type === 'text' && (
                <textarea
                  className={`${inputCls} resize-none`}
                  rows={3}
                  value={answers[q.id] ?? ''}
                  onChange={e => setAnswers(a => ({ ...a, [q.id]: e.target.value }))}
                  placeholder="Your answer…"
                />
              )}
            </div>
          ))}
        </div>
        <button
          onClick={submit}
          disabled={submitting}
          className="w-full py-3 bg-primary-600 dark:bg-primary-500 hover:bg-primary-700 dark:hover:bg-primary-600 disabled:opacity-60 text-white text-sm font-bold rounded-xl transition-colors"
        >
          {submitting ? 'Submitting…' : 'Submit Response'}
        </button>
      </div>
    );
  }

  return (
    <div>
      <p className="text-lg font-bold text-neutral-900 dark:text-neutral-100 mb-1">Surveys</p>
      <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-4">Share your feedback with the organization.</p>
      {loading ? (
        <p className="text-center py-10 text-neutral-400">Loading…</p>
      ) : surveys.length === 0 ? (
        <div className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-2xl p-10 text-center shadow-sm">
          <p className="text-3xl mb-3">📝</p>
          <p className="font-semibold text-neutral-900 dark:text-neutral-100 mb-1">All caught up!</p>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">No pending surveys right now.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {surveys.map(sv => (
            <button
              key={sv.id}
              onClick={() => openSurvey(sv)}
              className="w-full text-left bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl p-4 shadow-sm hover:border-primary-400 dark:hover:border-primary-500 transition-colors"
            >
              <p className="font-semibold text-neutral-900 dark:text-neutral-100 mb-0.5">{sv.title}</p>
              {sv.description && <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-2 line-clamp-2">{sv.description}</p>}
              <p className="text-xs text-primary-600 dark:text-primary-400 font-medium">{sv.questions.length} question{sv.questions.length !== 1 ? 's' : ''} → Tap to respond</p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function WaiversTab({ waivers, onSigned, showToast }: { waivers: PortalWaiver[]; onSigned: (id: string) => void; showToast: (msg: string) => void }) {
  const [expanded, setExpanded]   = useState<string | null>(null);
  const [signing, setSigning]     = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<Record<string, boolean>>({});
  const [signatures, setSignatures] = useState<Record<string, string>>({});
  const [signDates, setSignDates]   = useState<Record<string, string>>({});

  const pending  = waivers.filter(w => !w.signed);
  const signed   = waivers.filter(w => w.signed);

  const canSign = (w: PortalWaiver) => {
    if (!confirmed[w.id]) return false;
    if (w.requireSignature && !signatures[w.id]) return false;
    if (w.requireDate && !signDates[w.id]) return false;
    return true;
  };

  const handleSign = async (waiver: PortalWaiver) => {
    if (!canSign(waiver)) return;
    setSigning(waiver.id);
    try {
      await portalApi.post('/portal/waivers/sign', {
        templateId: waiver.id,
        signatureData: signatures[waiver.id] ?? '',
        signedDate: signDates[waiver.id] ?? '',
      });
      onSigned(waiver.id);
      setExpanded(null);
      setConfirmed(prev => ({ ...prev, [waiver.id]: false }));
      showToast('Waiver signed successfully');
    } catch (err) {
      showToast((err as Error).message || 'Failed to sign waiver');
    } finally {
      setSigning(null);
    }
  };

  if (waivers.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <span className="text-4xl mb-4">📋</span>
        <p className="text-base font-semibold text-neutral-700 dark:text-neutral-300">No waivers</p>
        <p className="text-sm text-neutral-400 dark:text-neutral-500 mt-1">Your organization has no waivers at this time.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-xl font-bold text-neutral-900 dark:text-neutral-100">Waivers</p>

      {pending.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide mb-2">Pending Signature</p>
          <div className="space-y-3">
            {pending.map(w => (
              <div key={w.id} className="bg-white dark:bg-neutral-800 border border-amber-200 dark:border-amber-800 rounded-xl shadow-sm overflow-hidden">
                <button
                  className="w-full flex items-center gap-3 px-4 py-3.5 text-left"
                  onClick={() => setExpanded(expanded === w.id ? null : w.id)}
                >
                  <span className="text-lg">📄</span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 truncate">{w.name}</p>
                    <p className="text-xs text-amber-600 dark:text-amber-400 mt-0.5">
                      {w.isRequired ? 'Required — signature needed' : 'Optional waiver'}
                    </p>
                  </div>
                  <svg className={`w-4 h-4 text-neutral-400 transition-transform shrink-0 ${expanded === w.id ? 'rotate-180' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9" /></svg>
                </button>
                {expanded === w.id && (
                  <div className="px-4 pb-4 border-t border-neutral-100 dark:border-neutral-700">
                    <div className="mt-3 bg-neutral-50 dark:bg-neutral-900 rounded-lg p-3 max-h-64 overflow-y-auto">
                      <pre className="text-xs text-neutral-700 dark:text-neutral-300 whitespace-pre-wrap font-sans leading-relaxed">{w.content}</pre>
                    </div>
                    {w.requireSignature && (
                      <div className="mt-4">
                        <SignaturePad onChange={dataUrl => setSignatures(prev => ({ ...prev, [w.id]: dataUrl }))} />
                      </div>
                    )}
                    {w.requireDate && (
                      <div className="mt-3">
                        <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">Date signed</label>
                        <input
                          type="date"
                          value={signDates[w.id] ?? ''}
                          onChange={e => setSignDates(prev => ({ ...prev, [w.id]: e.target.value }))}
                          className="w-full bg-neutral-50 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-600 rounded-lg px-3 py-2 text-sm text-neutral-800 dark:text-neutral-200 outline-none focus:ring-2 focus:ring-primary-500"
                        />
                      </div>
                    )}
                    <label className="flex items-start gap-2.5 mt-4 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={!!confirmed[w.id]}
                        onChange={e => setConfirmed(prev => ({ ...prev, [w.id]: e.target.checked }))}
                        className="mt-0.5 w-4 h-4 rounded border-neutral-300 dark:border-neutral-600 accent-primary-600"
                      />
                      <span className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
                        I have read and agree to this waiver. I understand this constitutes a legally binding digital signature.
                      </span>
                    </label>
                    <button
                      onClick={() => handleSign(w)}
                      disabled={!canSign(w) || signing === w.id}
                      className="mt-3 w-full py-2.5 bg-primary-600 hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-lg transition-colors"
                    >
                      {signing === w.id ? 'Signing…' : 'Sign Waiver'}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {signed.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide mb-2 mt-4">Signed</p>
          <div className="space-y-2">
            {signed.map(w => (
              <div key={w.id} className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl px-4 py-3.5 flex items-center gap-3">
                <span className="text-lg">✅</span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 truncate">{w.name}</p>
                  {w.signedAt && (
                    <p className="text-xs text-neutral-400 dark:text-neutral-500 mt-0.5">
                      Signed {new Date(w.signedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                      {w.signedVersion !== w.version && (
                        <span className="ml-1.5 text-amber-500">(new version available)</span>
                      )}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Dashboard Shell ──────────────────────────────────────────────────────────

function Dashboard({ profile: initialProfile, onLogout, portalColors, portalName, showPoweredBy, publicProfilesEnabled }: { profile: VolunteerProfile; onLogout: () => void; portalColors: PortalColors; portalName: string; showPoweredBy: boolean; publicProfilesEnabled: boolean }) {
  const [tab, setTab]         = useState<Tab>('home');
  const [profile, setProfile] = useState(initialProfile);
  const [events, setEvents]   = useState<PortalEvent[]>([]);
  const [signups, setSignups] = useState<PortalSignup[]>([]);
  const [courses, setCourses] = useState<PortalCourse[]>([]);
  const [waivers, setWaivers] = useState<PortalWaiver[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast]     = useState<string | null>(null);

  // ── Chat state ──────────────────────────────────────────────────────────────
  const [chatEnabled,  setChatEnabled]  = useState(false);
  const [chatRoomId,   setChatRoomId]   = useState<string | undefined>();
  const [chatArchived, setChatArchived] = useState(false);
  const [chatToken,    setChatToken]    = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  };

  // Load events, signups, training, and waivers on mount
  useEffect(() => {
    let cancelled = false;
    Promise.allSettled([
      portalApi.get<PortalEvent[]>('/portal/events'),
      portalApi.get<PortalSignup[]>('/portal/my-signups'),
      portalApi.get<PortalCourse[]>('/portal/training'),
      portalApi.get<PortalWaiver[]>('/portal/waivers'),
    ]).then(([evResult, signupResult, trainingResult, waiverResult]) => {
      if (cancelled) return;
      if (evResult.status === 'fulfilled') setEvents(evResult.value ?? []);
      if (signupResult.status === 'fulfilled') setSignups(signupResult.value ?? []);
      if (trainingResult.status === 'fulfilled') setCourses(trainingResult.value ?? []);
      if (waiverResult.status === 'fulfilled') setWaivers(waiverResult.value ?? []);
    }).finally(() => { if (!cancelled) setLoading(false); });

    // Fetch a short-lived chat token for WebSocket auth.
    portalApi.get<{ token: string }>('/portal/chat/token')
      .then((data) => { if (!cancelled) setChatToken(data.token); })
      .catch(() => { if (!cancelled) setChatToken(null); });

    // Load org chat room (non-blocking — chat is optional)
    portalApi.get<{ room: { id: string; is_active: boolean } }>('/portal/chat/org')
      .then(r => {
        if (cancelled) return;
        setChatEnabled(true);
        setChatRoomId(r?.room?.id);
        setChatArchived(r?.room?.is_active === false);
      })
      .catch(() => { if (!cancelled) setChatEnabled(false); });

    return () => { cancelled = true; };
  }, []);

  const handleSignup = useCallback(async (eventId: string, shiftId?: string) => {
    const result = await portalApi.post<{ id: string; status: string; waitlistPosition: number | null }>(
      '/portal/signup', { eventId, shiftId }
    );
    // Immediately add to My Events using data from the POST response (correct status/waitlist)
    const ev = events.find(e => e.id === eventId);
    if (ev) {
      setSignups(prev => {
        if (prev.some(s => s.event_id === eventId && s.shift_id === (shiftId ?? null))) return prev;
        return [...prev, {
          id: result?.id ?? crypto.randomUUID(),
          event_id: eventId,
          shift_id: shiftId ?? null,
          status: result?.status ?? 'APPROVED',
          waitlist_position: result?.waitlistPosition ?? null,
          title: ev.title,
          start_date: ev.startDate,
          end_date: ev.endDate,
          location: ev.location,
          category: ev.category,
          description: ev.description,
        }];
      });
    }
    // Background re-fetch to reconcile (e.g. if someone else cancelled and we moved up the waitlist)
    portalApi.get<PortalSignup[]>('/portal/my-signups')
      .then(fresh => { if (fresh && fresh.length > 0) setSignups(fresh); })
      .catch(() => {});
    // Update the event card's participant / shift count
    setEvents(prev => prev.map(e => {
      if (e.id !== eventId) return e;
      if (shiftId) {
        return { ...e, shifts: e.shifts.map(s => s.id === shiftId ? { ...s, signedUp: s.signedUp + 1 } : s) };
      }
      return { ...e, participantCount: e.participantCount + 1 };
    }));
  }, [events]);

  const handleCancel = useCallback(async (eventId: string, shiftId?: string) => {
    const qs = shiftId ? `?shiftId=${encodeURIComponent(shiftId)}` : '';
    await portalApi.delete(`/portal/signup/${eventId}${qs}`);
    setSignups(prev => prev.filter(s => !(s.event_id === eventId && (shiftId ? s.shift_id === shiftId : !s.shift_id))));
    setEvents(prev => prev.map(e => {
      if (e.id !== eventId) return e;
      if (shiftId) {
        return { ...e, shifts: e.shifts.map(s => s.id === shiftId ? { ...s, signedUp: Math.max(0, s.signedUp - 1) } : s) };
      }
      return { ...e, participantCount: Math.max(0, e.participantCount - 1) };
    }));
  }, []);

  const handleSectionComplete = useCallback(async (courseId: string, sectionId: string) => {
    await portalApi.post('/portal/training/progress', { courseId, sectionId });
    setCourses(prev => prev.map(c => {
      if (c.id !== courseId) return c;
      if (c.completedSections.includes(sectionId)) return c;
      return { ...c, completedSections: [...c.completedSections, sectionId] };
    }));
  }, []);

  const handleCourseComplete = useCallback(async (courseId: string) => {
    await portalApi.post('/portal/training/complete', { courseId });
    setCourses(prev => prev.map(c => c.id === courseId ? { ...c, completed: true } : c));
  }, []);

  const handleWaiverSigned = useCallback((templateId: string) => {
    setWaivers(prev => prev.map(w => w.id === templateId ? { ...w, signed: true, signedAt: new Date().toISOString(), signedVersion: w.version } : w));
  }, []);

  const upcomingSignupCount = signups.filter(s => isUpcoming(s.start_date)).length;
  const trainingCount = courses.filter(c => !c.completed).length;
  const pendingWaiverCount = waivers.filter(w => !w.signed && w.isRequired).length;

  if (loading) return (
    <div className="min-h-screen flex flex-col" style={{ backgroundColor: portalColors.bg }}>
      <div className="h-14 sticky top-0 z-50" style={{ backgroundColor: portalColors.header }} />
      <div className="flex-1 flex items-center justify-center">
        <div className="text-center text-neutral-400 dark:text-neutral-500">
          <div className="w-8 h-8 border-2 border-primary-400 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm">Loading your portal…</p>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col" style={{ backgroundColor: portalColors.bg }}>
      <TopBar profile={profile} onLogout={onLogout} portalColors={portalColors} portalName={portalName} />

      {/* Chat tab gets full-height treatment — no side padding or max-width */}
      {tab === 'chat' ? (
        <div className="flex-1 min-h-0 flex flex-col pb-16">
          {chatToken && chatRoomId ? (
            <ChatWindow
              roomId={chatRoomId}
              token={chatToken}
              roomName="Community Chat"
              isArchived={chatArchived}
              className="flex-1 min-h-0 rounded-none border-x-0 border-b-0"
            />
          ) : (
            <div className="flex-1 flex items-center justify-center text-sm text-neutral-400 dark:text-neutral-500">
              {chatEnabled && !chatRoomId ? 'Loading chat…' : 'Chat is not enabled for your organization.'}
            </div>
          )}
        </div>
      ) : (
        <div className="flex-1 px-5 py-6 pb-24 max-w-2xl mx-auto w-full">
          {tab === 'home'     && <HomeTab profile={profile} signups={signups} events={events} setTab={setTab} portalColors={portalColors} portalName={portalName} />}
          {tab === 'events'   && <EventsTab events={events} signups={signups} onSignup={handleSignup} onCancel={handleCancel} showToast={showToast} availability={profile?.availability} />}
          {tab === 'myevents' && <MyEventsTab signups={signups} onCancel={handleCancel} showToast={showToast} portalColors={portalColors} chatToken={chatToken} />}
          {tab === 'training' && <TrainingTab courses={courses} onSectionComplete={handleSectionComplete} onCourseComplete={handleCourseComplete} showToast={showToast} />}
          {tab === 'waivers'  && <WaiversTab waivers={waivers} onSigned={handleWaiverSigned} showToast={showToast} />}
          {tab === 'surveys'  && <SurveysTab showToast={showToast} />}
          {tab === 'profile'  && <ProfileTab profile={profile} onProfileUpdate={setProfile} showToast={showToast} publicProfilesEnabled={publicProfilesEnabled} />}
        </div>
      )}

      <BottomNav tab={tab} setTab={setTab} myCount={upcomingSignupCount} trainingCount={trainingCount} waiverCount={pendingWaiverCount} chatEnabled={chatEnabled} />
      {showPoweredBy && (
        <div className="pb-20 pt-2 text-center text-[11px] text-neutral-400 dark:text-neutral-600">
          Powered by <span className="font-semibold">VolunteerFlow</span>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 bg-neutral-900 dark:bg-neutral-700 text-white text-sm font-medium px-5 py-3 rounded-xl shadow-xl whitespace-nowrap z-[200]">
          {toast}
        </div>
      )}
    </div>
  );
}

// ─── Root ─────────────────────────────────────────────────────────────────────

export default function VolunteerPortal() {
  const [profile, setProfile] = useState<VolunteerProfile | null>(null);
  const [portalColors, setPortalColors] = useState<PortalColors>(DEFAULT_COLORS);
  const [portalName, setPortalName] = useState('');
  const [showPoweredBy, setShowPoweredBy] = useState(true);
  const [publicProfilesEnabled, setPublicProfilesEnabled] = useState(false);
  const [customHtml, setCustomHtml] = useState<string | null>(null);
  const [pendingMilestones, setPendingMilestones] = useState<PendingMilestone[]>([]);
  const milestoneChecked = useRef(false);

  // Fetch pending milestones once per session after login
  useEffect(() => {
    if (!profile?.id || milestoneChecked.current) return;
    milestoneChecked.current = true;
    portalApi.get<PendingMilestone[]>('/portal/pending-milestones')
      .then(data => { if (Array.isArray(data) && data.length) setPendingMilestones(data); })
      .catch(() => {});
  }, [profile?.id]);

  const handleMilestoneAck = () => {
    portalApi.post('/portal/milestones/ack', {}).catch(() => {});
    setPendingMilestones([]);
  };

  // Load org portal theme and branding (public endpoint — no auth needed)
  useEffect(() => {
    const previewThemeId = typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('theme')
      : null;

    if (previewThemeId) {
      // Preview mode: apply theme directly from catalog without saving
      fetch(`${BASE_URL}/portal/themes`, { credentials: 'include' })
        .then(r => r.json())
        .then((themes: unknown) => {
          const theme = (themes as Array<{ id: string; colors: PortalColors }>)
            .find(t => t.id === previewThemeId);
          if (theme?.colors?.header) {
            setPortalColors(theme.colors);
            applyPrimaryPalette(theme.colors.accent);
          }
        })
        .catch(() => {});
    } else {
      fetch(`${BASE_URL}/portal/settings/volunteer`, { cache: 'no-store', credentials: 'include' })
        .then(r => r.json())
        .then(async (settings: { themeId?: string; themeColors?: PortalColors; portalName?: string; showPoweredBy?: boolean; useCustom?: boolean; customHtml?: string; publicProfilesEnabled?: boolean }) => {
          const name = settings.portalName || '';
          if (name) setPortalName(name);
          setShowPoweredBy(settings.showPoweredBy !== false);
          setPublicProfilesEnabled(settings.publicProfilesEnabled === true);

          // Custom HTML mode — substitute template variables and render as a standalone page
          if (settings.useCustom && settings.customHtml) {
            const html = settings.customHtml
              .replace(/\{\{org_name\}\}/g, name || 'Volunteer Portal')
              .replace(/\{\{hero_heading\}\}/g, 'Make a Difference Today')
              .replace(/\{\{hero_subtext\}\}/g, 'Browse open volunteer opportunities and sign up in minutes.')
              .replace(/\{\{event_count\}\}/g, '')
              .replace(/\{\{portal_url\}\}/g, typeof window !== 'undefined' ? window.location.href : '');
            setCustomHtml(html);
            return;
          }

          if (settings.themeColors?.header) {
            // Fast path: colors already embedded in settings response
            setPortalColors(settings.themeColors);
            applyPrimaryPalette(settings.themeColors.accent);
          } else if (settings.themeId && settings.themeId !== 'default') {
            // Fallback: themeColors not embedded — look up by themeId from catalog
            const themes = await fetch(`${BASE_URL}/portal/themes`, { cache: 'no-store', credentials: 'include' }).then(r => r.json()).catch(() => []);
            const theme = Array.isArray(themes) && themes.find((t: { id: string }) => t.id === settings.themeId);
            if (theme?.colors?.header) {
              setPortalColors(theme.colors as PortalColors);
              applyPrimaryPalette((theme.colors as PortalColors).accent);
            }
          }
        })
        .catch((err) => { console.error('[VF Portal] settings fetch failed:', err); });
    }
  }, []);

  // Listen for theme preview messages from the Portal Designer iframe parent
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type !== 'PREVIEW_THEME') return;
      const colors = event.data.colors as PortalColors;
      if (colors?.header) {
        setPortalColors(colors);
        applyPrimaryPalette(colors.accent);
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  const handleLogin = (p: VolunteerProfile) => {
    try { localStorage.setItem('vf_portal_authed', '1'); } catch { /* private mode */ }
    setProfile(p);
  };

  // Restore session on mount — only when a prior session was established locally,
  // so first-time visitors don't trigger a 401 in DevTools.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let authed = false;
    try { authed = !!localStorage.getItem('vf_portal_authed'); } catch { authed = false; }
    if (!authed) return;
    portalApi.get<VolunteerProfile>('/portal/profile')
      .then(setProfile)
      .catch(() => {
        try { localStorage.removeItem('vf_portal_authed'); } catch { /* ignore */ }
      });
  }, []);

  const handleLogout = () => {
    portalApi.post('/portal/logout', {}).catch(() => {});
    try { localStorage.removeItem('vf_portal_authed'); } catch { /* ignore */ }
    setProfile(null);
  };

  const themeCSS = `
    .vf-portal .bg-white,
    .vf-portal [class~="dark:bg-neutral-800"] { background-color: ${portalColors.card} !important; }
    .vf-portal .bg-neutral-50,
    .vf-portal [class~="dark:bg-neutral-900"] { background-color: ${portalColors.bg} !important; }
    .vf-portal .bg-neutral-100,
    .vf-portal [class~="dark:bg-neutral-700"] { background-color: ${portalColors.card} !important; filter: brightness(0.92); }
    .vf-portal .border-neutral-200,
    .vf-portal [class~="dark:border-neutral-700"],
    .vf-portal .border-neutral-100,
    .vf-portal [class~="dark:border-neutral-800"] { border-color: ${portalColors.border} !important; }
    .vf-portal .text-neutral-900,
    .vf-portal [class~="dark:text-neutral-100"],
    .vf-portal .text-neutral-800,
    .vf-portal [class~="dark:text-neutral-200"] { color: ${portalColors.text} !important; }
    .vf-portal .text-neutral-700,
    .vf-portal [class~="dark:text-neutral-300"] { color: ${portalColors.text} !important; opacity: 0.85; }
    .vf-portal .text-neutral-600,
    .vf-portal [class~="dark:text-neutral-400"],
    .vf-portal .text-neutral-500,
    .vf-portal [class~="dark:text-neutral-500"],
    .vf-portal .text-neutral-400,
    .vf-portal [class~="dark:text-neutral-600"] { color: ${portalColors.subtext} !important; }
    .vf-portal .bg-white.fixed,
    .vf-portal .fixed.bg-white,
    .vf-portal [class~="dark:bg-neutral-900"].fixed,
    .vf-portal .fixed[class~="dark:bg-neutral-900"] { background-color: ${portalColors.card} !important; }
  `;

  // Custom HTML mode: render as a full-screen iframe so the complete HTML document is isolated
  if (customHtml) {
    return (
      <iframe
        srcDoc={customHtml}
        sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
        style={{ position: 'fixed', inset: 0, width: '100%', height: '100%', border: 'none' }}
        title="Volunteer Portal"
      />
    );
  }

  return (
    <>
      <Head>
        <title>{portalName ? `${portalName} — Volunteer Portal` : 'Volunteer Portal — VolunteerFlow'}</title>
      </Head>
      {/* Render theme CSS directly in component body so React updates it reliably on state change */}
      <style dangerouslySetInnerHTML={{ __html: themeCSS }} />
      <div className="vf-portal">
        {profile
          ? <Dashboard profile={profile} onLogout={handleLogout} portalColors={portalColors} portalName={portalName} showPoweredBy={showPoweredBy} publicProfilesEnabled={publicProfilesEnabled} />
          : <LoginPage onLogin={handleLogin} portalColors={portalColors} portalName={portalName} />
        }
      </div>
      {pendingMilestones.length > 0 && (
        <MilestonePopup milestones={pendingMilestones} onClose={handleMilestoneAck} />
      )}
    </>
  );
}
