import Head from 'next/head';
import { useRouter } from 'next/router';
import { useState } from 'react';
import toast from 'react-hot-toast';
import {
  Shield, Plus, Download, Bell, ChevronRight,
  CheckCircle2, AlertTriangle, XCircle, Infinity as InfinityIcon,
} from 'lucide-react';
import Layout from '@/components/Layout';
import Card from '@/components/Card';
import Button from '@/components/Button';
import { UpgradeNudge } from '@/components/PlanGate';
import { usePlan } from '@/context/usePlan';
import {
  useCertTypes,
  useCertifications,
  useComplianceSummary,
  useCreateCertType,
  useUpdateCertType,
  useDeleteCertType,
  useDeleteCertification,
  useUpdateCertification,
  useSendReminders,
  type CertificationType,
  type VolunteerCertification,
} from '@/hooks/useCertifications';
import CertStatusBadge from '@/components/certifications/CertStatusBadge';
import CertTypeForm from '@/components/certifications/CertTypeForm';
import CertComplianceTable from '@/components/certifications/CertComplianceTable';
import CertUploadModal from '@/components/certifications/CertUploadModal';

// ── Stat card ─────────────────────────────────────────────────────────────────

function StatCard({ label, value, icon, color, sub }: {
  label: string; value: number; icon: React.ReactNode; color: string; sub?: string
}) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4 flex items-center gap-4">
      <div className={`p-2.5 rounded-lg ${color}`}>{icon}</div>
      <div>
        <p className="text-2xl font-bold text-gray-900">{value.toLocaleString()}</p>
        <p className="text-xs text-gray-500">{label}</p>
        {sub && <p className="text-[10px] text-gray-400 mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

// ── Compliance bar ────────────────────────────────────────────────────────────

function ComplianceBar({ total, has, expired, expiring }: {
  total: number; has: number; expired: number; expiring: number
}) {
  if (total === 0) return <span className="text-xs text-gray-400">No volunteers</span>;
  const pct = Math.round((has / total) * 100);
  return (
    <div className="flex items-center gap-3">
      <div className="flex-1 bg-gray-100 rounded-full h-2 overflow-hidden">
        <div
          className="h-full rounded-full bg-green-500 transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="text-xs font-semibold text-gray-700 w-10 text-right">{pct}%</span>
      {expired   > 0 && <span className="text-xs text-red-600">{expired} expired</span>}
      {expiring  > 0 && <span className="text-xs text-yellow-600">{expiring} expiring</span>}
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

type FilterStatus = 'all' | 'expiring_soon' | 'expired' | 'active';
const STATUS_OPTIONS: { value: FilterStatus; label: string }[] = [
  { value: 'all',           label: 'All' },
  { value: 'active',        label: 'Active' },
  { value: 'expiring_soon', label: 'Expiring soon' },
  { value: 'expired',       label: 'Expired' },
];

export default function CertificationsPage() {
  const router = useRouter();
  const { can } = usePlan();
  const canTrack   = can('certifications_tracking');
  const canEnforce = can('certifications_enforcement');

  // Modals
  const [showTypeForm, setShowTypeForm]   = useState(false);
  const [editingType, setEditingType]     = useState<CertificationType | null>(null);
  const [showUpload, setShowUpload]       = useState(false);
  const [deleteTypeConfirm, setDeleteTypeConfirm] = useState<string | null>(null);
  const [deleteCertConfirm, setDeleteCertConfirm] = useState<string | null>(null);

  // Filters
  const [statusFilter, setStatusFilter]   = useState<FilterStatus>('all');
  const [certTypeFilter, setCertTypeFilter] = useState('');
  const [activeTab, setActiveTab]          = useState<'overview' | 'certs' | 'types'>('overview');

  // Data
  const { data: certTypes,   isLoading: loadingTypes }       = useCertTypes();
  const { data: certs,       isLoading: loadingCerts }       = useCertifications({
    certTypeId: certTypeFilter || undefined,
    status:     statusFilter !== 'all' ? statusFilter : undefined,
  });
  const { data: compliance,  isLoading: loadingCompliance }  = useComplianceSummary();

  // Mutations
  const { mutateAsync: createType,   isPending: creatingType } = useCreateCertType();
  const { mutateAsync: updateType,   isPending: updatingType } = useUpdateCertType(editingType?.id ?? '');
  const { mutate: deleteCertType,    isPending: deletingType } = useDeleteCertType();
  const { mutate: deleteCert,        isPending: deletingCert } = useDeleteCertification();
  const { mutateAsync: updateCert }                            = useUpdateCertification('');
  const { mutate: sendReminders,     isPending: reminding }   = useSendReminders();

  // Aggregate stats
  const totalCerts    = certs.length;
  const expiringSoon  = certs.filter((c) => c.status === 'expiring_soon').length;
  const expired       = certs.filter((c) => c.status === 'expired').length;
  const active        = certs.filter((c) => c.status === 'active' || c.status === 'no_expiry').length;

  async function handleSaveType(data: Parameters<typeof createType>[0]) {
    try {
      if (editingType) {
        await updateType(data);
        toast.success('Certification type updated');
      } else {
        await createType(data);
        toast.success('Certification type created');
      }
      setShowTypeForm(false);
      setEditingType(null);
    } catch {
      toast.error('Failed to save certification type');
    }
  }

  function handleDeleteType(id: string) {
    if (deleteTypeConfirm !== id) { setDeleteTypeConfirm(id); return; }
    deleteCertType(id, {
      onSuccess: () => { toast.success('Certification type deleted'); setDeleteTypeConfirm(null); },
      onError:   () => toast.error('Failed to delete'),
    });
  }

  function handleDeleteCert(id: string) {
    if (deleteCertConfirm !== id) { setDeleteCertConfirm(id); return; }
    deleteCert(id, {
      onSuccess: () => { toast.success('Certification removed'); setDeleteCertConfirm(null); },
      onError:   () => toast.error('Failed to delete'),
    });
  }

  async function handleVerify(id: string) {
    try {
      await (useUpdateCertification as unknown as (id: string) => ReturnType<typeof useUpdateCertification>)(id).mutateAsync({ verified: true });
      toast.success('Marked as verified');
    } catch {
      toast.error('Failed to verify');
    }
  }

  function handleExport() {
    const base = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api').replace(/\/$/, '');
    fetch(`${base}/certifications/export`, { credentials: 'include' })
      .then((r) => r.blob())
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        const dl  = document.createElement('a');
        dl.href     = url;
        dl.download  = `certifications-${Date.now()}.csv`;
        dl.click();
        URL.revokeObjectURL(url);
      })
      .catch(() => toast.error('Export failed'));
  }

  function handleBulkRemind() {
    sendReminders(undefined, {
      onSuccess: (d) => toast.success(`Sent ${d.sent} reminder${d.sent !== 1 ? 's' : ''}`),
      onError:   () => toast.error('Failed to send reminders'),
    });
  }

  return (
    <Layout>
      <Head><title>Certifications · VolunteerFlow</title></Head>

        <div className="max-w-6xl mx-auto px-4 py-8 space-y-6">

          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
                <Shield className="h-6 w-6 text-blue-600" />
                Certifications
              </h1>
              <p className="text-sm text-gray-500 mt-1">
                Track volunteer certifications, licenses, and compliance requirements
              </p>
            </div>
            {canTrack && (
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  onClick={handleBulkRemind}
                  disabled={reminding}
                  className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-gray-600 border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50 transition"
                >
                  <Bell className="h-4 w-4" />
                  {reminding ? 'Sending…' : 'Send reminders'}
                </button>
                <button
                  onClick={handleExport}
                  className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-gray-600 border border-gray-300 rounded-lg hover:bg-gray-50 transition"
                >
                  <Download className="h-4 w-4" /> Export CSV
                </button>
                <Button onClick={() => setShowUpload(true)}>
                  <Plus className="h-4 w-4 mr-1" /> Add certification
                </Button>
              </div>
            )}
          </div>

          {/* Grow upgrade nudge for Discover users */}
          {!canTrack && (
            <UpgradeNudge
              feature="certifications_tracking"
              label="Upgrade to Grow to manage certification types, set expiration alerts, and view compliance reports"
            />
          )}

          {/* Stats row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="Total certifications" value={totalCerts}   icon={<Shield className="h-5 w-5 text-blue-600" />}       color="bg-blue-50" />
            <StatCard label="Active"               value={active}       icon={<CheckCircle2 className="h-5 w-5 text-green-600" />} color="bg-green-50" />
            <StatCard label="Expiring soon"        value={expiringSoon} icon={<AlertTriangle className="h-5 w-5 text-yellow-600" />} color="bg-yellow-50" sub="within 30 days" />
            <StatCard label="Expired"              value={expired}      icon={<XCircle className="h-5 w-5 text-red-500" />}        color="bg-red-50" />
          </div>

          {/* Tabs */}
          <div className="flex border-b border-gray-200 gap-1">
            {([
              ['certs',    'All certifications', true],
              ['overview', 'Compliance overview', canTrack],
              ['types',    'Certification types', canTrack],
            ] as const).filter(([, , show]) => show).map(([t, label]) => (
              <button
                key={t}
                onClick={() => setActiveTab(t as typeof activeTab)}
                className={`px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition ${
                  activeTab === t ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* ── Tab: Compliance Overview ── */}
          {activeTab === 'overview' && (
            <Card>
              <div className="flex items-center justify-between mb-5">
                <h2 className="text-base font-semibold text-gray-900">Compliance by certification type</h2>
              </div>

              {loadingCompliance ? (
                <div className="space-y-3">
                  {[...Array(3)].map((_, i) => <div key={i} className="h-12 bg-gray-100 rounded-xl animate-pulse" />)}
                </div>
              ) : compliance.length === 0 ? (
                <p className="text-center py-10 text-gray-400 text-sm">No certification types defined yet.</p>
              ) : (
                <div className="space-y-2">
                  {compliance.map((row) => (
                    <div
                      key={row.type_id}
                      className="flex items-center gap-4 p-4 rounded-xl border border-gray-100 hover:border-blue-200 hover:bg-blue-50/30 cursor-pointer transition"
                      onClick={() => router.push(`/certifications/${row.type_id}`)}
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1.5">
                          <span className="font-medium text-gray-900 text-sm">{row.type_name}</span>
                          {row.is_mandatory && (
                            <span className="text-[10px] bg-orange-100 text-orange-700 px-1.5 py-0.5 rounded-full font-semibold">Mandatory</span>
                          )}
                        </div>
                        <ComplianceBar
                          total={Number(row.total_volunteers)}
                          has={Number(row.has_cert)}
                          expired={Number(row.expired_count)}
                          expiring={Number(row.expiring_soon_count)}
                        />
                      </div>
                      <div className="text-right text-xs text-gray-400 shrink-0">
                        <p>{Number(row.has_cert)} / {Number(row.total_volunteers)} certified</p>
                      </div>
                      <ChevronRight className="h-4 w-4 text-gray-300 flex-shrink-0" />
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}

          {/* ── Tab: All Certifications ── */}
          {activeTab === 'certs' && (
            <Card>
              {/* Filters */}
              <div className="flex flex-wrap gap-3 mb-5">
                <select
                  value={certTypeFilter}
                  onChange={(e) => setCertTypeFilter(e.target.value)}
                  className="text-sm border border-gray-300 rounded-lg px-3 py-1.5 bg-white focus:ring-2 focus:ring-blue-500 outline-none"
                >
                  <option value="">All types</option>
                  {certTypes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>

                <div className="flex rounded-lg border border-gray-300 overflow-hidden">
                  {STATUS_OPTIONS.map((o) => (
                    <button
                      key={o.value}
                      onClick={() => setStatusFilter(o.value)}
                      className={`px-3 py-1.5 text-sm font-medium transition ${
                        statusFilter === o.value
                          ? 'bg-blue-600 text-white'
                          : 'bg-white text-gray-600 hover:bg-gray-50'
                      }`}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
              </div>

              <CertComplianceTable
                certs={certs}
                loading={loadingCerts}
                showVolunteer
                onDelete={handleDeleteCert}
                onVerify={(id) => handleVerify(id)}
                onViewDoc={(url) => window.open(url, '_blank')}
              />

              {deleteCertConfirm && (
                <div className="mt-3 p-3 bg-red-50 border border-red-200 rounded-xl text-sm flex items-center justify-between">
                  <span className="text-red-700 font-medium">Delete this certification? This cannot be undone.</span>
                  <div className="flex gap-2">
                    <button onClick={() => setDeleteCertConfirm(null)}
                      className="px-3 py-1 text-xs border border-gray-300 rounded-lg hover:bg-white transition">
                      Cancel
                    </button>
                    <button onClick={() => handleDeleteCert(deleteCertConfirm)} disabled={deletingCert}
                      className="px-3 py-1 text-xs bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50 transition">
                      {deletingCert ? 'Deleting…' : 'Delete'}
                    </button>
                  </div>
                </div>
              )}
            </Card>
          )}

          {/* ── Tab: Cert Types ── */}
          {activeTab === 'types' && (
            <Card>
              <div className="flex items-center justify-between mb-5">
                <h2 className="text-base font-semibold text-gray-900">Certification types</h2>
                <Button onClick={() => { setEditingType(null); setShowTypeForm(true); }}>
                  <Plus className="h-4 w-4 mr-1" /> New type
                </Button>
              </div>

              {loadingTypes ? (
                <div className="space-y-3">
                  {[...Array(3)].map((_, i) => <div key={i} className="h-16 bg-gray-100 rounded-xl animate-pulse" />)}
                </div>
              ) : certTypes.length === 0 ? (
                <div className="text-center py-12 text-gray-400">
                  <Shield className="h-10 w-10 mx-auto mb-3 opacity-30" />
                  <p className="font-medium text-gray-500">No certification types yet</p>
                  <p className="text-sm mt-1">Create types like CPR, First Aid, Background Check.</p>
                  <Button className="mt-4" onClick={() => setShowTypeForm(true)}>
                    <Plus className="h-4 w-4 mr-1" /> Create first type
                  </Button>
                </div>
              ) : (
                <div className="space-y-2">
                  {certTypes.map((ct) => (
                    <div key={ct.id}>
                      <div className="flex items-start justify-between p-4 rounded-xl border border-gray-200 hover:border-blue-200 hover:bg-blue-50/20 transition">
                        <div className="flex-1 min-w-0 cursor-pointer" onClick={() => router.push(`/certifications/${ct.id}`)}>
                          <div className="flex items-center gap-2 mb-1">
                            <span className="font-medium text-gray-900 text-sm">{ct.name}</span>
                            {ct.isMandatory && (
                              <span className="text-[10px] bg-orange-100 text-orange-700 px-1.5 py-0.5 rounded-full font-semibold">Mandatory</span>
                            )}
                          </div>
                          <div className="flex items-center gap-3 text-xs text-gray-400">
                            {ct.issuingAuthority && <span>{ct.issuingAuthority}</span>}
                            {ct.validityDays ? (
                              <span className="flex items-center gap-0.5">
                                <span>Valid {ct.validityDays} days</span>
                              </span>
                            ) : (
                              <span className="flex items-center gap-0.5">
                                <InfinityIcon className="h-3 w-3" /> No expiry
                              </span>
                            )}
                            <span>Alerts at: {(ct.alertDays ?? []).join(', ')} days</span>
                          </div>
                          {ct.description && (
                            <p className="text-xs text-gray-500 mt-0.5 line-clamp-1">{ct.description}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-1 ml-4 shrink-0">
                          <button
                            onClick={() => { setEditingType(ct); setShowTypeForm(true); }}
                            className="p-1.5 text-gray-400 hover:text-blue-600 rounded hover:bg-blue-50 transition"
                            title="Edit"
                          >
                            <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                            </svg>
                          </button>
                          <button
                            onClick={() => handleDeleteType(ct.id)}
                            className="p-1.5 text-gray-400 hover:text-red-600 rounded hover:bg-red-50 transition"
                            title="Delete"
                          >
                            <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                          </button>
                        </div>
                      </div>

                      {deleteTypeConfirm === ct.id && (
                        <div className="mx-1 mt-1 p-3 bg-red-50 border border-red-200 rounded-b-xl text-sm flex items-center justify-between">
                          <span className="text-red-700 font-medium">Delete &quot;{ct.name}&quot;? All linked certifications will also be deleted.</span>
                          <div className="flex gap-2">
                            <button onClick={() => setDeleteTypeConfirm(null)}
                              className="px-3 py-1 text-xs border border-gray-300 rounded-lg hover:bg-white transition">
                              Cancel
                            </button>
                            <button onClick={() => handleDeleteType(ct.id)} disabled={deletingType}
                              className="px-3 py-1 text-xs bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50 transition">
                              {deletingType ? 'Deleting…' : 'Delete'}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}

          {/* Enterprise enforcement nudge */}
          {canTrack && !canEnforce && (
            <UpgradeNudge
              feature="certifications_enforcement"
              label="Upgrade to Enterprise to automatically block volunteers from signing up for shifts when required certifications are expired"
            />
          )}

        </div>

      {/* Modals */}
      {showTypeForm && (
        <CertTypeForm
          initial={editingType}
          onSave={handleSaveType}
          onClose={() => { setShowTypeForm(false); setEditingType(null); }}
          saving={creatingType || updatingType}
        />
      )}

      {showUpload && (
        <CertUploadModal
          certTypes={certTypes}
          volunteerId=""
          onClose={() => setShowUpload(false)}
          onSaved={() => { setShowUpload(false); toast.success('Certification added'); }}
        />
      )}
    </Layout>
  );
}
