import { useState, useMemo, useEffect } from 'react';
import { useRouter } from 'next/router';
import Card from '@/components/Card';
import { api } from '@/lib/api';
import { Search, Briefcase, Mail, Calendar, Shield, ChevronRight, Clock, AlertTriangle } from 'lucide-react';

const inputCls =
  'w-full px-3 py-2 text-sm border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none placeholder-neutral-400 dark:placeholder-neutral-500';

function getInitials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
}

function timeAgo(dateStr: string | null): string {
  if (!dateStr) return 'Never';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return 'Unknown';
  const diff = Date.now() - d.getTime();
  const days = Math.floor(diff / 86400000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.floor(months / 12)}y ago`;
}

function formatRole(role: string): string {
  if (!role) return '';
  return role
    .replace(/^role_/i, '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

interface StaffRow {
  id: string;
  name: string;
  email: string;
  role: string;
  isOwner: boolean;
  joinedAt: string;
  lastLogin: string | null;
}

// ─── Staff Card ───────────────────────────────────────────────────────────────

function StaffCard({ member, roleLabel, onSelect }: { member: StaffRow; roleLabel: string; onSelect: () => void }) {
  const rawMs = member.joinedAt ? Date.now() - new Date(member.joinedAt).getTime() : null;
  const joinedDays = rawMs !== null && !isNaN(rawMs)
    ? Math.floor(rawMs / 86400000)
    : null;
  const daysLabel = joinedDays !== null
    ? joinedDays < 30
      ? `${joinedDays}d`
      : joinedDays < 365
        ? `${Math.floor(joinedDays / 30)}mo`
        : `${Math.floor(joinedDays / 365)}y`
    : '—';

  return (
    <button
      onClick={onSelect}
      className="cursor-pointer w-full text-left"
      type="button"
    >
    <Card className="p-4 flex flex-col gap-3 hover:shadow-md transition-shadow">
      {/* Avatar + name */}
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 flex items-center justify-center text-sm font-bold flex-shrink-0">
          {getInitials(member.name)}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <p className="font-semibold text-neutral-900 dark:text-neutral-100 truncate">{member.name}</p>
            {member.isOwner && (
              <span className="flex-shrink-0 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-primary-100 text-primary-700 dark:bg-primary-900/40 dark:text-primary-300">
                Owner
              </span>
            )}
          </div>
          <p className="text-xs text-neutral-400 dark:text-neutral-500 truncate">{member.email}</p>
        </div>
        <span className="flex-shrink-0 px-2 py-0.5 bg-neutral-100 dark:bg-neutral-700 text-neutral-500 dark:text-neutral-400 text-[11px] font-semibold rounded-full">
          {roleLabel}
        </span>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="bg-neutral-50 dark:bg-neutral-700/50 rounded-lg py-2 px-1">
          <Calendar className="w-3.5 h-3.5 mx-auto mb-1 text-neutral-400" />
          <p className="text-sm font-bold text-neutral-900 dark:text-neutral-100">{daysLabel}</p>
          <p className="text-xs text-neutral-400 leading-tight">Tenure</p>
        </div>
        <div className="bg-neutral-50 dark:bg-neutral-700/50 rounded-lg py-2 px-1">
          <Shield className="w-3.5 h-3.5 mx-auto mb-1 text-neutral-400" />
          <p className="text-sm font-bold text-neutral-900 dark:text-neutral-100 truncate leading-tight pt-0.5">
            {member.isOwner ? 'Owner' : roleLabel}
          </p>
          <p className="text-xs text-neutral-400 leading-tight">Role</p>
        </div>
        <div className="bg-neutral-50 dark:bg-neutral-700/50 rounded-lg py-2 px-1">
          <Clock className="w-3.5 h-3.5 mx-auto mb-1 text-neutral-400" />
          <p className="text-sm font-bold text-neutral-900 dark:text-neutral-100">{timeAgo(member.lastLogin)}</p>
          <p className="text-xs text-neutral-400 leading-tight">Active</p>
        </div>
      </div>

      {/* View profile */}
      <div className="pt-1 border-t border-neutral-100 dark:border-neutral-700">
        <span className="flex items-center gap-1 text-sm font-semibold text-primary-600 dark:text-primary-400 transition-colors">
          View Profile
          <ChevronRight className="w-3.5 h-3.5" />
        </span>
      </div>
    </Card>
    </button>
  );
}

// ─── StaffTab ─────────────────────────────────────────────────────────────────

export function StaffTab() {
  const router = useRouter();
  const [staff, setStaff]     = useState<StaffRow[]>([]);
  const [roles, setRoles]     = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch]   = useState('');
  const [error, setError]     = useState(false);

  useEffect(() => {
    setError(false);
    Promise.allSettled([
      api.get<StaffRow[]>('/team'),
      api.get<Array<{ id: string; name: string }>>('/roles'),
    ]).then(([teamResult, rolesResult]) => {
      if (teamResult.status === 'fulfilled') setStaff(teamResult.value);
      else setError(true);
      if (rolesResult.status === 'fulfilled') setRoles(rolesResult.value);
    }).finally(() => setLoading(false));
  }, []);

  // Resolve a role id to its display name (incl. custom roles); fall back to a humanised id.
  const roleLabelFor = (roleId: string) => roles.find((r) => r.id === roleId)?.name || formatRole(roleId);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    if (!q) return staff;
    return staff.filter((s) =>
      s.name.toLowerCase().includes(q) ||
      s.email.toLowerCase().includes(q) ||
      s.role.toLowerCase().includes(q),
    );
  }, [search, staff]);

  return (
    <div className="space-y-4">
      {/* Search */}
      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
        <input
          type="text"
          placeholder="Search by name, email, or role…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className={inputCls + ' pl-9'}
        />
      </div>

      {error && !loading && (
        <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-danger-50 dark:bg-danger-900/20 border border-danger-200 dark:border-danger-800 text-sm text-danger-700 dark:text-danger-400">
          <AlertTriangle className="w-4 h-4 flex-shrink-0" />
          Failed to load staff. Please refresh the page.
        </div>
      )}

      {/* Grid */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <Card key={i} className="p-4 animate-pulse">
              <div className="flex items-center gap-3 mb-3">
                <div className="w-11 h-11 rounded-full bg-neutral-200 dark:bg-neutral-700 flex-shrink-0" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-3.5 bg-neutral-200 dark:bg-neutral-700 rounded w-3/4" />
                  <div className="h-3 bg-neutral-200 dark:bg-neutral-700 rounded w-1/2" />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {[1, 2, 3].map((j) => <div key={j} className="h-14 bg-neutral-200 dark:bg-neutral-700 rounded-lg" />)}
              </div>
            </Card>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="py-16 text-center text-neutral-400 dark:text-neutral-500">
          <Briefcase className="w-10 h-10 mx-auto mb-3 opacity-40" />
          <p className="text-sm font-medium">
            {staff.length === 0 ? 'No staff members yet.' : 'No staff match your search.'}
          </p>
          {staff.length === 0 && (
            <p className="text-xs mt-1 text-neutral-400 dark:text-neutral-500">
              Invite team members in Settings → Team.
            </p>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((s) => (
            <StaffCard key={s.id} member={s} roleLabel={roleLabelFor(s.role)} onSelect={() => router.push(`/people/staff/${s.id}`)} />
          ))}
        </div>
      )}
    </div>
  );
}
