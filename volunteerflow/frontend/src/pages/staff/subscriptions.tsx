import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { StaffLayout } from '@/components/staff/StaffLayout';
import { staffApi } from '@/lib/staffApi';
import { useStaffAuth } from '@/context/StaffAuthContext';
import { PERMISSIONS } from '@/lib/staffPermissions';

// ── types ─────────────────────────────────────────────────────────────────

interface Org {
  id: string;
  org_name: string;
  email: string;
  plan: string;
  status: string;
  subscription_status: string | null;
  trial_end_date: string | null;
  trial_extended_count: number;
  lifetime_access: boolean;
  lifetime_access_granted_at: string | null;
  created_at: string;
}

// ── helpers ─────────────────────────────────────────────────────────────────

const PLAN_COLORS: Record<string, string> = {
  discover:   'bg-gray-700 text-gray-300',
  grow:       'bg-blue-600/20 text-blue-400',
  enterprise: 'bg-amber-500/20 text-amber-400',
};

function planBadge(plan: string) {
  return (
    <span className={`px-2 py-0.5 rounded text-xs font-semibold capitalize ${PLAN_COLORS[plan] ?? 'bg-gray-700 text-gray-300'}`}>
      {plan}
    </span>
  );
}

function fmtDate(iso: string | null) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' });
}

function isTrialExpired(date: string | null): boolean {
  if (!date) return false;
  return new Date(date) < new Date();
}


// ── trial extension modal ──────────────────────────────────────────────────

