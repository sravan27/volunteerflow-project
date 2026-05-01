import { useState, useEffect } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { api } from '@/lib/api';

// ─── Types ────────────────────────────────────────────────────────────────────

type Step = 'org' | 'branding' | 'done';

const STEPS: Step[] = ['org', 'branding', 'done'];

const ACCENT_OPTIONS = [
  { name: 'Blue',     value: 'blue',     hex: '#3b82f6' },
  { name: 'Purple',   value: 'purple',   hex: '#8b5cf6' },
  { name: 'Green',    value: 'green',    hex: '#22c55e' },
  { name: 'Teal',     value: 'teal',     hex: '#14b8a6' },
  { name: 'Orange',   value: 'orange',   hex: '#f97316' },
  { name: 'Red',      value: 'red',      hex: '#ef4444' },
  { name: 'Sunset',   value: 'sunset',   hex: '#f55a28' },
  { name: 'Midnight', value: 'midnight', hex: '#6460c6' },
];

// ─── Step 1: Org Setup ────────────────────────────────────────────────────────

function OrgStep({ onNext }: { onNext: (orgName: string, orgType: string, einNumber: string, taxFile: File | null) => void }) {
  const stored = typeof window !== 'undefined' ? JSON.parse(sessionStorage.getItem('vf_user') || '{}') : {};
  const [orgName,   setOrgName]   = useState(stored.orgName || '');
  const [orgType,   setOrgType]   = useState('nonprofit');
  const [einNumber, setEinNumber] = useState('');
  const [taxFile,   setTaxFile]   = useState<File | null>(null);
  const [saving,    setSaving]    = useState(false);

  const ORG_TYPES = [
    { value: 'nonprofit',  label: '🏛️  Nonprofit',        desc: 'Registered 501(c)(3) or charitable organization' },
    { value: 'community',  label: '🤝  Community group',  desc: 'Local club, neighborhood association, or informal group' },
    { value: 'corporate',  label: '🏢  Corporate',        desc: 'Company-run volunteering or CSR program' },
    { value: 'government', label: '🏛️  Government',       desc: 'Municipal, county, or public sector body' },
    { value: 'education',  label: '🎓  Educational',      desc: 'School, university, or academic institution' },
    { value: 'other',      label: '✨  Other',            desc: 'Another type of volunteer organization' },
  ];

  const handleNext = async () => {
    if (!orgName.trim()) return;
    setSaving(true);
    try {
      try { await api.put('/settings', { orgName: orgName.trim(), orgType }); } catch { /* non-blocking */ }
      if (orgType === 'nonprofit' && (einNumber.trim() || taxFile)) {
        try {
          const fd = new FormData();
          if (einNumber.trim()) fd.append('einNumber', einNumber.trim());
          if (taxFile)          fd.append('taxForm', taxFile);
          await api.upload('/settings/nonprofit-docs', fd);
        } catch { /* non-blocking */ }
      }
      onNext(orgName.trim(), orgType, einNumber, taxFile);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div>
        <h2 className="ob-heading">Welcome to VolunteerFlow!</h2>
        <p className="ob-sub">Let&apos;s get your organization set up. This takes about 2 minutes.</p>
      </div>

      <div>
        <label className="ob-label">Organization name</label>
        <input
          value={orgName}
          onChange={e => setOrgName(e.target.value)}
          placeholder="e.g. Riverside Volunteer Network"
          className="ob-input"
          autoFocus
        />
      </div>

      <div>
        <label className="ob-label">Organization type</label>
        <div className="ob-org-grid">
          {ORG_TYPES.map(t => (
            <button
              key={t.value}
              type="button"
              onClick={() => {
                setOrgType(t.value);
                if (t.value !== 'nonprofit') { setEinNumber(''); setTaxFile(null); }
              }}
              className={`ob-org-btn${orgType === t.value ? ' active' : ''}`}
            >
              <span className={`ob-org-btn-label${orgType === t.value ? ' active' : ''}`}>{t.label}</span>
              <span className="ob-org-btn-desc">{t.desc}</span>
            </button>
          ))}
        </div>
      </div>

      {orgType === 'nonprofit' && (
        <div className="ob-nonprofit-box">
          <p className="ob-nonprofit-label">501(c) Nonprofit Details</p>

          <div style={{ marginBottom: 14 }}>
            <label htmlFor="ein-number" className="ob-label">EIN / 501(c) Number</label>
            <input
              id="ein-number"
              value={einNumber}
              onChange={e => setEinNumber(e.target.value)}
              placeholder="e.g. 12-3456789"
              className="ob-input"
            />
          </div>

          <div>
            <label htmlFor="tax-form-upload" className="ob-label">IRS Determination Letter</label>
            <label htmlFor="tax-form-upload" className="ob-file-upload">
              <svg style={{ width: 16, height: 16, flexShrink: 0, color: '#10b981' }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
              </svg>
              <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {taxFile ? taxFile.name : 'Choose file (PDF, JPG, PNG)'}
              </span>
              <input
                id="tax-form-upload"
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                style={{ display: 'none' }}
                onChange={e => setTaxFile(e.target.files?.[0] ?? null)}
              />
            </label>
            <p className="ob-hint">You can also upload this later in Settings.</p>
          </div>
        </div>
      )}

      <button onClick={handleNext} disabled={!orgName.trim() || saving} className="ob-btn-primary">
        {saving ? 'Saving…' : 'Continue →'}
      </button>
    </div>
  );
}

// ─── Step 2: Branding ─────────────────────────────────────────────────────────

function BrandingStep({ orgName, onNext, onBack }: { orgName: string; onNext: () => void; onBack: () => void }) {
  const [color, setColor]     = useState('blue');
  const [welcome, setWelcome] = useState(`Welcome to ${orgName}'s volunteer portal! We're thrilled to have you here.`);
  const [saving, setSaving]   = useState(false);

  const handleNext = async () => {
    setSaving(true);
    try {
      await Promise.all([
        api.put('/portal/settings/volunteer', { welcomeMessage: welcome, accentColor: color }),
        new Promise<void>(res => {
          try {
            const existing = JSON.parse(localStorage.getItem('vf_appearance') || '{}');
            localStorage.setItem('vf_appearance', JSON.stringify({ ...existing, accentColor: color }));
          } catch { /* ignore */ }
          res();
        }),
      ]);
    } catch { /* non-blocking */ } finally { setSaving(false); }
    onNext();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div>
        <h2 className="ob-heading">Customize your portal</h2>
        <p className="ob-sub">This is what your volunteers will see when they sign up.</p>
      </div>

      <div>
        <label className="ob-label">Accent color</label>
        <div className="ob-swatch-row">
          {ACCENT_OPTIONS.map(a => (
            <button
              key={a.value}
              type="button"
              onClick={() => setColor(a.value)}
              title={a.name}
              className="ob-swatch"
              style={{
                backgroundColor: a.hex,
                boxShadow: color === a.value ? `0 0 0 3px white, 0 0 0 5px ${a.hex}` : undefined,
                transform: color === a.value ? 'scale(1.15)' : undefined,
              }}
            >
              {color === a.value && (
                <svg style={{ width: 14, height: 14, color: 'white' }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              )}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className="ob-label">Welcome message</label>
        <textarea
          value={welcome}
          onChange={e => setWelcome(e.target.value)}
          rows={3}
          className="ob-textarea"
          placeholder="Introduce your organization to volunteers…"
        />
        <p className="ob-hint">Shown at the top of your volunteer portal.</p>
      </div>

      <div style={{ display: 'flex', gap: 12 }}>
        <button onClick={onBack} className="ob-btn-back">← Back</button>
        <button onClick={handleNext} disabled={saving} className="ob-btn-primary" style={{ flex: 1 }}>
          {saving ? 'Saving…' : 'Continue →'}
        </button>
      </div>
    </div>
  );
}

// ─── Step 3: First Event ──────────────────────────────────────────────────────

function EventStep({ onNext, onSkip, onBack }: { onNext: () => void; onSkip: () => void; onBack: () => void }) {
  const [title, setTitle]       = useState('');
  const [date, setDate]         = useState('');
  const [location, setLocation] = useState('');
  const [saving, setSaving]     = useState(false);

  const handleCreate = async () => {
    if (!title.trim()) return;
    setSaving(true);
    try {
      await api.post('/events', {
        title: title.trim(),
        description: '',
        category: 'general',
        status: 'upcoming',
        visibility: 'public',
        startDate: date || null,
        endDate: date || null,
        location: location.trim(),
        maxVolunteers: 0,
        tags: [],
        shifts: [],
        eligibility: { allowedStatuses: ['approved'], requireApplication: false, requireBackgroundCheck: false, customRequirements: [] },
      });
    } catch { /* non-blocking */ } finally { setSaving(false); }
    onNext();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div>
        <h2 className="ob-heading">Create your first event</h2>
        <p className="ob-sub">Give volunteers something to sign up for. You can add more details later.</p>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div>
          <label className="ob-label">Event title *</label>
          <input value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Community Food Drive" className="ob-input" autoFocus />
        </div>
        <div>
          <label className="ob-label">Date</label>
          <input type="date" value={date} onChange={e => setDate(e.target.value)} className="ob-input" />
        </div>
        <div>
          <label className="ob-label">Location</label>
          <input value={location} onChange={e => setLocation(e.target.value)} placeholder="e.g. 123 Main St, City Hall" className="ob-input" />
        </div>
      </div>

      <div style={{ display: 'flex', gap: 12 }}>
        <button onClick={onBack} className="ob-btn-back">← Back</button>
        <button onClick={handleCreate} disabled={!title.trim() || saving} className="ob-btn-primary" style={{ flex: 1 }}>
          {saving ? 'Creating…' : 'Create Event →'}
        </button>
        <button onClick={onSkip} className="ob-btn-skip">Skip</button>
      </div>
    </div>
  );
}

// ─── Step 4: Invite Volunteers ────────────────────────────────────────────────

function InviteStep({ onNext, onBack }: { onNext: () => void; onBack: () => void }) {
  const [emails, setEmails]       = useState('');
  const [sending, setSending]     = useState(false);
  const [sent, setSent]           = useState(false);
  const [sendError, setSendError] = useState('');

  const handleSend = async () => {
    const list = emails.split(/[\n,;]+/).map(e => e.trim()).filter(e => e.includes('@'));
    if (!list.length) return;
    setSending(true);
    setSendError('');
    try {
      await api.post('/volunteers/invite-batch', { emails: list });
      setSent(true);
      setTimeout(onNext, 1200);
    } catch {
      setSendError('Could not send invites — please check your connection and try again, or skip for now.');
    } finally { setSending(false); }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div>
        <h2 className="ob-heading">Invite your volunteers</h2>
        <p className="ob-sub">Send them a link to sign up on your portal. You can always invite more later.</p>
      </div>

      <div>
        <label className="ob-label">Email addresses</label>
        <textarea
          value={emails}
          onChange={e => { setEmails(e.target.value); setSendError(''); }}
          rows={4}
          placeholder={'jane@example.com\njohn@example.com\n…'}
          className="ob-textarea"
          style={{ fontFamily: 'monospace' }}
        />
        <p className="ob-hint">Separate multiple emails with a new line, comma, or semicolon.</p>
        {sendError && <p className="ob-error">{sendError}</p>}
      </div>

      <div style={{ display: 'flex', gap: 12 }}>
        <button onClick={onBack} className="ob-btn-back">← Back</button>
        <button onClick={handleSend} disabled={!emails.trim() || sending || sent} className="ob-btn-primary" style={{ flex: 1 }}>
          {sent ? '✓ Invites sent!' : sending ? 'Sending…' : 'Send Invites →'}
        </button>
        <button onClick={onNext} className="ob-btn-skip">Skip</button>
      </div>
    </div>
  );
}

// ─── Step 5: Done ─────────────────────────────────────────────────────────────

function DoneStep({ orgName, onFinish }: { orgName: string; onFinish: (href?: string) => void }) {
  const QUICK_LINKS = [
    { label: 'Add volunteers',   href: '/people',   emoji: '👥' },
    { label: 'Create an event',  href: '/events',   emoji: '📅' },
    { label: 'Set up portal',    href: '/portal',   emoji: '🌐' },
    { label: 'Explore settings', href: '/settings', emoji: '⚙️' },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, textAlign: 'center' }}>
      <div>
        <div className="ob-done-icon">🎉</div>
        <h2 className="ob-heading">You&apos;re all set, {orgName || 'there'}!</h2>
        <p className="ob-sub" style={{ maxWidth: 320, margin: '6px auto 0' }}>
          Your organization is ready to go. Here are a few things you can do next.
        </p>
      </div>

      <div className="ob-quicklinks">
        {QUICK_LINKS.map(l => (
          <button key={l.href} type="button" onClick={() => onFinish(l.href)} className="ob-quicklink">
            <span className="ob-quicklink-emoji">{l.emoji}</span>
            <span className="ob-quicklink-label">{l.label}</span>
          </button>
        ))}
      </div>

      <button onClick={() => onFinish()} className="ob-btn-primary">
        Go to Dashboard →
      </button>
    </div>
  );
}

// ─── Main Wizard ──────────────────────────────────────────────────────────────

export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep]       = useState<Step>('org');
  const [orgName, setOrgName] = useState('');
  const [ready, setReady]     = useState(false);
  const [showReadyPopup, setShowReadyPopup] = useState(true);

  useEffect(() => {
    if (!sessionStorage.getItem('vf_user')) { router.replace('/'); return; }
    try {
      const user = JSON.parse(sessionStorage.getItem('vf_user') || '{}');
      if (user.onboardingCompleted === true) { router.replace('/dashboard'); return; }
      if (user.orgName) setOrgName(user.orgName);
    } catch { /* ignore */ }
    setReady(true);
  }, [router]);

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

  const markComplete = async (href = '/dashboard') => {
    try {
      await api.post('/onboarding/complete', {});
      try {
        const user = JSON.parse(sessionStorage.getItem('vf_user') || '{}');
        sessionStorage.setItem('vf_user', JSON.stringify({ ...user, onboardingCompleted: true }));
      } catch { /* ignore */ }
    } catch { /* non-blocking */ }
    router.replace(href);
  };

  if (!ready) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f8fafc' }}>
        <div className="ob-spinner" />
      </div>
    );
  }

  const stepIndex = STEPS.indexOf(step);
  const pct = Math.round((stepIndex / (STEPS.length - 1)) * 100);

  return (
    <>
      <Head><title>Setup — VolunteerFlow</title></Head>

      <style>{`
        .ob-page { font-family: var(--font-dm-sans), sans-serif; -webkit-font-smoothing: antialiased; color: #0f172a; }

        /* ── Top bar ── */
        .ob-topbar { height: 56px; background: #0a0f1e; border-bottom: 1px solid rgba(255,255,255,0.06); display: flex; align-items: center; padding: 0 24px; gap: 16px; position: sticky; top: 0; z-index: 10; }
        .ob-logo { display: flex; align-items: center; flex-shrink: 0; }
        .ob-progress-track { flex: 1; height: 3px; background: rgba(255,255,255,0.08); border-radius: 99px; overflow: hidden; }
        .ob-progress-fill { height: 100%; background: linear-gradient(90deg, #10b981, #059669); border-radius: 99px; transition: width 0.5s ease; }
        .ob-step-label { font-size: 12px; color: rgba(255,255,255,0.4); flex-shrink: 0; font-weight: 500; }

        /* ── Shell ── */
        .ob-shell { min-height: 100vh; display: flex; flex-direction: column; background: #f8fafc; position: relative; overflow: hidden; }
        .ob-mesh { position: absolute; inset: 0; pointer-events: none; background: radial-gradient(ellipse at 80% 20%, rgba(16,185,129,0.06) 0%, transparent 50%), radial-gradient(ellipse at 10% 80%, rgba(16,185,129,0.04) 0%, transparent 50%); }

        /* ── Content ── */
        .ob-content { flex: 1; display: flex; align-items: flex-start; justify-content: center; padding: 48px 24px 64px; }
        .ob-card { background: white; border: 1.5px solid #f1f5f9; border-radius: 20px; box-shadow: 0 4px 24px rgba(0,0,0,0.06), 0 1px 6px rgba(0,0,0,0.04); padding: 40px; width: 100%; max-width: 520px; position: relative; z-index: 1; }

        /* ── Typography ── */
        .ob-heading { font-family: var(--font-playfair), serif; font-size: 26px; font-weight: 600; color: #0f172a; letter-spacing: -0.4px; line-height: 1.2; margin: 0 0 6px; }
        .ob-sub { font-size: 14px; color: #64748b; line-height: 1.55; margin: 0; }
        .ob-label { display: block; font-size: 12px; font-weight: 600; color: #374151; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 8px; }

        /* ── Inputs ── */
        .ob-input { width: 100%; padding: 11px 14px; border: 1.5px solid #e2e8f0; border-radius: 10px; font-family: var(--font-dm-sans), sans-serif; font-size: 14px; color: #0f172a; background: white; outline: none; appearance: none; transition: border-color 0.18s, box-shadow 0.18s; box-sizing: border-box; }
        .ob-input:focus { border-color: #10b981; box-shadow: 0 0 0 3px rgba(16,185,129,0.12); }
        .ob-input::placeholder { color: #94a3b8; }
        .ob-textarea { width: 100%; padding: 11px 14px; border: 1.5px solid #e2e8f0; border-radius: 10px; font-family: var(--font-dm-sans), sans-serif; font-size: 14px; color: #0f172a; background: white; outline: none; resize: none; transition: border-color 0.18s, box-shadow 0.18s; box-sizing: border-box; }
        .ob-textarea:focus { border-color: #10b981; box-shadow: 0 0 0 3px rgba(16,185,129,0.12); }
        .ob-textarea::placeholder { color: #94a3b8; }

        /* ── Buttons ── */
        .ob-btn-primary { width: 100%; padding: 13px 24px; background: linear-gradient(135deg, #10b981, #059669); color: white; border: none; border-radius: 10px; font-family: var(--font-dm-sans), sans-serif; font-size: 15px; font-weight: 600; cursor: pointer; transition: all 0.2s; box-shadow: 0 4px 16px rgba(16,185,129,0.3); display: flex; align-items: center; justify-content: center; gap: 6px; }
        .ob-btn-primary:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 8px 24px rgba(16,185,129,0.4); }
        .ob-btn-primary:active { transform: translateY(0); }
        .ob-btn-primary:disabled { opacity: 0.55; cursor: not-allowed; }
        .ob-btn-back { padding: 13px 20px; border: 1.5px solid #e2e8f0; border-radius: 10px; font-family: var(--font-dm-sans), sans-serif; font-size: 14px; font-weight: 600; color: #475569; background: white; cursor: pointer; transition: all 0.18s; }
        .ob-btn-back:hover { border-color: #cbd5e1; background: #f8fafc; }
        .ob-btn-skip { padding: 13px 16px; background: none; border: none; cursor: pointer; font-family: var(--font-dm-sans), sans-serif; font-size: 14px; font-weight: 500; color: #94a3b8; transition: color 0.15s; }
        .ob-btn-skip:hover { color: #64748b; }

        /* ── Org type ── */
        .ob-org-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
        .ob-org-btn { display: flex; flex-direction: column; align-items: flex-start; padding: 12px 14px; border-radius: 12px; border: 1.5px solid #e2e8f0; background: white; cursor: pointer; text-align: left; transition: all 0.18s; }
        .ob-org-btn:hover { border-color: #a7f3d0; background: #f0fdf4; }
        .ob-org-btn.active { border-color: #10b981; background: #f0fdf4; }
        .ob-org-btn-label { font-size: 13px; font-weight: 600; color: #0f172a; }
        .ob-org-btn-label.active { color: #065f46; }
        .ob-org-btn-desc { font-size: 12px; color: #94a3b8; margin-top: 3px; font-weight: 400; }

        /* ── Nonprofit box ── */
        .ob-nonprofit-box { border: 1.5px solid #d1fae5; background: #f0fdf4; border-radius: 14px; padding: 18px; }
        .ob-nonprofit-label { font-size: 11px; font-weight: 700; color: #065f46; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 14px; }

        /* ── File upload ── */
        .ob-file-upload { display: flex; align-items: center; gap: 10px; cursor: pointer; width: 100%; padding: 11px 14px; border: 1.5px solid #e2e8f0; border-radius: 10px; background: white; color: #94a3b8; font-size: 14px; transition: all 0.18s; box-sizing: border-box; font-family: var(--font-dm-sans), sans-serif; }
        .ob-file-upload:hover { border-color: #10b981; background: #f0fdf4; }

        /* ── Color swatches ── */
        .ob-swatch-row { display: flex; flex-wrap: wrap; gap: 10px; }
        .ob-swatch { width: 36px; height: 36px; border-radius: 50%; cursor: pointer; border: none; display: flex; align-items: center; justify-content: center; transition: transform 0.15s; }
        .ob-swatch:hover { transform: scale(1.1); }

        /* ── Done step ── */
        .ob-done-icon { width: 72px; height: 72px; border-radius: 50%; background: #d1fae5; display: flex; align-items: center; justify-content: center; font-size: 36px; margin: 0 auto 16px; }
        .ob-quicklinks { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
        .ob-quicklink { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 18px 12px; background: #f8fafc; border: 1.5px solid #f1f5f9; border-radius: 14px; cursor: pointer; transition: all 0.18s; font-family: var(--font-dm-sans), sans-serif; }
        .ob-quicklink:hover { border-color: #a7f3d0; background: #f0fdf4; }
        .ob-quicklink-emoji { font-size: 22px; }
        .ob-quicklink-label { font-size: 12px; font-weight: 600; color: #475569; }
        .ob-quicklink:hover .ob-quicklink-label { color: #065f46; }

        /* ── Misc ── */
        .ob-hint { font-size: 12px; color: #94a3b8; margin-top: 5px; }
        .ob-error { font-size: 12px; color: #ef4444; background: #fef2f2; border: 1px solid #fecaca; border-radius: 8px; padding: 10px 12px; margin-top: 10px; }
        .ob-spinner { width: 36px; height: 36px; border: 3px solid #d1fae5; border-top-color: #10b981; border-radius: 50%; animation: ob-spin 0.8s linear infinite; }
        @keyframes ob-spin { to { transform: rotate(360deg); } }

        /* ── Ready-checklist popup ── */
        @keyframes ob-ready-fade { from { opacity: 0; } to { opacity: 1; } }
        @keyframes ob-ready-pop  { from { opacity: 0; transform: translateY(12px) scale(0.97); } to { opacity: 1; transform: translateY(0) scale(1); } }
        .ob-ready-overlay { position: fixed; inset: 0; z-index: 100; background: rgba(15, 23, 42, 0.55); backdrop-filter: blur(6px); display: flex; align-items: center; justify-content: center; padding: 24px; animation: ob-ready-fade 0.18s ease; }
        .ob-ready-modal { position: relative; width: 100%; max-width: 540px; background: white; border: 1.5px solid #f1f5f9; border-radius: 20px; padding: 32px 32px 28px; box-shadow: 0 24px 60px rgba(15, 23, 42, 0.18), 0 0 0 1px rgba(16, 185, 129, 0.08); font-family: var(--font-dm-sans), sans-serif; animation: ob-ready-pop 0.22s cubic-bezier(0.16, 1, 0.3, 1); max-height: calc(100vh - 48px); overflow-y: auto; }
        .ob-ready-close { position: absolute; top: 14px; right: 14px; width: 32px; height: 32px; border-radius: 8px; background: #f8fafc; border: 1px solid #e2e8f0; color: #64748b; cursor: pointer; display: flex; align-items: center; justify-content: center; font-size: 18px; line-height: 1; transition: all 0.15s; }
        .ob-ready-close:hover { background: #f1f5f9; color: #0f172a; }
        .ob-ready-icon-wrap { width: 52px; height: 52px; border-radius: 14px; background: linear-gradient(135deg, #d1fae5, #ecfdf5); border: 1px solid #a7f3d0; display: flex; align-items: center; justify-content: center; margin-bottom: 18px; font-size: 26px; }
        .ob-ready-title { font-family: var(--font-playfair), serif; font-size: 26px; font-weight: 600; color: #0f172a; letter-spacing: -0.4px; margin: 0 0 8px; line-height: 1.2; }
        .ob-ready-sub { font-size: 14px; color: #64748b; line-height: 1.6; margin: 0 0 22px; }
        .ob-ready-list { display: flex; flex-direction: column; gap: 10px; margin-bottom: 22px; }
        .ob-ready-item { display: flex; align-items: flex-start; gap: 12px; padding: 12px 14px; background: #f8fafc; border: 1px solid #f1f5f9; border-radius: 10px; }
        .ob-ready-item-icon { width: 32px; height: 32px; border-radius: 8px; background: #d1fae5; display: flex; align-items: center; justify-content: center; flex-shrink: 0; font-size: 16px; }
        .ob-ready-item-title { font-size: 13.5px; font-weight: 600; color: #0f172a; margin-bottom: 2px; }
        .ob-ready-item-desc { font-size: 12.5px; color: #64748b; line-height: 1.5; }
        .ob-ready-item-tag { display: inline-block; font-size: 10px; font-weight: 700; color: #b45309; background: #fef3c7; padding: 1px 7px; border-radius: 99px; margin-left: 6px; vertical-align: middle; letter-spacing: 0.3px; }
        .ob-ready-cta { width: 100%; padding: 13px 24px; border: none; border-radius: 10px; font-size: 14.5px; font-weight: 700; color: white; background: linear-gradient(135deg, #10b981, #059669); cursor: pointer; font-family: var(--font-dm-sans), sans-serif; transition: all 0.18s; display: flex; align-items: center; justify-content: center; gap: 8px; box-shadow: 0 4px 14px rgba(16, 185, 129, 0.3); }
        .ob-ready-cta:hover { transform: translateY(-1px); box-shadow: 0 8px 22px rgba(16, 185, 129, 0.4); }
        .ob-ready-foot { text-align: center; margin: 12px 0 0; font-size: 12px; color: #94a3b8; }
      `}</style>

      <div className="ob-page">
        {showReadyPopup && (
          <div
            className="ob-ready-overlay"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ob-ready-title"
            onClick={() => setShowReadyPopup(false)}
          >
            <div className="ob-ready-modal" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="ob-ready-close"
                aria-label="Close"
                onClick={() => setShowReadyPopup(false)}
              >
                ×
              </button>

              <div className="ob-ready-icon-wrap">📋</div>

              <h2 id="ob-ready-title" className="ob-ready-title">Before you start — a quick checklist</h2>
              <p className="ob-ready-sub">
                Setup takes about 10–15 minutes. Have these handy so you can finish in one sitting.
              </p>

              <div className="ob-ready-list">
                <div className="ob-ready-item">
                  <div className="ob-ready-item-icon">🏢</div>
                  <div>
                    <div className="ob-ready-item-title">Organization name and type</div>
                    <div className="ob-ready-item-desc">Nonprofit, community group, corporate, government, or educational.</div>
                  </div>
                </div>

                <div className="ob-ready-item">
                  <div className="ob-ready-item-icon">📄</div>
                  <div>
                    <div className="ob-ready-item-title">
                      EIN and IRS Determination Letter
                      <span className="ob-ready-item-tag">501(c)(3) ONLY</span>
                    </div>
                    <div className="ob-ready-item-desc">Your EIN (e.g. 12-3456789) and a PDF of your IRS letter to verify nonprofit status.</div>
                  </div>
                </div>

                <div className="ob-ready-item">
                  <div className="ob-ready-item-icon">🎨</div>
                  <div>
                    <div className="ob-ready-item-title">Brand details (optional)</div>
                    <div className="ob-ready-item-desc">An accent color and a short welcome message for your volunteers.</div>
                  </div>
                </div>

                <div className="ob-ready-item">
                  <div className="ob-ready-item-icon">📅</div>
                  <div>
                    <div className="ob-ready-item-title">Your first event details (optional)</div>
                    <div className="ob-ready-item-desc">Title, date, and location — you can also skip this and add events later.</div>
                  </div>
                </div>

                <div className="ob-ready-item">
                  <div className="ob-ready-item-icon">⏱️</div>
                  <div>
                    <div className="ob-ready-item-title">~15 minutes of focus</div>
                    <div className="ob-ready-item-desc">You can come back if you need to — your progress is saved as you go.</div>
                  </div>
                </div>
              </div>

              <button
                type="button"
                className="ob-ready-cta"
                onClick={() => setShowReadyPopup(false)}
              >
                I'm ready — let's go →
              </button>
              <p className="ob-ready-foot">No credit card required · 30-day free trial</p>
            </div>
          </div>
        )}

        <div className="ob-shell">

          {/* Top bar */}
          <div className="ob-topbar">
            <div className="ob-logo">
              <img src="/vf-logo-full.png" style={{ width: 160, height: 'auto' }} alt="VolunteerFlow" />
            </div>
            <div className="ob-progress-track">
              <div className="ob-progress-fill" style={{ width: `${pct}%` }} />
            </div>
            <span className="ob-step-label">Step {stepIndex + 1} of {STEPS.length}</span>
          </div>

          {/* Background mesh */}
          <div className="ob-mesh" />

          {/* Content */}
          <div className="ob-content">
            <div className="ob-card">
              {step === 'org' && (
                <OrgStep onNext={(name, _type, _ein, _file) => { setOrgName(name); setStep('branding'); }} />
              )}
              {step === 'branding' && (
                <BrandingStep orgName={orgName} onNext={() => setStep('done')} onBack={() => setStep('org')} />
              )}
              {step === 'done' && (
                <DoneStep orgName={orgName} onFinish={markComplete} />
              )}
            </div>
          </div>

        </div>
      </div>
    </>
  );
}
