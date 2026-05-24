import Head from 'next/head';
import { useRouter } from 'next/router';
import { useState } from 'react';
import { apiBase } from '@/lib/apiBase';
import toast from 'react-hot-toast';
import { ArrowLeft, Plus, Bell, Download, Edit2, Users, CheckCircle2, AlertTriangle, XCircle, Clock } from 'lucide-react';
import Layout from '@/components/Layout';
import Card from '@/components/Card';
import Button from '@/components/Button';
import { PlanGate } from '@/components/PlanGate';
import { api } from '@/lib/api';
import {
  useCertTypes,
  useCertifications,
  useDeleteCertification,
  useUpdateCertType,
  useSendReminders,
  invalidateCertifications,
  type CertificationType,
  type VolunteerCertification,
} from '@/hooks/useCertifications';
import CertComplianceTable from '@/components/certifications/CertComplianceTable';
import CertUploadModal from '@/components/certifications/CertUploadModal';
import CertTypeForm from '@/components/certifications/CertTypeForm';

// ── Stat mini ─────────────────────────────────────────────────────────────────

function Mini({ icon, label, value, color }: { icon: React.ReactNode; label: string; value: number; color: string }) {
  return (
    <div className={`flex items-center gap-3 px-4 py-3 rounded-xl ${color}`}>
      {icon}
      <div>
        <p className="text-xl font-bold">{value}</p>
        <p className="text-xs opacity-75">{label}</p>
      </div>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function CertTypeDetailPage() {
  const router = useRouter();
  const typeId = typeof router.query.typeId === 'string' ? router.query.typeId : null;

  const [showUpload,    setShowUpload]    = useState(false);
  const [showEditType,  setShowEditType]  = useState(false);
  const [deletingId,    setDeletingId]    = useState<string | null>(null);
  const [volunteerIdForUpload, setVolunteerIdForUpload] = useState('');

  const { data: certTypes,  isLoading: loadingTypes } = useCertTypes();
  const certType: CertificationType | undefined = certTypes.find((t) => t.id === typeId);

  const { data: certs, isLoading: loadingCerts } = useCertifications({
    certTypeId: typeId ?? undefined,
    limit: 500,
  });

  const { mutate: deleteCert,   isPending: deleting }  = useDeleteCertification();
  const { mutate: sendReminders, isPending: reminding } = useSendReminders();
  const { mutateAsync: updateType, isPending: savingType } = useUpdateCertType(typeId ?? '');

  const active       = certs.filter((c) => c.status === 'active' || c.status === 'no_expiry').length;
  const expiringSoon = certs.filter((c) => c.status === 'expiring_soon').length;
  const expired      = certs.filter((c) => c.status === 'expired').length;
  const unverified   = certs.filter((c) => !c.verified).length;

  function handleDelete(id: string) {
    if (deletingId !== id) { setDeletingId(id); return; }
    deleteCert(id, {
      onSuccess: () => { toast.success('Certification removed'); setDeletingId(null); },
      onError:   () => toast.error('Failed to delete'),
    });
  }

  async function handleVerify(id: string) {
    try {
      await api.put(`/certifications/${id}`, { verified: true });
      invalidateCertifications();
      toast.success('Marked as verified');
    } catch {
      toast.error('Failed to verify');
    }
  }

  function handleBulkRemind() {
    const ids = certs
      .filter((c) => c.status === 'expiring_soon' || c.status === 'expired')
      .map((c) => c.id);
    sendReminders(ids, {
      onSuccess: (d) => toast.success(`Sent ${d.sent} reminder${d.sent !== 1 ? 's' : ''}`),
      onError:   () => toast.error('Failed to send reminders'),
    });
  }

  function handleExport() {
    const base  = apiBase;
    fetch(`${base}/certifications/export?certTypeId=${typeId}`, {
      credentials: 'include',
    })
      .then((r) => r.blob())
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        const a   = document.createElement('a');
        a.href     = url;
        a.download  = `${certType?.name ?? 'certs'}-${Date.now()}.csv`;
        a.click();
        URL.revokeObjectURL(url);
      })
      .catch(() => toast.error('Export failed'));
  }

  if (!loadingTypes && !certType) {
    return (
      <Layout>
        <div className="max-w-4xl mx-auto px-4 py-8 text-center">
          <p className="text-gray-500 dark:text-gray-400">Certification type not found.</p>
          <button onClick={() => router.push('/certifications')} className="mt-4 text-sm text-blue-600 hover:underline">
            ← Back to certifications
          </button>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <Head><title>{certType?.name ?? 'Certification'} · Certifications · VolunteerFlow</title></Head>

      <PlanGate feature="workflow_automation">
        <div className="max-w-5xl mx-auto px-4 py-8 space-y-6">

          {/* Breadcrumb + title */}
          <div>
            <button onClick={() => router.push('/certifications')}
              className="flex items-center gap-1.5 text-sm text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200 transition">
              <ArrowLeft className="h-4 w-4" /> Certifications
            </button>
            <div className="mt-2 flex items-start justify-between gap-4 flex-wrap">
              <div>
                <div className="flex items-center gap-3">
                  {loadingTypes ? (
                    <div className="h-7 w-48 bg-gray-200 dark:bg-gray-700 rounded animate-pulse" />
                  ) : (
                    <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">{certType?.name}</h1>
                  )}
                  {certType?.isMandatory && (
                    <span className="text-xs bg-orange-100 text-orange-700 px-2 py-0.5 rounded-full font-semibold">Mandatory</span>
                  )}
                </div>
                {certType && (
                  <div className="flex items-center gap-4 text-xs text-gray-400 dark:text-gray-500 mt-1">
                    {certType.issuingAuthority && <span>Issued by {certType.issuingAuthority}</span>}
                    {certType.validityDays
                      ? <span>Valid {certType.validityDays} days</span>
                      : <span>No expiry</span>}
                    <span>Alerts at: {certType.alertDays.join(', ')} days</span>
                  </div>
                )}
                {certType?.description && (
                  <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">{certType.description}</p>
                )}
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  onClick={() => setShowEditType(true)}
                  className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-gray-600 dark:text-gray-300 border border-gray-300 dark:border-gray-600 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 transition"
                >
                  <Edit2 className="h-3.5 w-3.5" /> Edit type
                </button>
                <button
                  onClick={handleBulkRemind}
                  disabled={reminding || (expiringSoon + expired === 0)}
                  className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-gray-600 dark:text-gray-300 border border-gray-300 dark:border-gray-600 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-40 transition"
                >
                  <Bell className="h-3.5 w-3.5" /> {reminding ? 'Sending…' : 'Remind'}
                </button>
                <button onClick={handleExport}
                  className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-gray-600 dark:text-gray-300 border border-gray-300 dark:border-gray-600 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 transition">
                  <Download className="h-3.5 w-3.5" /> Export
                </button>
                <Button onClick={() => setShowUpload(true)}>
                  <Plus className="h-4 w-4 mr-1" /> Add record
                </Button>
              </div>
            </div>
          </div>

          {/* Mini stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Mini icon={<Users className="h-5 w-5 text-blue-600 dark:text-blue-400" />}         label="Total records"   value={certs.length} color="bg-blue-50 text-blue-900 dark:bg-blue-950/40 dark:text-blue-100" />
            <Mini icon={<CheckCircle2 className="h-5 w-5 text-green-600 dark:text-green-400" />}  label="Active"          value={active}       color="bg-green-50 text-green-900 dark:bg-green-950/40 dark:text-green-100" />
            <Mini icon={<AlertTriangle className="h-5 w-5 text-yellow-600 dark:text-yellow-400" />} label="Expiring soon"   value={expiringSoon}  color="bg-yellow-50 text-yellow-900 dark:bg-yellow-950/40 dark:text-yellow-100" />
            <Mini icon={<XCircle className="h-5 w-5 text-red-500 dark:text-red-400" />}        label="Expired"         value={expired}      color="bg-red-50 text-red-900 dark:bg-red-950/40 dark:text-red-100" />
          </div>

          {unverified > 0 && (
            <div className="flex items-center gap-3 p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl text-sm text-amber-800 dark:text-amber-200">
              <Clock className="h-4 w-4 flex-shrink-0 text-amber-600" />
              <span>
                <strong>{unverified}</strong> certification{unverified !== 1 ? 's' : ''} pending verification — click the ✓ icon in the table to verify.
              </span>
            </div>
          )}

          {/* Certification list */}
          <Card>
            <div className="mb-4">
              <h2 className="text-base font-semibold text-gray-900 dark:text-gray-100">Volunteer certifications</h2>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">All recorded certifications for this type across volunteers</p>
            </div>
            <CertComplianceTable
              certs={certs}
              loading={loadingCerts}
              showVolunteer
              onDelete={handleDelete}
              onVerify={handleVerify}
              onViewDoc={(url) => window.open(url, '_blank')}
            />
          </Card>

        </div>
      </PlanGate>

      {showEditType && certType && (
        <CertTypeForm
          initial={certType}
          onSave={async (data) => {
            await updateType(data);
            toast.success('Certification type updated');
            setShowEditType(false);
          }}
          onClose={() => setShowEditType(false)}
          saving={savingType}
        />
      )}

      {showUpload && certType && (
        <CertUploadModal
          certTypes={[certType]}
          volunteerId={volunteerIdForUpload}
          onClose={() => setShowUpload(false)}
          onSaved={() => { setShowUpload(false); toast.success('Certification added'); }}
        />
      )}
    </Layout>
  );
}
