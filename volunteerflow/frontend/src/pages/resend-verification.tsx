import { useState, FormEvent } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { ArrowLeft, CheckCircle } from 'lucide-react';
import { api, ApiError } from '@/lib/api';

export default function ResendVerification() {
  const [email, setEmail]     = useState('');
  const [sent, setSent]       = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api.post('/auth/resend-verification', { email: email.trim() });
      setSent(true);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Something went wrong. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <Head>
        <title>Resend Verification — VolunteerFlow</title>
      </Head>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600&display=swap');
        .rv-page { font-family: 'DM Sans', sans-serif; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #f8fafc; padding: 24px; }
        .rv-card { background: white; border-radius: 16px; box-shadow: 0 4px 24px rgba(0,0,0,0.08); padding: 48px 40px; max-width: 420px; width: 100%; }
        .rv-logo { display: flex; align-items: center; gap: 10px; text-decoration: none; margin-bottom: 36px; }
        .rv-logo-mark { width: 32px; height: 32px; background: linear-gradient(135deg,#10b981,#059669); border-radius: 8px; display: flex; align-items: center; justify-content: center; }
        .rv-logo-text { font-size: 16px; font-weight: 600; color: #0f172a; }
        .rv-title { font-size: 22px; font-weight: 600; color: #0f172a; margin-bottom: 8px; }
        .rv-sub   { font-size: 14px; color: #64748b; margin-bottom: 28px; }
        .rv-label { display: block; font-size: 13px; font-weight: 500; color: #374151; margin-bottom: 6px; }
        .rv-input { width: 100%; border: 1.5px solid #e2e8f0; border-radius: 8px; padding: 11px 14px; font-size: 14px; outline: none; box-sizing: border-box; font-family: inherit; }
        .rv-input:focus { border-color: #10b981; box-shadow: 0 0 0 3px rgba(16,185,129,0.12); }
        .rv-btn { width: 100%; background: #10b981; color: white; border: none; border-radius: 8px; padding: 12px; font-size: 15px; font-weight: 500; cursor: pointer; margin-top: 20px; font-family: inherit; }
        .rv-btn:hover:not(:disabled) { background: #059669; }
        .rv-btn:disabled { opacity: 0.6; cursor: not-allowed; }
        .rv-error { font-size: 13px; color: #ef4444; background: #fef2f2; border: 1px solid #fecaca; border-radius: 6px; padding: 10px 12px; margin-top: 16px; }
        .rv-back { display: flex; align-items: center; gap: 6px; font-size: 14px; color: #10b981; text-decoration: none; margin-top: 24px; }
        .rv-back:hover { text-decoration: underline; }
        .rv-success-icon { width: 56px; height: 56px; background: #d1fae5; border-radius: 50%; display: flex; align-items: center; justify-content: center; margin-bottom: 20px; }
      `}</style>
      <div className="rv-page">
        <div className="rv-card">
          <Link href="/landing" className="rv-logo">
            <div className="rv-logo-mark">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
            </div>
            <span className="rv-logo-text">VolunteerFlow</span>
          </Link>

          {sent ? (
            <>
              <div className="rv-success-icon">
                <CheckCircle size={28} color="#10b981" />
              </div>
              <div className="rv-title">Verification email sent</div>
              <p className="rv-sub">If that email is registered and unverified, a new verification link is on its way. Check your inbox.</p>
            </>
          ) : (
            <>
              <div className="rv-title">Resend verification email</div>
              <p className="rv-sub">Enter your email address and we'll send you a new verification link.</p>
              <form onSubmit={handleSubmit}>
                <label className="rv-label" htmlFor="email">Email address</label>
                <input
                  id="email"
                  type="email"
                  className="rv-input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  required
                  autoFocus
                />
                {error && <div className="rv-error">{error}</div>}
                <button type="submit" className="rv-btn" disabled={loading}>
                  {loading ? 'Sending…' : 'Resend verification email'}
                </button>
              </form>
            </>
          )}

          <Link href="/landing" className="rv-back">
            <ArrowLeft size={14} />
            Back to sign in
          </Link>
        </div>
      </div>
    </>
  );
}
