import { useState, useEffect, useCallback } from 'react';
import Head from 'next/head';
import Layout from '@/components/Layout';
import Card from '@/components/Card';
import Button from '@/components/Button';
import { api } from '@/lib/api';
import { usePlan } from '@/context/usePlan';
import { PlanGate } from '@/components/PlanGate';
import {
  FileCheck2,
  Users,
  Search,
  ChevronDown,
  ChevronRight,
  Trash2,
  AlertCircle,
  CheckCircle2,
  Clock,
  Shield,
  Download,
  AlertTriangle,
  X,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface WaiverTemplate {
  id: string;
  name: string;
  content: string;
  version: number;
  isRequired: boolean;
  isActive: boolean;
  signatureCount: number;
  createdAt: string;
  updatedAt: string;
}

interface WaiverSignature {
  id: string;
  templateId: string;
  templateName: string;
  waiverVersion: number;
  volunteerId: string;
  volunteerName: string;
  volunteerEmail: string;
  signedAt: string;
  ipAddress: string;
  userAgent: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDate(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatDateTime(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
    hour: 'numeric', minute: '2-digit',
  });
}

function exportCsv(rows: WaiverSignature[], filename: string) {
  const header = ['Volunteer', 'Email', 'Waiver', 'Version', 'Signed At', 'IP', 'Device'];
  const lines = rows.map(r => [
    r.volunteerName, r.volunteerEmail, r.templateName,
    `v${r.waiverVersion}`, formatDateTime(r.signedAt), r.ipAddress, r.userAgent,
  ].map(v => `"${String(v).replace(/"/g, '""')}"`).join(','));
  const csv = [header.join(','), ...lines].join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

// ─── Signature Row ─────────────────────────────────────────────────────────────

function SignatureRow({ sig, onRevoke }: { sig: WaiverSignature; onRevoke: (id: string) => void }) {
  const [confirming, setConfirming] = useState(false);
  const [revoking, setRevoking] = useState(false);

  const handleRevoke = async () => {
    setRevoking(true);
    try {
      await api.delete(`/waivers/signatures/${sig.id}`);
      onRevoke(sig.id);
    } catch {
      setRevoking(false);
      setConfirming(false);
    }
  };

  return (
    <tr className="border-b border-neutral-100 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-700/30 transition-colors">
      <td className="px-4 py-3">
        <div className="text-sm font-medium text-neutral-900 dark:text-neutral-100">{sig.volunteerName}</div>
        <div className="text-xs text-neutral-500 dark:text-neutral-400">{sig.volunteerEmail}</div>
      </td>
      <td className="px-4 py-3 text-sm text-neutral-600 dark:text-neutral-400">
        {formatDateTime(sig.signedAt)}
      </td>
      <td className="px-4 py-3">
        <span className="text-xs font-mono text-neutral-500 dark:text-neutral-400">v{sig.waiverVersion}</span>
      </td>
      <td className="px-4 py-3 text-xs text-neutral-500 dark:text-neutral-400 max-w-[200px] truncate" title={sig.userAgent}>
        {sig.userAgent || '—'}
      </td>
      <td className="px-4 py-3 text-right">
        {confirming ? (
          <div className="flex items-center justify-end gap-2">
            <span className="text-xs text-neutral-500 dark:text-neutral-400">Revoke?</span>
            <button
              onClick={() => setConfirming(false)}
              className="text-xs text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300 transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={handleRevoke}
              disabled={revoking}
              className="text-xs font-medium text-red-600 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300 transition-colors disabled:opacity-50"
            >
              {revoking ? 'Revoking…' : 'Confirm'}
            </button>
          </div>
        ) : (
          <button
            onClick={() => setConfirming(true)}
            className="p-1.5 text-neutral-400 hover:text-red-500 dark:hover:text-red-400 rounded transition-colors opacity-0 group-hover:opacity-100"
            title="Revoke signature"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </td>
    </tr>
  );
}

// ─── Template Card ─────────────────────────────────────────────────────────────

function TemplateCard({
  template,
  signatures,
  onLoadSigs,
  onRevoke,
}: {
  template: WaiverTemplate;
  signatures: WaiverSignature[] | null;
  onLoadSigs: (id: string) => void;
  onRevoke: (sigId: string, templateId: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [search, setSearch] = useState('');

  const handleToggle = () => {
    if (!expanded && signatures === null) {
      onLoadSigs(template.id);
    }
    setExpanded(e => !e);
  };

  const filtered = (signatures ?? []).filter(s =>
    !search || s.volunteerName.toLowerCase().includes(search.toLowerCase()) ||
    s.volunteerEmail.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <Card className="overflow-hidden">
      {/* Header row */}
      <button
        onClick={handleToggle}
        className="w-full flex items-center gap-4 p-4 text-left hover:bg-neutral-50 dark:hover:bg-neutral-700/30 transition-colors"
      >
        <div className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 ${
          template.isActive ? 'bg-primary-100 dark:bg-primary-900/30' : 'bg-neutral-100 dark:bg-neutral-700'
        }`}>
          <FileCheck2 className={`w-5 h-5 ${template.isActive ? 'text-primary-600 dark:text-primary-400' : 'text-neutral-400'}`} />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{template.name}</span>
            {template.isRequired && (
              <span className="text-[11px] font-medium px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400">Required</span>
            )}
            {!template.isActive && (
              <span className="text-[11px] font-medium px-1.5 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-700 text-neutral-500">Inactive</span>
            )}
            <span className="text-[11px] text-neutral-400 dark:text-neutral-500">v{template.version}</span>
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
            Created {formatDate(template.createdAt)} · Last updated {formatDate(template.updatedAt)}
          </p>
        </div>

        <div className="flex items-center gap-4 flex-shrink-0">
          <div className="text-right">
            <p className="text-lg font-bold text-neutral-900 dark:text-neutral-100">{template.signatureCount}</p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">signed</p>
          </div>
          {expanded ? (
            <ChevronDown className="w-4 h-4 text-neutral-400" />
          ) : (
            <ChevronRight className="w-4 h-4 text-neutral-400" />
          )}
        </div>
      </button>

      {/* Expanded signatures */}
      {expanded && (
        <div className="border-t border-neutral-100 dark:border-neutral-700">
          {/* Toolbar */}
          <div className="flex items-center gap-3 px-4 py-3 bg-neutral-50 dark:bg-neutral-700/30">
            <div className="relative flex-1 max-w-xs">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-neutral-400 pointer-events-none" />
              <input
                className="w-full pl-8 pr-3 py-1.5 text-sm border border-neutral-200 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none"
                placeholder="Search volunteers…"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
            {(signatures ?? []).length > 0 && (
              <button
                onClick={() => exportCsv(signatures ?? [], `${template.name}-signatures.csv`)}
                className="flex items-center gap-1.5 text-xs text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 transition-colors px-2 py-1.5 border border-neutral-200 dark:border-neutral-600 rounded-lg hover:bg-white dark:hover:bg-neutral-700"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            )}
          </div>

          {signatures === null ? (
            <div className="flex items-center justify-center py-8">
              <div className="w-5 h-5 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-10">
              {search ? (
                <p className="text-sm text-neutral-500 dark:text-neutral-400">No results for "{search}"</p>
              ) : (
                <>
                  <Users className="w-8 h-8 text-neutral-300 dark:text-neutral-600 mx-auto mb-2" />
                  <p className="text-sm text-neutral-500 dark:text-neutral-400">No signatures yet</p>
                  {template.isRequired && (
                    <p className="text-xs text-neutral-400 dark:text-neutral-500 mt-1">
                      Volunteers will be prompted to sign when they access the portal.
                    </p>
                  )}
                </>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-neutral-100 dark:border-neutral-700">
                    <th className="px-4 py-2 text-left text-xs font-medium text-neutral-500 dark:text-neutral-400">Volunteer</th>
                    <th className="px-4 py-2 text-left text-xs font-medium text-neutral-500 dark:text-neutral-400">Signed At</th>
                    <th className="px-4 py-2 text-left text-xs font-medium text-neutral-500 dark:text-neutral-400">Version</th>
                    <th className="px-4 py-2 text-left text-xs font-medium text-neutral-500 dark:text-neutral-400">Device</th>
                    <th className="px-4 py-2" />
                  </tr>
                </thead>
                <tbody className="group">
                  {filtered.map(sig => (
                    <SignatureRow
                      key={sig.id}
                      sig={sig}
                      onRevoke={id => onRevoke(id, template.id)}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

// ─── Main Page ─────────────────────────────────────────────────────────────────

export default function WaiversPage() {
  const { can } = usePlan();
  const [templates, setTemplates] = useState<WaiverTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  // Map of templateId → signatures (null = not loaded yet)
  const [sigMap, setSigMap] = useState<Record<string, WaiverSignature[] | null>>({});
  const [activeTab, setActiveTab] = useState<'waivers' | 'all-signatures'>('waivers');
  const [allSigs, setAllSigs] = useState<WaiverSignature[]>([]);
  const [allSigsLoading, setAllSigsLoading] = useState(false);
  const [allSigsLoaded, setAllSigsLoaded] = useState(false);
  const [search, setSearch] = useState('');

  useEffect(() => {
    api.get<{ data: WaiverTemplate[] }>('/waivers/templates')
      .then((res: any) => setTemplates(res.data ?? []))
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  const loadSigsForTemplate = useCallback(async (templateId: string) => {
    if (sigMap[templateId] !== undefined) return;
    setSigMap(m => ({ ...m, [templateId]: null }));
    try {
      const res: any = await api.get(`/waivers/signatures?templateId=${encodeURIComponent(templateId)}`);
      setSigMap(m => ({ ...m, [templateId]: res.data ?? [] }));
      setTemplates(ts => ts.map(t => t.id === templateId
        ? { ...t, signatureCount: (res.data ?? []).length }
        : t
      ));
    } catch {
      setSigMap(m => ({ ...m, [templateId]: [] }));
    }
  }, [sigMap]);

  const loadAllSignatures = useCallback(async () => {
    if (allSigsLoaded) return;
    setAllSigsLoading(true);
    try {
      const res: any = await api.get('/waivers/signatures');
      setAllSigs(res.data ?? []);
      setAllSigsLoaded(true);
    } finally {
      setAllSigsLoading(false);
    }
  }, [allSigsLoaded]);

  useEffect(() => {
    if (activeTab === 'all-signatures') loadAllSignatures();
  }, [activeTab, loadAllSignatures]);

  const handleRevoke = useCallback((sigId: string, templateId: string) => {
    setSigMap(m => ({
      ...m,
      [templateId]: (m[templateId] ?? []).filter(s => s.id !== sigId),
    }));
    setAllSigs(prev => prev.filter(s => s.id !== sigId));
    setTemplates(ts => ts.map(t => t.id === templateId
      ? { ...t, signatureCount: Math.max(0, t.signatureCount - 1) }
      : t
    ));
  }, []);

  const totalSigs = templates.reduce((sum, t) => sum + t.signatureCount, 0);
  const requiredCount = templates.filter(t => t.isRequired && t.isActive).length;
  const activeCount = templates.filter(t => t.isActive).length;

  const filteredAllSigs = allSigs.filter(s =>
    !search ||
    s.volunteerName.toLowerCase().includes(search.toLowerCase()) ||
    s.volunteerEmail.toLowerCase().includes(search.toLowerCase()) ||
    s.templateName.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <Layout>
      <Head><title>Waivers — VolunteerFlow</title></Head>
      <PlanGate feature="waivers" mode="blur">
        <div className="max-w-4xl mx-auto">
          {/* Header */}
          <div className="mb-6">
            <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">Waivers</h1>
            <p className="text-neutral-600 dark:text-neutral-400 mt-1">
              Manage liability waivers and view volunteer e-signatures.
            </p>
          </div>

          {error && (
            <div className="flex items-center gap-2 text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 rounded-lg px-4 py-3 mb-4">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              {error}
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center py-20">
              <div className="w-7 h-7 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : (
            <>
              {/* Stats */}
              <div className="grid grid-cols-3 gap-4 mb-6">
                {[
                  { label: 'Total Waivers', value: templates.length, icon: FileCheck2, color: 'text-primary-600 dark:text-primary-400', bg: 'bg-primary-50 dark:bg-primary-900/20' },
                  { label: 'Total Signatures', value: totalSigs, icon: CheckCircle2, color: 'text-green-600 dark:text-green-400', bg: 'bg-green-50 dark:bg-green-900/20' },
                  { label: 'Required Waivers', value: requiredCount, icon: Shield, color: 'text-amber-600 dark:text-amber-400', bg: 'bg-amber-50 dark:bg-amber-900/20' },
                ].map(({ label, value, icon: Icon, color, bg }) => (
                  <Card key={label} className="p-4">
                    <div className="flex items-center gap-3">
                      <div className={`w-9 h-9 rounded-lg ${bg} flex items-center justify-center`}>
                        <Icon className={`w-4.5 h-4.5 ${color}`} />
                      </div>
                      <div>
                        <p className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">{value}</p>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400">{label}</p>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>

              {/* Tabs */}
              <div className="flex gap-1 mb-4 bg-neutral-100 dark:bg-neutral-800 rounded-lg p-1 w-fit">
                {([
                  { id: 'waivers', label: 'Waivers' },
                  { id: 'all-signatures', label: 'All Signatures' },
                ] as const).map(tab => (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors ${
                      activeTab === tab.id
                        ? 'bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 shadow-sm'
                        : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Waivers tab */}
              {activeTab === 'waivers' && (
                <div className="space-y-3">
                  {templates.length === 0 ? (
                    <Card className="p-12 text-center">
                      <FileCheck2 className="w-10 h-10 text-neutral-300 dark:text-neutral-600 mx-auto mb-3" />
                      <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">No waivers created yet</p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-4">
                        Go to <a href="/settings?tab=waivers" className="text-primary-600 dark:text-primary-400 hover:underline">Settings → Waivers</a> to create your first waiver template.
                      </p>
                    </Card>
                  ) : (
                    templates.map(t => (
                      <TemplateCard
                        key={t.id}
                        template={t}
                        signatures={sigMap[t.id] ?? null}
                        onLoadSigs={loadSigsForTemplate}
                        onRevoke={handleRevoke}
                      />
                    ))
                  )}
                </div>
              )}

              {/* All Signatures tab */}
              {activeTab === 'all-signatures' && (
                <Card className="overflow-hidden">
                  <div className="flex items-center gap-3 p-4 border-b border-neutral-100 dark:border-neutral-700">
                    <div className="relative flex-1">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400 pointer-events-none" />
                      <input
                        className="w-full pl-9 pr-3 py-2 text-sm border border-neutral-200 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none"
                        placeholder="Search by name, email, or waiver…"
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                      />
                      {search && (
                        <button onClick={() => setSearch('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300">
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    {allSigsLoaded && allSigs.length > 0 && (
                      <button
                        onClick={() => exportCsv(allSigs, 'all-waiver-signatures.csv')}
                        className="flex items-center gap-1.5 text-sm text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 transition-colors px-3 py-2 border border-neutral-200 dark:border-neutral-600 rounded-lg hover:bg-neutral-50 dark:hover:bg-neutral-700 whitespace-nowrap"
                      >
                        <Download className="w-4 h-4" />
                        Export
                      </button>
                    )}
                  </div>

                  {allSigsLoading ? (
                    <div className="flex items-center justify-center py-12">
                      <div className="w-6 h-6 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
                    </div>
                  ) : filteredAllSigs.length === 0 ? (
                    <div className="text-center py-12">
                      {search ? (
                        <p className="text-sm text-neutral-500 dark:text-neutral-400">No results for "{search}"</p>
                      ) : (
                        <>
                          <CheckCircle2 className="w-8 h-8 text-neutral-300 dark:text-neutral-600 mx-auto mb-2" />
                          <p className="text-sm text-neutral-500 dark:text-neutral-400">No signatures recorded yet</p>
                        </>
                      )}
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full">
                        <thead>
                          <tr className="border-b border-neutral-100 dark:border-neutral-700">
                            <th className="px-4 py-2.5 text-left text-xs font-medium text-neutral-500 dark:text-neutral-400">Volunteer</th>
                            <th className="px-4 py-2.5 text-left text-xs font-medium text-neutral-500 dark:text-neutral-400">Waiver</th>
                            <th className="px-4 py-2.5 text-left text-xs font-medium text-neutral-500 dark:text-neutral-400">Signed At</th>
                            <th className="px-4 py-2.5 text-left text-xs font-medium text-neutral-500 dark:text-neutral-400">Ver.</th>
                            <th className="px-4 py-2.5 text-left text-xs font-medium text-neutral-500 dark:text-neutral-400">Device</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredAllSigs.map(sig => (
                            <tr key={sig.id} className="border-b border-neutral-100 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-700/30 transition-colors">
                              <td className="px-4 py-3">
                                <div className="text-sm font-medium text-neutral-900 dark:text-neutral-100">{sig.volunteerName}</div>
                                <div className="text-xs text-neutral-500 dark:text-neutral-400">{sig.volunteerEmail}</div>
                              </td>
                              <td className="px-4 py-3 text-sm text-neutral-700 dark:text-neutral-300">{sig.templateName}</td>
                              <td className="px-4 py-3 text-sm text-neutral-600 dark:text-neutral-400">{formatDateTime(sig.signedAt)}</td>
                              <td className="px-4 py-3">
                                <span className="text-xs font-mono text-neutral-500 dark:text-neutral-400">v{sig.waiverVersion}</span>
                              </td>
                              <td className="px-4 py-3 text-xs text-neutral-500 dark:text-neutral-400 max-w-[180px] truncate" title={sig.userAgent}>
                                {sig.userAgent || '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <div className="px-4 py-3 border-t border-neutral-100 dark:border-neutral-700 text-xs text-neutral-500 dark:text-neutral-400">
                        {filteredAllSigs.length} {filteredAllSigs.length === 1 ? 'signature' : 'signatures'}
                        {search && allSigs.length !== filteredAllSigs.length && ` (${allSigs.length} total)`}
                      </div>
                    </div>
                  )}
                </Card>
              )}
            </>
          )}
        </div>
      </PlanGate>
    </Layout>
  );
}
