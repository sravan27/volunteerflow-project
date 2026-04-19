import { useState, useRef, useEffect } from 'react';
import Head from 'next/head';
import PublicNav from '@/components/PublicNav';
import PublicFooter from '@/components/PublicFooter';
import {
  Users, Bell, BarChart2, CheckCircle, ArrowRight,
  Star, Zap, Clock, Heart, Shield,
  TrendingUp, Settings,
} from 'lucide-react';

const styles = `

  .lp { font-family: var(--font-dm-sans), sans-serif; color: #0f172a; }
  .lp-display { font-family: var(--font-playfair), serif; }

  /* Hero */
  .hero-bg {
    background: #060a14;
    position: relative;
    overflow: hidden;
  }
  .hero-mesh {
    position: absolute; inset: 0; pointer-events: none;
    background:
      radial-gradient(ellipse at 20% 50%, rgba(16,185,129,0.10) 0%, transparent 55%),
      radial-gradient(ellipse at 80% 20%, rgba(16,185,129,0.05) 0%, transparent 45%);
  }
  .hero-grid {
    position: absolute; inset: 0; pointer-events: none;
    background-image: linear-gradient(rgba(255,255,255,0.02) 1px, transparent 1px),
                      linear-gradient(90deg, rgba(255,255,255,0.02) 1px, transparent 1px);
    background-size: 40px 40px;
    mask-image: radial-gradient(ellipse at 50% 0%, black 0%, transparent 70%);
  }

  /* Hero content */
  .hero-badge {
    display: inline-flex; align-items: center; gap: 6px;
    background: rgba(16,185,129,0.10);
    border: 1px solid rgba(16,185,129,0.25);
    border-radius: 9999px;
    padding: 4px 12px;
    font-size: 11px; font-weight: 700;
    color: #34d399;
    margin-bottom: 24px;
    text-transform: uppercase; letter-spacing: 0.3px;
  }
  .hero-badge-dot { width: 5px; height: 5px; border-radius: 50%; background: #10b981; animation: pulse-dot 2s infinite; }
  @keyframes pulse-dot { 0%, 100% { opacity: 1; } 50% { opacity: 0.4; } }

  .hero-h1 {
    font-family: var(--font-playfair), serif;
    font-size: clamp(38px, 5.5vw, 60px);
    font-weight: 400;
    color: white;
    line-height: 1.02;
    letter-spacing: -1.5px;
    margin-bottom: 20px;
  }
  .hero-h1 em { color: #10b981; font-style: italic; }
  .hero-h1 span { color: rgba(255,255,255,0.45); }

  .hero-sub {
    font-size: 18px; font-weight: 400;
    color: rgba(255,255,255,0.78);
    line-height: 1.65;
    max-width: 540px;
    margin-bottom: 40px;
  }

  .hero-actions { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
  .btn-hero-primary {
    padding: 10px 24px;
    border: none; border-radius: 9999px;
    font-size: 15px; font-weight: 600;
    color: white;
    background: #10b981;
    cursor: pointer; font-family: var(--font-dm-sans), sans-serif;
    transition: transform 0.3s cubic-bezier(0.16, 1, 0.3, 1), background 0.2s;
    display: inline-flex; align-items: center; gap: 8px;
    text-decoration: none;
  }
  .btn-hero-primary:hover { transform: translateY(-2px); background: #059669; }
  .btn-hero-primary:active { transform: translateY(1px) scale(0.98); }
  .btn-hero-secondary {
    padding: 10px 20px;
    border: 1.5px solid rgba(255,255,255,0.15);
    border-radius: 9999px;
    font-size: 15px; font-weight: 600;
    color: rgba(255,255,255,0.75);
    background: transparent;
    cursor: pointer; font-family: var(--font-dm-sans), sans-serif;
    transition: all 0.2s;
    display: inline-flex; align-items: center; gap: 8px;
    text-decoration: none;
  }
  .btn-hero-secondary:hover { border-color: rgba(255,255,255,0.35); color: white; }
  .hero-microcopy {
    margin-top: 16px;
    display: flex; align-items: center; gap: 20px;
    flex-wrap: wrap;
  }
  .hero-micro-item {
    display: flex; align-items: center; gap: 6px;
    font-size: 13px; font-weight: 500;
    color: rgba(255,255,255,0.4);
  }
  .hero-micro-item svg { color: #10b981; }

  /* Audience chips */
  .hero-audience {
    display: flex; align-items: center; gap: 8px;
    flex-wrap: wrap;
    margin-bottom: 36px;
  }
  .hero-audience-label {
    font-size: 12px; font-weight: 500;
    color: rgba(255,255,255,0.3);
    margin-right: 4px;
  }
  .hero-audience-chip {
    font-size: 12px; font-weight: 600;
    color: rgba(255,255,255,0.5);
    background: rgba(255,255,255,0.06);
    border: 1px solid rgba(255,255,255,0.1);
    border-radius: 99px;
    padding: 4px 12px;
    letter-spacing: 0.2px;
  }

  /* Dashboard mockup */
  .dashboard-mockup {
    background: #0d1420;
    border: 1px solid rgba(255,255,255,0.08);
    border-radius: 16px;
    overflow: hidden;
    box-shadow: 0 40px 80px rgba(0,0,0,0.5), 0 0 0 1px rgba(16,185,129,0.08);
  }
  .mockup-bar {
    background: #060a14;
    border-bottom: 1px solid rgba(255,255,255,0.06);
    padding: 12px 16px;
    display: flex; align-items: center; gap: 8px;
  }
  .mockup-dot { width: 10px; height: 10px; border-radius: 50%; }
  .mockup-body { padding: 16px; display: flex; flex-direction: column; gap: 12px; }
  .mockup-panel {
    background: rgba(255,255,255,0.04);
    border: 1px solid rgba(255,255,255,0.06);
    border-radius: 10px; padding: 14px;
  }
  .mockup-panel-title { font-size: 11px; font-weight: 700; color: rgba(255,255,255,0.4); text-transform: uppercase; letter-spacing: 0.6px; margin-bottom: 10px; }
  .mockup-event-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
  .mockup-event-name { font-size: 13px; font-weight: 700; color: rgba(255,255,255,0.9); }
  .mockup-event-date { font-size: 11px; color: rgba(255,255,255,0.4); margin-top: 2px; }
  .mockup-progress-bar { height: 5px; background: rgba(255,255,255,0.08); border-radius: 99px; margin: 10px 0 8px; overflow: hidden; }
  .mockup-progress-fill { height: 100%; background: #10b981; border-radius: 99px; width: 67%; }
  .mockup-slot-label { font-size: 11px; color: rgba(255,255,255,0.4); display: flex; justify-content: space-between; }
  .mockup-slot-green { color: #10b981; font-weight: 600; }
  .mockup-row { display: flex; align-items: center; gap: 10px; padding: 7px 0; border-bottom: 1px solid rgba(255,255,255,0.04); }
  .mockup-row:last-child { border: none; }
  .mockup-avatar { width: 26px; height: 26px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 10px; font-weight: 700; color: white; flex-shrink: 0; }
  .mockup-name { font-size: 12px; font-weight: 600; color: rgba(255,255,255,0.8); flex: 1; }

  /* Sections */
  .section { padding: 80px 0; }
  .section-sm { padding: 64px 0; }
  .container { max-width: 1120px; margin: 0 auto; padding: 0 24px; }
  .section-eyebrow {
    display: inline-flex; align-items: center; gap: 6px;
    font-size: 11px; font-weight: 700;
    color: #94a3b8;
    text-transform: uppercase; letter-spacing: 1.2px;
    margin-bottom: 14px;
  }
  .section-h2 {
    font-family: var(--font-playfair), serif;
    font-size: clamp(28px, 4vw, 40px);
    font-weight: 400; color: #0f172a;
    letter-spacing: -1px; line-height: 1.08;
    margin-bottom: 14px;
  }
  .section-h2 em { color: #10b981; font-style: italic; }
  .section-sub {
    font-size: 17px; color: #64748b;
    line-height: 1.65; max-width: 520px;
  }


  /* Benefit cards */
  .benefit-card {
    background: white;
    border: 1.5px solid #f1f5f9;
    border-radius: 20px;
    padding: 32px;
    transition: border-color 0.2s, box-shadow 0.2s, transform 0.2s;
  }
  .benefit-card:hover { border-color: rgba(16,185,129,0.3); box-shadow: none; transform: translateY(-3px); }
  .benefit-icon {
    width: 52px; height: 52px; border-radius: 14px;
    display: flex; align-items: center; justify-content: center;
    margin-bottom: 20px;
  }
  .benefit-title { font-size: 18px; font-weight: 700; color: #0f172a; margin-bottom: 8px; }
  .benefit-desc { font-size: 15px; color: #64748b; line-height: 1.6; }

  /* Alternating benefit rows */
  .benefit-row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 80px;
    align-items: center;
    padding: 64px 0;
    border-bottom: 1px solid #f1f5f9;
  }
  .benefit-row:last-child { border-bottom: none; }
  .benefit-row-text {}
  .benefit-row-title {
    font-family: var(--font-playfair), serif;
    font-size: clamp(26px, 3vw, 36px);
    font-weight: 600;
    color: #0f172a;
    line-height: 1.2;
    letter-spacing: -0.3px;
    margin-bottom: 16px;
  }
  .benefit-row-desc {
    font-size: 17px;
    color: #64748b;
    line-height: 1.7;
    max-width: 440px;
  }
  .benefit-row-visual {
    display: flex;
    align-items: center;
    justify-content: center;
    background: #f8fafc;
    border: 1.5px solid #f1f5f9;
    border-radius: 24px;
    padding: 48px 40px;
    min-height: 200px;
  }
  .benefit-row-icon-cluster {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
  }
  .benefit-row-icon-main {
    width: 72px; height: 72px;
    border-radius: 20px;
    display: flex; align-items: center; justify-content: center;
  }
  .benefit-row-icon-label {
    font-size: 13px;
    font-weight: 600;
    color: #94a3b8;
    letter-spacing: 0.2px;
  }
  @media (max-width: 900px) {
    .benefit-row { grid-template-columns: 1fr; gap: 32px; padding: 48px 0; }
    .benefit-row-visual { min-height: 140px; padding: 32px 24px; }
  }

  /* Use cases */
  .usecase-tab {
    padding: 10px 22px; border-radius: 99px;
    font-size: 14px; font-weight: 600;
    cursor: pointer; border: 1.5px solid #e2e8f0;
    background: white; color: #64748b;
    font-family: var(--font-dm-sans), sans-serif;
    transition: all 0.18s;
  }
  .usecase-tab.active { background: #0f172a; color: white; border-color: #0f172a; }
  .usecase-panel { display: none; }
  .usecase-panel.active { display: grid; }

  /* Feature list */
  .feature-item {
    display: flex; gap: 20px;
    padding: 28px 0;
    border-bottom: 1px solid #f1f5f9;
  }
  .feature-item:last-child { border: none; }
  .feature-icon-wrap {
    width: 48px; height: 48px; border-radius: 12px;
    display: flex; align-items: center; justify-content: center;
    flex-shrink: 0;
  }

  /* How it works */
  .step-num {
    width: 40px; height: 40px; border-radius: 50%;
    background: #060a14; color: white;
    border: 1px solid rgba(255,255,255,0.12);
    font-family: var(--font-playfair), serif;
    font-size: 18px; font-weight: 400;
    display: flex; align-items: center; justify-content: center;
    flex-shrink: 0;
    position: relative; z-index: 1;
  }
  .step-connector {
    width: 2px; background: #f1f5f9;
    flex: 1; margin: 8px auto;
  }

  /* Testimonials */
  .testimonial-card {
    background: white; border: 1.5px solid #f1f5f9;
    border-radius: 20px; padding: 32px;
    position: relative;
  }
  .testimonial-quote {
    font-size: 16px; color: #334155; line-height: 1.7;
    margin-bottom: 24px;
    font-style: italic;
  }
  .testimonial-author { font-size: 14px; font-weight: 700; color: #0f172a; }
  .testimonial-role { font-size: 13px; color: #94a3b8; margin-top: 2px; }

  /* Final CTA */
  .final-cta-bg {
    background: #060a14;
    position: relative; overflow: hidden;
  }
  .final-cta-bg::before {
    content: '';
    position: absolute; inset: 0;
    background: radial-gradient(ellipse at 50% 100%, rgba(16,185,129,0.12) 0%, transparent 60%);
    pointer-events: none;
  }

  /* Footer */
  .footer { background: #060a14; }
  .footer-link { font-size: 12px; color: rgba(255,255,255,0.4); text-decoration: none; transition: color 0.15s; display: block; margin-bottom: 8px; }
  .footer-link:hover { color: rgba(255,255,255,0.75); }
  .footer-col-title { font-size: 10px; font-weight: 700; color: rgba(255,255,255,0.25); text-transform: uppercase; letter-spacing: 1px; margin-bottom: 14px; }

  /* Animations */
  @keyframes fade-up { from { opacity: 0; transform: translateY(24px); } to { opacity: 1; transform: translateY(0); } }
  .fade-up { animation: fade-up 0.6s ease both; }
  .fade-up-1 { animation: fade-up 0.6s ease 0.1s both; }
  .fade-up-2 { animation: fade-up 0.6s ease 0.2s both; }
  .fade-up-3 { animation: fade-up 0.6s ease 0.3s both; }

  /* Buttons */
  .btn-primary {
    display: inline-flex; align-items: center; gap: 8px;
    padding: 10px 22px; background: #10b981;
    border: none; border-radius: 9999px;
    font-size: 14px; font-weight: 600; color: white;
    cursor: pointer; font-family: var(--font-dm-sans), sans-serif;
    transition: background 0.2s, transform 0.3s cubic-bezier(0.16, 1, 0.3, 1); text-decoration: none;
  }
  .btn-primary:hover { background: #059669; transform: translateY(-2px); }
  .btn-primary:active { transform: translateY(1px) scale(0.98); }
  .btn-outline-dark {
    padding: 10px 20px; border: 1.5px solid rgba(255,255,255,0.15); border-radius: 9999px;
    font-size: 14px; font-weight: 600; color: rgba(255,255,255,0.7);
    background: transparent;
    cursor: pointer; font-family: var(--font-dm-sans), sans-serif;
    transition: all 0.18s;
    display: inline-flex; align-items: center; gap: 8px;
    text-decoration: none;
  }
  .btn-outline-dark:hover { border-color: rgba(255,255,255,0.35); color: white; }

  /* ── Responsive layout helpers ─────────────────────────────────────────── */
  .lp-grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 60px; align-items: center; }
  .lp-grid-2-start { display: grid; grid-template-columns: 1fr 1fr; gap: 80px; align-items: start; }
  .lp-grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 40px; }

  /* ── Trust bar ───────────────────────────────────────────────────────── */
  .trust-bar-divider { width: 1px; background: #e2e8f0; align-self: stretch; }

  @media (max-width: 900px) {
    .hero-h1 { font-size: 40px; letter-spacing: -0.8px; }
    .hero-sub { font-size: 16px; }
    .lp-grid-2, .lp-grid-2-start { grid-template-columns: 1fr; gap: 48px; }
    .lp-grid-3 { grid-template-columns: 1fr 1fr; gap: 32px; }
    .lp-feat-sticky { position: static !important; }
    .dashboard-mockup { max-width: 480px !important; margin: 0 auto; }
    .section { padding: 64px 0; }
  }
  @media (max-width: 560px) {
    .hero-mockup-col { display: none; }
  }
  @media (max-width: 600px) {
    .hero-h1 { font-size: 34px; }
    .hero-sub { font-size: 15px; }
    .hero-actions { flex-direction: column; align-items: flex-start; }
    .hero-microcopy { flex-direction: column; align-items: flex-start; gap: 8px; }
    .lp-grid-3 { grid-template-columns: 1fr; gap: 28px; }
    .section { padding: 52px 0; }
    .trust-bar-divider { display: none; }
    .usecase-right-panel { display: none; }
  }
`;

