import { useState, useEffect, useMemo, memo } from 'react';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import dynamic from 'next/dynamic';
import useSWR from 'swr';
import { api } from '@/lib/api';
import { usePlan } from '@/context/usePlan';
import type { GetServerSideProps } from 'next';
import Head from 'next/head';
import Link from 'next/link';
import Layout from '@/components/Layout';
import Card from '@/components/Card';
import {
  Users,
  Calendar,
  FileText,
  TrendingUp,
  TrendingDown,
  Clock,
  CheckCircle,
  XCircle,
  AlertCircle,
  MapPin,
  UserPlus,
  CalendarPlus,
  ShieldCheck,
  MessageSquare,
  QrCode,
} from 'lucide-react';

const TrendsAreaChart    = dynamic(() => import('@/components/charts/TrendsAreaChart'),    { ssr: false, loading: () => <div className="h-[220px] bg-neutral-100 dark:bg-neutral-700 rounded-xl animate-pulse" /> });
const SparklineChart     = dynamic(() => import('@/components/charts/SparklineChart'),     { ssr: false, loading: () => <div className="h-[48px] bg-neutral-100 dark:bg-neutral-700 rounded animate-pulse" /> });
const ApplicationPieChart = dynamic(() => import('@/components/charts/ApplicationPieChart'), { ssr: false, loading: () => <div className="h-[300px] flex items-center justify-center"><div className="w-40 h-40 rounded-full bg-neutral-100 dark:bg-neutral-700 animate-pulse" /></div> });

import OnboardingChecklist from '@/components/OnboardingChecklist';
const FeedbackRequestModal = dynamic(() => import('@/components/FeedbackRequestModal'), { ssr: false });

// ── Types ────────────────────────────────────────────────────────────────────

interface ApiStats {
  totalVolunteers: number;
  activeVolunteers: number;
  totalHours: number;
  totalEvents: number;
  upcomingEvents: number;
  totalApplications: number;
  pendingApplications: number;
  approvedApplications: number;
  rejectedApplications: number;
  eventsByCategory: { category: string; count: number }[];
}

interface DashEvent {
  id: string;
  title: string;
  startDate: string;
  location: string;
  participantCount: number;
  spotsAvailable: number;
}

interface DashApplication {
  id: string;
  volunteer?: { firstName: string; lastName: string };
  volunteerId: string;
  event?: { title: string };
  eventId: string;
  status: string;
  createdAt: string;
}

interface DashVolunteer {
  id: string;
  firstName: string;
  lastName: string;
  hoursContributed: number;
  status: string;
}

interface TrendsData {
  months: { month: string; newVolunteers: number; hours: number; signups: number }[];
  retentionRate: number;
  active: number;
  total: number;
  hasData: boolean;
  engagementScore: number;
  engagementTrend: number;
}

type TrendDir = 'up' | 'down' | null;

// ── Helpers ──────────────────────────────────────────────────────────────────

const fmtNum = (n: number) => (Number.isFinite(n) ? n : 0).toLocaleString();
const capitalize = (s: string) =>
  s.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

