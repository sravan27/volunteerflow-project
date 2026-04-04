// src/components/people/ImportWizard.tsx
import { useState, useRef } from 'react';
import Button from '@/components/Button';
import {
  Upload,
  ArrowRight,
  AlertCircle,
  Download,
  Check,
  X,
  Users,
  RefreshCw,
  FileText,
} from 'lucide-react';

// ─── Types ───────────────────────────────────────────────────────────────────

export type ImportStep = 'upload' | 'map' | 'preview' | 'done';

export interface ColumnMapping { csvCol: string; field: string; }
export interface ParsedRow { [key: string]: string; }
export interface MappedVolunteer { name: string; email: string; phone: string; location: string; status: string; skills: string; [key: string]: string; }

// ─── Constants ───────────────────────────────────────────────────────────────

const VOLUNTEER_FIELDS = [
  { key: 'name', label: 'Full Name', required: true },
  { key: 'email', label: 'Email', required: true },
  { key: 'phone', label: 'Phone', required: false },
  { key: 'location', label: 'Location / City', required: false },
  { key: 'status', label: 'Status (active/inactive)', required: false },
  { key: 'skills', label: 'Skills (comma-separated)', required: false },
  { key: 'joinDate', label: 'Join Date', required: false },
  { key: '__skip', label: '— Skip this column —', required: false },
];

const SAMPLE_CSV = `First Name,Last Name,Email,Phone,City,Skills
Jane,Smith,jane.smith@email.com,555-0101,New York,"Community Outreach, Fundraising"
Carlos,Rivera,c.rivera@email.com,555-0102,Los Angeles,Event Planning
Mia,Patel,mia.patel@email.com,555-0103,Chicago,"Teaching, Mentorship"`;

export const IMPORT_STEPS: { id: ImportStep; label: string }[] = [
  { id: 'upload', label: 'Upload' },
  { id: 'map', label: 'Map columns' },
  { id: 'preview', label: 'Preview' },
  { id: 'done', label: 'Done' },
];

// ─── Helpers ─────────────────────────────────────────────────────────────────

export function parseCsvData(text: string): { headers: string[]; rows: ParsedRow[] } {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2) return { headers: [], rows: [] };
  const headers = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
  const rows = lines.slice(1).map((line) => {
    const values: string[] = [];
    let cur = ''; let inQ = false;
    for (let i = 0; i < line.length; i++) {
      if (line[i] === '"') { inQ = !inQ; }
      else if (line[i] === ',' && !inQ) { values.push(cur.trim()); cur = ''; }
      else { cur += line[i]; }
    }
    values.push(cur.trim());
    const row: ParsedRow = {};
    headers.forEach((h, i) => { row[h] = values[i] ?? ''; });
    return row;
  });
  return { headers, rows };
}

export function autoMapCols(headers: string[]): Record<string, string> {
  const map: Record<string, string> = {};
  headers.forEach((h) => {
    const l = h.toLowerCase();
    if (l.includes('first') && l.includes('name')) map[h] = '__first';
    else if (l.includes('last') && l.includes('name')) map[h] = '__last';
    else if (l === 'name' || l === 'full name' || l === 'fullname') map[h] = 'name';
    else if (l.includes('email')) map[h] = 'email';
    else if (l.includes('phone') || l.includes('mobile')) map[h] = 'phone';
    else if (l.includes('city') || l.includes('location') || l.includes('address')) map[h] = 'location';
    else if (l.includes('skill')) map[h] = 'skills';
    else if (l.includes('status')) map[h] = 'status';
    else map[h] = '__skip';
  });
  return map;
}

const inputCls = 'w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500';

// ─── Step components ─────────────────────────────────────────────────────────

