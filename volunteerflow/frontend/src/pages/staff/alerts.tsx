import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { StaffLayout } from '@/components/staff/StaffLayout';
import { staffApi } from '@/lib/staffApi';
import { useStaffAuth } from '@/context/StaffAuthContext';
import { canDo, PERMISSIONS } from '@/lib/staffPermissions';

// ─── Types ───────────────────────────────────────────────────────────────────

interface Alert {
  id: string;
  type: string;
  org_id: string;
  org_name: string;
  message: string;
  metadata: Record<string, unknown>;
  created_at: string;
  read_at: string | null;
  read_by: string | null;
}

interface AlertGroup {
  label: string;
  unread: number;
  alerts: Alert[];
}

interface AlertsResponse {
  grouped: Record<string, AlertGroup>;
  total_unread: number;
}

interface AlertsSettingsResponse {
  retention_days: number;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function StaffAlertsPage() {
  const { staffUser } = useStaffAuth();
  const canManage = staffUser ? canDo(staffUser.permissions, PERMISSIONS.ALERTS_MANAGE) : false;

  // Alerts data
  const [grouped, setGrouped] = useState<Record<string, AlertGroup>>({});
  const [totalUnread, setTotalUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Retention setting
  const [retentionDays, setRetentionDays] = useState(30);
  const [retentionInput, setRetentionInput] = useState(30);
  const [retentionSaving, setRetentionSaving] = useState(false);
  const [retentionMsg, setRetentionMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Mark-all-read feedback
  const [markingAll, setMarkingAll] = useState(false);
  const [markAllError, setMarkAllError] = useState('');

  // ── Fetch alerts ────────────────────────────────────────────────────────────

  const fetchAlerts = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await staffApi.get('/alerts') as AlertsResponse;
      setGrouped(res.grouped);
      setTotalUnread(res.total_unread);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load alerts');
    } finally {
      setLoading(false);
    }
  }, []);

  // ── Fetch retention setting ─────────────────────────────────────────────────

  const fetchRetention = useCallback(async () => {
    try {
      const res = await staffApi.get('/settings/alerts') as AlertsSettingsResponse;
      setRetentionDays(res.retention_days);
      setRetentionInput(res.retention_days);
    } catch {
      // non-critical; leave defaults
    }
  }, []);

  useEffect(() => {
    fetchAlerts();
    if (canManage) fetchRetention();
  }, [fetchAlerts, fetchRetention, canManage]);

  // ── Handlers ────────────────────────────────────────────────────────────────

  async function handleMarkAllRead() {
    setMarkAllError('');
    setMarkingAll(true);
    try {
      await staffApi.post('/alerts/read-all', {});
      await fetchAlerts();
    } catch {
      setMarkAllError('Failed to mark alerts as read. Please try again.');
    } finally {
      setMarkingAll(false);
    }
  }

  async function handleMarkTypeRead(type: string) {
    try {
      await staffApi.post('/alerts/read-all', { type });
      await fetchAlerts();
    } catch {
      // silently ignore
    }
  }

  async function handleDeleteAlert(alertId: string, groupKey: string) {
    try {
      await staffApi.delete(`/alerts/${alertId}`);
      let wasUnread = false;
      setGrouped(prev => {
        const group = prev[groupKey];
        if (!group) return prev;
        wasUnread = group.alerts.find(a => a.id === alertId)?.read_at === null ?? false;
        return {
          ...prev,
          [groupKey]: {
            ...group,
            alerts: group.alerts.filter(a => a.id !== alertId),
            unread: wasUnread ? Math.max(0, group.unread - 1) : group.unread,
          },
        };
      });
      if (wasUnread) setTotalUnread(prev => Math.max(0, prev - 1));
    } catch {
      // silently ignore — optimistic action, no user-visible error needed
    }
  }

  async function handleSaveRetention() {
    if (retentionInput < 1 || retentionInput > 365) return;
    setRetentionSaving(true);
    setRetentionMsg(null);
    try {
      await staffApi.post('/settings/alerts', { retention_days: retentionInput });
      setRetentionDays(retentionInput);
      setRetentionMsg({ kind: 'ok', text: 'Saved successfully.' });
    } catch (err: unknown) {
      setRetentionMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to save.' });
    } finally {
      setRetentionSaving(false);
    }
  }

  // ── Derived ─────────────────────────────────────────────────────────────────

  const groupEntries = Object.entries(grouped).filter(([, g]) => g.alerts.length > 0);
  const hasAnyAlerts = groupEntries.length > 0;

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <StaffLayout requiredPerm="alerts.view">
      <div className="max-w-4xl mx-auto space-y-6">

