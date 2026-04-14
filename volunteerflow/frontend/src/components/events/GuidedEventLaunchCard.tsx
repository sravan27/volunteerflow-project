// frontend/src/components/events/GuidedEventLaunchCard.tsx
import { useState, useEffect, useCallback } from 'react';
import { PayPalButtons, PayPalScriptProvider } from '@paypal/react-paypal-js';
import {
  Star, CheckCircle, Clock, Calendar, Phone, Mail, User,
  ChevronDown, X, Loader2, Sparkles,
} from 'lucide-react';
import Card from '@/components/Card';
import Button from '@/components/Button';
import { api } from '@/lib/api';
import { ADDON_CONFIGS, ADDON_TIER_CONFIGS } from '@/lib/addons.config';
import { usePlan } from '@/context/usePlan';

// ── Types ─────────────────────────────────────────────────────────────────────

interface AddonIntake {
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  eventGoal: string;
  estimatedVolunteerCount: number | null;
  supportTopics: string[];
  preferredTimes: string;
  notes: string;
  submittedAt: string | null;
}

interface AddonPurchase {
  id: string;
  eventId: string;
  addonType: string;
  addonName: string;
  priceCents: number;
  paymentStatus: 'pending' | 'paid' | 'failed' | 'refunded';
  paymentProvider: string | null;
  status: 'purchased' | 'intake_submitted' | 'scheduling_requested' | 'scheduled' | 'completed' | 'canceled' | 'follow_up_scheduled' | 'follow_up_completed';
  planTier: 'launch' | 'flow' | 'impact';
  purchasedAt: string | null;
  intake: AddonIntake | null;
}

interface IntakeFormState {
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  eventGoal: string;
  estimatedVolunteerCount: string;
  supportTopics: string[];
  preferredTimes: string;
  notes: string;
}

const SUPPORT_TOPICS = [
  'Setup & Configuration',
  'Volunteer Coordination',
  'Best Practices',
  'Marketing & Promotion',
  'Day-of Management',
  'Other',
];

const ADDON_CONFIG = ADDON_CONFIGS.guided_event_launch;

const PAYPAL_CLIENT_ID = process.env.NEXT_PUBLIC_PAYPAL_CLIENT_ID || '';

// ── Status helpers ────────────────────────────────────────────────────────────

const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  purchased:            { label: 'Purchased',            color: 'text-blue-700 dark:text-blue-300',    bg: 'bg-blue-50 dark:bg-blue-900/30' },
  intake_submitted:     { label: 'Details Submitted',    color: 'text-violet-700 dark:text-violet-300', bg: 'bg-violet-50 dark:bg-violet-900/30' },
  scheduling_requested: { label: 'Scheduling',           color: 'text-amber-700 dark:text-amber-300',  bg: 'bg-amber-50 dark:bg-amber-900/30' },
  scheduled:            { label: 'Session Scheduled',    color: 'text-primary-700 dark:text-primary-300', bg: 'bg-primary-50 dark:bg-primary-900/30' },
  completed:            { label: 'Session Completed',    color: 'text-success-700 dark:text-success-300', bg: 'bg-success-50 dark:bg-success-900/30' },
  canceled:             { label: 'Canceled',             color: 'text-neutral-600 dark:text-neutral-400', bg: 'bg-neutral-100 dark:bg-neutral-800' },
  follow_up_scheduled:  { label: 'Follow-up Scheduled',  color: 'text-primary-700 dark:text-primary-300', bg: 'bg-primary-50 dark:bg-primary-900/30' },
  follow_up_completed:  { label: 'Follow-up Complete',   color: 'text-success-700 dark:text-success-300', bg: 'bg-success-50 dark:bg-success-900/30' },
};

// ── Intake Modal ──────────────────────────────────────────────────────────────