function ImportUploadStep({ onParsed }: { onParsed: (h: string[], r: ParsedRow[]) => void }) {
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'file' | 'paste'>('file');
  const [pasted, setPasted] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const process = (text: string) => {
    const { headers, rows } = parseCsvData(text);
    if (!headers.length || !rows.length) { setError('Could not parse CSV — ensure it has a header row and at least one data row.'); return; }
    setError(''); onParsed(headers, rows);
  };
  const handleFile = (file: File) => {
    if (!file.name.endsWith('.csv') && !file.name.endsWith('.txt')) { setError('Please upload a .csv file.'); return; }
    if (file.type && !['text/csv', 'text/plain', 'application/vnd.ms-excel'].includes(file.type)) {
      setError('Please upload a valid CSV file.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) { setError('File is too large. Maximum size is 5 MB.'); return; }
    const reader = new FileReader();
    reader.onload = (e) => process(e.target?.result as string);
    reader.readAsText(file);
  };

  return (
    <div>
      <div className="flex gap-1 mb-5 bg-neutral-100 dark:bg-neutral-800 p-1 rounded-xl w-fit">
        {(['file', 'paste'] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`px-4 py-1.5 rounded-lg text-sm font-semibold transition-all ${tab === t ? 'bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 shadow-sm' : 'text-neutral-500 dark:text-neutral-400'}`}>
            {t === 'file' ? 'Upload file' : 'Paste CSV'}
          </button>
        ))}
      </div>
      {tab === 'file' ? (
        <div
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); if (e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]); }}
          onClick={() => inputRef.current?.click()}
          className={`border-2 border-dashed rounded-xl p-10 text-center cursor-pointer transition-colors ${dragging ? 'border-primary-400 bg-primary-50 dark:bg-primary-900/20' : 'border-neutral-200 dark:border-neutral-700 hover:border-primary-300 dark:hover:border-primary-700'}`}
        >
          <Upload className="w-8 h-8 mx-auto mb-2 text-neutral-300 dark:text-neutral-600" />
          <p className="text-sm font-semibold text-neutral-700 dark:text-neutral-300 mb-1">Drop your CSV file here</p>
          <p className="text-xs text-neutral-400">or click to browse</p>
          <input ref={inputRef} type="file" accept=".csv,.txt" className="hidden" onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])} />
        </div>
      ) : (
        <div>
          <textarea value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder={SAMPLE_CSV} rows={7} className={inputCls + ' font-mono resize-none'} />
          <Button onClick={() => process(pasted)} disabled={!pasted.trim()} className="mt-3 flex items-center gap-2">Parse data <ArrowRight className="w-4 h-4" /></Button>
        </div>
      )}
      {error && <div className="mt-4 flex items-start gap-2 p-3 bg-danger-50 dark:bg-danger-900/20 border border-danger-200 dark:border-danger-800 rounded-lg text-sm text-danger-700 dark:text-danger-400"><AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />{error}</div>}
      <div className="mt-5 pt-4 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-between">
        <p className="text-xs text-neutral-400">Need a template?</p>
        <button onClick={() => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([SAMPLE_CSV], { type: 'text/csv' })); a.download = 'volunteer-import-sample.csv'; a.click(); }} className="flex items-center gap-1.5 text-xs font-semibold text-primary-600 dark:text-primary-400 hover:underline">
          <Download className="w-3.5 h-3.5" /> Download sample CSV
        </button>
      </div>
    </div>
  );
}

function ImportMapStep({ headers, rows, mapping, setMapping, onNext, onBack }: { headers: string[]; rows: ParsedRow[]; mapping: Record<string, string>; setMapping: (m: Record<string, string>) => void; onNext: () => void; onBack: () => void; }) {
  const emailMapped = Object.values(mapping).includes('email');
  const nameMapped = Object.values(mapping).includes('name') || Object.values(mapping).includes('__first');
  const canProceed = emailMapped && nameMapped;
  return (
    <div>
      <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-4">Match each column to a volunteer field. Auto-mapping applied where possible.</p>
      <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
        {headers.map((h) => (
          <div key={h} className="grid grid-cols-2 gap-3 items-center p-3 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl">
            <div>
              <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{h}</p>
              <p className="text-xs text-neutral-400 mt-0.5 font-mono truncate">{rows.slice(0, 2).map((r) => r[h]).filter(Boolean).join(', ')}</p>
            </div>
            <select value={mapping[h] ?? '__skip'} onChange={(e) => setMapping({ ...mapping, [h]: e.target.value })} className={inputCls}>
              {VOLUNTEER_FIELDS.map((f) => <option key={f.key} value={f.key}>{f.label}{f.required ? ' *' : ''}</option>)}
              <option value="__first">First Name (combine)</option>
              <option value="__last">Last Name (combine)</option>
            </select>
          </div>
        ))}
      </div>
      {!canProceed && <div className="mt-3 flex items-start gap-2 p-3 bg-warning-50 dark:bg-warning-900/20 border border-warning-200 dark:border-warning-800 rounded-lg text-sm text-warning-700 dark:text-warning-400"><AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />Map at least <strong className="mx-1">Name</strong> and <strong>Email</strong> to continue.</div>}
      <div className="flex justify-between mt-5">
        <Button variant="secondary" onClick={onBack}>Back</Button>
        <Button onClick={onNext} disabled={!canProceed} className="flex items-center gap-2">Preview <ArrowRight className="w-4 h-4" /></Button>
      </div>
    </div>
  );
}

