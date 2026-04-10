import Head from 'next/head';
import PublicNav from '@/components/PublicNav';
import PublicFooter from '@/components/PublicFooter';
import { ArrowRight, Heart, Users, Zap, Globe } from 'lucide-react';

const pageStyles = `
  .about-page { font-family: var(--font-dm-sans), sans-serif; color: #0f172a; }

  /* ── Hero — matches landing/pricing hero exactly ── */
  .about-hero-bg {
    background: #0a0f1e;
    position: relative;
    overflow: hidden;
  }
  .about-hero-mesh {
    position: absolute; inset: 0; pointer-events: none;
    background:
      radial-gradient(ellipse at 20% 50%, rgba(16,185,129,0.12) 0%, transparent 55%),
      radial-gradient(ellipse at 80% 20%, rgba(16,185,129,0.06) 0%, transparent 45%),
      radial-gradient(ellipse at 60% 80%, rgba(245,158,11,0.07) 0%, transparent 40%);
  }
  .about-hero-grid {
    position: absolute; inset: 0; pointer-events: none;
    background-image: linear-gradient(rgba(255,255,255,0.025) 1px, transparent 1px),
                      linear-gradient(90deg, rgba(255,255,255,0.025) 1px, transparent 1px);
    background-size: 60px 60px;
    mask-image: radial-gradient(ellipse at 50% 0%, black 0%, transparent 70%);
  }

  /* ── Shared layout ── */
  .about-container { max-width: 1040px; margin: 0 auto; padding: 0 24px; }

  /* ── Dark section headings / body ── */
  .about-eyebrow-dark {
    display: inline-flex; align-items: center; gap: 8px;
    background: rgba(16,185,129,0.12);
    border: 1px solid rgba(16,185,129,0.25);
    border-radius: 99px; padding: 6px 14px;
    font-size: 12px; font-weight: 700; color: #34d399;
    text-transform: uppercase; letter-spacing: 0.5px;
    margin-bottom: 20px;
  }
  .about-h1 {
    font-family: var(--font-playfair), serif;
    font-size: clamp(40px, 5.5vw, 64px);
    font-weight: 600; color: white;
    line-height: 1.1; letter-spacing: -1.5px;
    margin-bottom: 24px;
  }
  .about-h1 em { color: #10b981; font-style: italic; }
  .about-h2-dark {
    font-family: var(--font-playfair), serif;
    font-size: clamp(28px, 3.5vw, 44px);
    font-weight: 600; color: white;
    letter-spacing: -0.8px; line-height: 1.2; margin-bottom: 16px;
  }
  .about-h2-dark em { color: #10b981; font-style: italic; }
  .about-sub-dark { font-size: 17px; color: rgba(255,255,255,0.55); line-height: 1.7; max-width: 560px; }

  /* ── Light section headings / body ── */
  .about-eyebrow-light {
    display: inline-flex; align-items: center; gap: 8px;
    background: #f0fdf4; color: #16a34a;
    border-radius: 99px; padding: 5px 14px;
    font-size: 12px; font-weight: 700;
    text-transform: uppercase; letter-spacing: 0.5px;
    margin-bottom: 16px;
  }
  .about-h2-light {
    font-family: var(--font-playfair), serif;
    font-size: clamp(28px, 3.5vw, 44px);
    font-weight: 600; color: #0f172a;
    letter-spacing: -0.8px; line-height: 1.2; margin-bottom: 16px;
  }
  .about-h2-light em { color: #10b981; font-style: italic; }
  .about-sub-light { font-size: 17px; color: #64748b; line-height: 1.7; max-width: 560px; }

  /* ── Buttons ── */
  .btn-about-primary {
    display: inline-flex; align-items: center; gap: 8px;
    background: linear-gradient(135deg, #10b981, #059669);
    color: white; font-weight: 700; font-size: 15px;
    padding: 13px 28px; border-radius: 10px;
    text-decoration: none;
    box-shadow: 0 8px 24px rgba(16,185,129,0.35);
    transition: transform 0.2s, box-shadow 0.2s;
  }
  .btn-about-primary:hover { transform: translateY(-2px); box-shadow: 0 12px 32px rgba(16,185,129,0.45); }
  .btn-about-secondary {
    display: inline-flex; align-items: center; gap: 8px;
    border: 1.5px solid rgba(255,255,255,0.15);
    color: rgba(255,255,255,0.75); font-weight: 600; font-size: 15px;
    padding: 13px 28px; border-radius: 10px;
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
  .value-card:hover { border-color: #d1fae5; box-shadow: 0 16px 40px rgba(16,185,129,0.08); transform: translateY(-4px); }
  .value-icon {
    width: 52px; height: 52px; border-radius: 14px;
    background: #f0fdf4;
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

  /* ── Final CTA — dark with radial glow ── */
  .about-cta-bg {
    background: #0a0f1e;
    position: relative; overflow: hidden;
  }
  .about-cta-bg::before {
    content: '';
    position: absolute; inset: 0;
    background: radial-gradient(ellipse at 50% 100%, rgba(16,185,129,0.15) 0%, transparent 60%);
    pointer-events: none;
  }

  /* ── Entrance animation ── */
  @keyframes about-fade-up { from { opacity: 0; transform: translateY(20px); } to { opacity: 1; transform: translateY(0); } }
  .about-fade-up { animation: about-fade-up 0.6s ease both; }
  .about-fade-up-1 { animation: about-fade-up 0.6s ease 0.1s both; }
  .about-fade-up-2 { animation: about-fade-up 0.6s ease 0.2s both; }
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

      {/* ── Hero (dark) ── */}
      <div className="about-hero-bg">
        <div className="about-hero-mesh" />
        <div className="about-hero-grid" />
        <div className="about-container" style={{ padding: '140px 24px 96px', textAlign: 'center', position: 'relative', zIndex: 1 }}>
          <div className="about-eyebrow-dark about-fade-up">
            Our story
          </div>
          <h1 className="about-h1 about-fade-up-1">
            Built to help organizations<br />
            <em>do more good</em>
          </h1>
          <p className="about-sub-dark about-fade-up-2" style={{ margin: '0 auto 40px' }}>
            VolunteerFlow began with a simple realization: nonprofits were spending more time managing spreadsheets than actually managing their volunteers. After trying multiple existing platforms to solve this problem, we found that many were either missing essential features or weren't user-friendly. That's when we decided to create a better solution.
          </p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            <a href="/signup" className="btn-about-primary">
              Start for free <ArrowRight style={{ width: 16, height: 16 }} />
            </a>
            <a href="/contact" className="btn-about-secondary">
              Contact us
            </a>
          </div>
        </div>
      </div>

      {/* ── Mission (light) ── */}
      <div style={{ background: '#f8fafc', padding: '96px 0' }}>
        <div className="about-container">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 64, alignItems: 'center' }}>
            <div>
              <div className="about-eyebrow-light">Our mission</div>
              <h2 className="about-h2-light">
                Every volunteer hour should drive <em>real impact</em>
              </h2>
              <p className="about-sub-light">
                We create powerful software that eliminates the operational burden of running a volunteer program — handling everything from scheduling and reminders to communication and tracking — so your team can focus on what truly matters. As a proudly veteran-owned business, we bring discipline, reliability, and mission-driven purpose to everything we build.
              </p>
            </div>
            <div className="about-stats-card">
              {[
                { stat: 'Free', label: '30-day trial — no card required' },
                { stat: '5 min', label: 'Average setup time' },
                { stat: '24/7', label: 'Support for every plan' },
              ].map(({ stat, label }, i, arr) => (
                <div key={stat}>
                  <div style={{ fontSize: 44, fontWeight: 700, color: '#10b981', fontFamily: 'var(--font-playfair), serif', lineHeight: 1 }}>{stat}</div>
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
            <div className="about-eyebrow-light">What drives us</div>
            <h2 className="about-h2-light" style={{ marginBottom: 0 }}>Our values</h2>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 20 }}>
            {VALUES.map(({ icon: Icon, title, body }) => (
              <div key={title} className="value-card">
                <div className="value-icon">
                  <Icon style={{ width: 24, height: 24, color: '#10b981' }} />
                </div>
                <h3 style={{ fontSize: 17, fontWeight: 700, color: '#0f172a', marginBottom: 10 }}>{title}</h3>
                <p style={{ fontSize: 14, color: '#64748b', lineHeight: 1.75 }}>{body}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── CTA (dark with glow) ── */}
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
