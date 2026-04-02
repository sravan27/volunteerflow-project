import { useState, useEffect } from 'react';
import {
  Check, AlertTriangle, Upload,
} from 'lucide-react';
import Card from '@/components/Card';
import Button from '@/components/Button';
import { api } from '@/lib/api';
import { SectionTitle, inputClass } from '@/components/settings/_shared';

interface RetentionSettings { volunteers: string; events: string; applications: string; }

type DangerAction = 'applications' | 'account' | null;

const EXPORT_TYPES = [
  { type: 'volunteers',   label: 'Volunteer Data',   desc: 'All volunteer profiles, skills, and contact info', format: 'CSV' },
  { type: 'events',       label: 'Event History',    desc: 'All events, shifts, and participation records',    format: 'CSV' },
  { type: 'applications', label: 'Applications',     desc: 'All submissions joined with volunteer and event',  format: 'CSV' },
  { type: 'hours',        label: 'Hours Logs',       desc: 'Volunteer hours audit — sorted by total hours',   format: 'CSV' },
  { type: 'full',         label: 'Full Data Export', desc: 'Everything — volunteers, events, applications, members, training', format: 'JSON' },
] as const;

const RETENTION_OPTIONS = [
  { value: '6',       label: '6 months' },
  { value: '12',      label: '12 months' },
  { value: '24',      label: '24 months' },
  { value: '36',      label: '36 months' },
  { value: 'forever', label: 'Keep forever' },
];

