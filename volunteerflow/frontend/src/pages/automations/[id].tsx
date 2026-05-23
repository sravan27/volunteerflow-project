import Head from 'next/head';
import { useRouter } from 'next/router';
import { useState, useEffect } from 'react';
import { ArrowLeft, Zap, Activity } from 'lucide-react';
import Layout from '@/components/Layout';
import Card from '@/components/Card';
import { PlanGate } from '@/components/PlanGate';
import {
  useWorkflow,
  useWorkflowLogs,
  useUpdateWorkflow,
} from '@/hooks/useAutomations';
import type { WorkflowFormData } from '@/hooks/useAutomations';
import WorkflowBuilder from '@/components/automation/WorkflowBuilder';
import LogsTable from '@/components/automation/LogsTable';

type Tab = 'edit' | 'logs';

// ── Page ──────────────────────────────────────────────────────────────────────

export default function EditAutomationPage() {
  const router = useRouter();
  const { id, tab: tabParam } = router.query;
  const workflowId = typeof id === 'string' ? id : null;

  const [tab, setTab] = useState<Tab>('edit');
  const [logsPage, setLogsPage] = useState(1);
  const LOGS_PER_PAGE = 50;

  // Sync tab from query param
  useEffect(() => {
    if (tabParam === 'logs') setTab('logs');
  }, [tabParam]);

  const { data: workflow, isLoading: loadingWorkflow, isError } = useWorkflow(workflowId);
  const { mutateAsync: updateWorkflow, isPending: saving } = useUpdateWorkflow(workflowId ?? '');

  const { data: logsData, isLoading: loadingLogs } = useWorkflowLogs(
    tab === 'logs' ? workflowId : null,
    LOGS_PER_PAGE,
  );

  async function handleSave(data: WorkflowFormData) {
    await updateWorkflow(data);
    // Show success briefly then redirect
    router.push('/automations');
  }

  function handleTabChange(t: Tab) {
    setTab(t);
    const query: Record<string, string> = { id: workflowId ?? '' };
    if (t === 'logs') query.tab = 'logs';
    router.replace({ pathname: router.pathname, query }, undefined, { shallow: true });
  }

  // ── Loading / error states ──

  if (loadingWorkflow) {
    return (
      <Layout>
        <div className="max-w-4xl mx-auto px-4 py-8">
          <div className="h-8 w-48 bg-gray-200 rounded animate-pulse mb-6" />
          <div className="h-96 bg-gray-100 rounded-xl animate-pulse" />
        </div>
      </Layout>
    );
  }

  if (isError || !workflow) {
    return (
      <Layout>
        <div className="max-w-4xl mx-auto px-4 py-8 text-center">
          <p className="text-gray-500 text-sm">Workflow not found.</p>
          <button
            onClick={() => router.push('/automations')}
            className="mt-4 text-sm text-blue-600 hover:underline"
          >
            ← Back to automations
          </button>
        </div>
      </Layout>
    );
  }

  const initialData: WorkflowFormData = {
    name:          workflow.name,
    description:   workflow.description ?? '',
    isActive:      workflow.isActive,
    triggerType:   workflow.triggerType,
    triggerConfig: workflow.triggerConfig,
    conditions:    workflow.conditions,
    actions:       workflow.actions,
  };

  const logs = logsData?.data ?? [];
  const logsTotal = logsData?.total ?? 0;

  return (
    <Layout>
      <Head><title>{workflow.name} · Automations · VolunteerFlow</title></Head>

      <PlanGate feature="workflow_automation">
        <div className="max-w-4xl mx-auto px-4 py-8">

          {/* Breadcrumb + title */}
          <div className="mb-6">
            <button
              onClick={() => router.push('/automations')}
              className="flex items-center gap-1.5 text-sm text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200 transition"
            >
              <ArrowLeft className="h-4 w-4" />
              Automations
            </button>
            <div className="mt-2 flex items-start justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                  {workflow.name}
                </h1>
                <div className="flex items-center gap-3 mt-1">
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full ${
                      workflow.isActive
                        ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300'
                        : 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400'
                    }`}
                  >
                    {workflow.isActive ? '● Active' : '○ Paused'}
                  </span>
                  <span className="text-xs text-gray-400 dark:text-gray-500">
                    {workflow.executionCount} run{workflow.executionCount !== 1 ? 's' : ''}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Tabs */}
          <div className="flex border-b border-gray-200 dark:border-gray-700 mb-6 gap-1">
            {([['edit', Zap, 'Edit'], ['logs', Activity, 'Execution logs']] as const).map(([t, Icon, label]) => (
              <button
                key={t}
                onClick={() => handleTabChange(t)}
                className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition -mb-px ${
                  tab === t
                    ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                    : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
                {t === 'logs' && logsTotal > 0 && (
                  <span className="bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300 text-xs px-1.5 py-0.5 rounded-full">
                    {logsTotal}
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* Tab content */}
          {tab === 'edit' && (
            <WorkflowBuilder
              initialData={initialData}
              workflowId={workflowId ?? undefined}
              onSave={handleSave}
              onCancel={() => router.push('/automations')}
              saving={saving}
            />
          )}

          {tab === 'logs' && (
            <Card>
              <div className="mb-4">
                <h2 className="text-base font-semibold text-gray-900 dark:text-gray-100">Execution history</h2>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                  Click a row to expand trigger payload and action results
                </p>
              </div>
              <LogsTable
                logs={logs}
                total={logsTotal}
                loading={loadingLogs}
                page={logsPage}
                perPage={LOGS_PER_PAGE}
                onPageChange={setLogsPage}
              />
            </Card>
          )}

        </div>
      </PlanGate>
    </Layout>
  );
}
