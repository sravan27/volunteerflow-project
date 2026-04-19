import Head from 'next/head';
import PublicNav from '@/components/PublicNav';
import PublicFooter from '@/components/PublicFooter';
import { ArrowRight, Heart, Users, Zap, Globe, Shield } from 'lucide-react';

const pageStyles = `
  .about-page { font-family: var(--font-dm-sans), sans-serif; color: #0f172a; }

  /* ── Hero — matches landing/pricing hero exactly ── */
  .about-hero-bg {
    background: #060a14;
    position: relative;
    overflow: hidden;
  }
  .about-hero-mesh {
    position: absolute; inset: 0; pointer-events: none;
    background:
      radial-gradient(ellipse at 20% 50%, rgba(16,185,129,0.10) 0%, transparent 55%),
      radial-gradient(ellipse at 80% 20%, rgba(16,185,129,0.05) 0%, transparent 45%);
  }
  .about-hero-grid {
    position: absolute; inset: 0; pointer-events: none;
    background-image: linear-gradient(rgba(255,255,255,0.02) 1px, transparent 1px),
                      linear-gradient(90deg, rgba(255,255,255,0.02) 1px, transparent 1px);
    background-size: 40px 40px;
    mask-image: radial-gradient(ellipse at 50% 0%, black 0%, transparent 70%);
  }

  /* ── Shared layout ── */
  .about-container { max-width: 1040px; margin: 0 auto; padding: 0 24px; }

  /* ── Veteran badge (hero pill) ── */
  .about-veteran-badge {
    display: inline-flex; align-items: center; gap: 8px;
    background: rgba(16,185,129,0.10);
    border: 1px solid rgba(16,185,129,0.25);
    border-radius: 9999px; padding: 5px 12px;
    font-size: 11px; font-weight: 700; color: #34d399;
    text-transform: uppercase; letter-spacing: 0.3px;
    margin-bottom: 14px;
  }
  .about-veteran-badge-dot {
    width: 5px; height: 5px; border-radius: 50%;
    background: #10b981;
    flex-shrink: 0;
  }

  /* ── Dark section headings / body ── */
  .about-eyebrow-dark {
    display: inline-flex; align-items: center; gap: 6px;
    background: rgba(16,185,129,0.10);
    border: 1px solid rgba(16,185,129,0.25);
    border-radius: 9999px; padding: 4px 12px;
    font-size: 11px; font-weight: 700; color: #34d399;
    text-transform: uppercase; letter-spacing: 0.5px;
    margin-bottom: 20px;
  }
  .about-h1 {
    font-family: var(--font-playfair), serif;
    font-size: clamp(38px, 5.5vw, 60px);
    font-weight: 400; color: white;
    line-height: 1.02; letter-spacing: -1.5px;
    margin-bottom: 24px;
  }
  .about-h1 em { color: #10b981; font-style: italic; }
  .about-h2-dark {
    font-family: var(--font-playfair), serif;
    font-size: clamp(28px, 3.5vw, 44px);
    font-weight: 400; color: white;
    letter-spacing: -1px; line-height: 1.08; margin-bottom: 16px;
  }
  .about-h2-dark em { color: #10b981; font-style: italic; }
  .about-sub-dark { font-size: 17px; color: rgba(255,255,255,0.55); line-height: 1.7; max-width: 560px; }

  /* ── Light section headings / body ── */
  .about-eyebrow-light {
    display: inline-flex; align-items: center; gap: 6px;
    font-size: 11px; font-weight: 700;
    color: #94a3b8;
    text-transform: uppercase; letter-spacing: 1.2px;
    margin-bottom: 14px;
  }
  .about-h2-light {
    font-family: var(--font-playfair), serif;
    font-size: clamp(28px, 3.5vw, 44px);
    font-weight: 400; color: #0f172a;
    letter-spacing: -1px; line-height: 1.08; margin-bottom: 16px;
  }
  .about-h2-light em { color: #10b981; font-style: italic; }
  .about-sub-light { font-size: 17px; color: #64748b; line-height: 1.7; max-width: 560px; }

  /* ── Buttons ── */
  .btn-about-primary {
    display: inline-flex; align-items: center; gap: 8px;
    background: #10b981;
    color: white; font-weight: 600; font-size: 15px;
    padding: 10px 24px; border-radius: 9999px;
    text-decoration: none;
    transition: transform 0.3s cubic-bezier(0.16, 1, 0.3, 1), background 0.2s;
  }
  .btn-about-primary:hover { transform: translateY(-2px); background: #059669; }
  .btn-about-primary:active { transform: translateY(1px) scale(0.98); }
  .btn-about-secondary {
    display: inline-flex; align-items: center; gap: 8px;
    border: 1.5px solid rgba(255,255,255,0.15);
    color: rgba(255,255,255,0.75); font-weight: 600; font-size: 15px;
    padding: 10px 24px; border-radius: 9999px;
    text-decoration: none; transition: border-color 0.2s, color 0.2s;
  }
  .btn-about-secondary:hover { border-color: rgba(255,255,255,0.35); color: white; }

  /* ── Value cards — on light bg ── */
  .value-card {
    background: white;
    border: 1.5px solid #f1f5f9;
    border-radius: 20px; padding: 32px;
    transition: border-color 0.2s, box-shadow 0.2s, transform 0.2s;
  }
  .value-card:hover { border-color: rgba(16,185,129,0.3); box-shadow: none; transform: translateY(-3px); }
  .value-icon {
    width: 52px; height: 52px; border-radius: 14px;
    background: rgba(16,185,129,0.08); border: 1px solid rgba(16,185,129,0.15);
    display: flex; align-items: center; justify-content: center;
    margin-bottom: 20px;
  }

  /* ── Stats card — on light bg ── */
  .about-stats-card {
    background: white;
    border: 1.5px solid #e2e8f0;
    border-radius: 20px; padding: 40px;
    box-shadow: 0 4px 24px rgba(0,0,0,0.05);
  }
  .about-stat-divider { border: none; border-top: 1px solid #f1f5f9; margin: 28px 0; }

  /* ── Final CTA — dark ── */
  .about-cta-bg {
    background: #060a14;
    position: relative; overflow: hidden;
  }
  .about-cta-bg::before {
    content: '';
    position: absolute; inset: 0;
    background: radial-gradient(ellipse at 50% 100%, rgba(16,185,129,0.12) 0%, transparent 60%);
    pointer-events: none;
  }

  /* ── Entrance animation ── */
  @keyframes about-fade-up { from { opacity: 0; transform: translateY(20px); } to { opacity: 1; transform: translateY(0); } }
  .about-fade-up { animation: about-fade-up 0.6s ease both; }
  .about-fade-up-1 { animation: about-fade-up 0.6s ease 0.1s both; }
  .about-fade-up-2 { animation: about-fade-up 0.6s ease 0.2s both; }

  /* ── Asymmetric hero layout ── */
  .about-hero-inner {
    display: grid;
    grid-template-columns: 1fr 380px;
    gap: 80px;
    align-items: center;
  }
  .about-credential-panel {
    display: flex; flex-direction: column; gap: 16px;
  }
  .about-credential-card {
    background: rgba(255,255,255,0.04);
    border: 1px solid rgba(255,255,255,0.08);
    border-radius: 16px;
    padding: 20px 24px;
  }
  .about-credential-card-green {
    background: rgba(16,185,129,0.06);
    border: 1px solid rgba(16,185,129,0.15);
    border-radius: 16px;
    padding: 20px 24px;
  }
  .about-stat-row { margin-bottom: 10px; }
  .about-stat-row:last-child { margin-bottom: 0; }
  @media (max-width: 900px) {
    .about-hero-inner { grid-template-columns: 1fr; gap: 48px; }
    .about-credential-panel { flex-direction: row; flex-wrap: wrap; }
    .about-credential-card, .about-credential-card-green { flex: 1; min-width: 220px; }
  }
`;

