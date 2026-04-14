import { useState, useEffect } from 'react';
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

const PLAN_BORDER: Record<PlanId, string> = {
  launch: 'border-white/10',
  flow: 'border-emerald-500',
  impact: 'border-amber-500',
};

const pageStyles = `

  .pricing-page {
    font-family: var(--font-dm-sans), sans-serif;
    color: #0f172a;
  }

  .pricing-display { font-family: var(--font-playfair), serif; }

  /* ── Hero background — matches landing hero-bg exactly ─────────────────── */
  .pricing-hero-bg {
    background: #0a0f1e;
    position: relative;
    overflow: hidden;
  }
  .pricing-hero-mesh {
    position: absolute; inset: 0; pointer-events: none;
    background:
      radial-gradient(ellipse at 20% 50%, rgba(16,185,129,0.12) 0%, transparent 55%),
      radial-gradient(ellipse at 80% 20%, rgba(16,185,129,0.06) 0%, transparent 45%),
      radial-gradient(ellipse at 60% 80%, rgba(245,158,11,0.07) 0%, transparent 40%);
  }
  .pricing-hero-grid {
    position: absolute; inset: 0; pointer-events: none;
    background-image: linear-gradient(rgba(255,255,255,0.025) 1px, transparent 1px),
                      linear-gradient(90deg, rgba(255,255,255,0.025) 1px, transparent 1px);
    background-size: 60px 60px;
    mask-image: radial-gradient(ellipse at 50% 0%, black 0%, transparent 70%);
  }

  /* ── Section containers ─────────────────────────────────────────────────── */
  .pricing-container { max-width: 1120px; margin: 0 auto; padding: 0 24px; }
  .pricing-section { padding: 96px 0; }
  .pricing-section-sm { padding: 64px 0; }

  /* ── Section headers — matches landing .section-eyebrow / .section-h2 ─── */
  .pricing-eyebrow {
    display: inline-flex; align-items: center; gap: 8px;
    background: rgba(16,185,129,0.12);
    border: 1px solid rgba(16,185,129,0.25);
    border-radius: 99px;
    padding: 6px 14px;
    font-size: 12px; font-weight: 700;
    color: #34d399;
    text-transform: uppercase; letter-spacing: 0.5px;
    margin-bottom: 20px;
  }
  .pricing-eyebrow-amber {
    display: inline-flex; align-items: center; gap: 8px;
    background: rgba(245,158,11,0.12);
    border: 1px solid rgba(245,158,11,0.25);
    border-radius: 99px;
    padding: 6px 14px;
    font-size: 12px; font-weight: 700;
    color: #fbbf24;
    text-transform: uppercase; letter-spacing: 0.5px;
    margin-bottom: 20px;
  }
  /* Light-section eyebrow — matches landing .section-eyebrow exactly */
  .pricing-eyebrow-light {
    display: inline-flex; align-items: center; gap: 8px;
    background: #f0fdf4; color: #16a34a;
    border-radius: 99px; padding: 5px 14px;
    font-size: 12px; font-weight: 700;
    text-transform: uppercase; letter-spacing: 0.5px;
    margin-bottom: 16px;
  }
  .pricing-eyebrow-dot {
    width: 6px; height: 6px; border-radius: 50%; background: #10b981;
    animation: pulse-dot 2s infinite;
  }
  @keyframes pulse-dot { 0%, 100% { opacity: 1; } 50% { opacity: 0.4; } }

  /* Hero H1 — matches landing .hero-h1 */
  .pricing-h1 {
    font-family: var(--font-playfair), serif;
    font-size: clamp(42px, 6vw, 68px);
    font-weight: 600;
    color: white;
    line-height: 1.08;
    letter-spacing: -1.5px;
    margin-bottom: 20px;
  }
  .pricing-h1 em { color: #10b981; font-style: italic; }

  /* Section H2 — matches landing .section-h2 for dark backgrounds */
  .pricing-h2 {
    font-family: var(--font-playfair), serif;
    font-size: clamp(32px, 4vw, 48px);
    font-weight: 600;
    color: white;
    letter-spacing: -0.8px;
    line-height: 1.15;
    margin-bottom: 16px;
  }
  .pricing-h2 em { color: #10b981; font-style: italic; }

  /* Section sub — matches landing .section-sub for dark backgrounds */
  .pricing-sub {
    font-size: 17px;
    color: rgba(255,255,255,0.55);
    line-height: 1.65;
    max-width: 520px;
  }

  /* ── Entrance animations — identical to landing ─────────────────────────── */
  @keyframes fade-up { from { opacity: 0; transform: translateY(24px); } to { opacity: 1; transform: translateY(0); } }
  .fade-up   { animation: fade-up 0.6s ease both; }
  .fade-up-1 { animation: fade-up 0.6s ease 0.1s both; }
  .fade-up-2 { animation: fade-up 0.6s ease 0.2s both; }
  .fade-up-3 { animation: fade-up 0.6s ease 0.3s both; }

  /* ── Section background rhythm ──────────────────────────────────────────── */
  .pricing-bg-dark  { background: #0a0f1e; }
  .pricing-bg-mid   { background: #0d1220; }   /* cards/table rows */
  .pricing-bg-light { background: #f8fafc; }   /* alternating light sections */

  .plan-card-pro {
    background: linear-gradient(160deg, #0f172a 0%, #1e293b 100%);
  }

  .plan-card-pro .plan-price { color: #f0fdf4; }
  .plan-card-pro .plan-name { color: #ffffff; }
  .plan-card-pro .plan-desc { color: rgba(255,255,255,0.65); }
  .plan-card-pro .plan-divider { border-color: rgba(255,255,255,0.12); }
  .plan-card-pro .feature-text { color: rgba(255,255,255,0.85); }

  .pro-shine {
    position: relative;
    overflow: hidden;
  }
  .pro-shine::before {
    content: '';
    position: absolute;
    top: 0; left: 0; right: 0;
    height: 1px;
    background: linear-gradient(90deg, transparent, rgba(16,185,129,0.6), rgba(245,158,11,0.4), transparent);
  }
  .pro-shine::after {
    content: '';
    position: absolute;
    top: -80px; right: -80px;
    width: 200px; height: 200px;
    border-radius: 50%;
    background: radial-gradient(circle, rgba(16,185,129,0.08) 0%, transparent 70%);
    pointer-events: none;
  }

  .tooltip-wrap { position: relative; display: inline-flex; align-items: center; }
  .tooltip-box {
    position: absolute;
    bottom: calc(100% + 6px);
    left: 50%;
    transform: translateX(-50%);
    background: #0f172a;
    color: #f1f5f9;
    font-size: 11px;
    line-height: 1.5;
    padding: 6px 10px;
    border-radius: 7px;
    white-space: normal;
    max-width: 220px;
    text-align: center;
    pointer-events: none;
    opacity: 0;
    transition: opacity 0.15s;
    z-index: 50;
    box-shadow: 0 4px 12px rgba(0,0,0,0.25);
  }
  .tooltip-wrap:hover .tooltip-box { opacity: 1; }

  .billing-toggle {
    display: inline-flex;
    background: rgba(255,255,255,0.08);
    border-radius: 99px;
    padding: 3px;
    border: 1px solid rgba(255,255,255,0.1);
  }
  .billing-opt {
    padding: 8px 20px;
    border-radius: 99px;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.2s;
    border: none;
    background: transparent;
    color: rgba(255,255,255,0.45);
    font-family: var(--font-dm-sans), sans-serif;
  }
  .billing-opt.is-active {
    background: rgba(255,255,255,0.12);
    color: white;
    box-shadow: 0 1px 4px rgba(0,0,0,0.3);
  }

  .feature-row:nth-child(even) { background: rgba(255,255,255,0.02); }

  @keyframes price-fade {
    from { opacity: 0; transform: translateY(6px); }
    to { opacity: 1; transform: translateY(0); }
  }
  .price-animate { animation: price-fade 0.25s ease both; }

  .addon-card {
    transition: border-color 0.2s, box-shadow 0.2s, transform 0.2s;
  }
  .addon-card:hover {
    transform: translateY(-2px);
    box-shadow: 0 8px 24px rgba(0,0,0,0.08);
  }

  .cta-btn-outline {
    padding: 12px 20px;
    border: 1px solid rgba(255,255,255,0.18);
    border-radius: 10px;
    font-size: 14px;
    font-weight: 600;
    color: rgba(255,255,255,0.8);
    background: rgba(255,255,255,0.06);
    cursor: pointer;
    font-family: var(--font-dm-sans), sans-serif;
    transition: all 0.18s;
    width: 100%;
    display: flex; align-items: center; justify-content: center; gap: 6px;
  }
  .cta-btn-outline:hover { border-color: rgba(255,255,255,0.3); background: rgba(255,255,255,0.1); color: white; }

  .cta-btn-primary {
    padding: 12px 20px;
    border: none;
    border-radius: 10px;
    font-size: 14px;
    font-weight: 700;
    color: white;
    background: linear-gradient(135deg, #10b981, #0d9488);
    cursor: pointer;
    font-family: var(--font-dm-sans), sans-serif;
    transition: all 0.18s;
    width: 100%;
    display: flex; align-items: center; justify-content: center; gap: 6px;
    box-shadow: 0 4px 16px rgba(16,185,129,0.30);
    letter-spacing: 0.2px;
  }
  .cta-btn-primary:hover { background: linear-gradient(135deg, #059669, #0f766e); box-shadow: 0 6px 20px rgba(16,185,129,0.40); transform: translateY(-1px); }

  .cta-btn-dark {
    padding: 12px 20px;
    border: 1px solid rgba(245,158,11,0.3);
    border-radius: 10px;
    font-size: 14px;
    font-weight: 700;
    color: white;
    background: linear-gradient(135deg, #1e293b, #0f172a);
    cursor: pointer;
    font-family: var(--font-dm-sans), sans-serif;
    transition: all 0.18s;
    width: 100%;
    display: flex; align-items: center; justify-content: center; gap: 6px;
    box-shadow: 0 4px 12px rgba(15,23,42,0.25);
    letter-spacing: 0.2px;
  }
  .cta-btn-dark:hover { background: linear-gradient(135deg, #0f172a, #020617); box-shadow: 0 6px 20px rgba(245,158,11,0.2); transform: translateY(-1px); }
`;

