import React, { useState } from 'react';
import type { WorkflowFormData, TriggerType } from '../../hooks/useAutomations';
import { TRIGGER_META } from '../../hooks/useAutomations';
import TriggerSelector from './TriggerSelector';
import ConditionBuilder from './ConditionBuilder';
import ActionBuilder from './ActionBuilder';
import SandboxRunner from './SandboxRunner';

// ── Step config ───────────────────────────────────────────────────────────────

const STEPS = [
  { id: 'trigger',    label: 'Trigger',    description: 'When does this run?' },
  { id: 'conditions', label: 'Conditions', description: 'Filter by criteria'  },
  { id: 'actions',    label: 'Actions',    description: 'What should happen?' },
  { id: 'review',     label: 'Review',     description: 'Test and save'       },
] as const;

type StepId = (typeof STEPS)[number]['id'];

// ── Step indicator ────────────────────────────────────────────────────────────

function StepIndicator({ current, steps }: { current: number; steps: typeof STEPS }) {
  return (
    <nav aria-label="Progress" className="mb-8">
      <ol className="flex items-center gap-0">
        {steps.map((step, idx) => {
          const state = idx < current ? 'done' : idx === current ? 'active' : 'upcoming';
          return (
            <React.Fragment key={step.id}>
              <li className="flex flex-col items-center">
                <div
                  className={`flex items-center justify-center w-8 h-8 rounded-full text-sm font-semibold border-2 transition-all ${
                    state === 'done'
                      ? 'bg-blue-600 border-blue-600 text-white'
                      : state === 'active'
                      ? 'bg-white dark:bg-gray-900 border-blue-600 text-blue-600 dark:text-blue-400'
                      : 'bg-white dark:bg-gray-900 border-gray-300 dark:border-gray-600 text-gray-400 dark:text-gray-500'
                  }`}
                >
                  {state === 'done' ? (
                    <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                  ) : (
                    idx + 1
                  )}
                </div>
                <div className="mt-1 text-center">
                  <span className={`block text-xs font-semibold ${state === 'active' ? 'text-blue-600 dark:text-blue-400' : state === 'done' ? 'text-gray-700 dark:text-gray-300' : 'text-gray-400 dark:text-gray-500'}`}>
                    {step.label}
                  </span>
                  <span className="block text-[10px] text-gray-400 dark:text-gray-500 hidden sm:block">{step.description}</span>
                </div>
              </li>

              {idx < steps.length - 1 && (
                <div className={`flex-1 h-0.5 mx-2 mt-[-12px] transition-colors ${idx < current ? 'bg-blue-600' : 'bg-gray-200 dark:bg-gray-700'}`} />
              )}
            </React.Fragment>
          );
        })}
      </ol>
    </nav>
  );
}

// ── Review step ───────────────────────────────────────────────────────────────

