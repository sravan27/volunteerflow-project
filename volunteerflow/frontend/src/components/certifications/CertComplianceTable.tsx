import React from 'react';
import { format, parseISO } from 'date-fns';
import type { VolunteerCertification } from '../../hooks/useCertifications';
import CertStatusBadge from './CertStatusBadge';
import { FileText, Trash2, CheckCircle, Shield } from 'lucide-react';

interface Props {
  certs:          VolunteerCertification[];
  loading?:       boolean;
  showVolunteer?: boolean;
  onDelete?:      (id: string) => void;
  onVerify?:      (id: string) => void;
  onViewDoc?:     (url: string, name: string) => void;
}

export default function CertComplianceTable({
  certs, loading, showVolunteer = true, onDelete, onVerify, onViewDoc,
}: Props) {
  if (loading) {
    return (
      <div className="space-y-2">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="h-12 bg-neutral-100 dark:bg-neutral-700 rounded-lg animate-pulse" />
        ))}
      </div>
    );
  }

  if (certs.length === 0) {
    return (
      <div className="text-center py-12 text-neutral-400 dark:text-neutral-500">
        <Shield className="h-10 w-10 mx-auto mb-3 opacity-30" />
        <p className="font-medium text-neutral-500 dark:text-neutral-400">No certifications found</p>
        <p className="text-sm mt-1">Add certifications above or adjust the filter.</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-neutral-200 dark:border-neutral-700">
      <table className="min-w-full divide-y divide-neutral-100 dark:divide-neutral-800 text-sm">
        <thead className="bg-neutral-50 dark:bg-neutral-800">
          <tr>
            {showVolunteer && (
              <th className="px-4 py-3 text-left text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide">Volunteer</th>
            )}
            <th className="px-4 py-3 text-left text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide">Certification</th>
            <th className="px-4 py-3 text-left text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide">Status</th>
            <th className="px-4 py-3 text-left text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide">Issue date</th>
            <th className="px-4 py-3 text-left text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide">Expiry date</th>
            <th className="px-4 py-3 text-left text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide">Verified</th>
            <th className="w-8" />
          </tr>
        </thead>
        <tbody className="bg-white dark:bg-neutral-900 divide-y divide-neutral-100 dark:divide-neutral-800">
          {certs.map((cert) => (
            <tr key={cert.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition">
              {showVolunteer && (
                <td className="px-4 py-3 font-medium text-neutral-900 dark:text-neutral-100 max-w-[160px] truncate">
                  {cert.volunteerName}
                </td>
              )}
              <td className="px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-neutral-900 dark:text-neutral-100">{cert.certTypeName}</span>
                  {cert.isMandatory && (
                    <span className="text-[10px] bg-warning-100 dark:bg-warning-900/30 text-warning-700 dark:text-warning-400 px-1.5 py-0.5 rounded-full font-semibold">Mandatory</span>
                  )}
                </div>
                {cert.notes && <p className="text-xs text-neutral-400 dark:text-neutral-500 truncate max-w-[200px]">{cert.notes}</p>}
              </td>
              <td className="px-4 py-3">
                <CertStatusBadge status={cert.status} />
              </td>
              <td className="px-4 py-3 text-neutral-600 dark:text-neutral-400 tabular-nums">
                {cert.issueDate ? format(parseISO(cert.issueDate), 'MMM d, yyyy') : '—'}
              </td>
              <td className="px-4 py-3 tabular-nums">
                {cert.expiryDate ? (
                  <span className={
                    cert.status === 'expired'       ? 'text-danger-600 dark:text-danger-400 font-medium' :
                    cert.status === 'expiring_soon' ? 'text-warning-700 dark:text-warning-400 font-medium' :
                    'text-neutral-600 dark:text-neutral-400'
                  }>
                    {format(parseISO(cert.expiryDate), 'MMM d, yyyy')}
                  </span>
                ) : (
                  <span className="text-neutral-400 dark:text-neutral-500">No expiry</span>
                )}
              </td>
              <td className="px-4 py-3">
                {cert.verified ? (
                  <span className="inline-flex items-center gap-1 text-xs text-success-700 dark:text-success-400 bg-success-50 dark:bg-success-900/20 px-2 py-0.5 rounded-full">
                    <CheckCircle className="h-3 w-3" /> Verified
                  </span>
                ) : (
                  <span className="text-xs text-neutral-400 dark:text-neutral-500">Unverified</span>
                )}
              </td>
              <td className="px-4 py-3">
                <div className="flex items-center gap-1">
                  {cert.documentUrl && onViewDoc && (
                    <button
                      onClick={() => onViewDoc(cert.documentUrl!, cert.documentName ?? 'document')}
                      title="View document"
                      className="p-1 text-neutral-400 hover:text-primary-600 dark:hover:text-primary-400 rounded hover:bg-primary-50 dark:hover:bg-primary-900/20 transition"
                    >
                      <FileText className="h-4 w-4" />
                    </button>
                  )}
                  {!cert.verified && onVerify && (
                    <button
                      onClick={() => onVerify(cert.id)}
                      title="Mark as verified"
                      className="p-1 text-neutral-400 hover:text-success-600 dark:hover:text-success-400 rounded hover:bg-success-50 dark:hover:bg-success-900/20 transition"
                    >
                      <CheckCircle className="h-4 w-4" />
                    </button>
                  )}
                  {onDelete && (
                    <button
                      onClick={() => onDelete(cert.id)}
                      title="Delete"
                      className="p-1 text-neutral-400 hover:text-danger-600 dark:hover:text-danger-400 rounded hover:bg-danger-50 dark:hover:bg-danger-900/20 transition"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
