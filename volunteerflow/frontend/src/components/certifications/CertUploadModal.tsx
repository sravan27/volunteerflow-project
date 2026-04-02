import React, { useState, useRef } from 'react';
import { X, Upload, FileText, CheckCircle } from 'lucide-react';
import type { CertificationType, VolunteerCertification, VolCertFormData } from '../../hooks/useCertifications';
import { useCreateCertification, useUploadCertDocument } from '../../hooks/useCertifications';

interface Props {
  certTypes:   CertificationType[];
  volunteerId: string;
  existing?:   VolunteerCertification | null;
  onClose:     () => void;
  onSaved:     (cert: VolunteerCertification) => void;
}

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

  const isPending = creating || uploading;

  function patch(updates: Partial<VolCertFormData>) {
    setForm((f) => ({ ...f, ...updates }));
  }

  // Auto-compute expiry from selected cert type's validity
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
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <h2 className="text-base font-semibold text-gray-900">
            {step === 'done' ? 'Certification saved' : 'Add certification'}
          </h2>
          <button onClick={onClose} className="p-1 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-100 transition">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="px-6 py-5">

          {/* ── Step: Form ── */}
          {step === 'form' && (
            <form onSubmit={handleFormSubmit} className="space-y-4">
              {errors.length > 0 && (
                <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm text-red-700 space-y-1">
                  {errors.map((e, i) => <p key={i}>• {e}</p>)}
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Certification type</label>
                <select
                  value={form.certTypeId}
                  onChange={(e) => handleCertTypeChange(e.target.value)}
                  className="w-full text-sm border border-gray-300 rounded-lg px-3 py-2 bg-white focus:ring-2 focus:ring-blue-500 outline-none"
                >
                  {certTypes.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}{t.isMandatory ? ' *' : ''}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Issue date</label>
                  <input
                    type="date"
                    value={form.issueDate}
                    onChange={(e) => handleIssueDateChange(e.target.value)}
                    className="w-full text-sm border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Expiry date <span className="text-gray-400 font-normal">(optional)</span>
                  </label>
                  <input
                    type="date"
                    value={form.expiryDate}
                    onChange={(e) => patch({ expiryDate: e.target.value })}
                    className="w-full text-sm border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
                <textarea
                  value={form.notes}
                  onChange={(e) => patch({ notes: e.target.value })}
                  rows={2}
                  placeholder="Additional notes..."
                  className="w-full text-sm border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-blue-500 outline-none resize-none"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={onClose}
                  className="px-4 py-2 text-sm font-medium text-gray-600 border border-gray-300 rounded-lg hover:bg-gray-50 transition">
                  Cancel
                </button>
                <button type="submit" disabled={creating}
                  className="px-5 py-2 text-sm font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition">
                  {creating ? 'Saving…' : 'Next: Upload document →'}
                </button>
              </div>
            </form>
          )}

          {/* ── Step: Upload ── */}
          {step === 'upload' && (
            <div className="space-y-4">
              <p className="text-sm text-gray-600">
                Upload proof of certification (PDF, JPG, or PNG). You can skip this and upload later.
              </p>

              {uploadError && (
                <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm text-red-700">{uploadError}</div>
              )}

              <div
                className={`border-2 border-dashed rounded-xl p-8 text-center transition-colors ${
                  dragOver ? 'border-blue-500 bg-blue-50' : 'border-gray-300'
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
                    <svg className="animate-spin h-8 w-8 mx-auto mb-2 text-blue-600" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
                    </svg>
                    <p className="text-sm text-gray-600">Uploading…</p>
                  </>
                ) : (
                  <>
                    <Upload className="h-8 w-8 mx-auto mb-2 text-gray-400" />
                    <p className="text-sm font-medium text-gray-700">Drop file here or click to browse</p>
                    <p className="text-xs text-gray-400 mt-1">PDF, JPG, PNG · Max 50 MB</p>
                  </>
                )}
              </div>

              <div className="flex justify-between items-center pt-1">
                <button
                  onClick={() => { if (savedCert) onSaved(savedCert); }}
                  className="text-sm text-gray-500 hover:underline"
                >
                  Skip — upload later
                </button>
              </div>
            </div>
          )}

          {/* ── Step: Done ── */}
          {step === 'done' && (
            <div className="text-center py-4 space-y-3">
              <CheckCircle className="h-12 w-12 mx-auto text-green-500" />
              <p className="font-semibold text-gray-900">Certification saved!</p>
              <p className="text-sm text-gray-500">The certification has been recorded and the document uploaded.</p>
              <button
                onClick={onClose}
                className="mt-2 px-5 py-2 text-sm font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition"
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
