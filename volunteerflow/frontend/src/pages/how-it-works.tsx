import Head from 'next/head';
import Link from 'next/link';
import PublicNav from '@/components/PublicNav';
import PublicFooter from '@/components/PublicFooter';
import {
  ArrowRight, CheckCircle, Zap, Settings, Users,
  Calendar, MessageSquare, BarChart2, Shield,
} from 'lucide-react';

const styles = `
  @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400;0,500;0,600;0,700;1,400;1,600&family=DM+Sans:ital,opsz,wght@0,9..40,300;0,9..40,400;0,9..40,500;0,9..40,600;1,9..40,400&display=swap');

  .hiw { font-family: 'DM Sans', sans-serif; color: #0f172a; }
  .hiw-display { font-family: 'Playfair Display', serif; }

  .hiw-hero {
    background: #0a0f1e;
    position: relative; overflow: hidden;
    padding: 140px 0 96px;
  }
  .hiw-hero-mesh {
    position: absolute; inset: 0; pointer-events: none;
    background:
      radial-gradient(ellipse at 15% 60%, rgba(16,185,129,0.10) 0%, transparent 50%),
      radial-gradient(ellipse at 85% 25%, rgba(245,158,11,0.06) 0%, transparent 45%);
  }
  .hiw-hero-grid {
    position: absolute; inset: 0; pointer-events: none;
    background-image: linear-gradient(rgba(255,255,255,0.02) 1px, transparent 1px),
                      linear-gradient(90deg, rgba(255,255,255,0.02) 1px, transparent 1px);
    background-size: 60px 60px;
    mask-image: radial-gradient(ellipse at 50% 0%, black 0%, transparent 70%);
  }

  .hiw-container { max-width: 1120px; margin: 0 auto; padding: 0 24px; }
  .hiw-container-narrow { max-width: 760px; margin: 0 auto; padding: 0 24px; }

  .hiw-eyebrow-dark {
    display: inline-flex; align-items: center; gap: 8px;
    background: rgba(16,185,129,0.12);
    border: 1px solid rgba(16,185,129,0.25);
    border-radius: 99px; padding: 5px 14px;
    font-size: 12px; font-weight: 700;
    color: #34d399;
    text-transform: uppercase; letter-spacing: 0.5px;
    margin-bottom: 20px;
  }
  .hiw-eyebrow {
    display: inline-flex; align-items: center; gap: 8px;
    background: #f0fdf4; color: #16a34a;
    border-radius: 99px; padding: 5px 14px;
    font-size: 12px; font-weight: 700;
    text-transform: uppercase; letter-spacing: 0.5px;
    margin-bottom: 16px;
  }

  .hiw-h1 {
    font-family: 'Playfair Display', serif;
    font-size: clamp(38px, 5vw, 62px);
    font-weight: 600; color: white;
    line-height: 1.1; letter-spacing: -1px;
    margin-bottom: 20px;
  }
  .hiw-h1 em { color: #10b981; font-style: italic; }
  .hiw-hero-sub {
    font-size: 18px; color: rgba(255,255,255,0.65);
    line-height: 1.65; max-width: 540px; margin-bottom: 36px;
  }

  .hiw-section { padding: 96px 0; }
  .hiw-section-alt { background: #f8fafc; }

  .hiw-h2 {
    font-family: 'Playfair Display', serif;
    font-size: clamp(28px, 3.5vw, 42px);
    font-weight: 600; color: #0f172a;
    letter-spacing: -0.6px; line-height: 1.15;
    margin-bottom: 14px;
  }
  .hiw-h2 em { color: #10b981; font-style: italic; }
  .hiw-section-sub { font-size: 16px; color: #64748b; line-height: 1.65; max-width: 520px; }

  /* Steps */
  .hiw-steps { display: flex; flex-direction: column; gap: 0; margin-top: 64px; }
  .hiw-step {
    display: grid; grid-template-columns: 80px 1fr;
    gap: 0 40px; position: relative;
  }
  .hiw-step-left {
    display: flex; flex-direction: column; align-items: center;
  }
  .hiw-step-num {
    width: 56px; height: 56px; border-radius: 50%;
    background: #0f172a; color: white;
    font-family: 'Playfair Display', serif;
    font-size: 22px; font-weight: 600;
    display: flex; align-items: center; justify-content: center;
    flex-shrink: 0; z-index: 1;
    border: 3px solid white;
    box-shadow: 0 0 0 2px #e2e8f0;
  }
  .hiw-step-num.active { background: #10b981; box-shadow: 0 0 0 2px #d1fae5; }
  .hiw-step-line {
    width: 2px; background: #e2e8f0; flex: 1;
    min-height: 40px; margin: 8px 0;
  }
  .hiw-step:last-child .hiw-step-line { display: none; }

  .hiw-step-body {
    padding-bottom: 56px;
  }
  .hiw-step:last-child .hiw-step-body { padding-bottom: 0; }

  .hiw-step-label {
    font-size: 11px; font-weight: 700; color: #10b981;
    text-transform: uppercase; letter-spacing: 0.8px;
    margin-bottom: 8px; margin-top: 14px;
  }
  .hiw-step-title {
    font-family: 'Playfair Display', serif;
    font-size: 24px; font-weight: 600; color: #0f172a;
    line-height: 1.2; margin-bottom: 12px;
  }
  .hiw-step-desc { font-size: 15px; color: #64748b; line-height: 1.7; margin-bottom: 20px; }
  .hiw-step-bullets { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 8px; }
  .hiw-step-bullets li {
    display: flex; align-items: flex-start; gap: 8px;
    font-size: 14px; color: #475569; line-height: 1.5;
  }

  .hiw-step-visual {
    background: #f8fafc; border: 1.5px solid #f1f5f9;
    border-radius: 16px; padding: 20px;
    margin-top: 20px; display: flex; flex-direction: column; gap: 10px;
  }
  .hiw-mini-stat-row { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
  .hiw-mini-stat {
    background: white; border: 1px solid #f1f5f9;
    border-radius: 10px; padding: 12px;
    text-align: center;
  }
  .hiw-mini-stat-val { font-size: 20px; font-weight: 700; color: #0f172a; font-family: 'Playfair Display', serif; }
  .hiw-mini-stat-label { font-size: 10px; color: #94a3b8; margin-top: 2px; font-weight: 500; }
  .hiw-mini-row {
    display: flex; align-items: center; gap: 10px;
    background: white; border: 1px solid #f1f5f9;
    border-radius: 10px; padding: 10px 14px;
  }
  .hiw-mini-avatar {
    width: 28px; height: 28px; border-radius: 50%;
    display: flex; align-items: center; justify-content: center;
    font-size: 10px; font-weight: 700; color: white; flex-shrink: 0;
  }
  .hiw-mini-badge {
    font-size: 10px; font-weight: 700; padding: 3px 9px;
    border-radius: 99px; margin-left: auto; flex-shrink: 0;
  }

  /* FAQ */
  .hiw-faq { display: flex; flex-direction: column; gap: 16px; margin-top: 48px; }
  .hiw-faq-item {
    background: white; border: 1.5px solid #f1f5f9;
    border-radius: 16px; padding: 24px 28px;
  }
  .hiw-faq-q { font-size: 15px; font-weight: 700; color: #0f172a; margin-bottom: 8px; }
  .hiw-faq-a { font-size: 14px; color: #64748b; line-height: 1.65; }

  /* CTA */
  .hiw-cta-bg {
    background: #0a0f1e; position: relative; overflow: hidden; padding: 96px 0;
  }
  .hiw-cta-bg::before {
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
    .hiw-section { padding: 64px 0; }
    .hiw-hero { padding: 120px 0 64px; }
    .hiw-step { grid-template-columns: 60px 1fr; gap: 0 24px; }
  }
  @media (max-width: 600px) {
    .hiw-section { padding: 52px 0; }
    .hiw-step { grid-template-columns: 48px 1fr; gap: 0 16px; }
    .hiw-mini-stat-row { grid-template-columns: 1fr 1fr; }
  }
`;

