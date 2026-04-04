import React from 'react';
import type { CertStatus } from '../../hooks/useCertifications';

const CONFIG: Record<CertStatus, { label: string; className: string; dot: string }> = {
  active:        { label: 'Active',        className: 'bg-success-100 dark:bg-success-900/30 text-success-700 dark:text-success-400',   dot: 'bg-success-500' },
  expiring_soon: { label: 'Expiring soon', className: 'bg-warning-100 dark:bg-warning-900/30 text-warning-700 dark:text-warning-400',   dot: 'bg-warning-500' },
  expired:       { label: 'Expired',       className: 'bg-danger-100 dark:bg-danger-900/30 text-danger-700 dark:text-danger-400',       dot: 'bg-danger-500' },
  no_expiry:     { label: 'No expiry',     className: 'bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-400',      dot: 'bg-neutral-400 dark:bg-neutral-500' },
};

interface Props {
  status: CertStatus;
  size?: 'sm' | 'md';
}

export default function CertStatusBadge({ status, size = 'md' }: Props) {
  const { label, className, dot } = CONFIG[status] ?? CONFIG.active;
  const textSize = size === 'sm' ? 'text-[10px]' : 'text-xs';

  return (
    <span className={`inline-flex items-center gap-1.5 font-semibold px-2 py-0.5 rounded-full ${textSize} ${className}`}>
      <span className={`h-1.5 w-1.5 rounded-full flex-shrink-0 ${dot}`} />
      {label}
    </span>
  );
}
