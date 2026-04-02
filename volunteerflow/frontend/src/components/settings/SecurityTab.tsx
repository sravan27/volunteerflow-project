import { useState, useEffect } from 'react';
import {
  Eye, EyeOff, Shield, Check, AlertTriangle,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import Card from '@/components/Card';
import Button from '@/components/Button';
import { api } from '@/lib/api';
import {
  Field, SectionTitle, Toggle as _Toggle, SaveBanner as _SaveBanner,
  inputClass, selectClass,
} from '@/components/settings/_shared';

interface ActiveSession {
  id: string;
  device: string;
  ipAddress: string;
  createdAt: string;
  lastSeen: string;
  current: boolean;
}

function formatRelativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 2) return 'Active now';
  if (mins < 60) return `${mins} minutes ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hour${hrs === 1 ? '' : 's'} ago`;
  const days = Math.floor(hrs / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

export function SecurityTab() {
  const [pwSaved, setPwSaved] = useState(false);
  const [pwSaving, setPwSaving] = useState(false);
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [passwordForm, setPasswordForm] = useState({ current: '', next: '', confirm: '' });
  const [passwordError, setPasswordError] = useState('');

  const [twoFactor, setTwoFactor] = useState(false);
  const [tfaPhase, setTfaPhase] = useState<'idle' | 'setup' | 'disable'>('idle');
  const [tfaData, setTfaData] = useState<{ secret: string; otpauth: string } | null>(null);
  const [tfaCode, setTfaCode] = useState('');
  const [tfaPassword, setTfaPassword] = useState('');
  const [tfaError, setTfaError] = useState('');
  const [tfaLoading, setTfaLoading] = useState(false);

  const [sessionTimeout, setSessionTimeout] = useState('8');
  const [timeoutSaved, setTimeoutSaved] = useState(false);
  const [timeoutSaving, setTimeoutSaving] = useState(false);

  const [sessions, setSessions] = useState<ActiveSession[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  useEffect(() => {
    api.get<{ twoFactorEnabled: boolean; sessionTimeout: string }>('/auth/security-settings').then((d) => {
      setTwoFactor(d.twoFactorEnabled);
      setSessionTimeout(d.sessionTimeout);
    }).catch(() => {});

    api.get<ActiveSession[]>('/auth/sessions').then((d) => {
      setSessions(d);
    }).catch(() => {}).finally(() => setSessionsLoading(false));
  }, []);

  const pwStrength = (p: string) => {
    if (!p) return null;
    const score = [p.length >= 8, /[A-Z]/.test(p), /[0-9]/.test(p), /[^A-Za-z0-9]/.test(p)].filter(Boolean).length;
    if (score <= 1) return { label: 'Weak', color: 'bg-danger-500', width: '25%' };
    if (score === 2) return { label: 'Fair', color: 'bg-warning-500', width: '50%' };
    if (score === 3) return { label: 'Good', color: 'bg-primary-500', width: '75%' };
    return { label: 'Strong', color: 'bg-success-500', width: '100%' };
  };

  const strength = pwStrength(passwordForm.next);

  const startTfaSetup = async () => {
    setTfaError('');
    setTfaLoading(true);
    try {
      const d = await api.post<{ secret: string; otpauth: string }>('/auth/2fa/setup', {});
      setTfaData(d);
      setTfaCode('');
      setTfaPhase('setup');
    } catch (err: unknown) {
      setTfaError((err as { message?: string })?.message ?? 'Failed to start setup');
    } finally {
      setTfaLoading(false);
    }
  };

  const verifyTfa = async () => {
    if (!tfaData || tfaCode.replace(/\s/g, '').length < 6) return;
    setTfaError('');
    setTfaLoading(true);
    try {
      await api.post('/auth/2fa/verify', { secret: tfaData.secret, token: tfaCode });
      setTwoFactor(true);
      setTfaPhase('idle');
      setTfaData(null);
      setTfaCode('');
    } catch (err: unknown) {
      setTfaError((err as { message?: string })?.message ?? 'Verification failed');
    } finally {
      setTfaLoading(false);
    }
  };

  const disableTfa = async () => {
    if (!tfaPassword) return;
    setTfaError('');
    setTfaLoading(true);
    try {
      await api.delete('/auth/2fa', { body: { password: tfaPassword } });
      setTwoFactor(false);
      setTfaPhase('idle');
      setTfaPassword('');
    } catch (err: unknown) {
      setTfaError((err as { message?: string })?.message ?? 'Failed to disable 2FA');
    } finally {
      setTfaLoading(false);
    }
  };

  const cancelTfa = () => {
    setTfaPhase('idle');
    setTfaData(null);
    setTfaCode('');
    setTfaPassword('');
    setTfaError('');
  };

  const saveTimeout = async () => {
    setTimeoutSaving(true);
    try {
      await api.put('/auth/security-settings', { sessionTimeout });
      setTimeoutSaved(true);
      setTimeout(() => setTimeoutSaved(false), 3000);
    } catch {
      // silent
    } finally {
      setTimeoutSaving(false);
    }
  };

  const revokeSession = async (id: string) => {
    setRevokingId(id);
    try {
      await api.delete(`/auth/sessions/${id}`);
      setSessions((prev) => prev.filter((s) => s.id !== id));
    } catch {
      // silent — leave session in list
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <Card className="p-6">
        <SectionTitle title="Change Password" subtitle="Use a strong, unique password for your account" />
        <div className="space-y-4 max-w-md">
          {([
            ['current', 'Current Password', showCurrent, setShowCurrent],
            ['next', 'New Password', showNew, setShowNew],
            ['confirm', 'Confirm New Password', showConfirm, setShowConfirm],
          ] as const).map(([key, label, show, setShow]) => (
            <Field key={key} label={label}>
              <div className="relative">
                <input
                  type={show ? 'text' : 'password'}
                  value={passwordForm[key]}
                  onChange={(e) => setPasswordForm((f) => ({ ...f, [key]: e.target.value }))}
                  placeholder="••••••••"
                  className={inputClass + ' !pr-10'}
                />
                <button type="button" onClick={() => setShow(!show)} className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300">
                  {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {key === 'next' && passwordForm.next && strength && (
                <div className="mt-2">
                  <div className="h-1.5 bg-neutral-200 dark:bg-neutral-700 rounded-full overflow-hidden">
                    <div className={`h-full rounded-full transition-all ${strength.color}`} style={{ width: strength.width }} />
                  </div>
                  <p className="text-xs mt-1 text-neutral-500 dark:text-neutral-400">Strength: <span className="font-semibold">{strength.label}</span></p>
                </div>
              )}
            </Field>
          ))}
          {passwordError && (
            <p role="alert" className="flex items-center gap-2 text-sm text-danger-600 dark:text-danger-400 bg-danger-50 dark:bg-danger-900/20 border border-danger-200 dark:border-danger-800 rounded-lg px-3 py-2">
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              {passwordError}
            </p>
          )}
          <Button
            disabled={pwSaving}
            onClick={async () => {
              if (!passwordForm.current) { setPasswordError('Please enter your current password.'); return; }
              if (passwordForm.next.length < 8) { setPasswordError('New password must be at least 8 characters.'); return; }
              if (passwordForm.next !== passwordForm.confirm) { setPasswordError('New passwords do not match.'); return; }
              setPasswordError('');
              setPwSaving(true);
              try {
                await api.put('/auth/password', { currentPassword: passwordForm.current, newPassword: passwordForm.next });
                setPwSaved(true);
                setPasswordForm({ current: '', next: '', confirm: '' });
                setTimeout(() => setPwSaved(false), 3000);
              } catch (err: unknown) {
                const msg = (err as { message?: string })?.message;
                setPasswordError(msg === 'Current password is incorrect' ? 'Current password is incorrect.' : 'Failed to update password. Please try again.');
              } finally {
                setPwSaving(false);
              }
            }}
          >
            {pwSaving ? (
              <><span className="w-4 h-4 mr-2 border-2 border-white border-t-transparent rounded-full animate-spin inline-block" />Updating…</>
            ) : pwSaved ? (
              <><Check className="w-4 h-4 mr-2" />Updated!</>
            ) : 'Update Password'}
          </Button>
        </div>
      </Card>

      <Card className="p-6">
        <SectionTitle title="Two-Factor Authentication" subtitle="Add an extra layer of security to your account" />
        {/* Status row */}
        <div className="flex items-center justify-between p-4 bg-neutral-50 dark:bg-neutral-800/50 rounded-lg border border-neutral-200 dark:border-neutral-700">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${twoFactor ? 'bg-success-100 dark:bg-success-900/30' : 'bg-neutral-100 dark:bg-neutral-700'}`}>
              <Shield className={`w-5 h-5 ${twoFactor ? 'text-success-600 dark:text-success-400' : 'text-neutral-500 dark:text-neutral-400'}`} />
            </div>
            <div>
              <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">Authenticator App</p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                {twoFactor ? 'Enabled — using an authenticator app' : 'Not configured'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {twoFactor && <span className="text-xs font-semibold text-success-600 dark:text-success-400 bg-success-100 dark:bg-success-900/30 px-2 py-1 rounded-full">Enabled</span>}
            {tfaPhase === 'idle' && (
              <Button
                size="sm"
                variant={twoFactor ? 'outline' : 'primary'}
                disabled={tfaLoading}
                onClick={twoFactor ? () => { setTfaPhase('disable'); setTfaError(''); } : startTfaSetup}
              >
                {tfaLoading
                  ? <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin inline-block" />
                  : twoFactor ? 'Disable' : 'Set up'}
              </Button>
            )}
          </div>
        </div>

        {/* Error in idle phase (e.g. API call failed before QR shown) */}
        {tfaPhase === 'idle' && tfaError && (
          <p role="alert" className="mt-3 flex items-center gap-2 text-sm text-danger-600 dark:text-danger-400 bg-danger-50 dark:bg-danger-900/20 border border-danger-200 dark:border-danger-800 rounded-lg px-3 py-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />{tfaError}
          </p>
        )}

        {/* Setup phase — QR code + verification */}
        {tfaPhase === 'setup' && tfaData && (
          <div className="mt-4 p-5 border border-primary-200 dark:border-primary-800 rounded-lg bg-primary-50/40 dark:bg-primary-900/10 space-y-4">
            <div>
              <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">Scan with your authenticator app</p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">Use Google Authenticator, Authy, or any TOTP-compatible app.</p>
            </div>
            <div className="flex flex-col sm:flex-row gap-6 items-start">
              <div className="p-3 bg-white rounded-xl border border-neutral-200 dark:border-neutral-600 shrink-0 shadow-sm">
                <QRCodeSVG value={tfaData.otpauth} size={160} level="M" />
              </div>
              <div className="space-y-4 flex-1">
                <div>
                  <p className="text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">Can&apos;t scan? Enter this key manually:</p>
                  <code className="text-xs font-mono bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 px-3 py-2 rounded-lg block break-all text-neutral-700 dark:text-neutral-300 select-all leading-relaxed">
                    {tfaData.secret.match(/.{1,4}/g)?.join(' ') ?? tfaData.secret}
                  </code>
                </div>
                <Field label="Enter the 6-digit code from your app">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={7}
                    placeholder="000 000"
                    value={tfaCode}
                    onChange={(e) => setTfaCode(e.target.value.replace(/[^0-9\s]/g, ''))}
                    onKeyDown={(e) => e.key === 'Enter' && verifyTfa()}
                    className={`${inputClass} tracking-[0.35em] text-center font-mono max-w-[10rem]`}
                    autoFocus
                  />
                </Field>
              </div>
            </div>
            {tfaError && (
              <p role="alert" className="flex items-center gap-2 text-sm text-danger-600 dark:text-danger-400 bg-danger-50 dark:bg-danger-900/20 border border-danger-200 dark:border-danger-800 rounded-lg px-3 py-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />{tfaError}
              </p>
            )}
            <div className="flex gap-3">
              <Button disabled={tfaLoading || tfaCode.replace(/\s/g, '').length < 6} onClick={verifyTfa}>
                {tfaLoading ? <><span className="w-4 h-4 mr-2 border-2 border-white border-t-transparent rounded-full animate-spin inline-block" />Verifying…</> : 'Verify & Enable'}
              </Button>
              <Button variant="outline" onClick={cancelTfa} disabled={tfaLoading}>Cancel</Button>
            </div>
          </div>
        )}

        {/* Disable phase — password confirmation */}
        {tfaPhase === 'disable' && (
          <div className="mt-4 p-5 border border-danger-200 dark:border-danger-800 rounded-lg bg-danger-50/40 dark:bg-danger-900/10 space-y-4">
            <div>
              <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">Confirm your password to disable 2FA</p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">Your account will no longer require a second factor when signing in.</p>
            </div>
            <div className="max-w-xs">
              <Field label="Current password">
                <input
                  type="password"
                  placeholder="••••••••"
                  value={tfaPassword}
                  onChange={(e) => setTfaPassword(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && disableTfa()}
                  className={inputClass}
                  autoFocus
                />
              </Field>
            </div>
            {tfaError && (
              <p role="alert" className="flex items-center gap-2 text-sm text-danger-600 dark:text-danger-400 bg-danger-50 dark:bg-danger-900/20 border border-danger-200 dark:border-danger-800 rounded-lg px-3 py-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />{tfaError}
              </p>
            )}
            <div className="flex gap-3">
              <Button variant="danger" disabled={tfaLoading || !tfaPassword} onClick={disableTfa}>
                {tfaLoading ? <><span className="w-4 h-4 mr-2 border-2 border-white border-t-transparent rounded-full animate-spin inline-block" />Disabling…</> : 'Disable 2FA'}
              </Button>
              <Button variant="outline" onClick={cancelTfa} disabled={tfaLoading}>Cancel</Button>
            </div>
          </div>
        )}
      </Card>

      <Card className="p-6">
        <SectionTitle title="Active Sessions" subtitle="Devices currently signed in to your account" />
        <div className="space-y-3 mb-5">
          {sessionsLoading ? (
            <div className="py-6 flex justify-center">
              <span className="w-5 h-5 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : sessions.length === 0 ? (
            <p className="text-sm text-neutral-500 dark:text-neutral-400 py-4 text-center">No active sessions found.</p>
          ) : sessions.map((s) => (
            <div key={s.id} className="flex items-center justify-between p-4 border border-neutral-200 dark:border-neutral-700 rounded-lg">
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">{s.device}</p>
                  {s.current && <span className="text-[10px] font-bold text-primary-600 dark:text-primary-400 bg-primary-50 dark:bg-primary-900/30 px-2 py-0.5 rounded-full">This device</span>}
                </div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  {s.ipAddress ? `${s.ipAddress} · ` : ''}{formatRelativeTime(s.lastSeen)}
                </p>
              </div>
              {!s.current && (
                <Button size="sm" variant="outline" disabled={revokingId === s.id} onClick={() => revokeSession(s.id)}>
                  {revokingId === s.id ? <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin inline-block" /> : 'Revoke'}
                </Button>
              )}
            </div>
          ))}
        </div>

        <div className="flex items-end gap-3">
          <div className="flex-1 max-w-xs">
            <Field label="Auto-logout after inactivity">
              <select value={sessionTimeout} onChange={(e) => setSessionTimeout(e.target.value)} className={selectClass}>
                <option value="1">1 hour</option>
                <option value="4">4 hours</option>
                <option value="8">8 hours</option>
                <option value="24">24 hours</option>
                <option value="never">Never</option>
              </select>
            </Field>
          </div>
          <Button size="sm" disabled={timeoutSaving} onClick={saveTimeout} className="mb-0.5">
            {timeoutSaving ? (
              <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin inline-block" />
            ) : timeoutSaved ? (
              <><Check className="w-4 h-4 mr-1.5" />Saved</>
            ) : 'Save'}
          </Button>
        </div>
      </Card>
    </div>
  );
}
