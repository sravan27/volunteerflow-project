import { useState, useEffect } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import PublicNav from '@/components/PublicNav';
import PublicFooter from '@/components/PublicFooter';
import {
  Check,
  Minus,
  Zap,
  Shield,
  Heart,
  Crown,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  ArrowRight,
  Info,
  Plus,
} from 'lucide-react';
import {
  PLANS,
  ADD_ONS,
  FEATURE_GROUPS,
  PlanId,
  AddOnId,
  BillingCycle,
  FeatureValue,
  getYearlySavings,
} from '@/lib/pricing.config';
import { usePlan } from '@/context/usePlan';

const PLAN_ORDER: PlanId[] = ['launch', 'flow', 'impact'];

const PLAN_ICONS: Record<PlanId, typeof Zap> = {
  launch: Zap,
  flow: Shield,
  impact: Crown,
};

const pageStyles = `

  .pricing-page {
    font-family: var(--font-dm-sans), sans-serif;
    color: #0f172a;
    background: white;
  }
  .pricing-display { font-family: var(--font-playfair), serif; }

  /* ── Hero (dark) ── */
  .pricing-hero {
    background: #060a14;
    position: relative; overflow: hidden;
    padding: 120px 0 72px;
    border-bottom: 1px solid rgba(255,255,255,0.06);
  }
  .pricing-hero::before {
    content: '';
    position: absolute; inset: 0; pointer-events: none;
    background:
      radial-gradient(ellipse at 20% 50%, rgba(16,185,129,0.09) 0%, transparent 55%),
      radial-gradient(ellipse at 80% 20%, rgba(16,185,129,0.04) 0%, transparent 45%);
  }
  .pricing-hero-grid {
    position: absolute; inset: 0; pointer-events: none;
    background-image: linear-gradient(rgba(255,255,255,0.02) 1px, transparent 1px),
                      linear-gradient(90deg, rgba(255,255,255,0.02) 1px, transparent 1px);
    background-size: 40px 40px;
    mask-image: radial-gradient(ellipse at 50% 0%, black 0%, transparent 70%);
  }

  .pricing-hero-badge {
    display: inline-flex; align-items: center; gap: 6px;
    background: rgba(16,185,129,0.10); border: 1px solid rgba(16,185,129,0.25);
    border-radius: 9999px; padding: 4px 12px;
    font-size: 11px; font-weight: 700; color: #34d399;
    text-transform: uppercase; letter-spacing: 0.3px;
    margin-bottom: 20px;
  }
  .pricing-hero-badge-dot {
    width: 5px; height: 5px; border-radius: 50%;
    background: #10b981; animation: pricing-pulse 2s infinite;
  }
  @keyframes pricing-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.4; } }

  .pricing-h1 {
    font-family: var(--font-playfair), serif;
    font-size: clamp(34px, 4.5vw, 54px);
    font-weight: 400; color: white;
    line-height: 1.06; letter-spacing: -1.2px;
    margin-bottom: 16px;
  }
  .pricing-h1 em { color: #10b981; font-style: italic; }

  /* ── Billing toggle (dark hero context) ── */
  .billing-toggle {
    display: inline-flex;
    background: rgba(255,255,255,0.06);
    border-radius: 99px; padding: 3px;
    border: 1px solid rgba(255,255,255,0.1);
  }
  .billing-opt {
    padding: 8px 20px; border-radius: 99px;
    font-size: 14px; font-weight: 600; cursor: pointer;
    transition: all 0.2s; border: none;
    background: transparent; color: rgba(255,255,255,0.5);
    font-family: var(--font-dm-sans), sans-serif;
  }
  .billing-opt.is-active {
    background: rgba(255,255,255,0.12); color: white;
    box-shadow: 0 1px 4px rgba(0,0,0,0.3);
    border: 1px solid rgba(255,255,255,0.15);
  }

  /* ── Layout helpers ── */
  .pricing-container { max-width: 1120px; margin: 0 auto; padding: 0 24px; }
  .pricing-section { padding: 96px 0; }

  /* ── Light section eyebrow ── */
  .pricing-section-eyebrow {
    display: inline-flex; align-items: center; gap: 6px;
    font-size: 11px; font-weight: 700; color: #94a3b8;
    text-transform: uppercase; letter-spacing: 1.2px;
    margin-bottom: 14px;
  }

  /* ── Dark section styles (comparison table, enterprise CTA) ── */
  .pricing-eyebrow {
    display: inline-flex; align-items: center; gap: 6px;
    background: rgba(16,185,129,0.10); border: 1px solid rgba(16,185,129,0.25);
    border-radius: 9999px; padding: 4px 12px;
    font-size: 11px; font-weight: 700; color: #34d399;
    text-transform: uppercase; letter-spacing: 0.5px;
    margin-bottom: 20px;
  }
  .pricing-h2-dark {
    font-family: var(--font-playfair), serif;
    font-size: clamp(28px, 4vw, 42px);
    font-weight: 400; color: white;
    letter-spacing: -1px; line-height: 1.08; margin-bottom: 16px;
  }
  .pricing-h2-dark em { color: #10b981; font-style: italic; }
  .pricing-sub-dark {
    font-size: 17px; color: rgba(255,255,255,0.55);
    line-height: 1.65; max-width: 520px;
  }
  .pricing-h2-light {
    font-family: var(--font-playfair), serif;
    font-size: clamp(28px, 4vw, 42px);
    font-weight: 400; color: #0f172a;
    letter-spacing: -1px; line-height: 1.08; margin-bottom: 14px;
  }
  .pricing-h2-light em { color: #10b981; font-style: italic; }

  /* ── Plan card buttons ── */
  .cta-btn-primary {
    padding: 12px 20px; border: none; border-radius: 9999px;
    font-size: 14px; font-weight: 700; color: white;
    background: #10b981; cursor: pointer;
    font-family: var(--font-dm-sans), sans-serif;
    transition: background 0.2s, transform 0.2s;
    width: 100%; display: flex; align-items: center; justify-content: center; gap: 6px;
    box-shadow: 0 2px 8px rgba(16,185,129,0.25);
  }
  .cta-btn-primary:hover { background: #059669; transform: translateY(-1px); box-shadow: 0 4px 16px rgba(16,185,129,0.35); }

  .cta-btn-outline {
    padding: 12px 20px; border-radius: 9999px;
    font-size: 14px; font-weight: 600; color: #475569;
    background: white; border: 1.5px solid #e2e8f0; cursor: pointer;
    font-family: var(--font-dm-sans), sans-serif;
    transition: all 0.18s;
    width: 100%; display: flex; align-items: center; justify-content: center; gap: 6px;
  }
  .cta-btn-outline:hover { border-color: #cbd5e1; background: #f8fafc; color: #334155; }

  .cta-btn-dark {
    padding: 12px 20px; border: none; border-radius: 9999px;
    font-size: 14px; font-weight: 700; color: white;
    background: #0f172a; cursor: pointer;
    font-family: var(--font-dm-sans), sans-serif;
    transition: all 0.18s;
    width: 100%; display: flex; align-items: center; justify-content: center; gap: 6px;
    box-shadow: 0 2px 8px rgba(15,23,42,0.2);
  }
  .cta-btn-dark:hover { background: #1e293b; transform: translateY(-1px); box-shadow: 0 4px 16px rgba(15,23,42,0.3); }

  /* ── Tooltip ── */
  .tooltip-wrap { position: relative; display: inline-flex; align-items: center; }
  .tooltip-box {
    position: absolute; bottom: calc(100% + 6px); left: 50%; transform: translateX(-50%);
    background: #0f172a; color: #f1f5f9;
    font-size: 11px; line-height: 1.5; padding: 6px 10px;
    border-radius: 7px; white-space: normal; max-width: 220px;
    text-align: center; pointer-events: none;
    opacity: 0; transition: opacity 0.15s; z-index: 50;
    box-shadow: 0 4px 12px rgba(0,0,0,0.25);
  }
  .tooltip-wrap:hover .tooltip-box { opacity: 1; }

  /* ── Price animation ── */
  @keyframes price-fade { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }
  .price-animate { animation: price-fade 0.25s ease both; }

  /* ── Add-on card ── */
  .addon-card { transition: border-color 0.2s, transform 0.2s; }
  .addon-card:hover { transform: translateY(-2px); }

  /* ── CTA dark section ── */
  .pricing-cta-dark {
    background: #060a14; position: relative; overflow: hidden;
  }
  .pricing-cta-dark::before {
    content: '';
    position: absolute; inset: 0;
    background: radial-gradient(ellipse at 50% 100%, rgba(16,185,129,0.08) 0%, transparent 60%);
    pointer-events: none;
  }
  .pricing-eyebrow-dot {
    width: 5px; height: 5px; border-radius: 50%;
    background: #10b981; animation: pricing-pulse 2s infinite;
  }

  /* ── Responsive ── */
  @media (max-width: 900px) {
    .pricing-hero { padding: 80px 0 56px; }
    .pricing-section { padding: 64px 0; }
  }
  @media (max-width: 600px) {
    .pricing-section { padding: 52px 0; }
  }
`;

