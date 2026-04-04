import React, { useState, useRef } from 'react';
import { X, Upload, CheckCircle2, RefreshCw } from 'lucide-react';
import type { CertificationType, VolunteerCertification, VolCertFormData } from '../../hooks/useCertifications';
import { useCreateCertification, useUploadCertDocument } from '../../hooks/useCertifications';

interface Props {
  certTypes:   CertificationType[];
  volunteerId: string;
  existing?:   VolunteerCertification | null;
  onClose:     () => void;
  onSaved:     (cert: VolunteerCertification) => void;
}

const inputCls = 'w-full text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg px-3 py-2 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500 transition';
const labelCls = 'block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1';

export default function CertUploadModal({ certTypes, volunteerId, existing, onClose, onSaved }: Props) {
  const [step, setStep] = useState<'form' | 'upload' | 'done'>('form');
  const [savedCert, setSavedCert] = useState<VolunteerCertification | null>(null);
  const [uploadError, setUploadError] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState<VolCertFormData>({
    volunteerId,
    certTypeId:  existing?.certTypeId  ?? certTypes[0]?.id ?? '',
    issueDate:   existing?.issueDate   ?? new Date().toISOString().split('T')[0],
    expiryDate:  existing?.expiryDate  ?? '',
    notes:       existing?.notes       ?? '',
  });
  const [errors, setErrors] = useState<string[]>([]);

  const { mutateAsync: createCert, isPending: creating } = useCreateCertification();
  const { upload: uploadDoc, isPending: uploading }       = useUploadCertDocument(savedCert?.id ?? '');

  function patch(updates: Partial<VolCertFormData>) {
    setForm((f) => ({ ...f, ...updates }));
  }

  function handleCertTypeChange(id: string) {
    const ct = certTypes.find((t) => t.id === id);
    let expiry = form.expiryDate;
    if (ct?.validityDays && form.issueDate) {
      const d = new Date(form.issueDate);
      d.setDate(d.getDate() + ct.validityDays);
      expiry = d.toISOString().split('T')[0];
    }
    patch({ certTypeId: id, expiryDate: expiry });
  }

  function handleIssueDateChange(v: string) {
    const ct = certTypes.find((t) => t.id === form.certTypeId);
    let expiry = form.expiryDate;
    if (ct?.validityDays && v) {
      const d = new Date(v);
      d.setDate(d.getDate() + ct.validityDays);
      expiry = d.toISOString().split('T')[0];
    }
    patch({ issueDate: v, expiryDate: expiry });
  }

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    const errs: string[] = [];
    if (!form.certTypeId) errs.push('Select a certification type');
    if (!form.issueDate)  errs.push('Issue date is required');
    if (errs.length) { setErrors(errs); return; }
    setErrors([]);
    const cert = await createCert(form);
    setSavedCert(cert);
    setStep('upload');
  }

  async function handleFile(file: File) {
    if (!savedCert) return;
    setUploadError('');
    try {
      const updated = await uploadDoc(file);
      onSaved(updated);
      setStep('done');
    } catch (e: unknown) {
      setUploadError(e instanceof Error ? e.message : 'Upload failed');
    }
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-md">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-200 dark:border-neutral-700">
          <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
            {step === 'done' ? 'Certification saved' : 'Add certification'}
          </h2>
          <button onClick={onClose} className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-6 py-5">

          {/* ── Step: Form ── */}
          {step === 'form' && (
            <form onSubmit={handleFormSubmit} className="space-y-4">
              {errors.length > 0 && (
                <div className="bg-danger-50 dark:bg-danger-900/20 border border-danger-200 dark:border-danger-800 rounded-lg p-3 text-sm text-danger-700 dark:text-danger-400 space-y-1">
                  {errors.map((e, i) => <p key={i}>• {e}</p>)}
                </div>
              )}

              <div>
                <label className={labelCls}>Certification type</label>
                <select
                  value={form.certTypeId}
                  onChange={(e) => handleCertTypeChange(e.target.value)}
                  className={inputCls}
                >
                  {certTypes.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}{t.isMandatory ? ' *' : ''}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Issue date</label>
                  <input
                    type="date"
                    value={form.issueDate}
                    onChange={(e) => handleIssueDateChange(e.target.value)}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>
                    Expiry <span className="text-neutral-400 dark:text-neutral-500 font-normal">(optional)</span>
                  </label>
                  <input
                    type="date"
                    value={form.expiryDate}
                    onChange={(e) => patch({ expiryDate: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </div>

              <div>
                <label className={labelCls}>Notes</label>
                <textarea
                  value={form.notes}
                  onChange={(e) => patch({ notes: e.target.value })}
                  rows={2}
                  placeholder="Additional notes..."
                  className={`${inputCls} resize-none`}
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={onClose}
                  className="px-4 py-2 text-sm font-medium text-neutral-600 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-700 rounded-lg hover:bg-neutral-50 dark:hover:bg-neutral-800 transition">
                  Cancel
                </button>
                <button type="submit" disabled={creating}
                  className="flex items-center gap-2 px-5 py-2 text-sm font-semibold bg-primary-600 hover:bg-primary-700 text-white rounded-lg disabled:opacity-50 transition">
                  {creating && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
                  {creating ? 'Saving…' : 'Next: Upload document →'}
                </button>
              </div>
            </form>
          )}

          {/* ── Step: Upload ── */}
          {step === 'upload' && (
            <div className="space-y-4">
              <p className="text-sm text-neutral-600 dark:text-neutral-400">
                Upload proof of certification (PDF, JPG, or PNG). You can skip this and upload later.
              </p>

              {uploadError && (
                <div className="bg-danger-50 dark:bg-danger-900/20 border border-danger-200 dark:border-danger-800 rounded-lg p-3 text-sm text-danger-700 dark:text-danger-400">{uploadError}</div>
              )}

              <div
                className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-colors ${
                  dragOver
                    ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20'
                    : 'border-neutral-200 dark:border-neutral-700 hover:border-primary-400 dark:hover:border-primary-600'
                } ${uploading ? 'opacity-50 pointer-events-none' : ''}`}
                onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png"
                  className="hidden"
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }}
                />
                {uploading ? (
                  <>
                    <RefreshCw className="h-8 w-8 mx-auto mb-2 text-primary-600 dark:text-primary-400 animate-spin" />
                    <p className="text-sm text-neutral-600 dark:text-neutral-400">Uploading…</p>
                  </>
                ) : (
                  <>
                    <Upload className="h-8 w-8 mx-auto mb-2 text-neutral-400 dark:text-neutral-500" />
                    <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Drop file here or click to browse</p>
                    <p className="text-xs text-neutral-400 dark:text-neutral-500 mt-1">PDF, JPG, PNG · Max 50 MB</p>
                  </>
                )}
              </div>

              <div className="flex justify-between items-center pt-1">
                <button
                  onClick={() => { if (savedCert) onSaved(savedCert); }}
                  className="text-sm text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:underline transition"
                >
                  Skip — upload later
                </button>
              </div>
            </div>
          )}

          {/* ── Step: Done ── */}
          {step === 'done' && (
            <div className="text-center py-4 space-y-3">
              <CheckCircle2 className="h-12 w-12 mx-auto text-success-500" />
              <p className="font-semibold text-neutral-900 dark:text-neutral-100">Certification saved!</p>
              <p className="text-sm text-neutral-500 dark:text-neutral-400">The certification has been recorded and the document uploaded.</p>
              <button
                onClick={onClose}
                className="mt-2 px-5 py-2 text-sm font-semibold bg-primary-600 hover:bg-primary-700 text-white rounded-lg transition"
              >
                Done
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