function ImportPreviewStep({ rows, mapping, onImport, onBack, importing }: { rows: ParsedRow[]; mapping: Record<string, string>; onImport: (v: MappedVolunteer[]) => void; onBack: () => void; importing: boolean; }) {
  const mapped: MappedVolunteer[] = rows.map((row) => {
    const vol: MappedVolunteer = { name: '', email: '', phone: '', location: '', status: 'active', skills: '' };
    let firstName = ''; let lastName = '';
    Object.entries(mapping).forEach(([col, field]) => {
      if (field === '__skip') return;
      if (field === '__first') firstName = row[col] ?? '';
      else if (field === '__last') lastName = row[col] ?? '';
      else vol[field] = row[col] ?? '';
    });
    if (firstName || lastName) vol.name = `${firstName} ${lastName}`.trim();
    return vol;
  });
  const valid = mapped.filter((v) => v.name && v.email);
  const invalid = mapped.filter((v) => !v.name || !v.email);
  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <p className="text-xs text-neutral-500 dark:text-neutral-400">
          {valid.length} valid · {invalid.length} will be skipped (missing name or email)
          {mapped.length > 50 && <span className="ml-1 text-warning-600 dark:text-warning-400">(showing first 50 of {mapped.length})</span>}
        </p>
        {invalid.length > 0 && <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-warning-100 dark:bg-warning-900/30 text-warning-700 dark:text-warning-400"><AlertCircle className="w-3 h-3" />{invalid.length} skipped</span>}
      </div>
      <div className="overflow-x-auto rounded-xl border border-neutral-100 dark:border-neutral-800 max-h-64 overflow-y-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0">
            <tr className="bg-neutral-50 dark:bg-neutral-800 border-b border-neutral-100 dark:border-neutral-800">
              <th className="px-3 py-2.5 text-left text-xs font-bold uppercase tracking-wider text-neutral-400">Name</th>
              <th className="px-3 py-2.5 text-left text-xs font-bold uppercase tracking-wider text-neutral-400">Email</th>
              <th className="px-3 py-2.5 text-left text-xs font-bold uppercase tracking-wider text-neutral-400 hidden sm:table-cell">Location</th>
              <th className="px-3 py-2.5 text-center text-xs font-bold uppercase tracking-wider text-neutral-400">OK</th>
            </tr>
          </thead>
          <tbody>
            {mapped.slice(0, 50).map((v, i) => {
              const ok = !!(v.name && v.email);
              return (
                <tr key={i} className={`border-b border-neutral-50 dark:border-neutral-800/50 ${!ok ? 'opacity-40' : ''}`}>
                  <td className="px-3 py-2 font-medium text-neutral-900 dark:text-neutral-100">{v.name || <span className="text-danger-400 italic text-xs">missing</span>}</td>
                  <td className="px-3 py-2 text-neutral-600 dark:text-neutral-300 text-xs">{v.email || <span className="text-danger-400 italic">missing</span>}</td>
                  <td className="px-3 py-2 text-neutral-500 dark:text-neutral-400 text-xs hidden sm:table-cell">{v.location || '—'}</td>
                  <td className="px-3 py-2 text-center">
                    {ok ? <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-success-100 dark:bg-success-900/30"><Check className="w-2.5 h-2.5 text-success-600 dark:text-success-400" /></span>
                       : <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-danger-100 dark:bg-danger-900/30"><X className="w-2.5 h-2.5 text-danger-600 dark:text-danger-400" /></span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex justify-between mt-5">
        <Button variant="secondary" onClick={onBack}>Back</Button>
        <Button onClick={() => onImport(valid)} disabled={valid.length === 0 || importing} className="flex items-center gap-2">
          {importing ? <><div className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />Importing…</> : <><Users className="w-4 h-4" />Import {valid.length} volunteer{valid.length !== 1 ? 's' : ''}</>}
        </Button>
      </div>
    </div>
  );
}

function ImportDoneStep({ count, onReset, onClose }: { count: number; onReset: () => void; onClose: () => void }) {
  return (
    <div className="text-center py-4">
      <div className="w-16 h-16 rounded-full bg-success-100 dark:bg-success-900/30 flex items-center justify-center mx-auto mb-4">
        <Check className="w-8 h-8 text-success-600 dark:text-success-400" />
      </div>
      <h3 className="text-lg font-bold text-neutral-900 dark:text-neutral-100 mb-2">Import complete!</h3>
      <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-6">{count} volunteer{count !== 1 ? 's' : ''} imported and added to your list.</p>
      <div className="flex gap-3 justify-center">
        <Button variant="secondary" onClick={onReset} className="flex items-center gap-2"><RefreshCw className="w-4 h-4" />Import more</Button>
        <Button onClick={onClose} className="flex items-center gap-2"><Users className="w-4 h-4" />Done</Button>
      </div>
    </div>
  );
}

// ─── Main ImportWizard component ─────────────────────────────────────────────

export interface ImportWizardProps {
  importStep: ImportStep;
  importHeaders: string[];
  importRows: ParsedRow[];
  importMapping: Record<string, string>;
  importedCount: number;
  importing: boolean;
  onClose: () => void;
  onParsed: (h: string[], r: ParsedRow[]) => void;
  onSetMapping: (m: Record<string, string>) => void;
  onNextStep: () => void;
  onBackStep: () => void;
  onImport: (v: MappedVolunteer[]) => void;
  onReset: () => void;
}

export function ImportWizard({
  importStep,
  importHeaders,
  importRows,
  importMapping,
  importedCount,
  importing,
  onClose,
  onParsed,
  onSetMapping,
  onNextStep,
  onBackStep,
  onImport,
  onReset,
}: ImportWizardProps) {
  return (
    <div className="fixed inset-0 bg-black/50 dark:bg-black/70 flex items-center justify-center p-4 z-[9999]" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="bg-white dark:bg-neutral-800 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto border border-neutral-200 dark:border-neutral-700" onClick={(e) => e.stopPropagation()}>
        {/* Modal header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-200 dark:border-neutral-700">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center">
              <FileText className="w-4 h-4 text-primary-600 dark:text-primary-400" />
            </div>
            <div>
              <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">Import Volunteers</h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">Bulk import from a CSV file</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-lg transition-colors">
            <X className="w-5 h-5 text-neutral-500" />
          </button>
        </div>

        {/* Progress stepper */}
        {importStep !== 'done' && (
          <div className="flex items-center gap-2 px-6 py-3 border-b border-neutral-100 dark:border-neutral-700">
            {IMPORT_STEPS.filter(s => s.id !== 'done').map((s, i, arr) => {
              const stepIdx = IMPORT_STEPS.findIndex(x => x.id === importStep);
              const thisIdx = IMPORT_STEPS.findIndex(x => x.id === s.id);
              const done = thisIdx < stepIdx;
              const active = s.id === importStep;
              return (
                <div key={s.id} className="flex items-center gap-2 flex-1">
                  <div className={`flex items-center gap-2 ${active ? 'text-primary-600 dark:text-primary-400' : done ? 'text-success-600 dark:text-success-400' : 'text-neutral-400'}`}>
                    <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 ${active ? 'bg-primary-600 text-white' : done ? 'bg-success-500 text-white' : 'bg-neutral-200 dark:bg-neutral-700 text-neutral-500'}`}>
                      {done ? <Check className="w-3.5 h-3.5" /> : i + 1}
                    </div>
                    <span className="text-xs font-medium hidden sm:block">{s.label}</span>
                  </div>
                  {i < arr.length - 1 && <div className={`flex-1 h-px ${done ? 'bg-success-400' : 'bg-neutral-200 dark:bg-neutral-700'}`} />}
                </div>
              );
            })}
          </div>
        )}

        {/* Step content */}
        <div className="p-6">
          {importStep === 'upload'  && <ImportUploadStep onParsed={onParsed} />}
          {importStep === 'map'     && <ImportMapStep headers={importHeaders} rows={importRows} mapping={importMapping} setMapping={onSetMapping} onNext={onNextStep} onBack={onBackStep} />}
          {importStep === 'preview' && <ImportPreviewStep rows={importRows} mapping={importMapping} onImport={onImport} onBack={onBackStep} importing={importing} />}
          {importStep === 'done'    && <ImportDoneStep count={importedCount} onReset={onReset} onClose={onClose} />}
        </div>
      </div>
    </div>
  );
}