function Tooltip({ text }: { text: string }) {
  return (
    <span className="tooltip-wrap ml-1 cursor-help">
      <Info className="w-3 h-3" style={{ color: '#94a3b8' }} />
      <span className="tooltip-box">{text}</span>
    </span>
  );
}

function FeatureCell({
  value,
  formatValue,
  isPro,
}: {
  value: FeatureValue;
  formatValue?: (v: FeatureValue) => string;
  isPro: boolean;
}) {
  if (typeof value === 'boolean') {
    if (value)
      return (
        <div className="flex justify-center">
          <div
            style={{
              width: 20, height: 20, borderRadius: '50%',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: isPro ? '#10b981' : 'rgba(16,185,129,0.08)',
              border: isPro ? 'none' : '1px solid rgba(16,185,129,0.2)',
            }}
          >
            <Check style={{ width: 11, height: 11, color: isPro ? 'white' : '#10b981' }} />
          </div>
        </div>
      );
    return (
      <div className="flex justify-center">
        <Minus style={{ width: 16, height: 16, color: '#e2e8f0' }} />
      </div>
    );
  }

  if (formatValue) {
    return (
      <div style={{ textAlign: 'center', fontSize: 13, fontWeight: 600, color: isPro ? '#10b981' : '#475569' }}>
        {formatValue(value)}
      </div>
    );
  }

  return (
    <div style={{ textAlign: 'center', fontSize: 13, fontWeight: 600, color: isPro ? '#10b981' : '#475569' }}>
      {value === 'unlimited' ? '∞' : String(value)}
    </div>
  );
}

