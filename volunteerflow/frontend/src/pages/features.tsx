import Head from 'next/head';
import Link from 'next/link';
import PublicNav from '@/components/PublicNav';
import PublicFooter from '@/components/PublicFooter';
import {
  Users, Calendar, Bell, BarChart2, FileText, MessageSquare,
  Shield, Clock, ArrowRight, CheckCircle,
} from 'lucide-react';

const styles = `

  .fp { font-family: var(--font-dm-sans), sans-serif; color: #0f172a; background: white; }
  .fp-display { font-family: var(--font-playfair), serif; }

  /* ── Hero (dark) ───────────────────────────────────────────────────────── */
  .fp-hero {
    background: #060a14;
    position: relative; overflow: hidden;
    padding: 120px 0 80px;
    border-bottom: 1px solid rgba(255,255,255,0.06);
  }
  .fp-hero::before {
    content: '';
    position: absolute; inset: 0; pointer-events: none;
    background:
      radial-gradient(ellipse at 20% 50%, rgba(16,185,129,0.09) 0%, transparent 55%),
      radial-gradient(ellipse at 80% 20%, rgba(16,185,129,0.04) 0%, transparent 45%);
  }
  .fp-hero-grid {
    position: absolute; inset: 0; pointer-events: none;
    background-image: linear-gradient(rgba(255,255,255,0.02) 1px, transparent 1px),
                      linear-gradient(90deg, rgba(255,255,255,0.02) 1px, transparent 1px);
    background-size: 40px 40px;
    mask-image: radial-gradient(ellipse at 50% 0%, black 0%, transparent 70%);
  }
  .fp-hero-inner {
    display: grid; grid-template-columns: 1fr 1fr;
    gap: 72px; align-items: center;
    position: relative; z-index: 1;
  }

  .fp-hero-badge {
    display: inline-flex; align-items: center; gap: 6px;
    background: rgba(16,185,129,0.10); border: 1px solid rgba(16,185,129,0.25);
    border-radius: 9999px; padding: 4px 12px;
    font-size: 11px; font-weight: 700; color: #34d399;
    text-transform: uppercase; letter-spacing: 0.3px;
    margin-bottom: 20px;
  }
  .fp-hero-badge-dot {
    width: 5px; height: 5px; border-radius: 50%;
    background: #10b981; animation: fp-pulse 2s infinite;
  }
  @keyframes fp-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.4; } }

  .fp-h1 {
    font-family: var(--font-playfair), serif;
    font-size: clamp(34px, 4.5vw, 54px);
    font-weight: 400; color: white;
    line-height: 1.06; letter-spacing: -1.2px;
    margin-bottom: 20px;
  }
  .fp-h1 em { color: #10b981; font-style: italic; }

  .fp-hero-sub {
    font-size: 17px; color: rgba(255,255,255,0.65); line-height: 1.65;
    max-width: 440px; margin-bottom: 32px;
  }
  .fp-hero-actions { display: flex; gap: 12px; flex-wrap: wrap; align-items: center; }

  .btn-hero-primary {
    padding: 10px 24px; border: none; border-radius: 9999px;
    font-size: 15px; font-weight: 600; color: white;
    background: #10b981; cursor: pointer;
    font-family: var(--font-dm-sans), sans-serif;
    transition: transform 0.3s cubic-bezier(0.16,1,0.3,1), background 0.2s;
    display: inline-flex; align-items: center; gap: 8px; text-decoration: none;
  }
  .btn-hero-primary:hover { transform: translateY(-2px); background: #059669; }
  .btn-hero-primary:active { transform: translateY(1px) scale(0.98); }

  .btn-hero-secondary {
    padding: 10px 20px;
    border: 1.5px solid rgba(255,255,255,0.15); border-radius: 9999px;
    font-size: 15px; font-weight: 600; color: rgba(255,255,255,0.75);
    background: transparent; cursor: pointer;
    font-family: var(--font-dm-sans), sans-serif;
    transition: all 0.2s;
    display: inline-flex; align-items: center; gap: 8px; text-decoration: none;
  }
  .btn-hero-secondary:hover { border-color: rgba(255,255,255,0.35); color: white; }

  .fp-hero-microcopy {
    display: flex; align-items: center; gap: 20px;
    flex-wrap: wrap; margin-top: 20px;
  }
  .fp-hero-micro-item {
    display: flex; align-items: center; gap: 6px;
    font-size: 13px; font-weight: 500; color: rgba(255,255,255,0.38);
  }

  /* Hero right — feature chip grid */
  .fp-chip-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .fp-chip {
    background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08);
    border-radius: 12px; padding: 14px 16px;
    display: flex; align-items: center; gap: 10px;
    transition: border-color 0.2s;
  }
  .fp-chip:hover { border-color: rgba(16,185,129,0.3); }

  /* ── Layout helpers ────────────────────────────────────────────────────── */
  .fp-container { max-width: 1120px; margin: 0 auto; padding: 0 24px; }
  .fp-section { padding: 96px 0; }
  .fp-section-sm { padding: 52px 0; }

  /* ── Section eyebrow (light sections) ─────────────────────────────────── */
  .fp-section-eyebrow {
    display: inline-flex; align-items: center; gap: 6px;
    font-size: 11px; font-weight: 700;
    color: #94a3b8;
    text-transform: uppercase; letter-spacing: 1.2px;
    margin-bottom: 14px;
  }

  .fp-h2 {
    font-family: var(--font-playfair), serif;
    font-size: clamp(28px, 3.5vw, 42px);
    font-weight: 400; color: #0f172a;
    letter-spacing: -1px; line-height: 1.08;
    margin-bottom: 14px;
  }
  .fp-h2 em { color: #10b981; font-style: italic; }
  .fp-section-sub { font-size: 16px; color: #64748b; line-height: 1.65; max-width: 500px; }

  /* ── Category group ────────────────────────────────────────────────────── */
  .fp-category-group { margin-top: 64px; }
  .fp-category-group + .fp-category-group { margin-top: 80px; }

  .fp-category-label {
    display: inline-flex; align-items: center; gap: 7px;
    font-size: 11px; font-weight: 800;
    text-transform: uppercase; letter-spacing: 0.9px;
    margin-bottom: 20px;
  }
  .fp-category-label-dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; flex-shrink: 0; }

  /* ── Feature cards (light) ─────────────────────────────────────────────── */
  .fp-card-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
    gap: 20px;
  }
  .fp-card {
    background: white;
    border: 1.5px solid #f1f5f9;
    border-radius: 20px; padding: 32px;
    transition: border-color 0.2s, transform 0.2s;
  }
  .fp-card:hover { border-color: rgba(16,185,129,0.3); transform: translateY(-2px); }

  .fp-card-featured {
    background: rgba(16,185,129,0.03);
    border-color: rgba(16,185,129,0.15);
  }
  .fp-card-featured:hover { border-color: rgba(16,185,129,0.35); transform: translateY(-2px); }
  .fp-card-featured .fp-card-title { font-size: 19px; }

  .fp-card-icon {
    width: 52px; height: 52px; border-radius: 14px;
    display: flex; align-items: center; justify-content: center;
    margin-bottom: 20px;
  }
  .fp-card-title { font-size: 17px; font-weight: 700; color: #0f172a; margin-bottom: 10px; }
  .fp-card-desc { font-size: 14px; color: #64748b; line-height: 1.65; margin-bottom: 16px; }
  .fp-card-bullets { list-style: none; padding: 0; margin: 0; }
  .fp-card-bullets li {
    display: flex; align-items: flex-start; gap: 8px;
    font-size: 13px; color: #64748b; line-height: 1.5;
    padding: 4px 0;
  }

  /* ── Volunteer portal section (light alt) ──────────────────────────────── */
  .fp-portal-grid {
    display: grid; grid-template-columns: 1fr 1fr;
    gap: 80px; align-items: center;
  }

  /* Dark app mockup inside light section */
  .fp-feature-visual {
    background: #0d1420;
    border: 1.5px solid rgba(255,255,255,0.08);
    border-radius: 20px; padding: 28px;
    min-height: 260px;
    display: flex; flex-direction: column; gap: 12px;
    box-shadow: 0 20px 48px rgba(0,0,0,0.14);
  }
  .fp-mini-row {
    display: flex; align-items: center; gap: 12px;
    background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.1);
    border-radius: 12px; padding: 12px 16px;
  }
  .fp-mini-avatar {
    width: 32px; height: 32px; border-radius: 50%;
    display: flex; align-items: center; justify-content: center;
    font-size: 11px; font-weight: 700; color: white; flex-shrink: 0;
  }
  .fp-mini-badge {
    font-size: 11px; font-weight: 700; padding: 3px 10px;
    border-radius: 99px; margin-left: auto; flex-shrink: 0;
  }

  /* ── btn-primary (for dark CTA section) ───────────────────────────────── */
  .btn-primary {
    display: inline-flex; align-items: center; gap: 8px;
    padding: 10px 24px; background: #10b981;
    border: none; border-radius: 9999px;
    font-size: 15px; font-weight: 600; color: white;
    cursor: pointer; font-family: var(--font-dm-sans), sans-serif;
    transition: background 0.2s, transform 0.3s cubic-bezier(0.16,1,0.3,1); text-decoration: none;
  }
  .btn-primary:hover { background: #059669; transform: translateY(-2px); }
  .btn-primary:active { transform: translateY(1px) scale(0.98); }

  /* ── Final CTA (dark) ──────────────────────────────────────────────────── */
  .fp-cta-bg {
    background: #060a14; position: relative; overflow: hidden; padding: 96px 0;
  }
  .fp-cta-bg::before {
    content: '';
    position: absolute; inset: 0;
    background: radial-gradient(ellipse at 50% 100%, rgba(16,185,129,0.12) 0%, transparent 60%);
    pointer-events: none;
  }

  /* ── Responsive ────────────────────────────────────────────────────────── */
  @media (max-width: 900px) {
    .fp-hero { padding: 80px 0 56px; }
    .fp-section { padding: 64px 0; }
    .fp-portal-grid { grid-template-columns: 1fr; gap: 48px; }
    .fp-card-grid { grid-template-columns: 1fr; }
  }
  @media (max-width: 800px) {
    .fp-hero-inner { grid-template-columns: 1fr; gap: 48px; }
    .fp-chip-grid { grid-template-columns: 1fr 1fr; }
  }
  @media (max-width: 600px) {
    .fp-section { padding: 52px 0; }
    .fp-hero-actions { flex-direction: column; align-items: flex-start; }
    .fp-chip-grid { grid-template-columns: 1fr; }
  }
`;