const BENEFITS = [
  {
    icon: Clock,
    color: '#dbeafe',
    iconColor: '#3b82f6',
    title: 'Save hours every week',
    desc: 'Automate the manual work — scheduling reminders, application reviews, and status updates happen automatically so you can focus on your mission.',
  },
  {
    icon: Users,
    color: 'rgba(16,185,129,0.08)',
    iconColor: '#10b981',
    title: 'One place for everything',
    desc: 'Volunteer profiles, event schedules, applications, and communication all live in a single organized platform. No more spreadsheets.',
  },
  {
    icon: Bell,
    color: '#fef3c7',
    iconColor: '#f59e0b',
    title: 'Automated reminders, zero manual follow-up',
    desc: 'Set it up once and VolunteerFlow handles the rest — shift reminders, application status updates, and team announcements go out automatically, every time.',
  },
  {
    icon: TrendingUp,
    color: '#ede9fe',
    iconColor: '#8b5cf6',
    title: "Prove your program's impact",
    desc: 'Track volunteer hours, participation rates, and engagement trends in real time. Generate the reports that show funders and stakeholders exactly what you\'ve accomplished.',
  },
];

const USE_CASES = [
  {
    id: 'nonprofits',
    label: 'Nonprofits',
    headline: 'Scale your impact without scaling your overhead',
    body: "Whether you're running food drives, mentorship programs, or community outreach — VolunteerFlow gives you the tools to coordinate large volunteer teams without the chaos. Onboard new volunteers fast, track participation, and report your impact with ease.",
    stats: [
      { val: '73%', label: 'less time spent on admin' },
      { val: '2×', label: 'faster volunteer onboarding' },
      { val: '100%', label: 'audit-ready reporting' },
    ],
    features: [
      'Volunteer self-service portal',
      'Automated application approvals',
      'Custom intake forms & waivers',
      'Impact reporting for grant applications',
      'Multi-program management',
    ],
  },
  {
    id: 'events',
    label: 'Event Teams',
    headline: 'Run flawless events with a coordinated volunteer team',
    body: 'Managing event-day volunteers across multiple shifts, roles, and locations is a logistical challenge. VolunteerFlow handles shift scheduling, check-ins, communications, and real-time updates — so your team shows up prepared and your event runs smoothly.',
    stats: [
      { val: '50%', label: 'fewer no-shows' },
      { val: '3min', label: 'average check-in time' },
      { val: '0', label: 'missed communications' },
    ],
    features: [
      'Multi-shift scheduling & assignments',
      'Automated shift reminders & confirmations',
      'Real-time check-in tracking',
      'Volunteer role & location management',
      'Post-event hours & impact reporting',
    ],
  },
  {
    id: 'schools',
    label: 'Schools & Churches',
    headline: 'Build a thriving volunteer community',
    body: 'Schools and faith communities rely on deeply engaged, trusted volunteers. VolunteerFlow makes it easy to manage background checks, certifications, recurring schedules, and communication — all within a platform your entire community will love using.',
    stats: [
      { val: '3min', label: 'average check-in time' },
      { val: '60%', label: 'higher volunteer retention' },
      { val: '15min', label: 'setup time' },
    ],
    features: [
      'Background check & vetting management',
      'Recurring schedule coordination',
      'Safe volunteer certification tracking',
      'Family & group volunteer signups',
      'Private community portal',
    ],
  },
];


