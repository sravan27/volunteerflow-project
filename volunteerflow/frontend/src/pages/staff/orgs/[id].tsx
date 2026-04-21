import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import Link from 'next/link';
import { StaffLayout } from '@/components/staff/StaffLayout';
import { OrgWorkspaceTabs } from '@/components/staff/OrgWorkspaceTabs';
import { AuditLogTable, AuditEntry } from '@/components/staff/AuditLogTable';
import { NoteEditor } from '@/components/staff/NoteEditor';
import { PermissionGate } from '@/components/staff/PermissionGate';
import { PLAN_BADGE, STATUS_BADGE } from '@/components/staff/staffOrgUtils';
import { staffApi, StaffApiError } from '@/lib/staffApi';
import { useStaffAuth } from '@/context/StaffAuthContext';
import { useSupportView } from '@/context/SupportViewContext';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface OrgDetail {
  id: string;
  org_name: string;
  email: string;
  contact_name?: string;
  contact_email?: string;
  plan: string;
  status: string;
  created_at: string;
  owner_name?: string;
  owner_email?: string;
  volunteer_count?: number;
  event_count?: number;
  pending_applications?: number;
  total_hours?: number;
  stripe_customer_id?: string;
  stripe_subscription_id?: string;
  billing_info?: string;
  custom_price_cents?: number | null;
  is_nonprofit?: boolean;
  has_501c?: boolean;
  tax_exempt?: boolean;
  ein_number?: string;
  tax_form_path?: string;
  trial_end_date?: string | null;
  trial_extended_count?: number;
  lifetime_access?: boolean;
}

interface Note {
  id: string;
  content: string;
  is_important: boolean;
  tags: string[];
  author_name?: string;
  author_id?: string;
  created_at: string;
}

const PLAN_OPTIONS = ['launch', 'flow', 'impact'];
const STATUS_OPTIONS = ['active', 'suspended', 'trial', 'cancelled'];

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function formatDate(dateStr?: string): string {
  if (!dateStr) return '—';
  try {
    return new Date(dateStr).toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return '—';
  }
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="bg-gray-800 rounded-lg border border-gray-700 p-4">
      <p className="text-xs font-medium text-gray-400 uppercase tracking-wider mb-1">{label}</p>
      <p className="text-2xl font-bold text-gray-100 tabular-nums">{value.toLocaleString()}</p>
    </div>
  );
}