function timeAgo(date: Date): string {
  const mins = Math.floor((Date.now() - date.getTime()) / 60_000);
  if (mins < 1)  return 'just now';
  if (mins < 60) return mins === 1 ? '1 min ago' : `${mins} mins ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return hrs === 1 ? '1 hour ago' : `${hrs} hours ago`;
  const days = Math.floor(hrs / 24);
  return days === 1 ? '1 day ago' : `${days} days ago`;
}

function getStatusStyles(status: string) {
  switch (status.toLowerCase()) {
    case 'pending':  return { bg: 'bg-warning-100 dark:bg-warning-900/30',  text: 'text-warning-700 dark:text-warning-400',  icon: Clock };
    case 'approved': return { bg: 'bg-success-100 dark:bg-success-900/30',  text: 'text-success-700 dark:text-success-400',  icon: CheckCircle };
    case 'rejected': return { bg: 'bg-danger-100 dark:bg-danger-900/30',    text: 'text-danger-700 dark:text-danger-400',    icon: XCircle };
    default:         return { bg: 'bg-neutral-100 dark:bg-neutral-700',      text: 'text-neutral-700 dark:text-neutral-300', icon: AlertCircle };
  }
}

function SkeletonBlock({ h }: { h: string }) {
  return <div className={`${h} bg-neutral-100 dark:bg-neutral-700 rounded-xl animate-pulse`} />;
}

// ── Page ─────────────────────────────────────────────────────────────────────

const QUICK_ACTIONS = [
  { label: 'Add Volunteer',        href: '/people',       icon: UserPlus,      color: 'bg-primary-50 dark:bg-primary-900/20 text-primary-600 dark:text-primary-400' },
  { label: 'Create Event',         href: '/events',       icon: CalendarPlus,  color: 'bg-success-50 dark:bg-success-900/20 text-success-600 dark:text-success-400' },
  { label: 'Review Applications',  href: '/applications?status=PENDING', icon: FileText,      color: 'bg-warning-50 dark:bg-warning-900/20 text-warning-600 dark:text-warning-400' },
  { label: 'Vetting Queue',        href: '/vetting',      icon: ShieldCheck,   color: 'bg-danger-50 dark:bg-danger-900/20 text-danger-600 dark:text-danger-400' },
  { label: 'Send Message',         href: '/messages',     icon: MessageSquare, color: 'bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-400' },
  { label: 'Generate QR Code',     href: '/qr',           icon: QrCode,        color: 'bg-neutral-100 dark:bg-neutral-700/50 text-neutral-600 dark:text-neutral-300' },
];

// Defined outside Dashboard so the array reference is stable across renders
const BAR_COLORS = [
  '#2563eb', '#16a34a', '#d97706', '#7c3aed', '#0891b2',
  '#db2777', '#dc2626', '#059669', '#ea580c', '#6d28d9',
  '#0284c7', '#be185d',
];

// Static skeleton heights — defined outside component to avoid re-creating on every render
const TREND_SKELETON_HEIGHTS = [40, 65, 50, 80, 55, 70, 45, 85, 60, 75, 50, 90] as const;

// ── Memoized list-item subcomponents ─────────────────────────────────────────
// These are extracted so trendTab / other parent state changes don't re-render
// every item in the Upcoming Events, Applications, and Volunteers lists.

const EventCard = memo(function EventCard({ event }: { event: DashEvent }) {
  return (
    <div className="p-4 bg-neutral-50 dark:bg-neutral-700/50 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors">
      <h3 className="font-medium text-neutral-900 dark:text-neutral-100 mb-2 truncate">{event.title}</h3>
      <div className="space-y-1.5 text-sm">
        {event.startDate && (
          <div className="flex items-center text-neutral-500 dark:text-neutral-400 gap-1.5">
            <Calendar className="w-3.5 h-3.5 shrink-0" />
            {new Date(event.startDate.includes('T') ? event.startDate : `${event.startDate}T00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
          </div>
        )}
        {event.location && (
          <div className="flex items-center text-neutral-500 dark:text-neutral-400 gap-1.5">
            <MapPin className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{event.location}</span>
          </div>
        )}
        <div className="flex items-center justify-between pt-1">
          <span className="text-neutral-500 dark:text-neutral-400 text-xs">
            {event.spotsAvailable > 0
              ? `${event.participantCount}/${event.spotsAvailable} spots`
              : `${event.participantCount} registered`}
          </span>
          {event.spotsAvailable > 0 && (
            <div className="w-20 bg-neutral-200 dark:bg-neutral-600 rounded-full h-1.5">
              <div
                className="bg-primary-500 h-1.5 rounded-full"
                style={{ width: `${Math.min(100, (event.participantCount / event.spotsAvailable) * 100)}%` }}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
});