// ─── TESTIMONIALS ─────────────────────────────────────────────────────────────
// To add a review, copy one of the template objects below into the array.
//
// Template:
// {
//   quote:  "Paste the customer's exact quote here.",
//   author: 'First Last',
//   role:   'Job Title, Organization Name',
//   avatar: 'FL',           // two initials shown in the avatar circle
//   color:  '#10b981',      // avatar background — pick any hex color
// }
//
// Color suggestions: '#10b981' green · '#3b82f6' blue · '#8b5cf6' purple
//                    '#f59e0b' amber · '#ec4899' pink · '#ef4444' red
// ─────────────────────────────────────────────────────────────────────────────
const TESTIMONIALS: { quote: string; author: string; role: string; avatar: string; color: string }[] = [
  // Add reviews here — when empty the section is replaced by the stats trust bar below
];

const STATS = [
  { raw: 50000, suffix: '+', decimals: 0, label: 'Volunteers managed' },
  { raw: 1200, suffix: '+', decimals: 0, label: 'Organizations' },
  { raw: 2.1, suffix: 'M+', decimals: 1, label: 'Hours tracked' },
];

function AnimatedStat({ raw, suffix, decimals = 0, duration = 1600, active }: {
  raw: number; suffix: string; decimals?: number; duration?: number; active: boolean;
}) {
  const [val, setVal] = useState(0);
  useEffect(() => {
    if (!active) return;
    const start = Date.now();
    const tick = () => {
      const p = Math.min((Date.now() - start) / duration, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      const current = parseFloat((raw * eased).toFixed(decimals));
      setVal(current);
      if (p < 1) requestAnimationFrame(tick);
      else setVal(raw);
    };
    requestAnimationFrame(tick);
  }, [active]);
  const formatted = decimals > 0 ? val.toFixed(decimals) : val >= 1000 ? val.toLocaleString() : String(val);
  return <>{formatted}{suffix}</>;
}

export default function LandingPage() {
  const [activeTab, setActiveTab] = useState('nonprofits');
  const [statsActive, setStatsActive] = useState(false);
  const statsRef = useRef<HTMLElement>(null);
  const [ctaVariant] = useState<'A' | 'B'>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('vf_cta_variant');
      if (stored === 'A' || stored === 'B') return stored;
      const chosen = Math.random() < 0.5 ? 'A' : 'B';
      localStorage.setItem('vf_cta_variant', chosen);
      return chosen;
    }
    return 'A';
  });

  useEffect(() => {
    const el = statsRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) { setStatsActive(true); observer.disconnect(); } },
      { threshold: 0.4 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const activeCase = USE_CASES.find((u) => u.id === activeTab)!;

  return (
    <div className="lp">
      <Head>
        <title>VolunteerFlow — Run Your Volunteer Program Without Spreadsheets</title>
        <meta name="description" content="VolunteerFlow is the all-in-one volunteer management platform for nonprofits, schools, and event teams. Automate applications, reminders, scheduling, and reporting. Free 30-day trial — live in 15 minutes." />
      </Head>
      <style dangerouslySetInnerHTML={{ __html: styles }} />
      <PublicNav />

      {/* Hero */}
      <section className="hero-bg" style={{ paddingTop: 140, paddingBottom: 100 }}>
        <div className="hero-mesh" />
        <div className="hero-grid" />
        <div className="container" style={{ position: 'relative', zIndex: 1 }}>
          <div className="lp-grid-2">
            <div>
              <div className="hero-badge fade-up">
                <div className="hero-badge-dot" />
                Trusted by 1,200+ volunteer organizations
              </div>
              <h1 className="hero-h1 fade-up-1">
                Run your entire volunteer program<br />
                <em>without the spreadsheets</em>
              </h1>
              <p className="hero-sub fade-up-2">
                Replace the manual work — automate applications, shift reminders, scheduling, and reporting — so your team spends less time on admin and more time making an impact.
              </p>
              <div className="hero-audience fade-up-2">
                <span className="hero-audience-label">Built for</span>
                {['Nonprofits', 'Schools', 'Churches', 'Event Teams'].map((a) => (
                  <span key={a} className="hero-audience-chip">{a}</span>
                ))}
              </div>
              <div className="hero-actions fade-up-3">
                <a href="/signup" className="btn-hero-primary" data-ab-variant={ctaVariant}>
                  {ctaVariant === 'A' ? 'Get started free' : 'Start free — no credit card'} <ArrowRight className="w-4 h-4" />
                </a>
                <a href="/pricing" className="btn-hero-secondary">
                  See plans
                </a>
              </div>
              <div className="hero-microcopy">
                {['No credit card required', 'Free 30-day trial', 'Setup in 15 minutes'].map((t) => (
                  <div key={t} className="hero-micro-item">
                    <CheckCircle className="w-3.5 h-3.5" />
                    {t}
                  </div>
                ))}
              </div>
            </div>

            {/* Dashboard mockup — workflow view */}
            <div className="hero-mockup-col dashboard-mockup fade-up-2" style={{ maxWidth: 480 }}>
              <div className="mockup-bar">
                <div className="mockup-dot" style={{ background: '#ef4444' }} />
                <div className="mockup-dot" style={{ background: '#f59e0b' }} />
                <div className="mockup-dot" style={{ background: '#10b981' }} />
                <div style={{ flex: 1, textAlign: 'center' }}>
                  <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.3)', fontWeight: 500 }}>VolunteerFlow</span>
                </div>
              </div>
              <div className="mockup-body">

                {/* Upcoming event — shows shift management, not abstract KPIs */}
                <div className="mockup-panel">
                  <div className="mockup-panel-title">Upcoming shift</div>
                  <div className="mockup-event-header">
                    <div>
                      <div className="mockup-event-name">Food Bank Drive</div>
                      <div className="mockup-event-date">Saturday, Apr 19 · 9:00 am</div>
                    </div>
                    <div style={{ fontSize: 11, fontWeight: 700, background: 'rgba(16,185,129,0.12)', color: '#10b981', padding: '3px 10px', borderRadius: 99 }}>On track</div>
                  </div>
                  <div className="mockup-progress-bar">
                    <div className="mockup-progress-fill" />
                  </div>
                  <div className="mockup-slot-label">
                    <span><span className="mockup-slot-green">8 confirmed</span> of 12 slots</span>
                    <span>4 open</span>
                  </div>
                </div>

                {/* Applications needing action — shows real work, not vanity metrics */}
                <div className="mockup-panel">
                  <div className="mockup-panel-title">Applications to review</div>
                  {[
                    { name: 'Sarah Johnson', role: 'Shift lead · Food Bank Drive', av: 'SJ', avc: '#0d9488', action: 'Approve', actionBg: 'rgba(16,185,129,0.12)', actionColor: '#10b981' },
                    { name: 'Marcus T.', role: 'Volunteer · Community Cleanup', av: 'MT', avc: '#b45309', action: 'Review', actionBg: 'rgba(245,158,11,0.12)', actionColor: '#d97706' },
                    { name: 'Emily Davis', role: 'Mentor · Youth Program', av: 'ED', avc: '#1d4ed8', action: 'Approve', actionBg: 'rgba(16,185,129,0.12)', actionColor: '#10b981' },
                  ].map((r) => (
                    <div key={r.name} className="mockup-row">
                      <div className="mockup-avatar" style={{ background: r.avc }}>{r.av}</div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 12, fontWeight: 600, color: 'rgba(255,255,255,0.85)' }}>{r.name}</div>
                        <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.38)', marginTop: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.role}</div>
                      </div>
                      <div style={{ fontSize: 10, fontWeight: 700, padding: '3px 9px', borderRadius: 99, background: r.actionBg, color: r.actionColor, flexShrink: 0 }}>{r.action}</div>
                    </div>
                  ))}
                </div>

              </div>
            </div>
          </div>
        </div>
      </section>


      {/* Social proof — stats bar */}
      <section ref={statsRef} style={{ background: '#f8fafc', borderBottom: '1px solid #f1f5f9', padding: '48px 0' }}>
        <div className="container">
          <div style={{ textAlign: 'center', marginBottom: 32 }}>
            <p style={{ fontSize: 12, fontWeight: 700, color: '#cbd5e1', textTransform: 'uppercase', letterSpacing: '1.5px', marginBottom: 14 }}>
              Trusted by organizations making a real difference
            </p>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
              {['Nonprofits', 'Schools', 'Faith Communities', 'Event Teams', 'Community Groups'].map((type) => (
                <span key={type} style={{ fontSize: 12, fontWeight: 500, color: '#94a3b8', background: 'white', borderRadius: 99, padding: '4px 12px', border: '1px solid #e2e8f0' }}>
                  {type}
                </span>
              ))}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0, flexWrap: 'wrap' }}>
            {STATS.map((s, i, arr) => (
              <div key={s.label} style={{ display: 'flex', alignItems: 'center' }}>
                <div style={{ textAlign: 'center', padding: '0 36px' }}>
                  <div className="lp-display" style={{ fontSize: 30, fontWeight: 600, color: '#0f172a', lineHeight: 1, marginBottom: 6 }}>
                    <AnimatedStat raw={s.raw} suffix={s.suffix} decimals={s.decimals} active={statsActive} />
                  </div>
                  <div style={{ fontSize: 13, color: '#94a3b8', fontWeight: 500 }}>{s.label}</div>
                </div>
                {i < arr.length - 1 && <div className="trust-bar-divider" style={{ width: 1, height: 40, background: '#e2e8f0', flexShrink: 0 }} />}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How it works nudge — guides new visitors toward the walkthrough page */}
      <div style={{ background: 'white', borderBottom: '1px solid #f1f5f9', padding: '18px 0' }}>
        <div className="container" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
          <span style={{ fontSize: 14, color: '#94a3b8', fontWeight: 500 }}>New to VolunteerFlow?</span>
          <a href="/how-it-works" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 14, fontWeight: 600, color: '#10b981', textDecoration: 'none' }}>
            See how it works in 3 steps <ArrowRight className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {/* Benefits */}
      <section className="section" style={{ background: 'white' }}>
        <div className="container">
          <div style={{ textAlign: 'center', marginBottom: 60 }}>
            <div className="section-eyebrow">
              <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#10b981', display: 'inline-block', flexShrink: 0 }} />
              Why teams choose VolunteerFlow
            </div>
            <h2 className="section-h2">Purpose-built for <em>volunteer coordinators</em></h2>
            <p className="section-sub" style={{ margin: '0 auto' }}>
              We replace the disconnected tools, the spreadsheets, and the manual emails — with one modern platform that automates the work you shouldn't have to do manually.
            </p>
          </div>
          <div>
            {BENEFITS.map((b, idx) => {
              const Icon = b.icon;
              const isEven = idx % 2 === 0;
              const textCol = (
                <div className="benefit-row-text">
                  <div className="benefit-row-title">{b.title}</div>
                  <p className="benefit-row-desc">{b.desc}</p>
                </div>
              );
              const visualCol = (
                <div className="benefit-row-visual">
                  <div className="benefit-row-icon-cluster">
                    <div className="benefit-row-icon-main" style={{ background: b.color }}>
                      <Icon className="w-8 h-8" style={{ color: b.iconColor }} />
                    </div>
                    <span className="benefit-row-icon-label">{b.title.split(' ').slice(0, 3).join(' ')}</span>
                  </div>
                </div>
              );
              return (
                <div key={b.title} className="benefit-row">
                  {isEven ? textCol : visualCol}
                  {isEven ? visualCol : textCol}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Use Cases */}
      <section className="section" style={{ background: '#f8fafc' }}>
        <div className="container">
          <div style={{ marginBottom: 48 }}>
            <div className="section-eyebrow">
              <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#10b981', display: 'inline-block', flexShrink: 0 }} />
              Built for your organization
            </div>
            <h2 className="section-h2">Proven results for <em>every mission</em></h2>
          </div>
          <div style={{ display: 'flex', gap: 10, marginBottom: 40, flexWrap: 'wrap' }}>
            {USE_CASES.map((u) => (
              <button key={u.id} className={`usecase-tab ${activeTab === u.id ? 'active' : ''}`} onClick={() => setActiveTab(u.id)}>
                {u.label}
              </button>
            ))}
          </div>
          <div className="lp-grid-2">
            <div>
              <h3 className="lp-display" style={{ fontSize: 28, fontWeight: 400, color: '#0f172a', marginBottom: 16, lineHeight: 1.25, letterSpacing: '-0.5px' }}>
                {activeCase.headline}
              </h3>
              <p style={{ fontSize: 16, color: '#64748b', lineHeight: 1.7, marginBottom: 32 }}>
                {activeCase.body}
              </p>
              <div style={{ display: 'flex', gap: 32, marginBottom: 32 }}>
                {activeCase.stats.map((s) => (
                  <div key={s.label}>
                    <div className="lp-display" style={{ fontSize: 28, fontWeight: 400, color: '#10b981', letterSpacing: '-0.5px' }}>{s.val}</div>
                    <div style={{ fontSize: 12, color: '#94a3b8', fontWeight: 500, marginTop: 2 }}>{s.label}</div>
                  </div>
                ))}
              </div>
              <a href="/signup" className="btn-primary">
                Start free — no card needed <ArrowRight className="w-4 h-4" />
              </a>
            </div>
            <div className="usecase-right-panel" style={{ background: 'white', border: '1.5px solid #f1f5f9', borderRadius: 20, padding: 32 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.6px', marginBottom: 20 }}>
                What {activeCase.label} love most
              </div>
              {activeCase.features.map((f, i) => (
                <div key={f} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 0', borderBottom: i < 4 ? '1px solid #f8fafc' : 'none' }}>
                  <div style={{ width: 22, height: 22, borderRadius: '50%', background: 'rgba(16,185,129,0.10)', border: '1px solid rgba(16,185,129,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <CheckCircle className="w-3 h-3" style={{ color: '#10b981' }} />
                  </div>
                  <span style={{ fontSize: 14, fontWeight: 500, color: '#334155' }}>{f}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Features teaser */}
      <section className="section" id="features" style={{ background: 'white' }}>
        <div className="container">
          <div className="lp-grid-2">
            <div>
              <div className="section-eyebrow">
                <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#10b981', display: 'inline-block', flexShrink: 0 }} />
                Platform features
              </div>
              <h2 className="section-h2">Everything your team <em>actually needs</em></h2>
              <p className="section-sub" style={{ marginBottom: 32 }}>
                From volunteer applications to automated reminders to impact reports — VolunteerFlow handles the full program lifecycle so you're not managing it in spreadsheets and email threads.
              </p>
              <a href="/features" className="btn-primary">
                Explore all features <ArrowRight className="w-4 h-4" />
              </a>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
              {[
                { icon: Users, color: 'rgba(16,185,129,0.08)', iconColor: '#10b981', label: 'All your volunteers, organized' },
                { icon: Bell, color: '#fef3c7', iconColor: '#f59e0b', label: 'Reminders that cut no-shows' },
                { icon: Shield, color: 'rgba(16,185,129,0.08)', iconColor: '#10b981', label: 'Background checks, built in' },
                { icon: BarChart2, color: '#fce7f3', iconColor: '#ec4899', label: 'Reports that prove impact' },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.label} style={{ background: '#f8fafc', border: '1.5px solid #f1f5f9', borderRadius: 14, padding: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={{ width: 40, height: 40, borderRadius: 10, background: item.color, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <Icon className="w-4 h-4" style={{ color: item.iconColor }} />
                    </div>
                    <span style={{ fontSize: 14, fontWeight: 600, color: '#0f172a' }}>{item.label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* How it works teaser */}
      <section className="section" id="how-it-works" style={{ background: '#f8fafc' }}>
        <div className="container" style={{ textAlign: 'center' }}>
          <div className="section-eyebrow" style={{ margin: '0 auto 16px' }}>
            <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#10b981', display: 'inline-block', flexShrink: 0 }} />
            Simple setup
          </div>
          <h2 className="section-h2">Up and running in <em>15 minutes</em></h2>
          <p className="section-sub" style={{ margin: '0 auto 32px' }}>
            No IT team needed. No complicated onboarding. Import your volunteers, create your first event, and go live — most organizations are up and running the same day they sign up.
          </p>
          <a href="/how-it-works" className="btn-primary">
            See how it works <ArrowRight className="w-4 h-4" />
          </a>
        </div>
      </section>

      {/* Testimonials — only rendered when reviews are added to the TESTIMONIALS array */}
      {TESTIMONIALS.length > 0 && (
        <section className="section" style={{ background: 'white' }}>
          <div className="container">
            <div style={{ textAlign: 'center', marginBottom: 56 }}>
              <div className="section-eyebrow">
                <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#10b981', display: 'inline-block', flexShrink: 0 }} />
                Real stories
              </div>
              <h2 className="section-h2">Organizations that <em>transformed</em> their programs</h2>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 24 }}>
              {TESTIMONIALS.map((t) => (
                <div key={t.author} className="testimonial-card">
                  <p className="testimonial-quote">"{t.quote}"</p>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div style={{ width: 40, height: 40, borderRadius: '50%', background: t.color, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, color: 'white', flexShrink: 0 }}>{t.avatar}</div>
                    <div>
                      <div className="testimonial-author">{t.author}</div>
                      <div className="testimonial-role">{t.role}</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Final CTA */}
      <section className="final-cta-bg" style={{ padding: '96px 0' }}>
        <div className="container" style={{ textAlign: 'center', position: 'relative', zIndex: 1 }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: 'rgba(16,185,129,0.10)', border: '1px solid rgba(16,185,129,0.25)', borderRadius: 9999, padding: '4px 12px', fontSize: 11, fontWeight: 700, color: '#34d399', marginBottom: 28, textTransform: 'uppercase', letterSpacing: '0.3px' }}>
            <Shield className="w-3.5 h-3.5" />
            30 days, full access
          </div>
          <h2 className="lp-display" style={{ fontSize: 'clamp(32px, 4.5vw, 52px)', fontWeight: 400, color: 'white', letterSpacing: '-1px', lineHeight: 1.08, marginBottom: 20 }}>
            Your volunteer program deserves<br />
            <em style={{ color: '#10b981' }}>better than spreadsheets.</em>
          </h2>
          <p style={{ fontSize: 18, color: 'rgba(255,255,255,0.55)', lineHeight: 1.65, maxWidth: 520, margin: '0 auto 40px' }}>
            Join 1,200+ organizations that replaced spreadsheets and manual work with VolunteerFlow. Get started free — your portal can be live in 15 minutes.
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 14, flexWrap: 'wrap', marginBottom: 32 }}>
            <a href="/signup" className="btn-hero-primary" style={{ fontSize: 16 }}>
              Get started free <ArrowRight className="w-4 h-4" />
            </a>
            <a href="/pricing" className="btn-hero-secondary" style={{ fontSize: 16 }}>
              See plans
            </a>
          </div>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 24, flexWrap: 'wrap' }}>
            {['All features included', 'Free 30-day trial', 'Setup in 15 min', 'Cancel anytime'].map((t) => (
              <div key={t} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 500, color: 'rgba(255,255,255,0.35)' }}>
                <CheckCircle className="w-3.5 h-3.5" style={{ color: '#10b981' }} />
                {t}
              </div>
            ))}
          </div>
        </div>
      </section>

      <PublicFooter />
    </div>
  );
}