function Tooltip({ text }: { text: string }) {
  return (
    <span className="tooltip-wrap ml-1 cursor-help">
      <Info className="w-3 h-3 text-neutral-400 hover:text-neutral-300" />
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
          <div className={`w-5 h-5 rounded-full flex items-center justify-center ${isPro ? 'bg-emerald-500' : 'bg-emerald-900/40'}`}>
            <Check className={`w-3 h-3 ${isPro ? 'text-white' : 'text-emerald-400'}`} />
          </div>
        </div>
      );
    return (
      <div className="flex justify-center">
        <Minus className="w-4 h-4 text-neutral-600" />
      </div>
    );
  }

  if (formatValue) {
    return (
      <div className={`text-center text-sm font-semibold ${isPro ? 'text-emerald-400' : 'text-neutral-300'}`}>
        {formatValue(value)}
      </div>
    );
  }

  return (
    <div className={`text-center text-sm font-semibold ${isPro ? 'text-emerald-400' : 'text-neutral-300'}`}>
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
  const isPro = planId === 'flow';

  const price = billing === 'monthly' ? plan.monthlyPrice : plan.yearlyPrice;
  const savings = getYearlySavings(plan);

  const topFeatures: Record<PlanId, string[]> = {
    launch: ['5 admin seats · unlimited volunteers', 'Email & SMS + 10,000 credits/yr', 'Automated event reminders', 'QR code check-ins for events', 'CSV export & data management', 'Mobile-friendly for staff & volunteers'],
    flow: ['Auto-track hours, waivers & certifications', 'Custom branding + 50,000 SMS/yr', 'Approval workflows & shift management', 'Surveys, badges & volunteer engagement', 'Advanced analytics & program reporting', 'Slack, Teams, Zapier & Mailchimp integrations'],
    impact: ['Multi-location & multi-program management', 'SSO / SAML + enforced login policy', 'AES-256 field encryption (HIPAA/PHI)', 'Immutable audit logs & data residency', 'Custom domain + full white-label', 'Dedicated CSM + 99.9% uptime SLA'],
  };

  return (
    <div className="relative">
      {plan.badge && (
        <div className="absolute -top-4 left-1/2 -translate-x-1/2 z-10 flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-bold whitespace-nowrap bg-gradient-to-r from-emerald-500 to-teal-500 text-white shadow-lg shadow-emerald-500/40 tracking-wide">
            ✦ {plan.badge}
          </span>
          <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap bg-gradient-to-r from-amber-500 to-orange-400 text-white shadow-lg shadow-amber-500/30 tracking-wide">
            ★ Best Value
          </span>
        </div>
      )}
      <div
        className={`rounded-2xl border-2 transition-all ${PLAN_BORDER[planId]} ${
          isPro
            ? 'plan-card-pro pro-shine shadow-2xl scale-[1.02]'
            : 'bg-[#111827] shadow-lg shadow-slate-900/30 hover:shadow-xl hover:shadow-slate-900/40'
        }`}
      >

      <div className="p-7">
        <div className="mb-5">
          <div
            className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-lg text-xs font-bold tracking-wider uppercase mb-2.5 ${
              isPro
                ? 'bg-emerald-500/20 text-emerald-400'
                : planId === 'impact'
                ? 'bg-amber-500/10 text-amber-400'
                : 'bg-white/8 text-neutral-400'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {plan.name}
          </div>
          <p className={`text-sm leading-relaxed ${isPro ? 'plan-desc' : 'text-neutral-400'}`}>
            {plan.description}
          </p>
        </div>

        <div className="mb-6 price-animate" key={billing}>
          {price !== null ? (
            <div>
              {billing === 'yearly' ? (
                <>
                  <div className="flex items-end gap-1.5">
                    <span className={`pricing-display text-5xl font-bold leading-none ${isPro ? 'plan-price' : 'text-white'}`}>
                      ${Math.round(plan.yearlyPrice! / 12)}
                    </span>
                    <span className={`text-sm font-medium mb-1.5 ${isPro ? 'text-white/50' : 'text-neutral-400'}`}>/mo</span>
                  </div>
                  <p className={`text-xs mt-1 ${isPro ? 'text-white/40' : 'text-neutral-400'}`}>
                    billed as ${plan.yearlyPrice!.toLocaleString()}/yr
                  </p>
                  <p className="text-xs font-semibold text-emerald-500 mt-0.5">
                    Save {getYearlySavings(plan)}% vs monthly
                  </p>
                </>
              ) : (
                <>
                  <div className="flex items-end gap-1.5">
                    <span className={`pricing-display text-5xl font-bold leading-none ${isPro ? 'plan-price' : 'text-white'}`}>
                      ${plan.monthlyPrice}
                    </span>
                    <span className={`text-sm font-medium mb-1.5 ${isPro ? 'text-white/50' : 'text-neutral-400'}`}>/mo</span>
                  </div>
                  <p className={`text-xs mt-1.5 ${isPro ? 'text-white/40' : 'text-neutral-400'}`}>
                    or ${plan.yearlyPrice!.toLocaleString()}/yr — save {getYearlySavings(plan)}%
                  </p>
                </>
              )}
            </div>
          ) : (
            <div>
              <div className={`pricing-display text-3xl font-semibold leading-none ${isPro ? 'plan-price' : 'text-white'}`}>
                Custom pricing
              </div>
              <p className={`text-sm font-medium mt-1 ${isPro ? 'text-white/50' : 'text-neutral-400'}`}>
                Annual contract · Volume discounts
              </p>
            </div>
          )}
        </div>

        <div className="mb-5">
          <button
            onClick={() => !isCurrent && onSelect(planId)}
            className={`cta-btn-${plan.ctaVariant}`}
            style={isCurrent ? { opacity: 0.6, cursor: 'default' } : {}}
          >
            {isCurrent ? 'Current plan' : plan.ctaLabel}
            {!isCurrent && <ArrowRight className="w-4 h-4" />}
          </button>
          {!isCurrent && (
            <p className={`text-[11px] text-center mt-2 ${isPro ? 'text-white/30' : 'text-neutral-500'}`}>
              {planId === 'launch' && 'No credit card required'}
              {planId === 'flow' && '30-day free trial · No credit card required'}
              {planId === 'impact' && 'Personalized demo for your organization'}
            </p>
          )}
        </div>

        <div className={`pt-5 border-t plan-divider ${isPro ? '' : 'border-white/10'}`}>
          <p className={`text-xs font-bold uppercase tracking-widest mb-3.5 ${isPro ? 'text-white/40' : 'text-neutral-400'}`}>
            {planId === 'launch' ? 'Includes' : planId === 'flow' ? 'Everything in Launch, plus' : 'Everything in Flow, plus'}
          </p>
          <ul className="space-y-2.5">
            {topFeatures[planId].map((feat) => (
              <li key={feat} className={`flex items-center gap-2.5 text-sm feature-text ${isPro ? '' : 'text-neutral-300'}`}>
                <div className={`w-4 h-4 rounded-full flex items-center justify-center flex-shrink-0 ${
                  isPro ? 'bg-emerald-500/30' : planId === 'impact' ? 'bg-amber-500/10' : 'bg-emerald-900/20'
                }`}>
                  <Check className={`w-2.5 h-2.5 ${
                    isPro ? 'text-emerald-400' : planId === 'impact' ? 'text-amber-500' : 'text-emerald-400'
                  }`} />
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
    <div className={`addon-card rounded-xl border-2 p-4 ${
      purchased
        ? 'border-emerald-500 bg-emerald-50'
        : 'border-slate-200 bg-white'
    }`}>
      <div className="flex items-start justify-between gap-3 mb-2">
        <h4 className="text-sm font-bold text-slate-800">{addOn.name}</h4>
        <span className={`text-sm font-bold flex-shrink-0 ${purchased ? 'text-emerald-600' : 'text-slate-800'}`}>
          +${price}<span className="text-xs font-normal text-slate-500">/mo</span>
        </span>
      </div>
      <p className="text-xs text-slate-500 mb-3 leading-relaxed">{addOn.description}</p>
      <div className="flex items-center justify-between">
        <div className="tooltip-wrap">
          <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
            canBuy
              ? 'bg-emerald-100 text-emerald-700'
              : 'bg-slate-100 text-slate-500'
          }`}>
            {canBuy ? 'Available for your plan' : 'Included in Flow+'}
          </span>
          <span className="tooltip-box">{addOn.tooltip}</span>
        </div>
        {canBuy ? (
          <button
            onClick={onToggle}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              purchased
                ? 'bg-emerald-100 text-emerald-700 hover:bg-red-100 hover:text-red-600'
                : 'bg-slate-800 text-white hover:bg-slate-700'
            }`}
          >
            {purchased ? <><Check className="w-3 h-3" />Added</> : <><Plus className="w-3 h-3" />Add</>}
          </button>
        ) : (
          <span className="text-[10px] text-slate-400 italic">Upgrade plan to enable</span>
        )}
      </div>
    </div>
  );
}