const VALUES = [
  { icon: Heart, title: 'Mission-first', body: 'We believe volunteer management software should help organizations focus on their mission, not their inbox.' },
  { icon: Users, title: 'Built for people', body: 'Every feature starts with the coordinator and the volunteer in mind — real workflows, real problems, real solutions.' },
  { icon: Zap, title: 'Simple by default', body: 'Powerful tools shouldn\'t require a manual. VolunteerFlow is designed to be intuitive from day one.' },
  { icon: Globe, title: 'Community impact', body: 'Every volunteer hour coordinated through VolunteerFlow is an hour spent on real impact. That ripple effect drives everything we build.' },
];

export default function AboutPage() {
  return (
    <div className="about-page">
      <Head>
        <title>About — VolunteerFlow</title>
        <meta name="description" content="Learn about VolunteerFlow — the volunteer management platform built for organizations that want to make a bigger impact." />
      </Head>
      <style dangerouslySetInnerHTML={{ __html: pageStyles }} />
      <PublicNav />

      {/* ── Hero (dark, asymmetric) ── */}
      <div className="about-hero-bg">
        <div className="about-hero-mesh" />
        <div className="about-hero-grid" />
        <div className="about-container" style={{ padding: '120px 24px 80px', position: 'relative', zIndex: 1 }}>
          <div className="about-hero-inner">
            {/* Left: Story */}
            <div>
              <div className="about-eyebrow-dark about-fade-up" style={{ marginBottom: 20 }}>
                Our story
              </div>
              <h1 className="about-h1 about-fade-up-1" style={{ textAlign: 'left' }}>
                Built from<br />
                <em>firsthand experience</em>
              </h1>
              <p className="about-sub-dark about-fade-up-2" style={{ margin: '0 0 32px' }}>
                William Powers served in the U.S. Marine Corps from 2012 to 2016. After leaving the service he threw himself into tech and got involved with nonprofit organizations — and kept running into the same wall: the software these groups depended on was clunky, confusing, and clearly designed by people who had never actually run a volunteer shift. He built VolunteerFlow to change that.
              </p>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <a href="/signup" className="btn-about-primary">
                  Start for free <ArrowRight style={{ width: 16, height: 16 }} />
                </a>
                <a href="/contact" className="btn-about-secondary">
                  Contact us
                </a>
              </div>
            </div>
            {/* Right: Founder credential panel */}
            <div className="about-credential-panel about-fade-up-1">
              <div className="about-credential-card-green">
                <div className="about-veteran-badge" style={{ marginBottom: 14 }}>
                  <Shield style={{ width: 13, height: 13, flexShrink: 0 }} />
                  <span className="about-veteran-badge-dot" />
                  Veteran-Owned Business
                </div>
                <div style={{ fontFamily: 'var(--font-playfair), serif', fontSize: 22, fontWeight: 400, color: 'white', lineHeight: 1.2 }}>William Powers</div>
                <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.45)', marginTop: 6, lineHeight: 1.5 }}>U.S. Marine Corps · 2012–2016<br />Tech Enthusiast &amp; Nonprofit Advocate<br />Founder, VolunteerFlow</div>
              </div>
              <div className="about-credential-card">
                <div style={{ fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.25)', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: 16 }}>Track record</div>
                {[
                  { val: '1,200+', label: 'Organizations trust us' },
                  { val: '50,000+', label: 'Volunteers managed' },
                  { val: '2M+', label: 'Hours tracked' },
                ].map(({ val, label }) => (
                  <div key={label} className="about-stat-row">
                    <div style={{ fontFamily: 'var(--font-playfair), serif', fontSize: 28, fontWeight: 400, color: '#10b981', lineHeight: 1 }}>{val}</div>
                    <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.4)', marginTop: 2 }}>{label}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Mission (light) ── */}
      <div style={{ background: '#f8fafc', padding: '96px 0' }}>
        <div className="about-container">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 64, alignItems: 'center' }}>
            <div>
              <div className="about-eyebrow-light">
                <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#10b981', display: 'inline-block', flexShrink: 0 }} />
                Our mission
              </div>
              <h2 className="about-h2-light">
                Every volunteer hour should drive <em>real impact</em>
              </h2>
              <p className="about-sub-light">
                Too many nonprofits and event organizers are stuck using software that was clearly never designed for them — confusing interfaces, hidden features, and setup processes that feel like homework. We set out to change that. VolunteerFlow handles scheduling, reminders, communication, and tracking so your team can focus on what they actually showed up to do. Built by someone who&apos;s been in the trenches, for the people still there.
              </p>
            </div>
            <div className="about-stats-card">
              {[
                { stat: 'Free', label: '30-day trial — no card required' },
                /* Setup time unified with index/features/how-it-works/pricing (was "5 min", corrected to "15 min") */
                { stat: '15 min', label: 'Average setup time' },
                { stat: 'All', label: 'Plans include support' },
              ].map(({ stat, label }, i, arr) => (
                <div key={stat}>
                  <div style={{ fontSize: 40, fontWeight: 400, color: '#10b981', fontFamily: 'var(--font-playfair), serif', lineHeight: 1, letterSpacing: '-0.5px' }}>{stat}</div>
                  <div style={{ fontSize: 15, color: '#64748b', marginTop: 6 }}>{label}</div>
                  {i < arr.length - 1 && <hr className="about-stat-divider" />}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ── Values (white) ── */}
      <div style={{ background: 'white', padding: '96px 0' }}>
        <div className="about-container">
          <div style={{ textAlign: 'center', marginBottom: 56 }}>
            <div className="about-eyebrow-light">
              <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#10b981', display: 'inline-block', flexShrink: 0 }} />
              What drives us
            </div>
            <h2 className="about-h2-light" style={{ marginBottom: 0 }}>Our values</h2>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 20 }}>
            {VALUES.map(({ icon: Icon, title, body }) => (
              <div key={title} className="value-card">
                <div className="value-icon">
                  <Icon style={{ width: 22, height: 22, color: '#10b981' }} />
                </div>
                <h3 style={{ fontSize: 17, fontWeight: 700, color: '#0f172a', marginBottom: 10 }}>{title}</h3>
                <p style={{ fontSize: 14, color: '#64748b', lineHeight: 1.75 }}>{body}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── CTA (dark) ── */}
      <div className="about-cta-bg">
        <div className="about-container" style={{ padding: '96px 24px', textAlign: 'center', position: 'relative', zIndex: 1 }}>
          <div className="about-eyebrow-dark" style={{ margin: '0 auto 24px' }}>
            Get started
          </div>
          <h2 className="about-h2-dark" style={{ marginBottom: 16 }}>
            Ready to make a <em>bigger impact?</em>
          </h2>
          <p className="about-sub-dark" style={{ margin: '0 auto 40px' }}>
            Start free and see what VolunteerFlow can do for your team.
          </p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            <a href="/signup" className="btn-about-primary">
              Start free trial <ArrowRight style={{ width: 16, height: 16 }} />
            </a>
            <a href="/contact" className="btn-about-secondary">
              Contact us
            </a>
          </div>
        </div>
      </div>

      <PublicFooter />
    </div>
  );
}