function CopyChip({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  function handleCopy() {
    navigator.clipboard.writeText(value).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  }
  return (
    <button
      onClick={handleCopy}
      title={`Copy ${label}`}
      className="inline-flex items-center gap-1.5 rounded-full bg-gray-800 border border-gray-700 hover:border-gray-500 px-2.5 py-0.5 text-xs font-mono text-gray-400 hover:text-gray-200 transition-colors"
    >
      {label}: {value.slice(0, 12)}&hellip;
      <span className="text-gray-500">{copied ? '✓' : '⎘'}</span>
    </button>
  );
}

function FieldRow({
  label,
  value,
  locked,
  editing,
  onChange,
  inputType = 'text',
}: {
  label: string;
  value: string;
  locked?: boolean;
  editing?: boolean;
  onChange?: (v: string) => void;
  inputType?: string;
}) {
  return (
    <div className="flex items-start gap-3 py-2.5 border-b border-gray-800 last:border-0">
      <span className="w-40 flex-shrink-0 text-xs font-medium text-gray-400 pt-0.5 flex items-center gap-1">
        {label}
        {locked && <span title="Requires elevated permission">🔒</span>}
      </span>
      {editing && !locked && onChange ? (
        <input
          type={inputType}
          value={value}
          onChange={e => onChange(e.target.value)}
          className="flex-1 bg-gray-900 text-gray-100 rounded px-2 py-1 text-sm outline-none focus:ring-1 focus:ring-amber-500 border border-gray-700"
        />
      ) : (
        <span className="flex-1 text-sm text-gray-200">{value || '—'}</span>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tab content components
// ---------------------------------------------------------------------------

function OverviewTab({
  org,
  notes,
  activity,
  activityLoading,
  onSwitchTab,
}: {
  org: OrgDetail;
  notes: Note[];
  activity: AuditEntry[];
  activityLoading: boolean;
  onSwitchTab: (tab: string) => void;
}) {
  const recentNotes = notes.slice(0, 2);
  const recentActivity = activity.slice(0, 5);

  return (
    <div className="space-y-6">
      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <StatCard label="Volunteers" value={org.volunteer_count ?? 0} />
        <StatCard label="Events" value={org.event_count ?? 0} />
        <StatCard label="Pending Apps" value={org.pending_applications ?? 0} />
        <StatCard label="Total Hours" value={org.total_hours ?? 0} />
      </div>

      {/* Recent notes */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-gray-300">Recent Notes</h3>
          <button
            onClick={() => onSwitchTab('notes')}
            className="text-xs text-amber-400 hover:text-amber-300 transition-colors"
          >
            View all &rarr;
          </button>
        </div>
        {recentNotes.length === 0 ? (
          <p className="text-sm text-gray-500 italic">No notes yet.</p>
        ) : (
          <div className="space-y-2">
            {recentNotes.map(note => (
              <div
                key={note.id}
                className="bg-gray-800 border border-gray-700 rounded-lg px-4 py-3 text-sm text-gray-300"
              >
                {note.is_important && (
                  <span className="inline-block mb-1 rounded-full bg-amber-900 text-amber-300 px-2 py-0.5 text-xs font-medium mr-2">
                    Important
                  </span>
                )}
                <p>{note.content}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Recent activity */}
      <div>
        <h3 className="text-sm font-semibold text-gray-300 mb-3">Recent Activity</h3>
        <AuditLogTable entries={recentActivity} loading={activityLoading} />
      </div>
    </div>
  );
}

function NonprofitSection({ org, onRevoked }: { org: OrgDetail; onRevoked: () => void }) {
  const { canDo } = useStaffAuth();
  const canEditBilling = canDo('orgs.edit_billing');
  const [revoking, setRevoking] = useState(false);
  const [revokeError, setRevokeError] = useState('');
  const [showConfirm, setShowConfirm] = useState(false);

  if (!org.is_nonprofit) return null;

  const handleRevoke = async () => {
    setRevoking(true);
    setRevokeError('');
    try {
      await staffApi.delete(`/staff/orgs/${org.id}/tax-exempt`);
      setShowConfirm(false);
      onRevoked();
    } catch (err) {
      setRevokeError(err instanceof StaffApiError ? err.message : 'Failed to revoke. Please try again.');
    } finally {
      setRevoking(false);
    }
  };

  return (
    <div className="bg-gray-800 rounded-lg border border-gray-700 p-5">
      <h3 className="text-sm font-semibold text-gray-300 mb-4">Nonprofit & Tax Status</h3>
      <div className="space-y-3">
        <div className="flex items-center justify-between py-2 border-b border-gray-700">
          <span className="text-sm text-gray-400">Nonprofit Organization</span>
          <span className="text-sm font-medium text-emerald-400">Yes</span>
        </div>
        <div className="flex items-center justify-between py-2 border-b border-gray-700">
          <span className="text-sm text-gray-400">501(c)(3) Determination</span>
          <span className={`text-sm font-medium ${org.has_501c ? 'text-emerald-400' : 'text-gray-500'}`}>
            {org.has_501c ? 'On file' : 'Not provided'}
          </span>
        </div>
        <div className="flex items-center justify-between py-2 border-b border-gray-700">
          <span className="text-sm text-gray-400">Tax Exempt Status</span>
          <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${org.tax_exempt ? 'bg-emerald-900/50 text-emerald-300' : 'bg-gray-700 text-gray-400'}`}>
            {org.tax_exempt ? '✓ Active' : 'Not active'}
          </span>
        </div>
        {org.ein_number && (
          <div className="flex items-center justify-between py-2 border-b border-gray-700">
            <span className="text-sm text-gray-400">EIN</span>
            <span className="text-sm font-mono text-gray-200">{org.ein_number}</span>
          </div>
        )}
        {org.tax_form_path && (
          <div className="flex items-center justify-between py-2 border-b border-gray-700">
            <span className="text-sm text-gray-400">IRS Determination Letter</span>
            <a
              href={org.tax_form_path}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-sm text-amber-400 hover:text-amber-300 font-medium transition-colors"
            >
              <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>
              </svg>
              View document
            </a>
          </div>
        )}
      </div>

      {/* Revoke tax-exempt */}
      {org.tax_exempt && canEditBilling && (
        <div className="mt-4 pt-4 border-t border-gray-700">
          {!showConfirm ? (
            <button
              onClick={() => setShowConfirm(true)}
              className="rounded-lg bg-red-900/40 hover:bg-red-900/70 border border-red-700/50 text-red-400 hover:text-red-300 text-sm font-medium px-4 py-2 transition-colors"
            >
              Remove Tax-Exempt Status
            </button>
          ) : (
            <div className="bg-red-950/40 border border-red-700/40 rounded-lg p-4 space-y-3">
              <p className="text-sm text-red-300 font-medium">Confirm removal</p>
              <p className="text-xs text-gray-400">This will remove tax-exempt billing status from this account. The org's 501(c)(3) file will remain on record. This action is logged.</p>
              {revokeError && <p className="text-xs text-red-400">{revokeError}</p>}
              <div className="flex items-center gap-2">
                <button
                  onClick={handleRevoke}
                  disabled={revoking}
                  className="rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-sm font-semibold px-4 py-1.5 transition-colors"
                >
                  {revoking ? 'Removing…' : 'Yes, remove'}
                </button>
                <button
                  onClick={() => { setShowConfirm(false); setRevokeError(''); }}
                  disabled={revoking}
                  className="rounded-lg bg-gray-700 hover:bg-gray-600 text-gray-300 text-sm px-4 py-1.5 transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function TrialSection({ org, onRefresh }: { org: OrgDetail; onRefresh: () => void }) {
  const { canDo } = useStaffAuth();
  const canManageTrial    = canDo('orgs.manage_trial');
  const canManageLifetime = canDo('orgs.manage_lifetime');

  // Extend trial state
  const [showExtend, setShowExtend] = useState(false);
  const [extendDays, setExtendDays] = useState(14);
  const [extendReason, setExtendReason] = useState('');
  const [extending, setExtending] = useState(false);
  const [extendError, setExtendError] = useState('');

  // Lifetime access state
  const [lifetimeMode, setLifetimeMode] = useState<'grant' | 'revoke' | null>(null);
  const [lifetimeReason, setLifetimeReason] = useState('');
  const [lifetimeSaving, setLifetimeSaving] = useState(false);
  const [lifetimeError, setLifetimeError] = useState('');

  const trialEnd = org.trial_end_date ? new Date(org.trial_end_date) : null;
  const trialExpired = trialEnd ? trialEnd < new Date() : false;
  const daysLeft = trialEnd ? Math.ceil((trialEnd.getTime() - Date.now()) / 86400000) : null;

  async function handleExtend(e: React.FormEvent) {
    e.preventDefault();
    if (extendDays < 1) return;
    setExtending(true);
    setExtendError('');
    try {
      await staffApi.post(`/orgs/${org.id}/trial-extension`, {
        days: extendDays,
        reason: extendReason.trim() || undefined,
      });
      setShowExtend(false);
      setExtendReason('');
      onRefresh();
    } catch (err: unknown) {
      setExtendError((err as { data?: { error?: string } })?.data?.error ?? 'Failed to extend trial');
    } finally {
      setExtending(false);
    }
  }

  async function handleLifetime(e: React.FormEvent) {
    e.preventDefault();
    if (!lifetimeMode) return;
    setLifetimeSaving(true);
    setLifetimeError('');
    try {
      if (lifetimeMode === 'grant') {
        await staffApi.post(`/orgs/${org.id}/lifetime-access`, { reason: lifetimeReason.trim() || undefined });
      } else {
        await staffApi.delete(`/orgs/${org.id}/lifetime-access`);
      }
      setLifetimeMode(null);
      setLifetimeReason('');
      onRefresh();
    } catch (err: unknown) {
      setLifetimeError((err as { data?: { error?: string } })?.data?.error ?? `Failed to ${lifetimeMode} lifetime access`);
    } finally {
      setLifetimeSaving(false);
    }
  }

  if (!canManageTrial && !canManageLifetime) return null;

  const newTrialEnd = trialEnd
    ? new Date(Math.max(Date.now(), trialEnd.getTime()) + extendDays * 86400000)
    : new Date(Date.now() + extendDays * 86400000);

  return (
    <div className="bg-gray-800 rounded-lg border border-gray-700 p-5">
      <h3 className="text-sm font-semibold text-gray-300 mb-4">Trial &amp; Access</h3>

      {/* Current status */}
      <div className="space-y-2 mb-4">
        <div className="flex items-center justify-between py-2 border-b border-gray-700">
          <span className="text-sm text-gray-400">Lifetime Access</span>
          {org.lifetime_access
            ? <span className="text-sm font-medium text-emerald-400">Active</span>
            : <span className="text-sm text-gray-500">—</span>}
        </div>
        <div className="flex items-center justify-between py-2 border-b border-gray-700">
          <span className="text-sm text-gray-400">Trial End Date</span>
          {trialEnd ? (
            <span className={`text-sm font-medium ${trialExpired ? 'text-red-400' : daysLeft !== null && daysLeft <= 3 ? 'text-red-400' : daysLeft !== null && daysLeft <= 7 ? 'text-amber-400' : 'text-gray-200'}`}>
              {formatDate(org.trial_end_date!)}
              {trialExpired ? ' (expired)' : daysLeft !== null ? ` (${daysLeft}d left)` : ''}
            </span>
          ) : <span className="text-sm text-gray-500">—</span>}
        </div>
        {(org.trial_extended_count ?? 0) > 0 && (
          <div className="flex items-center justify-between py-2 border-b border-gray-700">
            <span className="text-sm text-gray-400">Times Extended</span>
            <span className="text-sm text-gray-300">{org.trial_extended_count}×</span>
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="flex flex-wrap gap-2">
        {canManageTrial && !org.lifetime_access && (
          <button
            onClick={() => { setShowExtend(true); setExtendError(''); }}
            className="rounded-lg bg-amber-900/40 hover:bg-amber-900/70 border border-amber-700/50 text-amber-400 hover:text-amber-300 text-sm font-medium px-4 py-2 transition-colors"
          >
            Extend Trial
          </button>
        )}
        {canManageLifetime && !org.lifetime_access && (
          <button
            onClick={() => { setLifetimeMode('grant'); setLifetimeReason(''); setLifetimeError(''); }}
            className="rounded-lg bg-emerald-900/40 hover:bg-emerald-900/70 border border-emerald-700/50 text-emerald-400 hover:text-emerald-300 text-sm font-medium px-4 py-2 transition-colors"
          >
            Grant Lifetime Access
          </button>
        )}
        {canManageLifetime && org.lifetime_access && (
          <button
            onClick={() => { setLifetimeMode('revoke'); setLifetimeReason(''); setLifetimeError(''); }}
            className="rounded-lg bg-red-900/40 hover:bg-red-900/70 border border-red-700/50 text-red-400 hover:text-red-300 text-sm font-medium px-4 py-2 transition-colors"
          >
            Revoke Lifetime Access
          </button>
        )}
      </div>

      {/* Extend trial form */}
      {showExtend && (
        <form onSubmit={handleExtend} className="mt-4 bg-gray-900 border border-gray-700 rounded-lg p-4 space-y-3">
          <p className="text-sm font-medium text-gray-300">Extend Trial Period</p>
          <div className="flex items-center gap-3">
            <label className="text-xs text-gray-400 w-24 flex-shrink-0">Days to add</label>
            <input
              type="number" min={1} max={365}
              value={extendDays}
              onChange={e => setExtendDays(Number(e.target.value))}
              className="w-24 bg-gray-800 border border-gray-700 rounded px-2 py-1 text-sm text-white focus:outline-none focus:border-amber-500"
            />
            <span className="text-xs text-gray-500">→ new end: {formatDate(newTrialEnd.toISOString())}</span>
          </div>
          <div className="flex items-center gap-3">
            <label className="text-xs text-gray-400 w-24 flex-shrink-0">Reason</label>
            <input
              type="text"
              value={extendReason}
              onChange={e => setExtendReason(e.target.value)}
              placeholder="e.g. Sales request, onboarding…"
              className="flex-1 bg-gray-800 border border-gray-700 rounded px-2 py-1 text-sm text-white focus:outline-none focus:border-amber-500"
            />
          </div>
          {extendError && <p className="text-xs text-red-400">{extendError}</p>}
          <div className="flex gap-2">
            <button
              type="submit" disabled={extending}
              className="rounded-lg bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white text-sm font-semibold px-4 py-1.5 transition-colors"
            >
              {extending ? 'Extending…' : 'Extend'}
            </button>
            <button
              type="button"
              onClick={() => { setShowExtend(false); setExtendError(''); }}
              className="rounded-lg bg-gray-700 hover:bg-gray-600 text-gray-300 text-sm px-4 py-1.5 transition-colors"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Lifetime access form */}
      {lifetimeMode && (
        <form onSubmit={handleLifetime} className={`mt-4 border rounded-lg p-4 space-y-3 ${lifetimeMode === 'grant' ? 'bg-emerald-950/30 border-emerald-700/40' : 'bg-red-950/30 border-red-700/40'}`}>
          <p className={`text-sm font-medium ${lifetimeMode === 'grant' ? 'text-emerald-300' : 'text-red-300'}`}>
            {lifetimeMode === 'grant' ? 'Grant Lifetime Access' : 'Revoke Lifetime Access'}
          </p>
          <p className="text-xs text-gray-400">
            {lifetimeMode === 'grant'
              ? 'This org will have permanent free access. Action is audited and reversible.'
              : 'Lifetime access will be removed. The org returns to their plan status.'}
          </p>
          <div className="flex items-center gap-3">
            <label className="text-xs text-gray-400 w-24 flex-shrink-0">
              Reason {lifetimeMode === 'grant' ? '(required)' : '(optional)'}
            </label>
            <input
              type="text"
              required={lifetimeMode === 'grant'}
              value={lifetimeReason}
              onChange={e => setLifetimeReason(e.target.value)}
              placeholder={lifetimeMode === 'grant' ? 'e.g. Investor deal, lifetime campaign…' : 'e.g. Org upgraded to paid plan…'}
              className="flex-1 bg-gray-800 border border-gray-700 rounded px-2 py-1 text-sm text-white focus:outline-none focus:border-amber-500"
            />
          </div>
          {lifetimeError && <p className="text-xs text-red-400">{lifetimeError}</p>}
          <div className="flex gap-2">
            <button
              type="submit" disabled={lifetimeSaving}
              className={`rounded-lg disabled:opacity-50 text-white text-sm font-semibold px-4 py-1.5 transition-colors ${lifetimeMode === 'grant' ? 'bg-emerald-600 hover:bg-emerald-500' : 'bg-red-600 hover:bg-red-500'}`}
            >
              {lifetimeSaving ? 'Saving…' : lifetimeMode === 'grant' ? 'Grant Access' : 'Revoke Access'}
            </button>
            <button
              type="button"
              onClick={() => { setLifetimeMode(null); setLifetimeError(''); }}
              className="rounded-lg bg-gray-700 hover:bg-gray-600 text-gray-300 text-sm px-4 py-1.5 transition-colors"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

function AccountTab({
  org,
  editingOrg,
  editFields,
  onFieldChange,
  saving,
  onSave,
  onCancel,
  onOrgRefresh,
}: {
  org: OrgDetail;
  editingOrg: boolean;
  editFields: Partial<OrgDetail>;
  onFieldChange: (key: keyof OrgDetail, value: string) => void;
  saving: boolean;
  onSave: () => void;
  onCancel: () => void;
  onOrgRefresh: () => void;
}) {
  const { canDo } = useStaffAuth();
  const canEditBasic = canDo('orgs.edit_basic');
  const canEditPlan = canDo('orgs.edit_plan');
  const canEditStatus = canDo('orgs.edit_status');

  const f = (key: keyof OrgDetail) => String((editingOrg ? editFields[key] ?? org[key] : org[key]) ?? '');

  return (
    <div className="space-y-6 max-w-2xl">
      {/* Org info */}
      <div className="bg-gray-800 rounded-lg border border-gray-700 p-5">
        <h3 className="text-sm font-semibold text-gray-300 mb-4">Organization Info</h3>
        <FieldRow
          label="Org Name"
          value={f('org_name')}
          editing={editingOrg && canEditBasic}
          locked={!canEditBasic}
          onChange={v => onFieldChange('org_name', v)}
        />
        <FieldRow label="Account Email" value={f('email')} editing={false} />
        <FieldRow
          label="Contact Name"
          value={f('contact_name')}
          editing={editingOrg && canEditBasic}
          locked={!canEditBasic}
          onChange={v => onFieldChange('contact_name', v)}
        />
        <FieldRow
          label="Contact Email"
          value={f('contact_email')}
          editing={editingOrg && canEditBasic}
          locked={!canEditBasic}
          onChange={v => onFieldChange('contact_email', v)}
        />
      </div>

      {/* Plan */}
      <div className="bg-gray-800 rounded-lg border border-gray-700 p-5">
        <h3 className="text-sm font-semibold text-gray-300 mb-4 flex items-center gap-1">
          Plan
          {!canEditPlan && <span title="Requires orgs.edit_plan">🔒</span>}
        </h3>
        {editingOrg && canEditPlan ? (
          <select
            value={f('plan')}
            onChange={e => onFieldChange('plan', e.target.value)}
            className="bg-gray-900 text-gray-100 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-amber-500 border border-gray-700"
          >
            {PLAN_OPTIONS.map(p => (
              <option key={p} value={p}>
                {p.charAt(0).toUpperCase() + p.slice(1)}
              </option>
            ))}
          </select>
        ) : (
          <span
            className={`rounded-full px-3 py-1 text-sm font-medium ${PLAN_BADGE[org.plan] ?? 'bg-gray-700 text-gray-300'}`}
          >
            {org.plan}
          </span>
        )}
      </div>

      {/* Status */}
      <div className="bg-gray-800 rounded-lg border border-gray-700 p-5">
        <h3 className="text-sm font-semibold text-gray-300 mb-4 flex items-center gap-1">
          Status
          {!canEditStatus && <span title="Requires orgs.edit_status">🔒</span>}
        </h3>
        {editingOrg && canEditStatus ? (
          <select
            value={f('status')}
            onChange={e => onFieldChange('status', e.target.value)}
            className="bg-gray-900 text-gray-100 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-amber-500 border border-gray-700"
          >
            {STATUS_OPTIONS.map(s => (
              <option key={s} value={s}>
                {s.charAt(0).toUpperCase() + s.slice(1)}
              </option>
            ))}
          </select>
        ) : (
          <span
            className={`rounded-full px-3 py-1 text-sm font-medium ${STATUS_BADGE[org.status] ?? 'bg-gray-700 text-gray-400'}`}
          >
            {org.status}
          </span>
        )}
      </div>

      {/* Nonprofit & Tax Status */}
      <NonprofitSection org={org} onRevoked={onOrgRefresh} />

      {/* Trial & Access */}
      <TrialSection org={org} onRefresh={onOrgRefresh} />

      {/* Save / Cancel */}
      {editingOrg && (
        <div className="flex items-center gap-3">
          <button
            onClick={onSave}
            disabled={saving}
            className="rounded-lg bg-amber-500 hover:bg-amber-600 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold px-5 py-2 transition-colors"
          >
            {saving ? 'Saving…' : 'Save Changes'}
          </button>
          <button
            onClick={onCancel}
            disabled={saving}
            className="rounded-lg bg-gray-700 hover:bg-gray-600 disabled:opacity-50 text-gray-300 text-sm px-5 py-2 transition-colors"
          >
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}

function NotesTab({
  orgId,
  notes,
  notesLoading,
  notesError,
  deleteError,
  showNoteEditor,
  editingNote,
  onNewNote,
  onEditNote,
  onDeleteNote,
  onSaveNote,
  onCancelNote,
  currentStaffId,
}: {
  orgId: string;
  notes: Note[];
  notesLoading: boolean;
  notesError: string | null;
  deleteError: string | null;
  showNoteEditor: boolean;
  editingNote: Note | null;
  onNewNote: () => void;
  onEditNote: (note: Note) => void;
  onDeleteNote: (noteId: string) => void;
  onSaveNote: (note: Note) => void;
  onCancelNote: () => void;
  currentStaffId?: string;
}) {
  const { canDo } = useStaffAuth();

  return (
    <div className="space-y-4 max-w-3xl">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-gray-300">Notes</h3>
        <PermissionGate perm="notes.create">
          <button
            onClick={onNewNote}
            className="rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold px-3 py-1.5 transition-colors"
          >
            + New Note
          </button>
        </PermissionGate>
      </div>

      {/* Error banners */}
      {notesError && (
        <p className="text-sm text-red-400 bg-red-900/20 border border-red-800 rounded px-3 py-2">
          {notesError}
        </p>
      )}
      {deleteError && (
        <p className="text-sm text-red-400 bg-red-900/20 border border-red-800 rounded px-3 py-2">
          {deleteError}
        </p>
      )}

      {/* Note list */}
      {notesLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-20 bg-gray-800 rounded-lg border border-gray-700 animate-pulse" />
          ))}
        </div>
      ) : notes.length === 0 ? (
        <p className="text-sm text-gray-500 italic">No notes yet.</p>
      ) : (
        <div className="space-y-3">
          {notes.map(note => (
            <div
              key={note.id}
              className="bg-gray-800 border border-gray-700 rounded-lg p-4 space-y-2"
            >
              <div className="flex items-start gap-2">
                <p className="flex-1 text-sm text-gray-200">{note.content}</p>
                <div className="flex gap-2 flex-shrink-0">
                  {/* Edit: own notes OR edit_any */}
                  {(canDo('notes.edit_any') || (canDo('notes.edit_own') && note.author_id === currentStaffId)) && (
                    <button
                      onClick={() => onEditNote(note)}
                      className="text-xs text-gray-400 hover:text-gray-200 transition-colors"
                    >
                      Edit
                    </button>
                  )}
                  <PermissionGate perm="notes.delete">
                    <button
                      onClick={() => onDeleteNote(note.id)}
                      className="text-xs text-red-400 hover:text-red-300 transition-colors"
                    >
                      Delete
                    </button>
                  </PermissionGate>
                </div>
              </div>
              {/* Tags */}
              {(note.tags?.length ?? 0) > 0 && (
                <div className="flex flex-wrap gap-1">
                  {note.tags?.map(tag => (
                    <span
                      key={tag}
                      className="rounded-full bg-gray-700 text-gray-300 px-2 py-0.5 text-xs"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}
              {/* Footer */}
              <div className="flex items-center gap-2">
                {note.is_important && (
                  <span className="rounded-full bg-amber-900 text-amber-300 px-2 py-0.5 text-xs font-medium">
                    Important
                  </span>
                )}
                <span className="text-xs text-gray-500">
                  {note.author_name ?? 'Staff'} &middot; {formatDate(note.created_at)}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Note editor (inline) */}
      {(showNoteEditor || editingNote) && (
        <NoteEditor
          orgId={orgId}
          existingNote={editingNote ?? undefined}
          onSave={note => onSaveNote(note as Note)}
          onCancel={onCancelNote}
        />
      )}
    </div>
  );
}

function ActivityTab({
  activity,
  activityLoading,
  activityError,
}: {
  activity: AuditEntry[];
  activityLoading: boolean;
  activityError: string | null;
}) {
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const filtered = activity.filter(entry => {
    const ts = new Date(entry.timestamp).getTime();
    if (fromDate && ts < new Date(fromDate).getTime()) return false;
    if (toDate && ts > new Date(toDate + 'T23:59:59').getTime()) return false;
    return true;
  });

  return (
    <div className="space-y-4">
      {activityError && (
        <p className="text-sm text-red-400 bg-red-900/20 border border-red-800 rounded px-3 py-2">
          {activityError}
        </p>
      )}
      {/* Date filters */}
      <div className="flex items-center gap-3 flex-wrap">
        <label className="flex items-center gap-2 text-xs text-gray-400">
          From
          <input
            type="date"
            value={fromDate}
            onChange={e => setFromDate(e.target.value)}
            className="bg-gray-800 text-gray-200 rounded px-2 py-1 text-xs border border-gray-700 outline-none focus:ring-1 focus:ring-amber-500"
          />
        </label>
        <label className="flex items-center gap-2 text-xs text-gray-400">
          To
          <input
            type="date"
            value={toDate}
            onChange={e => setToDate(e.target.value)}
            className="bg-gray-800 text-gray-200 rounded px-2 py-1 text-xs border border-gray-700 outline-none focus:ring-1 focus:ring-amber-500"
          />
        </label>
        {(fromDate || toDate) && (
          <button
            onClick={() => { setFromDate(''); setToDate(''); }}
            className="text-xs text-gray-500 hover:text-gray-300 transition-colors"
          >
            Clear
          </button>
        )}
      </div>

      <AuditLogTable entries={filtered} loading={activityLoading} />
    </div>
  );
}

function BillingTab({
  org,
  editingOrg,
  editFields,
  onFieldChange,
}: {
  org: OrgDetail;
  editingOrg: boolean;
  editFields: Partial<OrgDetail>;
  onFieldChange: (key: keyof OrgDetail, value: string) => void;
}) {
  const { canDo } = useStaffAuth();
  const canViewSensitive = canDo('orgs.view_sensitive');
  const canEditBilling = canDo('orgs.edit_billing');

  if (!canViewSensitive) {
    return (
      <div className="flex items-center justify-center h-40 bg-gray-800 rounded-lg border border-gray-700">
        <div className="text-center text-gray-500">
          <p className="text-2xl mb-2">🔒</p>
          <p className="text-sm font-medium">Billing details require elevated access</p>
          <p className="text-xs mt-1">Requires: orgs.view_sensitive</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-2xl">
      {/* IDs */}
      <div className="bg-gray-800 rounded-lg border border-gray-700 p-5 space-y-3">
        <h3 className="text-sm font-semibold text-gray-300">Payment Provider</h3>
        <div className="space-y-2">
          <div className="flex items-center gap-3">
            <span className="text-xs text-gray-400 w-40">Stripe Customer ID</span>
            {org.stripe_customer_id ? (
              <CopyChip label="cus" value={org.stripe_customer_id} />
            ) : (
              <span className="text-sm text-gray-500">—</span>
            )}
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-gray-400 w-40">Subscription ID</span>
            {org.stripe_subscription_id ? (
              <CopyChip label="sub" value={org.stripe_subscription_id} />
            ) : (
              <span className="text-sm text-gray-500">—</span>
            )}
          </div>
        </div>
      </div>

      {/* Invoice history placeholder */}
      <div className="bg-gray-800 rounded-lg border border-gray-700 p-5">
        <h3 className="text-sm font-semibold text-gray-300 mb-2">Invoice History</h3>
        <p className="text-sm text-gray-500 italic">
          Invoice history will be available in a future update.
        </p>
      </div>

      {/* Custom Enterprise Price */}
      {(org.plan === 'impact' || editingOrg) && (
        <div className="bg-gray-800 rounded-lg border border-gray-700 p-5">
          <h3 className="text-sm font-semibold text-gray-300 mb-1 flex items-center gap-1">
            Enterprise Custom Price
            {!canEditBilling && <span title="Requires orgs.edit_billing">🔒</span>}
          </h3>
          <p className="text-xs text-gray-500 mb-3">Monthly amount charged to this org (in dollars). Yearly billing charges 12×.</p>
          {editingOrg && canEditBilling ? (
            <div className="flex items-center gap-2">
              <span className="text-gray-400 text-sm">$</span>
              <input
                type="number"
                min="0"
                step="1"
                placeholder="e.g. 299"
                value={
                  editFields.custom_price_cents !== undefined
                    ? (editFields.custom_price_cents != null ? String(Math.round((editFields.custom_price_cents as number) / 100)) : '')
                    : (org.custom_price_cents != null ? String(Math.round(org.custom_price_cents / 100)) : '')
                }
                onChange={e => {
                  const dollars = e.target.value;
                  const cents = dollars === '' ? null : Math.round(parseFloat(dollars) * 100);
                  onFieldChange('custom_price_cents', cents as any);
                }}
                className="w-36 bg-gray-900 text-gray-100 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-amber-500 border border-gray-700"
              />
              <span className="text-gray-400 text-sm">/ month</span>
            </div>
          ) : (
            <p className="text-sm text-gray-300">
              {org.custom_price_cents != null
                ? <span className="font-semibold text-amber-400">${(org.custom_price_cents / 100).toLocaleString('en-US', { minimumFractionDigits: 0 })}/mo</span>
                : <span className="text-gray-500 italic">Not set — customer cannot check out until this is configured.</span>
              }
            </p>
          )}
        </div>
      )}

      {/* Billing info */}
      <div className="bg-gray-800 rounded-lg border border-gray-700 p-5">
        <h3 className="text-sm font-semibold text-gray-300 mb-3 flex items-center gap-1">
          Billing Info
          {!canEditBilling && <span title="Requires orgs.edit_billing">🔒</span>}
        </h3>
        {editingOrg && canEditBilling ? (
          <textarea
            value={String(editFields.billing_info ?? org.billing_info ?? '')}
            onChange={e => onFieldChange('billing_info', e.target.value)}
            rows={4}
            className="w-full bg-gray-900 text-gray-100 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-amber-500 border border-gray-700 resize-y"
          />
        ) : (
          <p className="text-sm text-gray-300 whitespace-pre-wrap">
            {org.billing_info || <span className="text-gray-500 italic">No billing info recorded.</span>}
          </p>
        )}
      </div>
    </div>
  );
}

function SessionsTab({ activity, loading }: { activity: AuditEntry[]; loading: boolean }) {
  const staffSessions = activity.filter(e => e.source === 'staff');

  // Attempt to pair sessions by heuristic: consecutive staff entries that look like session start/end
  // Surface them as a simple table since we don't have a dedicated sessions endpoint
  return (
    <div className="space-y-4">
      <p className="text-xs text-gray-500">
        Showing staff-initiated activity entries. Dedicated session tracking will be available in a
        future update.
      </p>
      <div className="overflow-x-auto rounded-lg border border-gray-700">
        <table className="w-full text-sm text-gray-300">
          <thead>
            <tr className="bg-gray-800 text-gray-400 text-xs uppercase tracking-wider">
              <th className="px-4 py-3 text-left">Staff Member</th>
              <th className="px-4 py-3 text-left">Mode / Action</th>
              <th className="px-4 py-3 text-left">Start Time</th>
              <th className="px-4 py-3 text-left">Outcome</th>
            </tr>
          </thead>
          <tbody className="bg-gray-900 divide-y divide-gray-800">
            {loading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <tr key={i} className="border-t border-gray-700">
                  {Array.from({ length: 4 }).map((__, j) => (
                    <td key={j} className="px-4 py-3">
                      <div className="h-3 bg-gray-700 rounded animate-pulse" style={{ width: '70%' }} />
                    </td>
                  ))}
                </tr>
              ))
            ) : staffSessions.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-10 text-center text-gray-500">
                  No staff sessions recorded.
                </td>
              </tr>
            ) : (
              staffSessions.map(entry => (
                <tr key={entry.id} className="hover:bg-gray-800 transition-colors">
                  <td className="px-4 py-3 text-gray-200">{entry.actor}</td>
                  <td className="px-4 py-3 text-gray-300">{entry.action}</td>
                  <td className="px-4 py-3 text-gray-400 whitespace-nowrap">
                    {new Date(entry.timestamp).toLocaleString('en-US', {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </td>
                  <td className="px-4 py-3">
                    {entry.outcome === 'success' ? (
                      <span className="text-green-400 text-xs">✓ success</span>
                    ) : entry.outcome === 'denied' ? (
                      <span className="text-red-400 text-xs">✗ denied</span>
                    ) : (
                      <span className="text-amber-400 text-xs">⚠ error</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------

const VALID_TABS = ['overview', 'account', 'notes', 'activity', 'billing', 'sessions', 'addons'];

// ---------------------------------------------------------------------------
// Add-ons tab
// ---------------------------------------------------------------------------

interface AddonIntakeSummary {
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  eventGoal: string;
  estimatedVolunteerCount: number | null;
  supportTopics: string[];
  preferredTimes: string;
  notes: string;
  submittedAt: string;
}

interface AddonPurchaseRow {
  id: string;
  eventId: string;
  eventTitle: string;
  addonType: string;
  addonName: string;
  priceCents: number;
  currency: string;
  paymentStatus: string;
  paymentProvider: string | null;
  status: string;
  planTier: string;
  purchasedAt: string | null;
  purchasedByName: string;
  purchasedByEmail: string;
  intake: AddonIntakeSummary | null;
}

const ADDON_STATUS_LABELS: Record<string, string> = {
  purchased:            'Purchased',
  intake_submitted:     'Details Submitted',
  scheduling_requested: 'Scheduling',
  scheduled:            'Scheduled',
  completed:            'Completed',
  canceled:             'Canceled',
  follow_up_scheduled:  'Follow-up Scheduled',
  follow_up_completed:  'Follow-up Complete',
};

const ADDON_STATUS_COLORS: Record<string, string> = {
  purchased:            'bg-blue-900 text-blue-200',
  intake_submitted:     'bg-violet-900 text-violet-200',
  scheduling_requested: 'bg-amber-900 text-amber-200',
  scheduled:            'bg-green-900 text-green-200',
  completed:            'bg-emerald-900 text-emerald-200',
  canceled:             'bg-gray-800 text-gray-400',
  follow_up_scheduled:  'bg-blue-900 text-blue-200',
  follow_up_completed:  'bg-emerald-900 text-emerald-200',
};

const PLAN_TIER_COLORS: Record<string, string> = {
  launch: 'bg-gray-700 text-gray-300',
  flow:   'bg-blue-900 text-blue-200',
  impact: 'bg-purple-900 text-purple-200',
};

const BASE_WORKFLOW_STATUSES = ['purchased', 'intake_submitted', 'scheduling_requested', 'scheduled', 'completed', 'canceled'];
const FOLLOW_UP_STATUSES = ['follow_up_scheduled', 'follow_up_completed'];

function AddonsTab({ orgId }: { orgId: string }) {
  const [addons, setAddons] = useState<AddonPurchaseRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  useEffect(() => {
    if (!orgId) return;
    setLoading(true);
    staffApi.get(`/orgs/${orgId}/addons`)
      .then(res => setAddons((res as unknown as { data: AddonPurchaseRow[] }).data || []))
      .catch(() => setError('Failed to load add-ons.'))
      .finally(() => setLoading(false));
  }, [orgId]);

  async function handleStatusChange(purchaseId: string, newStatus: string) {
    setUpdatingId(purchaseId);
    try {
      await staffApi.patch(`/orgs/${orgId}/addons/${purchaseId}/status`, { status: newStatus });
      setAddons(prev => prev.map(a => a.id === purchaseId ? { ...a, status: newStatus } : a));
    } catch {
      setError('Failed to update status.');
    } finally {
      setUpdatingId(null);
    }
  }

  if (loading) return (
    <div className="space-y-2 animate-pulse">
      {[1, 2, 3].map(i => <div key={i} className="h-14 bg-gray-800 rounded" />)}
    </div>
  );

  if (error) return <p className="text-red-400 text-sm">{error}</p>;

  if (!addons.length) return (
    <div className="text-center py-12 text-gray-500">
      <p className="text-sm">No add-on purchases yet for this organization.</p>
    </div>
  );

  return (
    <div className="space-y-2">
      {addons.map(addon => (
        <div key={addon.id} className="bg-gray-800 rounded-lg border border-gray-700 overflow-hidden">
          <div className="px-4 py-3 flex flex-wrap items-center gap-3">
            {/* Event + addon name */}
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-gray-100 truncate">{addon.eventTitle}</p>
              <p className="text-xs text-gray-400">{addon.addonName} &middot; {addon.purchasedByName}</p>
            </div>
            {/* Plan tier badge */}
            <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${PLAN_TIER_COLORS[addon.planTier] || 'bg-gray-700 text-gray-300'}`}>
              {addon.planTier || 'launch'}
            </span>
            {/* Status badge */}
            <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${ADDON_STATUS_COLORS[addon.status] || 'bg-gray-700 text-gray-300'}`}>
              {ADDON_STATUS_LABELS[addon.status] || addon.status}
            </span>
            {/* Status update select */}
            <select
              value={addon.status}
              disabled={updatingId === addon.id}
              onChange={e => handleStatusChange(addon.id, e.target.value)}
              className="bg-gray-900 text-gray-100 text-xs border border-gray-700 rounded px-2 py-1 focus:outline-none focus:ring-1 focus:ring-amber-500 disabled:opacity-50"
            >
              {[...BASE_WORKFLOW_STATUSES, ...(addon.planTier === 'impact' ? FOLLOW_UP_STATUSES : [])].map(s => (
                <option key={s} value={s}>{ADDON_STATUS_LABELS[s] || s}</option>
              ))}
            </select>
            {/* Expand toggle */}
            {addon.intake && (
              <button
                type="button"
                onClick={() => setExpandedId(expandedId === addon.id ? null : addon.id)}
                className="text-xs text-gray-400 hover:text-gray-200 transition-colors whitespace-nowrap"
              >
                {expandedId === addon.id ? 'Hide details' : 'View intake'}
              </button>
            )}
            {/* Payment + date */}
            <div className="text-right text-xs text-gray-500 whitespace-nowrap">
              <p>${(addon.priceCents / 100).toFixed(2)} &middot; {addon.paymentStatus}</p>
              {addon.purchasedAt && (
                <p>{new Date(addon.purchasedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</p>
              )}
            </div>
          </div>
          {/* Expanded intake */}
          {expandedId === addon.id && addon.intake && (
            <div className="border-t border-gray-700 bg-gray-900/50 px-4 py-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div><p className="text-gray-500 mb-0.5">Contact</p><p className="text-gray-200">{addon.intake.contactName} &middot; {addon.intake.contactEmail}</p></div>
              {addon.intake.contactPhone && <div><p className="text-gray-500 mb-0.5">Phone</p><p className="text-gray-200">{addon.intake.contactPhone}</p></div>}
              {addon.intake.estimatedVolunteerCount && <div><p className="text-gray-500 mb-0.5">Volunteers</p><p className="text-gray-200">~{addon.intake.estimatedVolunteerCount}</p></div>}
              <div className="sm:col-span-2"><p className="text-gray-500 mb-0.5">Event goal</p><p className="text-gray-200">{addon.intake.eventGoal}</p></div>
              {addon.intake.supportTopics?.length > 0 && (
                <div className="sm:col-span-2"><p className="text-gray-500 mb-0.5">Help needed</p><div className="flex flex-wrap gap-1 mt-0.5">{addon.intake.supportTopics.map(t => <span key={t} className="bg-gray-700 text-gray-300 px-2 py-0.5 rounded-full text-xs">{t}</span>)}</div></div>
              )}
              {addon.intake.preferredTimes && <div className="sm:col-span-2"><p className="text-gray-500 mb-0.5">Preferred times</p><p className="text-gray-200">{addon.intake.preferredTimes}</p></div>}
              {addon.intake.notes && <div className="sm:col-span-2"><p className="text-gray-500 mb-0.5">Notes</p><p className="text-gray-200">{addon.intake.notes}</p></div>}
              <div><p className="text-gray-500 mb-0.5">Submitted</p><p className="text-gray-200">{formatDate(addon.intake.submittedAt)}</p></div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

export default function OrgWorkspacePage() {
  const router = useRouter();
  const { id } = router.query as { id: string };
  const { canDo, staffUser } = useStaffAuth();
  const { enterSupportView } = useSupportView();

  // Tab state — driven by URL hash
  const [activeTab, setActiveTab] = useState('overview');

  useEffect(() => {
    function syncTab() {
      const hash = window.location.hash.replace('#', '');
      if (VALID_TABS.includes(hash)) setActiveTab(hash);
    }
    syncTab();
    window.addEventListener('hashchange', syncTab);
    return () => window.removeEventListener('hashchange', syncTab);
  }, []);

  function handleTabChange(tab: string) {
    setActiveTab(tab);
    window.history.replaceState(null, '', `#${tab}`);
  }

  // Data state
  const [org, setOrg] = useState<OrgDetail | null>(null);
  const [orgLoading, setOrgLoading] = useState(true);
  const [orgError, setOrgError] = useState('');

  const [notes, setNotes] = useState<Note[]>([]);
  const [notesLoading, setNotesLoading] = useState(true);
  const [notesError, setNotesError] = useState<string | null>(null);

  const [activity, setActivity] = useState<AuditEntry[]>([]);
  const [activityLoading, setActivityLoading] = useState(true);
  const [activityError, setActivityError] = useState<string | null>(null);

  // Edit state
  const [editingOrg, setEditingOrg] = useState(false);
  const [editFields, setEditFields] = useState<Partial<OrgDetail>>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  // Note editor state
  const [showNoteEditor, setShowNoteEditor] = useState(false);
  const [editingNote, setEditingNote] = useState<Note | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Support view modal state
  const [showSupportModal, setShowSupportModal] = useState(false);
  const [supportReason, setSupportReason] = useState('');
  const [supportViewError, setSupportViewError] = useState<string | null>(null);
  const [supportViewLoading, setSupportViewLoading] = useState(false);

  // Delete org state
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteOrgError, setDeleteOrgError] = useState<string | null>(null);
  const isSystemOwner = (staffUser as unknown as { isSystemOwner?: boolean })?.isSystemOwner === true || staffUser?.roleId === 'role_owner';

  // Fetch org
  const fetchOrg = useCallback(async () => {
    if (!id) return;
    setOrgLoading(true);
    setOrgError('');
    try {
      const data = await staffApi.get(`/orgs/${id}`) as { org: OrgDetail };
      setOrg(data.org);
    } catch (err: unknown) {
      setOrgError(err instanceof Error ? err.message : 'Failed to load organization.');
    } finally {
      setOrgLoading(false);
    }
  }, [id]);

  // Fetch notes
  const fetchNotes = useCallback(async () => {
    if (!id) return;
    setNotesLoading(true);
    setNotesError(null);
    try {
      const data = await staffApi.get(`/orgs/${id}/notes?page=1`) as { notes: Note[] };
      setNotes(data.notes ?? []);
    } catch {
      setNotesError('Failed to load notes. Please refresh.');
    } finally {
      setNotesLoading(false);
    }
  }, [id]);

  // Fetch activity
  const fetchActivity = useCallback(async () => {
    if (!id) return;
    setActivityLoading(true);
    setActivityError(null);
    try {
      const data = await staffApi.get(`/orgs/${id}/activity`) as { activity: AuditEntry[] };
      setActivity(data.activity ?? []);
    } catch {
      setActivityError('Failed to load activity. Please refresh.');
    } finally {
      setActivityLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (id) {
      fetchOrg();
      fetchNotes();
      fetchActivity();
    }
  }, [id, fetchOrg, fetchNotes, fetchActivity]);

  // ---- Edit handlers ----
  function handleEditFieldChange(key: keyof OrgDetail, value: string) {
    setEditFields(prev => ({ ...prev, [key]: value }));
  }

  function handleStartEdit() {
    if (!org) return;
    setEditFields({
      org_name: org.org_name,
      contact_name: org.contact_name ?? '',
      contact_email: org.contact_email ?? '',
      plan: org.plan,
      status: org.status,
      billing_info: org.billing_info ?? '',
    });
    setEditingOrg(true);
    setSaveError('');
    handleTabChange('account');
  }

  function handleCancelEdit() {
    setEditingOrg(false);
    setEditFields({});
    setSaveError('');
  }

  async function handleSaveOrg() {
    if (!org || !id) return;
    setSaving(true);
    setSaveError('');
    try {
      const updates: Record<string, unknown> = {};
      if (canDo('orgs.edit_basic')) {
        if (editFields.org_name !== undefined) updates.org_name = editFields.org_name;
        if (editFields.contact_name !== undefined) updates.contact_name = editFields.contact_name;
        if (editFields.contact_email !== undefined) updates.contact_email = editFields.contact_email;
      }
      if (canDo('orgs.edit_plan') && editFields.plan !== undefined) updates.plan = editFields.plan;
      if (canDo('orgs.edit_status') && editFields.status !== undefined) updates.status = editFields.status;
      if (canDo('orgs.edit_billing') && editFields.billing_info !== undefined) updates.billing_info = editFields.billing_info;

      const result = await staffApi.patch(`/orgs/${id}`, updates) as { org: OrgDetail };
      setOrg(result.org ?? { ...org, ...updates });
      setEditingOrg(false);
      setEditFields({});
    } catch (err: unknown) {
      setSaveError(err instanceof Error ? err.message : 'Failed to save changes.');
    } finally {
      setSaving(false);
    }
  }

  // ---- Note handlers ----
  function handleSaveNote(note: Note) {
    setNotes(prev => {
      const existing = prev.findIndex(n => n.id === note.id);
      if (existing >= 0) {
        const next = [...prev];
        next[existing] = note;
        return next;
      }
      return [note, ...prev];
    });
    setShowNoteEditor(false);
    setEditingNote(null);
  }

  async function handleDeleteNote(noteId: string) {
    if (!id) return;
    setDeleteError(null);
    try {
      await staffApi.delete(`/orgs/${id}/notes/${noteId}`);
      setNotes(prev => prev.filter(n => n.id !== noteId));
    } catch {
      setDeleteError('Failed to delete note. Please try again.');
    }
  }

  // ---- Delete org ----
  async function handleDeleteOrg() {
    if (!org || !id) return;
    setDeleting(true);
    setDeleteOrgError(null);
    try {
      await staffApi.delete(`/orgs/${id}`);
      router.push('/staff/orgs');
    } catch (err: unknown) {
      setDeleteOrgError(err instanceof Error ? err.message : 'Failed to delete organization.');
      setDeleting(false);
    }
  }

  // ---- Support view ----
  function handleOpenSupportModal() {
    setSupportReason('');
    setSupportViewError(null);
    setShowSupportModal(true);
  }

  async function handleConfirmSupportView() {
    if (!org || !supportReason.trim()) return;
    setSupportViewLoading(true);
    setSupportViewError(null);
    try {
      const result = await staffApi.post('/support/enter', {
        orgId: org.id,
        mode: 'support',
        reason: supportReason.trim(),
      }) as { sessionId: string; orgId: string; orgName: string; mode: string };

      const { orgToken } = await staffApi.post('/support/impersonate', {
        orgId: org.id,
        supportSessionId: result.sessionId,
      }) as { orgToken: string };

      enterSupportView({
        sessionId: result.sessionId,
        orgId: result.orgId,
        orgName: result.orgName,
        mode: 'support',
        startedAt: new Date().toISOString(),
      }, orgToken);

      window.location.href = `/staff/support/${result.orgId}`;
    } catch {
      setSupportViewError('Failed to enter support view. Please try again.');
    } finally {
      setSupportViewLoading(false);
    }
  }

  // ---- Loading / error states ----
  if (orgLoading) {
    return (
      <StaffLayout requiredPerm="orgs.view">
        <div className="flex items-center justify-center h-64 text-gray-500">Loading…</div>
      </StaffLayout>
    );
  }

  if (orgError || !org) {
    return (
      <StaffLayout requiredPerm="orgs.view">
        <div className="max-w-xl mx-auto mt-16 text-center">
          <p className="text-red-400 bg-red-900/20 border border-red-800 rounded-lg px-4 py-3 text-sm">
            {orgError || 'Organization not found.'}
          </p>
          <button
            onClick={() => router.push('/staff/orgs')}
            className="mt-4 text-sm text-gray-400 hover:text-gray-200 underline"
          >
            Back to Organizations
          </button>
        </div>
      </StaffLayout>
    );
  }

  return (
    <StaffLayout requiredPerm="orgs.view">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* ---------------------------------------------------------------- */}
        {/* Header                                                            */}
        {/* ---------------------------------------------------------------- */}
        <div className="bg-gray-800 rounded-lg border border-gray-700 p-6">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
            {/* Left — org info */}
            <div className="space-y-2">
              <div className="flex items-center gap-3 flex-wrap">
                <h1 className="text-2xl font-bold text-gray-100">{org.org_name}</h1>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${PLAN_BADGE[org.plan] ?? 'bg-gray-700 text-gray-300'}`}
                >
                  {org.plan}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGE[org.status] ?? 'bg-gray-700 text-gray-400'}`}
                >
                  {org.status}
                </span>
                {org.lifetime_access && (
                  <span className="rounded-full px-2.5 py-0.5 text-xs font-medium bg-emerald-900/60 text-emerald-300 border border-emerald-700/40">
                    Lifetime Access
                  </span>
                )}
                {!org.lifetime_access && org.trial_end_date && (() => {
                  const end = new Date(org.trial_end_date);
                  const now = new Date();
                  const expired = end < now;
                  const daysLeft = Math.ceil((end.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
                  if (expired) {
                    return (
                      <span className="rounded-full px-2.5 py-0.5 text-xs font-medium bg-red-900/60 text-red-300 border border-red-700/40">
                        Trial expired {formatDate(org.trial_end_date)}
                      </span>
                    );
                  }
                  const urgency = daysLeft <= 3 ? 'bg-red-900/60 text-red-300 border-red-700/40' : daysLeft <= 7 ? 'bg-amber-900/60 text-amber-300 border-amber-700/40' : 'bg-yellow-900/60 text-yellow-300 border-yellow-700/40';
                  return (
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium border ${urgency}`}>
                      Trial ends {formatDate(org.trial_end_date)} ({daysLeft}d left)
                    </span>
                  );
                })()}
              </div>

              <p className="text-sm text-gray-400">
                {org.owner_name ?? org.contact_name ?? '—'}
                {(org.owner_email ?? org.contact_email) && (
                  <span className="ml-2 text-gray-500">
                    &lt;{org.owner_email ?? org.contact_email}&gt;
                  </span>
                )}
              </p>

              <div className="flex items-center gap-3 flex-wrap">
                <CopyChip label="ID" value={org.id} />
                <span className="text-xs text-gray-500">
                  Joined {formatDate(org.created_at)}
                </span>
              </div>
            </div>

            {/* Right — actions */}
            <div className="flex flex-col items-end gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <a
                  href={`/api/staff/reports/org/${id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-300 text-sm px-4 py-2 transition-colors border border-gray-700 whitespace-nowrap"
                >
                  Download PDF
                </a>
                <Link
                  href={`/staff/crm/${id}`}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-700 text-xs text-gray-300 hover:border-amber-500 hover:text-amber-400 transition-colors"
                >
                  View CRM Profile →
                </Link>
                <PermissionGate perm="support.view_mode">
                  <button
                    onClick={handleOpenSupportModal}
                    className="rounded-lg bg-gray-700 hover:bg-gray-600 text-gray-200 text-sm px-4 py-2 transition-colors"
                  >
                    Enter Support View
                  </button>
                </PermissionGate>
                <PermissionGate perm="orgs.edit_basic">
                  <button
                    onClick={handleStartEdit}
                    disabled={editingOrg}
                    className="rounded-lg bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white text-sm font-semibold px-4 py-2 transition-colors"
                  >
                    Edit Org
                  </button>
                </PermissionGate>
                {isSystemOwner && (
                  <button
                    onClick={() => { setDeleteConfirmText(''); setDeleteOrgError(null); setShowDeleteModal(true); }}
                    className="rounded-lg bg-red-900/60 hover:bg-red-800 border border-red-700 text-red-300 text-sm font-semibold px-4 py-2 transition-colors"
                  >
                    Delete Org
                  </button>
                )}
              </div>
              {supportViewError && (
                <p className="text-sm text-red-400 bg-red-900/20 border border-red-800 rounded px-3 py-2">
                  {supportViewError}
                </p>
              )}
            </div>
          </div>

          {saveError && (
            <p className="mt-3 text-sm text-red-400 bg-red-900/20 border border-red-800 rounded px-3 py-2">
              {saveError}
            </p>
          )}
        </div>

        {/* ---------------------------------------------------------------- */}
        {/* Tabs                                                              */}
        {/* ---------------------------------------------------------------- */}
        <div className="bg-gray-800 rounded-lg border border-gray-700 overflow-hidden">
          <OrgWorkspaceTabs activeTab={activeTab} onTabChange={handleTabChange} />

          <div className="p-6">
            {activeTab === 'overview' && (
              <OverviewTab
                org={org}
                notes={notes}
                activity={activity}
                activityLoading={activityLoading}
                onSwitchTab={handleTabChange}
              />
            )}

            {activeTab === 'account' && (
              <AccountTab
                org={org}
                editingOrg={editingOrg}
                editFields={editFields}
                onFieldChange={handleEditFieldChange}
                saving={saving}
                onSave={handleSaveOrg}
                onCancel={handleCancelEdit}
                onOrgRefresh={fetchOrg}
              />
            )}

            {activeTab === 'notes' && (
              <NotesTab
                orgId={id}
                notes={notes}
                notesLoading={notesLoading}
                notesError={notesError}
                deleteError={deleteError}
                showNoteEditor={showNoteEditor}
                editingNote={editingNote}
                onNewNote={() => { setShowNoteEditor(true); setEditingNote(null); setDeleteError(null); }}
                onEditNote={note => { setEditingNote(note); setShowNoteEditor(false); setDeleteError(null); }}
                onDeleteNote={handleDeleteNote}
                onSaveNote={handleSaveNote}
                onCancelNote={() => { setShowNoteEditor(false); setEditingNote(null); }}
                currentStaffId={staffUser?.staffId}
              />
            )}

            {activeTab === 'activity' && (
              <ActivityTab activity={activity} activityLoading={activityLoading} activityError={activityError} />
            )}

            {activeTab === 'billing' && (
              <BillingTab
                org={org}
                editingOrg={editingOrg}
                editFields={editFields}
                onFieldChange={handleEditFieldChange}
              />
            )}

            {activeTab === 'sessions' && (
              <SessionsTab activity={activity} loading={activityLoading} />
            )}

            {activeTab === 'addons' && id && (
              <AddonsTab orgId={id as string} />
            )}
          </div>
        </div>
      </div>

      {/* ---------------------------------------------------------------- */}
      {/* Enter Support View Modal                                          */}
      {/* ---------------------------------------------------------------- */}
      {showSupportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-gray-900 border border-gray-700 rounded-xl shadow-2xl w-full max-w-md mx-4 p-6 space-y-5">
            <div>
              <h2 className="text-lg font-semibold text-gray-100">Enter Support View</h2>
              <p className="text-sm text-gray-400 mt-1">
                You are about to enter support view for <strong className="text-gray-200">{org.org_name}</strong>.
                All actions will be logged.
              </p>
            </div>

            {/* Reason */}
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-gray-400 uppercase tracking-wider">
                Reason <span className="text-red-400">*</span>
              </label>
              <textarea
                value={supportReason}
                onChange={e => setSupportReason(e.target.value)}
                placeholder="Brief description of why you are entering support view…"
                rows={3}
                className="w-full bg-gray-800 text-gray-100 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-amber-500 border border-gray-700 resize-none placeholder-gray-600"
              />
            </div>

            {supportViewError && (
              <p className="text-sm text-red-400 bg-red-900/20 border border-red-800 rounded px-3 py-2">
                {supportViewError}
              </p>
            )}

            <div className="flex items-center gap-3 pt-1">
              <button
                onClick={handleConfirmSupportView}
                disabled={!supportReason.trim() || supportViewLoading}
                className="flex-1 rounded-lg bg-amber-500 hover:bg-amber-600 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold px-4 py-2 transition-colors"
              >
                {supportViewLoading ? 'Entering…' : 'Enter Support View'}
              </button>
              <button
                onClick={() => { setShowSupportModal(false); setSupportViewError(null); }}
                disabled={supportViewLoading}
                className="rounded-lg bg-gray-700 hover:bg-gray-600 disabled:opacity-50 text-gray-300 text-sm px-4 py-2 transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------------------- */}
      {/* Delete Org Confirmation Modal                                     */}
      {/* ---------------------------------------------------------------- */}
      {showDeleteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm">
          <div className="bg-gray-900 border border-red-800 rounded-xl shadow-2xl w-full max-w-md mx-4 p-6 space-y-5">
            <div>
              <h2 className="text-lg font-semibold text-red-400">Delete Organization</h2>
              <p className="text-sm text-gray-300 mt-2">
                This will <strong>permanently delete</strong> <span className="text-white font-semibold">{org.org_name}</span> and all associated data — volunteers, events, invoices, notes, and settings. This cannot be undone.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-gray-400 uppercase tracking-wider">
                Type the org name to confirm
              </label>
              <input
                type="text"
                value={deleteConfirmText}
                onChange={e => setDeleteConfirmText(e.target.value)}
                placeholder={org.org_name}
                className="w-full bg-gray-800 text-gray-100 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-red-500 border border-gray-700 placeholder-gray-600"
              />
            </div>

            {deleteOrgError && (
              <p className="text-sm text-red-400 bg-red-900/20 border border-red-800 rounded px-3 py-2">
                {deleteOrgError}
              </p>
            )}

            <div className="flex items-center gap-3 pt-1">
              <button
                onClick={handleDeleteOrg}
                disabled={deleteConfirmText !== org.org_name || deleting}
                className="flex-1 rounded-lg bg-red-700 hover:bg-red-600 disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-semibold px-4 py-2 transition-colors"
              >
                {deleting ? 'Deleting…' : 'Permanently Delete'}
              </button>
              <button
                onClick={() => setShowDeleteModal(false)}
                disabled={deleting}
                className="rounded-lg bg-gray-700 hover:bg-gray-600 disabled:opacity-50 text-gray-300 text-sm px-4 py-2 transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </StaffLayout>
  );
}
