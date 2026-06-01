import { useState, FormEvent, useEffect, useRef } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { Eye, EyeOff, ArrowRight, Camera } from 'lucide-react';
import { api, ApiError } from '@/lib/api';

async function resizeToDataUrl(file: File, size = 256): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const scale = Math.max(size / bitmap.width, size / bitmap.height);
  const w = bitmap.width * scale, h = bitmap.height * scale;
  ctx.drawImage(bitmap, (size - w) / 2, (size - h) / 2, w, h);
  return canvas.toDataURL('image/jpeg', 0.85);
}

export default function Welcome() {
  const router = useRouter();
  const [step, setStep]         = useState<1 | 2>(1);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm]   = useState('');
  const [showPw, setShowPw]     = useState(false);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone]       = useState('');
  const [avatar, setAvatar]     = useState('');
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState('');
  const [tokenMissing, setTokenMissing] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (router.isReady && !router.query.token) setTokenMissing(true);
  }, [router.isReady, router.query.token]);

  function nextFromPassword(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (password.length < 8) { setError('Password must be at least 8 characters.'); return; }
    if (password !== confirm) { setError('Passwords do not match.'); return; }
    setStep(2);
  }

  async function onPickPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try { setAvatar(await resizeToDataUrl(file)); }
    catch { setError('Could not read that image. Try another.'); }
  }

  async function submitProfile(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!fullName.trim()) { setError('Please enter your full name.'); return; }
    if (!phone.trim())    { setError('Please enter your phone number.'); return; }
    if (!avatar)          { setError('Please add a profile photo.'); return; }
    setLoading(true);
    try {
      const res = await api.post<{ user: { email: string; fullName: string; orgName: string; onboardingCompleted: boolean } }>(
        '/auth/accept-invite',
        { token: router.query.token, password, fullName: fullName.trim(), phone: phone.trim(), avatar },
      );
      sessionStorage.setItem('vf_user', JSON.stringify({
        email: res.user.email,
        name: res.user.fullName,
        orgName: res.user.orgName,
        onboardingCompleted: true,
      }));
      router.replace('/');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
      setLoading(false);
    }
  }

  return (
    <>
      <Head><title>Welcome — VolunteerFlow</title></Head>
      <style>{`
        .wz-page { font-family: var(--font-dm-sans), sans-serif; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #f8fafc; padding: 24px; }
        .wz-card { background: white; border-radius: 16px; box-shadow: 0 4px 24px rgba(0,0,0,0.08); padding: 48px 40px; max-width: 420px; width: 100%; }
        .wz-title { font-size: 22px; font-weight: 600; color: #0f172a; margin-bottom: 8px; }
        .wz-sub   { font-size: 14px; color: #64748b; margin-bottom: 28px; }
        .wz-label { display: block; font-size: 13px; font-weight: 500; color: #374151; margin-bottom: 6px; }
        .wz-field { position: relative; margin-bottom: 16px; }
        .wz-input { width: 100%; border: 1.5px solid #e2e8f0; border-radius: 8px; padding: 11px 44px 11px 14px; font-size: 14px; outline: none; box-sizing: border-box; font-family: inherit; }
        .wz-input:focus { border-color: #10b981; box-shadow: 0 0 0 3px rgba(16,185,129,0.12); }
        .wz-eye { position: absolute; right: 12px; top: 50%; transform: translateY(-50%); background: none; border: none; cursor: pointer; color: #94a3b8; padding: 0; }
        .wz-btn { width: 100%; background: #10b981; color: white; border: none; border-radius: 8px; padding: 12px; font-size: 15px; font-weight: 500; cursor: pointer; margin-top: 4px; font-family: inherit; display: flex; align-items: center; justify-content: center; gap: 8px; }
        .wz-btn:hover:not(:disabled) { background: #059669; }
        .wz-btn:disabled { opacity: 0.6; cursor: not-allowed; }
        .wz-error { font-size: 13px; color: #ef4444; background: #fef2f2; border: 1px solid #fecaca; border-radius: 6px; padding: 10px 12px; margin-bottom: 12px; }
        .wz-photo { display: flex; flex-direction: column; align-items: center; gap: 10px; margin-bottom: 20px; }
        .wz-avatar { width: 96px; height: 96px; border-radius: 50%; object-fit: cover; border: 2px solid #e2e8f0; background: #f1f5f9; display: flex; align-items: center; justify-content: center; color: #94a3b8; cursor: pointer; }
        .wz-photo-btn { font-size: 13px; color: #10b981; background: none; border: none; cursor: pointer; font-weight: 500; }
      `}</style>
      <div className="wz-page">
        <div className="wz-card">
          {tokenMissing ? (
            <>
              <div className="wz-title">Invalid invitation link</div>
              <p className="wz-sub">This setup link is missing or invalid. Ask your admin to resend the invitation.</p>
              <Link href="/" style={{ color: '#10b981', fontSize: 14 }}>Go to sign in →</Link>
            </>
          ) : step === 1 ? (
            <>
              <div className="wz-title">Set your password</div>
              <p className="wz-sub">Welcome aboard! First, choose a password for your account.</p>
              {error && <div className="wz-error">{error}</div>}
              <form onSubmit={nextFromPassword}>
                <label className="wz-label" htmlFor="pw">Password</label>
                <div className="wz-field">
                  <input id="pw" type={showPw ? 'text' : 'password'} className="wz-input" value={password}
                    onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" required autoFocus />
                  <button type="button" className="wz-eye" onClick={() => setShowPw(!showPw)} tabIndex={-1} aria-label="Toggle password">
                    {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                <label className="wz-label" htmlFor="cf">Confirm password</label>
                <div className="wz-field">
                  <input id="cf" type={showPw ? 'text' : 'password'} className="wz-input" value={confirm}
                    onChange={(e) => setConfirm(e.target.value)} placeholder="Repeat your password" required />
                </div>
                <button type="submit" className="wz-btn">Continue <ArrowRight size={16} /></button>
              </form>
            </>
          ) : (
            <>
              <div className="wz-title">Complete your profile</div>
              <p className="wz-sub">Add your details so your team knows who you are.</p>
              {error && <div className="wz-error">{error}</div>}
              <form onSubmit={submitProfile}>
                <div className="wz-photo">
                  {avatar
                    ? <img src={avatar} className="wz-avatar" alt="Profile" onClick={() => fileRef.current?.click()} />
                    : <div className="wz-avatar" onClick={() => fileRef.current?.click()}><Camera size={28} /></div>}
                  <button type="button" className="wz-photo-btn" onClick={() => fileRef.current?.click()}>
                    {avatar ? 'Change photo' : 'Add a photo'}
                  </button>
                  <input ref={fileRef} type="file" accept="image/*" hidden onChange={onPickPhoto} />
                </div>
                <label className="wz-label" htmlFor="nm">Full name</label>
                <div className="wz-field">
                  <input id="nm" className="wz-input" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Jane Doe" required />
                </div>
                <label className="wz-label" htmlFor="ph">Phone</label>
                <div className="wz-field">
                  <input id="ph" type="tel" className="wz-input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(555) 123-4567" required />
                </div>
                <button type="submit" className="wz-btn" disabled={loading}>
                  {loading ? 'Finishing…' : 'Finish & sign in'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </>
  );
}