function ReviewStep({ form, workflowId }: { form: WorkflowFormData; workflowId?: string }) {
  const triggerMeta = TRIGGER_META[form.triggerType];

  return (
    <div className="space-y-5">
      <div className="bg-gray-50 dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 divide-y divide-gray-100 dark:divide-gray-700">
        {/* Name + trigger */}
        <div className="p-4">
          <p className="text-xs font-semibold text-gray-400 dark:text-gray-500 uppercase mb-2">Workflow</p>
          <h3 className="font-semibold text-gray-900 dark:text-gray-100">{form.name || <span className="italic text-gray-400 dark:text-gray-500">Untitled</span>}</h3>
          {form.description && <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">{form.description}</p>}
        </div>

        {/* Trigger */}
        <div className="p-4">
          <p className="text-xs font-semibold text-gray-400 dark:text-gray-500 uppercase mb-2">Trigger</p>
          <span className="inline-flex items-center gap-2 text-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-1.5">
            <span>{triggerMeta.icon}</span>
            <span className="font-medium text-gray-800 dark:text-gray-200">{triggerMeta.label}</span>
          </span>
        </div>

        {/* Conditions */}
        <div className="p-4">
          <p className="text-xs font-semibold text-gray-400 dark:text-gray-500 uppercase mb-2">
            Conditions ({form.conditions.length})
          </p>
          {form.conditions.length === 0 ? (
            <p className="text-sm text-gray-500 dark:text-gray-400 italic">None — runs for all matching triggers</p>
          ) : (
            <ul className="space-y-1">
              {form.conditions.map((c, i) => (
                <li key={c.id} className="text-sm text-gray-700 dark:text-gray-300">
                  <span className="font-semibold text-gray-400 dark:text-gray-500 mr-1">{i === 0 ? 'IF' : 'AND'}</span>
                  {c.type.replace(/_/g, ' ')} <span className="text-blue-600 dark:text-blue-400">{c.operator.replace(/_/g, ' ')}</span>{' '}
                  <span className="font-mono bg-gray-100 dark:bg-gray-700 px-1 rounded">{c.value}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Actions */}
        <div className="p-4">
          <p className="text-xs font-semibold text-gray-400 dark:text-gray-500 uppercase mb-2">
            Actions ({form.actions.length})
          </p>
          {form.actions.length === 0 ? (
            <p className="text-sm text-red-500 dark:text-red-400 italic">At least one action is required</p>
          ) : (
            <ol className="space-y-1">
              {form.actions.map((a, i) => (
                <li key={a.id} className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                  <span className="w-5 h-5 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 text-xs flex items-center justify-center font-bold flex-shrink-0">
                    {i + 1}
                  </span>
                  <span className="capitalize">{a.type.replace(/_/g, ' ')}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>

      {/* Sandbox */}
      <SandboxRunner workflowId={workflowId} workflow={form} triggerType={form.triggerType} />
    </div>
  );
}

// ── WorkflowBuilder ───────────────────────────────────────────────────────────

interface Props {
  initialData?: Partial<WorkflowFormData>;
  workflowId?: string;
  onSave: (data: WorkflowFormData) => Promise<void>;
  onCancel: () => void;
  saving?: boolean;
}

const DEFAULT_FORM: WorkflowFormData = {
  name: '',
  description: '',
  isActive: true,
  triggerType: 'volunteer_signup',
  triggerConfig: {},
  conditions: [],
  actions: [],
};

export default function WorkflowBuilder({ initialData, workflowId, onSave, onCancel, saving }: Props) {
  const [form, setForm] = useState<WorkflowFormData>({ ...DEFAULT_FORM, ...initialData });
  const [step, setStep] = useState<number>(0);
  const [errors, setErrors] = useState<string[]>([]);

  function patch(updates: Partial<WorkflowFormData>) {
    setForm((f) => ({ ...f, ...updates }));
  }

  function validateStep(idx: number): string[] {
    const errs: string[] = [];
    const stepId: StepId = STEPS[idx].id;

    if (stepId === 'trigger') {
      if (!form.name.trim()) errs.push('Workflow name is required');
      if (!form.triggerType)  errs.push('Select a trigger');
    }
    if (stepId === 'actions' || stepId === 'review') {
      if (form.actions.length === 0) errs.push('Add at least one action');
    }
    return errs;
  }

  function handleNext() {
    const errs = validateStep(step);
    if (errs.length) { setErrors(errs); return; }
    setErrors([]);
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  }

  function handleBack() {
    setErrors([]);
    setStep((s) => Math.max(s - 1, 0));
  }

  async function handleSave() {
    const errs = validateStep(step);
    if (errs.length) { setErrors(errs); return; }
    setErrors([]);
    await onSave(form);
  }

  const currentStepId: StepId = STEPS[step].id;

  return (
    <div className="max-w-3xl mx-auto">
      <StepIndicator current={step} steps={STEPS} />

      {errors.length > 0 && (
        <div className="mb-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl p-3 text-sm text-red-700 dark:text-red-300 space-y-1">
          {errors.map((e, i) => <p key={i}>• {e}</p>)}
        </div>
      )}

      {/* ── Step: Trigger ── */}
      {currentStepId === 'trigger' && (
        <div className="space-y-5">
          {/* Name + description */}
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-5 space-y-4">
            <div>
              <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                Workflow name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => patch({ name: e.target.value })}
                placeholder="e.g. Welcome new volunteer"
                className="w-full text-sm border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded-lg px-3 py-2 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                Description <span className="text-gray-400 dark:text-gray-500 font-normal">(optional)</span>
              </label>
              <textarea
                value={form.description}
                onChange={(e) => patch({ description: e.target.value })}
                rows={2}
                placeholder="What does this workflow do?"
                className="w-full text-sm border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded-lg px-3 py-2 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none resize-none"
              />
            </div>
            <div className="flex items-center gap-3">
              <label className="text-sm font-semibold text-gray-700 dark:text-gray-300">Active</label>
              <button
                type="button"
                onClick={() => patch({ isActive: !form.isActive })}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${form.isActive ? 'bg-blue-600' : 'bg-gray-300 dark:bg-gray-600'}`}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${form.isActive ? 'translate-x-6' : 'translate-x-1'}`}
                />
              </button>
              <span className="text-xs text-gray-400 dark:text-gray-500">{form.isActive ? 'Will run when triggered' : 'Paused — will not run'}</span>
            </div>
          </div>

          <div>
            <p className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">Select a trigger event</p>
            <TriggerSelector
              value={form.triggerType as TriggerType}
              onChange={(t) => patch({ triggerType: t })}
            />
          </div>
        </div>
      )}

      {/* ── Step: Conditions ── */}
      {currentStepId === 'conditions' && (
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-5">
          <ConditionBuilder
            conditions={form.conditions}
            onChange={(conditions) => patch({ conditions })}
          />
        </div>
      )}

      {/* ── Step: Actions ── */}
      {currentStepId === 'actions' && (
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-5">
          <ActionBuilder
            actions={form.actions}
            onChange={(actions) => patch({ actions })}
          />
        </div>
      )}

      {/* ── Step: Review ── */}
      {currentStepId === 'review' && (
        <ReviewStep form={form} workflowId={workflowId} />
      )}

      {/* ── Navigation ── */}
      <div className="flex items-center justify-between mt-8 pt-6 border-t border-gray-200 dark:border-gray-700">
        <button
          type="button"
          onClick={step === 0 ? onCancel : handleBack}
          className="px-4 py-2 text-sm font-medium text-gray-600 dark:text-gray-300 border border-gray-300 dark:border-gray-600 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 transition"
        >
          {step === 0 ? 'Cancel' : '← Back'}
        </button>

        {step < STEPS.length - 1 ? (
          <button
            type="button"
            onClick={handleNext}
            className="px-5 py-2 text-sm font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition"
          >
            Next →
          </button>
        ) : (
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || form.actions.length === 0}
            className="flex items-center gap-2 px-5 py-2 text-sm font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {saving ? (
              <>
                <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
                Saving…
              </>
            ) : (
              workflowId ? 'Save changes' : 'Create workflow'
            )}
          </button>
        )}
      </div>
    </div>
  );
}
