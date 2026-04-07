import { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Head from 'next/head';
import { StaffLayout } from '@/components/staff/StaffLayout';
import { staffApi } from '@/lib/staffApi';

// TipTap must be client-only (uses browser DOM APIs)
const RichEditor = dynamic(() => import('@/components/staff/RichEditor'), { ssr: false });

// ─── Types ────────────────────────────────────────────────────────────────────

interface EmailTemplate {
  id: string;
  name: string;
  category: string;
  subject: string;
  body_html: string;
  variables: string[];
  last_modified: string;
  last_modified_by: string | null;
}

// ─── Variable chips ───────────────────────────────────────────────────────────

const VARIABLES = [
  '{{organization_name}}',
  '{{admin_name}}',
  '{{admin_email}}',
  '{{first_event}}',
  '{{checklist_url}}',
  '{{feedback_url}}',
  '{{days_active}}',
  '{{incomplete_step}}',
];

// ─── Category label map ───────────────────────────────────────────────────────

const CATEGORY_LABELS: Record<string, string> = {
  onboarding:  'Onboarding',
  feedback:    'Feedback Request',
  testimonial: 'Testimonial',
};

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function StaffTemplatesPage() {
  const [templates, setTemplates]   = useState<EmailTemplate[]>([]);
  const [loading, setLoading]       = useState(true);
  const [error, setError]           = useState('');
  const [selected, setSelected]     = useState<EmailTemplate | null>(null);
  const [subject, setSubject]       = useState('');
  const [bodyHtml, setBodyHtml]     = useState('');
  const [saving, setSaving]         = useState(false);
  const [saveMsg, setSaveMsg]       = useState('');
  const insertVarRef                = useRef<((v: string) => void) | null>(null);

  const loadTemplates = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await staffApi.get('/email-templates') as EmailTemplate[];
      setTemplates(res ?? []);
    } catch {
      setError('Failed to load templates.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadTemplates(); }, [loadTemplates]);

  function selectTemplate(t: EmailTemplate) {
    setSelected(t);
    setSubject(t.subject);
    setBodyHtml(t.body_html);
    setSaveMsg('');
  }

  async function handleSave() {
    if (!selected) return;
    setSaving(true);
    setSaveMsg('');
    try {
      const res = await staffApi.put(`/email-templates/${selected.id}`, {
        subject,
        bodyHtml,
      }) as EmailTemplate;
      // Update local list
      setTemplates(prev => prev.map(t => t.id === res.id ? res : t));
      setSelected(res);
      setSaveMsg('Saved \u2713');
      setTimeout(() => setSaveMsg(''), 3000);
    } catch {
      setSaveMsg('Save failed \u2014 try again.');
    } finally {
      setSaving(false);
    }
  }

  // Group templates by category
  const grouped = templates.reduce<Record<string, EmailTemplate[]>>((acc, t) => {
    acc[t.category] = acc[t.category] || [];
    acc[t.category].push(t);
    return acc;
  }, {});

  return (
    <StaffLayout>
      <Head><title>Email Templates · Staff</title></Head>
      <div className="flex h-[calc(100vh-64px)] overflow-hidden">

        {/* ── Template list sidebar ── */}
        <aside className="w-64 shrink-0 border-r border-neutral-200 dark:border-neutral-700 overflow-y-auto py-4 px-3 bg-white dark:bg-neutral-900">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-500 mb-3 px-2">
            Email Templates
          </h2>

          {loading && <p className="text-sm text-neutral-400 px-2">Loading…</p>}
          {error   && <p className="text-sm text-red-500 px-2">{error}</p>}

          {Object.entries(grouped).map(([category, list]) => (
            <div key={category} className="mb-4">
              <p className="text-xs font-semibold text-neutral-400 uppercase tracking-wide px-2 mb-1">
                {CATEGORY_LABELS[category] ?? category}
              </p>
              {list.map(t => (
                <button
                  key={t.id}
                  onClick={() => selectTemplate(t)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-sm transition-colors mb-0.5 ${
                    selected?.id === t.id
                      ? 'bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 font-medium'
                      : 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                  }`}
                >
                  {t.name}
                </button>
              ))}
            </div>
          ))}
        </aside>

        {/* ── Editor area ── */}
        <main className="flex-1 overflow-y-auto">
          {!selected ? (
            <div className="flex items-center justify-center h-full text-neutral-400 text-sm">
              Select a template to edit
            </div>
          ) : (
            <div className="flex flex-col lg:flex-row h-full">

              {/* Editor panel */}
              <div className="flex-1 p-6 space-y-4 overflow-y-auto">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">
                    {selected.name}
                  </h2>
                  <div className="flex items-center gap-3">
                    {saveMsg && (
                      <span className={`text-xs font-medium ${saveMsg.includes('\u2713') ? 'text-green-500' : 'text-red-500'}`}>
                        {saveMsg}
                      </span>
                    )}
                    <button
                      onClick={handleSave}
                      disabled={saving}
                      className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-sm font-semibold rounded-lg transition-colors"
                    >
                      {saving ? 'Saving…' : 'Save'}
                    </button>
                  </div>
                </div>

                {/* Subject */}
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-neutral-500 mb-1">
                    Subject
                  </label>
                  <input
                    value={subject}
                    onChange={e => setSubject(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-neutral-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
                  />
                </div>

                {/* Variable chips */}
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-neutral-500 mb-2">
                    Variables — click to insert at cursor
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {VARIABLES.map(v => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => insertVarRef.current?.(v)}
                        className="px-2 py-1 bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 text-xs rounded-md font-mono hover:bg-blue-100 dark:hover:bg-blue-900 hover:text-blue-700 dark:hover:text-blue-300 transition-colors"
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </div>

                {/* TipTap editor */}
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-neutral-500 mb-2">
                    Body
                  </label>
                  <RichEditor
                    content={bodyHtml}
                    onChange={setBodyHtml}
                    onInsertVar={(fn) => { insertVarRef.current = fn; }}
                  />
                </div>

                {/* Last modified */}
                {selected.last_modified_by && (
                  <p className="text-xs text-neutral-400">
                    Last edited by {selected.last_modified_by} ·{' '}
                    {new Date(selected.last_modified).toLocaleString()}
                  </p>
                )}
              </div>

              {/* Live preview panel */}
              <div className="w-full lg:w-80 shrink-0 border-t lg:border-t-0 lg:border-l border-neutral-200 dark:border-neutral-700 p-6 overflow-y-auto">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-500 mb-3">
                  Preview
                </h3>
                <p className="text-xs text-neutral-500 mb-2 font-medium truncate">
                  Subject: {subject}
                </p>
                <div
                  className="prose prose-sm dark:prose-invert max-w-none border border-neutral-200 dark:border-neutral-700 rounded-lg p-4 bg-white dark:bg-neutral-900 text-sm"
                  dangerouslySetInnerHTML={{ __html: bodyHtml }}
                />
              </div>
            </div>
          )}
        </main>
      </div>
    </StaffLayout>
  );
}
