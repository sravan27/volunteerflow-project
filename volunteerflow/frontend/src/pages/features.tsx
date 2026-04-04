import Head from 'next/head';
import Link from 'next/link';
import PublicNav from '@/components/PublicNav';
import PublicFooter from '@/components/PublicFooter';
import {
  Users, Calendar, Bell, BarChart2, FileText, MessageSquare,
  Shield, Clock, Settings, ArrowRight, CheckCircle, Zap,
} from 'lucide-react';

const styles = `
  @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400;0,500;0,600;0,700;1,400;1,600&family=DM+Sans:ital,opsz,wght@0,9..40,300;0,9..40,400;0,9..40,500;0,9..40,600;1,9..40,400&display=swap');

  .fp { font-family: 'DM Sans', sans-serif; color: #0f172a; }
  .fp-display { font-family: 'Playfair Display', serif; }

  .fp-hero {
    background: #0a0f1e;
    position: relative; overflow: hidden;
    padding: 140px 0 96px;
  }
  .fp-hero-mesh {
    position: absolute; inset: 0; pointer-events: none;
    background:
      radial-gradient(ellipse at 20% 60%, rgba(16,185,129,0.10) 0%, transparent 50%),
      radial-gradient(ellipse at 80% 20%, rgba(59,130,246,0.06) 0%, transparent 45%);
  }
  .fp-hero-grid {
    position: absolute; inset: 0; pointer-events: none;
    background-image: linear-gradient(rgba(255,255,255,0.02) 1px, transparent 1px),
                      linear-gradient(90deg, rgba(255,255,255,0.02) 1px, transparent 1px);
    background-size: 60px 60px;
    mask-image: radial-gradient(ellipse at 50% 0%, black 0%, transparent 70%);
  }

  .fp-container { max-width: 1120px; margin: 0 auto; padding: 0 24px; }

  .fp-eyebrow {
    display: inline-flex; align-items: center; gap: 8px;
    background: rgba(16,185,129,0.12);
    border: 1px solid rgba(16,185,129,0.25);
    border-radius: 99px; padding: 5px 14px;
    font-size: 12px; font-weight: 700;
    color: #34d399;
    text-transform: uppercase; letter-spacing: 0.5px;
    margin-bottom: 20px;
  }

  .fp-h1 {
    font-family: 'Playfair Display', serif;
    font-size: clamp(38px, 5vw, 62px);
    font-weight: 600; color: white;
    line-height: 1.1; letter-spacing: -1px;
    margin-bottom: 20px;
  }
  .fp-h1 em { color: #10b981; font-style: italic; }

  .fp-sub {
    font-size: 18px; color: rgba(255,255,255,0.65);
    line-height: 1.65; max-width: 560px;
    margin-bottom: 36px;
  }

  /* Main feature sections */
  .fp-section { padding: 96px 0; }
  .fp-section-alt { background: #f8fafc; }

  .fp-section-eyebrow {
    display: inline-flex; align-items: center; gap: 8px;
    background: #f0fdf4; color: #16a34a;
    border-radius: 99px; padding: 5px 14px;
    font-size: 12px; font-weight: 700;
    text-transform: uppercase; letter-spacing: 0.5px;
    margin-bottom: 16px;
  }
  .fp-section-h2 {
    font-family: 'Playfair Display', serif;
    font-size: clamp(28px, 3.5vw, 42px);
    font-weight: 600; color: #0f172a;
    letter-spacing: -0.6px; line-height: 1.15;
    margin-bottom: 14px;
  }
  .fp-section-h2 em { color: #10b981; font-style: italic; }
  .fp-section-sub { font-size: 16px; color: #64748b; line-height: 1.65; max-width: 500px; }

  /* Feature card grid */
  .fp-card-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
    gap: 24px;
    margin-top: 56px;
  }
  .fp-card {
    background: white;
    border: 1.5px solid #f1f5f9;
    border-radius: 20px;
    padding: 32px;
    transition: border-color 0.2s, box-shadow 0.2s, transform 0.2s;
    position: relative; overflow: hidden;
  }
  .fp-card::before {
    content: '';
    position: absolute; top: 0; left: 0; right: 0; height: 3px;
    border-radius: 20px 20px 0 0;
    background: linear-gradient(90deg, #10b981, #059669);
    opacity: 0; transition: opacity 0.2s;
  }
  .fp-card:hover { border-color: #d1fae5; box-shadow: 0 16px 40px rgba(16,185,129,0.08); transform: translateY(-4px); }
  .fp-card:hover::before { opacity: 1; }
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
    font-size: 13px; color: #475569; line-height: 1.5;
    padding: 4px 0;
  }

  /* Big feature rows */
  .fp-feature-row {
    display: grid; grid-template-columns: 1fr 1fr;
    gap: 80px; align-items: center;
    padding: 80px 0;
    border-bottom: 1px solid #f1f5f9;
  }
  .fp-feature-row:last-child { border: none; }
  .fp-feature-row.reverse { direction: rtl; }
  .fp-feature-row.reverse > * { direction: ltr; }

  .fp-feature-visual {
    background: #f8fafc;
    border: 1.5px solid #f1f5f9;
    border-radius: 20px;
    padding: 32px;
    min-height: 260px;
    display: flex; flex-direction: column; gap: 12px;
  }
  .fp-mini-row {
    display: flex; align-items: center; gap: 12px;
    background: white; border: 1px solid #f1f5f9;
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

  /* CTA */
  .fp-cta-bg {
    background: #0a0f1e; position: relative; overflow: hidden;
    padding: 96px 0;
  }
  .fp-cta-bg::before {
    content: '';
    position: absolute; inset: 0;
    background: radial-gradient(ellipse at 50% 100%, rgba(16,185,129,0.15) 0%, transparent 60%);
    pointer-events: none;
  }

  .btn-primary {
    padding: 14px 28px; border: none; border-radius: 10px;
    font-size: 15px; font-weight: 700; color: white;
    background: linear-gradient(135deg, #10b981, #059669);
    cursor: pointer; font-family: 'DM Sans', sans-serif;
    transition: all 0.18s;
    display: inline-flex; align-items: center; gap: 8px;
    box-shadow: 0 4px 16px rgba(16,185,129,0.30);
    text-decoration: none;
  }
  .btn-primary:hover { transform: translateY(-1px); box-shadow: 0 8px 24px rgba(16,185,129,0.4); }
  .btn-outline-light {
    padding: 14px 28px; border: 1.5px solid rgba(255,255,255,0.15); border-radius: 10px;
    font-size: 15px; font-weight: 600; color: rgba(255,255,255,0.7);
    background: transparent; cursor: pointer; font-family: 'DM Sans', sans-serif;
    transition: all 0.18s; display: inline-flex; align-items: center; gap: 8px;
    text-decoration: none;
  }
  .btn-outline-light:hover { border-color: rgba(255,255,255,0.35); color: white; }

  @media (max-width: 900px) {
    .fp-feature-row { grid-template-columns: 1fr; gap: 40px; direction: ltr !important; }
    .fp-card-grid { grid-template-columns: 1fr; }
    .fp-section { padding: 64px 0; }
    .fp-hero { padding: 120px 0 64px; }
  }
  @media (max-width: 600px) {
    .fp-section { padding: 52px 0; }
  }
`;

