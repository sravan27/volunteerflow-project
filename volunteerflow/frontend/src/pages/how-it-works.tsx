import Head from 'next/head';
import Link from 'next/link';
import PublicNav from '@/components/PublicNav';
import PublicFooter from '@/components/PublicFooter';
import {
  ArrowRight, CheckCircle, Zap, Settings, Users,
  MessageSquare, BarChart2, FileText, Calendar, Clock, User,
} from 'lucide-react';

const styles = `

  .hiw { font-family: var(--font-dm-sans), sans-serif; color: white; background: #0a0f1e; }
  .hiw-display { font-family: var(--font-playfair), serif; }

  .hiw-page-intro {
    background: #060a14;
    border-bottom: 1px solid rgba(255,255,255,0.07);
    padding: 120px 0 80px;
  }
  .hiw-intro-h1 {
    font-family: var(--font-playfair), serif;
    font-size: clamp(34px, 4.5vw, 54px);
    font-weight: 400; color: white;
    line-height: 1.06; letter-spacing: -1.2px;
    margin-bottom: 20px;
  }
  .hiw-intro-h1 em { color: #10b981; font-style: italic; }
  .hiw-intro-sub {
    font-size: 17px; color: rgba(255,255,255,0.55);
    line-height: 1.65; max-width: 520px; margin-bottom: 32px;
  }
  .hiw-intro-btn {
    display: inline-flex; align-items: center; gap: 8px;
    background: #10b981; color: white;
    font-size: 15px; font-weight: 600;
    padding: 10px 24px; border-radius: 9999px;
    text-decoration: none; transition: background 0.2s, transform 0.3s cubic-bezier(0.16, 1, 0.3, 1);
  }
  .hiw-intro-btn:hover { background: #059669; transform: translateY(-2px); }
  .hiw-intro-btn:active { transform: translateY(1px) scale(0.98); }
  .hiw-intro-btn-outline {
    display: inline-flex; align-items: center; gap: 8px;
    border: 1.5px solid rgba(255,255,255,0.15); color: rgba(255,255,255,0.75);
    font-size: 15px; font-weight: 600;
    padding: 10px 24px; border-radius: 9999px;
    text-decoration: none; transition: border-color 0.2s, color 0.2s;
  }
  .hiw-intro-btn-outline:hover { border-color: rgba(255,255,255,0.35); color: white; }
  .hiw-intro-badges {
    display: flex; gap: 20px; flex-wrap: wrap; margin-top: 20px;
  }
  .hiw-intro-badge {
    display: flex; align-items: center; gap: 6px;
    font-size: 13px; font-weight: 500; color: rgba(255,255,255,0.55);
  }

  .hiw-container { max-width: 1120px; margin: 0 auto; padding: 0 24px; }
  .hiw-container-narrow { max-width: 760px; margin: 0 auto; padding: 0 24px; }

  .hiw-eyebrow {
    display: inline-flex; align-items: center; gap: 6px;
    background: rgba(16,185,129,0.10);
    border: 1px solid rgba(16,185,129,0.25);
    border-radius: 9999px;
    padding: 4px 12px;
    font-size: 11px; font-weight: 700;
    color: #34d399;
    text-transform: uppercase; letter-spacing: 0.5px;
    margin-bottom: 14px;
  }

  .hiw-section { padding: 96px 0; }
  .hiw-section-alt { background: #060a14; }

  .hiw-h2 {
    font-family: var(--font-playfair), serif;
    font-size: clamp(28px, 3.5vw, 42px);
    font-weight: 400; color: white;
    letter-spacing: -1px; line-height: 1.08;
    margin-bottom: 14px;
  }
  .hiw-h2 em { color: #10b981; font-style: italic; }
  .hiw-section-sub { font-size: 16px; color: rgba(255,255,255,0.55); line-height: 1.65; max-width: 520px; }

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
    width: 48px; height: 48px; border-radius: 50%;
    background: rgba(255,255,255,0.06); color: white;
    font-family: var(--font-playfair), serif;
    font-size: 20px; font-weight: 400;
    display: flex; align-items: center; justify-content: center;
    flex-shrink: 0; z-index: 1;
    border: 1px solid rgba(255,255,255,0.12);
  }
  .hiw-step-num.active { background: #10b981; border-color: rgba(16,185,129,0.5); }
  .hiw-step-line {
    width: 2px; background: rgba(255,255,255,0.1); flex: 1;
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
    font-family: var(--font-playfair), serif;
    font-size: 24px; font-weight: 400; color: white;
    line-height: 1.2; margin-bottom: 12px;
  }
  .hiw-step-desc { font-size: 15px; color: rgba(255,255,255,0.55); line-height: 1.7; margin-bottom: 20px; }
  .hiw-step-bullets { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 8px; }
  .hiw-step-bullets li {
    display: flex; align-items: flex-start; gap: 8px;
    font-size: 14px; color: rgba(255,255,255,0.55); line-height: 1.5;
  }

  .hiw-step-visual {
    background: rgba(255,255,255,0.04); border: 1.5px solid rgba(255,255,255,0.08);
    border-radius: 16px; padding: 20px;
    margin-top: 20px; display: flex; flex-direction: column; gap: 10px;
  }
  .hiw-mini-stat-row { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
  .hiw-mini-stat {
    background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.1);
    border-radius: 10px; padding: 12px;
    text-align: center;
  }
  .hiw-mini-stat-val { font-size: 20px; font-weight: 700; color: white; font-family: var(--font-playfair), serif; }
  .hiw-mini-stat-label { font-size: 10px; color: rgba(255,255,255,0.4); margin-top: 2px; font-weight: 500; }
  .hiw-mini-row {
    display: flex; align-items: center; gap: 10px;
    background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.1);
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
    background: rgba(255,255,255,0.04); border: 1.5px solid rgba(255,255,255,0.08);
    border-radius: 16px; padding: 24px 28px;
  }
  .hiw-faq-q { font-size: 15px; font-weight: 700; color: white; margin-bottom: 8px; }
  .hiw-faq-a { font-size: 14px; color: rgba(255,255,255,0.55); line-height: 1.65; }

  /* CTA */
  .hiw-cta-bg {
    background: #060a14; position: relative; overflow: hidden; padding: 96px 0;
  }
  .hiw-cta-bg::before {
    content: '';
    position: absolute; inset: 0;
    background: radial-gradient(ellipse at 50% 100%, rgba(16,185,129,0.12) 0%, transparent 60%);
    pointer-events: none;
  }

  @media (max-width: 900px) {
    .hiw-section { padding: 64px 0; }
    .hiw-page-intro { padding: 60px 0 48px; }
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
    a: 'The Launch plan includes unlimited volunteers and unlimited events. Flow and Impact plans add advanced capabilities like HIPAA controls, SSO, and dedicated support. See our pricing page for details.',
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

      {/* Page intro — light, left-aligned */}
      <section className="hiw-page-intro">
        <div className="hiw-container">
          <div style={{ maxWidth: 580 }}>
            <div className="hiw-eyebrow" style={{ marginBottom: 16 }}>
              <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#10b981', display: 'inline-block', flexShrink: 0 }} />
              Get started in minutes
            </div>
            <h1 className="hiw-intro-h1">
              Three steps to a<br />
              <em>better-run program</em>
            </h1>
            <p className="hiw-intro-sub">
              No complicated onboarding. No IT department needed. Most organizations are fully set up and running their first event within the same day they sign up.
            </p>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <a href="/signup" className="hiw-intro-btn">
                Start free trial <ArrowRight className="w-4 h-4" />
              </a>
              <Link href="/features" className="hiw-intro-btn-outline">
                Explore features
              </Link>
            </div>
            <div className="hiw-intro-badges">
              {['Up and running today', 'No IT needed', 'Cancel anytime'].map((t) => (
                <div key={t} className="hiw-intro-badge">
                  <CheckCircle style={{ width: 14, height: 14, color: '#10b981', flexShrink: 0 }} aria-hidden="true" />
                  {t}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Steps */}
      <section className="hiw-section" style={{ background: '#0a0f1e' }}>
        <div className="hiw-container-narrow">
          <div className="hiw-eyebrow">
            <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#10b981', display: 'inline-block', flexShrink: 0 }} />
            The process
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
                      <div style={{ fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.4)', textTransform: 'uppercase', letterSpacing: '0.6px', marginBottom: 6 }}>Your volunteer portal</div>
                      <div style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 10, padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 12 }}>
                        <div style={{ width: 36, height: 36, borderRadius: 8, background: 'rgba(16,185,129,0.10)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <Users className="w-4 h-4" style={{ color: '#10b981' }} aria-hidden="true" />
                        </div>
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 700, color: 'white' }}>yourorg.volunteerflow.us</div>
                          <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)' }}>Branded portal · Live in minutes</div>
                        </div>
                        <div style={{ marginLeft: 'auto', fontSize: 11, fontWeight: 700, color: '#10b981', background: 'rgba(16,185,129,0.10)', padding: '3px 10px', borderRadius: 99 }}>Live</div>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                        {[
                          { label: 'Application form', Icon: FileText },
                          { label: 'Event calendar', Icon: Calendar },
                          { label: 'Hour logging', Icon: Clock },
                          { label: 'Profile & docs', Icon: User },
                        ].map(({ label, Icon }) => (
                          <div key={label} style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 500, color: 'rgba(255,255,255,0.7)' }}>
                            <Icon style={{ width: 14, height: 14, color: '#10b981', flexShrink: 0 }} />
                            {label}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {step.visual === 'volunteers' && (
                    <div className="hiw-step-visual">
                      <div style={{ fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.4)', textTransform: 'uppercase', letterSpacing: '0.6px', marginBottom: 6 }}>Recent applications</div>
                      {[
                        { name: 'Alex Rivera', event: 'Food Bank Drive', status: 'Approved', bg: 'rgba(16,185,129,0.10)', color: '#10b981', avc: '#0d9488', av: 'AR' },
                        { name: 'Jordan Kim', event: 'Community Cleanup', status: 'Pending', bg: '#fef3c7', color: '#b45309', avc: '#1d4ed8', av: 'JK' },
                        { name: 'Taylor B.', event: 'Youth Mentorship', status: 'Approved', bg: '#d1fae5', color: '#10b981', avc: '#0d9488', av: 'TB' },
                      ].map((r) => (
                        <div key={r.name} className="hiw-mini-row">
                          <div className="hiw-mini-avatar" style={{ background: r.avc }}>{r.av}</div>
                          <div>
                            <div style={{ fontSize: 12, fontWeight: 600, color: 'white' }}>{r.name}</div>
                            <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)' }}>{r.event}</div>
                          </div>
                          <div className="hiw-mini-badge" style={{ background: r.bg, color: r.color }}>{r.status}</div>
                        </div>
                      ))}
                    </div>
                  )}

                  {step.visual === 'dashboard' && (
                    <div className="hiw-step-visual">
                      <div style={{ fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.4)', textTransform: 'uppercase', letterSpacing: '0.6px', marginBottom: 6 }}>Dashboard overview</div>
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
                      <div style={{ background: 'rgba(16,185,129,0.06)', border: '1px solid rgba(16,185,129,0.15)', borderRadius: 10, padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 10 }}>
                        <BarChart2 className="w-4 h-4 shrink-0" style={{ color: '#10b981' }} aria-hidden="true" />
                        <div style={{ fontSize: 12, fontWeight: 600, color: '#10b981' }}>Retention rate: 78% — Healthy</div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features link */}
      <section className="hiw-section hiw-section-alt">
        <div className="hiw-container" style={{ textAlign: 'center' }}>
          <p style={{ fontSize: 16, color: 'rgba(255,255,255,0.55)', marginBottom: 16 }}>
            Every plan includes the full platform — no features locked behind expensive tiers.
          </p>
          <Link href="/features" style={{ fontSize: 15, fontWeight: 600, color: '#10b981', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            See everything that's included <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </section>

      {/* FAQ */}
      <section className="hiw-section" style={{ background: '#0a0f1e' }}>
        <div className="hiw-container-narrow">
          <div className="hiw-eyebrow">
            <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#10b981', display: 'inline-block', flexShrink: 0 }} />
            Common questions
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
          <h2 className="hiw-display" style={{ fontSize: 'clamp(32px, 4.5vw, 52px)', fontWeight: 400, color: 'white', letterSpacing: '-1px', lineHeight: 1.08, marginBottom: 18 }}>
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
          <p style={{ marginTop: 16, fontSize: 13, color: 'rgba(255,255,255,0.3)' }}>All features included in your trial · Set up in 15 minutes · Cancel anytime</p>
        </div>
      </section>

      <PublicFooter />
    </div>
  );
}
