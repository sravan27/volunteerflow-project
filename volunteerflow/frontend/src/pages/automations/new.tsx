import Head from 'next/head';
import { useRouter } from 'next/router';
import { ArrowLeft, Lock } from 'lucide-react';
import Layout from '@/components/Layout';
import { useCreateWorkflow, useWorkflows } from '@/hooks/useAutomations';
import type { WorkflowFormData, Workflow } from '@/hooks/useAutomations';
import WorkflowBuilder from '@/components/automation/WorkflowBuilder';
import { usePlan } from '@/context/usePlan';

export default function NewAutomationPage() {
  const router = useRouter();
  const { mutateAsync: createWorkflow, isPending } = useCreateWorkflow();
  const { data: workflowsData } = useWorkflows();
  const workflows: Workflow[] = workflowsData ?? [];
  const { limit } = usePlan();
  const workflowLimit = limit('workflow_limit');
  const atLimit = typeof workflowLimit === 'number' && workflows.length >= workflowLimit;

  async function handleSave(data: WorkflowFormData) {
    const workflow = await createWorkflow(data);
    router.push(`/automations/${workflow.id}`);
  }

  return (
    <Layout>
      <Head><title>New Workflow — VolunteerFlow</title></Head>

        <div className="max-w-4xl mx-auto px-4 py-8">
          {/* Breadcrumb */}
          <div className="mb-6">
            <button
              onClick={() => router.push('/automations')}
              className="flex items-center gap-1.5 text-sm text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200 transition"
            >
              <ArrowLeft className="h-4 w-4" />
              Automations
            </button>
            <h1 className="mt-2 text-2xl font-bold text-gray-900 dark:text-gray-100">New workflow</h1>
          </div>

          {atLimit ? (
            <div className="text-center py-16 border-2 border-dashed border-warning-200 rounded-xl bg-warning-50/30">
              <div className="w-12 h-12 rounded-full bg-warning-100 flex items-center justify-center mx-auto mb-4">
                <Lock className="h-6 w-6 text-warning-600" />
              </div>
              <p className="text-base font-semibold text-gray-900 dark:text-gray-100 mb-1">Workflow limit reached</p>
              <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
                Your plan allows up to {workflowLimit} active workflows. Delete one or upgrade to add more.
              </p>
              <div className="flex items-center justify-center gap-3">
                <button
                  onClick={() => router.push('/automations')}
                  className="px-4 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg hover:bg-white dark:hover:bg-gray-800 transition text-gray-700 dark:text-gray-300"
                >
                  Back to workflows
                </button>
                <button
                  onClick={() => router.push('/pricing')}
                  className="px-4 py-2 text-sm font-semibold bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition"
                >
                  Upgrade to Grow →
                </button>
              </div>
            </div>
          ) : (
            <WorkflowBuilder
              onSave={handleSave}
              onCancel={() => router.push('/automations')}
              saving={isPending}
            />
          )}
        </div>
    </Layout>
  );
}