const CORE_FEATURES = [
  {
    icon: Users,
    color: '#d1fae5', iconColor: '#10b981',
    title: 'Volunteer database',
    desc: 'One central hub for every volunteer in your organization — searchable, filterable, and always up to date.',
    bullets: [
      'Rich profiles: skills, certifications, availability & history',
      'Custom fields for your organization\'s needs',
      'Segment and search across your entire team instantly',
      'Automated status tracking (active, inactive, onboarding)',
    ],
  },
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
  {
    icon: Shield,
    color: '#f0fdf4', iconColor: '#16a34a',
    title: 'Vetting & compliance',
    desc: 'Manage background checks, certifications, and required documents for every volunteer who joins your organization.',
    bullets: [
      'Document upload and verification queue',
      'Certification expiry tracking and alerts',
      'Vetting status visible across the platform',
      'Audit-ready compliance reporting',
    ],
  },
  {
    icon: Clock,
    color: '#fff7ed', iconColor: '#ea580c',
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
    color: '#fafafa', iconColor: '#64748b',
    title: 'Automations',
    desc: 'Set up triggers and automated actions so routine work happens without anyone having to remember to do it.',
    bullets: [
      'Onboarding email sequences for new volunteers',
      'Reminder chains for upcoming events',
      'Status-change triggered notifications',
      'Custom automation rules for your workflow',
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

      {/* Hero */}
      <section className="fp-hero">
        <div className="fp-hero-mesh" />
        <div className="fp-hero-grid" />
        <div className="fp-container" style={{ position: 'relative', zIndex: 1 }}>
          <div className="fp-eyebrow">
            <Settings className="w-3 h-3" /> Platform features
          </div>
          <h1 className="fp-h1">
            Everything your program<br />
            <em>actually needs</em>
          </h1>
          <p className="fp-sub">
            No bloated feature lists. No upsell gates. Just the tools that matter for running a volunteer program at any scale.
          </p>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <a href="/signup" className="btn-primary">
              Start free trial <ArrowRight className="w-4 h-4" />
            </a>
            <Link href="/how-it-works" className="btn-outline-light">
              See how it works
            </Link>
          </div>
          <div style={{ display: 'flex', gap: 20, marginTop: 24, flexWrap: 'wrap' }}>
            {['Free 30-day trial', 'No credit card required', 'Setup in 15 minutes'].map((t) => (
              <div key={t} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 500, color: 'rgba(255,255,255,0.4)' }}>
                <CheckCircle className="w-3.5 h-3.5" style={{ color: '#10b981' }} />
                {t}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Core features grid */}
      <section className="fp-section" style={{ background: 'white' }}>
        <div className="fp-container">
          <div>
            <div className="fp-section-eyebrow">
              <Zap className="w-3 h-3" /> Core platform
            </div>
            <h2 className="fp-section-h2">Built for the full <em>volunteer lifecycle</em></h2>
            <p className="fp-section-sub">
              From the moment someone applies to the day you celebrate their 500th hour — every step is covered.
            </p>
          </div>
          <div className="fp-card-grid">
            {CORE_FEATURES.map((f) => {
              const Icon = f.icon;
              return (
                <div key={f.title} className="fp-card">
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
      </section>

      {/* Volunteer Portal highlight */}
      <section className="fp-section fp-section-alt">
        <div className="fp-container">
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 80, alignItems: 'center' }}>
            <div>
              <div className="fp-section-eyebrow">
                <Users className="w-3 h-3" /> Volunteer-facing portal
              </div>
              <h2 className="fp-section-h2">A portal your volunteers will <em>actually use</em></h2>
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
                    <div style={{ width: 22, height: 22, borderRadius: '50%', background: '#d1fae5', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <CheckCircle className="w-3 h-3" style={{ color: '#10b981' }} aria-hidden="true" />
                    </div>
                    {item}
                  </li>
                ))}
              </ul>
              <a href="/signup" className="btn-primary">
                See it in action <ArrowRight className="w-4 h-4" />
              </a>
            </div>
            <div className="fp-feature-visual">
              <div style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.6px', marginBottom: 4 }}>
                My Volunteer Portal
              </div>
              {[
                { name: 'Sarah Johnson', event: 'Food Bank Drive · Sat 9am', status: 'Confirmed', bg: '#d1fae5', color: '#16a34a', avc: '#059669', av: 'SJ' },
                { name: 'Marcus T.', event: 'Community Cleanup · Sun 10am', status: 'Registered', bg: '#dbeafe', color: '#2563eb', avc: '#1d4ed8', av: 'MT' },
                { name: 'Emily Davis', event: 'Youth Mentorship · Mon 4pm', status: 'Pending', bg: '#fef3c7', color: '#b45309', avc: '#0d9488', av: 'ED' },
              ].map((r) => (
                <div key={r.name} className="fp-mini-row">
                  <div className="fp-mini-avatar" style={{ background: r.avc }}>{r.av}</div>
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 600, color: '#0f172a' }}>{r.name}</div>
                    <div style={{ fontSize: 11, color: '#94a3b8' }}>{r.event}</div>
                  </div>
                  <div className="fp-mini-badge" style={{ background: r.bg, color: r.color }}>{r.status}</div>
                </div>
              ))}
              <div style={{ marginTop: 8, padding: '14px 16px', background: '#f0fdf4', border: '1px solid #d1fae5', borderRadius: 12 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#15803d', marginBottom: 2 }}>142 hrs contributed</div>
                <div style={{ fontSize: 11, color: '#4ade80' }}>+18 hrs this month · Top 10% of volunteers</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="fp-cta-bg">
        <div className="fp-container" style={{ textAlign: 'center', position: 'relative', zIndex: 1 }}>
          <h2 className="fp-display" style={{ fontSize: 'clamp(32px, 4.5vw, 52px)', fontWeight: 600, color: 'white', letterSpacing: -1, lineHeight: 1.1, marginBottom: 18 }}>
            Ready to put these features to work?
          </h2>
          <p style={{ fontSize: 17, color: 'rgba(255,255,255,0.55)', maxWidth: 480, margin: '0 auto 36px', lineHeight: 1.65 }}>
            Start your free 30-day trial. No credit card, no setup fees — up and running in 15 minutes.
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 12, flexWrap: 'wrap' }}>
            <a href="/signup" className="btn-primary" style={{ fontSize: 16 }}>
              Start free trial <ArrowRight className="w-4 h-4" />
            </a>
            <Link href="/how-it-works" className="btn-outline-light" style={{ fontSize: 16 }}>
              See how it works
            </Link>
          </div>
        </div>
      </section>

      <PublicFooter />
    </div>
  );
}