const FEATURE_CATEGORIES = [
  {
    label: 'Volunteer Management',
    labelColor: '#10b981',
    features: [
      {
        icon: Users,
        color: 'rgba(16,185,129,0.08)', iconColor: '#10b981',
        title: 'Volunteer database',
        desc: 'One central hub for every volunteer in your organization — searchable, filterable, and always up to date.',
        bullets: [
          "Rich profiles: skills, certifications, availability & history",
          "Custom fields for your organization's needs",
          'Segment and search across your entire team instantly',
          'Automated status tracking (active, inactive, onboarding)',
        ],
      },
      {
        icon: FileText,
        color: '#ede9fe', iconColor: '#8b5cf6',
        title: 'Applications & approvals',
        desc: 'Build custom application forms, review submissions, and run an automated approval workflow — all without leaving the platform.',
        bullets: [
          'Drag-and-drop custom form builder',
          'One-click approve, reject, or request more info',
          'Automated follow-up emails on every status change',
          'Bulk review and approval tools',
        ],
      },
      {
        icon: Shield,
        color: 'rgba(16,185,129,0.08)', iconColor: '#10b981',
        title: 'Vetting & compliance',
        desc: 'Manage background checks, certifications, and required documents for every volunteer who joins your organization.',
        bullets: [
          'Document upload and verification queue',
          'Certification expiry tracking and alerts',
          'Vetting status visible across the platform',
          'Audit-ready compliance reporting',
        ],
      },
    ],
  },
  {
    label: 'Scheduling & Operations',
    labelColor: '#3b82f6',
    features: [
      {
        icon: Calendar,
        color: '#dbeafe', iconColor: '#3b82f6',
        title: 'Event scheduling & shifts',
        desc: 'Create multi-shift events with capacity limits, let volunteers self-register, and handle waitlists without the back-and-forth.',
        bullets: [
          'Multi-shift events with individual capacities',
          'Volunteer self-registration portal',
          'Automatic waitlists and spot release',
          'QR code check-in for event day',
        ],
      },
      {
        icon: Clock,
        color: '#ffedd5', iconColor: '#ea580c',
        title: 'Hours & milestones',
        desc: 'Log volunteer hours, recognize milestones, and give your volunteers the visibility they deserve into their contribution.',
        bullets: [
          'Manual and QR-scan hour logging',
          'Automatic milestone badges and recognition',
          'Individual and aggregate hours reporting',
          'Volunteer leaderboards and engagement scores',
        ],
      },
      {
        icon: Bell,
        color: '#f1f5f9', iconColor: '#64748b',
        title: 'Automations',
        desc: 'Set up triggers and automated actions so routine work happens without anyone having to remember to do it.',
        bullets: [
          'Onboarding email sequences for new volunteers',
          'Reminder chains for upcoming events',
          'Status-change triggered notifications',
          'Custom automation rules for your workflow',
        ],
      },
    ],
  },
  {
    label: 'Communication & Insights',
    labelColor: '#f59e0b',
    features: [
      {
        icon: MessageSquare,
        color: '#fef3c7', iconColor: '#f59e0b',
        title: 'Messaging & notifications',
        desc: 'Send targeted messages to your whole team or specific groups — event reminders, updates, and announcements — all from one place.',
        bullets: [
          'Targeted email campaigns by group, event, or status',
          'Automated event reminders (24hr, 1hr before)',
          'Broadcast messages to all active volunteers',
          'Message history and open tracking',
        ],
      },
      {
        icon: BarChart2,
        color: '#fce7f3', iconColor: '#ec4899',
        title: 'Reporting & analytics',
        desc: 'Track hours, attendance, and engagement trends. Generate grant-ready reports in one click.',
        bullets: [
          'Volunteer hours tracking and verification',
          'Event attendance and no-show rates',
          'Engagement trends over 12 months',
          'Exportable reports for grants and boards',
        ],
      },
    ],
  },
];

