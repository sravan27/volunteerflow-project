import { useState, FormEvent, useEffect } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { Eye, EyeOff, ArrowLeft, CheckCircle } from 'lucide-react';
import { api, ApiError } from '@/lib/api';

export default function ResetPassword() {
  const router = useRouter();
  const [password, setPassword]         = useState('');
  const [confirm, setConfirm]           = useState('');
  const [showPw, setShowPw]             = useState(false);
  const [success, setSuccess]           = useState(false);
  const [loading, setLoading]           = useState(false);
  const [error, setError]               = useState('');
  const [tokenMissing, setTokenMissing] = useState(false);

  useEffect(() => {
    if (router.isReady && !router.query.token) {
      setTokenMissing(true);
    }
  }, [router.isReady, router.query.token]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      await api.post('/auth/reset-password', { token: router.query.token, password });
      setSuccess(true);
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
        <title>Reset Password — VolunteerFlow</title>
      </Head>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600&display=swap');
        .rp-page { font-family: 'DM Sans', sans-serif; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #f8fafc; padding: 24px; }
        .rp-card { background: white; border-radius: 16px; box-shadow: 0 4px 24px rgba(0,0,0,0.08); padding: 48px 40px; max-width: 420px; width: 100%; }
        .rp-logo { display: flex; align-items: center; gap: 10px; text-decoration: none; margin-bottom: 36px; }
        .rp-logo-mark { width: 32px; height: 32px; background: linear-gradient(135deg,#10b981,#059669); border-radius: 8px; display: flex; align-items: center; justify-content: center; }
        .rp-logo-text { font-size: 16px; font-weight: 600; color: #0f172a; }
        .rp-title { font-size: 22px; font-weight: 600; color: #0f172a; margin-bottom: 8px; }
        .rp-sub   { font-size: 14px; color: #64748b; margin-bottom: 28px; }
        .rp-label { display: block; font-size: 13px; font-weight: 500; color: #374151; margin-bottom: 6px; }
        .rp-field { position: relative; margin-bottom: 16px; }
        .rp-input { width: 100%; border: 1.5px solid #e2e8f0; border-radius: 8px; padding: 11px 44px 11px 14px; font-size: 14px; outline: none; box-sizing: border-box; font-family: inherit; }
        .rp-input:focus { border-color: #10b981; box-shadow: 0 0 0 3px rgba(16,185,129,0.12); }
        .rp-eye { position: absolute; right: 12px; top: 50%; transform: translateY(-50%); background: none; border: none; cursor: pointer; color: #94a3b8; padding: 0; }
        .rp-btn { width: 100%; background: #10b981; color: white; border: none; border-radius: 8px; padding: 12px; font-size: 15px; font-weight: 500; cursor: pointer; margin-top: 4px; font-family: inherit; }
        .rp-btn:hover:not(:disabled) { background: #059669; }
        .rp-btn:disabled { opacity: 0.6; cursor: not-allowed; }
        .rp-error { font-size: 13px; color: #ef4444; background: #fef2f2; border: 1px solid #fecaca; border-radius: 6px; padding: 10px 12px; margin-top: 4px; margin-bottom: 12px; }
        .rp-back { display: flex; align-items: center; gap: 6px; font-size: 14px; color: #10b981; text-decoration: none; margin-top: 24px; }
        .rp-back:hover { text-decoration: underline; }
        .rp-success-icon { width: 56px; height: 56px; background: #d1fae5; border-radius: 50%; display: flex; align-items: center; justify-content: center; margin-bottom: 20px; }
        .rp-hint { font-size: 12px; color: #94a3b8; margin-top: 4px; }
      `}</style>
      <div className="rp-page">
        <div className="rp-card">
          <Link href="/landing" className="rp-logo">
            <div className="rp-logo-mark">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
            </div>
            <span className="rp-logo-text">VolunteerFlow</span>
          </Link>

          {tokenMissing ? (
            <>
              <div className="rp-title">Invalid reset link</div>
              <p className="rp-sub">This password reset link is missing or invalid. Please request a new one.</p>
              <Link href="/forgot-password" style={{ color: '#10b981', fontSize: 14 }}>Request a new reset link →</Link>
            </>
          ) : success ? (
            <>
              <div className="rp-success-icon">
                <CheckCircle size={28} color="#10b981" />
              </div>
              <div className="rp-title">Password updated!</div>
              <p className="rp-sub">Your password has been changed successfully. You can now sign in with your new password.</p>
              <Link href="/landing" className="rp-btn" style={{ display: 'block', textAlign: 'center', textDecoration: 'none' }}>
                Go to sign in
              </Link>
            </>
          ) : (
            <>
              <div className="rp-title">Set new password</div>
              <p className="rp-sub">Choose a strong password for your account.</p>
              {error && <div className="rp-error">{error}</div>}
              <form onSubmit={handleSubmit}>
                <div>
                  <label className="rp-label" htmlFor="password">New password</label>
                  <div className="rp-field">
                    <input
                      id="password"
                      type={showPw ? 'text' : 'password'}
                      className="rp-input"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="At least 8 characters"
                      required
                      autoFocus
                    />
                    <button type="button" className="rp-eye" onClick={() => setShowPw(!showPw)} tabIndex={-1} aria-label={showPw ? 'Hide password' : 'Show password'}>
                      {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                  <p className="rp-hint">Minimum 8 characters</p>
                </div>
                <div>
                  <label className="rp-label" htmlFor="confirm">Confirm new password</label>
                  <div className="rp-field">
                    <input
                      id="confirm"
                      type={showPw ? 'text' : 'password'}
                      className="rp-input"
                      value={confirm}
                      onChange={(e) => setConfirm(e.target.value)}
                      placeholder="Repeat your new password"
                      required
                    />
                  </div>
                </div>
                <button type="submit" className="rp-btn" disabled={loading}>
                  {loading ? 'Updating…' : 'Update password'}
                </button>
              </form>
            </>
          )}

          <Link href="/landing" className="rp-back">
            <ArrowLeft size={14} />
            Back to sign in
          </Link>
        </div>
      </div>
    </>
  );
}
