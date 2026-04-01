import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import Head from 'next/head';
import Link from 'next/link';
import { CheckCircle, XCircle, Loader } from 'lucide-react';
import { api } from '@/lib/api';

type Status = 'loading' | 'success' | 'error';

export default function VerifyEmail() {
  const router = useRouter();
  const [status, setStatus] = useState<Status>('loading');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const { token } = router.query;
    if (!router.isReady) return;
    if (!token || typeof token !== 'string') {
      setStatus('error');
      setMessage('Invalid verification link.');
      return;
    }
    api.get<{ success: boolean }>(`/auth/verify-email?token=${encodeURIComponent(token)}`)
      .then(() => setStatus('success'))
      .catch((err) => {
        setStatus('error');
        setMessage(err?.message || 'Verification failed. The link may have expired.');
      });
  }, [router.isReady, router.query]);

  return (
    <>
      <Head>
        <title>Verify Email — VolunteerFlow</title>
      </Head>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600&display=swap');
        .ve-page { font-family: 'DM Sans', sans-serif; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #f8fafc; padding: 24px; }
        .ve-card { background: white; border-radius: 16px; box-shadow: 0 4px 24px rgba(0,0,0,0.08); padding: 48px 40px; max-width: 420px; width: 100%; text-align: center; }
        .ve-icon { width: 64px; height: 64px; border-radius: 50%; display: flex; align-items: center; justify-content: center; margin: 0 auto 24px; }
        .ve-icon-success { background: #d1fae5; }
        .ve-icon-error   { background: #fee2e2; }
        .ve-icon-loading { background: #e0f2fe; }
        .ve-title { font-size: 22px; font-weight: 600; color: #0f172a; margin-bottom: 12px; }
        .ve-body  { font-size: 15px; color: #64748b; line-height: 1.6; margin-bottom: 28px; }
        .ve-btn   { display: inline-block; background: #10b981; color: white; font-size: 15px; font-weight: 500; padding: 12px 28px; border-radius: 8px; text-decoration: none; }
        .ve-btn:hover { background: #059669; }
        .ve-link  { font-size: 14px; color: #10b981; text-decoration: none; }
        .ve-link:hover { text-decoration: underline; }
      `}</style>
      <div className="ve-page">
        <div className="ve-card">
          {status === 'loading' && (
            <>
              <div className="ve-icon ve-icon-loading">
                <Loader size={28} color="#0ea5e9" style={{ animation: 'spin 1s linear infinite' }} />
              </div>
              <div className="ve-title">Verifying your email…</div>
              <div className="ve-body">Just a moment while we confirm your address.</div>
            </>
          )}
          {status === 'success' && (
            <>
              <div className="ve-icon ve-icon-success">
                <CheckCircle size={32} color="#10b981" />
              </div>
              <div className="ve-title">Email verified!</div>
              <div className="ve-body">Your email address has been confirmed. You can now sign in to VolunteerFlow.</div>
              <Link href="/landing" className="ve-btn">Go to sign in</Link>
            </>
          )}
          {status === 'error' && (
            <>
              <div className="ve-icon ve-icon-error">
                <XCircle size={32} color="#ef4444" />
              </div>
              <div className="ve-title">Verification failed</div>
              <div className="ve-body">{message || 'This link is invalid or has expired.'}</div>
              <div style={{ marginBottom: 16 }}>
                <Link href="/resend-verification" className="ve-btn">Resend verification email</Link>
              </div>
              <Link href="/landing" className="ve-link">Back to sign in</Link>
            </>
          )}
        </div>
      </div>
      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </>
  );
}
