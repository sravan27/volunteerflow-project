import { useState, FormEvent } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { Mail, ArrowLeft, CheckCircle } from 'lucide-react';
import { api, ApiError } from '@/lib/api';

export default function ForgotPassword() {
  const [email, setEmail]     = useState('');
  const [sent, setSent]       = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api.post('/auth/forgot-password', { email: email.trim() });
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
        <title>Forgot Password — VolunteerFlow</title>
      </Head>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600&display=swap');
        .fp-page { font-family: 'DM Sans', sans-serif; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #f8fafc; padding: 24px; }
        .fp-card { background: white; border-radius: 16px; box-shadow: 0 4px 24px rgba(0,0,0,0.08); padding: 48px 40px; max-width: 420px; width: 100%; }
        .fp-logo { display: flex; align-items: center; gap: 10px; text-decoration: none; margin-bottom: 36px; }
        .fp-logo-mark { width: 32px; height: 32px; background: linear-gradient(135deg,#10b981,#059669); border-radius: 8px; display: flex; align-items: center; justify-content: center; }
        .fp-logo-text { font-size: 16px; font-weight: 600; color: #0f172a; }
        .fp-title { font-size: 22px; font-weight: 600; color: #0f172a; margin-bottom: 8px; }
        .fp-sub   { font-size: 14px; color: #64748b; margin-bottom: 28px; line-height: 1.5; }
        .fp-label { display: block; font-size: 13px; font-weight: 500; color: #374151; margin-bottom: 6px; }
        .fp-input { width: 100%; border: 1.5px solid #e2e8f0; border-radius: 8px; padding: 11px 14px; font-size: 14px; outline: none; box-sizing: border-box; font-family: inherit; }
        .fp-input:focus { border-color: #10b981; box-shadow: 0 0 0 3px rgba(16,185,129,0.12); }
        .fp-btn { width: 100%; background: #10b981; color: white; border: none; border-radius: 8px; padding: 12px; font-size: 15px; font-weight: 500; cursor: pointer; margin-top: 20px; font-family: inherit; }
        .fp-btn:hover:not(:disabled) { background: #059669; }
        .fp-btn:disabled { opacity: 0.6; cursor: not-allowed; }
        .fp-error { font-size: 13px; color: #ef4444; background: #fef2f2; border: 1px solid #fecaca; border-radius: 6px; padding: 10px 12px; margin-top: 16px; }
        .fp-back { display: flex; align-items: center; gap: 6px; font-size: 14px; color: #10b981; text-decoration: none; margin-top: 24px; }
        .fp-back:hover { text-decoration: underline; }
        .fp-success-icon { width: 56px; height: 56px; background: #d1fae5; border-radius: 50%; display: flex; align-items: center; justify-content: center; margin-bottom: 20px; }
      `}</style>
      <div className="fp-page">
        <div className="fp-card">
          <Link href="/landing" className="fp-logo">
            <div className="fp-logo-mark">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
            </div>
            <span className="fp-logo-text">VolunteerFlow</span>
          </Link>

          {sent ? (
            <>
              <div className="fp-success-icon">
                <CheckCircle size={28} color="#10b981" />
              </div>
              <div className="fp-title">Check your inbox</div>
              <p className="fp-sub">
                If an account exists for <strong>{email}</strong>, we've sent a password reset link. Check your email and follow the instructions.
              </p>
              <p style={{ fontSize: 13, color: '#94a3b8' }}>Didn't receive it? Check your spam folder or try again.</p>
            </>
          ) : (
            <>
              <div className="fp-title">Reset your password</div>
              <p className="fp-sub">Enter your email address and we'll send you a link to reset your password.</p>
              <form onSubmit={handleSubmit}>
                <label className="fp-label" htmlFor="email">Email address</label>
                <input
                  id="email"
                  type="email"
                  className="fp-input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  required
                  autoFocus
                />
                {error && <div className="fp-error">{error}</div>}
                <button type="submit" className="fp-btn" disabled={loading}>
                  {loading ? 'Sending…' : 'Send reset link'}
                </button>
              </form>
            </>
          )}

          <Link href="/landing" className="fp-back">
            <ArrowLeft size={14} />
            Back to sign in
          </Link>
        </div>
      </div>
    </>
  );
}
