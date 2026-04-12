import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { api } from '@/lib/api';

interface TrialExpiredData {
  trialPlan: string;
  trialEndDate: string;
}

const PLAN_NAMES: Record<string, string> = {
  launch: 'Launch',
  flow: 'Flow',
  impact: 'Impact',
};

export default function TrialExpiredModal() {
  const router = useRouter();
  const [data, setData] = useState<TrialExpiredData | null>(null);

  useEffect(() => {
    const raw = sessionStorage.getItem('vf_trial_expired');
    if (!raw) return;

    let parsed: TrialExpiredData;
    try {
      parsed = JSON.parse(raw);
    } catch {
      sessionStorage.removeItem('vf_trial_expired');
      return;
    }

    // Check if subscription became active (user may have paid and navigated back)
    api.get<{ subscriptionStatus?: string }>('/billing/plan')
      .then(res => {
        if ((res as any)?.subscriptionStatus === 'active') {
          sessionStorage.removeItem('vf_trial_expired');
        } else {
          setData(parsed);
        }
      })
      .catch(() => {
        // If billing/plan fails (e.g. on an auth error), still show the modal
        setData(parsed);
      });
  }, []);

  if (!data) return null;

  const planName = PLAN_NAMES[data.trialPlan] ?? data.trialPlan;

  const daysExpired = data.trialEndDate
    ? Math.max(0, Math.floor((Date.now() - new Date(data.trialEndDate).getTime()) / (1000 * 60 * 60 * 24)))
    : 0;

  const expiredLine = daysExpired === 0
    ? 'Your trial ended today.'
    : daysExpired === 1
      ? 'Your trial ended 1 day ago.'
      : `Your trial ended ${daysExpired} days ago.`;

  return (
    <>
      {/* Backdrop */}
      <div
        style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)',
          zIndex: 9998, backdropFilter: 'blur(2px)',
        }}
      />
      {/* Modal */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="trial-expired-title"
        style={{
          position: 'fixed', top: '50%', left: '50%',
          transform: 'translate(-50%, -50%)',
          background: '#fff', borderRadius: 16, padding: '40px 36px',
          maxWidth: 460, width: '90vw', zIndex: 9999,
          boxShadow: '0 24px 64px rgba(0,0,0,0.18)',
          textAlign: 'center',
        }}
      >
        <div style={{ fontSize: 40, marginBottom: 16 }}>⏰</div>
        <h2 id="trial-expired-title" style={{ fontSize: 22, fontWeight: 700, marginBottom: 12, color: '#1a1a1a' }}>
          Your free trial has ended
        </h2>
        <p style={{ color: '#555', lineHeight: 1.6, marginBottom: 8 }}>
          Your 30-day trial of the <strong>{planName}</strong> plan has expired.
          To keep using VolunteerFlow, choose a payment method below.
        </p>
        <p style={{ color: '#888', fontSize: 13, marginBottom: 28 }}>{expiredLine}</p>
        <button
          onClick={() => router.push('/settings?tab=billing')}
          style={{
            background: '#1a3a2a', color: '#fff', border: 'none',
            borderRadius: 8, padding: '13px 32px', fontSize: 16,
            fontWeight: 600, cursor: 'pointer', width: '100%',
          }}
        >
          Choose a Plan →
        </button>
      </div>
    </>
  );
}
