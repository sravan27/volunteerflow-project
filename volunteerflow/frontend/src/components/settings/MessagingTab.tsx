import { useState, useEffect } from 'react';
import {
  Mail, Smartphone, AlertTriangle,
} from 'lucide-react';
import Card from '@/components/Card';
import { api } from '@/lib/api';
import {
  Field, SaveBanner, inputClass,
} from '@/components/settings/_shared';

interface OrgSettings {
  emailFromName: string;
  emailFromAddress: string;
  smsFromName: string;
}

export function MessagingTab() {
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<OrgSettings>({
    emailFromName: '',
    emailFromAddress: '',
    smsFromName: '',
  });

  useEffect(() => {
    api.get<OrgSettings>('/settings')
      .then((data) => setForm({
        emailFromName: data.emailFromName || '',
        emailFromAddress: data.emailFromAddress || '',
        smsFromName: data.smsFromName || '',
      }))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const set = (k: keyof OrgSettings) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  const handleSave = async () => {
    setSaving(true);
    setSaveError('');
    try {
      const updated = await api.put<OrgSettings>('/messaging', form);
      setForm(updated);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err: unknown) {
      setSaveError((err as { message?: string })?.message || 'Failed to save messaging settings.');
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

  return (
    <div className="space-y-6">
      {/* Email sender */}
      <Card className="p-6">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-lg bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center flex-shrink-0">
            <Mail className="w-5 h-5 text-primary-600 dark:text-primary-400" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">Email Sender Identity</h2>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              How your organisation appears in the &ldquo;From&rdquo; field of outgoing emails
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <Field label="Sender Name" hint='The display name recipients see, e.g. "Springfield Animal Shelter"'>
            <input
              type="text"
              value={form.emailFromName}
              onChange={(e) => set('emailFromName')(e.target.value)}
              placeholder="Your Organisation Name"
              className={inputClass}
              maxLength={100}
            />
          </Field>

          <Field
            label="Sender Email Address"
            hint="Auto-generated from your sender name — powered by volunteerflow.us. No domain setup required."
          >
            <div className="flex items-center gap-2 px-3 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-lg text-sm text-neutral-600 dark:text-neutral-400 font-mono select-all">
              {form.emailFromAddress || 'yourorg@volunteerflow.us'}
            </div>
          </Field>
        </div>
      </Card>

      {/* SMS sender */}
      <Card className="p-6">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-lg bg-violet-100 dark:bg-violet-900/30 flex items-center justify-center flex-shrink-0">
            <Smartphone className="w-5 h-5 text-violet-600 dark:text-violet-400" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">SMS Sender Identity</h2>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              Alphanumeric sender ID shown instead of a phone number (where supported)
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <Field
            label="SMS Sender Name"
            hint="Max 11 characters, letters and numbers only. Not supported in the US or Canada — those regions always show your Twilio number."
          >
            <input
              type="text"
              value={form.smsFromName}
              onChange={(e) => set('smsFromName')(e.target.value.replace(/[^a-zA-Z0-9]/g, '').slice(0, 11))}
              placeholder="MyOrg"
              className={inputClass}
              maxLength={11}
            />
          </Field>
          {form.smsFromName && (
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Preview: recipients in supported regions will see <strong>{form.smsFromName}</strong> as the sender.
            </p>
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
