import React from 'react';
import { format, parseISO } from 'date-fns';
import type { VolunteerCertification } from '../../hooks/useCertifications';
import CertStatusBadge from './CertStatusBadge';
import { FileText, Trash2, CheckCircle, Shield } from 'lucide-react';

interface Props {
  certs:         VolunteerCertification[];
  loading?:      boolean;
  showVolunteer?: boolean;
  onDelete?:     (id: string) => void;
  onVerify?:     (id: string) => void;
  onViewDoc?:    (url: string, name: string) => void;
}

export default function CertComplianceTable({
  certs, loading, showVolunteer = true, onDelete, onVerify, onViewDoc,
}: Props) {
  if (loading) {
    return (
      <div className="space-y-2">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="h-12 bg-gray-100 rounded-lg animate-pulse" />
        ))}
      </div>
    );
  }

  if (certs.length === 0) {
    return (
      <div className="text-center py-12 text-gray-400">
        <Shield className="h-10 w-10 mx-auto mb-3 opacity-30" />
        <p className="font-medium text-gray-500">No certifications found</p>
        <p className="text-sm mt-1">Add certifications above or adjust the filter.</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-gray-200">
      <table className="min-w-full divide-y divide-gray-100 text-sm">
        <thead className="bg-gray-50">
          <tr>
            {showVolunteer && (
              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Volunteer</th>
            )}
            <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Certification</th>
            <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Status</th>
            <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Issue date</th>
            <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Expiry date</th>
            <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Verified</th>
            <th className="w-8" />
          </tr>
        </thead>
        <tbody className="bg-white divide-y divide-gray-100">
          {certs.map((cert) => (
            <tr key={cert.id} className="hover:bg-gray-50 transition">
              {showVolunteer && (
                <td className="px-4 py-3 font-medium text-gray-900 max-w-[160px] truncate">
                  {cert.volunteerName}
                </td>
              )}
              <td className="px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-gray-900">{cert.certTypeName}</span>
                  {cert.isMandatory && (
                    <span className="text-[10px] bg-orange-100 text-orange-700 px-1.5 py-0.5 rounded-full font-semibold">Mandatory</span>
                  )}
                </div>
                {cert.notes && <p className="text-xs text-gray-400 truncate max-w-[200px]">{cert.notes}</p>}
              </td>
              <td className="px-4 py-3">
                <CertStatusBadge status={cert.status} />
              </td>
              <td className="px-4 py-3 text-gray-600 tabular-nums">
                {cert.issueDate ? format(parseISO(cert.issueDate), 'MMM d, yyyy') : '—'}
              </td>
              <td className="px-4 py-3 tabular-nums">
                {cert.expiryDate ? (
                  <span className={cert.status === 'expired' ? 'text-red-600 font-medium' : cert.status === 'expiring_soon' ? 'text-yellow-700 font-medium' : 'text-gray-600'}>
                    {format(parseISO(cert.expiryDate), 'MMM d, yyyy')}
                  </span>
                ) : (
                  <span className="text-gray-400">No expiry</span>
                )}
              </td>
              <td className="px-4 py-3">
                {cert.verified ? (
                  <span className="inline-flex items-center gap-1 text-xs text-green-700 bg-green-50 px-2 py-0.5 rounded-full">
                    <CheckCircle className="h-3 w-3" /> Verified
                  </span>
                ) : (
                  <span className="text-xs text-gray-400">Unverified</span>
                )}
              </td>
              <td className="px-4 py-3">
                <div className="flex items-center gap-1">
                  {cert.documentUrl && onViewDoc && (
                    <button
                      onClick={() => onViewDoc(cert.documentUrl!, cert.documentName ?? 'document')}
                      title="View document"
                      className="p-1 text-gray-400 hover:text-blue-600 rounded hover:bg-blue-50 transition"
                    >
                      <FileText className="h-4 w-4" />
                    </button>
                  )}
                  {!cert.verified && onVerify && (
                    <button
                      onClick={() => onVerify(cert.id)}
                      title="Mark as verified"
                      className="p-1 text-gray-400 hover:text-green-600 rounded hover:bg-green-50 transition"
                    >
                      <CheckCircle className="h-4 w-4" />
                    </button>
                  )}
                  {onDelete && (
                    <button
                      onClick={() => onDelete(cert.id)}
                      title="Delete"
                      className="p-1 text-gray-400 hover:text-red-600 rounded hover:bg-red-50 transition"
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