const ApplicationCard = memo(function ApplicationCard({ app }: { app: DashApplication }) {
  const statusStyle = getStatusStyles(app.status);
  const StatusIcon  = statusStyle.icon;
  const name        = app.volunteer
    ? `${app.volunteer.firstName} ${app.volunteer.lastName}`.trim()
    : app.volunteerId;
  const eventName   = app.event?.title ?? app.eventId;
  return (
    <div className="p-4 bg-neutral-50 dark:bg-neutral-700/50 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors">
      <div className="flex items-start justify-between gap-2 mb-1">
        <h3 className="font-medium text-neutral-900 dark:text-neutral-100 truncate text-sm">{name}</h3>
        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium shrink-0 ${statusStyle.bg} ${statusStyle.text}`}>
          <StatusIcon className="w-3 h-3" />
          {capitalize(app.status)}
        </span>
      </div>
      <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">{eventName}</p>
      <p className="text-xs text-neutral-400 dark:text-neutral-500 mt-1">
        {app.createdAt ? new Date(app.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—'}
      </p>
    </div>
  );
});

const VolunteerCard = memo(function VolunteerCard({ volunteer: v, rank }: { volunteer: DashVolunteer; rank: number }) {
  const isActive = v.status?.toLowerCase() === 'active';
  return (
    <div className="flex items-center gap-3 p-3 bg-neutral-50 dark:bg-neutral-700/50 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors">
      <div className="w-8 h-8 bg-primary-100 dark:bg-primary-900/40 rounded-full flex items-center justify-center text-sm font-bold text-primary-600 dark:text-primary-400 shrink-0">
        {rank}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100 truncate">{v.firstName} {v.lastName}</p>
          <span
            className={`inline-block w-1.5 h-1.5 rounded-full shrink-0 ${isActive ? 'bg-success-500' : 'bg-neutral-300 dark:bg-neutral-600'}`}
            aria-label={isActive ? 'Active' : 'Inactive'}
          />
        </div>
        <p className="text-xs text-neutral-500 dark:text-neutral-400">{fmtNum(v.hoursContributed)} hrs</p>
      </div>
    </div>
  );
});

// Staggered intervals prevent all 5 SWR calls from bursting to the backend simultaneously.
// errorRetryCount caps retries during outages to avoid amplifying traffic on 500 errors.
const SWR_STATS   = { revalidateOnFocus: true, dedupingInterval: 30_000, refreshInterval: 300_000, errorRetryCount: 3 } as const;
const SWR_TRENDS  = { revalidateOnFocus: true, dedupingInterval: 30_000, refreshInterval: 330_000, errorRetryCount: 3 } as const;
const SWR_LISTS   = { revalidateOnFocus: true, dedupingInterval: 30_000, refreshInterval: 270_000, errorRetryCount: 3 } as const;
const swrFetcher = <T,>(url: string): Promise<T> => api.get<T>(url);

export const getServerSideProps: GetServerSideProps = async (ctx) => {
  const cookie = ctx.req.headers.cookie ?? '';
  if (!cookie.includes('vf_token=')) {
    return { redirect: { destination: `/?next=${encodeURIComponent('/dashboard')}`, permanent: false } };
  }
  return { props: {} };
};

export default function Dashboard() {
  const [userName, setUserName] = useState('');
  const [trendTab, setTrendTab] = useState<'newVolunteers' | 'hours' | 'signups'>('newVolunteers');
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined' && sessionStorage.getItem('vf_feedback_dismissed')) return;
    api.get<{ feedbackPending?: boolean }>('/onboarding/checklist')
      .then(res => { if (res.feedbackPending) setShowFeedbackModal(true); })
      .catch(() => {});
  }, []);
  const { currentPlan, planReady } = usePlan();
  const canSeeApps   = planReady && currentPlan !== 'discover';
  const showAppsUpgrade = planReady && currentPlan === 'discover';

  // Memoized so it doesn't change on re-renders caused by trendTab/data updates
  const [todayLabel, setTodayLabel] = useState('');
  useEffect(() => {
    const fmt = () => new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
    setTodayLabel(fmt());
    const now = new Date();
    const msUntilMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime();
    const t = setTimeout(() => setTodayLabel(fmt()), msUntilMidnight);
    return () => clearTimeout(t);
  }, []);

  const { data: stats,        isLoading: statsLoading,  error: statsError,  mutate: mutateStats,  isValidating: statsValidating  } = useSWR<ApiStats>('/dashboard/stats', swrFetcher, SWR_STATS);
  const { data: eventsData,   isLoading: eventsLoading, error: eventsError, mutate: mutateEvents, isValidating: eventsValidating  } = useSWR<DashEvent[]>('/events?status=UPCOMING,PUBLISHED&sort=start_date_asc&limit=3', swrFetcher, SWR_LISTS);
  const { data: appsData,     isLoading: appsLoading,   error: appsError,   mutate: mutateApps,   isValidating: appsValidating    } = useSWR<DashApplication[]>(canSeeApps ? '/applications?limit=4&sort=created_at_desc' : null, swrFetcher, SWR_LISTS);
  const { data: volsData,     isLoading: volsLoading,   error: volsError,   mutate: mutateVols,   isValidating: volsValidating    } = useSWR<DashVolunteer[]>('/volunteers?limit=5&sort=hours_desc', swrFetcher, SWR_LISTS);
  const { data: trends,       isLoading: trendsLoading, error: trendsError, mutate: mutateTrends, isValidating: trendsValidating } = useSWR<TrendsData>('/dashboard/trends', swrFetcher, SWR_TRENDS);

  const events       = eventsData ?? [];
  const applications = appsData ?? [];
  const volunteers   = volsData ?? [];

  const isAnyValidating = statsValidating || trendsValidating || eventsValidating || appsValidating || volsValidating;
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  useEffect(() => {
    if (!isAnyValidating && (stats || statsError || eventsData !== undefined || eventsError || volsData !== undefined || volsError)) {
      setLastUpdated(new Date());
    }
  }, [isAnyValidating, stats, statsError, eventsData, eventsError, volsData, volsError]);

  useEffect(() => {
    try {
      const stored = sessionStorage.getItem('vf_user');
      if (stored) {
        const parsed = JSON.parse(stored) as { name?: string };
        if (parsed.name) setUserName(parsed.name.trim().split(/\s+/)[0]);
      }
    } catch { /* ignore */ }
  }, []);

  const trendDirections = useMemo((): { vols: TrendDir; hours: TrendDir; signups: TrendDir } => {
    const months = trends?.months ?? [];
    const last = months[months.length - 1];
    const prev = months[months.length - 2];
    const dir = (a: number, b: number): TrendDir => a !== b ? (a > b ? 'up' : 'down') : null;
    return {
      vols:    last && prev ? dir(last.newVolunteers, prev.newVolunteers) : null,
      hours:   last && prev ? dir(last.hours,         prev.hours)         : null,
      signups: last && prev ? dir(last.signups,       prev.signups)       : null,
    };
  }, [trends]);

  const statCards = useMemo(() => [
    {
      title: 'Total Volunteers',
      value: statsLoading ? '…' : fmtNum(stats?.totalVolunteers ?? 0),
      sub: statsError ? 'Could not load' : stats ? `${fmtNum(stats.activeVolunteers)} active` : '…',
      trend: trendDirections.vols,
      href: '/people',
      icon: Users,
      bgColor: 'bg-primary-100 dark:bg-primary-900/30',
      iconColor: 'text-primary-600 dark:text-primary-400',
      subColor: statsError ? 'text-danger-500' : 'text-success-600 dark:text-success-400',
    },
    {
      title: 'Active Events',
      value: statsLoading ? '…' : fmtNum(stats?.upcomingEvents ?? 0),
      sub: statsError ? 'Could not load' : stats ? `${fmtNum(stats.totalEvents)} total` : '…',
      trend: null as TrendDir,
      href: '/events',
      icon: Calendar,
      bgColor: 'bg-success-100 dark:bg-success-900/30',
      iconColor: 'text-success-600 dark:text-success-400',
      subColor: statsError ? 'text-danger-500' : 'text-success-600 dark:text-success-400',
    },
    {
      title: 'Pending Applications',
      value: statsLoading ? '…' : fmtNum(stats?.pendingApplications ?? 0),
      sub: statsError ? 'Could not load' : stats ? `${fmtNum(stats.totalApplications)} total` : '…',
      trend: trendDirections.signups,
      href: '/applications?status=PENDING',
      icon: FileText,
      bgColor: 'bg-warning-100 dark:bg-warning-900/30',
      iconColor: 'text-warning-600 dark:text-warning-400',
      subColor: statsError ? 'text-danger-500' : 'text-danger-600 dark:text-danger-400',
    },
    {
      title: 'Total Hours',
      value: statsLoading ? '…' : Math.round(stats?.totalHours || 0).toLocaleString(),
      sub: statsError ? 'Could not load' : stats ? `${fmtNum(stats.approvedApplications)} approved apps` : '…',
      trend: trendDirections.hours,
      href: '/hours',
      icon: Clock,
      bgColor: 'bg-primary-100 dark:bg-primary-900/30',
      iconColor: 'text-primary-600 dark:text-primary-400',
      subColor: statsError ? 'text-danger-500' : 'text-success-600 dark:text-success-400',
    },
  ], [stats, statsLoading, statsError, trendDirections]);

  const applicationPieData = useMemo(() => stats
    ? [
        { name: 'Approved', value: stats.approvedApplications,  color: '#22c55e' },
        { name: 'Pending',  value: stats.pendingApplications,   color: '#f59e0b' },
        { name: 'Rejected', value: stats.rejectedApplications,  color: '#ef4444' },
      ].filter((d) => d.value > 0)
    : [], [stats]);

  const categoryData = useMemo(() => stats?.eventsByCategory ?? [], [stats]);

  const sortedCategories = useMemo(() => {
    // categoryData arrives pre-sorted (ORDER BY count DESC) from the backend
    const total = categoryData.reduce((s, d) => s + d.count, 0);
    const max = categoryData[0]?.count ?? 1;
    return { sorted: categoryData, total, max };
  }, [categoryData]);

  const sparklineData = useMemo(() => trends?.months.slice(-6) ?? [], [trends]);

  return (
    <ErrorBoundary>
    <Layout>
      <Head>
        <title>Dashboard — VolunteerFlow</title>
        <meta name="description" content="VolunteerFlow management dashboard" />
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      <div className="max-w-7xl mx-auto space-y-4">

        <OnboardingChecklist />

        {/* Welcome Header */}
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
              Welcome back{/* suppressHydrationWarning scoped to only the dynamic name fragment */}<span suppressHydrationWarning>{userName ? `, ${userName}` : ''}</span>
            </h1>
            <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-0.5" suppressHydrationWarning>
              {todayLabel}
            </p>
          </div>
          <div className="flex items-center gap-1.5 mt-1" suppressHydrationWarning aria-live="polite" aria-atomic="true">
            {isAnyValidating && <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary-400 animate-pulse shrink-0" aria-hidden="true" />}
            <span className="text-xs text-neutral-400 dark:text-neutral-500">
              {isAnyValidating ? 'Refreshing…' : lastUpdated ? `Updated ${timeAgo(lastUpdated)}` : null}
            </span>
          </div>
        </div>

        {/* Quick Actions */}
        <div>
          <p className="text-xs font-semibold text-neutral-400 dark:text-neutral-500 uppercase tracking-wider mb-2">Quick Actions</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {QUICK_ACTIONS.map((action) => {
              const Icon = action.icon;
              return (
                <Link
                  key={action.label}
                  href={action.href}
                  className="flex flex-col items-center gap-2 p-4 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl hover:border-primary-300 dark:hover:border-primary-600 hover:shadow-sm transition-all group"
                >
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${action.color}`}>
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <span className="text-xs font-medium text-neutral-700 dark:text-neutral-300 text-center leading-tight group-hover:text-primary-600 dark:group-hover:text-primary-400 transition-colors">
                    {action.label}
                  </span>
                </Link>
              );
            })}
          </div>
        </div>

        {/* Stat Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {statCards.map((stat) => {
            const Icon = stat.icon;
            const TrendIcon = stat.trend === 'down' ? TrendingDown : TrendingUp;
            return (
              <Link key={stat.title} href={stat.href} className="block group" aria-label={`${stat.title}: ${stat.value}`}>
                <Card className="p-5 hover:border-primary-300 dark:hover:border-primary-600 hover:shadow-sm transition-all cursor-pointer">
                  <div className="flex items-start justify-between mb-3">
                    <div className={`w-11 h-11 ${stat.bgColor} rounded-xl flex items-center justify-center shrink-0`}>
                      <Icon className={`w-5 h-5 ${stat.iconColor}`} aria-hidden="true" />
                    </div>
                    {!statsLoading && !statsError && stat.trend && (
                      <>
                        <TrendIcon className={`w-4 h-4 ${stat.subColor} mt-1`} aria-hidden="true" />
                        <span className="sr-only">{stat.trend === 'up' ? 'Trending up' : 'Trending down'}</span>
                      </>
                    )}
                  </div>
                  <p className="text-2xl font-bold text-neutral-900 dark:text-neutral-100 tabular-nums">{stat.value}</p>
                  <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">{stat.title}</p>
                  <p className={`text-xs font-medium mt-1 ${statsLoading ? 'text-neutral-400' : stat.subColor}`}>{stat.sub}</p>
                </Card>
              </Link>
            );
          })}
        </div>

        {/* Trends */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Area chart — full width on mobile, 2/3 on desktop */}
          <Card className="lg:col-span-2 p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">Trends</h2>
                <p className="text-xs text-neutral-400 dark:text-neutral-500 mt-0.5">Last 12 months</p>
              </div>
              <div
                role="tablist"
                aria-label="Trend metric"
                className="flex gap-1 bg-neutral-100 dark:bg-neutral-700/60 rounded-lg p-1"
                onKeyDown={(e) => {
                  const tabs = ['newVolunteers', 'hours', 'signups'] as const;
                  const idx = tabs.indexOf(trendTab);
                  if (e.key === 'ArrowRight') { e.preventDefault(); setTrendTab(tabs[(idx + 1) % tabs.length]); }
                  if (e.key === 'ArrowLeft')  { e.preventDefault(); setTrendTab(tabs[(idx + tabs.length - 1) % tabs.length]); }
                }}
              >
                {([
                  { id: 'newVolunteers', label: 'Growth' },
                  { id: 'hours',         label: 'Hours' },
                  { id: 'signups',       label: 'Signups' },
                ] as const).map(t => (
                  <button
                    key={t.id}
                    id={`trend-tab-${t.id}`}
                    role="tab"
                    aria-selected={trendTab === t.id}
                    aria-controls="trends-panel"
                    tabIndex={trendTab === t.id ? 0 : -1}
                    onClick={() => setTrendTab(t.id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
                      trendTab === t.id
                        ? 'bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 shadow-sm'
                        : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
            <div id="trends-panel" role="tabpanel" aria-labelledby={`trend-tab-${trendTab}`}>
              {trendsError ? (
                <div className="h-[220px] flex items-center justify-center text-sm text-neutral-400 dark:text-neutral-500">
                  Could not load trend data
                </div>
              ) : !trends || trendsLoading ? (
                <div className="h-[220px] flex items-end gap-2 pb-2">
                  {TREND_SKELETON_HEIGHTS.map((h, i) => (
                    <div key={i} className="flex-1 bg-neutral-100 dark:bg-neutral-700 rounded-t animate-pulse" style={{ height: `${h}%` }} />
                  ))}
                </div>
              ) : (
                <ErrorBoundary fallback={(reset) => (
                  <div className="h-[220px] flex items-center justify-center gap-3 text-sm text-neutral-400 dark:text-neutral-500">
                    <span>Could not render chart</span>
                    <button onClick={() => { mutateTrends().then(() => reset()).catch(() => {}); }} className="text-xs text-primary-600 dark:text-primary-400 hover:underline">Retry</button>
                  </div>
                )}>
                  <TrendsAreaChart data={trends.months} dataKey={trendTab} />
                </ErrorBoundary>
              )}
            </div>
          </Card>

          {/* Right column — retention + engagement stacked */}
          <div className="flex flex-col gap-4">
            {/* Retention Rate */}
            <Card className="p-5 flex-1">
              <h3 className="text-xs font-semibold text-neutral-400 dark:text-neutral-500 uppercase tracking-wider mb-3">Retention Rate</h3>
              {trendsError ? (
                <div className="h-[88px] flex items-center justify-center text-sm text-neutral-400 dark:text-neutral-500">
                  Could not load
                </div>
              ) : !trends || trendsLoading ? (
                <div className="space-y-2">
                  <div className="h-10 w-24 bg-neutral-100 dark:bg-neutral-700 rounded animate-pulse" />
                  <div className="h-3 w-full bg-neutral-100 dark:bg-neutral-700 rounded-full animate-pulse" />
                </div>
              ) : !trends.hasData ? (
                <p className="text-sm text-neutral-400 dark:text-neutral-500">No volunteer data yet</p>
              ) : (
                <>
                  <div className="flex items-end gap-2 mb-3">
                    <span className="text-4xl font-bold text-neutral-900 dark:text-neutral-100 tabular-nums leading-none">
                      {trends.retentionRate}%
                    </span>
                    <span className="text-sm text-neutral-400 dark:text-neutral-500 mb-1">
                      {trends.active}/{trends.total} active
                    </span>
                  </div>
                  {/* Segmented bar */}
                  <div className="w-full h-2.5 bg-neutral-100 dark:bg-neutral-700 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.min(100, trends.retentionRate)}%`,
                        background: trends.retentionRate >= 70 ? '#22c55e' : trends.retentionRate >= 40 ? '#f59e0b' : '#ef4444',
                      }}
                    />
                  </div>
                  <p className={`text-xs font-medium mt-2 flex items-center gap-1.5 ${trends.retentionRate >= 70 ? 'text-success-600 dark:text-success-400' : trends.retentionRate >= 40 ? 'text-warning-600 dark:text-warning-400' : 'text-danger-600 dark:text-danger-400'}`}>
                    <span className={`inline-block w-2 h-2 rounded-full shrink-0 ${trends.retentionRate >= 70 ? 'bg-success-500' : trends.retentionRate >= 40 ? 'bg-warning-500' : 'bg-danger-500'}`} aria-hidden="true" />
                    {trends.retentionRate >= 70 ? 'Healthy' : trends.retentionRate >= 40 ? 'Moderate' : 'Needs attention'}
                  </p>
                </>
              )}
            </Card>

            {/* Engagement Score */}
            <Card className="p-5 flex-1">
              <h3 className="text-xs font-semibold text-neutral-400 dark:text-neutral-500 uppercase tracking-wider mb-3">Avg Engagement</h3>
              {trendsError ? (
                <div className="h-[100px] flex items-center justify-center text-sm text-neutral-400 dark:text-neutral-500">
                  Could not load
                </div>
              ) : !trends || trendsLoading ? (
                <div className="space-y-2">
                  <div className="h-10 w-20 bg-neutral-100 dark:bg-neutral-700 rounded animate-pulse" />
                  <div className="h-12 bg-neutral-100 dark:bg-neutral-700 rounded animate-pulse" />
                </div>
              ) : !trends.hasData ? (
                <p className="text-sm text-neutral-400 dark:text-neutral-500">No volunteer data yet</p>
              ) : (
                <>
                  <div className="flex items-end gap-2 mb-1">
                    <span className="text-4xl font-bold text-neutral-900 dark:text-neutral-100 tabular-nums leading-none">
                      {trends.engagementScore}
                    </span>
                    <span className="text-sm text-neutral-400 dark:text-neutral-500 mb-1">avg hrs/vol/mo</span>
                  </div>
                  <div className="flex items-center gap-1 mb-2">
                    {trends.engagementTrend > 0 ? (
                      <TrendingUp className="w-3.5 h-3.5 text-success-500" />
                    ) : trends.engagementTrend < 0 ? (
                      <TrendingDown className="w-3.5 h-3.5 text-danger-500" />
                    ) : null}
                    <span className={`text-xs font-medium ${trends.engagementTrend > 0 ? 'text-success-600 dark:text-success-400' : trends.engagementTrend < 0 ? 'text-danger-600 dark:text-danger-400' : 'text-neutral-400'}`}>
                      {trends.engagementTrend === 0
                        ? 'No change vs prior 3 mo'
                        : `${trends.engagementTrend > 0 ? '+' : ''}${trends.engagementTrend} hrs vs prior 3 mo`}
                    </span>
                  </div>
                  {/* Sparkline */}
                  <ErrorBoundary fallback={<div className="h-[48px]" />}>
                    <SparklineChart data={sparklineData} />
                  </ErrorBoundary>
                </>
              )}
            </Card>
          </div>
        </div>

        {/* Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Application Status Pie */}
          <Card className="p-5">
            <div className="mb-4">
              <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">Application Status</h2>
              <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1">Current application distribution</p>
            </div>
            {statsLoading ? (
              <div className="h-[300px] flex items-center justify-center">
                <div className="w-40 h-40 rounded-full bg-neutral-100 dark:bg-neutral-700 animate-pulse" />
              </div>
            ) : statsError ? (
              <div className="h-[300px] flex items-center justify-center text-sm text-neutral-400 dark:text-neutral-500">
                Could not load data
              </div>
            ) : applicationPieData.length === 0 ? (
              <div className="h-[300px] flex flex-col items-center justify-center gap-3 text-neutral-400 dark:text-neutral-500">
                <FileText className="w-8 h-8 opacity-30" />
                <span className="text-sm">No applications yet</span>
                <Link href="/applications" className="text-xs font-medium text-primary-600 dark:text-primary-400 hover:underline">Set up your application form →</Link>
              </div>
            ) : (
              <>
                <ErrorBoundary fallback={(reset) => (
                  <div className="h-[300px] flex items-center justify-center gap-3 text-sm text-neutral-400 dark:text-neutral-500">
                    <span>Could not render chart</span>
                    <button onClick={() => { mutateStats().then(() => reset()).catch(() => {}); }} className="text-xs text-primary-600 dark:text-primary-400 hover:underline">Retry</button>
                  </div>
                )}>
                  <ApplicationPieChart data={applicationPieData} />
                </ErrorBoundary>
                <div className="flex justify-center gap-6 mt-4">
                  {applicationPieData.map((item) => (
                    <div key={item.name} className="flex items-center gap-2">
                      <div className="w-3 h-3 rounded-full" style={{ backgroundColor: item.color }} />
                      <span className="text-sm text-neutral-600 dark:text-neutral-400">{item.name}: {item.value}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </Card>

          {/* Events by Category */}
          <Card className="p-5">
            <div className="mb-5">
              <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">Events by Category</h2>
              <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">Distribution across event types</p>
            </div>
            {statsLoading ? (
              <div className="space-y-3">
                {[78, 55, 90, 42, 68].map((w, i) => (
                  <div key={i} className="flex items-center gap-3">
                    <div className="w-24 h-3 bg-neutral-100 dark:bg-neutral-700 rounded-full animate-pulse shrink-0" />
                    <div className="h-7 bg-neutral-100 dark:bg-neutral-700 rounded-lg animate-pulse" style={{ width: `${w}%` }} />
                  </div>
                ))}
              </div>
            ) : statsError ? (
              <div className="h-[260px] flex items-center justify-center text-sm text-neutral-400 dark:text-neutral-500">
                Could not load data
              </div>
            ) : categoryData.length === 0 ? (
              <div className="h-[260px] flex flex-col items-center justify-center gap-3 text-neutral-400 dark:text-neutral-500">
                <Calendar className="w-8 h-8 opacity-30" />
                <span className="text-sm">No events yet</span>
                <Link href="/events" className="text-xs font-medium text-primary-600 dark:text-primary-400 hover:underline">Create your first event →</Link>
              </div>
            ) : (
                <div className="space-y-2.5">
                  {sortedCategories.sorted.map((item, i) => {
                    const pct = Math.max(2, (item.count / sortedCategories.max) * 100);
                    const sharePct = sortedCategories.total > 0 ? Math.round((item.count / sortedCategories.total) * 100) : 0;
                    const color = BAR_COLORS[i % BAR_COLORS.length];
                    return (
                      <div key={item.category} className="group">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-xs font-medium text-neutral-600 dark:text-neutral-300 truncate max-w-[160px]">
                            {item.category || 'Uncategorized'}
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-xs text-neutral-400 dark:text-neutral-500">{sharePct}%</span>
                            <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200 tabular-nums w-6 text-right">{item.count}</span>
                          </div>
                        </div>
                        <div className="h-5 w-full bg-neutral-100 dark:bg-neutral-700/60 rounded-md overflow-hidden">
                          <div
                            className="h-full rounded-md transition-all duration-500 ease-out"
                            style={{ width: `${pct}%`, backgroundColor: color, opacity: 0.85 }}
                          />
                        </div>
                      </div>
                    );
                  })}
                  <div className="flex flex-wrap gap-x-4 gap-y-1.5 pt-3 mt-1 border-t border-neutral-100 dark:border-neutral-700/60">
                    {sortedCategories.sorted.map((item, i) => (
                      <div key={item.category} className="flex items-center gap-1.5">
                        <div className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: BAR_COLORS[i % BAR_COLORS.length] }} />
                        <span className="text-xs text-neutral-500 dark:text-neutral-400">{item.category || 'Uncategorized'}</span>
                      </div>
                    ))}
                  </div>
                </div>
            )}
          </Card>
        </div>

        {/* Bottom Section */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">

          {/* Upcoming Events */}
          <Card className="p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">Upcoming Events</h2>
              <Link href="/events" className="text-sm font-medium text-primary-600 dark:text-primary-400 hover:underline" aria-label="View all events">View All</Link>
            </div>
            {eventsLoading ? (
              <div className="space-y-3">
                {Array.from({ length: 3 }, (_, i) => <SkeletonBlock key={i} h="h-24" />)}
              </div>
            ) : eventsError ? (
              <div className="py-8 text-center space-y-2">
                <p className="text-sm text-neutral-400 dark:text-neutral-500">Could not load events</p>
                <button onClick={() => mutateEvents()} className="text-xs font-medium text-primary-600 dark:text-primary-400 hover:underline">Retry</button>
              </div>
            ) : events.length === 0 ? (
              <div className="py-8 text-center space-y-2">
                <p className="text-sm text-neutral-400 dark:text-neutral-500">No upcoming events</p>
                <Link href="/events" className="text-xs font-medium text-primary-600 dark:text-primary-400 hover:underline">Create your first event →</Link>
              </div>
            ) : (
              <div className="space-y-3">
                {events.map((event) => <EventCard key={event.id} event={event} />)}
              </div>
            )}
          </Card>

          {/* Recent Applications */}
          <Card className="p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">Recent Applications</h2>
              <Link href="/applications" className="text-sm font-medium text-primary-600 dark:text-primary-400 hover:underline" aria-label="View all applications">View All</Link>
            </div>
            {!planReady ? (
              <div className="space-y-3">
                {Array.from({ length: 4 }, (_, i) => <SkeletonBlock key={i} h="h-16" />)}
              </div>
            ) : showAppsUpgrade ? (
              <div className="py-8 text-center space-y-2">
                <FileText className="w-8 h-8 opacity-30 mx-auto text-neutral-400 dark:text-neutral-500" />
                <p className="text-sm text-neutral-400 dark:text-neutral-500">Applications require the Grow plan</p>
                <Link href="/settings?tab=billing" className="text-xs font-medium text-primary-600 dark:text-primary-400 hover:underline">Upgrade to Grow →</Link>
              </div>
            ) : appsLoading ? (
              <div className="space-y-3">
                {Array.from({ length: 4 }, (_, i) => <SkeletonBlock key={i} h="h-16" />)}
              </div>
            ) : appsError ? (
              <div className="py-8 text-center space-y-2">
                <p className="text-sm text-neutral-400 dark:text-neutral-500">Could not load applications</p>
                <button onClick={() => mutateApps()} className="text-xs font-medium text-primary-600 dark:text-primary-400 hover:underline">Retry</button>
              </div>
            ) : applications.length === 0 ? (
              <div className="py-8 text-center space-y-2">
                <p className="text-sm text-neutral-400 dark:text-neutral-500">No applications yet</p>
                <Link href="/portal" className="text-xs font-medium text-primary-600 dark:text-primary-400 hover:underline">Share your volunteer portal →</Link>
              </div>
            ) : (
              <div className="space-y-3">
                {applications.map((app) => <ApplicationCard key={app.id} app={app} />)}
              </div>
            )}
          </Card>

          {/* Top Volunteers by Hours */}
          <Card className="p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">Top Volunteers</h2>
              <Link href="/people" className="text-sm font-medium text-primary-600 dark:text-primary-400 hover:underline" aria-label="View all volunteers">View All</Link>
            </div>
            {volsLoading ? (
              <div className="space-y-3">
                {Array.from({ length: 5 }, (_, i) => <SkeletonBlock key={i} h="h-14" />)}
              </div>
            ) : volsError ? (
              <div className="py-8 text-center space-y-2">
                <p className="text-sm text-neutral-400 dark:text-neutral-500">Could not load volunteers</p>
                <button onClick={() => mutateVols()} className="text-xs font-medium text-primary-600 dark:text-primary-400 hover:underline">Retry</button>
              </div>
            ) : volunteers.length === 0 ? (
              <div className="py-8 text-center space-y-2">
                <p className="text-sm text-neutral-400 dark:text-neutral-500">No volunteers yet</p>
                <Link href="/people" className="text-xs font-medium text-primary-600 dark:text-primary-400 hover:underline">Add your first volunteer →</Link>
              </div>
            ) : (
              <div className="space-y-2">
                {volunteers.map((v, index) => (
                  <VolunteerCard key={v.id} volunteer={v} rank={index + 1} />
                ))}
              </div>
            )}
          </Card>

        </div>
      </div>
      {showFeedbackModal && (
        <FeedbackRequestModal onClose={() => setShowFeedbackModal(false)} />
      )}
    </Layout>
    </ErrorBoundary>
  );
}
