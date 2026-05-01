import { useState, useEffect } from 'react';
import { api } from '@/lib/api';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  Eye, EyeOff, Check, ArrowRight, Shield,
  Users, Clock, Zap, Star, ChevronRight,
  Building2, FileText, Mail, Lock, X,
} from 'lucide-react';
import { PLANS as PRICING_PLANS, getYearlySavings } from '@/lib/pricing.config';

const styles = `

  .signup-page { font-family: var(--font-dm-sans), sans-serif; }
  .sp-display { font-family: var(--font-playfair), serif; }

  .signup-shell {
    height: 100vh;
    display: grid;
    grid-template-columns: 1fr 1fr;
    overflow: hidden;
  }

  /* Left panel */
  .signup-left {
    background: #0a0f1e;
    display: flex; flex-direction: column;
    padding: 40px 56px;
    position: sticky; top: 0; height: 100vh; overflow: hidden;
  }
  .signup-left-mesh {
    position: absolute; inset: 0; pointer-events: none;
    background:
      radial-gradient(ellipse at 10% 30%, rgba(16,185,129,0.12) 0%, transparent 55%),
      radial-gradient(ellipse at 90% 70%, rgba(245,158,11,0.07) 0%, transparent 45%);
  }
  .signup-left-grid {
    position: absolute; inset: 0; pointer-events: none;
    background-image: linear-gradient(rgba(255,255,255,0.02) 1px, transparent 1px),
                      linear-gradient(90deg, rgba(255,255,255,0.02) 1px, transparent 1px);
    background-size: 48px 48px;
  }
  .sp-logo { display: flex; align-items: center; gap: 10px; text-decoration: none; margin-bottom: 56px; position: relative; z-index: 1; }
  .sp-logo-mark {
    width: 36px; height: 36px;
    background: linear-gradient(135deg, #10b981, #059669);
    border-radius: 10px; display: flex; align-items: center; justify-content: center;
    box-shadow: 0 4px 12px rgba(16,185,129,0.3);
  }
  .sp-logo-text { font-family: var(--font-playfair), serif; font-size: 18px; font-weight: 600; color: white; }

  .sp-left-headline {
    font-family: var(--font-playfair), serif;
    font-size: 38px; font-weight: 600; color: white;
    line-height: 1.15; letter-spacing: -0.8px;
    margin-bottom: 16px;
    position: relative; z-index: 1;
  }
  .sp-left-headline em { color: #10b981; font-style: italic; }
  .sp-left-sub {
    font-size: 15px; color: rgba(255,255,255,0.5);
    line-height: 1.7; margin-bottom: 48px;
    position: relative; z-index: 1;
  }

  .sp-value-list { position: relative; z-index: 1; margin-bottom: 48px; }
  .sp-value-item {
    display: flex; align-items: flex-start; gap: 14px;
    padding: 18px 0;
    border-bottom: 1px solid rgba(255,255,255,0.06);
  }
  .sp-value-item:last-child { border: none; }
  .sp-value-icon {
    width: 38px; height: 38px; border-radius: 10px;
    display: flex; align-items: center; justify-content: center;
    flex-shrink: 0;
  }
  .sp-value-title { font-size: 14px; font-weight: 700; color: white; margin-bottom: 3px; }
  .sp-value-desc { font-size: 13px; color: rgba(255,255,255,0.45); line-height: 1.5; }

  .sp-testimonial {
    position: relative; z-index: 1;
    background: rgba(255,255,255,0.05);
    border: 1px solid rgba(255,255,255,0.08);
    border-radius: 16px; padding: 24px;
    margin-top: auto;
  }
  .sp-testimonial-quote { font-size: 14px; color: rgba(255,255,255,0.7); line-height: 1.65; font-style: italic; margin-bottom: 16px; }
  .sp-testimonial-author { font-size: 13px; font-weight: 700; color: white; }
  .sp-testimonial-role { font-size: 12px; color: rgba(255,255,255,0.4); margin-top: 2px; }

  /* Right panel */
  .signup-right {
    background: #0a0f1e;
    display: flex; align-items: center; justify-content: center;
    padding: 40px; height: 100vh; overflow-y: auto;
  }
  .signup-form-wrap { width: 100%; max-width: 440px; }

  .sp-form-header { margin-bottom: 36px; }
  .sp-form-title { font-family: var(--font-playfair), serif; font-size: 32px; font-weight: 600; color: white; letter-spacing: -0.5px; margin-bottom: 8px; }
  .sp-form-sub { font-size: 15px; color: rgba(255,255,255,0.55); line-height: 1.55; }

  /* Trial badge */
  .trial-badge {
    display: flex; align-items: center; gap: 10px;
    background: rgba(16,185,129,0.08); border: 1px solid rgba(16,185,129,0.2);
    border-radius: 10px; padding: 12px 16px;
    margin-bottom: 28px;
  }
  .trial-badge-text { font-size: 13.5px; font-weight: 600; color: #34d399; }
  .trial-badge-sub { font-size: 12px; color: rgba(52,211,153,0.7); margin-top: 1px; }

  /* Form */
  .sp-field { margin-bottom: 16px; }
  .sp-label { display: block; font-size: 13px; font-weight: 600; color: rgba(255,255,255,0.7); margin-bottom: 6px; }
  .sp-input-wrap { position: relative; }
  .sp-input {
    width: 100%; padding: 12px 16px;
    border: 1.5px solid rgba(255,255,255,0.1); border-radius: 10px;
    font-size: 14.5px; font-family: var(--font-dm-sans), sans-serif;
    color: white; background: rgba(255,255,255,0.05);
    outline: none; transition: border-color 0.18s, box-shadow 0.18s;
    appearance: none;
  }
  .sp-input::placeholder { color: rgba(255,255,255,0.25); }
  .sp-input:focus { border-color: #10b981; box-shadow: 0 0 0 3px rgba(16,185,129,0.1); }
  .sp-input.error { border-color: #ef4444; box-shadow: 0 0 0 3px rgba(239,68,68,0.1); }
  .sp-input-btn {
    position: absolute; right: 12px; top: 50%; transform: translateY(-50%);
    background: none; border: none; cursor: pointer;
    color: rgba(255,255,255,0.35); display: flex; align-items: center;
  }
  .sp-input-btn:hover { color: rgba(255,255,255,0.7); }
  .sp-field-error { color: #ef4444; font-size: 12px; font-weight: 500; margin-top: 5px; }

  .sp-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }

  /* Plan selector */
  .plan-selector { margin-bottom: 20px; }
  .plan-opt {
    display: flex; align-items: center; gap: 12px;
    padding: 14px 16px; border: 1.5px solid rgba(255,255,255,0.1);
    border-radius: 10px; cursor: pointer; margin-bottom: 8px;
    transition: all 0.18s; background: rgba(255,255,255,0.04);
    text-align: left; width: 100%; font-family: var(--font-dm-sans), sans-serif;
  }
  .plan-opt.selected { border-color: #10b981; background: rgba(16,185,129,0.06); }
  .plan-opt-radio { width: 18px; height: 18px; border-radius: 50%; border: 2px solid rgba(255,255,255,0.2); display: flex; align-items: center; justify-content: center; flex-shrink: 0; transition: all 0.18s; }
  .plan-opt.selected .plan-opt-radio { border-color: #10b981; background: #10b981; }
  .plan-opt-name { font-size: 14px; font-weight: 700; color: white; }
  .plan-opt-desc { font-size: 12px; color: rgba(255,255,255,0.4); }
  .plan-opt-price { margin-left: auto; font-size: 14px; font-weight: 700; color: white; }
  .plan-opt-badge { font-size: 10px; font-weight: 700; background: linear-gradient(135deg, #10b981, #059669); color: white; padding: 2px 8px; border-radius: 99px; margin-left: 6px; }
  .plan-opt-save { font-size: 10px; font-weight: 700; background: rgba(245,158,11,0.15); color: #fbbf24; padding: 2px 7px; border-radius: 99px; margin-left: 6px; }

  /* Billing toggle */
  .billing-toggle { display: flex; align-items: center; gap: 0; background: rgba(255,255,255,0.06); border-radius: 8px; padding: 3px; margin-bottom: 14px; border: 1px solid rgba(255,255,255,0.08); }
  .billing-toggle-btn { flex: 1; padding: 7px 0; font-size: 12px; font-weight: 600; border: none; border-radius: 6px; cursor: pointer; transition: all 0.18s; background: transparent; color: rgba(255,255,255,0.4); font-family: var(--font-dm-sans), sans-serif; }
  .billing-toggle-btn.active { background: rgba(255,255,255,0.1); color: white; box-shadow: 0 1px 3px rgba(0,0,0,0.3); }
  .billing-toggle-save { font-size: 10px; font-weight: 700; color: #34d399; margin-left: 4px; }

  /* Submit button */
  .sp-submit {
    width: 100%; padding: 14px 24px;
    border: none; border-radius: 10px;
    font-size: 15px; font-weight: 700; color: white;
    background: linear-gradient(135deg, #10b981, #059669);
    cursor: pointer; font-family: var(--font-dm-sans), sans-serif;
    transition: all 0.2s;
    display: flex; align-items: center; justify-content: center; gap: 8px;
    box-shadow: 0 4px 16px rgba(16,185,129,0.3);
    margin-top: 8px;
  }
  .sp-submit:hover { transform: translateY(-1px); box-shadow: 0 8px 24px rgba(16,185,129,0.4); }
  .sp-submit:disabled { opacity: 0.6; cursor: not-allowed; transform: none; }

  /* Divider */
  .sp-divider { display: flex; align-items: center; gap: 12px; margin: 20px 0; }
  .sp-divider-line { flex: 1; height: 1px; background: rgba(255,255,255,0.1); }
  .sp-divider-text { font-size: 12px; font-weight: 600; color: rgba(255,255,255,0.35); }

  /* Google button */
  .sp-google {
    width: 100%; padding: 13px 24px;
    border: 1.5px solid rgba(255,255,255,0.1); border-radius: 10px;
    font-size: 14px; font-weight: 600; color: rgba(255,255,255,0.75);
    background: rgba(255,255,255,0.05); cursor: pointer; font-family: var(--font-dm-sans), sans-serif;
    transition: all 0.18s;
    display: flex; align-items: center; justify-content: center; gap: 10px;
  }
  .sp-google:hover { border-color: rgba(255,255,255,0.2); background: rgba(255,255,255,0.08); color: white; }

  /* Select */
  .sp-select {
    width: 100%; padding: 12px 16px;
    border: 1.5px solid rgba(255,255,255,0.1); border-radius: 10px;
    font-size: 14.5px; font-family: var(--font-dm-sans), sans-serif;
    color: white; background: rgba(255,255,255,0.05);
    outline: none; transition: border-color 0.18s, box-shadow 0.18s;
    appearance: none;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='rgba(255,255,255,0.35)' stroke-width='2'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E");
    background-repeat: no-repeat;
    background-position: right 12px center;
    padding-right: 36px;
    cursor: pointer;
  }
  .sp-select:focus { border-color: #10b981; box-shadow: 0 0 0 3px rgba(16,185,129,0.1); }
  .sp-select.error { border-color: #ef4444; box-shadow: 0 0 0 3px rgba(239,68,68,0.1); }
  .sp-select option { background: #0a0f1e; color: white; }

  /* ToS checkbox */
  .sp-tos {
    display: flex; align-items: flex-start; gap: 10px;
    padding: 14px 16px;
    background: rgba(255,255,255,0.04); border: 1.5px solid rgba(255,255,255,0.1);
    border-radius: 10px; margin-bottom: 4px;
    cursor: pointer; transition: border-color 0.18s;
  }
  .sp-tos:hover { border-color: #10b981; }
  .sp-tos.error { border-color: #ef4444; background: rgba(239,68,68,0.05); }
  .sp-tos-box {
    width: 18px; height: 18px; border-radius: 5px;
    border: 2px solid rgba(255,255,255,0.2); background: rgba(255,255,255,0.05);
    display: flex; align-items: center; justify-content: center;
    flex-shrink: 0; margin-top: 1px; transition: all 0.18s;
  }
  .sp-tos-box.checked { border-color: #10b981; background: #10b981; }
  .sp-tos-text { font-size: 13px; color: rgba(255,255,255,0.6); line-height: 1.55; }
  .sp-tos-text a { color: #10b981; text-decoration: underline; }

  /* Trust microcopy */
  .sp-trust { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 20px; justify-content: center; }
  .sp-trust-item { display: flex; align-items: center; gap: 5px; font-size: 12px; font-weight: 500; color: rgba(255,255,255,0.35); }
  .sp-trust-item svg { color: #10b981; }

  /* Progress steps */
  .sp-steps { display: flex; align-items: center; gap: 8px; margin-bottom: 32px; }
  .sp-step-dot {
    width: 28px; height: 28px; border-radius: 50%;
    display: flex; align-items: center; justify-content: center;
    font-size: 12px; font-weight: 700;
    border: 2px solid rgba(255,255,255,0.15); color: rgba(255,255,255,0.35);
    transition: all 0.2s;
  }
  .sp-step-dot.active { border-color: #10b981; background: #10b981; color: white; }
  .sp-step-dot.done { border-color: #10b981; background: #10b981; color: white; }
  .sp-step-line { flex: 1; height: 2px; background: rgba(255,255,255,0.1); transition: background 0.2s; }
  .sp-step-line.done { background: #10b981; }

  .success-screen {
    text-align: center; padding: 40px 20px;
  }
  .success-icon {
    width: 72px; height: 72px; border-radius: 50%;
    background: linear-gradient(135deg, #10b981, #059669);
    display: flex; align-items: center; justify-content: center;
    margin: 0 auto 24px;
    box-shadow: 0 8px 24px rgba(16,185,129,0.35);
  }

  @media (max-width: 768px) {
    .signup-shell { grid-template-columns: 1fr; }
    .signup-left { padding: 24px 24px 20px; min-height: auto; }
    .signup-left .sp-value-list { display: none; }
    .signup-left .sp-testimonial { display: none; }
    .signup-left .sp-left-sub { margin-bottom: 0; font-size: 13px; }
    .sp-left-headline { font-size: 22px; margin-bottom: 8px; }
    .signup-right { padding: 24px; }
  }

  @keyframes check-pop { 0% { transform: scale(0); } 70% { transform: scale(1.1); } 100% { transform: scale(1); } }
  .check-pop { animation: check-pop 0.4s ease 0.1s both; }
  @keyframes spin { to { transform: rotate(360deg); } }

  /* Ready-checklist popup */
  @keyframes ready-fade { from { opacity: 0; } to { opacity: 1; } }
  @keyframes ready-pop  { from { opacity: 0; transform: translateY(12px) scale(0.97); } to { opacity: 1; transform: translateY(0) scale(1); } }
  .ready-overlay {
    position: fixed; inset: 0; z-index: 100;
    background: rgba(4, 8, 18, 0.72);
    backdrop-filter: blur(6px);
    display: flex; align-items: center; justify-content: center;
    padding: 24px;
    animation: ready-fade 0.18s ease;
  }
  .ready-modal {
    position: relative;
    width: 100%; max-width: 520px;
    background: #0f172a;
    border: 1px solid rgba(255,255,255,0.1);
    border-radius: 18px;
    padding: 32px 32px 28px;
    box-shadow: 0 24px 60px rgba(0,0,0,0.5), 0 0 0 1px rgba(16,185,129,0.15);
    font-family: var(--font-dm-sans), sans-serif;
    animation: ready-pop 0.22s cubic-bezier(0.16, 1, 0.3, 1);
    max-height: calc(100vh - 48px); overflow-y: auto;
  }
  .ready-close {
    position: absolute; top: 14px; right: 14px;
    width: 32px; height: 32px; border-radius: 8px;
    background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.08);
    color: rgba(255,255,255,0.5); cursor: pointer;
    display: flex; align-items: center; justify-content: center;
    transition: all 0.15s;
  }
  .ready-close:hover { background: rgba(255,255,255,0.1); color: white; }
  .ready-icon-wrap {
    width: 52px; height: 52px; border-radius: 14px;
    background: linear-gradient(135deg, rgba(16,185,129,0.18), rgba(16,185,129,0.08));
    border: 1px solid rgba(16,185,129,0.25);
    display: flex; align-items: center; justify-content: center;
    margin-bottom: 18px;
  }
  .ready-title {
    font-family: var(--font-playfair), serif;
    font-size: 26px; font-weight: 600; color: white;
    letter-spacing: -0.4px; margin-bottom: 8px;
  }
  .ready-sub {
    font-size: 14px; color: rgba(255,255,255,0.6);
    line-height: 1.6; margin-bottom: 22px;
  }
  .ready-list { display: flex; flex-direction: column; gap: 10px; margin-bottom: 22px; }
  .ready-item {
    display: flex; align-items: flex-start; gap: 12px;
    padding: 12px 14px;
    background: rgba(255,255,255,0.03);
    border: 1px solid rgba(255,255,255,0.06);
    border-radius: 10px;
  }
  .ready-item-icon {
    width: 32px; height: 32px; border-radius: 8px;
    background: rgba(16,185,129,0.12);
    display: flex; align-items: center; justify-content: center;
    flex-shrink: 0; color: #34d399;
  }
  .ready-item-title { font-size: 13.5px; font-weight: 600; color: white; margin-bottom: 2px; }
  .ready-item-desc { font-size: 12.5px; color: rgba(255,255,255,0.55); line-height: 1.5; }
  .ready-item-tag {
    display: inline-block; font-size: 10px; font-weight: 700;
    color: #fbbf24; background: rgba(245,158,11,0.12);
    padding: 1px 7px; border-radius: 99px;
    margin-left: 6px; vertical-align: middle; letter-spacing: 0.3px;
  }
  .ready-cta {
    width: 100%; padding: 13px 24px;
    border: none; border-radius: 10px;
    font-size: 14.5px; font-weight: 700; color: white;
    background: linear-gradient(135deg, #10b981, #059669);
    cursor: pointer; font-family: var(--font-dm-sans), sans-serif;
    transition: all 0.18s;
    display: flex; align-items: center; justify-content: center; gap: 8px;
    box-shadow: 0 4px 14px rgba(16,185,129,0.3);
  }
  .ready-cta:hover { transform: translateY(-1px); box-shadow: 0 8px 22px rgba(16,185,129,0.4); }
  .ready-foot {
    text-align: center; margin-top: 12px;
    font-size: 12px; color: rgba(255,255,255,0.4);
  }
`;