function PlanCard({
  planId,
  billing,
  currentPlan,
  onSelect,
}: {
  planId: PlanId;
  billing: BillingCycle;
  currentPlan: PlanId | null;
  onSelect: (id: PlanId) => void;
}) {
  const plan = PLANS[planId];
  const Icon = PLAN_ICONS[planId];
  const isCurrent = currentPlan === planId;
  const isFlow = planId === 'flow';

  const topFeatures: Record<PlanId, string[]> = {
    launch: ['5 admin seats · unlimited volunteers', 'Email & SMS + 10,000 credits/yr', 'Automated event reminders', 'QR code check-ins for events', 'CSV export & data management', 'Mobile-friendly for staff & volunteers'],
    flow: ['Auto-track hours, waivers & certifications', 'Custom branding + 50,000 SMS/yr', 'Approval workflows & shift management', 'Surveys, badges & volunteer engagement', 'Advanced analytics & program reporting', 'Slack, Teams, Zapier & Mailchimp integrations'],
    impact: ['Multi-location & multi-program management', 'SSO / SAML + enforced login policy', 'AES-256 field encryption (HIPAA/PHI)', 'Immutable audit logs & data residency', 'Custom domain + full white-label', 'Dedicated CSM + 99.9% uptime SLA'],
  };

  return (
    <div style={{ position: 'relative', paddingTop: plan.badge ? 20 : 0 }}>
      {plan.badge && (
        <div style={{ position: 'absolute', top: 0, left: '50%', transform: 'translateX(-50%)', zIndex: 10, display: 'flex', gap: 6 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 14px', borderRadius: 9999, fontSize: 11, fontWeight: 700, background: '#10b981', color: 'white', whiteSpace: 'nowrap', boxShadow: '0 4px 12px rgba(16,185,129,0.35)' }}>
            ✦ {plan.badge}
          </span>
        </div>
      )}

      <div
        style={{
          background: 'white',
          border: isFlow ? '2px solid rgba(16,185,129,0.35)' : '1.5px solid #f1f5f9',
          borderRadius: 20,
          transform: isFlow ? 'scale(1.02)' : 'none',
          boxShadow: isFlow
            ? '0 8px 32px rgba(16,185,129,0.10), 0 2px 8px rgba(0,0,0,0.06)'
            : '0 2px 8px rgba(0,0,0,0.04)',
          position: 'relative',
          overflow: 'hidden',
          transition: 'box-shadow 0.2s, transform 0.2s',
        }}
      >
        {/* Green top bar on featured plan */}
        {isFlow && (
          <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3, background: '#10b981' }} />
        )}

        <div style={{ padding: 28 }}>
          {/* Plan badge */}
          <div style={{
            display: 'inline-flex', alignItems: 'center', gap: 6,
            background: isFlow ? 'rgba(16,185,129,0.08)' : planId === 'impact' ? 'rgba(16,185,129,0.06)' : '#f8fafc',
            borderRadius: 8, padding: '4px 10px',
            fontSize: 11, fontWeight: 800, letterSpacing: '0.8px',
            textTransform: 'uppercase' as const,
            color: isFlow ? '#10b981' : planId === 'impact' ? '#10b981' : '#94a3b8',
            marginBottom: 10,
          }}>
            <Icon style={{ width: 12, height: 12 }} />
            {plan.name}
          </div>

          <p style={{ fontSize: 14, color: '#64748b', lineHeight: 1.6, marginBottom: 20 }}>
            {plan.description}
          </p>

          {/* Price */}
          <div className="price-animate" key={billing} style={{ marginBottom: 24 }}>
            {plan.monthlyPrice !== null ? (
              <div>
                {plan.startingAt && (
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: 4 }}>
                    Starting at
                  </div>
                )}
                {billing === 'yearly' ? (
                  <>
                    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4 }}>
                      <span className="pricing-display" style={{ fontSize: 48, fontWeight: 700, lineHeight: 1, color: '#0f172a' }}>
                        ${plan.startingAt ? plan.monthlyPrice : Math.round(plan.yearlyPrice! / 12)}
                      </span>
                      <span style={{ fontSize: 14, fontWeight: 500, marginBottom: 6, color: '#94a3b8' }}>/mo</span>
                    </div>
                    <p style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>
                      {plan.startingAt
                        ? `billed annually at $${plan.yearlyPrice!.toLocaleString()}/yr`
                        : `billed as $${plan.yearlyPrice!.toLocaleString()}/yr`}
                    </p>
                    <p style={{ fontSize: 12, fontWeight: 700, color: '#10b981', marginTop: 2 }}>Save {getYearlySavings(plan)}% vs monthly</p>
                  </>
                ) : (
                  <>
                    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4 }}>
                      <span className="pricing-display" style={{ fontSize: 48, fontWeight: 700, lineHeight: 1, color: '#0f172a' }}>
                        ${plan.monthlyPrice}
                      </span>
                      <span style={{ fontSize: 14, fontWeight: 500, marginBottom: 6, color: '#94a3b8' }}>/mo</span>
                    </div>
                    <p style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>
                      or ${plan.yearlyPrice!.toLocaleString()}/yr — save {getYearlySavings(plan)}%
                    </p>
                  </>
                )}
              </div>
            ) : (
              <div>
                <div className="pricing-display" style={{ fontSize: 30, fontWeight: 600, color: '#0f172a', lineHeight: 1 }}>Custom pricing</div>
                <p style={{ fontSize: 13, color: '#94a3b8', marginTop: 6 }}>Annual contract · Volume discounts</p>
              </div>
            )}
          </div>

          {/* CTA */}
          <div style={{ marginBottom: 20 }}>
            <button
              onClick={() => !isCurrent && onSelect(planId)}
              className={`cta-btn-${plan.ctaVariant}`}
              style={isCurrent ? { opacity: 0.5, cursor: 'default' } : {}}
            >
              {isCurrent ? 'Current plan' : plan.ctaLabel}
              {!isCurrent && <ArrowRight style={{ width: 15, height: 15 }} />}
            </button>
            {!isCurrent && (
              <p style={{ fontSize: 11, textAlign: 'center', marginTop: 8, color: '#94a3b8' }}>
                {planId === 'launch' && 'Start free for 30 days'}
                {planId === 'flow' && 'All features included during trial'}
                {planId === 'impact' && 'Personalized demo for your organization'}
              </p>
            )}
          </div>

          {/* Feature list */}
          <div style={{ borderTop: '1px solid #f1f5f9', paddingTop: 20 }}>
            <p style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase' as const, letterSpacing: '0.8px', marginBottom: 14 }}>
              {planId === 'launch' ? 'Includes' : planId === 'flow' ? 'Everything in Launch, plus' : 'Everything in Flow, plus'}
            </p>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {topFeatures[planId].map((feat) => (
                <li key={feat} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 13, color: '#334155', lineHeight: 1.5 }}>
                  <div style={{
                    width: 16, height: 16, borderRadius: '50%', flexShrink: 0, marginTop: 1,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    background: isFlow ? 'rgba(16,185,129,0.10)' : '#f1f5f9',
                    border: isFlow ? '1px solid rgba(16,185,129,0.2)' : '1px solid #e2e8f0',
                  }}>
                    <Check style={{ width: 9, height: 9, color: '#10b981' }} />
                  </div>
                  {feat}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}