const STEPS = [
  {
    num: '1',
    label: 'Day 1 — 15 minutes',
    title: 'Set up your organization',
    desc: 'Create your account, brand your volunteer portal with your logo and colors, and configure your application form. No technical knowledge required.',
    bullets: [
      'Choose a subdomain (e.g. yourorg.volunteerflow.us)',
      'Upload your logo and set your brand colors',
      'Build your volunteer application form with drag-and-drop fields',
      'Configure approval workflows and notification preferences',
    ],
    visual: 'setup',
  },
  {
    num: '2',
    label: 'Day 1–7 — Build your team',
    title: 'Add volunteers and create events',
    desc: 'Import your existing volunteer list, or share your portal link and let people self-register. Create your first event with shifts and set capacities.',
    bullets: [
      'Import volunteers via CSV or invite by email',
      'Volunteers self-register through your branded portal',
      'Create events with multiple shifts and capacity limits',
      'Publish events — volunteers can sign up instantly',
    ],
    visual: 'volunteers',
  },
  {
    num: '3',
    label: 'Ongoing — Stay in control',
    title: 'Manage, communicate, and track everything',
    desc: 'Review applications, approve or reject with one click, send targeted messages, and monitor your program from the dashboard — all in one place.',
    bullets: [
      'Review and approve applications from the dashboard',
      'Send event reminders and updates to specific groups',
      'Track hours, attendance, and engagement trends',
      'Generate reports for grants, boards, and compliance',
    ],
    visual: 'dashboard',
  },
];

