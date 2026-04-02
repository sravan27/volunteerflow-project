import { useState, useEffect } from 'react';
import { Mail, Smartphone, AlertTriangle } from 'lucide-react';
import Card from '@/components/Card';
import { api } from '@/lib/api';
import {
  Field, SectionTitle, Toggle, SaveBanner, inputClass, selectClass,
} from '@/components/settings/_shared';

const NOTIF_DEFAULTS = {
  email_new_app: true, email_app_approved: true, email_app_rejected: false,
  email_event_reminder: true, email_new_volunteer: true, email_weekly_digest: true,
  email_billing: true,
  push_new_app: false, push_event_reminder: true, push_new_volunteer: false,
  digest_frequency: 'weekly',
  quiet_hours_enabled: false, quiet_start: '22:00', quiet_end: '08:00',
};

export default function NotificationsTab() {
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [loading, setLoading] = useState(true);
  const [prefs, setPrefs] = useState(NOTIF_DEFAULTS);

  useEffect(() => {
    api.get<typeof NOTIF_DEFAULTS>('/notifications')
      .then((data) => setPrefs({ ...NOTIF_DEFAULTS, ...data }))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const toggle = (k: string) => setPrefs((p) => ({ ...p, [k]: !p[k as keyof typeof p] }));
  const set = (k: string) => (v: string) => setPrefs((p) => ({ ...p, [k]: v }));

  const handleSave = async () => {
    setSaving(true);
    setSaveError('');
    try {
      await api.put('/notifications', prefs);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err: unknown) {
      setSaveError((err as { message?: string })?.message || 'Failed to save preferences.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <div className="w-6 h-6 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const notifGroups = [
    {
      icon: Mail, title: 'Email Notifications', subtitle: 'Receive updates in your inbox',
      items: [
        { key: 'email_new_app', label: 'New volunteer application', desc: 'When someone submits an application form' },
        { key: 'email_app_approved', label: 'Application approved', desc: 'Confirmation when you approve an applicant' },
        { key: 'email_app_rejected', label: 'Application rejected', desc: 'Confirmation when you reject an applicant' },
        { key: 'email_event_reminder', label: 'Event reminders', desc: '24 hours before an event starts' },
        { key: 'email_new_volunteer', label: 'New volunteer joins', desc: 'When a volunteer completes onboarding' },
        { key: 'email_weekly_digest', label: 'Weekly digest', desc: 'Summary of activity and metrics' },
        { key: 'email_billing', label: 'Billing notifications', desc: 'Invoices, renewals, and payment issues' },
      ],
    },
    {
      icon: Smartphone, title: 'Push Notifications', subtitle: 'In-app and browser notifications',
      items: [
        { key: 'push_new_app', label: 'New application alert', desc: 'Instant notification for new submissions' },
        { key: 'push_event_reminder', label: 'Event reminders', desc: 'Alert before events you\'re coordinating' },
        { key: 'push_new_volunteer', label: 'Volunteer activity', desc: 'When volunteers complete check-in steps' },
      ],
    },
  ];

  return (
    <div className="space-y-6">
      {notifGroups.map((group) => {
        const GroupIcon = group.icon;
        return (
          <Card key={group.title} className="p-6">
            <div className="flex items-center gap-3 mb-5">
              <div className="w-10 h-10 rounded-lg bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center">
                <GroupIcon className="w-5 h-5 text-primary-600 dark:text-primary-400" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">{group.title}</h2>
                <p className="text-sm text-neutral-500 dark:text-neutral-400">{group.subtitle}</p>
              </div>
            </div>
            <div className="space-y-4">
              {group.items.map((item) => (
                <div key={item.key} className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">{item.label}</p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">{item.desc}</p>
                  </div>
                  <Toggle
                    checked={prefs[item.key as keyof typeof prefs] as boolean}
                    onChange={() => toggle(item.key)}
                  />
                </div>
              ))}
            </div>
          </Card>
        );
      })}

      <Card className="p-6">
        <SectionTitle title="Digest Settings" subtitle="Control how and when you receive summaries" />
        <div className="space-y-4">
          <Field label="Digest Frequency">
            <select value={prefs.digest_frequency} onChange={(e) => set('digest_frequency')(e.target.value)} className={selectClass}>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly (Monday)</option>
              <option value="biweekly">Bi-weekly</option>
              <option value="monthly">Monthly</option>
              <option value="never">Never</option>
            </select>
          </Field>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">Quiet Hours</p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">Suppress non-critical notifications during these hours</p>
            </div>
            <Toggle checked={prefs.quiet_hours_enabled} onChange={() => toggle('quiet_hours_enabled')} />
          </div>
          {prefs.quiet_hours_enabled && (
            <div className="grid grid-cols-2 gap-4 pl-4 border-l-2 border-primary-200 dark:border-primary-800">
              <Field label="From">
                <input type="time" value={prefs.quiet_start} onChange={(e) => set('quiet_start')(e.target.value)} className={inputClass} />
              </Field>
              <Field label="To">
                <input type="time" value={prefs.quiet_end} onChange={(e) => set('quiet_end')(e.target.value)} className={inputClass} />
              </Field>
            </div>
          )}
        </div>
      </Card>

      {saveError && (
        <div className="flex items-center gap-2 text-sm text-danger-600 dark:text-danger-400 bg-danger-50 dark:bg-danger-900/20 border border-danger-200 dark:border-danger-800 rounded-lg px-3 py-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          {saveError}
        </div>
      )}
      <SaveBanner saved={saved} onSave={handleSave} saving={saving} />
    </div>
  );
}