function TrialExtensionModal({
  org, onClose, onSuccess,
}: { org: Org; onClose: () => void; onSuccess: () => void }) {
  const [days,   setDays]   = useState(14);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error,  setError]  = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (days < 1) { setError('Days must be ≥ 1'); return; }
    setSaving(true);
    setError('');
    try {
      await staffApi.post(`/orgs/${org.id}/trial-extension`, { days, reason: reason.trim() || undefined });
      onSuccess();
      onClose();
    } catch (err: unknown) {
      const msg = (err as { data?: { error?: string } })?.data?.error ?? 'Failed to extend trial';
      setError(msg);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="bg-gray-900 border border-gray-700 rounded-2xl p-6 w-full max-w-md shadow-2xl">
        <h2 className="text-lg font-bold text-white mb-1">Extend Trial</h2>
        <p className="text-sm text-gray-400 mb-4">
          Org: <span className="text-gray-200 font-medium">{org.org_name}</span>
          {org.trial_end_date && (
            <span className={`ml-2 text-xs ${isTrialExpired(org.trial_end_date) ? 'text-red-400' : 'text-gray-500'}`}>
              (current end: {fmtDate(org.trial_end_date)}{isTrialExpired(org.trial_end_date) ? ' — expired' : ''})
            </span>
          )}
        </p>
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className="text-xs text-gray-400 mb-1 block">Days to extend</label>
            <input
              type="number" min={1} max={365}
              className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-amber-500"
              value={days}
              onChange={e => setDays(Number(e.target.value))}
            />
            <p className="text-xs text-gray-600 mt-1">
              New end date: <span className="text-gray-400">{fmtDate(
                new Date(Math.max(Date.now(), org.trial_end_date ? new Date(org.trial_end_date).getTime() : Date.now())
                  + days * 86400000).toISOString()
              )}</span>
            </p>
          </div>
          <div>
            <label className="text-xs text-gray-400 mb-1 block">Reason (optional)</label>
            <input
              type="text"
              className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-amber-500"
              placeholder="e.g. Sales request, onboarding support…"
              value={reason}
              onChange={e => setReason(e.target.value)}
            />
          </div>
          {error && <p className="text-red-400 text-xs">{error}</p>}
          <div className="flex gap-2 pt-1">
            <button type="button" onClick={onClose} className="flex-1 py-2 rounded-lg border border-gray-700 text-gray-300 text-sm hover:bg-gray-800">
              Cancel
            </button>
            <button
              type="submit" disabled={saving}
              className="flex-1 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-gray-900 font-semibold text-sm disabled:opacity-50"
            >
              {saving ? 'Extending…' : 'Extend Trial'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── lifetime access modal ─────────────────────────────────────────────────

function LifetimeAccessModal({
  org, mode, onClose, onSuccess,
}: { org: Org; mode: 'grant' | 'revoke'; onClose: () => void; onSuccess: () => void }) {
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error,  setError]  = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (mode === 'grant') {
        await staffApi.post(`/orgs/${org.id}/lifetime-access`, { reason: reason.trim() || undefined });
      } else {
        await staffApi.delete(`/orgs/${org.id}/lifetime-access`);
      }
      onSuccess();
      onClose();
    } catch (err: unknown) {
      const msg = (err as { data?: { error?: string } })?.data?.error ?? `Failed to ${mode} lifetime access`;
      setError(msg);
    } finally {
      setSaving(false);
    }
  }

  const isGrant = mode === 'grant';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="bg-gray-900 border border-gray-700 rounded-2xl p-6 w-full max-w-md shadow-2xl">
        <h2 className={`text-lg font-bold mb-1 ${isGrant ? 'text-emerald-400' : 'text-red-400'}`}>
          {isGrant ? 'Grant Lifetime Access' : 'Revoke Lifetime Access'}
        </h2>
        <p className="text-sm text-gray-400 mb-4">
          Org: <span className="text-gray-200 font-medium">{org.org_name}</span>
        </p>
        {isGrant && (
          <div className="bg-emerald-900/20 border border-emerald-500/30 rounded-lg p-3 mb-4 text-sm text-emerald-300">
            This org will have permanent free access to all features. This action is audited and reversible.
          </div>
        )}
        {!isGrant && (
          <div className="bg-red-900/20 border border-red-500/30 rounded-lg p-3 mb-4 text-sm text-red-300">
            Lifetime access will be revoked. The org will return to their previous plan.
          </div>
        )}
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className="text-xs text-gray-400 mb-1 block">Reason {isGrant ? '(required)' : '(optional)'}</label>
            <input
              type="text"
              required={isGrant}
              className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-amber-500"
              placeholder={isGrant ? 'e.g. Investor deal, lifetime deal campaign…' : 'e.g. Misapplied, org upgraded…'}
              value={reason}
              onChange={e => setReason(e.target.value)}
            />
          </div>
          {error && <p className="text-red-400 text-xs">{error}</p>}
          <div className="flex gap-2 pt-1">
            <button type="button" onClick={onClose} className="flex-1 py-2 rounded-lg border border-gray-700 text-gray-300 text-sm hover:bg-gray-800">
              Cancel
            </button>
            <button
              type="submit" disabled={saving}
              className={`flex-1 py-2 rounded-lg font-semibold text-sm disabled:opacity-50 ${
                isGrant ? 'bg-emerald-600 hover:bg-emerald-500 text-white' : 'bg-red-600 hover:bg-red-500 text-white'
              }`}
            >
              {saving ? 'Saving…' : isGrant ? 'Grant Access' : 'Revoke Access'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── main page ─────────────────────────────────────────────────────────────

export default function SubscriptionsPage() {
  const { canDo, staffUser } = useStaffAuth();

  const [orgs,    setOrgs]    = useState<Org[]>([]);
  const [total,   setTotal]   = useState(0);
  const [page,    setPage]    = useState(1);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState('');
  const [search,  setSearch]  = useState('');
  const [filterPlan, setFilterPlan] = useState('');
  const [tab,     setTab]     = useState<'all' | 'trials' | 'lifetime'>('all');

  const [trialModal,    setTrialModal]    = useState<Org | null>(null);
  const [lifetimeModal, setLifetimeModal] = useState<{ org: Org; mode: 'grant' | 'revoke' } | null>(null);

  const LIMIT = 30;
  const canManageTrial    = canDo(PERMISSIONS.ORGS_MANAGE_TRIAL);
  const canManageLifetime = canDo(PERMISSIONS.ORGS_MANAGE_LIFETIME);
  const isSystemOwner     = (staffUser as unknown as { isSystemOwner?: boolean })?.isSystemOwner === true;

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
      if (search)     params.set('q',    search);
      if (filterPlan) params.set('plan', filterPlan);

      const data = await staffApi.get(`/orgs?${params}`) as { orgs: Org[]; total: number };
      setOrgs(data.orgs ?? []);
      setTotal(data.total ?? 0);
    } catch {
      setError('Failed to load organizations');
    } finally {
      setLoading(false);
    }
  }, [page, search, filterPlan]);

  useEffect(() => { load(); }, [load]);

  const displayOrgs = tab === 'trials'
    ? orgs.filter(o => o.trial_end_date !== null)
    : tab === 'lifetime'
      ? orgs.filter(o => o.lifetime_access)
      : orgs;

  const pages = Math.ceil(total / LIMIT);

  return (
    <StaffLayout requiredPerm={PERMISSIONS.ORGS_MANAGE_TRIAL}>
      <div className="space-y-6">

        {/* Header */}
        <div>
          <h1 className="text-xl font-bold text-white">Subscription Management</h1>
          <p className="text-sm text-gray-500 mt-0.5">Manage org plans, trial periods, and lifetime access grants</p>
          {isSystemOwner && (
            <div className="mt-2 inline-flex items-center gap-1.5 bg-amber-500/10 border border-amber-500/30 rounded-full px-3 py-1 text-xs text-amber-400">
              ⭐ System Owner — full override capabilities enabled
            </div>
          )}
        </div>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-gray-800">
          {(['all', 'trials', 'lifetime'] as const).map(t => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-4 py-2 text-sm font-medium border-b-2 transition ${
                tab === t ? 'border-amber-500 text-amber-400' : 'border-transparent text-gray-500 hover:text-gray-300'
              }`}
            >
              {t === 'all' ? 'All Orgs' : t === 'trials' ? 'Active Trials' : 'Lifetime Access'}
            </button>
          ))}
        </div>

        {/* Filters */}
        <div className="flex flex-wrap gap-3">
          <input
            className="bg-gray-900 border border-gray-700 rounded-lg px-3 py-1.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-amber-500"
            placeholder="Search org name or email…"
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(1); }}
          />
          <select
            className="bg-gray-900 border border-gray-700 rounded-lg px-3 py-1.5 text-sm text-gray-300 focus:outline-none focus:border-amber-500"
            value={filterPlan}
            onChange={e => { setFilterPlan(e.target.value); setPage(1); }}
          >
            <option value="">All plans</option>
            <option value="discover">Discover</option>
            <option value="grow">Grow</option>
            <option value="enterprise">Enterprise</option>
          </select>
        </div>

        {/* Table */}
        {error && <p className="text-red-400 text-sm">{error}</p>}
        <div className="rounded-xl border border-gray-800 overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-900 border-b border-gray-800 text-left">
                <th className="px-4 py-3 text-xs text-gray-500 font-semibold uppercase tracking-wider">Organization</th>
                <th className="px-4 py-3 text-xs text-gray-500 font-semibold uppercase tracking-wider">Plan</th>
                <th className="px-4 py-3 text-xs text-gray-500 font-semibold uppercase tracking-wider">Trial End</th>
                <th className="px-4 py-3 text-xs text-gray-500 font-semibold uppercase tracking-wider">Extensions</th>
                <th className="px-4 py-3 text-xs text-gray-500 font-semibold uppercase tracking-wider">Lifetime</th>
                <th className="px-4 py-3 text-xs text-gray-500 font-semibold uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800">
              {loading && (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-500">Loading…</td></tr>
              )}
              {!loading && displayOrgs.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-500">No organizations found</td></tr>
              )}
              {!loading && displayOrgs.map(org => (
                <tr key={org.id} className="bg-gray-950 hover:bg-gray-900 transition">
                  <td className="px-4 py-3">
                    <Link href={`/staff/orgs/${org.id}`} className="text-white hover:text-amber-400 font-medium">
                      {org.org_name}
                    </Link>
                    <p className="text-xs text-gray-600">{org.email}</p>
                  </td>
                  <td className="px-4 py-3">{planBadge(org.plan)}</td>
                  <td className="px-4 py-3">
                    {org.trial_end_date ? (
                      <span className={`text-xs font-medium ${isTrialExpired(org.trial_end_date) ? 'text-red-400' : 'text-amber-400'}`}>
                        {fmtDate(org.trial_end_date)}
                        {isTrialExpired(org.trial_end_date) && ' (expired)'}
                      </span>
                    ) : <span className="text-gray-600 text-xs">—</span>}
                  </td>
                  <td className="px-4 py-3 text-gray-400 text-xs text-center">
                    {org.trial_extended_count > 0
                      ? <span className="bg-gray-800 px-2 py-0.5 rounded">{org.trial_extended_count}×</span>
                      : <span className="text-gray-700">0</span>}
                  </td>
                  <td className="px-4 py-3">
                    {org.lifetime_access ? (
                      <span className="text-xs font-semibold text-emerald-400">✓ Active</span>
                    ) : (
                      <span className="text-gray-600 text-xs">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex gap-2 flex-wrap">
                      {canManageTrial && (
                        <button
                          onClick={() => setTrialModal(org)}
                          className="text-xs px-2 py-1 rounded bg-amber-500/10 border border-amber-500/30 text-amber-400 hover:bg-amber-500/20"
                        >
                          Extend Trial
                        </button>
                      )}
                      {canManageLifetime && !org.lifetime_access && (
                        <button
                          onClick={() => setLifetimeModal({ org, mode: 'grant' })}
                          className="text-xs px-2 py-1 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20"
                        >
                          Grant Lifetime
                        </button>
                      )}
                      {canManageLifetime && org.lifetime_access && (
                        <button
                          onClick={() => setLifetimeModal({ org, mode: 'revoke' })}
                          className="text-xs px-2 py-1 rounded bg-red-500/10 border border-red-500/30 text-red-400 hover:bg-red-500/20"
                        >
                          Revoke
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {pages > 1 && (
          <div className="flex items-center justify-between text-sm text-gray-500">
            <span>{total} organizations</span>
            <div className="flex gap-2">
              <button disabled={page <= 1} onClick={() => setPage(p => p - 1)}
                className="px-3 py-1 rounded bg-gray-800 hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed">
                Prev
              </button>
              <span className="px-2 py-1">{page} / {pages}</span>
              <button disabled={page >= pages} onClick={() => setPage(p => p + 1)}
                className="px-3 py-1 rounded bg-gray-800 hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed">
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modals */}
      {trialModal && (
        <TrialExtensionModal
          org={trialModal}
          onClose={() => setTrialModal(null)}
          onSuccess={load}
        />
      )}
      {lifetimeModal && (
        <LifetimeAccessModal
          org={lifetimeModal.org}
          mode={lifetimeModal.mode}
          onClose={() => setLifetimeModal(null)}
          onSuccess={load}
        />
      )}
    </StaffLayout>
  );
}