interface FormErrors {
  [key: string]: string;
}

const SIGNUP_PLANS = [
  { id: 'launch', name: 'Launch', desc: 'Perfect for small teams getting started', badge: null },
  { id: 'flow',   name: 'Flow',   desc: 'Most popular for growing organizations', badge: 'Most Popular' },
  { id: 'impact', name: 'Impact', desc: 'For large organizations',                badge: null },
];

export default function SignupPage() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [success, setSuccess] = useState(false);
  const [showReadyPopup, setShowReadyPopup] = useState(true);
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState('');
  const [selectedPlan, setSelectedPlan] = useState('launch');
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('monthly');
  const [errors, setErrors] = useState<FormErrors>({});
  const [pollToken, setPollToken] = useState('');
  const [verifyEmail, setVerifyEmail] = useState('');
  const [dots, setDots] = useState('');
  const [resent, setResent] = useState(false);
  const [resentMsg, setResentMsg] = useState('');
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    orgName: '',
    email: '',
    password: '',
    referralSource: '',
  });
  const [agreedToTerms, setAgreedToTerms] = useState(false);

  const set = (k: string) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  const validate = (): FormErrors => {
    const e: FormErrors = {};
    if (!form.firstName.trim()) e.firstName = 'First name is required';
    if (!form.lastName.trim()) e.lastName = 'Last name is required';
    if (!form.orgName.trim()) e.orgName = 'Organization name is required';
    if (!form.email) e.email = 'Email is required';
    else if (!/\S+@\S+\.\S+/.test(form.email)) e.email = 'Enter a valid email address';
    if (!form.password) e.password = 'Password is required';
    else if (form.password.length < 8) e.password = 'Password must be at least 8 characters';
    if (!form.referralSource) e.referralSource = 'Please let us know how you heard about us';
    if (!agreedToTerms) e.agreedToTerms = 'You must agree to the Terms of Service to continue';
    return e;
  };

  const pwStrength = (p: string) => {
    if (!p) return null;
    const score = [p.length >= 8, /[A-Z]/.test(p), /[0-9]/.test(p), /[^A-Za-z0-9]/.test(p)].filter(Boolean).length;
    if (score <= 1) return { label: 'Weak', color: '#ef4444', w: '25%' };
    if (score === 2) return { label: 'Fair', color: '#f59e0b', w: '50%' };
    if (score === 3) return { label: 'Good', color: '#10b981', w: '75%' };
    return { label: 'Strong', color: '#059669', w: '100%' };
  };

  const strength = pwStrength(form.password);

  const handleSubmit = async () => {
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) return;
    setLoading(true);
    setApiError('');
    try {
      const { apiBase } = await import('@/lib/apiBase');
      const base = apiBase;
      let utmData: Record<string,string> = {};
      try {
        const raw = sessionStorage.getItem('vf_utm');
        if (raw) utmData = JSON.parse(raw);
      } catch {}
      const res = await fetch(`${base}/auth/register`, {
        method: 'POST',
        credentials: 'include', // receive httpOnly vf_token cookie
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: `${form.firstName.trim()} ${form.lastName.trim()}`,
          email: form.email.trim(),
          password: form.password,
          orgName: form.orgName.trim(),
          plan: selectedPlan,
          billingCycle,
          referralSource: form.referralSource,
          ...utmData,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setApiError(json.error || 'Something went wrong. Please try again.');
        setLoading(false);
        return;
      }
      // No session cookie yet — email must be verified first. Store poll token for waiting screen.
      setPollToken(json.data?.pollToken ?? '');
      setVerifyEmail(form.email.trim());
      setLoading(false);
      setSuccess(true);
    } catch {
      setApiError('Could not reach the server. Please try again.');
      setLoading(false);
    }
  };

  // Lock background scroll + ESC-to-close while the ready-checklist popup is open
  useEffect(() => {
    if (!showReadyPopup) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setShowReadyPopup(false); };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [showReadyPopup]);

  // UTM capture — runs once on mount
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const keys = ['utm_source','utm_medium','utm_campaign','utm_term','utm_content','referrer'];
    const captured: Record<string,string> = {};
    keys.forEach(k => { const v = params.get(k); if (v) captured[k] = v; });
    if (!params.get('referrer') && document.referrer) captured.referrer = document.referrer;
    if (Object.keys(captured).length > 0) {
      sessionStorage.setItem('vf_utm', JSON.stringify(captured));
    }
  }, []);

  // Poll for email verification — auto-login when verified
  useEffect(() => {
    if (!success || !pollToken) return;
    let active = true;
    const poll = async () => {
      try {
        const data = await api.get<{ verified: boolean; user?: { email: string; fullName: string; orgName: string; onboardingCompleted?: boolean } }>(
          `/auth/poll-verify?token=${encodeURIComponent(pollToken)}`
        );
        if (!active) return;
        if (data.verified && data.user) {
          sessionStorage.setItem('vf_user', JSON.stringify({
            email: data.user.email,
            name: data.user.fullName,
            orgName: data.user.orgName,
            onboardingCompleted: data.user.onboardingCompleted ?? false,
          }));
          router.push('/dashboard');
        }
      } catch { /* network error — keep polling */ }
    };
    poll();
    const id = setInterval(poll, 4000);
    return () => { active = false; clearInterval(id); };
  }, [success, pollToken]);

  // Animate waiting dots
  useEffect(() => {
    if (!success) return;
    const id = setInterval(() => setDots(d => d.length >= 3 ? '' : d + '.'), 600);
    return () => clearInterval(id);
  }, [success]);

  const handleResend = async () => {
    try {
      await api.post('/auth/resend-verification', { email: verifyEmail });
      setResent(true);
      setResentMsg('Verification email resent! Check your inbox.');
    } catch {
      setResentMsg('Could not resend. Please try again.');
    }
  };

  const VALUE_ITEMS = [
    { icon: Zap, color: 'rgba(16,185,129,0.15)', iconColor: '#10b981', title: '30-day free trial', desc: 'Full access to all Pro features. No commitment.' },
    { icon: Clock, color: 'rgba(59,130,246,0.15)', iconColor: '#60a5fa', title: 'Set up in 15 minutes', desc: 'Import your volunteers and create your first event fast.' },
    { icon: Shield, color: 'rgba(245,158,11,0.15)', iconColor: '#fbbf24', title: 'No credit card required', desc: 'Start free, upgrade when you\'re ready.' },
    { icon: Users, color: 'rgba(139,92,246,0.15)', iconColor: '#a78bfa', title: 'Unlimited volunteers', desc: 'Manage as many volunteers as your organization needs.' },
  ];

  return (
    <div className="signup-page">
      <style dangerouslySetInnerHTML={{ __html: styles }} />

      {showReadyPopup && (
        <div
          className="ready-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ready-title"
          onClick={() => setShowReadyPopup(false)}
        >
          <div className="ready-modal" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="ready-close"
              aria-label="Close"
              onClick={() => setShowReadyPopup(false)}
            >
              <X className="w-4 h-4" />
            </button>

            <div className="ready-icon-wrap">
              <Check className="w-6 h-6" style={{ color: '#34d399' }} />
            </div>

            <h2 id="ready-title" className="ready-title">Before you start — a quick checklist</h2>
            <p className="ready-sub">
              Setting up your account takes about 10–15 minutes. Have these handy so you can finish in one sitting.
            </p>

            <div className="ready-list">
              <div className="ready-item">
                <div className="ready-item-icon"><Mail className="w-4 h-4" /></div>
                <div>
                  <div className="ready-item-title">Your name and work email</div>
                  <div className="ready-item-desc">We'll send a verification link here, so use one you can check right now.</div>
                </div>
              </div>

              <div className="ready-item">
                <div className="ready-item-icon"><Building2 className="w-4 h-4" /></div>
                <div>
                  <div className="ready-item-title">Organization name and type</div>
                  <div className="ready-item-desc">Nonprofit, community group, corporate, government, or educational.</div>
                </div>
              </div>

              <div className="ready-item">
                <div className="ready-item-icon"><FileText className="w-4 h-4" /></div>
                <div>
                  <div className="ready-item-title">
                    EIN and IRS Determination Letter
                    <span className="ready-item-tag">501(c)(3) ONLY</span>
                  </div>
                  <div className="ready-item-desc">Your EIN (e.g. 12-3456789) and a PDF of your IRS letter to verify nonprofit status.</div>
                </div>
              </div>

              <div className="ready-item">
                <div className="ready-item-icon"><Lock className="w-4 h-4" /></div>
                <div>
                  <div className="ready-item-title">A strong password</div>
                  <div className="ready-item-desc">At least 8 characters. A mix of letters, numbers, and a symbol works best.</div>
                </div>
              </div>

              <div className="ready-item">
                <div className="ready-item-icon"><Clock className="w-4 h-4" /></div>
                <div>
                  <div className="ready-item-title">~15 minutes of focus</div>
                  <div className="ready-item-desc">You'll set branding and (optionally) create your first event right after signup.</div>
                </div>
              </div>
            </div>

            <button
              type="button"
              className="ready-cta"
              onClick={() => setShowReadyPopup(false)}
            >
              I'm ready — let's go <ArrowRight className="w-4 h-4" />
            </button>
            <p className="ready-foot">No credit card required · 30-day free trial</p>
          </div>
        </div>
      )}

      <div className="signup-shell">

        {/* Left panel */}
        <div className="signup-left">
          <div className="signup-left-mesh" />
          <div className="signup-left-grid" />
          <a href="/" className="sp-logo">
            <img src="/vf-logo-full.png" alt="VolunteerFlow" style={{ height: 200, width: 560, objectFit: 'contain', objectPosition: 'left' }} />
          </a>

          <h1 className="sp-left-headline">
            Built for organizations<br />
            <em>making a difference</em>
          </h1>
          <p className="sp-left-sub">
            Start your free 30-day trial today. No credit card, no setup fees, no contracts. Just a better way to manage your volunteers.
          </p>

          <div className="sp-value-list">
            {VALUE_ITEMS.map((v) => {
              const Icon = v.icon;
              return (
                <div key={v.title} className="sp-value-item">
                  <div className="sp-value-icon" style={{ background: v.color }}>
                    <Icon className="w-4 h-4" style={{ color: v.iconColor }} />
                  </div>
                  <div>
                    <div className="sp-value-title">{v.title}</div>
                    <div className="sp-value-desc">{v.desc}</div>
                  </div>
                </div>
              );
            })}
          </div>

        </div>

        {/* Right panel */}
        <div className="signup-right">
          <div className="signup-form-wrap">

            {success ? (
              <div style={{ textAlign: 'center', padding: '40px 0' }}>
                {/* ── Verify wait screen ── */}
                <div style={{ width: 72, height: 72, background: 'linear-gradient(135deg, #10b981, #059669)', borderRadius: 20, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 24px', boxShadow: '0 8px 28px rgba(16,185,129,0.3)' }}>
                  <svg width={32} height={32} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                    <polyline points="22,6 12,13 2,6" />
                  </svg>
                </div>
                <h2 className="sp-display" style={{ fontSize: 26, fontWeight: 600, color: '#0f172a', marginBottom: 10 }}>
                  Check your inbox{dots}
                </h2>
                <p style={{ fontSize: 15, color: '#64748b', lineHeight: 1.6, marginBottom: 24, maxWidth: 360, margin: '0 auto 24px' }}>
                  We sent a verification link to <strong style={{ color: '#0f172a' }}>{verifyEmail}</strong>.<br />
                  Click it and you'll be signed in automatically.
                </p>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'center', marginBottom: 28, color: '#94a3b8', fontSize: 14 }}>
                  <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ animation: 'spin 1.2s linear infinite', flexShrink: 0 }}>
                    <path d="M21 12a9 9 0 1 1-6.219-8.56" />
                  </svg>
                  Waiting for verification…
                </div>
                {resentMsg ? (
                  <p style={{ fontSize: 13, color: resent ? '#059669' : '#ef4444', marginBottom: 16 }}>{resentMsg}</p>
                ) : (
                  <p style={{ fontSize: 13, color: '#94a3b8', marginBottom: 16 }}>
                    Didn't get it?{' '}
                    <button type="button" onClick={handleResend} style={{ background: 'none', border: 'none', color: '#10b981', fontWeight: 600, cursor: 'pointer', fontSize: 13, padding: 0, fontFamily: 'var(--font-dm-sans), sans-serif' }}>
                      Resend email
                    </button>
                  </p>
                )}
                <p style={{ fontSize: 12, color: '#cbd5e1' }}>Link expires in 1 hour · Check spam if you don't see it</p>

              </div>
            ) : (
              <>
                <div className="sp-form-header">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
                    <div>
                      <h1 className="sp-form-title">Start your free trial</h1>
                      <p className="sp-form-sub">30 days free · No credit card required</p>
                    </div>
                    <a href="/?mode=signin" style={{ fontSize: 13, color: '#64748b', textDecoration: 'none', fontWeight: 500 }}>
                      Sign in →
                    </a>
                  </div>

                  {/* Trial badge */}
                  <div className="trial-badge">
                    <div style={{ width: 32, height: 32, borderRadius: 8, background: '#10b981', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <Zap className="w-4 h-4 text-white" />
                    </div>
                    <div>
                      <div className="trial-badge-text">30-day free trial — all Pro features included</div>
                      <div className="trial-badge-sub">No credit card needed · Cancel anytime</div>
                    </div>
                  </div>
                </div>

                {/* Form fields */}
                <div className="sp-row">
                  <div className="sp-field">
                    <label className="sp-label">First name</label>
                    <input
                      className={`sp-input ${errors.firstName ? 'error' : ''}`}
                      type="text"
                      placeholder="Jane"
                      value={form.firstName}
                      onChange={(e) => set('firstName')(e.target.value)}
                    />
                    {errors.firstName && <div className="sp-field-error">{errors.firstName}</div>}
                  </div>
                  <div className="sp-field">
                    <label className="sp-label">Last name</label>
                    <input
                      className={`sp-input ${errors.lastName ? 'error' : ''}`}
                      type="text"
                      placeholder="Smith"
                      value={form.lastName}
                      onChange={(e) => set('lastName')(e.target.value)}
                    />
                    {errors.lastName && <div className="sp-field-error">{errors.lastName}</div>}
                  </div>
                </div>

                <div className="sp-field">
                  <label className="sp-label">Organization name</label>
                  <input
                    className={`sp-input ${errors.orgName ? 'error' : ''}`}
                    type="text"
                    placeholder="Green Future Foundation"
                    value={form.orgName}
                    onChange={(e) => set('orgName')(e.target.value)}
                  />
                  {errors.orgName && <div className="sp-field-error">{errors.orgName}</div>}
                </div>

                <div className="sp-field">
                  <label className="sp-label">Work email</label>
                  <input
                    className={`sp-input ${errors.email ? 'error' : ''}`}
                    type="email"
                    placeholder="jane@yourorg.org"
                    value={form.email}
                    onChange={(e) => set('email')(e.target.value)}
                  />
                  {errors.email && <div className="sp-field-error">{errors.email}</div>}
                </div>

                <div className="sp-field">
                  <label className="sp-label">Password</label>
                  <div className="sp-input-wrap">
                    <input
                      className={`sp-input ${errors.password ? 'error' : ''}`}
                      type={showPw ? 'text' : 'password'}
                      placeholder="Minimum 8 characters"
                      value={form.password}
                      onChange={(e) => set('password')(e.target.value)}
                      style={{ paddingRight: 44 }}
                    />
                    <button className="sp-input-btn" type="button" onClick={() => setShowPw(!showPw)}>
                      {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {form.password && strength && (
                    <div style={{ marginTop: 8 }}>
                      <div style={{ height: 4, background: '#e2e8f0', borderRadius: 99, overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: strength.w, background: strength.color, borderRadius: 99, transition: 'width 0.3s' }} />
                      </div>
                      <p style={{ fontSize: 12, color: strength.color, fontWeight: 600, marginTop: 4 }}>
                        {strength.label} password
                      </p>
                    </div>
                  )}
                  {errors.password && <div className="sp-field-error">{errors.password}</div>}
                </div>

                {/* How did you hear about us */}
                <div className="sp-field">
                  <label className="sp-label" htmlFor="referralSource">How did you hear about us?</label>
                  <select
                    id="referralSource"
                    className={`sp-select ${errors.referralSource ? 'error' : ''}`}
                    value={form.referralSource}
                    onChange={(e) => set('referralSource')(e.target.value)}
                  >
                    <option value="">Select an option…</option>
                    <option value="google">Google / Search Engine</option>
                    <option value="social_media">Social Media</option>
                    <option value="word_of_mouth">Word of Mouth / Friend</option>
                    <option value="linkedin">LinkedIn</option>
                    <option value="newsletter">Newsletter / Email</option>
                    <option value="blog">Blog or Article</option>
                    <option value="event">Event or Conference</option>
                    <option value="other">Other</option>
                  </select>
                  {errors.referralSource && <div className="sp-field-error">{errors.referralSource}</div>}
                </div>

                {/* Plan selector */}
                <div style={{ marginBottom: 4 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 10 }}>Choose your plan</div>

                  {/* Billing cycle toggle */}
                  <div className="billing-toggle">
                    <button type="button" className={`billing-toggle-btn ${billingCycle === 'monthly' ? 'active' : ''}`} onClick={() => setBillingCycle('monthly')}>
                      Monthly
                    </button>
                    <button type="button" className={`billing-toggle-btn ${billingCycle === 'yearly' ? 'active' : ''}`} onClick={() => setBillingCycle('yearly')}>
                      Yearly <span className="billing-toggle-save">Save ~17%</span>
                    </button>
                  </div>

                  {SIGNUP_PLANS.map((p) => {
                    const pricing = PRICING_PLANS[p.id as keyof typeof PRICING_PLANS];
                    const isEnterprise = p.id === 'impact';
                    const monthlyEquiv = billingCycle === 'yearly' && pricing?.yearlyPrice
                      ? Math.round(pricing.yearlyPrice / 12)
                      : pricing?.monthlyPrice;
                    const priceLabel = isEnterprise ? 'Custom' : billingCycle === 'yearly'
                      ? `$${monthlyEquiv}/mo*`
                      : `$${monthlyEquiv}/mo`;
                    const savePct = !isEnterprise && pricing ? getYearlySavings(pricing) : 0;
                    return (
                      <button
                        key={p.id}
                        className={`plan-opt ${selectedPlan === p.id ? 'selected' : ''}`}
                        onClick={() => setSelectedPlan(p.id)}
                        type="button"
                      >
                        <div className="plan-opt-radio">
                          {selectedPlan === p.id && <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'white' }} />}
                        </div>
                        <div style={{ flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span className="plan-opt-name">{p.name}</span>
                            {p.badge && <span className="plan-opt-badge">{p.badge}</span>}
                            {billingCycle === 'yearly' && savePct > 0 && <span className="plan-opt-save">Save {savePct}%</span>}
                          </div>
                          <div className="plan-opt-desc">{p.desc}</div>
                        </div>
                        <div className="plan-opt-price">{priceLabel}</div>
                      </button>
                    );
                  })}
                  {billingCycle === 'yearly' && <p style={{ fontSize: 11, color: '#94a3b8', marginTop: 6, marginBottom: 0 }}>* Billed annually</p>}
                </div>

                {/* ToS checkbox */}
                <div
                  className={`sp-tos ${errors.agreedToTerms ? 'error' : ''}`}
                  onClick={() => setAgreedToTerms((v) => !v)}
                  role="checkbox"
                  aria-checked={agreedToTerms}
                  tabIndex={0}
                  onKeyDown={(e) => e.key === ' ' && setAgreedToTerms((v) => !v)}
                >
                  <div className={`sp-tos-box ${agreedToTerms ? 'checked' : ''}`}>
                    {agreedToTerms && <Check className="w-3 h-3 text-white" strokeWidth={3} />}
                  </div>
                  <span className="sp-tos-text">
                    I have read and agree to the{' '}
                    <a href="/terms" target="_blank" onClick={(e) => e.stopPropagation()}>Terms of Service</a>
                    {' '}and{' '}
                    <a href="/privacy" target="_blank" onClick={(e) => e.stopPropagation()}>Privacy Policy</a>
                  </span>
                </div>
                {errors.agreedToTerms && <div className="sp-field-error" style={{ marginBottom: 12 }}>{errors.agreedToTerms}</div>}

                {apiError && (
                  <p style={{ fontSize: 13, color: '#f87171', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 8, padding: '10px 14px', marginBottom: 12 }}>
                    {apiError}
                  </p>
                )}

                <button className="sp-submit" onClick={handleSubmit} disabled={loading}>
                  {loading ? (
                    <>
                      <div style={{ width: 16, height: 16, border: '2px solid rgba(255,255,255,0.4)', borderTopColor: 'white', borderRadius: '50%', animation: 'spin 0.7s linear infinite' }} />
                      Creating your account…
                    </>
                  ) : (
                    <>Create free account <ArrowRight className="w-4 h-4" /></>
                  )}
                </button>

                <div className="sp-trust">
                  {[
                    { icon: Shield, text: 'Data encrypted' },
                    { icon: Check, text: 'No credit card' },
                    { icon: Zap, text: 'Free 30 days' },
                  ].map(({ icon: Icon, text }) => (
                    <div key={text} className="sp-trust-item">
                      <Icon className="w-3 h-3" />
                      {text}
                    </div>
                  ))}
                </div>

              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
