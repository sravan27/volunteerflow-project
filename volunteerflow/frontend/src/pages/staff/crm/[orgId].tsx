import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import Head from 'next/head';
import Link from 'next/link';
import { StaffLayout } from '@/components/staff/StaffLayout';
import { useStaffAuth } from '@/context/StaffAuthContext';
import { staffApi } from '@/lib/staffApi';
import { ActivityScoreRing } from '@/components/staff/ActivityScoreRing';
import { OrgTagsRow, OrgTag } from '@/components/staff/OrgTagsRow';
import { OrgTimeline } from '@/components/staff/OrgTimeline';
import { PLAN_BADGE, STATUS_BADGE } from '@/components/staff/staffOrgUtils';

interface OrgDetail {
  id: string;
  org_name: string;
  email: string;
  plan: string;
  status: string;
  activity_score: number;
  activity_score_updated_at: string | null;
  last_login: string | null;
  created_at: string;
  paid_status: boolean;
}

interface TagsResponse {
  tags: OrgTag[];
}

interface ManagedTagsResponse {
  tags: OrgTag[];
}

export default function CrmOrgProfilePage() {
  const router = useRouter();
  const { canDo } = useStaffAuth();
  const orgId = router.query.orgId as string;

  const [org, setOrg]                 = useState<OrgDetail | null>(null);
  const [tags, setTags]               = useState<OrgTag[]>([]);
  const [managedTags, setManagedTags] = useState<OrgTag[]>([]);
  const [loading, setLoading]         = useState(true);
  const [error, setError]             = useState('');
  const [score, setScore]             = useState<number | null>(null);

  const canManage = canDo('crm.manage');

  useEffect(() => {
    if (!orgId) return;
    let cancelled = false;

    async function load() {
      setLoading(true);
      try {
        const [orgRes, tagsRes, managedRes] = await Promise.all([
          staffApi.get(`/orgs/${orgId}`) as Promise<OrgDetail>,
          staffApi.get(`/crm/${orgId}/tags`) as Promise<TagsResponse>,
          staffApi.get('/tags') as Promise<ManagedTagsResponse>,
        ]);
        if (cancelled) return;
        setOrg(orgRes);
        setScore(orgRes.activity_score);
        setTags(tagsRes.tags);
        setManagedTags(managedRes.tags);
      } catch {
        if (!cancelled) setError('Failed to load org profile.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();

    staffApi.post(`/crm/score/${orgId}`, {})
      .then((res: unknown) => {
        const r = res as { score?: number };
        if (!cancelled && typeof r.score === 'number') setScore(r.score);
      })
      .catch(() => {});

    return () => { cancelled = true; };
  }, [orgId]);

  if (loading) {
    return (
      <StaffLayout>
        <div className="max-w-3xl mx-auto pt-10 text-center text-gray-500">Loading…</div>
      </StaffLayout>
    );
  }

  if (error || !org) {
    return (
      <StaffLayout>
        <div className="max-w-3xl mx-auto pt-10 text-center text-red-400">{error || 'Org not found.'}</div>
      </StaffLayout>
    );
  }

  return (
    <StaffLayout>
      <Head><title>CRM — {org.org_name}</title></Head>
      <div className="max-w-3xl mx-auto space-y-8 pb-16">

        <div className="pt-4">
          <Link href={`/staff/orgs/${orgId}`} className="text-xs text-gray-500 hover:text-amber-400 transition-colors">
            ← Back to org detail
          </Link>
        </div>

        <div className="flex items-start gap-4">
          {score !== null && <ActivityScoreRing score={score} size={72} />}
          <div className="flex-1 min-w-0">
            <h1 className="text-xl font-bold text-gray-100 truncate">{org.org_name}</h1>
            <p className="text-sm text-gray-500 truncate">{org.email}</p>
            <div className="flex items-center gap-2 mt-2 flex-wrap">
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${PLAN_BADGE[org.plan] ?? 'bg-gray-700 text-gray-300'}`}>
                {org.plan}
              </span>
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_BADGE[org.status] ?? 'bg-gray-700 text-gray-400'}`}>
                {org.status}
              </span>
            </div>
            {org.activity_score_updated_at && (
              <p className="text-xs text-gray-600 mt-1">
                Score last updated {new Date(org.activity_score_updated_at).toLocaleString()}
              </p>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-gray-800 bg-gray-900 p-4 space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-gray-500">Tags</h2>
          <OrgTagsRow
            orgId={orgId}
            tags={tags}
            managedTags={managedTags}
            canManage={canManage}
            onTagAdded={tag => setTags(prev => [...prev, tag])}
            onTagRemoved={tagId => setTags(prev => prev.filter(t => t.id !== tagId))}
          />
        </div>

        <div className="rounded-xl border border-gray-800 bg-gray-900 p-4 space-y-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-gray-500">Activity Timeline</h2>
          <OrgTimeline orgId={orgId} />
        </div>

      </div>
    </StaffLayout>
  );
}