        {/* Top bar */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-bold text-gray-100">Alerts</h1>
            {totalUnread > 0 && (
              <span className="rounded-full bg-amber-500 text-gray-900 text-xs font-bold px-2 py-0.5">
                {totalUnread}
              </span>
            )}
          </div>
          {canManage && (
            <div className="flex flex-col items-end gap-1">
              <button
                onClick={handleMarkAllRead}
                disabled={markingAll || totalUnread === 0}
                className="rounded-lg bg-gray-800 hover:bg-gray-700 disabled:opacity-40 text-gray-300 text-sm px-4 py-2 transition-colors border border-gray-700"
              >
                {markingAll ? 'Marking…' : 'Mark all read'}
              </button>
              {markAllError && (
                <p className="text-sm text-red-400">{markAllError}</p>
              )}
            </div>
          )}
        </div>

        {/* Retention setting — manage only */}
        {canManage && (
          <div className="bg-gray-800 rounded-lg border border-gray-700 px-5 py-4 space-y-3">
            <h2 className="text-sm font-semibold text-gray-300">Alert Retention Setting</h2>
            <div className="flex items-center gap-3">
              <label className="text-sm text-gray-400 whitespace-nowrap">
                Alert retention (days)
              </label>
              <div className="flex flex-col gap-1">
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={retentionInput}
                  onChange={e => setRetentionInput(Number(e.target.value))}
                  className="w-24 bg-gray-900 text-gray-100 rounded-lg px-3 py-1.5 text-sm outline-none focus:ring-2 focus:ring-amber-500 border border-gray-700"
                />
                {(retentionInput < 1 || retentionInput > 365) && (
                  <p className="text-xs text-red-400 mt-1">Must be between 1 and 365.</p>
                )}
              </div>
              <button
                onClick={handleSaveRetention}
                disabled={retentionSaving || retentionInput === retentionDays || retentionInput < 1 || retentionInput > 365}
                className="rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-gray-900 text-sm font-medium px-4 py-1.5 transition-colors"
              >
                {retentionSaving ? 'Saving…' : 'Save'}
              </button>
            </div>
            {retentionMsg && (
              <p className={`text-xs ${retentionMsg.kind === 'ok' ? 'text-green-400' : 'text-red-400'}`}>
                {retentionMsg.text}
              </p>
            )}
          </div>
        )}

        {/* Loading */}
        {loading && (
          <div className="flex items-center justify-center py-16">
            <div className="h-8 w-8 rounded-full border-2 border-amber-500 border-t-transparent animate-spin" />
          </div>
        )}

        {/* Error */}
        {!loading && error && (
          <p className="text-sm text-red-400 bg-red-900/20 border border-red-800 rounded-lg px-4 py-2">
            {error}
          </p>
        )}

        {/* No alerts */}
        {!loading && !error && !hasAnyAlerts && (
          <p className="text-sm text-gray-500 text-center py-16">No alerts</p>
        )}

        {/* Grouped sections */}
        {!loading && !error && groupEntries.map(([key, group]) => (
          <section key={key} className="space-y-3">
            {/* Section header */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-gray-400">
                  {group.label}
                </h2>
                {group.unread > 0 && (
                  <span className="rounded-full bg-amber-500 text-gray-900 text-xs font-bold px-1.5 py-0.5">
                    {group.unread}
                  </span>
                )}
              </div>
              {canManage && group.unread > 0 && (
                <button
                  onClick={() => handleMarkTypeRead(key)}
                  className="text-xs text-gray-500 hover:text-gray-300 transition-colors"
                >
                  Mark all read
                </button>
              )}
            </div>

            {/* Alert cards */}
            <div className="rounded-lg border border-gray-700 bg-gray-800 divide-y divide-gray-700">
              {group.alerts.map(alert => (
                <div key={alert.id} className="flex items-start gap-3 px-4 py-3">
                  {/* Unread dot */}
                  <div className="mt-1.5 flex-shrink-0">
                    {alert.read_at === null ? (
                      <span className="block h-2 w-2 rounded-full bg-amber-500" />
                    ) : (
                      <span className="block h-2 w-2" />
                    )}
                  </div>

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <Link
                      href={`/staff/orgs/${alert.org_id}`}
                      className="text-sm font-medium text-amber-500 hover:underline"
                    >
                      {alert.org_name}
                    </Link>
                    <p className="text-sm text-gray-300 mt-0.5">{alert.message}</p>
                    <p className="text-xs text-gray-500 mt-1">{timeAgo(alert.created_at)}</p>
                  </div>

                  {/* Delete button (manage only) */}
                  {canManage && (
                    <button
                      onClick={() => handleDeleteAlert(alert.id, key)}
                      className="flex-shrink-0 text-xs text-gray-600 hover:text-red-400 transition-colors px-1 py-0.5"
                      title="Delete alert"
                    >
                      ✕
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        ))}

      </div>
    </StaffLayout>
  );
}
