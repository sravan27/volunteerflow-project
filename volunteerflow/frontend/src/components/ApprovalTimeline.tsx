/**
 * ApprovalTimeline — renders the step-by-step decision history of an approval request.
 *
 * Props:
 *   steps: ApprovalRequestStep[]  — from GET /api/approvals/requests/:id
 *   onDecide?: (decision: 'approved'|'rejected', note: string) => void
 *            — if provided, shows action buttons on the current pending step
 */

import { useState } from 'react';
import { CheckCircle, XCircle, Clock, AlertTriangle, ChevronRight } from 'lucide-react';

export interface ApprovalRequestStep {
  id: string;
  step_order: number;
  step_name: string;
  status: 'pending' | 'approved' | 'rejected' | 'skipped' | 'escalated';
  approver_type: string;
  sla_hours: number;
  assigned_to?: string;
  decided_by?: string;
  decision_note?: string;
  due_at?: string;
  decided_at?: string;
  escalated_at?: string;
}

interface ApprovalTimelineProps {
  steps: ApprovalRequestStep[];
  currentStep?: number;
  requestStatus: string;
  onDecide?: (decision: 'approved' | 'rejected', note: string) => void;
  deciding?: boolean;
}

const STATUS_CONFIG = {
  approved:  { icon: CheckCircle,    color: '#10b981', bg: '#d1fae5', label: 'Approved' },
  rejected:  { icon: XCircle,        color: '#ef4444', bg: '#fee2e2', label: 'Rejected' },
  pending:   { icon: Clock,           color: '#f59e0b', bg: '#fef3c7', label: 'Pending' },
  escalated: { icon: AlertTriangle,   color: '#f97316', bg: '#ffedd5', label: 'Escalated' },
  skipped:   { icon: ChevronRight,    color: '#94a3b8', bg: '#f1f5f9', label: 'Skipped' },
};

function formatDate(iso?: string) {
  if (!iso) return '';
  return new Date(iso).toLocaleString(undefined, {
    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

export default function ApprovalTimeline({
  steps,
  currentStep,
  requestStatus,
  onDecide,
  deciding = false,
}: ApprovalTimelineProps) {
  const [note, setNote]             = useState('');
  const [pendingAction, setPending] = useState<'approved' | 'rejected' | null>(null);

  const canDecide = onDecide && requestStatus === 'pending';

  function handleDecide(decision: 'approved' | 'rejected') {
    if (!onDecide) return;
    setPending(decision);
    onDecide(decision, note);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
      {steps.map((step, idx) => {
        const cfg = STATUS_CONFIG[step.status] || STATUS_CONFIG.pending;
        const Icon = cfg.icon;
        const isLast = idx === steps.length - 1;
        const isPending = step.status === 'pending';
        const isCurrentPending = isPending && step.step_order === currentStep;

        return (
          <div key={step.id} style={{ display: 'flex', gap: 12 }}>
            {/* Connector line + icon */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 32 }}>
              <div style={{
                width: 32, height: 32, borderRadius: '50%',
                background: cfg.bg, border: `2px solid ${cfg.color}`,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                flexShrink: 0,
              }}>
                <Icon size={16} color={cfg.color} />
              </div>
              {!isLast && (
                <div style={{ width: 2, flex: 1, minHeight: 24, background: '#e2e8f0', margin: '4px 0' }} />
              )}
            </div>

            {/* Step content */}
            <div style={{ paddingBottom: isLast ? 0 : 20, flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 600, fontSize: 14, color: '#0f172a' }}>
                  Step {step.step_order + 1}: {step.step_name}
                </span>
                <span style={{
                  fontSize: 11, fontWeight: 600, padding: '2px 8px',
                  borderRadius: 100, background: cfg.bg, color: cfg.color,
                  textTransform: 'uppercase', letterSpacing: '0.05em',
                }}>
                  {cfg.label}
                </span>
              </div>

              <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>
                {step.approver_type === 'any_admin' && 'Any admin'}
                {step.approver_type === 'role'      && `Role approver`}
                {step.approver_type === 'user'      && `Assigned to: ${step.assigned_to || 'specific user'}`}
                {step.sla_hours > 0 && ` · SLA: ${step.sla_hours}h`}
              </div>

              {step.decided_at && (
                <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
                  Decided {formatDate(step.decided_at)}
                  {step.decided_by && ` by ${step.decided_by}`}
                </div>
              )}

              {step.escalated_at && (
                <div style={{ fontSize: 12, color: '#f97316', marginTop: 2 }}>
                  Escalated {formatDate(step.escalated_at)}
                </div>
              )}

              {step.decision_note && (
                <div style={{
                  marginTop: 6, padding: '6px 10px', background: '#f8fafc',
                  borderRadius: 6, fontSize: 13, color: '#374151',
                  borderLeft: `3px solid ${cfg.color}`,
                }}>
                  {step.decision_note}
                </div>
              )}

              {isCurrentPending && canDecide && (
                <div style={{ marginTop: 12 }}>
                  <textarea
                    placeholder="Add a note (optional)"
                    value={note}
                    onChange={e => setNote(e.target.value)}
                    rows={2}
                    style={{
                      width: '100%', padding: '8px 10px', fontSize: 13,
                      border: '1.5px solid #e2e8f0', borderRadius: 6,
                      resize: 'vertical', fontFamily: 'inherit', boxSizing: 'border-box',
                    }}
                  />
                  <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                    <button
                      onClick={() => handleDecide('approved')}
                      disabled={deciding}
                      style={{
                        padding: '7px 18px', background: '#10b981', color: '#fff',
                        border: 'none', borderRadius: 6, fontSize: 13, fontWeight: 600,
                        cursor: deciding ? 'not-allowed' : 'pointer', opacity: deciding ? 0.7 : 1,
                      }}
                    >
                      {deciding && pendingAction === 'approved' ? 'Approving…' : 'Approve'}
                    </button>
                    <button
                      onClick={() => handleDecide('rejected')}
                      disabled={deciding}
                      style={{
                        padding: '7px 18px', background: '#fee2e2', color: '#ef4444',
                        border: '1.5px solid #fecaca', borderRadius: 6, fontSize: 13, fontWeight: 600,
                        cursor: deciding ? 'not-allowed' : 'pointer', opacity: deciding ? 0.7 : 1,
                      }}
                    >
                      {deciding && pendingAction === 'rejected' ? 'Rejecting…' : 'Reject'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
