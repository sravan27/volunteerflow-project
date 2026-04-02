import React from 'react';
import type { CertStatus } from '../../hooks/useCertifications';

const CONFIG: Record<CertStatus, { label: string; className: string; dot: string }> = {
  active:        { label: 'Active',         className: 'bg-green-100 text-green-700',   dot: 'bg-green-500' },
  expiring_soon: { label: 'Expiring soon',  className: 'bg-yellow-100 text-yellow-700', dot: 'bg-yellow-500' },
  expired:       { label: 'Expired',        className: 'bg-red-100 text-red-700',       dot: 'bg-red-500' },
  no_expiry:     { label: 'No expiry',      className: 'bg-gray-100 text-gray-600',     dot: 'bg-gray-400' },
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
