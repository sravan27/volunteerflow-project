import { useState, useEffect, useCallback } from 'react';
import dynamic from 'next/dynamic';
import {
  Check, X, AlertTriangle, ExternalLink, Database,
} from 'lucide-react';
import Card from '@/components/Card';
import Button from '@/components/Button';
import { api } from '@/lib/api';
import { usePlan } from '@/context/usePlan';
import { PLANS, PlanId, BillingCycle, PlanFeatures, getYearlySavings } from '@/lib/pricing.config';
import { SectionTitle } from '@/components/settings/_shared';

const PaymentGatewayModal = dynamic(() => import('@/components/PaymentGatewayModal'), { ssr: false });

interface BillingData {
  plan: PlanId;
  billingCycle: BillingCycle;
  renewsAt: string;
  subscriptionStatus: string | null;
  billingProvider: string | null;
  features?: Partial<PlanFeatures>;
}

interface Invoice {
  id: string;
  provider: string;
  amount_cents: number;
  currency: string;
  status: string;
  description: string;
  invoice_url: string;
  invoice_pdf: string;
  period_start: string | null;
  period_end: string | null;
  created_at: string;
}

interface DbPlan {
  id: string;
  name: string;
  price_monthly: number; // cents
  price_yearly: number;  // cents
  active: boolean;
}