export function DataTab() {
  const [exportingType, setExportingType] = useState<string | null>(null);
  const [exportError, setExportError] = useState('');

  const [retention, setRetention] = useState<RetentionSettings>({ volunteers: '12', events: '36', applications: '24' });
  const [retentionLoading, setRetentionLoading] = useState(true);
  const [retentionSaving, setRetentionSaving] = useState(false);
  const [retentionSaved, setRetentionSaved] = useState(false);

  const [dangerAction, setDangerAction] = useState<DangerAction>(null);
  const [dangerConfirm, setDangerConfirm] = useState('');
  const [dangerLoading, setDangerLoading] = useState(false);
  const [dangerError, setDangerError] = useState('');

  const localSelectClass = 'text-sm px-3 py-2 border border-neutral-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none';

  useEffect(() => {
    api.get<RetentionSettings>('/data/retention')
      .then(setRetention)
      .catch(() => {})
      .finally(() => setRetentionLoading(false));
  }, []);

  const handleExport = async (type: string) => {
    setExportingType(type);
    setExportError('');
    try {
      const base = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api').replace(/\/$/, '');
      const res = await fetch(`${base}/data/export?type=${type}`, {
        credentials: 'include',
      });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const ext = type === 'full' ? 'json' : 'csv';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${type}-export.${ext}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setExportError(err?.message || 'Export failed. Please try again.');
    } finally {
      setExportingType(null);
    }
  };

  const saveRetention = async () => {
    setRetentionSaving(true);
    try {
      await api.put('/data/retention', retention);
      setRetentionSaved(true);
      setTimeout(() => setRetentionSaved(false), 2500);
    } catch { /* silent */ } finally {
      setRetentionSaving(false);
    }
  };

  const openDanger = (action: DangerAction) => {
    setDangerAction(action);
    setDangerConfirm('');
    setDangerError('');
  };

  const executeDanger = async () => {
    if (!dangerAction) return;
    const required = dangerAction === 'account' ? 'DELETE ORGANIZATION' : 'DELETE';
    if (dangerConfirm !== required) {
      setDangerError(`Type "${required}" exactly to confirm`);
      return;
    }
    setDangerLoading(true);
    setDangerError('');
    try {
      await api.delete(`/data/${dangerAction}`);
      setDangerAction(null);
      if (dangerAction === 'account') {
        // Wipe local state and redirect to auth
        sessionStorage.removeItem('vf_user');
        await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }).catch(() => {});
        window.location.href = '/landing';
      }
    } catch (err: any) {
      setDangerError(err?.message || 'Action failed. Please try again.');
    } finally {
      setDangerLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Export Data */}
      <Card className="p-6">
        <SectionTitle title="Export Data" subtitle="Download your organization's data — files are generated fresh on demand" />
        {exportError && (
          <div className="mb-4 flex items-center gap-2 p-3 bg-danger-50 dark:bg-danger-900/20 border border-danger-200 dark:border-danger-800 rounded-lg text-sm text-danger-700 dark:text-danger-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />{exportError}
          </div>
        )}
        <div className="space-y-2">
          {EXPORT_TYPES.map(({ type, label, desc, format }) => {
            const isExporting = exportingType === type;
            const anyExporting = exportingType !== null;
            return (
              <div key={type} className="flex items-center justify-between p-4 border border-neutral-200 dark:border-neutral-700 rounded-lg hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors">
                <div>
                  <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{label}</p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">{desc} · <span className="font-medium">{format}</span></p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={anyExporting}
                  onClick={() => handleExport(type)}
                >
                  {isExporting ? (
                    <><span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin mr-1.5" />Exporting…</>
                  ) : (
                    <><Upload className="w-3.5 h-3.5 mr-1.5" />Export</>
                  )}
                </Button>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Data Retention */}
      <Card className="p-6">
        <SectionTitle title="Data Retention" subtitle="Control how long historical records are kept before auto-deletion" />
        {retentionLoading ? (
          <div className="flex justify-center py-6"><span className="w-5 h-5 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" /></div>
        ) : (
          <>
            <div className="space-y-4 mt-1">
              {([
                ['volunteers',   'Volunteer records',   'Inactive volunteer profiles and contact info'],
                ['events',       'Completed event data','Event details and participation logs'],
                ['applications', 'Application records', 'Submitted forms and approval decisions'],
              ] as [keyof RetentionSettings, string, string][]).map(([key, label, hint]) => (
                <div key={key} className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">{label}</p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">{hint}</p>
                  </div>
                  <select
                    className={localSelectClass}
                    value={retention[key]}
                    onChange={(e) => setRetention(prev => ({ ...prev, [key]: e.target.value }))}
                  >
                    {RETENTION_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                </div>
              ))}
            </div>
            <div className="mt-4 flex items-center gap-3">
              <Button size="sm" variant="primary" onClick={saveRetention} disabled={retentionSaving}>
                {retentionSaving ? 'Saving…' : retentionSaved ? <><Check className="w-3.5 h-3.5 mr-1" />Saved</> : 'Save retention settings'}
              </Button>
            </div>
          </>
        )}
      </Card>

      {/* Danger Zone */}
      <Card className="p-6 border-2 border-danger-200 dark:border-danger-900">
        <div className="flex items-start gap-3 mb-5">
          <div className="w-10 h-10 rounded-lg bg-danger-100 dark:bg-danger-900/40 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5 text-danger-600 dark:text-danger-400" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-danger-700 dark:text-danger-400">Danger Zone</h2>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">These actions are permanent and cannot be undone.</p>
          </div>
        </div>

        <div className="space-y-3">
          {/* Reset applications */}
          <div className="p-4 bg-danger-50 dark:bg-danger-900/20 rounded-lg border border-danger-200 dark:border-danger-900">
            {dangerAction === 'applications' ? (
              <div className="space-y-3">
                <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">Confirm: Reset all application records?</p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">This deletes every submitted application. Volunteers and events are preserved.</p>
                {dangerError && <p className="text-xs text-danger-600 dark:text-danger-400">{dangerError}</p>}
                <p className="text-xs text-neutral-600 dark:text-neutral-400">Type <strong>DELETE</strong> to confirm</p>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={dangerConfirm}
                    onChange={(e) => setDangerConfirm(e.target.value)}
                    placeholder="DELETE"
                    className={inputClass + ' max-w-[12rem]'}
                    autoFocus
                  />
                  <Button size="sm" variant="danger" onClick={executeDanger} disabled={dangerLoading}>
                    {dangerLoading ? 'Deleting…' : 'Confirm reset'}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setDangerAction(null)} disabled={dangerLoading}>Cancel</Button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">Reset all application records</p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">Permanently deletes all submitted applications and vetting data</p>
                </div>
                <Button size="sm" variant="danger" onClick={() => openDanger('applications')}>Reset Applications</Button>
              </div>
            )}
          </div>

          {/* Delete org */}
          <div className="p-4 bg-danger-50 dark:bg-danger-900/20 rounded-lg border border-danger-200 dark:border-danger-900">
            {dangerAction === 'account' ? (
              <div className="space-y-3">
                <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">Confirm: Delete all organization data?</p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">Wipes volunteers, events, applications, files, training records, and resets your account. You will be logged out.</p>
                {dangerError && <p className="text-xs text-danger-600 dark:text-danger-400">{dangerError}</p>}
                <p className="text-xs text-neutral-600 dark:text-neutral-400">Type <strong>DELETE ORGANIZATION</strong> to confirm</p>
                <div className="flex items-center gap-2 flex-wrap">
                  <input
                    type="text"
                    value={dangerConfirm}
                    onChange={(e) => setDangerConfirm(e.target.value)}
                    placeholder="DELETE ORGANIZATION"
                    className={inputClass + ' max-w-[16rem]'}
                    autoFocus
                  />
                  <Button size="sm" variant="danger" onClick={executeDanger} disabled={dangerLoading}>
                    {dangerLoading ? 'Deleting…' : 'Confirm delete'}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setDangerAction(null)} disabled={dangerLoading}>Cancel</Button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">Delete organization</p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">Permanently removes all volunteers, events, applications, files, and training data</p>
                </div>
                <Button size="sm" variant="danger" onClick={() => openDanger('account')}>Delete Organization</Button>
              </div>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}