export default function FeaturesPage() {
  return (
    <div className="fp">
      <Head>
        <title>Features — VolunteerFlow</title>
        <meta name="description" content="Everything your volunteer program needs — volunteer database, event scheduling, applications, messaging, reporting, and more. Explore all VolunteerFlow features." />
      </Head>
      <style dangerouslySetInnerHTML={{ __html: styles }} />
      <PublicNav />

      {/* Hero — dark, matches home page hero */}
      <section className="fp-hero">
        <div className="fp-hero-grid" />
        <div className="fp-container">
          <div className="fp-hero-inner">
            <div>
              <div className="fp-hero-badge">
                <div className="fp-hero-badge-dot" />
                Platform features
              </div>
              <h1 className="fp-h1">
                Everything your program<br />
                <em>actually needs</em>
              </h1>
              <p className="fp-hero-sub">
                No bloated feature lists. No upsell gates. Just the tools that matter for running a volunteer program at any scale.
              </p>
              <div className="fp-hero-actions">
                <a href="/signup" className="btn-hero-primary">
                  Start free trial <ArrowRight className="w-4 h-4" />
                </a>
                <Link href="/how-it-works" className="btn-hero-secondary">
                  See how it works
                </Link>
              </div>
              <div className="fp-hero-microcopy">
                {['8 core features', 'No feature gates', 'Free trial included'].map((t) => (
                  <div key={t} className="fp-hero-micro-item">
                    <CheckCircle style={{ width: 14, height: 14, color: '#10b981', flexShrink: 0 }} />
                    {t}
                  </div>
                ))}
              </div>
            </div>

            {/* Feature category chip grid */}
            <div className="fp-chip-grid">
              {[
                { Icon: Users, label: 'Volunteer management' },
                { Icon: Calendar, label: 'Event scheduling' },
                { Icon: Bell, label: 'Automated reminders' },
                { Icon: BarChart2, label: 'Reports & analytics' },
                { Icon: MessageSquare, label: 'Communication' },
                { Icon: Shield, label: 'Compliance tools' },
              ].map(({ Icon, label }) => (
                <div key={label} className="fp-chip">
                  <Icon style={{ width: 16, height: 16, color: '#10b981', flexShrink: 0 }} />
                  <span style={{ fontSize: 13, fontWeight: 500, color: 'rgba(255,255,255,0.7)' }}>{label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Core features grid — light, matches home page body sections */}
      <section className="fp-section" style={{ background: 'white' }}>
        <div className="fp-container">
          <div className="fp-section-eyebrow">
            <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#10b981', display: 'inline-block', flexShrink: 0 }} />
            Core platform
          </div>
          <h2 className="fp-h2">Built for the full <em>volunteer lifecycle</em></h2>
          <p className="fp-section-sub">
            From the moment someone applies to the day you celebrate their 500th hour — every step is covered.
          </p>

          {FEATURE_CATEGORIES.map((category) => (
            <div key={category.label} className="fp-category-group">
              <div className="fp-category-label" style={{ color: category.labelColor }}>
                <span className="fp-category-label-dot" />
                {category.label}
              </div>
              <div className="fp-card-grid">
                {category.features.map((f, idx) => {
                  const Icon = f.icon;
                  const isFeatured = idx === 0;
                  return (
                    <div key={f.title} className={`fp-card${isFeatured ? ' fp-card-featured' : ''}`}>
                      <div className="fp-card-icon" style={{ background: f.color }}>
                        <Icon className="w-6 h-6" style={{ color: f.iconColor }} aria-hidden="true" />
                      </div>
                      <div className="fp-card-title">{f.title}</div>
                      <div className="fp-card-desc">{f.desc}</div>
                      <ul className="fp-card-bullets">
                        {f.bullets.map((b) => (
                          <li key={b}>
                            <CheckCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" style={{ color: '#10b981' }} aria-hidden="true" />
                            {b}
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Volunteer portal highlight — light alt, matches home page #f8fafc sections */}
      <section className="fp-section" style={{ background: '#f8fafc', borderTop: '1px solid #f1f5f9', borderBottom: '1px solid #f1f5f9' }}>
        <div className="fp-container">
          <div className="fp-portal-grid">
            <div>
              <div className="fp-section-eyebrow">
                <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#10b981', display: 'inline-block', flexShrink: 0 }} />
                Volunteer-facing portal
              </div>
              <h2 className="fp-h2">A portal your volunteers will <em>actually use</em></h2>
              <p className="fp-section-sub" style={{ marginBottom: 28 }}>
                Give every volunteer a personalized portal where they can apply, register for events, log hours, and track their own progress — without needing to contact you.
              </p>
              <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 32px', display: 'flex', flexDirection: 'column', gap: 12 }}>
                {[
                  'Custom-branded with your logo and colors',
                  'Self-service application and registration',
                  'Personal hour log and contribution history',
                  'Event calendar and shift picker',
                  'Document upload for certifications',
                ].map((item) => (
                  <li key={item} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, color: '#334155' }}>
                    <div style={{ width: 22, height: 22, borderRadius: '50%', background: 'rgba(16,185,129,0.10)', border: '1px solid rgba(16,185,129,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <CheckCircle className="w-3 h-3" style={{ color: '#10b981' }} aria-hidden="true" />
                    </div>
                    {item}
                  </li>
                ))}
              </ul>
              <a href="/signup" className="btn-hero-primary" style={{ fontSize: 14 }}>
                See it in action <ArrowRight className="w-4 h-4" />
              </a>
            </div>

            {/* Dark app mockup — stays dark like the home page hero mockup */}
            <div className="fp-feature-visual">
              <div style={{ fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.4)', textTransform: 'uppercase', letterSpacing: '0.6px', marginBottom: 4 }}>
                My Volunteer Portal
              </div>
              {[
                { name: 'Sarah Johnson', event: 'Food Bank Drive · Sat 9am', status: 'Confirmed', bg: 'rgba(16,185,129,0.10)', color: '#10b981', avc: '#0d9488', av: 'SJ' },
                { name: 'Marcus T.', event: 'Community Cleanup · Sun 10am', status: 'Registered', bg: '#dbeafe', color: '#2563eb', avc: '#1d4ed8', av: 'MT' },
                { name: 'Emily Davis', event: 'Youth Mentorship · Mon 4pm', status: 'Pending', bg: 'rgba(245,158,11,0.12)', color: '#d97706', avc: '#0d9488', av: 'ED' },
              ].map((r) => (
                <div key={r.name} className="fp-mini-row">
                  <div className="fp-mini-avatar" style={{ background: r.avc }}>{r.av}</div>
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 600, color: 'white' }}>{r.name}</div>
                    <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)' }}>{r.event}</div>
                  </div>
                  <div className="fp-mini-badge" style={{ background: r.bg, color: r.color }}>{r.status}</div>
                </div>
              ))}
              <div style={{ marginTop: 8, padding: '14px 16px', background: 'rgba(16,185,129,0.06)', border: '1px solid rgba(16,185,129,0.15)', borderRadius: 12 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#10b981', marginBottom: 2 }}>142 hrs contributed</div>
                <div style={{ fontSize: 11, color: '#34d399' }}>+18 hrs this month · Top 10% of volunteers</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Final CTA — dark, matches home page */}
      <section className="fp-cta-bg">
        <div className="fp-container" style={{ textAlign: 'center', position: 'relative', zIndex: 1 }}>
          <h2 className="fp-display" style={{ fontSize: 'clamp(32px, 4.5vw, 52px)', fontWeight: 400, color: 'white', letterSpacing: '-1px', lineHeight: 1.08, marginBottom: 20 }}>
            Ready to put these features to work?
          </h2>
          <p style={{ fontSize: 17, color: 'rgba(255,255,255,0.55)', maxWidth: 480, margin: '0 auto 40px', lineHeight: 1.65 }}>
            Start your free 30-day trial. All features included — up and running in 15 minutes.
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 14, flexWrap: 'wrap', marginBottom: 28 }}>
            <a href="/signup" className="btn-hero-primary" style={{ fontSize: 16 }}>
              Start free trial <ArrowRight className="w-4 h-4" />
            </a>
            <Link href="/how-it-works" className="btn-hero-secondary" style={{ fontSize: 16 }}>
              See how it works
            </Link>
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