const FAQS = [
  {
    q: 'How long does it actually take to set up?',
    a: 'Most coordinators have their portal live and their first event published within 15–20 minutes of signing up. There\'s no technical setup required — if you can fill out a form online, you can set up VolunteerFlow.',
  },
  {
    q: 'Do my volunteers need to create an account?',
    a: 'Volunteers create a free account through your branded portal when they apply. It takes under 2 minutes and gives them access to their personal dashboard, event calendar, and hour history.',
  },
  {
    q: 'Can I import my existing volunteer list?',
    a: 'Yes. You can import volunteers via CSV from any spreadsheet. We also support direct import from Google Sheets. Existing volunteers receive an invite to claim their profile.',
  },
  {
    q: 'What happens after the 30-day trial?',
    a: 'At the end of your trial you\'ll choose a plan. Your data is always yours — if you decide not to continue, you can export everything at any time. No lock-in.',
  },
  {
    q: 'Is there a limit on volunteers or events?',
    a: 'Limits depend on your plan. The Starter plan includes up to 250 volunteers and unlimited events. Growth and Pro plans have higher or unlimited volunteer counts. See our pricing page for details.',
  },
];

export default function HowItWorksPage() {
  return (
    <div className="hiw">
      <Head>
        <title>How It Works — VolunteerFlow</title>
        <meta name="description" content="Get your volunteer program running in three simple steps. See how VolunteerFlow works — from setup to managing your first event, it takes under 15 minutes." />
      </Head>
      <style dangerouslySetInnerHTML={{ __html: styles }} />
      <PublicNav />

      {/* Hero */}
      <section className="hiw-hero">
        <div className="hiw-hero-mesh" />
        <div className="hiw-hero-grid" />
        <div className="hiw-container" style={{ position: 'relative', zIndex: 1 }}>
          <div className="hiw-eyebrow-dark">
            <Zap className="w-3 h-3" /> Get started in minutes
          </div>
          <h1 className="hiw-h1">
            Three steps to a<br />
            <em>better-run program</em>
          </h1>
          <p className="hiw-hero-sub">
            No complicated onboarding. No IT department needed. Most organizations are fully set up and running their first event within the same day they sign up.
          </p>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <a href="/signup" className="btn-primary">
              Start free trial <ArrowRight className="w-4 h-4" />
            </a>
            <Link href="/features" className="btn-outline-light">
              Explore features
            </Link>
          </div>
          <div style={{ display: 'flex', gap: 20, marginTop: 24, flexWrap: 'wrap' }}>
            {['No credit card required', 'Free 30-day trial', 'Setup in 15 minutes'].map((t) => (
              <div key={t} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 500, color: 'rgba(255,255,255,0.4)' }}>
                <CheckCircle className="w-3.5 h-3.5" style={{ color: '#10b981' }} aria-hidden="true" />
                {t}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Steps */}
      <section className="hiw-section" style={{ background: 'white' }}>
        <div className="hiw-container-narrow">
          <div className="hiw-eyebrow">
            <Settings className="w-3 h-3" /> The process
          </div>
          <h2 className="hiw-h2">Simple from <em>day one</em></h2>
          <p className="hiw-section-sub">
            Here's exactly what happens when you sign up — no surprises, no hidden complexity.
          </p>

          <div className="hiw-steps">
            {STEPS.map((step, i) => (
              <div key={step.num} className="hiw-step">
                <div className="hiw-step-left">
                  <div className={`hiw-step-num ${i === 0 ? 'active' : ''}`}>{step.num}</div>
                  <div className="hiw-step-line" />
                </div>
                <div className="hiw-step-body">
                  <div className="hiw-step-label">{step.label}</div>
                  <div className="hiw-step-title">{step.title}</div>
                  <div className="hiw-step-desc">{step.desc}</div>
                  <ul className="hiw-step-bullets">
                    {step.bullets.map((b) => (
                      <li key={b}>
                        <CheckCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" style={{ color: '#10b981' }} aria-hidden="true" />
                        {b}
                      </li>
                    ))}
                  </ul>

                  {/* Inline visual */}
                  {step.visual === 'setup' && (
                    <div className="hiw-step-visual">
                      <div style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.6px', marginBottom: 6 }}>Your volunteer portal</div>
                      <div style={{ background: 'white', border: '1px solid #f1f5f9', borderRadius: 10, padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 12 }}>
                        <div style={{ width: 36, height: 36, borderRadius: 8, background: '#d1fae5', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <Users className="w-4 h-4" style={{ color: '#10b981' }} aria-hidden="true" />
                        </div>
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a' }}>yourorg.volunteerflow.us</div>
                          <div style={{ fontSize: 11, color: '#94a3b8' }}>Branded portal · Live in minutes</div>
                        </div>
                        <div style={{ marginLeft: 'auto', fontSize: 11, fontWeight: 700, color: '#10b981', background: '#d1fae5', padding: '3px 10px', borderRadius: 99 }}>Live</div>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                        {[{ label: 'Application form', icon: '📋' }, { label: 'Event calendar', icon: '📅' }, { label: 'Hour logging', icon: '⏱️' }, { label: 'Profile & docs', icon: '👤' }].map((item) => (
                          <div key={item.label} style={{ background: 'white', border: '1px solid #f1f5f9', borderRadius: 8, padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 500, color: '#334155' }}>
                            <span>{item.icon}</span> {item.label}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {step.visual === 'volunteers' && (
                    <div className="hiw-step-visual">
                      <div style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.6px', marginBottom: 6 }}>Recent applications</div>
                      {[
                        { name: 'Sarah Johnson', event: 'Food Bank Drive', status: 'Approved', bg: '#d1fae5', color: '#16a34a', avc: '#059669', av: 'SJ' },
                        { name: 'Marcus T.', event: 'Community Cleanup', status: 'Pending', bg: '#fef3c7', color: '#b45309', avc: '#1d4ed8', av: 'MT' },
                        { name: 'Emily Davis', event: 'Youth Mentorship', status: 'Approved', bg: '#d1fae5', color: '#16a34a', avc: '#0d9488', av: 'ED' },
                      ].map((r) => (
                        <div key={r.name} className="hiw-mini-row">
                          <div className="hiw-mini-avatar" style={{ background: r.avc }}>{r.av}</div>
                          <div>
                            <div style={{ fontSize: 12, fontWeight: 600, color: '#0f172a' }}>{r.name}</div>
                            <div style={{ fontSize: 11, color: '#94a3b8' }}>{r.event}</div>
                          </div>
                          <div className="hiw-mini-badge" style={{ background: r.bg, color: r.color }}>{r.status}</div>
                        </div>
                      ))}
                    </div>
                  )}

                  {step.visual === 'dashboard' && (
                    <div className="hiw-step-visual">
                      <div style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.6px', marginBottom: 6 }}>Dashboard overview</div>
                      <div className="hiw-mini-stat-row">
                        {[
                          { val: '142', label: 'Active volunteers' },
                          { val: '8', label: 'Upcoming events' },
                          { val: '2,456', label: 'Hours logged' },
                        ].map((s) => (
                          <div key={s.label} className="hiw-mini-stat">
                            <div className="hiw-mini-stat-val">{s.val}</div>
                            <div className="hiw-mini-stat-label">{s.label}</div>
                          </div>
                        ))}
                      </div>
                      <div style={{ background: '#f0fdf4', border: '1px solid #d1fae5', borderRadius: 10, padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 10 }}>
                        <BarChart2 className="w-4 h-4 shrink-0" style={{ color: '#10b981' }} aria-hidden="true" />
                        <div style={{ fontSize: 12, fontWeight: 600, color: '#15803d' }}>Retention rate: 78% — Healthy</div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* What's included */}
      <section className="hiw-section hiw-section-alt">
        <div className="hiw-container">
          <div style={{ textAlign: 'center', marginBottom: 56 }}>
            <div className="hiw-eyebrow" style={{ margin: '0 auto 16px' }}>
              <CheckCircle className="w-3 h-3" /> What's included
            </div>
            <h2 className="hiw-h2" style={{ textAlign: 'center' }}>Everything in <em>every plan</em></h2>
            <p className="hiw-section-sub" style={{ margin: '0 auto', textAlign: 'center' }}>
              No features locked behind expensive tiers. Every plan includes the full platform.
            </p>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
            {[
              { icon: Users, label: 'Volunteer database', color: '#d1fae5', iconColor: '#10b981' },
              { icon: Calendar, label: 'Event scheduling', color: '#dbeafe', iconColor: '#3b82f6' },
              { icon: MessageSquare, label: 'Messaging tools', color: '#fef3c7', iconColor: '#f59e0b' },
              { icon: Shield, label: 'Vetting & compliance', color: '#f0fdf4', iconColor: '#16a34a' },
              { icon: BarChart2, label: 'Reporting & analytics', color: '#fce7f3', iconColor: '#ec4899' },
              { icon: Zap, label: 'Automations', color: '#ede9fe', iconColor: '#8b5cf6' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.label} style={{ background: 'white', border: '1.5px solid #f1f5f9', borderRadius: 14, padding: '20px 22px', display: 'flex', alignItems: 'center', gap: 14 }}>
                  <div style={{ width: 40, height: 40, borderRadius: 10, background: item.color, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <Icon className="w-4 h-4" style={{ color: item.iconColor }} aria-hidden="true" />
                  </div>
                  <span style={{ fontSize: 14, fontWeight: 600, color: '#0f172a' }}>{item.label}</span>
                </div>
              );
            })}
          </div>
          <div style={{ textAlign: 'center', marginTop: 36 }}>
            <Link href="/features" style={{ fontSize: 14, fontWeight: 600, color: '#10b981', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              See full feature list <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="hiw-section" style={{ background: 'white' }}>
        <div className="hiw-container-narrow">
          <div className="hiw-eyebrow">
            <MessageSquare className="w-3 h-3" /> Common questions
          </div>
          <h2 className="hiw-h2">Questions about <em>getting started</em></h2>
          <div className="hiw-faq">
            {FAQS.map((faq) => (
              <div key={faq.q} className="hiw-faq-item">
                <div className="hiw-faq-q">{faq.q}</div>
                <div className="hiw-faq-a">{faq.a}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="hiw-cta-bg">
        <div className="hiw-container" style={{ textAlign: 'center', position: 'relative', zIndex: 1 }}>
          <h2 className="hiw-display" style={{ fontSize: 'clamp(32px, 4.5vw, 52px)', fontWeight: 600, color: 'white', letterSpacing: -1, lineHeight: 1.1, marginBottom: 18 }}>
            Ready to get started?
          </h2>
          <p style={{ fontSize: 17, color: 'rgba(255,255,255,0.55)', maxWidth: 460, margin: '0 auto 36px', lineHeight: 1.65 }}>
            Join 1,200+ organizations already running better programs. Free 30-day trial, no credit card required.
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 12, flexWrap: 'wrap' }}>
            <a href="/signup" className="btn-primary" style={{ fontSize: 16 }}>
              Start free trial <ArrowRight className="w-4 h-4" />
            </a>
            <Link href="/features" className="btn-outline-light" style={{ fontSize: 16 }}>
              Explore features
            </Link>
          </div>
          <p style={{ marginTop: 16, fontSize: 13, color: 'rgba(255,255,255,0.3)' }}>No credit card required · Set up in 15 minutes · Cancel anytime</p>
        </div>
      </section>

      <PublicFooter />
    </div>
  );
}