function AddOnCard({
  addOnId,
  billing,
  currentPlan,
  purchased,
  onToggle,
}: {
  addOnId: AddOnId;
  billing: BillingCycle;
  currentPlan: PlanId | null;
  purchased: boolean;
  onToggle: () => void;
}) {
  const addOn = ADD_ONS[addOnId];
  const price = billing === 'monthly' ? addOn.monthlyPrice : addOn.yearlyPrice;
  const canBuy = currentPlan ? addOn.availableFor.includes(currentPlan) : true;

  return (
    <div
      className="addon-card"
      style={{
        borderRadius: 16, padding: 16,
        background: purchased ? 'rgba(16,185,129,0.03)' : 'white',
        border: purchased ? '1.5px solid rgba(16,185,129,0.25)' : '1.5px solid #f1f5f9',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 8 }}>
        <h4 style={{ fontSize: 14, fontWeight: 700, color: '#0f172a', margin: 0 }}>{addOn.name}</h4>
        <span style={{ fontSize: 14, fontWeight: 700, flexShrink: 0, color: purchased ? '#10b981' : '#0f172a' }}>
          +${price}<span style={{ fontSize: 12, fontWeight: 400, color: '#94a3b8' }}>/mo</span>
        </span>
      </div>
      <p style={{ fontSize: 12, color: '#64748b', marginBottom: 12, lineHeight: 1.6 }}>{addOn.description}</p>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div className="tooltip-wrap">
          <span style={{
            fontSize: 11, fontWeight: 600, padding: '3px 8px', borderRadius: 9999,
            background: canBuy ? 'rgba(16,185,129,0.08)' : '#f1f5f9',
            color: canBuy ? '#10b981' : '#94a3b8',
          }}>
            {canBuy ? 'Available for your plan' : 'Included in Flow+'}
          </span>
          <span className="tooltip-box">{addOn.tooltip}</span>
        </div>
        {canBuy ? (
          <button
            onClick={onToggle}
            style={{
              display: 'flex', alignItems: 'center', gap: 6,
              padding: '6px 12px', borderRadius: 8, fontSize: 12, fontWeight: 700,
              border: 'none', cursor: 'pointer', transition: 'all 0.15s',
              background: purchased ? 'rgba(16,185,129,0.08)' : '#f1f5f9',
              color: purchased ? '#10b981' : '#475569',
            }}
          >
            {purchased ? <><Check style={{ width: 12, height: 12 }} />Added</> : <><Plus style={{ width: 12, height: 12 }} />Add</>}
          </button>
        ) : (
          <span style={{ fontSize: 11, color: '#94a3b8', fontStyle: 'italic' }}>Upgrade to enable</span>
        )}
      </div>
    </div>
  );
}