function ChangePlanModal({
  isOpen,
  onClose,
  currentPlan,
  currentCycle,
  onSelectPlan,
  getDisplayPrice,
}: {
  isOpen: boolean;
  onClose: () => void;
  currentPlan: PlanId;
  currentCycle: BillingCycle;
  onSelectPlan: (plan: PlanId, cycle: BillingCycle) => void;
  getDisplayPrice: (planId: PlanId, cycle: BillingCycle) => number;
}) {
  const [cycle, setCycle] = useState<BillingCycle>(currentCycle);

  useEffect(() => {
    if (isOpen) setCycle(currentCycle);
  }, [isOpen, currentCycle]);

  if (!isOpen) return null;

  const plans: PlanId[] = ['launch', 'flow'];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl p-6 w-full max-w-2xl mx-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">Change Plan</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 transition-colors focus:outline-none"
            aria-label="Close"
          >
            <X size={20} />
          </button>
        </div>

        {/* Billing cycle toggle */}
        <div className="flex items-center gap-2 mb-6 mt-4">
          <span className="text-sm text-neutral-500 dark:text-neutral-400 mr-1">Billing:</span>
          {(['monthly', 'yearly'] as BillingCycle[]).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCycle(c)}
              className={`px-4 py-1.5 rounded-full text-sm font-medium transition ${
                cycle === c
                  ? 'bg-primary-600 text-white'
                  : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-700'
              }`}
            >
              {c === 'monthly' ? 'Monthly' : (
                <span>Yearly <span className="text-xs opacity-80">save ~{getYearlySavings(PLANS.flow)}%</span></span>
              )}
            </button>
          ))}
        </div>

        {/* Plan cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {plans.map((planId) => {
            const p = PLANS[planId];
            const isCurrent = planId === currentPlan;
            const price = getDisplayPrice(planId, cycle);
            return (
              <div
                key={planId}
                className={`rounded-xl border-2 p-5 relative ${
                  isCurrent
                    ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20'
                    : 'border-neutral-200 dark:border-neutral-700'
                }`}
              >
                {isCurrent && (
                  <span className="absolute top-3 right-3 text-xs font-bold text-primary-600 dark:text-primary-400 bg-primary-100 dark:bg-primary-900/40 px-2 py-0.5 rounded-full">
                    Current
                  </span>
                )}
                {p.badge && !isCurrent && (
                  <span className="absolute top-3 right-3 text-xs font-bold text-amber-600 dark:text-amber-400 bg-amber-100 dark:bg-amber-900/40 px-2 py-0.5 rounded-full">
                    {p.badge}
                  </span>
                )}
                <h3 className="text-base font-bold text-neutral-900 dark:text-neutral-100 mb-1">{p.name}</h3>
                <div className="mb-3">
                  <span className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">${price}</span>
                  <span className="text-sm text-neutral-500 dark:text-neutral-400 ml-1">/{cycle === 'yearly' ? 'year' : 'month'}</span>
                </div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-4">{p.description}</p>
                <ul className="space-y-1.5 mb-5">
                  {[
                    `${p.limits.adminUsers === 'unlimited' ? 'Unlimited' : `Up to ${p.limits.adminUsers}`} admin seats`,
                    'Unlimited volunteers',
                    `${p.limits.storageGb === 'unlimited' ? 'Unlimited' : `${p.limits.storageGb} GB`} storage`,
                    ...(planId === 'flow' ? ['Custom branding & hours tracking', 'Applicant vetting & file library'] : []),
                  ].map((feat) => (
                    <li key={feat} className="flex items-center gap-1.5 text-xs text-neutral-600 dark:text-neutral-400">
                      <Check size={12} className="text-success-500 shrink-0" />
                      {feat}
                    </li>
                  ))}
                </ul>
                <Button
                  variant={isCurrent ? 'outline' : 'primary'}
                  className="w-full"
                  disabled={isCurrent}
                  onClick={() => { if (!isCurrent) onSelectPlan(planId, cycle); }}
                >
                  {isCurrent ? 'Current plan' : planId === 'flow' ? `Upgrade to ${p.name}` : `Downgrade to ${p.name}`}
                </Button>
              </div>
            );
          })}
        </div>

        <p className="text-xs text-neutral-400 dark:text-neutral-500 mt-4 text-center">
          Need Impact?{' '}
          <a href="mailto:hello@volunteerflow.us" className="underline hover:text-neutral-600 dark:hover:text-neutral-300">
            Contact us
          </a>
        </p>
      </div>
    </div>
  );
}

export function BillingTab() {
  const { _loadFromServer } = usePlan();
  const [loading, setLoading] = useState(true);
  const [billingData, setBillingData] = useState<BillingData | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [cycleUpdating, setCycleUpdating] = useState(false);
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [portalLoading, setPortalLoading] = useState(false);
  const [paypalError, setPaypalError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [isGatewayOpen, setIsGatewayOpen] = useState(false);
  const [isChangePlanOpen, setIsChangePlanOpen] = useState(false);
  const [pendingPlan, setPendingPlan] = useState<{ plan: PlanId; billingCycle: BillingCycle } | null>(null);
  const [dbPlans, setDbPlans] = useState<DbPlan[] | null>(null);
  const [customPriceCents, setCustomPriceCents] = useState<number | null>(null);

  useEffect(() => {
    api.get<DbPlan[]>('/billing/plans').then(setDbPlans).catch(() => {});
    api.get<{ customPriceCents: number | null }>('/billing/custom-price')
      .then(d => setCustomPriceCents(d.customPriceCents))
      .catch(() => {});
  }, []);

  const refresh = useCallback(() => {
    setLoading(true);
    Promise.all([
      api.get<BillingData>('/billing/plan'),
      api.get<Invoice[]>('/billing/invoices'),
    ]).then(([billing, invs]) => {
      setBillingData(billing);
      _loadFromServer(billing.plan, billing.features ?? {});
      setInvoices(invs);
    }).catch(() => {}).finally(() => setLoading(false));
  }, [_loadFromServer]);

  useEffect(() => {
    refresh();
    // Show success message if redirected back from Stripe
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('stripe') === 'success') {
      setSuccessMsg('Subscription activated! Your plan is now live.');
      const url = new URL(window.location.href);
      url.searchParams.delete('stripe');
      window.history.replaceState({}, '', url.toString());
    }
  }, [refresh]);

  const VALID_PLAN_IDS = Object.keys(PLANS) as PlanId[];
  const resolvedPlanId: PlanId = (billingData?.plan && VALID_PLAN_IDS.includes(billingData.plan as PlanId))
    ? billingData.plan as PlanId
    : 'launch';
  const plan = billingData ? PLANS[resolvedPlanId] : null;
  const isEnterprise = resolvedPlanId === 'impact';
  const enterprisePriceDollars = customPriceCents != null
    ? (billingData?.billingCycle === 'yearly' ? (customPriceCents * 12) / 100 : customPriceCents / 100)
    : null;
  const price = isEnterprise
    ? enterprisePriceDollars
    : (billingData?.billingCycle === 'yearly' ? plan?.yearlyPrice : plan?.monthlyPrice);
  const isSubscribed = billingData?.subscriptionStatus === 'active';
  const hasPaidPlan = isEnterprise ? customPriceCents != null : plan?.monthlyPrice != null;

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

  const formatAmount = (cents: number, currency: string) =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency: currency.toUpperCase() }).format(cents / 100);

  const getDisplayPrice = useCallback((planId: PlanId, cycle: BillingCycle): number => {
    const db = dbPlans?.find(p => p.id === planId);
    if (db) return cycle === 'yearly' ? db.price_yearly / 100 : db.price_monthly / 100;
    return cycle === 'yearly'
      ? (PLANS[planId]?.yearlyPrice ?? 0)
      : (PLANS[planId]?.monthlyPrice ?? 0);
  }, [dbPlans]);

  const switchCycle = async (cycle: BillingCycle) => {
    if (!billingData || billingData.billingCycle === cycle || cycleUpdating) return;
    const prev = billingData;
    setBillingData({ ...billingData, billingCycle: cycle });
    // The backend only permits updating billing cycle for the launch (free) plan.
    // Paid plans (flow/impact) are managed via Stripe — skip the API call for those.
    if (resolvedPlanId !== 'launch') return;
    setCycleUpdating(true);
    try {
      await api.put('/billing/plan', { plan: resolvedPlanId, billingCycle: cycle });
    } catch {
      setBillingData(prev);
    } finally {
      setCycleUpdating(false);
    }
  };

  const handleStripeCheckout = async () => {
    if (!billingData) return;
    setCheckoutLoading(true);
    const target = pendingPlan ?? { plan: billingData.plan, billingCycle: billingData.billingCycle };
    try {
      const { url } = await api.post<{ url: string }>('/billing/stripe/checkout', {
        plan: target.plan, billingCycle: target.billingCycle,
      });
      window.location.href = url;
    } catch (err: any) {
      setPaypalError(err?.message || 'Failed to start Stripe checkout');
      setCheckoutLoading(false);
    }
  };

  const handleStripePortal = async () => {
    setPortalLoading(true);
    try {
      const { url } = await api.post<{ url: string }>('/billing/stripe/portal', {});
      window.location.href = url;
    } catch (err: any) {
      setPaypalError(err?.message || 'Failed to open billing portal');
      setPortalLoading(false);
    }
  };

  const handlePayPalApprove = async (data: { subscriptionID: string | null }) => {
    if (!billingData || !data.subscriptionID) return;
    const target = pendingPlan ?? { plan: billingData.plan, billingCycle: billingData.billingCycle };
    try {
      await api.post('/billing/paypal/activate', {
        subscriptionId: data.subscriptionID,
        plan: target.plan,
        billingCycle: target.billingCycle,
      });
      setSuccessMsg('PayPal subscription activated! Your plan is now live.');
      setPendingPlan(null);
      refresh();
    } catch (err: any) {
      setPaypalError(err?.message || 'Failed to activate PayPal subscription');
    }
  };

  const handleSelectPlan = async (newPlan: PlanId, newCycle: BillingCycle) => {
    if (!billingData) return;
    setIsChangePlanOpen(false);
    const planOrder: PlanId[] = ['launch', 'flow', 'impact'];
    const isUpgrade = planOrder.indexOf(newPlan) > planOrder.indexOf(billingData.plan as PlanId);
    if (isUpgrade) {
      setPendingPlan({ plan: newPlan, billingCycle: newCycle });
      setIsGatewayOpen(true);
    } else {
      // Downgrade — update via API directly
      try {
        await api.put('/billing/plan', { plan: newPlan, billingCycle: newCycle });
        setSuccessMsg(`Plan changed to ${PLANS[newPlan].name}. Changes take effect at the end of your billing period.`);
        refresh();
      } catch (err: any) {
        setPaypalError(err?.message || 'Failed to change plan');
      }
    }
  };

  if (loading) {
    return <div className="flex justify-center py-16"><span className="w-6 h-6 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" /></div>;
  }

  return (
    <div className="space-y-6">
      {successMsg && (
        <div className="flex items-center gap-3 p-4 bg-success-50 dark:bg-success-900/20 border border-success-200 dark:border-success-800 rounded-xl">
          <Check className="w-5 h-5 text-success-600 dark:text-success-400 shrink-0" />
          <p className="text-sm font-medium text-success-800 dark:text-success-200">{successMsg}</p>
          <button onClick={() => setSuccessMsg('')} className="ml-auto text-success-600 hover:text-success-800"><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* Current Plan */}
      <Card className="p-6">
        <div className="flex items-start justify-between mb-5">
          <SectionTitle title="Current Plan" />
          <Button size="sm" variant="outline" onClick={() => setIsChangePlanOpen(true)}>Change Plan</Button>
        </div>
        {plan ? (
          <div className="p-4 bg-primary-50 dark:bg-primary-900/20 border border-primary-200 dark:border-primary-800 rounded-xl">
            <div className="flex items-center justify-between mb-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-bold text-neutral-900 dark:text-neutral-100">{plan.name}</h3>
                  {isSubscribed ? (
                    <span className="text-xs font-bold text-success-600 dark:text-success-400 bg-success-100 dark:bg-success-900/40 px-2 py-0.5 rounded-full">Active</span>
                  ) : (
                    <span className="text-xs font-bold text-neutral-500 dark:text-neutral-400 bg-neutral-100 dark:bg-neutral-800 px-2 py-0.5 rounded-full">
                      {hasPaidPlan ? 'Unpaid' : 'Free'}
                    </span>
                  )}
                </div>
                <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1">
                  {isSubscribed
                    ? `Billed ${billingData!.billingCycle} · Renews ${formatDate(billingData!.renewsAt)}`
                    : plan.description}
                </p>
              </div>
              {price != null ? (
                <div className="text-right">
                  <p className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">${price}</p>
                  <p className="text-sm text-neutral-500 dark:text-neutral-400">/{billingData!.billingCycle === 'yearly' ? 'year' : 'month'}</p>
                </div>
              ) : (
                <span className="text-sm font-semibold text-neutral-500 dark:text-neutral-400">Custom pricing</span>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 pt-4 border-t border-primary-200 dark:border-primary-800">
              {([
                ['Admin seats', plan.limits.adminUsers === 'unlimited' ? 'Unlimited' : `Up to ${plan.limits.adminUsers}`],
                ['Volunteers', plan.limits.volunteers === 'unlimited' ? 'Unlimited' : String(plan.limits.volunteers)],
                ['Storage', plan.limits.storageGb === 'unlimited' ? 'Unlimited' : `${plan.limits.storageGb} GB`],
                ['Events', plan.limits.eventsPerMonth === 'unlimited' ? 'Unlimited' : `${plan.limits.eventsPerMonth}/mo`],
              ] as [string, string][]).map(([k, v]) => (
                <div key={k}>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">{k}</p>
                  <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{v}</p>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-sm text-neutral-500">No active plan found.</p>
        )}
      </Card>

      {/* Billing Cycle (unsubscribed paid plans only — subscribed users change cycle via Stripe portal) */}
      {hasPaidPlan && !isEnterprise && !isSubscribed && (
        <Card className="p-6">
          <SectionTitle title="Billing Cycle" subtitle="Switch between monthly and yearly — yearly saves you money" />
          <div className="flex gap-3 mt-1">
            {(['monthly', 'yearly'] as BillingCycle[]).map((cycle) => {
              const active = billingData?.billingCycle === cycle;
              const savings = cycle === 'yearly' && plan ? getYearlySavings(plan) : 0;
              return (
                <button
                  key={cycle}
                  disabled={cycleUpdating}
                  onClick={() => switchCycle(cycle)}
                  className={`flex-1 max-w-[14rem] p-4 rounded-xl border-2 text-left transition-all ${
                    active
                      ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20'
                      : 'border-neutral-200 dark:border-neutral-700 hover:border-neutral-300 dark:hover:border-neutral-600 cursor-pointer'
                  }`}
                >
                  <p className={`text-sm font-semibold ${active ? 'text-primary-700 dark:text-primary-300' : 'text-neutral-700 dark:text-neutral-300'}`}>
                    {cycle === 'monthly' ? 'Monthly' : 'Yearly'}
                  </p>
                  <p className="text-xs mt-0.5 text-neutral-500 dark:text-neutral-400">
                    {cycle === 'yearly' && savings > 0
                      ? <span className="text-success-600 dark:text-success-400 font-medium">Save {savings}% vs monthly</span>
                      : 'Pay month-to-month'}
                  </p>
                </button>
              );
            })}
          </div>
        </Card>
      )}

      {/* Enterprise billing cycle selector */}
      {isEnterprise && customPriceCents != null && !isSubscribed && (
        <Card className="p-6">
          <SectionTitle title="Billing Cycle" subtitle="Choose how often you'd like to be billed" />
          <div className="flex gap-3 mt-1">
            {(['monthly', 'yearly'] as BillingCycle[]).map((cycle) => {
              const active = billingData?.billingCycle === cycle;
              const dollars = cycle === 'yearly' ? (customPriceCents * 12) / 100 : customPriceCents / 100;
              return (
                <button
                  key={cycle}
                  disabled={cycleUpdating}
                  onClick={() => switchCycle(cycle)}
                  className={`flex-1 max-w-[14rem] p-4 rounded-xl border-2 text-left transition-all ${
                    active
                      ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20'
                      : 'border-neutral-200 dark:border-neutral-700 hover:border-neutral-300 dark:hover:border-neutral-600 cursor-pointer'
                  }`}
                >
                  <p className={`text-sm font-semibold ${active ? 'text-primary-700 dark:text-primary-300' : 'text-neutral-700 dark:text-neutral-300'}`}>
                    {cycle === 'monthly' ? 'Monthly' : 'Yearly'}
                  </p>
                  <p className="text-xs mt-0.5 text-neutral-500 dark:text-neutral-400">
                    ${dollars.toLocaleString('en-US', { minimumFractionDigits: 0 })}/{cycle === 'yearly' ? 'year' : 'month'}
                  </p>
                </button>
              );
            })}
          </div>
        </Card>
      )}

      {/* Payment / Subscription */}
      {(hasPaidPlan || isEnterprise) && (
        <Card className="p-6">
          <SectionTitle
            title={isSubscribed ? 'Subscription' : 'Subscribe'}
            subtitle={isSubscribed ? 'Manage your payment method and subscription' : 'Choose a payment method to activate your plan'}
          />

          {paypalError && (
            <div className="mb-4 flex items-center gap-2 p-3 bg-danger-50 dark:bg-danger-900/20 border border-danger-200 dark:border-danger-800 rounded-lg text-sm text-danger-700 dark:text-danger-300">
              <AlertTriangle className="w-4 h-4 shrink-0" />{paypalError}
              <button onClick={() => setPaypalError('')} className="ml-auto"><X className="w-4 h-4" /></button>
            </div>
          )}

          {isSubscribed ? (
            /* ── Manage existing subscription ── */
            <div className="space-y-4">
              <div className="flex items-center gap-3 p-4 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl border border-neutral-200 dark:border-neutral-700">
                <div className="w-10 h-10 rounded-full bg-success-100 dark:bg-success-900/30 flex items-center justify-center shrink-0">
                  <Check className="w-5 h-5 text-success-600 dark:text-success-400" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">Subscription active</p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                    via {billingData?.billingProvider === 'paypal' ? 'PayPal' : 'Stripe'} · renews {formatDate(billingData!.renewsAt)}
                  </p>
                </div>
              </div>

              {billingData?.billingProvider !== 'paypal' && (
                <Button
                  variant="outline"
                  onClick={handleStripePortal}
                  disabled={portalLoading}
                  className="w-full sm:w-auto"
                >
                  <ExternalLink className="w-4 h-4 mr-2" />
                  {portalLoading ? 'Opening…' : 'Manage billing & payment method'}
                </Button>
              )}
            </div>
          ) : isEnterprise && customPriceCents == null ? (
            /* ── Enterprise: price not configured yet ── */
            <div className="p-4 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl border border-neutral-200 dark:border-neutral-700">
              <p className="text-sm text-neutral-600 dark:text-neutral-400">
                Your Enterprise pricing is being finalized. Once configured, you'll be able to pay directly from this page.
              </p>
              <p className="text-sm text-neutral-500 dark:text-neutral-500 mt-2">
                Questions?{' '}
                <a href="mailto:hello@volunteerflow.us" className="text-primary-600 dark:text-primary-400 hover:underline">
                  hello@volunteerflow.us
                </a>
              </p>
            </div>
          ) : (
            /* ── Subscribe UI ── */
            <div className="space-y-4">
              {/* Billing cycle picker */}
              {!isEnterprise && plan && (
                <div className="flex items-center gap-2">
                  <span className="text-sm text-neutral-500 dark:text-neutral-400">Billing:</span>
                  {(['monthly', 'yearly'] as BillingCycle[]).map((c) => {
                    const active = (billingData?.billingCycle ?? 'monthly') === c;
                    const savings = getYearlySavings(plan);
                    return (
                      <button
                        key={c}
                        type="button"
                        disabled={cycleUpdating}
                        onClick={() => switchCycle(c)}
                        className={`px-4 py-1.5 rounded-full text-sm font-medium transition ${
                          active
                            ? 'bg-primary-600 text-white'
                            : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-700'
                        }`}
                      >
                        {c === 'monthly' ? 'Monthly' : (
                          <span>Yearly {savings > 0 && <span className="text-xs opacity-80">save ~{savings}%</span>}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
              <p className="text-sm text-neutral-600 dark:text-neutral-400">
                Activate your <strong>{plan?.name}</strong> plan for{' '}
                <strong>${price}/{billingData?.billingCycle === 'yearly' ? 'year' : 'month'}</strong>.
              </p>
              <Button
                variant="primary"
                onClick={() => setIsGatewayOpen(true)}
                className="w-full sm:w-auto"
              >
                Subscribe
              </Button>
            </div>
          )}
        </Card>
      )}

      <ChangePlanModal
        isOpen={isChangePlanOpen}
        onClose={() => setIsChangePlanOpen(false)}
        currentPlan={resolvedPlanId}
        currentCycle={billingData?.billingCycle ?? 'monthly'}
        onSelectPlan={handleSelectPlan}
        getDisplayPrice={getDisplayPrice}
      />

      <PaymentGatewayModal
        isOpen={isGatewayOpen}
        onClose={() => { setIsGatewayOpen(false); setPendingPlan(null); }}
        planName={pendingPlan ? PLANS[pendingPlan.plan].name : (plan?.name ?? '')}
        billingCycle={pendingPlan?.billingCycle ?? billingData?.billingCycle ?? 'monthly'}
        price={
          pendingPlan
            ? (pendingPlan.billingCycle === 'yearly' ? PLANS[pendingPlan.plan].yearlyPrice : PLANS[pendingPlan.plan].monthlyPrice) ?? 0
            : price ?? 0
        }
        plan={pendingPlan?.plan ?? resolvedPlanId}
        onStripeClick={handleStripeCheckout}
        onPayPalApprove={handlePayPalApprove}
        onPayPalError={() => setPaypalError('PayPal encountered an error. Please try again or use card payment.')}
        stripeLoading={checkoutLoading}
      />

      {/* Billing History */}
      <Card className="p-6">
        <SectionTitle title="Billing History" />
        {invoices.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 text-center">
            <div className="w-12 h-12 rounded-full bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center mb-3">
              <Database className="w-6 h-6 text-neutral-400" />
            </div>
            <p className="text-sm font-medium text-neutral-600 dark:text-neutral-400">No invoices yet</p>
            <p className="text-xs text-neutral-400 dark:text-neutral-500 mt-1">Your billing history will appear here after your first charge</p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-700">
            <table className="w-full text-sm">
              <thead className="bg-neutral-50 dark:bg-neutral-800/50">
                <tr>
                  {['Date', 'Description', 'Amount', 'Status', ''].map((h) => (
                    <th key={h} className="text-left text-xs font-semibold text-neutral-500 dark:text-neutral-400 px-4 py-3">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/30 transition-colors">
                    <td className="px-4 py-3 text-neutral-600 dark:text-neutral-400 whitespace-nowrap">
                      {new Date(inv.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                    </td>
                    <td className="px-4 py-3 text-neutral-700 dark:text-neutral-300">{inv.description || `${inv.provider === 'paypal' ? 'PayPal' : 'Stripe'} subscription`}</td>
                    <td className="px-4 py-3 font-semibold text-neutral-900 dark:text-neutral-100 whitespace-nowrap">{formatAmount(inv.amount_cents, inv.currency)}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full ${
                        inv.status === 'paid'
                          ? 'bg-success-100 dark:bg-success-900/30 text-success-700 dark:text-success-300'
                          : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400'
                      }`}>
                        {inv.status === 'paid' && <Check className="w-3 h-3" />}
                        {inv.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {inv.invoice_url && (
                        <a href={inv.invoice_url} target="_blank" rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-primary-600 dark:text-primary-400 hover:underline">
                          <ExternalLink className="w-3 h-3" />View
                        </a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
