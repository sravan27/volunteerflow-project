import React, { useState } from 'react';
import type { WorkflowFormData } from '../../hooks/useAutomations';
import { useSandboxPreview, useSandboxRun } from '../../hooks/useAutomations';

interface Props {
  workflowId?: string;
  workflow?: WorkflowFormData;
  triggerType: string;
}

const SAMPLE_DATA_BY_TRIGGER: Record<string, Record<string, string>> = {
  volunteer_signup:  { volunteerId: '', eventId: '', status: 'APPROVED' },
  volunteer_cancel:  { volunteerId: '', eventId: '' },
  shift_checkin:     { volunteerId: '', eventId: '' },
  volunteer_no_show: { volunteerId: '', eventId: '' },
  event_created:     { eventId: '' },
  event_updated:     { eventId: '' },
  hours_threshold:   { volunteerId: '' },
};

export default function SandboxRunner({ workflowId, workflow, triggerType }: Props) {
  const defaults   = SAMPLE_DATA_BY_TRIGGER[triggerType] || {};
  const [fields, setFields]   = useState<Record<string, string>>(defaults);
  const [result, setResult]   = useState<unknown>(null);
  const [open, setOpen]       = useState(false);

  const { mutate: runSaved,    isPending: runningSaved  } = useSandboxRun(workflowId || '');
  const { mutate: runPreview,  isPending: runningPreview } = useSandboxPreview();
  const isPending = runningSaved || runningPreview;

  function handleRun() {
    const sampleData: Record<string, unknown> = {};
    Object.entries(fields).forEach(([k, v]) => { if (v.trim()) sampleData[k] = v.trim(); });

    const onSuccess = (data: unknown) => setResult(data);
    const onError   = (err: Error)    => setResult({ error: err.message });

    if (workflowId) {
      runSaved(sampleData, { onSuccess, onError });
    } else if (workflow) {
      runPreview({ workflow, sampleData }, { onSuccess, onError });
    }
  }

  type Preview = {
    conditionsPassed?: boolean;
    skipped?: boolean;
    reason?: string;
    actions?: Array<{ type: string; wouldSend?: boolean; config?: Record<string, unknown> }>;
    vars?: Record<string, string>;
    error?: string;
  };

  const preview = result as Preview | null;

  return (
    <div className="border border-dashed border-blue-300 dark:border-blue-700 rounded-xl bg-blue-50 dark:bg-blue-950/30 overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-4 py-3 text-sm font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition"
      >
        <span className="flex items-center gap-2">
          <span className="text-base">🧪</span>
          Test run (sandbox)
        </span>
        <svg className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {open && (
        <div className="px-4 pb-4 space-y-4 border-t border-blue-200 dark:border-blue-800">
          <p className="text-xs text-blue-600 dark:text-blue-400 pt-3">
            Simulate a workflow run with sample IDs — no real emails/SMS will be sent.
          </p>

          {/* Sample data fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {Object.keys(defaults).map((key) => (
              <div key={key}>
                <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
                  {key} <span className="text-gray-400 dark:text-gray-500">(optional)</span>
                </label>
                <input
                  type="text"
                  value={fields[key] || ''}
                  onChange={(e) => setFields((f) => ({ ...f, [key]: e.target.value }))}
                  placeholder={`Enter a ${key}…`}
                  className="w-full text-xs border border-gray-300 dark:border-gray-600 rounded-lg px-2 py-1.5 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none font-mono"
                />
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={handleRun}
            disabled={isPending || (!workflowId && !workflow)}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isPending ? (
              <>
                <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
                Running…
              </>
            ) : (
              <>▶ Run simulation</>
            )}
          </button>

          {/* Result */}
          {preview && (
            <div className="space-y-3">
              {preview.error && (
                <div className="text-xs bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-lg p-3 text-red-700 dark:text-red-300">
                  <strong>Error:</strong> {preview.error}
                </div>
              )}

              {!preview.error && (
                <>
                  {/* Conditions result */}
                  <div className={`flex items-center gap-2 text-xs font-semibold px-3 py-2 rounded-lg ${preview.conditionsPassed ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300' : 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-300'}`}>
                    {preview.conditionsPassed ? '✅ Conditions passed' : '⚠️ Conditions did not pass'}
                    {preview.reason && <span className="font-normal ml-1">— {preview.reason}</span>}
                  </div>

                  {/* Resolved variables */}
                  {preview.vars && Object.keys(preview.vars).length > 0 && (
                    <div>
                      <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 mb-1">Resolved variables</p>
                      <div className="grid grid-cols-2 gap-1">
                        {Object.entries(preview.vars)
                          .filter(([, v]) => v)
                          .map(([k, v]) => (
                            <div key={k} className="text-xs bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 rounded px-2 py-1">
                              <span className="font-mono text-gray-400 dark:text-gray-500">{`{{${k}}}`}</span>
                              <span className="ml-1 text-gray-700 dark:text-gray-300 truncate">{String(v)}</span>
                            </div>
                          ))}
                      </div>
                    </div>
                  )}

                  {/* Actions preview */}
                  {preview.actions && preview.actions.length > 0 && (
                    <div>
                      <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 mb-1">Actions that would run</p>
                      <div className="space-y-1.5">
                        {preview.actions.map((a, i) => (
                          <div key={i} className="text-xs bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-3">
                            <div className="flex items-center gap-2 font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                              <span>{i + 1}.</span>
                              <span className="capitalize">{a.type.replace(/_/g, ' ')}</span>
                              {a.wouldSend && (
                                <span className="text-blue-600 dark:text-blue-300 bg-blue-50 dark:bg-blue-900/40 px-1.5 py-0.5 rounded text-[10px]">would send</span>
                              )}
                            </div>
                            {a.config && Object.keys(a.config).length > 0 && (
                              <pre className="text-gray-500 dark:text-gray-400 overflow-x-auto whitespace-pre-wrap">
                                {JSON.stringify(a.config, null, 2)}
                              </pre>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
