import { useEffect, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { Users2, FileText, MessageCircle, Clock, Flag, Zap, ChevronRight } from 'lucide-react';
import Layout from '@/components/Layout';
import { useAdminGuard } from '@/hooks/useAdminGuard';
import { api } from '@/lib/api';

interface ForumStats {
  totalCommunities: number;
  totalPosts      : number;
  totalComments   : number;
  pendingReview   : number;
  openReports     : number;
  aiFlagged       : number;
}

function StatCard({
  label, value, icon: Icon, href, highlight,
}: {
  label: string;
  value: number | null;
  icon : React.ElementType;
  href ?: string;
  highlight?: boolean;
}) {
  const inner = (
    <div className={`rounded-2xl border p-5 flex flex-col gap-3 transition-colors ${
      highlight && (value ?? 0) > 0
        ? 'border-warning-200 dark:border-warning-800 bg-warning-50 dark:bg-warning-900/20'
        : 'border-neutral-100 dark:border-neutral-800 bg-white dark:bg-neutral-900 hover:border-neutral-200 dark:hover:border-neutral-700'
    } ${href ? 'cursor-pointer' : ''}`}>
      <div className="flex items-center justify-between">
        <Icon className={`w-5 h-5 ${highlight && (value ?? 0) > 0 ? 'text-warning-500' : 'text-neutral-400 dark:text-neutral-500'}`} />
        {href && <ChevronRight className="w-4 h-4 text-neutral-300 dark:text-neutral-600" />}
      </div>
      <div>
        <p className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
          {value === null ? '—' : value.toLocaleString()}
        </p>
        <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">{label}</p>
      </div>
    </div>
  );

  if (href) {
    return <Link href={href}>{inner}</Link>;
  }
  return inner;
}

export default function ForumAdminDashboard() {
  const guard = useAdminGuard();
  const [stats,   setStats]   = useState<ForumStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState<string | null>(null);

  useEffect(() => {
    if (guard !== 'allowed') return;
    api.get<ForumStats>('/forum/admin/stats')
      .then(setStats)
      .catch((e) => setError(e.message ?? 'Failed to load stats.'))
      .finally(() => setLoading(false));
  }, [guard]);

  if (guard === 'loading') {
    return <Layout><div className="flex items-center justify-center h-64 text-neutral-400">Checking access…</div></Layout>;
  }

  return (
    <Layout>
      <Head><title>Forum Admin · VolunteerFlow</title></Head>

      <div className="max-w-5xl mx-auto px-4 py-8">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-xl font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
              <Users2 className="w-5 h-5 text-primary-600" />
              Forum Administration
            </h1>
            <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">
              Manage communities, review content, and handle reports.
            </p>
          </div>
        </div>

        {error && (
          <p className="text-sm text-danger-600 dark:text-danger-400 mb-6">{error}</p>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 mb-10">
          <StatCard label="Communities"      value={loading ? null : (stats?.totalCommunities ?? 0)} icon={Users2}       href="/admin/forum/communities" />
          <StatCard label="Posts"            value={loading ? null : (stats?.totalPosts ?? 0)}        icon={FileText} />
          <StatCard label="Comments"         value={loading ? null : (stats?.totalComments ?? 0)}     icon={MessageCircle} />
          <StatCard label="Pending review"   value={loading ? null : (stats?.pendingReview ?? 0)}     icon={Clock}        href="/admin/forum/moderation" highlight />
          <StatCard label="Open reports"     value={loading ? null : (stats?.openReports ?? 0)}       icon={Flag}         href="/admin/forum/reports"    highlight />
          <StatCard label="AI flagged"       value={loading ? null : (stats?.aiFlagged ?? 0)}         icon={Zap}          href="/admin/forum/moderation" highlight />
        </div>

        <h2 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300 mb-3">Quick actions</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[
            { href: '/admin/forum/communities', label: 'Manage communities', description: 'Create, edit, and control visibility', icon: Users2 },
            { href: '/admin/forum/moderation',  label: 'Review moderation queue', description: 'Approve or remove flagged content', icon: Clock },
            { href: '/admin/forum/reports',     label: 'Review reports',      description: 'Handle user-submitted reports',         icon: Flag },
          ].map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="flex items-start gap-3 p-4 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-100 dark:border-neutral-800 hover:border-neutral-200 dark:hover:border-neutral-700 hover:shadow-sm transition-all"
            >
              <item.icon className="w-5 h-5 text-primary-600 dark:text-primary-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">{item.label}</p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">{item.description}</p>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </Layout>
  );
}