function ComparisonTable({ billing }: { billing: BillingCycle }) {
  const [openGroups, setOpenGroups] = useState<string[]>(['Platform Limits', 'Core Features', 'Flow Features', 'Approval Workflows']);

  const toggle = (title: string) =>
    setOpenGroups((g) => g.includes(title) ? g.filter((x) => x !== title) : [...g, title]);

  return (
    <div className="rounded-2xl border border-white/10 overflow-hidden">
      {/* Header */}
      <div className="grid grid-cols-4">
        <div className="px-5 py-4 bg-white/3 border-b border-r border-white/10 flex items-end">
          <span className="text-xs font-bold text-neutral-500 uppercase tracking-widest">Feature</span>
        </div>
        {PLAN_ORDER.map((pid) => {
          const plan = PLANS[pid];
          const Icon = PLAN_ICONS[pid];
          const isFlow = pid === 'flow';
          return (
            <div
              key={pid}
              className={`px-4 py-4 text-center border-b border-r border-white/10 last:border-r-0 relative ${
                isFlow ? 'bg-emerald-950/40' : 'bg-white/3'
              }`}
            >
              {isFlow && (
                <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-emerald-500/0 via-emerald-500 to-emerald-500/0" />
              )}
              <div className={`inline-flex items-center gap-1.5 text-sm font-bold mb-1 ${isFlow ? 'text-emerald-400' : 'text-white/80'}`}>
                <Icon className="w-3.5 h-3.5" />
                {plan.name}
              </div>
              <p className="text-xs text-neutral-500">
                {plan.monthlyPrice === null
                  ? 'Custom pricing'
                  : billing === 'yearly'
                  ? `$${plan.yearlyPrice!.toLocaleString()}/yr`
                  : `$${plan.monthlyPrice}/mo`}
              </p>
            </div>
          );
        })}
      </div>

      {/* Feature Groups */}
      {FEATURE_GROUPS.map((group, gi) => {
        const isOpen = openGroups.includes(group.title);
        return (
          <div key={group.title}>
            {/* Group header */}
            <button
              onClick={() => toggle(group.title)}
              className="w-full grid grid-cols-4 border-t border-white/8 hover:bg-white/3 transition-colors group"
            >
              <div className="px-5 py-3 flex items-center gap-2 col-span-1">
                <span className="text-[11px] font-bold uppercase tracking-widest text-neutral-500 group-hover:text-neutral-400 transition-colors">{group.title}</span>
                {isOpen ? <ChevronUp className="w-3.5 h-3.5 text-neutral-600 group-hover:text-neutral-400 transition-colors" /> : <ChevronDown className="w-3.5 h-3.5 text-neutral-600 group-hover:text-neutral-400 transition-colors" />}
              </div>
              <div className="border-l border-white/5" />
              <div className="bg-emerald-950/20 border-l border-white/5" />
              <div className="border-l border-white/5" />
            </button>

            {/* Feature rows */}
            {isOpen && group.features.map((feat, fi) => (
              <div key={feat.key} className="grid grid-cols-4 border-t border-white/5 hover:bg-white/2 transition-colors">
                <div className="px-5 py-3.5 flex items-center gap-1.5 border-r border-white/5">
                  <span className="text-sm text-neutral-300">{feat.label}</span>
                  <Tooltip text={feat.tooltip} />
                </div>
                {PLAN_ORDER.map((pid) => {
                  const val = PLANS[pid].features[feat.key as keyof typeof PLANS[typeof pid]['features']];
                  const isFlow = pid === 'flow';
                  return (
                    <div key={pid} className={`px-4 py-3.5 flex items-center justify-center border-r border-white/5 last:border-r-0 ${isFlow ? 'bg-emerald-950/25' : ''}`}>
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
        <div key={i} style={{ border: '1.5px solid #e2e8f0', borderRadius: 14, overflow: 'hidden', background: 'white', transition: 'border-color 0.15s', ...(open === i ? { borderColor: '#6ee7b7' } : {}) }}>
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
  // Only highlight a current plan when the user is actually signed in
  const activePlan: PlanId | null = isLoggedIn ? currentPlan : null;

  const handleSelectPlan = (planId: PlanId) => {
    if (planId === 'impact') {
      window.location.href = 'mailto:sales@volunteerflow.com';
    } else {
      router.push(`/signup?plan=${planId}`);
    }
  };

  const toggleAddOn = (id: AddOnId) =>
    setPurchasedAddOns((p) => p.includes(id) ? p.filter((a) => a !== id) : [...p, id]);

  const addOnIds = Object.keys(ADD_ONS) as AddOnId[];
  const addOnTotal = purchasedAddOns.reduce(
    (sum, id) => sum + (billing === 'yearly' ? ADD_ONS[id].yearlyPrice : ADD_ONS[id].monthlyPrice),
    0
  );

  return (
    <div className="pricing-page min-h-screen">
      <style dangerouslySetInnerHTML={{ __html: pageStyles }} />
      <PublicNav />

      {/* ── Hero ── */}
      <div className="pricing-hero-bg" style={{ paddingBottom: 80 }}>
        <div className="pricing-hero-mesh" />
        <div className="pricing-hero-grid" />
        <div className="pricing-container" style={{ paddingTop: 120, textAlign: 'center', position: 'relative', zIndex: 1 }}>
          <div className="pricing-eyebrow fade-up" style={{ marginBottom: 24 }}>
            <div className="pricing-eyebrow-dot" />
            Simple, transparent pricing
          </div>
          <h1 className="pricing-h1 fade-up-1">
            Pricing that grows<br />
            <em>with your mission</em>
          </h1>
          <p className="pricing-sub fade-up-2" style={{ margin: '0 auto 40px', textAlign: 'center' }}>
            Start free. Scale to thousands of volunteers. No hidden fees, no lock-in.
          </p>
          <div className="fade-up-3" style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
            <div className="billing-toggle">
              <button className={`billing-opt ${billing === 'monthly' ? 'is-active' : ''}`} onClick={() => setBilling('monthly')}>Monthly</button>
              <button className={`billing-opt ${billing === 'yearly' ? 'is-active' : ''}`} onClick={() => setBilling('yearly')}>
                Yearly
                {billing !== 'yearly' && (
                  <span className="ml-2 text-[10px] font-bold text-emerald-400 bg-emerald-900/40 px-1.5 py-0.5 rounded-full">up to 20% off</span>
                )}
              </button>
            </div>
            {billing === 'yearly' ? (
              <span style={{ fontSize: 12, fontWeight: 700, color: '#34d399', background: 'rgba(16,185,129,0.12)', border: '1px solid rgba(16,185,129,0.25)', padding: '6px 16px', borderRadius: 99 }}>
                You save up to 20% with annual billing
              </span>
            ) : (
              <span style={{ fontSize: 13, color: 'rgba(255,255,255,0.35)', cursor: 'pointer' }} onClick={() => setBilling('yearly')}>
                Switch to yearly and save up to 20% →
              </span>
            )}
          </div>
        </div>
      </div>

      {/* ── Plan Cards — light section, matches landing's benefit-cards section ── */}
      <div className="pricing-bg-light" style={{ padding: '72px 0 56px' }}>
        <div className="pricing-container">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-start">
            {PLAN_ORDER.map((pid) => (
              <PlanCard key={pid} planId={pid} billing={billing} currentPlan={activePlan} onSelect={handleSelectPlan} />
            ))}
          </div>
          <div style={{ marginTop: 36, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: '12px 24px' }}>
            {[
              { icon: Shield, text: 'Encrypted at rest & in transit' },
              { icon: Heart, text: 'Built for mission-driven orgs' },
              { icon: Zap, text: 'No credit card for free plan' },
              { icon: ArrowRight, text: 'Cancel anytime' },
              { icon: Check, text: 'HIPAA-ready on Impact' },
            ].map(({ icon: Icon, text }) => (
              <span key={text} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 500, color: '#64748b' }}>
                <Icon style={{ width: 14, height: 14, color: '#10b981', flexShrink: 0 }} />
                {text}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* ── Why upgrade — ROI / value section ── */}
      <div style={{ background: '#0d1220', padding: '72px 0' }}>
        <div className="pricing-container">
          <div style={{ textAlign: 'center', marginBottom: 44 }}>
            <div className="pricing-eyebrow" style={{ marginBottom: 16 }}>
              <Zap style={{ width: 12, height: 12 }} />
              Why teams upgrade
            </div>
            <h2 className="pricing-h2" style={{ marginBottom: 12 }}>
              Replace the chaos with <em>clarity</em>
            </h2>
            <p className="pricing-sub" style={{ margin: '0 auto' }}>
              Organizations that move from spreadsheets and manual coordination to VolunteerFlow consistently see the same outcomes.
            </p>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
            {[
              {
                Icon: Zap,
                title: 'Save hours every week',
                body: 'Automated reminders, shift confirmations, and hour logging replace manual follow-ups. Coordinators consistently reclaim hours they used to spend chasing volunteers.',
              },
              {
                Icon: Heart,
                title: 'Fewer no-shows, more engagement',
                body: 'Scheduled nudges, badge milestones, and a self-service volunteer portal keep people showing up — without constant outreach from your team.',
              },
              {
                Icon: Shield,
                title: 'One source of truth',
                body: 'Hours, waivers, certifications, and reports all in one place. Stop reconciling spreadsheets and start trusting your data.',
              },
            ].map(({ Icon, title, body }) => (
              <div key={title} style={{ background: 'rgba(255,255,255,0.025)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 14, padding: '24px' }}>
                <div style={{ width: 38, height: 38, borderRadius: 10, background: 'rgba(16,185,129,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 14 }}>
                  <Icon style={{ width: 18, height: 18, color: '#10b981' }} />
                </div>
                <h3 style={{ fontSize: 15, fontWeight: 700, color: 'white', marginBottom: 8, lineHeight: 1.3 }}>{title}</h3>
                <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.45)', lineHeight: 1.7, margin: 0 }}>{body}</p>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 16, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
            {[
              {
                Icon: Crown,
                accent: '#fbbf24',
                title: 'Built for multi-location scale',
                body: 'Manage volunteers, programs, and staff across dozens of sites from a single dashboard. Impact brings full multi-location visibility and control.',
              },
              {
                Icon: Shield,
                accent: '#fbbf24',
                title: 'Compliance without custom engineering',
                body: 'Field encryption, audit logs, and data residency controls satisfy HIPAA, GDPR, and SOC 2 requirements out of the box.',
              },
              {
                Icon: ArrowRight,
                accent: '#fbbf24',
                title: 'Connects to your existing stack',
                body: 'REST API, Zapier, Slack, Teams, and Mailchimp mean VolunteerFlow fits into what you already use — not the other way around.',
              },
            ].map(({ Icon, accent, title, body }) => (
              <div key={title} style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(245,158,11,0.1)', borderRadius: 14, padding: '24px' }}>
                <div style={{ width: 38, height: 38, borderRadius: 10, background: 'rgba(245,158,11,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 14 }}>
                  <Icon style={{ width: 18, height: 18, color: accent }} />
                </div>
                <h3 style={{ fontSize: 15, fontWeight: 700, color: 'white', marginBottom: 8, lineHeight: 1.3 }}>{title}</h3>
                <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.45)', lineHeight: 1.7, margin: 0 }}>{body}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── Comparison Table — dark section ── */}
      <div className="pricing-bg-dark" style={{ padding: '96px 0' }}>
        <div className="pricing-container">
          <div style={{ textAlign: 'center', marginBottom: 48 }}>
            <div className="pricing-eyebrow" style={{ marginBottom: 16 }}>
              <Check style={{ width: 12, height: 12 }} />
              Everything side by side
            </div>
            <h2 className="pricing-h2">Full feature <em>comparison</em></h2>
            <p className="pricing-sub" style={{ margin: '0 auto' }}>
              Expand each section to compare every feature across all plans.
            </p>
          </div>
          <div style={{ overflowX: 'auto', margin: '0 -24px', padding: '0 24px' }}>
            <div style={{ minWidth: 640 }}>
              <ComparisonTable billing={billing} />
            </div>
          </div>
        </div>
      </div>

      {/* ── Add-ons — light section ── */}
      {addOnIds.length > 0 && (
        <div className="pricing-bg-light" style={{ padding: '96px 0' }}>
          <div className="pricing-container">
          <div style={{ textAlign: 'center', marginBottom: 48 }}>
            <div className="pricing-eyebrow-light" style={{ marginBottom: 16 }}>
              <Plus style={{ width: 12, height: 12 }} />
              Add-ons
            </div>
            <h2 style={{ fontFamily: 'var(--font-playfair), serif', fontSize: 'clamp(32px, 4vw, 48px)', fontWeight: 600, color: '#0f172a', letterSpacing: '-0.8px', lineHeight: 1.15, marginBottom: 16 }}>
              Supercharge your <em style={{ color: '#10b981', fontStyle: 'italic' }}>plan</em>
            </h2>
            <p style={{ fontSize: 17, color: '#64748b', lineHeight: 1.65, maxWidth: 480, margin: '0 auto' }}>
              Add only what you need. Available on Launch and Flow — mix and match as your program grows.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-2xl mx-auto">
            {addOnIds.map((id) => (
              <AddOnCard
                key={id}
                addOnId={id}
                billing={billing}
                currentPlan={activePlan}
                purchased={purchasedAddOns.includes(id)}
                onToggle={() => toggleAddOn(id)}
              />
            ))}
          </div>
          {purchasedAddOns.length > 0 && (
            <div style={{ marginTop: 32, maxWidth: 640, margin: '32px auto 0', padding: '16px 20px', borderRadius: 16, background: '#d1fae5', border: '1.5px solid #6ee7b7', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <div>
                <p style={{ fontSize: 14, fontWeight: 700, color: '#065f46' }}>
                  {purchasedAddOns.length} add-on{purchasedAddOns.length > 1 ? 's' : ''} selected
                </p>
                <p style={{ fontSize: 13, color: '#047857', marginTop: 2 }}>
                  +${addOnTotal}/mo added to your plan
                </p>
              </div>
              <a
                href="/signup"
                style={{ flexShrink: 0, fontSize: 13, fontWeight: 700, color: 'white', background: 'linear-gradient(135deg,#10b981,#059669)', padding: '10px 20px', borderRadius: 10, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 6, boxShadow: '0 4px 12px rgba(16,185,129,0.3)' }}
              >
                Get started with add-ons <ArrowRight style={{ width: 14, height: 14 }} />
              </a>
            </div>
          )}
          </div>
        </div>
      )}

      {/* ── Enterprise CTA — dark section with bottom glow, matches landing final-cta-bg ── */}
      <div style={{ background: '#0a0f1e', position: 'relative', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse at 50% 100%, rgba(245,158,11,0.1) 0%, transparent 60%), radial-gradient(ellipse at 50% 0%, rgba(16,185,129,0.06) 0%, transparent 50%)', pointerEvents: 'none' }} />
        <div className="pricing-container" style={{ padding: '96px 24px', textAlign: 'center', position: 'relative', zIndex: 1 }}>
          <div className="pricing-eyebrow-amber" style={{ marginBottom: 24 }}>
            <Crown style={{ width: 12, height: 12 }} />
            Impact
          </div>
          <h2 className="pricing-h2">
            Running a large-scale<br /><em style={{ color: '#fbbf24', fontStyle: 'italic' }}>volunteer program?</em>
          </h2>
          <p className="pricing-sub" style={{ margin: '0 auto 40px' }}>
            Built for orgs with compliance requirements. Field-level encryption for HIPAA/PHI data, data residency (US / EU / AU), IP allowlists, SSO enforcement, custom domain, and a dedicated Customer Success Manager — all on a contractual SLA.
          </p>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, flexWrap: 'wrap' }}>
            <a href="mailto:sales@volunteerflow.com" className="cta-btn-dark" style={{ width: 'auto', padding: '14px 28px', fontSize: '15px', textDecoration: 'none' }}>
              <Crown className="w-4 h-4" /> Talk to sales
            </a>
            <a href="mailto:sales@volunteerflow.com" className="cta-btn-outline" style={{ width: 'auto', padding: '14px 28px', fontSize: '15px', background: 'transparent', color: 'white', borderColor: 'rgba(255,255,255,0.2)', textDecoration: 'none' }}>
              Book a demo <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
          <div style={{ marginTop: 56, display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 24 }}>
            {[['50+', 'Admin seats'], ['99.9%', 'Uptime SLA'], ['< 2hr', 'Support response'], ['US/EU/AU', 'Data residency']].map(([val, label]) => (
              <div key={label}>
                <div className="pricing-display" style={{ fontSize: 28, fontWeight: 600, color: '#fbbf24', marginBottom: 4, lineHeight: 1 }}>{val}</div>
                <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.35)', fontWeight: 500 }}>{label}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── FAQ — light section ── */}
      <div className="pricing-bg-light" style={{ padding: '96px 0' }}>
        <div className="pricing-container" style={{ maxWidth: 720, margin: '0 auto', padding: '0 24px' }}>
          <div style={{ textAlign: 'center', marginBottom: 48 }}>
            <div className="pricing-eyebrow-light" style={{ marginBottom: 16 }}>
              <Info style={{ width: 12, height: 12 }} />
              FAQ
            </div>
            <h2 style={{ fontFamily: 'var(--font-playfair), serif', fontSize: 'clamp(32px, 4vw, 48px)', fontWeight: 600, color: '#0f172a', letterSpacing: '-0.8px', lineHeight: 1.15, marginBottom: 0 }}>
              Frequently asked <em style={{ color: '#10b981', fontStyle: 'italic' }}>questions</em>
            </h2>
          </div>
          <FAQ />
        </div>
      </div>

      {/* ── Footer nudge — dark, matches landing final-cta bottom strip ── */}
      <div style={{ background: '#0a0f1e', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
        <div className="pricing-container" style={{ padding: '40px 24px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 24 }}>
          <div>
            <p style={{ fontSize: 16, fontWeight: 700, color: 'white', marginBottom: 4 }}>Still have questions?</p>
            <p style={{ fontSize: 14, color: 'rgba(255,255,255,0.4)' }}>Our team responds within a few hours on business days.</p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <a href="/#features" className="cta-btn-outline" style={{ width: 'auto', padding: '10px 20px', textDecoration: 'none' }}>
              View features <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <a href="mailto:support@volunteerflow.com" className="cta-btn-primary" style={{ width: 'auto', padding: '10px 20px', textDecoration: 'none' }}>
              Contact support
            </a>
          </div>
        </div>
      </div>

      <PublicFooter />
    </div>
  );
}
