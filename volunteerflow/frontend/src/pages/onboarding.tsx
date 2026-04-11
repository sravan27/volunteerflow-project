import { useState, useEffect } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { api } from '@/lib/api';

// ─── Types ────────────────────────────────────────────────────────────────────

type Step = 'org' | 'branding' | 'event' | 'invite' | 'done';

const STEPS: Step[] = ['org', 'branding', 'event', 'invite', 'done'];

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

// ─── Helpers ──────────────────────────────────────────────────────────────────

const inputCls = 'w-full px-3 py-2.5 text-sm border border-neutral-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none placeholder-neutral-400 transition-colors';

function ProgressBar({ step }: { step: Step }) {
  const idx = STEPS.indexOf(step);
  const pct = Math.round((idx / (STEPS.length - 1)) * 100);
  return (
    <div className="w-full h-1 bg-neutral-100 rounded-full overflow-hidden">
      <div className="h-full bg-blue-500 rounded-full transition-all duration-500" style={{ width: `${pct}%` }} />
    </div>
  );
}

// ─── Step 1: Org Setup ────────────────────────────────────────────────────────

function OrgStep({ onNext }: { onNext: (orgName: string, orgType: string, einNumber: string, taxFile: File | null) => void }) {
  const stored = typeof window !== 'undefined' ? JSON.parse(sessionStorage.getItem('vf_user') || '{}') : {};
  const [orgName,   setOrgName]   = useState(stored.orgName || '');
  const [orgType,   setOrgType]   = useState('nonprofit');
  const [einNumber, setEinNumber] = useState('');
  const [taxFile,   setTaxFile]   = useState<File | null>(null);
  const [saving,    setSaving]    = useState(false);

  const ORG_TYPES = [
    { value: 'nonprofit',  label: '🏛️  Nonprofit',         desc: 'Registered 501(c)(3) or charitable organization' },
    { value: 'community',  label: '🤝  Community group',   desc: 'Local club, neighborhood association, or informal group' },
    { value: 'corporate',  label: '🏢  Corporate',         desc: 'Company-run volunteering or CSR program' },
    { value: 'government', label: '🏛️  Government',        desc: 'Municipal, county, or public sector body' },
    { value: 'education',  label: '🎓  Educational',       desc: 'School, university, or academic institution' },
    { value: 'other',      label: '✨  Other',             desc: 'Another type of volunteer organization' },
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
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-neutral-900 mb-1">Welcome to VolunteerFlow!</h2>
        <p className="text-neutral-500 text-sm">Let's get your organization set up. This takes about 2 minutes.</p>
      </div>

      <div>
        <label className="block text-xs font-semibold text-neutral-600 mb-1.5 uppercase tracking-wide">Organization name</label>
        <input
          value={orgName}
          onChange={e => setOrgName(e.target.value)}
          placeholder="e.g. Riverside Volunteer Network"
          className={inputCls}
          autoFocus
        />
      </div>

      <div>
        <label className="block text-xs font-semibold text-neutral-600 mb-2 uppercase tracking-wide">Organization type</label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {ORG_TYPES.map(t => (
            <button
              key={t.value}
              type="button"
              onClick={() => {
                setOrgType(t.value);
                if (t.value !== 'nonprofit') {
                  setEinNumber('');
                  setTaxFile(null);
                }
              }}
              className={`flex flex-col items-start px-3 py-2.5 rounded-xl border text-left transition-all text-sm ${
                orgType === t.value
                  ? 'border-blue-500 bg-blue-50 text-blue-800'
                  : 'border-neutral-200 hover:border-neutral-300 hover:bg-neutral-50 text-neutral-700'
              }`}
            >
              <span className="font-semibold">{t.label}</span>
              <span className="text-xs text-neutral-400 mt-0.5 font-normal">{t.desc}</span>
            </button>
          ))}
        </div>
      </div>

      {orgType === 'nonprofit' && (
        <div className="space-y-3 border border-blue-100 bg-blue-50 rounded-xl p-4">
          <p className="text-xs font-semibold text-blue-700 uppercase tracking-wide">501(c) Nonprofit Details</p>

          <div>
            <label htmlFor="ein-number" className="block text-xs font-semibold text-neutral-600 mb-1.5 uppercase tracking-wide">EIN / 501(c) Number</label>
            <input
              id="ein-number"
              value={einNumber}
              onChange={e => setEinNumber(e.target.value)}
              placeholder="e.g. 12-3456789"
              className={inputCls}
            />
          </div>

          <div>
            <label htmlFor="tax-form-upload" className="block text-xs font-semibold text-neutral-600 mb-1.5 uppercase tracking-wide">IRS Determination Letter</label>
            <label htmlFor="tax-form-upload" className="flex items-center gap-3 cursor-pointer w-full px-3 py-2.5 text-sm border border-neutral-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-700 text-neutral-500 hover:bg-neutral-50 transition-colors">
              <svg className="w-4 h-4 shrink-0 text-neutral-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
              </svg>
              <span className="truncate">{taxFile ? taxFile.name : 'Choose file (PDF, JPG, PNG)'}</span>
              <input
                id="tax-form-upload"
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                className="sr-only"
                onChange={e => setTaxFile(e.target.files?.[0] ?? null)}
              />
            </label>
          </div>

          <p className="text-xs text-neutral-400">You can also upload this later in Settings.</p>
        </div>
      )}

      <button
        onClick={handleNext}
        disabled={!orgName.trim() || saving}
        className="w-full py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold rounded-xl transition-colors"
      >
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
        // Also persist accent color locally so AppearanceInit picks it up immediately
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
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-neutral-900 mb-1">Customize your portal</h2>
        <p className="text-neutral-500 text-sm">This is what your volunteers will see when they sign up.</p>
      </div>

      <div>
        <label className="block text-xs font-semibold text-neutral-600 mb-2 uppercase tracking-wide">Accent color</label>
        <div className="flex flex-wrap gap-2">
          {ACCENT_OPTIONS.map(a => (
            <button
              key={a.value}
              type="button"
              onClick={() => setColor(a.value)}
              title={a.name}
              className={`w-9 h-9 rounded-full flex items-center justify-center transition-all ${color === a.value ? 'ring-2 ring-offset-2 ring-neutral-400 scale-110' : 'hover:scale-105'}`}
              style={{ backgroundColor: a.hex }}
            >
              {color === a.value && (
                <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              )}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold text-neutral-600 mb-1.5 uppercase tracking-wide">Welcome message</label>
        <textarea
          value={welcome}
          onChange={e => setWelcome(e.target.value)}
          rows={3}
          className={`${inputCls} resize-none`}
          placeholder="Introduce your organization to volunteers…"
        />
        <p className="text-xs text-neutral-400 mt-1">Shown at the top of your volunteer portal.</p>
      </div>

      <div className="flex gap-3">
        <button onClick={onBack} className="flex-1 py-3 border border-neutral-300 hover:bg-neutral-50 text-neutral-700 font-semibold rounded-xl transition-colors text-sm">
          ← Back
        </button>
        <button
          onClick={handleNext}
          disabled={saving}
          className="flex-[2] py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold rounded-xl transition-colors"
        >
          {saving ? 'Saving…' : 'Continue →'}
        </button>
      </div>
    </div>
  );
}

// ─── Step 3: First Event ──────────────────────────────────────────────────────

function EventStep({ onNext, onSkip, onBack }: { onNext: () => void; onSkip: () => void; onBack: () => void }) {
  const [title, setTitle]     = useState('');
  const [date, setDate]       = useState('');
  const [location, setLocation] = useState('');
  const [saving, setSaving]   = useState(false);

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
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-neutral-900 mb-1">Create your first event</h2>
        <p className="text-neutral-500 text-sm">Give volunteers something to sign up for. You can add more details later.</p>
      </div>

      <div className="space-y-3">
        <div>
          <label className="block text-xs font-semibold text-neutral-600 mb-1.5 uppercase tracking-wide">Event title *</label>
          <input value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Community Food Drive" className={inputCls} autoFocus />
        </div>
        <div>
          <label className="block text-xs font-semibold text-neutral-600 mb-1.5 uppercase tracking-wide">Date</label>
          <input type="date" value={date} onChange={e => setDate(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label className="block text-xs font-semibold text-neutral-600 mb-1.5 uppercase tracking-wide">Location</label>
          <input value={location} onChange={e => setLocation(e.target.value)} placeholder="e.g. 123 Main St, City Hall" className={inputCls} />
        </div>
      </div>

      <div className="flex gap-3">
        <button onClick={onBack} className="py-3 px-4 border border-neutral-300 hover:bg-neutral-50 text-neutral-700 font-semibold rounded-xl transition-colors text-sm">
          ← Back
        </button>
        <button
          onClick={handleCreate}
          disabled={!title.trim() || saving}
          className="flex-1 py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold rounded-xl transition-colors"
        >
          {saving ? 'Creating…' : 'Create Event →'}
        </button>
        <button onClick={onSkip} className="py-3 px-4 text-neutral-400 hover:text-neutral-600 font-medium text-sm transition-colors">
          Skip
        </button>
      </div>
    </div>
  );
}

// ─── Step 4: Invite Volunteers ────────────────────────────────────────────────

function InviteStep({ onNext, onBack }: { onNext: () => void; onBack: () => void }) {
  const [emails, setEmails]     = useState('');
  const [sending, setSending]   = useState(false);
  const [sent, setSent]         = useState(false);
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
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-neutral-900 mb-1">Invite your volunteers</h2>
        <p className="text-neutral-500 text-sm">Send them a link to sign up on your portal. You can always invite more later.</p>
      </div>

      <div>
        <label className="block text-xs font-semibold text-neutral-600 mb-1.5 uppercase tracking-wide">Email addresses</label>
        <textarea
          value={emails}
          onChange={e => { setEmails(e.target.value); setSendError(''); }}
          rows={4}
          placeholder="jane@example.com&#10;john@example.com&#10;…"
          className={`${inputCls} resize-none font-mono`}
        />
        <p className="text-xs text-neutral-400 mt-1">Separate multiple emails with a new line, comma, or semicolon.</p>
        {sendError && (
          <p className="text-xs text-red-600 mt-2">{sendError}</p>
        )}
      </div>

      <div className="flex gap-3">
        <button onClick={onBack} className="py-3 px-4 border border-neutral-300 hover:bg-neutral-50 text-neutral-700 font-semibold rounded-xl transition-colors text-sm">
          ← Back
        </button>
        <button
          onClick={handleSend}
          disabled={!emails.trim() || sending || sent}
          className="flex-1 py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold rounded-xl transition-colors"
        >
          {sent ? '✓ Invites sent!' : sending ? 'Sending…' : 'Send Invites →'}
        </button>
        <button onClick={onNext} className="py-3 px-4 text-neutral-400 hover:text-neutral-600 font-medium text-sm transition-colors">
          Skip
        </button>
      </div>
    </div>
  );
}

// ─── Step 5: Done ─────────────────────────────────────────────────────────────

function DoneStep({ orgName, onFinish }: { orgName: string; onFinish: (href?: string) => void }) {
  const QUICK_LINKS = [
    { label: 'Add volunteers',    href: '/people',      emoji: '👥' },
    { label: 'Create an event',   href: '/events',      emoji: '📅' },
    { label: 'Set up portal',     href: '/portal',      emoji: '🌐' },
    { label: 'Explore settings',  href: '/settings',    emoji: '⚙️' },
  ];

  return (
    <div className="space-y-6 text-center">
      <div className="flex flex-col items-center gap-3">
        <div className="w-20 h-20 rounded-full bg-green-100 flex items-center justify-center text-4xl">🎉</div>
        <h2 className="text-2xl font-bold text-neutral-900">You're all set, {orgName || 'there'}!</h2>
        <p className="text-neutral-500 text-sm max-w-sm">
          Your organization is ready to go. Here are a few things you can do next.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {QUICK_LINKS.map(l => (
          <button
            key={l.href}
            type="button"
            onClick={() => onFinish(l.href)}
            className="flex flex-col items-center gap-2 p-4 bg-neutral-50 hover:bg-blue-50 border border-neutral-200 hover:border-blue-200 rounded-xl transition-all group"
          >
            <span className="text-2xl">{l.emoji}</span>
            <span className="text-xs font-semibold text-neutral-700 group-hover:text-blue-700">{l.label}</span>
          </button>
        ))}
      </div>

      <button
        onClick={() => onFinish()}
        className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl transition-colors"
      >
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

  useEffect(() => {
    // Auth guard — redirect if not logged in (cookie auth; vf_user is the UI signal)
    if (!sessionStorage.getItem('vf_user')) { router.replace('/'); return; }
    // If already completed, go to dashboard
    try {
      const user = JSON.parse(sessionStorage.getItem('vf_user') || '{}');
      if (user.onboardingCompleted === true) { router.replace('/dashboard'); return; }
      if (user.orgName) setOrgName(user.orgName);
    } catch { /* ignore */ }
    setReady(true);
  }, [router]);

  const markComplete = async (href = '/') => {
    try {
      await api.post('/onboarding/complete', {});
      // Update stored user so Layout won't re-redirect
      try {
        const user = JSON.parse(sessionStorage.getItem('vf_user') || '{}');
        sessionStorage.setItem('vf_user', JSON.stringify({ ...user, onboardingCompleted: true }));
      } catch { /* ignore */ }
    } catch { /* non-blocking */ }
    router.replace(href);
  };

  if (!ready) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-neutral-50">
        <div className="w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const stepIndex = STEPS.indexOf(step);

  return (
    <>
      <Head><title>Setup — VolunteerFlow</title></Head>

      <div className="min-h-screen bg-neutral-50 flex flex-col">
        {/* Top bar */}
        <div className="h-14 bg-white border-b border-neutral-200 flex items-center px-6 gap-4">
          <div className="flex items-center gap-2 shrink-0">
            <div className="w-7 h-7 rounded-lg bg-blue-600 flex items-center justify-center">
              <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0" />
              </svg>
            </div>
            <span className="text-sm font-bold text-neutral-800">VolunteerFlow</span>
          </div>
          <div className="flex-1">
            <ProgressBar step={step} />
          </div>
          <span className="text-xs text-neutral-400 shrink-0">Step {stepIndex + 1} of {STEPS.length}</span>
        </div>

        {/* Content */}
        <div className="flex-1 flex items-start justify-center px-4 py-12">
          <div className="w-full max-w-lg bg-white rounded-2xl shadow-sm border border-neutral-200 p-8">
            {step === 'org' && (
              // einNumber and taxFile are uploaded inside OrgStep's handleNext before onNext fires — unused here
              <OrgStep onNext={(name, _type, _ein, _file) => { setOrgName(name); setStep('branding'); }} />
            )}
            {step === 'branding' && (
              <BrandingStep
                orgName={orgName}
                onNext={() => setStep('event')}
                onBack={() => setStep('org')}
              />
            )}
            {step === 'event' && (
              <EventStep
                onNext={() => setStep('invite')}
                onSkip={() => setStep('invite')}
                onBack={() => setStep('branding')}
              />
            )}
            {step === 'invite' && (
              <InviteStep
                onNext={() => setStep('done')}
                onBack={() => setStep('event')}
              />
            )}
            {step === 'done' && (
              <DoneStep orgName={orgName} onFinish={markComplete} />
            )}
          </div>
        </div>
      </div>
    </>
  );
}