function IntakeModal({
  purchaseId,
  onClose,
  onSuccess,
}: { purchaseId: string; onClose: () => void; onSuccess: () => void }) {
  const [form, setForm] = useState<IntakeFormState>({
    contactName: '', contactEmail: '', contactPhone: '',
    eventGoal: '', estimatedVolunteerCount: '',
    supportTopics: [], preferredTimes: '', notes: '',
  });
  const [errors, setErrors] = useState<Partial<Record<keyof IntakeFormState, string>>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  function set<K extends keyof IntakeFormState>(k: K, v: IntakeFormState[K]) {
    setForm(f => ({ ...f, [k]: v }));
    setErrors(e => ({ ...e, [k]: '' }));
  }

  function toggleTopic(topic: string) {
    set('supportTopics', form.supportTopics.includes(topic)
      ? form.supportTopics.filter(t => t !== topic)
      : [...form.supportTopics, topic]
    );
  }

  function validate(): boolean {
    const errs: typeof errors = {};
    if (!form.contactName.trim()) errs.contactName = 'Name is required';
    if (!form.contactEmail.trim()) errs.contactEmail = 'Email is required';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.contactEmail)) errs.contactEmail = 'Invalid email';
    if (!form.eventGoal.trim()) errs.eventGoal = 'Please describe your event goal';
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!validate()) return;
    setSubmitting(true);
    setSubmitError('');
    try {
      await api.put(`/event-addons/${purchaseId}/intake`, {
        contactName: form.contactName.trim(),
        contactEmail: form.contactEmail.trim(),
        contactPhone: form.contactPhone.trim(),
        eventGoal: form.eventGoal.trim(),
        estimatedVolunteerCount: form.estimatedVolunteerCount ? parseInt(form.estimatedVolunteerCount, 10) : null,
        supportTopics: form.supportTopics,
        preferredTimes: form.preferredTimes.trim(),
        notes: form.notes.trim(),
      });
      onSuccess();
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : 'Submission failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  const inputClass = 'w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500';
  const labelClass = 'block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1';
  const errClass   = 'text-xs text-danger-600 dark:text-danger-400 mt-1';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div
        className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-neutral-100 dark:border-neutral-800 sticky top-0 bg-white dark:bg-neutral-900 z-10">
          <div>
            <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">Submit Event Details</h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">Help your expert prepare for your call</p>
          </div>
          <button
            type="button" onClick={onClose}
            className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 transition-colors"
            aria-label="Close"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Contact info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Contact name *</label>
              <input type="text" className={inputClass} value={form.contactName}
                onChange={e => set('contactName', e.target.value)} placeholder="Your name" />
              {errors.contactName && <p className={errClass}>{errors.contactName}</p>}
            </div>
            <div>
              <label className={labelClass}>Contact email *</label>
              <input type="email" className={inputClass} value={form.contactEmail}
                onChange={e => set('contactEmail', e.target.value)} placeholder="you@org.com" />
              {errors.contactEmail && <p className={errClass}>{errors.contactEmail}</p>}
            </div>
          </div>
          <div>
            <label className={labelClass}>Phone (optional)</label>
            <input type="tel" className={inputClass} value={form.contactPhone}
              onChange={e => set('contactPhone', e.target.value)} placeholder="+1 (555) 000-0000" />
          </div>

          {/* Event goal */}
          <div>
            <label className={labelClass}>Event goal / purpose *</label>
            <textarea rows={3} className={inputClass + ' resize-none'} value={form.eventGoal}
              onChange={e => set('eventGoal', e.target.value)}
              placeholder="Describe what your event is trying to accomplish and any challenges you're facing..." />
            {errors.eventGoal && <p className={errClass}>{errors.eventGoal}</p>}
          </div>

          {/* Volunteer count */}
          <div>
            <label className={labelClass}>Estimated volunteer count</label>
            <input type="number" min={0} className={inputClass} value={form.estimatedVolunteerCount}
              onChange={e => set('estimatedVolunteerCount', e.target.value)} placeholder="e.g. 50" />
          </div>

          {/* Support topics */}
          <div>
            <label className={labelClass}>What do you need help with?</label>
            <div className="flex flex-wrap gap-2 mt-1">
              {SUPPORT_TOPICS.map(topic => (
                <button
                  key={topic} type="button"
                  onClick={() => toggleTopic(topic)}
                  className={[
                    'px-3 py-1.5 rounded-full text-xs font-medium border transition-colors',
                    form.supportTopics.includes(topic)
                      ? 'bg-primary-600 border-primary-600 text-white'
                      : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:border-primary-400',
                  ].join(' ')}
                >
                  {topic}
                </button>
              ))}
            </div>
          </div>

          {/* Preferred times */}
          <div>
            <label className={labelClass}>Preferred meeting times</label>
            <textarea rows={2} className={inputClass + ' resize-none'} value={form.preferredTimes}
              onChange={e => set('preferredTimes', e.target.value)}
              placeholder="e.g. Weekday mornings EST, or any Thursday afternoon" />
          </div>

          {/* Notes */}
          <div>
            <label className={labelClass}>Additional notes</label>
            <textarea rows={2} className={inputClass + ' resize-none'} value={form.notes}
              onChange={e => set('notes', e.target.value)}
              placeholder="Anything else we should know before the call..." />
          </div>

          {submitError && (
            <p className="text-sm text-danger-600 dark:text-danger-400 rounded-lg bg-danger-50 dark:bg-danger-900/20 px-3 py-2">
              {submitError}
            </p>
          )}

          <div className="flex gap-3 pt-2">
            <Button type="button" variant="outline" className="flex-1" onClick={onClose} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" className="flex-1" disabled={submitting}>
              {submitting ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Submitting&hellip;</> : 'Submit Details'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Status Badge ──────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: AddonPurchase['status'] }) {
  const cfg = STATUS_CONFIG[status] || STATUS_CONFIG.purchased;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold ${cfg.bg} ${cfg.color}`}>
      {cfg.label}
    </span>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

interface GuidedEventLaunchCardProps {
  eventId: string;
  userCanManage: boolean;
}

export function GuidedEventLaunchCard({ eventId, userCanManage }: GuidedEventLaunchCardProps) {
  const [purchase, setPurchase] = useState<AddonPurchase | null | undefined>(undefined); // undefined = loading
  const [loadError, setLoadError] = useState('');
  const [stripeLoading, setStripeLoading] = useState(false);
  const [stripeError, setStripeError] = useState('');
  const [showIntakeModal, setShowIntakeModal] = useState(false);
  const [showIntakeDetails, setShowIntakeDetails] = useState(false);
  const { currentPlan } = usePlan();
  const tierConfig = ADDON_TIER_CONFIGS[currentPlan as keyof typeof ADDON_TIER_CONFIGS] ?? ADDON_TIER_CONFIGS.launch;

  // Detect ?addon_success=1 in URL and refetch
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('addon_success') === '1' && params.get('eventId') === eventId) {
      // Clean up the URL
      const url = new URL(window.location.href);
      url.searchParams.delete('addon_success');
      window.history.replaceState(null, '', url.toString());
    }
  }, [eventId]);

  const fetchAddon = useCallback(async () => {
    try {
      const data = await api.get<AddonPurchase | null>(`/event-addons/event/${eventId}`);
      setPurchase(data);
    } catch {
      setLoadError('Failed to load add-on status.');
      setPurchase(null);
    }
  }, [eventId]);

  useEffect(() => {
    fetchAddon();
  }, [fetchAddon]);

  async function handleStripePurchase() {
    setStripeLoading(true);
    setStripeError('');
    try {
      const result = await api.post<{ url: string }>('/event-addons/stripe/checkout', { eventId });
      window.location.href = result.url;
    } catch (err: unknown) {
      setStripeError(err instanceof Error ? err.message : 'Failed to start checkout. Please try again.');
      setStripeLoading(false);
    }
  }

  if (!userCanManage) return null;

  // Loading skeleton
  if (purchase === undefined) {
    return (
      <div>
        <div className="h-5 bg-neutral-100 dark:bg-neutral-800 rounded w-48 mb-3 animate-pulse" />
        <div className="h-32 bg-neutral-100 dark:bg-neutral-800 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (loadError) return null;

  // ── Not purchased — show sales card ─────────────────────────────────────────
  if (!purchase || purchase.paymentStatus === 'failed') {
    return (
      <div>
        <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100 mb-3 flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-primary-500" />
          Expert Add-Ons
        </h2>
        <Card className="p-5">
          <div className="flex flex-col sm:flex-row sm:items-start gap-4">
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300">
                  One-time add-on
                </span>
              </div>
              <h3 className="text-base font-bold text-neutral-900 dark:text-neutral-100 mt-1">{ADDON_CONFIG.name}</h3>
              <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1">{tierConfig.tagline}</p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-3">{tierConfig.sessionLength}</p>
              <ul className="space-y-1.5 mb-4">
                {tierConfig.bullets.map(b => (
                  <li key={b} className="flex items-start gap-2 text-sm text-neutral-700 dark:text-neutral-300">
                    <CheckCircle className="w-4 h-4 text-success-500 mt-0.5 flex-shrink-0" />
                    {b}
                  </li>
                ))}
              </ul>
              <p className="text-2xl font-bold text-neutral-900 dark:text-neutral-100 mb-1">
                {ADDON_CONFIG.displayPrice}
                <span className="text-sm font-normal text-neutral-500 dark:text-neutral-400 ml-1">one-time</span>
              </p>
            </div>
          </div>

          {stripeError && (
            <p className="text-sm text-danger-600 dark:text-danger-400 rounded-lg bg-danger-50 dark:bg-danger-900/20 px-3 py-2 mb-3">
              {stripeError}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
            {/* Stripe */}
            <button
              type="button"
              disabled={stripeLoading}
              onClick={handleStripePurchase}
              className="flex items-center justify-center gap-2 rounded-xl border-2 border-neutral-200 dark:border-neutral-700 hover:border-primary-400 p-3 transition-colors disabled:opacity-50"
            >
              {stripeLoading
                ? <Loader2 className="w-4 h-4 animate-spin text-neutral-500" />
                : <span className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                    Pay with Card <span className="text-xs text-neutral-400 ml-1">&middot; Stripe</span>
                  </span>
              }
            </button>

            {/* PayPal */}
            {PAYPAL_CLIENT_ID ? (
              <PayPalScriptProvider options={{ clientId: PAYPAL_CLIENT_ID, currency: 'USD', intent: 'capture' }}>
                <PayPalButtons
                  style={{ layout: 'horizontal', height: 44, tagline: false }}
                  createOrder={async () => {
                    const result = await api.post<{ orderId: string; purchaseId: string }>(
                      '/event-addons/paypal/create-order', { eventId }
                    );
                    return result.orderId;
                  }}
                  onApprove={async (data) => {
                    // Fetch purchaseId from the pending row
                    const current = await api.get<AddonPurchase | null>(`/event-addons/event/${eventId}`);
                    const purchaseId = current?.id;
                    if (!purchaseId) return;
                    await api.post('/event-addons/paypal/capture-order', { orderId: data.orderID, purchaseId });
                    fetchAddon();
                  }}
                  onError={() => setStripeError('PayPal payment failed. Please try again.')}
                />
              </PayPalScriptProvider>
            ) : (
              <div className="flex items-center justify-center rounded-xl border-2 border-neutral-100 dark:border-neutral-800 p-3 opacity-40">
                <span className="text-xs text-neutral-400">PayPal unavailable</span>
              </div>
            )}
          </div>
        </Card>
      </div>
    );
  }

  // ── Pending payment ──────────────────────────────────────────────────────────
  if (purchase.paymentStatus === 'pending') {
    return (
      <div>
        <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100 mb-3 flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-primary-500" />
          Expert Add-Ons
        </h2>
        <Card className="p-5 flex items-center gap-3">
          <Loader2 className="w-5 h-5 animate-spin text-primary-500 flex-shrink-0" />
          <div>
            <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">Processing payment&hellip;</p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">Your session will be confirmed shortly.</p>
          </div>
        </Card>
      </div>
    );
  }

  // ── Paid — show workflow status card ─────────────────────────────────────────

  return (
    <div>
      <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100 mb-3 flex items-center gap-2">
        <Sparkles className="w-4 h-4 text-primary-500" />
        Expert Add-Ons
      </h2>
      <Card className="p-5">
        <div className="flex items-start justify-between gap-3 flex-wrap mb-4">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">{purchase.addonName}</h3>
              <StatusBadge status={purchase.status} />
            </div>
            {purchase.purchasedAt && (
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                Purchased {new Date(purchase.purchasedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
              </p>
            )}
          </div>
        </div>

        {/* Status-specific content */}
        {purchase.status === 'purchased' && !purchase.intake && (
          <div className="rounded-xl bg-primary-50 dark:bg-primary-900/20 border border-primary-100 dark:border-primary-800 p-4 mb-4">
            <p className="text-sm font-medium text-primary-900 dark:text-primary-100 mb-1">Next step: submit your event details</p>
            <p className="text-xs text-primary-700 dark:text-primary-300">
              Tell your expert about your event so they can prepare a personalized session for you.
            </p>
          </div>
        )}

        {purchase.status === 'intake_submitted' && (
          <div className="rounded-xl bg-violet-50 dark:bg-violet-900/20 border border-violet-100 dark:border-violet-800 p-4 mb-4">
            <p className="text-sm font-medium text-violet-900 dark:text-violet-100 mb-1">Details received &mdash; we&apos;ll be in touch</p>
            <p className="text-xs text-violet-700 dark:text-violet-300">
              Our team will reach out within 1 business day to schedule your expert session.
            </p>
          </div>
        )}

        {purchase.status === 'scheduling_requested' && (
          <div className="rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-100 dark:border-amber-800 p-4 mb-4">
            <p className="text-sm font-medium text-amber-900 dark:text-amber-100 mb-1">Scheduling your session</p>
            <p className="text-xs text-amber-700 dark:text-amber-300">
              Check your email &mdash; a scheduling invitation will arrive shortly.
            </p>
          </div>
        )}

        {purchase.status === 'scheduled' && (
          <div className="rounded-xl bg-primary-50 dark:bg-primary-900/20 border border-primary-100 dark:border-primary-800 p-4 mb-4">
            <p className="text-sm font-medium text-primary-900 dark:text-primary-100 mb-1">Your session is confirmed</p>
            <p className="text-xs text-primary-700 dark:text-primary-300">
              Check your calendar for the session invite. We look forward to working with you!
            </p>
          </div>
        )}

        {purchase.status === 'completed' && purchase.planTier !== 'impact' && (
          <div className="rounded-xl bg-success-50 dark:bg-success-900/20 border border-success-100 dark:border-success-800 p-4 mb-4">
            <div className="flex items-center gap-2 mb-1">
              <Star className="w-4 h-4 text-success-600 dark:text-success-400" />
              <p className="text-sm font-medium text-success-900 dark:text-success-100">Session completed</p>
            </div>
            <p className="text-xs text-success-700 dark:text-success-300">
              Your Guided Event Launch session has been completed. Good luck with your event!
            </p>
          </div>
        )}

        {purchase.status === 'completed' && purchase.planTier === 'impact' && (
          <div className="rounded-xl bg-success-50 dark:bg-success-900/20 border border-success-100 dark:border-success-800 p-4 mb-4">
            <div className="flex items-center gap-2 mb-1">
              <Star className="w-4 h-4 text-success-600 dark:text-success-400" />
              <p className="text-sm font-medium text-success-900 dark:text-success-100">Session completed</p>
            </div>
            <p className="text-xs text-success-700 dark:text-success-300">
              Your session is done. Your expert may reach out with optional follow-up guidance.
            </p>
          </div>
        )}

        {purchase.status === 'follow_up_scheduled' && (
          <div className="rounded-xl bg-primary-50 dark:bg-primary-900/20 border border-primary-100 dark:border-primary-800 p-4 mb-4">
            <div className="flex items-center gap-2 mb-1">
              <Calendar className="w-4 h-4 text-primary-600 dark:text-primary-400" />
              <p className="text-sm font-medium text-primary-900 dark:text-primary-100">Follow-up session scheduled</p>
            </div>
            <p className="text-xs text-primary-700 dark:text-primary-300">
              Follow-up session scheduled — check your calendar.
            </p>
          </div>
        )}

        {purchase.status === 'follow_up_completed' && (
          <div className="rounded-xl bg-success-50 dark:bg-success-900/20 border border-success-100 dark:border-success-800 p-4 mb-4">
            <div className="flex items-center gap-2 mb-1">
              <Star className="w-4 h-4 text-success-600 dark:text-success-400" />
              <p className="text-sm font-medium text-success-900 dark:text-success-100">Follow-up complete</p>
            </div>
            <p className="text-xs text-success-700 dark:text-success-300">
              Follow-up complete. Your expert support is finished.
            </p>
          </div>
        )}

        {purchase.status === 'canceled' && (
          <div className="rounded-xl bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 p-4 mb-4">
            <p className="text-sm text-neutral-600 dark:text-neutral-400">This add-on has been canceled.</p>
          </div>
        )}

        {/* CTA */}
        {purchase.status === 'purchased' && !purchase.intake && (
          <Button variant="primary" onClick={() => setShowIntakeModal(true)}>
            Submit event details
          </Button>
        )}

        {/* Intake summary (collapsible) */}
        {purchase.intake && (
          <div className="mt-3">
            <button
              type="button"
              onClick={() => setShowIntakeDetails(v => !v)}
              className="flex items-center gap-1.5 text-xs font-medium text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 transition-colors"
            >
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showIntakeDetails ? 'rotate-180' : ''}`} />
              {showIntakeDetails ? 'Hide details' : 'View submitted details'}
            </button>
            {showIntakeDetails && (
              <div className="mt-3 space-y-2 text-sm text-neutral-700 dark:text-neutral-300 border-t border-neutral-100 dark:border-neutral-800 pt-3">
                <div className="flex items-center gap-2"><User className="w-3.5 h-3.5 text-neutral-400" />{purchase.intake.contactName}</div>
                <div className="flex items-center gap-2"><Mail className="w-3.5 h-3.5 text-neutral-400" />{purchase.intake.contactEmail}</div>
                {purchase.intake.contactPhone && (
                  <div className="flex items-center gap-2"><Phone className="w-3.5 h-3.5 text-neutral-400" />{purchase.intake.contactPhone}</div>
                )}
                <div className="mt-2">
                  <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide mb-0.5">Event goal</p>
                  <p className="text-sm">{purchase.intake.eventGoal}</p>
                </div>
                {(purchase.intake.supportTopics || []).length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-1">
                    {purchase.intake.supportTopics.map(t => (
                      <span key={t} className="px-2 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-700 text-xs text-neutral-600 dark:text-neutral-300">{t}</span>
                    ))}
                  </div>
                )}
                {purchase.intake.preferredTimes && (
                  <div className="flex items-start gap-2 mt-1"><Clock className="w-3.5 h-3.5 text-neutral-400 mt-0.5 flex-shrink-0" />{purchase.intake.preferredTimes}</div>
                )}
                {purchase.intake.estimatedVolunteerCount && (
                  <div className="flex items-center gap-2"><Calendar className="w-3.5 h-3.5 text-neutral-400" />~{purchase.intake.estimatedVolunteerCount} volunteers</div>
                )}
              </div>
            )}
          </div>
        )}
      </Card>

      {showIntakeModal && (
        <IntakeModal
          purchaseId={purchase.id}
          onClose={() => setShowIntakeModal(false)}
          onSuccess={() => { setShowIntakeModal(false); fetchAddon(); }}
        />
      )}
    </div>
  );
}
