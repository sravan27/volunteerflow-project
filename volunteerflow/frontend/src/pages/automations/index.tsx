import Head from 'next/head';
import { useRouter } from 'next/router';
import { useState } from 'react';
import { Zap, Plus, BarChart2, CheckCircle2, XCircle, Clock, SkipForward, Lock } from 'lucide-react';
import Layout from '@/components/Layout';
import Card from '@/components/Card';
import Button from '@/components/Button';
import { UpgradeNudge } from '@/components/PlanGate';
import { usePlan } from '@/context/usePlan';
import {
  useWorkflows,
  useAutomationStats,
  useTemplates,
  useToggleWorkflow,
  useDeleteWorkflow,
  useUseTemplate,
  type Workflow,
} from '@/hooks/useAutomations';
import WorkflowCard from '@/components/automation/WorkflowCard';
import TemplateGallery from '@/components/automation/TemplateGallery';

// ── Stats cards ───────────────────────────────────────────────────────────────

function StatCard({ label, value, icon, color }: { label: string; value: string | number; icon: React.ReactNode; color: string }) {
  return (
    <div className={`bg-white rounded-xl border border-gray-200 p-4 flex items-center gap-4`}>
      <div className={`p-2.5 rounded-lg ${color}`}>{icon}</div>
      <div>
        <p className="text-2xl font-bold text-gray-900">{value}</p>
        <p className="text-xs text-gray-500">{label}</p>
      </div>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function AutomationsPage() {
  const router = useRouter();
  const [showTemplates, setShowTemplates] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);

  const { limit } = usePlan();
  const workflowLimit = limit('workflow_limit');
  const isNumericLimit = typeof workflowLimit === 'number';

  const { data: workflowsData, isLoading: loadingWorkflows } = useWorkflows();
  const workflows: Workflow[] = workflowsData ?? [];
  const atLimit = isNumericLimit && workflows.length >= (workflowLimit as number);
  const { data: stats } = useAutomationStats();
  const { data: templates = [], isLoading: loadingTemplates } = useTemplates();

  const { mutate: toggle } = useToggleWorkflow();
  const { mutate: deleteWorkflow, isPending: deleting } = useDeleteWorkflow();
  const { mutate: useTemplate, isPending: usingTemplate, variables: usingTemplateId } = useUseTemplate();

  function handleDelete(id: string) {
    if (deleteConfirm !== id) { setDeleteConfirm(id); return; }
    deleteWorkflow(id, { onSuccess: () => setDeleteConfirm(null) });
  }

  function handleUseTemplate(templateId: string) {
    useTemplate(templateId, {
      onSuccess: (wf: Workflow) => router.push(`/automations/${wf.id}`),
    });
  }

  const s = stats;
  const activeCount   = s ? Number(s.workflows.active_count)   : 0;
  const totalRuns     = s ? Number(s.workflows.total_executions): 0;
  const successCount  = s ? Number(s.last30Days.success_count) : 0;
  const failedCount   = s ? Number(s.last30Days.failed_count)  : 0;

  return (
    <Layout>
      <Head><title>Automations · VolunteerFlow</title></Head>

        <div className="max-w-6xl mx-auto px-4 py-8 space-y-8">

          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
                <Zap className="h-6 w-6 text-blue-600" />
                Automations
              </h1>
              <p className="text-sm text-gray-500 mt-1">
                Trigger emails, SMS, and actions automatically based on volunteer activity
              </p>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={() => setShowTemplates((v) => !v)}
                className="px-3 py-2 text-sm font-medium text-gray-600 border border-gray-300 rounded-lg hover:bg-gray-50 transition"
              >
                {showTemplates ? 'Hide templates' : 'Browse templates'}
              </button>
              {atLimit ? (
                <button
                  onClick={() => router.push('/pricing')}
                  className="flex items-center gap-1.5 px-3 py-2 text-sm font-semibold text-warning-700 bg-warning-50 border border-warning-300 rounded-lg hover:bg-warning-100 transition"
                >
                  <Lock className="h-4 w-4" />
                  Upgrade to add more
                </button>
              ) : (
                <Button onClick={() => router.push('/automations/new')}>
                  <Plus className="h-4 w-4 mr-1.5" />
                  New workflow
                </Button>
              )}
            </div>
          </div>

          {/* Workflow limit bar */}
          {isNumericLimit && !loadingWorkflows && (
            <div className="bg-white rounded-xl border border-gray-200 p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-gray-700">Workflow usage</span>
                <span className="text-sm font-semibold text-gray-900">
                  {workflows.length} <span className="font-normal text-gray-400">/ {workflowLimit as number}</span>
                </span>
              </div>
              <div className="w-full bg-gray-100 rounded-full h-2 overflow-hidden">
                <div
                  className={`h-2 rounded-full transition-all ${
                    atLimit ? 'bg-red-500' :
                    workflows.length / (workflowLimit as number) >= 0.8 ? 'bg-yellow-400' : 'bg-blue-500'
                  }`}
                  style={{ width: `${Math.min(100, Math.round((workflows.length / (workflowLimit as number)) * 100))}%` }}
                />
              </div>
              {atLimit && (
                <p className="mt-2 text-xs text-red-600">
                  You&apos;ve reached your {workflowLimit as number}-workflow limit.{' '}
                  <button onClick={() => router.push('/pricing')} className="font-semibold underline">Upgrade to Grow</button>{' '}
                  for up to 25 workflows.
                </p>
              )}
            </div>
          )}

          {/* Stats */}
          {s && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <StatCard
                label="Active workflows"
                value={activeCount}
                icon={<Zap className="h-5 w-5 text-blue-600" />}
                color="bg-blue-50"
              />
              <StatCard
                label="Total runs"
                value={totalRuns.toLocaleString()}
                icon={<BarChart2 className="h-5 w-5 text-indigo-600" />}
                color="bg-indigo-50"
              />
              <StatCard
                label="Success (30d)"
                value={successCount.toLocaleString()}
                icon={<CheckCircle2 className="h-5 w-5 text-green-600" />}
                color="bg-green-50"
              />
              <StatCard
                label="Failed (30d)"
                value={failedCount.toLocaleString()}
                icon={<XCircle className="h-5 w-5 text-red-500" />}
                color="bg-red-50"
              />
            </div>
          )}

          {/* Template gallery */}
          {showTemplates && (
            <Card>
              <div className="flex items-center justify-between mb-5">
                <div>
                  <h2 className="text-base font-semibold text-gray-900">Start from a template</h2>
                  <p className="text-xs text-gray-500 mt-0.5">Pre-built workflows you can customise after creating</p>
                </div>
              </div>
              <TemplateGallery
                templates={templates}
                onUse={handleUseTemplate}
                loading={loadingTemplates}
                usingId={usingTemplate ? String(usingTemplateId) : null}
              />
            </Card>
          )}

          {/* Workflow list */}
          <Card>
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-base font-semibold text-gray-900">
                Your workflows
                {workflows.length > 0 && (
                  <span className="ml-2 text-xs font-medium text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full">
                    {workflows.length}
                  </span>
                )}
              </h2>
              <a
                href="/automations/logs"
                className="text-xs text-blue-600 hover:underline"
                onClick={(e) => { e.preventDefault(); router.push('/automations/logs'); }}
              >
                View all execution logs →
              </a>
            </div>

            {loadingWorkflows ? (
              <div className="space-y-3">
                {[...Array(3)].map((_, i) => (
                  <div key={i} className="h-20 bg-gray-100 rounded-xl animate-pulse" />
                ))}
              </div>
            ) : workflows.length === 0 ? (
              <div className="text-center py-16 text-gray-400">
                <Zap className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p className="font-medium text-gray-500">No workflows yet</p>
                <p className="text-sm mt-1">Create one from scratch or start from a template above.</p>
                <div className="mt-5 flex items-center justify-center gap-3">
                  {!atLimit && (
                    <Button onClick={() => router.push('/automations/new')}>
                      <Plus className="h-4 w-4 mr-1" />
                      New workflow
                    </Button>
                  )}
                  <button
                    onClick={() => setShowTemplates(true)}
                    className="text-sm text-blue-600 hover:underline"
                  >
                    Browse templates
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {workflows.map((wf) => (
                  <div key={wf.id}>
                    <WorkflowCard
                      workflow={wf}
                      onToggle={() => toggle(wf.id)}
                      onEdit={() => router.push(`/automations/${wf.id}`)}
                      onViewLogs={() => router.push(`/automations/${wf.id}?tab=logs`)}
                      onDelete={() => handleDelete(wf.id)}
                    />
                    {deleteConfirm === wf.id && (
                      <div className="mx-1 mt-1 p-3 bg-red-50 border border-red-200 rounded-b-xl text-sm flex items-center justify-between">
                        <span className="text-red-700 font-medium">Delete &quot;{wf.name}&quot;? This cannot be undone.</span>
                        <div className="flex gap-2">
                          <button
                            onClick={() => setDeleteConfirm(null)}
                            className="px-3 py-1 text-xs border border-gray-300 rounded-lg hover:bg-white transition"
                          >
                            Cancel
                          </button>
                          <button
                            onClick={() => handleDelete(wf.id)}
                            disabled={deleting}
                            className="px-3 py-1 text-xs bg-red-600 text-white rounded-lg hover:bg-red-700 transition disabled:opacity-50"
                          >
                            {deleting ? 'Deleting…' : 'Delete'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* 30-day stats footer */}
          {s && (
            <div className="flex flex-wrap gap-4 text-xs text-gray-500">
              <span className="flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5" />
                Avg duration (30d): <strong>{s.last30Days.avg_duration_ms ? `${Math.round(s.last30Days.avg_duration_ms)}ms` : '—'}</strong>
              </span>
              <span className="flex items-center gap-1.5">
                <SkipForward className="h-3.5 w-3.5" />
                Skipped (30d): <strong>{Number(s.last30Days.skipped_count).toLocaleString()}</strong>
              </span>
              <span className="flex items-center gap-1.5">
                <BarChart2 className="h-3.5 w-3.5" />
                Total runs (30d): <strong>{Number(s.last30Days.total_logs).toLocaleString()}</strong>
              </span>
            </div>
          )}

        </div>
    </Layout>
  );
}
