import React, { useState, useEffect } from 'react';
import type { CertificationType, CertTypeFormData } from '../../hooks/useCertifications';
import { X, Plus, Minus } from 'lucide-react';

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
        alertDays:        initial.alertDays,
      });
    }
  }, [initial]);

  function patch(updates: Partial<CertTypeFormData>) {
    setForm((f) => ({ ...f, ...updates }));
  }

  function addAlertDay() {
    patch({ alertDays: [...form.alertDays, 0].sort((a, b) => b - a) });
  }

  function removeAlertDay(i: number) {
    patch({ alertDays: form.alertDays.filter((_, idx) => idx !== i) });
  }

  function updateAlertDay(i: number, val: string) {
    const n = parseInt(val, 10);
    const days = [...form.alertDays];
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
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <h2 className="text-base font-semibold text-gray-900">
            {initial ? 'Edit certification type' : 'New certification type'}
          </h2>
          <button onClick={onClose} className="p-1 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-100 transition">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          {errors.length > 0 && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm text-red-700 space-y-1">
              {errors.map((e, i) => <p key={i}>• {e}</p>)}
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Certification name <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => patch({ name: e.target.value })}
              placeholder="e.g. CPR Certification, First Aid, Background Check"
              className="w-full text-sm border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-blue-500 outline-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
            <textarea
              value={form.description}
              onChange={(e) => patch({ description: e.target.value })}
              rows={2}
              placeholder="Brief description of what this certification covers"
              className="w-full text-sm border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-blue-500 outline-none resize-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Issuing authority</label>
            <input
              type="text"
              value={form.issuingAuthority}
              onChange={(e) => patch({ issuingAuthority: e.target.value })}
              placeholder="e.g. American Red Cross, State of California"
              className="w-full text-sm border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-blue-500 outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Valid for (days)</label>
              <input
                type="number"
                value={form.validityDays ?? ''}
                onChange={(e) => patch({ validityDays: e.target.value ? parseInt(e.target.value, 10) : null })}
                placeholder="e.g. 365 (leave blank = no expiry)"
                min={1}
                className="w-full text-sm border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-blue-500 outline-none"
              />
              <p className="text-xs text-gray-400 mt-0.5">Leave blank for certifications that never expire</p>
            </div>

            <div className="flex flex-col justify-center">
              <label className="flex items-center gap-2.5 cursor-pointer">
                <button
                  type="button"
                  onClick={() => patch({ isMandatory: !form.isMandatory })}
                  className={`relative inline-flex h-5 w-9 flex-shrink-0 rounded-full border-2 border-transparent transition-colors ${form.isMandatory ? 'bg-blue-600' : 'bg-gray-300'}`}
                >
                  <span className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${form.isMandatory ? 'translate-x-4' : 'translate-x-0'}`} />
                </button>
                <span className="text-sm font-medium text-gray-700">Mandatory</span>
              </label>
              <p className="text-xs text-gray-400 mt-1 ml-11">Required for all active volunteers</p>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Alert thresholds <span className="text-gray-400 font-normal">(days before expiry)</span>
            </label>
            <div className="space-y-2">
              {form.alertDays.map((d, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input
                    type="number"
                    value={d}
                    onChange={(e) => updateAlertDay(i, e.target.value)}
                    min={1}
                    className="w-24 text-sm border border-gray-300 rounded-lg px-3 py-1.5 focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <span className="text-sm text-gray-500">days before</span>
                  <button
                    type="button"
                    onClick={() => removeAlertDay(i)}
                    className="p-1 text-gray-400 hover:text-red-500 rounded transition"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={addAlertDay}
                className="flex items-center gap-1.5 text-sm text-blue-600 hover:text-blue-700 transition"
              >
                <Plus className="h-4 w-4" /> Add threshold
              </button>
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2 border-t border-gray-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-gray-600 border border-gray-300 rounded-lg hover:bg-gray-50 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-2 px-5 py-2 text-sm font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition"
            >
              {saving ? (
                <>
                  <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
                  </svg>
                  Saving…
                </>
              ) : (
                initial ? 'Save changes' : 'Create type'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
