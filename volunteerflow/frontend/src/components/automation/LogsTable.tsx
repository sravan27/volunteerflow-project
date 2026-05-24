import React from 'react';
import { formatDistanceToNow, format } from 'date-fns';
import type { WorkflowLog } from '../../hooks/useAutomations';
import { TRIGGER_META } from '../../hooks/useAutomations';

interface Props {
  logs: WorkflowLog[];
  total?: number;
  loading?: boolean;
  showWorkflowName?: boolean;
  page?: number;
  perPage?: number;
  onPageChange?: (page: number) => void;
}

const STATUS_BADGE: Record<string, string> = {
  success: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300',
  failed:  'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300',
  partial: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-300',
  skipped: 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400',
};

const STATUS_ICON: Record<string, string> = {
  success: '✅',
  failed:  '❌',
  partial: '⚠️',
  skipped: '⏭️',
};

export default function LogsTable({
  logs, total = 0, loading, showWorkflowName = false,
  page = 1, perPage = 50, onPageChange,
}: Props) {
  const [expanded, setExpanded] = React.useState<string | null>(null);

  if (loading) {
    return (
      <div className="space-y-2">
        {[...Array(5)].map((_, i) => (
          <div key={i} className="h-12 bg-gray-100 dark:bg-gray-800 rounded-lg animate-pulse" />
        ))}
      </div>
    );
  }

  if (logs.length === 0) {
    return (
      <div className="text-center py-16 text-gray-400 dark:text-gray-500">
        <svg className="h-12 w-12 mx-auto mb-3 opacity-40" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
        </svg>
        <p className="font-medium text-gray-500 dark:text-gray-400">No execution history yet</p>
        <p className="text-sm mt-1">Logs will appear here when workflows run.</p>
      </div>
    );
  }

  return (
    <div>
      <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-700">
        <table className="min-w-full divide-y divide-gray-100 dark:divide-gray-700 text-sm">
          <thead className="bg-gray-50 dark:bg-gray-800">
            <tr>
              {showWorkflowName && (
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                  Workflow
                </th>
              )}
              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">Trigger</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">Status</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">Actions</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">Duration</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">When</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">By</th>
              <th className="w-8" />
            </tr>
          </thead>
          <tbody className="bg-white dark:bg-gray-900 divide-y divide-gray-100 dark:divide-gray-700">
            {logs.map((log) => {
              const triggerMeta  = TRIGGER_META[log.triggerType];
              const isExpanded   = expanded === log.id;
              const successCount = (log.actionsResult || []).filter((r) => r.success).length;
              const totalActions = (log.actionsResult || []).length;

              return (
                <React.Fragment key={log.id}>
                  <tr
                    className="hover:bg-gray-50 dark:hover:bg-gray-800 cursor-pointer transition"
                    onClick={() => setExpanded(isExpanded ? null : log.id)}
                  >
                    {showWorkflowName && (
                      <td className="px-4 py-3 font-medium text-gray-900 dark:text-gray-100 max-w-[200px] truncate">
                        {log.workflowName}
                      </td>
                    )}
                    <td className="px-4 py-3">
                      <span className="flex items-center gap-1.5 text-xs">
                        <span>{triggerMeta?.icon}</span>
                        <span className="text-gray-700 dark:text-gray-300">{triggerMeta?.label || log.triggerType}</span>
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full ${STATUS_BADGE[log.status]}`}>
                        {STATUS_ICON[log.status]} {log.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-500 dark:text-gray-400">
                      {totalActions > 0 ? `${successCount}/${totalActions}` : '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-500 dark:text-gray-400 tabular-nums">
                      {log.durationMs != null ? `${log.durationMs}ms` : '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-500 dark:text-gray-400" title={log.startedAt ? format(new Date(log.startedAt), 'PPpp') : ''}>
                      {log.startedAt
                        ? formatDistanceToNow(new Date(log.startedAt), { addSuffix: true })
                        : '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-400 dark:text-gray-500">{log.triggeredBy}</td>
                    <td className="px-4 py-3">
                      <svg
                        className={`h-4 w-4 text-gray-400 dark:text-gray-500 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                        fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                      </svg>
                    </td>
                  </tr>

                  {/* Expanded detail row */}
                  {isExpanded && (
                    <tr className="bg-blue-50 dark:bg-blue-950/30">
                      <td colSpan={showWorkflowName ? 8 : 7} className="px-4 py-4">
                        <div className="space-y-3">
                          {/* Trigger data */}
                          <div>
                            <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase mb-1">Trigger payload</p>
                            <pre className="text-xs bg-white dark:bg-gray-900 rounded-lg p-3 border border-gray-200 dark:border-gray-700 overflow-x-auto text-gray-700 dark:text-gray-300">
                              {JSON.stringify(log.triggerData, null, 2)}
                            </pre>
                          </div>

                          {/* Actions result */}
                          {(log.actionsResult || []).length > 0 && (
                            <div>
                              <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase mb-1">Action results</p>
                              <div className="space-y-1.5">
                                {(log.actionsResult || []).map((r, i) => (
                                  <div
                                    key={i}
                                    className={`flex items-start gap-2 text-xs px-3 py-2 rounded-lg ${r.success ? 'bg-green-50 text-green-800 dark:bg-green-950/30 dark:text-green-200' : 'bg-red-50 text-red-800 dark:bg-red-950/30 dark:text-red-200'}`}
                                  >
                                    <span>{r.success ? '✅' : '❌'}</span>
                                    <div>
                                      <span className="font-semibold">{r.type}:</span>{' '}
                                      {r.message}
                                      {r.error && <span className="block text-red-600 dark:text-red-400 mt-0.5">{r.error}</span>}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Error */}
                          {log.errorMessage && (
                            <div className="text-xs bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-lg p-3 text-red-700 dark:text-red-300">
                              <strong>Error:</strong> {log.errorMessage}
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {total > perPage && onPageChange && (
        <div className="flex items-center justify-between mt-4 text-sm text-gray-500 dark:text-gray-400">
          <span>Showing {(page - 1) * perPage + 1}–{Math.min(page * perPage, total)} of {total}</span>
          <div className="flex gap-2">
            <button
              onClick={() => onPageChange(page - 1)}
              disabled={page <= 1}
              className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-40 disabled:cursor-not-allowed transition"
            >
              ← Prev
            </button>
            <button
              onClick={() => onPageChange(page + 1)}
              disabled={page * perPage >= total}
              className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-40 disabled:cursor-not-allowed transition"
            >
              Next →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
