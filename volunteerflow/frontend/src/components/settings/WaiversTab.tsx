import { useState, useEffect } from 'react';
import {
  AlertCircle, AlertTriangle, X, Plus, FileCheck2, Edit, Trash2, ChevronDown, Save,
} from 'lucide-react';
import Card from '@/components/Card';
import Button from '@/components/Button';
import { PlanGate } from '@/components/PlanGate';
import { api } from '@/lib/api';
import { Field, Toggle, inputClass } from '@/components/settings/_shared';

interface WaiverTemplate {
  id: string;
  name: string;
  content: string;
  version: number;
  isRequired: boolean;
  isActive: boolean;
  requireSignature: boolean;
  requireDate: boolean;
  signatureCount: number;
  createdAt: string;
  updatedAt: string;
}

export function WaiversTab() {
  const [templates, setTemplates] = useState<WaiverTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<WaiverTemplate | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', content: '', isRequired: false, isActive: true, requireSignature: false, requireDate: false });
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    api.get<WaiverTemplate[]>('/waivers/templates')
      .then((res: any) => setTemplates(Array.isArray(res) ? res : (res?.data ?? [])))
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  const openCreate = () => {
    setEditing(null);
    setForm({ name: '', content: '', isRequired: false, isActive: true, requireSignature: false, requireDate: false });
    setSaveError('');
    setModalOpen(true);
  };

  const openEdit = (t: WaiverTemplate) => {
    setEditing(t);
    setForm({ name: t.name, content: t.content, isRequired: t.isRequired, isActive: t.isActive, requireSignature: t.requireSignature ?? false, requireDate: t.requireDate ?? false });
    setSaveError('');
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!form.name.trim()) { setSaveError('Name is required'); return; }
    setSaving(true);
    setSaveError('');
    try {
      if (editing) {
        const res: any = await api.put(`/waivers/templates/${editing.id}`, form);
        setTemplates(ts => ts.map(t => t.id === editing.id
          ? { ...t, ...res.data, isRequired: form.isRequired, isActive: form.isActive, requireSignature: form.requireSignature, requireDate: form.requireDate }
          : t
        ));
      } else {
        const res: any = await api.post('/waivers/templates', form);
        setTemplates(ts => [res, ...ts]);
      }
      setModalOpen(false);
    } catch (e: any) {
      setSaveError(e.message || 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeleteId(null);
    setTemplates(ts => ts.filter(t => t.id !== id));
    try {
      await api.delete(`/waivers/templates/${id}`);
    } catch {
      api.get<WaiverTemplate[]>('/waivers/templates')
        .then((res: any) => setTemplates(Array.isArray(res) ? res : (res?.data ?? [])))
        .catch(() => {});
    }
  };

  if (loading) return (
    <div className="flex items-center justify-center py-16">
      <div className="w-6 h-6 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
    </div>
  );

  return (
    <PlanGate feature="waivers" mode="blur">
      <div className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 rounded-lg px-3 py-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            {error}
          </div>
        )}

        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-neutral-600 dark:text-neutral-400">
              Create liability waivers that volunteers sign before participating. All signatures are logged with timestamp and device info.
            </p>
          </div>
          <Button onClick={openCreate} className="flex-shrink-0">
            <Plus className="w-4 h-4 mr-2" />
            New Waiver
          </Button>
        </div>

        {templates.length === 0 ? (
          <Card className="p-10 text-center">
            <FileCheck2 className="w-10 h-10 text-neutral-300 dark:text-neutral-600 mx-auto mb-3" />
            <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">No waivers yet</p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1 mb-4">
              Create your first waiver to collect digital signatures from volunteers.
            </p>
            <Button onClick={openCreate} variant="outline">
              <Plus className="w-4 h-4 mr-2" />
              Create Waiver
            </Button>
          </Card>
        ) : (
          <div className="space-y-2">
            {templates.map(t => (
              <Card key={t.id} className="overflow-hidden">
                <div className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${t.isActive ? 'bg-primary-100 dark:bg-primary-900/30' : 'bg-neutral-100 dark:bg-neutral-700'}`}>
                        <FileCheck2 className={`w-4 h-4 ${t.isActive ? 'text-primary-600 dark:text-primary-400' : 'text-neutral-400'}`} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{t.name}</span>
                          {t.isRequired && (
                            <span className="text-[11px] font-medium px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400">Required</span>
                          )}
                          {!t.isActive && (
                            <span className="text-[11px] font-medium px-1.5 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-700 text-neutral-500 dark:text-neutral-400">Inactive</span>
                          )}
                          <span className="text-[11px] text-neutral-400 dark:text-neutral-500">v{t.version}</span>
                        </div>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                          {t.signatureCount} {t.signatureCount === 1 ? 'signature' : 'signatures'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 flex-shrink-0">
                      <button
                        onClick={() => setExpandedId(expandedId === t.id ? null : t.id)}
                        className="p-1.5 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300 rounded transition-colors"
                        title="Preview content"
                      >
                        <ChevronDown className={`w-4 h-4 transition-transform ${expandedId === t.id ? 'rotate-180' : ''}`} />
                      </button>
                      <button
                        onClick={() => openEdit(t)}
                        className="p-1.5 text-neutral-400 hover:text-primary-600 dark:hover:text-primary-400 rounded transition-colors"
                        title="Edit"
                      >
                        <Edit className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setDeleteId(t.id)}
                        className="p-1.5 text-neutral-400 hover:text-red-500 dark:hover:text-red-400 rounded transition-colors"
                        title="Delete"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {expandedId === t.id && t.content && (
                    <div className="mt-3 pt-3 border-t border-neutral-100 dark:border-neutral-700">
                      <pre className="text-xs text-neutral-600 dark:text-neutral-400 whitespace-pre-wrap font-sans leading-relaxed max-h-48 overflow-y-auto">
                        {t.content}
                      </pre>
                    </div>
                  )}
                </div>

                {deleteId === t.id && (
                  <div className="px-4 py-3 bg-red-50 dark:bg-red-900/20 border-t border-red-100 dark:border-red-800 flex items-center justify-between gap-3">
                    <p className="text-sm text-red-700 dark:text-red-300">
                      Delete <strong>{t.name}</strong>? This will remove all {t.signatureCount} signature{t.signatureCount !== 1 ? 's' : ''} too.
                    </p>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <button onClick={() => setDeleteId(null)} className="text-sm text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 transition-colors">Cancel</button>
                      <button onClick={() => handleDelete(t.id)} className="text-sm font-medium text-red-600 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300 transition-colors">Delete</button>
                    </div>
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}

        <p className="text-xs text-neutral-500 dark:text-neutral-400 pt-2">
          View full signature logs in the <a href="/waivers" className="text-primary-600 dark:text-primary-400 hover:underline">Waivers page</a>.
        </p>
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50" onClick={() => setModalOpen(false)} />
          <div className="relative bg-white dark:bg-neutral-800 rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-200 dark:border-neutral-700 flex-shrink-0">
              <h3 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                {editing ? 'Edit Waiver' : 'New Waiver'}
              </h3>
              <button onClick={() => setModalOpen(false)} className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4 overflow-y-auto flex-1">
              <Field label="Waiver Name">
                <input
                  className={inputClass}
                  value={form.name}
                  onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                  placeholder="e.g., General Liability Waiver"
                />
              </Field>
              <Field label="Waiver Content" hint="Paste or type the full text of your waiver. Volunteers will read this before signing.">
                <textarea
                  className={`${inputClass} min-h-[280px] resize-y font-mono text-xs`}
                  value={form.content}
                  onChange={e => setForm(f => ({ ...f, content: e.target.value }))}
                  placeholder="By signing this waiver, I acknowledge that..."
                />
              </Field>
              <div className="grid grid-cols-2 gap-4">
                <div className="flex items-center gap-3">
                  <Toggle checked={form.isRequired} onChange={() => setForm(f => ({ ...f, isRequired: !f.isRequired }))} />
                  <div>
                    <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Required</p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">Volunteers must sign before participating</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Toggle checked={form.isActive} onChange={() => setForm(f => ({ ...f, isActive: !f.isActive }))} />
                  <div>
                    <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Active</p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">Show to volunteers in the portal</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Toggle checked={form.requireSignature} onChange={() => setForm(f => ({ ...f, requireSignature: !f.requireSignature }))} />
                  <div>
                    <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Require Signature</p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">Volunteers must draw their signature</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Toggle checked={form.requireDate} onChange={() => setForm(f => ({ ...f, requireDate: !f.requireDate }))} />
                  <div>
                    <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Require Date</p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">Volunteers must enter the date signed</p>
                  </div>
                </div>
              </div>
              {editing && (
                <div className="flex items-start gap-2 text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 rounded-lg px-3 py-2">
                  <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                  <span>Changing the waiver content will bump the version number. Existing signatures remain valid but volunteers will be asked to re-sign if required.</span>
                </div>
              )}
              {saveError && (
                <div className="flex items-center gap-2 text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 rounded-lg px-3 py-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  {saveError}
                </div>
              )}
            </div>
            <div className="flex items-center justify-end gap-3 px-5 py-4 border-t border-neutral-200 dark:border-neutral-700 flex-shrink-0">
              <Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
              <Button onClick={handleSave} disabled={saving}>
                {saving ? (
                  <><span className="w-4 h-4 mr-2 border-2 border-white border-t-transparent rounded-full animate-spin inline-block" />Saving…</>
                ) : (
                  <><Save className="w-4 h-4 mr-2" />{editing ? 'Save Changes' : 'Create Waiver'}</>
                )}
              </Button>
            </div>
          </div>
        </div>
      )}
    </PlanGate>
  );
}