function ComparisonTable({ billing }: { billing: BillingCycle }) {
  const [openGroups, setOpenGroups] = useState<string[]>([]);

  const toggle = (title: string) =>
    setOpenGroups((g) => g.includes(title) ? g.filter((x) => x !== title) : [...g, title]);

  return (
    <div style={{ borderRadius: 16, border: '1.5px solid #f1f5f9', overflow: 'hidden', background: 'white' }}>
      {/* Header */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr' }}>
        <div style={{ padding: '16px 20px', background: '#f8fafc', borderBottom: '1px solid #f1f5f9', borderRight: '1px solid #f1f5f9', display: 'flex', alignItems: 'flex-end' }}>
          <span style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase' as const, letterSpacing: '0.8px' }}>Feature</span>
        </div>
        {PLAN_ORDER.map((pid) => {
          const plan = PLANS[pid];
          const Icon = PLAN_ICONS[pid];
          const isFlow = pid === 'flow';
          return (
            <div
              key={pid}
              style={{
                padding: '16px 16px', textAlign: 'center',
                borderBottom: '1px solid #f1f5f9',
                borderRight: pid !== 'impact' ? '1px solid #f1f5f9' : 'none',
                background: isFlow ? 'rgba(16,185,129,0.04)' : '#f8fafc',
                position: 'relative',
              }}
            >
              {isFlow && (
                <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 2, background: '#10b981' }} />
              )}
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 13, fontWeight: 700, marginBottom: 4, color: isFlow ? '#10b981' : '#334155' }}>
                <Icon style={{ width: 13, height: 13 }} />
                {plan.name}
              </div>
              <p style={{ fontSize: 12, color: '#94a3b8', margin: 0 }}>
                {plan.monthlyPrice === null
                  ? 'Custom pricing'
                  : `${plan.startingAt ? 'Starting at ' : ''}${
                      billing === 'yearly'
                        ? `$${plan.yearlyPrice!.toLocaleString()}/yr`
                        : `$${plan.monthlyPrice}/mo`
                    }`}
              </p>
            </div>
          );
        })}
      </div>

      {/* Feature Groups */}
      {FEATURE_GROUPS.map((group) => {
        const isOpen = openGroups.includes(group.title);
        return (
          <div key={group.title}>
            <button
              onClick={() => toggle(group.title)}
              style={{ width: '100%', display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', background: 'none', border: 'none', borderTop: '1px solid #f1f5f9', cursor: 'pointer' }}
            >
              <div style={{ padding: '12px 20px', display: 'flex', alignItems: 'center', gap: 6, gridColumn: '1', borderTop: '1px solid #f1f5f9', borderBottom: isOpen ? '1px solid #f1f5f9' : 'none' }}>
                <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase' as const, letterSpacing: '0.8px', color: '#64748b' }}>{group.title}</span>
                {isOpen
                  ? <ChevronUp style={{ width: 13, height: 13, color: '#94a3b8' }} />
                  : <ChevronDown style={{ width: 13, height: 13, color: '#94a3b8' }} />}
              </div>
              {PLAN_ORDER.map((pid) => (
                <div key={pid} style={{
                  borderTop: '1px solid #f1f5f9',
                  borderLeft: '1px solid #f1f5f9',
                  borderBottom: isOpen ? '1px solid #f1f5f9' : 'none',
                  background: pid === 'flow' ? 'rgba(16,185,129,0.025)' : 'transparent',
                }} />
              ))}
            </button>

            {isOpen && group.features.map((feat) => (
              <div key={feat.key} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', borderTop: '1px solid #f1f5f9' }}>
                <div style={{ padding: '14px 20px', display: 'flex', alignItems: 'center', gap: 4, borderRight: '1px solid #f1f5f9' }}>
                  <span style={{ fontSize: 13, color: '#475569' }}>{feat.label}</span>
                  <Tooltip text={feat.tooltip} />
                </div>
                {PLAN_ORDER.map((pid) => {
                  const val = PLANS[pid].features[feat.key as keyof typeof PLANS[typeof pid]['features']];
                  const isFlow = pid === 'flow';
                  return (
                    <div key={pid} style={{
                      padding: '14px 16px', display: 'flex', alignItems: 'center', justifyContent: 'center',
                      borderRight: pid !== 'impact' ? '1px solid #f1f5f9' : 'none',
                      background: isFlow ? 'rgba(16,185,129,0.025)' : 'transparent',
                    }}>
                      <FeatureCell value={val as FeatureValue} formatValue={feat.formatValue} isPro={isFlow} />
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

const FAQ_ITEMS = [
  { q: 'Can I switch plans at any time?', a: 'Yes. Upgrade instantly and get prorated credit for your remaining billing period. Downgrading takes effect at your next renewal.' },
  { q: 'Is there a free trial on paid plans?', a: 'All plans come with a 30-day free trial — no credit card required. Impact includes a personalized demo and pilot period.' },
  { q: 'Can I add more admin seats to my plan?', a: 'Yes. You can purchase extra admin seat packs as an add-on on Launch and Flow plans. Impact includes 50 seats by default.' },
  { q: 'Do add-ons stack across billing cycles?', a: 'Yes. Add-ons are billed monthly alongside your plan. You can add or remove them at any time with immediate effect.' },
  { q: 'Is my data safe if I cancel?', a: 'Yes. After cancellation you have 90 days to export all your data. We never delete data within that window.' },
  { q: 'Does Impact require an annual contract?', a: 'Impact plan pricing is negotiated annually with volume discounts. We also offer month-to-month at a slightly higher rate for flexibility.' },
  { q: 'Is VolunteerFlow HIPAA-compliant?', a: 'Impact plans include field-level AES-256-GCM encryption for PII/PHI fields (SSN, health data, date of birth), immutable audit logs, data residency choice, and IP allowlisting — the technical controls required for HIPAA workloads. A Business Associate Agreement (BAA) is available on Impact.' },
  { q: 'Can I host the volunteer portal on my own domain?', a: 'Yes — Impact plans include a custom domain feature. Point your DNS to us (e.g. volunteers.yourorg.com), add the verification TXT record, and we provision SSL automatically. No technical setup needed beyond a DNS change.' },
  { q: 'What does "data residency" mean?', a: 'Impact plan customers can choose whether their data is stored and processed in the US, EU, or Australia. This is important for organizations subject to GDPR, CCPA, or local data sovereignty laws that require data to stay within a specific region.' },
];

function FAQ() {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {FAQ_ITEMS.map((item, i) => (
        <div
          key={i}
          style={{
            border: '1.5px solid',
            borderColor: open === i ? 'rgba(16,185,129,0.3)' : '#f1f5f9',
            borderRadius: 14, overflow: 'hidden',
            background: 'white', transition: 'border-color 0.15s',
          }}
        >
          <button
            onClick={() => setOpen(open === i ? null : i)}
            style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', textAlign: 'left', background: 'none', border: 'none', cursor: 'pointer', gap: 16 }}
          >
            <span style={{ fontSize: 14, fontWeight: 600, color: '#0f172a', fontFamily: 'var(--font-dm-sans), sans-serif' }}>{item.q}</span>
            {open === i
              ? <ChevronUp style={{ width: 16, height: 16, color: '#10b981', flexShrink: 0 }} />
              : <ChevronDown style={{ width: 16, height: 16, color: '#94a3b8', flexShrink: 0 }} />}
          </button>
          {open === i && (
            <div style={{ padding: '0 20px 16px' }}>
              <p style={{ fontSize: 14, color: '#64748b', lineHeight: 1.7, fontFamily: 'var(--font-dm-sans), sans-serif' }}>{item.a}</p>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

export default function PricingPage() {
  const router = useRouter();
  const [billing, setBilling] = useState<BillingCycle>('monthly');
  const [purchasedAddOns, setPurchasedAddOns] = useState<AddOnId[]>([]);
  const { currentPlan } = usePlan();
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  useEffect(() => {
    setIsLoggedIn(Boolean(sessionStorage.getItem('vf_user')));
  }, []);
  const activePlan: PlanId | null = isLoggedIn ? currentPlan : null;

  const handleSelectPlan = (planId: PlanId) => {
    if (planId === 'impact') {
      router.push('/contact');
    } else {
      router.push(`/signup?plan=${planId}`);
    }
  };

  const toggleAddOn = (id: AddOnId) =>
    setPurchasedAddOns((p) => p.includes(id) ? p.filter((a) => a !== id) : [...p, id]);

  const addOnIds = Object.keys(ADD_ONS) as AddOnId[];

  return (
    <div className="pricing-page min-h-screen">
      <Head><title>Pricing — VolunteerFlow</title></Head>
      <style dangerouslySetInnerHTML={{ __html: pageStyles }} />
      <PublicNav />

      {/* Hero — dark, matches home page hero */}
      <section className="pricing-hero">
        <div className="pricing-hero-grid" />
        <div className="pricing-container" style={{ textAlign: 'center', position: 'relative', zIndex: 1 }}>
          <div className="pricing-hero-badge" style={{ marginBottom: 20 }}>
            <div className="pricing-hero-badge-dot" />
            Simple, transparent pricing
          </div>
          <h1 className="pricing-h1">
            Pricing that grows<br />
            <em>with your mission</em>
          </h1>
          <p style={{ fontSize: 17, color: 'rgba(255,255,255,0.6)', lineHeight: 1.65, maxWidth: 460, margin: '0 auto 32px' }}>
            Start free. Scale to thousands of volunteers. No hidden fees, no lock-in.
          </p>
          <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
            <div className="billing-toggle">
              <button className={`billing-opt ${billing === 'monthly' ? 'is-active' : ''}`} onClick={() => setBilling('monthly')}>Monthly</button>
              <button className={`billing-opt ${billing === 'yearly' ? 'is-active' : ''}`} onClick={() => setBilling('yearly')}>
                Yearly
                {billing !== 'yearly' && (
                  <span style={{ marginLeft: 8, fontSize: 10, fontWeight: 700, background: 'rgba(16,185,129,0.15)', color: '#34d399', padding: '2px 8px', borderRadius: 9999 }}>up to 20% off</span>
                )}
              </button>
            </div>
            {billing === 'yearly' ? (
              <span style={{ fontSize: 12, fontWeight: 700, color: '#34d399', background: 'rgba(16,185,129,0.10)', border: '1px solid rgba(16,185,129,0.2)', padding: '5px 14px', borderRadius: 9999 }}>
                You save up to 20% with annual billing
              </span>
            ) : (
              <span style={{ fontSize: 13, color: 'rgba(255,255,255,0.35)', cursor: 'pointer' }} onClick={() => setBilling('yearly')}>
                Switch to yearly and save up to 20% →
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Plan cards — white, matches home page body sections */}
      <section className="pricing-section" style={{ background: 'white' }}>
        <div className="pricing-container">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 20, alignItems: 'start' }}>
            {PLAN_ORDER.map((pid) => (
              <PlanCard key={pid} planId={pid} billing={billing} currentPlan={activePlan} onSelect={handleSelectPlan} />
            ))}
          </div>
          <div style={{ marginTop: 36, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: '12px 28px' }}>
            {[
              { icon: Shield, text: 'Encrypted at rest & in transit' },
              { icon: Heart, text: 'Built for mission-driven orgs' },
              { icon: Zap, text: 'No credit card for free plan' },
              { icon: Check, text: 'HIPAA-ready on Impact' },
              { icon: ArrowRight, text: 'Cancel anytime' },
            ].map(({ icon: Icon, text }) => (
              <span key={text} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 500, color: '#64748b' }}>
                <Icon style={{ width: 14, height: 14, color: '#10b981', flexShrink: 0 }} />
                {text}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* Comparison table — light alt, f8fafc */}
      <section className="pricing-section" style={{ background: '#f8fafc', borderTop: '1px solid #f1f5f9', borderBottom: '1px solid #f1f5f9' }}>
        <div className="pricing-container">
          <div style={{ textAlign: 'center', marginBottom: 48 }}>
            <div className="pricing-section-eyebrow" style={{ justifyContent: 'center' }}>
              <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#10b981', display: 'inline-block', flexShrink: 0 }} />
              Everything side by side
            </div>
            <h2 className="pricing-h2-light">Full feature <em>comparison</em></h2>
            <p style={{ fontSize: 16, color: '#64748b', lineHeight: 1.65, maxWidth: 480, margin: '0 auto' }}>
              Expand each section to compare every feature across all plans.
            </p>
          </div>
          <div style={{ overflowX: 'auto', margin: '0 -24px', padding: '0 24px' }}>
            <div style={{ minWidth: 640 }}>
              <ComparisonTable billing={billing} />
            </div>
          </div>
        </div>
      </section>

      {/* FAQ — white */}
      <section className="pricing-section" style={{ background: 'white' }}>
        <div className="pricing-container" style={{ maxWidth: 720, margin: '0 auto', padding: '0 24px' }}>
          <div style={{ textAlign: 'center', marginBottom: 48 }}>
            <div className="pricing-section-eyebrow" style={{ justifyContent: 'center' }}>
              <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#10b981', display: 'inline-block', flexShrink: 0 }} />
              Common questions
            </div>
            <h2 className="pricing-h2-light">Frequently asked <em>questions</em></h2>
          </div>
          <FAQ />
        </div>
      </section>

      {/* Add-ons strip */}
      {addOnIds.length > 0 && (
        <div style={{ background: '#f8fafc', borderTop: '1px solid #f1f5f9', padding: '28px 0' }}>
          <div className="pricing-container" style={{ textAlign: 'center' }}>
            <p style={{ fontSize: 14, color: '#64748b', lineHeight: 1.6 }}>
              Need more capacity?{' '}
              <strong style={{ color: '#0f172a', fontWeight: 600 }}>Add-ons available</strong>
              {' '}— extra SMS credits, additional volunteer seats, and priority onboarding.{' '}
              <a href="/contact" style={{ color: '#10b981', fontWeight: 600, textDecoration: 'none' }}>
                Ask about add-ons →
              </a>
            </p>
          </div>
        </div>
      )}

      {/* Enterprise CTA — dark, matches home page final CTA */}
      <div className="pricing-cta-dark">
        <div className="pricing-container" style={{ padding: '96px 24px', textAlign: 'center', position: 'relative', zIndex: 1 }}>
          <div className="pricing-eyebrow" style={{ marginBottom: 24, justifyContent: 'center' }}>
            <div className="pricing-eyebrow-dot" />
            Impact plan
          </div>
          <h2 className="pricing-h2-dark">
            Running a large-scale<br /><em>volunteer program?</em>
          </h2>
          <p className="pricing-sub-dark" style={{ margin: '0 auto 40px' }}>
            Field-level encryption for HIPAA/PHI data, data residency (US / EU / AU), IP allowlists, SSO enforcement, custom domain, and a dedicated Customer Success Manager — all on a contractual SLA.
          </p>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, flexWrap: 'wrap' }}>
            <a
              href="/contact"
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 8,
                padding: '12px 28px', borderRadius: 9999, fontSize: 15, fontWeight: 700,
                background: '#10b981', color: 'white', textDecoration: 'none',
                transition: 'background 0.2s, transform 0.2s',
              }}
            >
              <Crown style={{ width: 16, height: 16 }} /> Talk to our team
            </a>
            <a
              href="/contact"
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 8,
                padding: '12px 28px', borderRadius: 9999, fontSize: 15, fontWeight: 600,
                border: '1.5px solid rgba(255,255,255,0.15)', color: 'rgba(255,255,255,0.75)',
                background: 'transparent', textDecoration: 'none',
                transition: 'all 0.2s',
              }}
            >
              Book a demo <ArrowRight style={{ width: 14, height: 14 }} />
            </a>
          </div>
          <div style={{ marginTop: 56, display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 24 }}>
            {[['50+', 'Admin seats'], ['99.9%', 'Uptime SLA'], ['< 2hr', 'Support response'], ['US/EU/AU', 'Data residency']].map(([val, label]) => (
              <div key={label}>
                <div className="pricing-display" style={{ fontSize: 28, fontWeight: 600, color: '#10b981', marginBottom: 4, lineHeight: 1 }}>{val}</div>
                <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.35)', fontWeight: 500 }}>{label}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Footer nudge */}
      <div style={{ background: '#060a14', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
        <div className="pricing-container" style={{ padding: '40px 24px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 24 }}>
          <div>
            <p style={{ fontSize: 16, fontWeight: 700, color: 'white', marginBottom: 4 }}>Still have questions?</p>
            <p style={{ fontSize: 14, color: 'rgba(255,255,255,0.4)' }}>Our team responds within a few hours on business days.</p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <a
              href="/features"
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 6,
                padding: '10px 20px', borderRadius: 9999, fontSize: 14, fontWeight: 600,
                border: '1.5px solid rgba(255,255,255,0.15)', color: 'rgba(255,255,255,0.75)',
                background: 'transparent', textDecoration: 'none', transition: 'all 0.2s',
              }}
            >
              View features <ExternalLink style={{ width: 13, height: 13 }} />
            </a>
            <a
              href="mailto:support@volunteerflow.us"
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 6,
                padding: '10px 20px', borderRadius: 9999, fontSize: 14, fontWeight: 600,
                background: '#10b981', color: 'white', textDecoration: 'none',
                border: 'none', transition: 'background 0.2s',
              }}
            >
              Contact support
            </a>
          </div>
        </div>
      </div>

      <PublicFooter />
    </div>
  );
}
