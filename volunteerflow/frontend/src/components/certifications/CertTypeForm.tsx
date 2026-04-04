import React, { useState, useEffect } from 'react';
import type { CertificationType, CertTypeFormData } from '../../hooks/useCertifications';
import { X, Plus, Minus, RefreshCw } from 'lucide-react';

interface Props {
  initial?: CertificationType | null;
  onSave:  (data: CertTypeFormData) => Promise<void>;
  onClose: () => void;
  saving:  boolean;
}

const DEFAULT: CertTypeFormData = {
  name:             '',
  description:      '',
  issuingAuthority: '',
  validityDays:     365,
  isMandatory:      false,
  alertDays:        [30, 14, 7],
};

const inputCls = 'w-full text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg px-3 py-2 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500 transition';
const labelCls = 'block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1';

export default function CertTypeForm({ initial, onSave, onClose, saving }: Props) {
  const [form, setForm] = useState<CertTypeFormData>(DEFAULT);
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    if (initial) {
      setForm({
        name:             initial.name,
        description:      initial.description,
        issuingAuthority: initial.issuingAuthority,
        validityDays:     initial.validityDays,
        isMandatory:      initial.isMandatory,
        alertDays:        initial.alertDays ?? [],
      });
    }
  }, [initial]);

  function patch(updates: Partial<CertTypeFormData>) {
    setForm((f) => ({ ...f, ...updates }));
  }

  function addAlertDay() {
    patch({ alertDays: [...(form.alertDays ?? []), 0].sort((a, b) => b - a) });
  }

  function removeAlertDay(i: number) {
    patch({ alertDays: (form.alertDays ?? []).filter((_, idx) => idx !== i) });
  }

  function updateAlertDay(i: number, val: string) {
    const n = parseInt(val, 10);
    const days = [...(form.alertDays ?? [])];
    days[i] = isNaN(n) ? 0 : Math.max(1, n);
    patch({ alertDays: days });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const errs: string[] = [];
    if (!form.name.trim()) errs.push('Name is required');
    if (errs.length) { setErrors(errs); return; }
    setErrors([]);
    await onSave(form);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-200 dark:border-neutral-700">
          <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
            {initial ? 'Edit certification type' : 'New certification type'}
          </h2>
          <button onClick={onClose} className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition">
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          {errors.length > 0 && (
            <div className="bg-danger-50 dark:bg-danger-900/20 border border-danger-200 dark:border-danger-800 rounded-lg p-3 text-sm text-danger-700 dark:text-danger-400 space-y-1">
              {errors.map((e, i) => <p key={i}>• {e}</p>)}
            </div>
          )}

          <div>
            <label className={labelCls}>
              Certification name <span className="text-danger-500">*</span>
            </label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => patch({ name: e.target.value })}
              placeholder="e.g. CPR Certification, First Aid, Background Check"
              className={inputCls}
            />
          </div>

          <div>
            <label className={labelCls}>Description</label>
            <textarea
              value={form.description}
              onChange={(e) => patch({ description: e.target.value })}
              rows={2}
              placeholder="Brief description of what this certification covers"
              className={`${inputCls} resize-none`}
            />
          </div>

          <div>
            <label className={labelCls}>Issuing authority</label>
            <input
              type="text"
              value={form.issuingAuthority}
              onChange={(e) => patch({ issuingAuthority: e.target.value })}
              placeholder="e.g. American Red Cross, State of California"
              className={inputCls}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Valid for (days)</label>
              <input
                type="number"
                value={form.validityDays ?? ''}
                onChange={(e) => patch({ validityDays: e.target.value ? parseInt(e.target.value, 10) : null })}
                placeholder="e.g. 365"
                min={1}
                className={inputCls}
              />
              <p className="text-xs text-neutral-400 dark:text-neutral-500 mt-0.5">Leave blank for no expiry</p>
            </div>

            <div className="flex flex-col justify-center">
              <label className="flex items-center gap-2.5 cursor-pointer">
                <button
                  type="button"
                  onClick={() => patch({ isMandatory: !form.isMandatory })}
                  className={`relative inline-flex h-5 w-9 flex-shrink-0 rounded-full border-2 border-transparent transition-colors ${form.isMandatory ? 'bg-primary-600' : 'bg-neutral-300 dark:bg-neutral-600'}`}
                >
                  <span className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${form.isMandatory ? 'translate-x-4' : 'translate-x-0'}`} />
                </button>
                <span className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Mandatory</span>
              </label>
              <p className="text-xs text-neutral-400 dark:text-neutral-500 mt-1 ml-11">Required for all active volunteers</p>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-2">
              Alert thresholds <span className="text-neutral-400 dark:text-neutral-500 font-normal">(days before expiry)</span>
            </label>
            <div className="space-y-2">
              {(form.alertDays ?? []).map((d, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input
                    type="number"
                    value={d}
                    onChange={(e) => updateAlertDay(i, e.target.value)}
                    min={1}
                    className="w-24 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg px-3 py-1.5 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500 transition"
                  />
                  <span className="text-sm text-neutral-500 dark:text-neutral-400">days before</span>
                  <button
                    type="button"
                    onClick={() => removeAlertDay(i)}
                    className="p-1 text-neutral-400 hover:text-danger-500 dark:hover:text-danger-400 rounded transition"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={addAlertDay}
                className="flex items-center gap-1.5 text-sm text-primary-600 dark:text-primary-400 hover:text-primary-700 dark:hover:text-primary-300 transition"
              >
                <Plus className="h-4 w-4" /> Add threshold
              </button>
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2 border-t border-neutral-100 dark:border-neutral-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-neutral-600 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-700 rounded-lg hover:bg-neutral-50 dark:hover:bg-neutral-800 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-2 px-5 py-2 text-sm font-semibold bg-primary-600 hover:bg-primary-700 text-white rounded-lg disabled:opacity-50 transition"
            >
              {saving ? <RefreshCw className="h-4 w-4 animate-spin" /> : null}
              {saving ? 'Saving…' : initial ? 'Save changes' : 'Create type'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
