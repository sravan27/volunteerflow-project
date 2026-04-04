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
    <div className="bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 p-4 flex items-center gap-4">
      <div className={`p-2.5 rounded-lg ${color}`}>{icon}</div>
      <div>
        <p className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">{value.toLocaleString()}</p>
        <p className="text-xs text-neutral-500 dark:text-neutral-400">{label}</p>
        {sub && <p className="text-[10px] text-neutral-400 dark:text-neutral-500 mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

// ── Compliance bar ────────────────────────────────────────────────────────────

function ComplianceBar({ total, has, expired, expiring }: {
  total: number; has: number; expired: number; expiring: number
}) {
  if (total === 0) return <span className="text-xs text-neutral-400 dark:text-neutral-500">No volunteers</span>;
  const pct = Math.round((has / total) * 100);
  return (
    <div className="flex items-center gap-3">
      <div className="flex-1 bg-neutral-100 dark:bg-neutral-700 rounded-full h-2 overflow-hidden">
        <div
          className="h-full rounded-full bg-success-500 transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 w-10 text-right">{pct}%</span>
      {expired  > 0 && <span className="text-xs text-danger-600 dark:text-danger-400">{expired} expired</span>}
      {expiring > 0 && <span className="text-xs text-warning-600 dark:text-warning-400">{expiring} expiring</span>}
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

  const [showTypeForm, setShowTypeForm]   = useState(false);
  const [editingType, setEditingType]     = useState<CertificationType | null>(null);
  const [showUpload, setShowUpload]       = useState(false);
  const [deleteTypeConfirm, setDeleteTypeConfirm] = useState<string | null>(null);
  const [deleteCertConfirm, setDeleteCertConfirm] = useState<string | null>(null);

  const [statusFilter, setStatusFilter]   = useState<FilterStatus>('all');
  const [certTypeFilter, setCertTypeFilter] = useState('');
  const [activeTab, setActiveTab]          = useState<'overview' | 'certs' | 'types'>('overview');

  const { data: certTypes,  isLoading: loadingTypes }      = useCertTypes();
  const { data: certs,      isLoading: loadingCerts }      = useCertifications({
    certTypeId: certTypeFilter || undefined,
    status:     statusFilter !== 'all' ? statusFilter : undefined,
  });
  const { data: compliance, isLoading: loadingCompliance } = useComplianceSummary();

  const { mutateAsync: createType,  isPending: creatingType } = useCreateCertType();
  const { mutateAsync: updateType,  isPending: updatingType } = useUpdateCertType(editingType?.id ?? '');
  const { mutate: deleteCertType,   isPending: deletingType } = useDeleteCertType();
  const { mutate: deleteCert,       isPending: deletingCert } = useDeleteCertification();
  const { mutate: sendReminders,    isPending: reminding }    = useSendReminders();

  const totalCerts   = (certs ?? []).length;
  const expiringSoon = (certs ?? []).filter((c) => c.status === 'expiring_soon').length;
  const expired      = (certs ?? []).filter((c) => c.status === 'expired').length;
  const active       = (certs ?? []).filter((c) => c.status === 'active' || c.status === 'no_expiry').length;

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
        dl.download = `certifications-${Date.now()}.csv`;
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

  const tabs = [
    { id: 'overview', label: 'Compliance overview', show: canTrack },
    { id: 'certs',    label: `All certifications`,  show: true },
    { id: 'types',    label: 'Certification types', show: canTrack },
  ].filter((t) => t.show) as { id: typeof activeTab; label: string }[];

  return (
    <Layout>
      <Head><title>Certifications · VolunteerFlow</title></Head>

      <div className="p-6 max-w-7xl mx-auto space-y-6">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
              <Shield className="h-6 w-6 text-primary-600 dark:text-primary-400" />
              Certifications
            </h1>
            <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
              Track volunteer certifications, licenses, and compliance requirements
            </p>
          </div>
          {canTrack && (
            <div className="flex items-center gap-2 flex-wrap">
              <Button variant="secondary" onClick={handleBulkRemind} disabled={reminding} className="flex items-center gap-1.5">
                <Bell className="h-4 w-4" />
                {reminding ? 'Sending…' : 'Send reminders'}
              </Button>
              <Button variant="secondary" onClick={handleExport} className="flex items-center gap-1.5">
                <Download className="h-4 w-4" /> Export CSV
              </Button>
              <Button onClick={() => setShowUpload(true)} className="flex items-center gap-1.5">
                <Plus className="h-4 w-4" /> Add certification
              </Button>
            </div>
          )}
        </div>

        {/* Upgrade nudge */}
        {!canTrack && (
          <UpgradeNudge
            feature="certifications_tracking"
            label="Upgrade to Grow to manage certification types, set expiration alerts, and view compliance reports"
          />
        )}

        {/* Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard label="Total certifications" value={totalCerts}   icon={<Shield className="h-5 w-5 text-primary-600 dark:text-primary-400" />}       color="bg-primary-50 dark:bg-primary-900/20" />
          <StatCard label="Active"               value={active}       icon={<CheckCircle2 className="h-5 w-5 text-success-600 dark:text-success-400" />} color="bg-success-50 dark:bg-success-900/20" />
          <StatCard label="Expiring soon"        value={expiringSoon} icon={<AlertTriangle className="h-5 w-5 text-warning-600 dark:text-warning-400" />} color="bg-warning-50 dark:bg-warning-900/20" sub="within 30 days" />
          <StatCard label="Expired"              value={expired}      icon={<XCircle className="h-5 w-5 text-danger-500 dark:text-danger-400" />}         color="bg-danger-50 dark:bg-danger-900/20" />
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-neutral-100 dark:bg-neutral-800 p-1 rounded-xl w-fit">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
                activeTab === t.id
                  ? 'bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 shadow-sm'
                  : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* ── Tab: Compliance Overview ── */}
        {activeTab === 'overview' && (
          <Card>
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">Compliance by certification type</h2>
            </div>

            {loadingCompliance ? (
              <div className="space-y-3">
                {[...Array(3)].map((_, i) => <div key={i} className="h-12 bg-neutral-100 dark:bg-neutral-700 rounded-xl animate-pulse" />)}
              </div>
            ) : (compliance ?? []).length === 0 ? (
              <p className="text-center py-10 text-neutral-400 dark:text-neutral-500 text-sm">No certification types defined yet.</p>
            ) : (
              <div className="space-y-2">
                {(compliance ?? []).map((row) => (
                  <div
                    key={row.type_id}
                    className="flex items-center gap-4 p-4 rounded-xl border border-neutral-100 dark:border-neutral-700 hover:border-primary-200 dark:hover:border-primary-800 hover:bg-primary-50/30 dark:hover:bg-primary-900/10 cursor-pointer transition"
                    onClick={() => router.push(`/certifications/${row.type_id}`)}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1.5">
                        <span className="font-medium text-neutral-900 dark:text-neutral-100 text-sm">{row.type_name}</span>
                        {row.is_mandatory && (
                          <span className="text-[10px] bg-warning-100 dark:bg-warning-900/30 text-warning-700 dark:text-warning-400 px-1.5 py-0.5 rounded-full font-semibold">Mandatory</span>
                        )}
                      </div>
                      <ComplianceBar
                        total={Number(row.total_volunteers)}
                        has={Number(row.has_cert)}
                        expired={Number(row.expired_count)}
                        expiring={Number(row.expiring_soon_count)}
                      />
                    </div>
                    <div className="text-right text-xs text-neutral-400 dark:text-neutral-500 shrink-0">
                      <p>{Number(row.has_cert)} / {Number(row.total_volunteers)} certified</p>
                    </div>
                    <ChevronRight className="h-4 w-4 text-neutral-300 dark:text-neutral-600 flex-shrink-0" />
                  </div>
                ))}
              </div>
            )}
          </Card>
        )}

        {/* ── Tab: All Certifications ── */}
        {activeTab === 'certs' && (
          <Card>
            <div className="flex flex-wrap gap-3 mb-5">
              <select
                value={certTypeFilter}
                onChange={(e) => setCertTypeFilter(e.target.value)}
                className="text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg px-3 py-1.5 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
              >
                <option value="">All types</option>
                {(certTypes ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>

              <div className="flex rounded-lg border border-neutral-200 dark:border-neutral-700 overflow-hidden">
                {STATUS_OPTIONS.map((o) => (
                  <button
                    key={o.value}
                    onClick={() => setStatusFilter(o.value)}
                    className={`px-3 py-1.5 text-sm font-medium transition ${
                      statusFilter === o.value
                        ? 'bg-primary-600 text-white'
                        : 'bg-white dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-50 dark:hover:bg-neutral-700'
                    }`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>

            <CertComplianceTable
              certs={certs ?? []}
              loading={loadingCerts}
              showVolunteer
              onDelete={handleDeleteCert}
              onVerify={(id) => handleVerify(id)}
              onViewDoc={(url) => window.open(url, '_blank')}
            />

            {deleteCertConfirm && (
              <div className="mt-3 p-3 bg-danger-50 dark:bg-danger-900/20 border border-danger-200 dark:border-danger-800 rounded-xl text-sm flex items-center justify-between">
                <span className="text-danger-700 dark:text-danger-400 font-medium">Delete this certification? This cannot be undone.</span>
                <div className="flex gap-2">
                  <button onClick={() => setDeleteCertConfirm(null)}
                    className="px-3 py-1 text-xs border border-neutral-200 dark:border-neutral-700 rounded-lg hover:bg-white dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-400 transition">
                    Cancel
                  </button>
                  <button onClick={() => handleDeleteCert(deleteCertConfirm)} disabled={deletingCert}
                    className="px-3 py-1 text-xs bg-danger-600 text-white rounded-lg hover:bg-danger-700 disabled:opacity-50 transition">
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
              <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">Certification types</h2>
              <Button onClick={() => { setEditingType(null); setShowTypeForm(true); }} className="flex items-center gap-1.5">
                <Plus className="h-4 w-4" /> New type
              </Button>
            </div>

            {loadingTypes ? (
              <div className="space-y-3">
                {[...Array(3)].map((_, i) => <div key={i} className="h-16 bg-neutral-100 dark:bg-neutral-700 rounded-xl animate-pulse" />)}
              </div>
            ) : (certTypes ?? []).length === 0 ? (
              <div className="text-center py-12 text-neutral-400 dark:text-neutral-500">
                <Shield className="h-10 w-10 mx-auto mb-3 opacity-30" />
                <p className="font-medium text-neutral-500 dark:text-neutral-400">No certification types yet</p>
                <p className="text-sm mt-1">Create types like CPR, First Aid, Background Check.</p>
                <Button className="mt-4 flex items-center gap-1.5 mx-auto" onClick={() => setShowTypeForm(true)}>
                  <Plus className="h-4 w-4" /> Create first type
                </Button>
              </div>
            ) : (
              <div className="space-y-2">
                {(certTypes ?? []).map((ct) => (
                  <div key={ct.id}>
                    <div className="flex items-start justify-between p-4 rounded-xl border border-neutral-200 dark:border-neutral-700 hover:border-primary-200 dark:hover:border-primary-800 hover:bg-primary-50/20 dark:hover:bg-primary-900/10 transition">
                      <div className="flex-1 min-w-0 cursor-pointer" onClick={() => router.push(`/certifications/${ct.id}`)}>
                        <div className="flex items-center gap-2 mb-1">
                          <span className="font-medium text-neutral-900 dark:text-neutral-100 text-sm">{ct.name}</span>
                          {ct.isMandatory && (
                            <span className="text-[10px] bg-warning-100 dark:bg-warning-900/30 text-warning-700 dark:text-warning-400 px-1.5 py-0.5 rounded-full font-semibold">Mandatory</span>
                          )}
                        </div>
                        <div className="flex items-center gap-3 text-xs text-neutral-400 dark:text-neutral-500">
                          {ct.issuingAuthority && <span>{ct.issuingAuthority}</span>}
                          {ct.validityDays ? (
                            <span>Valid {ct.validityDays} days</span>
                          ) : (
                            <span className="flex items-center gap-0.5">
                              <InfinityIcon className="h-3 w-3" /> No expiry
                            </span>
                          )}
                          <span>Alerts at: {(ct.alertDays ?? []).join(', ')} days</span>
                        </div>
                        {ct.description && (
                          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 line-clamp-1">{ct.description}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-1 ml-4 shrink-0">
                        <button
                          onClick={() => { setEditingType(ct); setShowTypeForm(true); }}
                          className="p-1.5 text-neutral-400 hover:text-primary-600 dark:hover:text-primary-400 rounded hover:bg-primary-50 dark:hover:bg-primary-900/20 transition"
                          title="Edit"
                        >
                          <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                          </svg>
                        </button>
                        <button
                          onClick={() => handleDeleteType(ct.id)}
                          className="p-1.5 text-neutral-400 hover:text-danger-600 dark:hover:text-danger-400 rounded hover:bg-danger-50 dark:hover:bg-danger-900/20 transition"
                          title="Delete"
                        >
                          <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                        </button>
                      </div>
                    </div>

                    {deleteTypeConfirm === ct.id && (
                      <div className="mx-1 mt-1 p-3 bg-danger-50 dark:bg-danger-900/20 border border-danger-200 dark:border-danger-800 rounded-b-xl text-sm flex items-center justify-between">
                        <span className="text-danger-700 dark:text-danger-400 font-medium">Delete &quot;{ct.name}&quot;? All linked certifications will also be deleted.</span>
                        <div className="flex gap-2">
                          <button onClick={() => setDeleteTypeConfirm(null)}
                            className="px-3 py-1 text-xs border border-neutral-200 dark:border-neutral-700 rounded-lg hover:bg-white dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-400 transition">
                            Cancel
                          </button>
                          <button onClick={() => handleDeleteType(ct.id)} disabled={deletingType}
                            className="px-3 py-1 text-xs bg-danger-600 text-white rounded-lg hover:bg-danger-700 disabled:opacity-50 transition">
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
          certTypes={certTypes ?? []}
          volunteerId=""
          onClose={() => setShowUpload(false)}
          onSaved={() => { setShowUpload(false); toast.success('Certification added'); }}
        />
      )}
    </Layout>
  );
}
