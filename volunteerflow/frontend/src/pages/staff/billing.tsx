import React, { useState, useEffect, useCallback } from 'react';
import { StaffLayout } from '@/components/staff/StaffLayout';
import { staffApi } from '@/lib/staffApi';
import { PERMISSIONS } from '@/lib/staffPermissions';

// ── Types ────────────────────────────────────────────────────────────────────-----

interface Metrics {
  total_revenue_cents: number;
  mrr_cents: number;
  active_subscriptions: number;
  failed_payments: number;
}

interface Invoice {
  id: string;
  provider: string;
  amount_cents: number;
  currency: string;
  status: string;
  description: string;
  invoice_pdf: string;
  invoice_url: string;
  created_at: string;
  org_name: string;
  org_email: string;
}

interface Subscription {
  id: string;
  org_name: string;
  email: string;
  plan: string;
  billing_cycle: string;
  subscription_status: string;
  billing_provider: string;
  plan_updated_at: string;
}

interface Plan {
  id: string;
  name: string;
  price_monthly: number;
  price_yearly: number;
  stripe_price_ids: { monthly?: string; yearly?: string };
  paypal_plan_ids: { monthly?: string; yearly?: string };
  active: boolean;
  sort_order: number;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtUSD(cents: number) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
}

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

function MetricCard({ label, value, sub, danger }: { label: string; value: React.ReactNode; sub?: string; danger?: boolean }) {
  return (
    <div className="rounded-xl border border-gray-800 bg-gray-900 p-4 flex flex-col justify-between min-h-[90px]">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500">{label}</h3>
      <div className="flex items-end gap-2 mt-2">
        <span className={`text-3xl font-bold ${danger ? 'text-red-400' : 'text-amber-400'}`}>{value}</span>
        {sub && <span className="text-sm text-gray-500 mb-0.5">{sub}</span>}
      </div>
    </div>
  );
}

// ── Edit Plan Modal ────────────────────────────────────────────────────────────

function EditPlanModal({ plan, onClose, onSaved }: { plan: Plan | null; onClose: () => void; onSaved: () => void }) {
  const isNew = plan === null;
  const [form, setForm] = useState<Partial<Plan>>(() =>
    plan ? { ...plan } : { id: '', name: '', price_monthly: 0, price_yearly: 0, stripe_price_ids: {}, paypal_plan_ids: {}, active: true, sort_order: 0 }
  );
  const [saving, setSaving] = useState(false);
  const [error, setError]   = useState('');

  function set(key: keyof Plan, val: unknown) {
    setForm(f => ({ ...f, [key]: val }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const body = {
        ...form,
        price_monthly: Math.round((form.price_monthly ?? 0) * 100),
        price_yearly:  Math.round((form.price_yearly  ?? 0) * 100),
      };
      if (isNew) {
        await staffApi.post('/billing/plans', body);
      } else {
        await staffApi.put(`/billing/plans/${plan!.id}`, body);
      }
      onSaved();
      onClose();
    } catch (err: unknown) {
      setError((err as { data?: { error?: string } })?.data?.error ?? 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div className="bg-gray-900 border border-gray-700 rounded-2xl p-6 w-full max-w-lg shadow-2xl" onClick={e => e.stopPropagation()}>
        <h2 className="text-lg font-bold text-white mb-4">{isNew ? 'New Plan' : `Edit — ${plan!.name}`}</h2>
        <form onSubmit={submit} className="space-y-3">
          {isNew && (
            <div>
              <label className="text-xs text-gray-400 block mb-1">Plan ID (slug, e.g. "flow")</label>
              <input className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm" value={form.id} onChange={e => set('id', e.target.value)} required />
            </div>
          )}
          <div>
            <label className="text-xs text-gray-400 block mb-1">Display Name</label>
            <input className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm" value={form.name} onChange={e => set('name', e.target.value)} required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-gray-400 block mb-1">Monthly price (USD)</label>
              <input type="number" min={0} step={0.01} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm"
                value={(form.price_monthly ?? 0) / 100} onChange={e => set('price_monthly', parseFloat(e.target.value) * 100)} />
            </div>
            <div>
              <label className="text-xs text-gray-400 block mb-1">Yearly price (USD)</label>
              <input type="number" min={0} step={0.01} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm"
                value={(form.price_yearly ?? 0) / 100} onChange={e => set('price_yearly', parseFloat(e.target.value) * 100)} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-gray-400 block mb-1">Stripe Price ID — Monthly</label>
              <input className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm font-mono text-xs"
                value={form.stripe_price_ids?.monthly ?? ''} onChange={e => set('stripe_price_ids', { ...form.stripe_price_ids, monthly: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-gray-400 block mb-1">Stripe Price ID — Yearly</label>
              <input className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm font-mono text-xs"
                value={form.stripe_price_ids?.yearly ?? ''} onChange={e => set('stripe_price_ids', { ...form.stripe_price_ids, yearly: e.target.value })} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-gray-400 block mb-1">PayPal Plan ID — Monthly</label>
              <input className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm font-mono text-xs"
                value={form.paypal_plan_ids?.monthly ?? ''} onChange={e => set('paypal_plan_ids', { ...form.paypal_plan_ids, monthly: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-gray-400 block mb-1">PayPal Plan ID — Yearly</label>
              <input className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm font-mono text-xs"
                value={form.paypal_plan_ids?.yearly ?? ''} onChange={e => set('paypal_plan_ids', { ...form.paypal_plan_ids, yearly: e.target.value })} />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <input type="checkbox" id="active" checked={form.active ?? true} onChange={e => set('active', e.target.checked)} className="accent-amber-500" />
            <label htmlFor="active" className="text-sm text-gray-300">Active</label>
          </div>
          {error && <p className="text-red-400 text-xs">{error}</p>}
          <div className="flex gap-2 pt-1">
            <button type="button" onClick={onClose} className="flex-1 py-2 rounded-lg border border-gray-700 text-gray-300 text-sm hover:bg-gray-800">Cancel</button>
            <button type="submit" disabled={saving} className="flex-1 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-gray-900 font-semibold text-sm disabled:opacity-50">
              {saving ? 'Saving…' : isNew ? 'Create Plan' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Tab: Overview ─────────────────────────────────────────────────────────────

function OverviewTab() {
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [error, setError]     = useState('');

  useEffect(() => {
    staffApi.get('/billing/metrics')
      .then((d: unknown) => setMetrics(d as Metrics))
      .catch(() => setError('Failed to load metrics'));
  }, []);

  if (error) return <p className="text-red-400 text-sm">{error}</p>;
  if (!metrics) return <div className="animate-pulse h-24 rounded-xl bg-gray-800" />;

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
      <MetricCard label="Total Revenue" value={fmtUSD(metrics.total_revenue_cents)} />
      <MetricCard label="MRR (this month)" value={fmtUSD(metrics.mrr_cents)} />
      <MetricCard label="Active Subscriptions" value={metrics.active_subscriptions} />
      <MetricCard label="Failed Payments" value={metrics.failed_payments} danger={metrics.failed_payments > 0} />
    </div>
  );
}

// ── Tab: Plans Manager ────────────────────────────────────────────────────────

function PlansTab() {
  const [plans, setPlans]         = useState<Plan[]>([]);
  const [editTarget, setEdit]     = useState<Plan | null | undefined>(undefined); // undefined = closed; null = new
  const [loading, setLoading]     = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    staffApi.get('/billing/plans')
      .then((d: unknown) => setPlans(d as Plan[]))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  async function toggleActive(plan: Plan) {
    await staffApi.put(`/billing/plans/${plan.id}`, { active: !plan.active });
    load();
  }

  if (loading) return <div className="animate-pulse h-40 rounded-xl bg-gray-800" />;

  return (
    <>
      <div className="flex justify-end mb-3">
        <button onClick={() => setEdit(null)} className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-gray-900 font-semibold text-sm">
          + New Plan
        </button>
      </div>
      <div className="rounded-xl border border-gray-800 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-900 border-b border-gray-800 text-left">
              {['Name', 'Monthly', 'Yearly', 'Stripe IDs', 'PayPal IDs', 'Active', ''].map(h => (
                <th key={h} className="px-4 py-3 text-xs text-gray-500 font-semibold uppercase tracking-wider">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-800">
            {plans.map(p => (
              <tr key={p.id} className="bg-gray-950 hover:bg-gray-900 transition">
                <td className="px-4 py-3 text-white font-medium">{p.name}<br /><span className="text-xs text-gray-600 font-mono">{p.id}</span></td>
                <td className="px-4 py-3 text-gray-300">{fmtUSD(p.price_monthly)}<span className="text-gray-600">/mo</span></td>
                <td className="px-4 py-3 text-gray-300">{fmtUSD(p.price_yearly)}<span className="text-gray-600">/yr</span></td>
                <td className="px-4 py-3 font-mono text-xs text-gray-500">
                  <div>{p.stripe_price_ids?.monthly || '—'}</div>
                  <div>{p.stripe_price_ids?.yearly  || '—'}</div>
                </td>
                <td className="px-4 py-3 font-mono text-xs text-gray-500">
                  <div>{p.paypal_plan_ids?.monthly || '—'}</div>
                  <div>{p.paypal_plan_ids?.yearly  || '—'}</div>
                </td>
                <td className="px-4 py-3">
                  <button onClick={() => toggleActive(p)}
                    className={`text-xs px-2 py-0.5 rounded font-semibold ${p.active ? 'bg-emerald-500/20 text-emerald-400' : 'bg-gray-700 text-gray-400'}`}>
                    {p.active ? 'Active' : 'Inactive'}
                  </button>
                </td>
                <td className="px-4 py-3">
                  <button onClick={() => setEdit(p)} className="text-xs px-2 py-1 rounded bg-gray-800 hover:bg-gray-700 text-gray-300">Edit</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editTarget !== undefined && (
        <EditPlanModal plan={editTarget} onClose={() => setEdit(undefined)} onSaved={load} />
      )}
    </>
  );
}

// ── Tab: Invoices ─────────────────────────────────────────────────────────────

function InvoicesTab() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [page, setPage]         = useState(1);
  const [pages, setPages]       = useState(1);
  const [total, setTotal]       = useState(0);
  const [loading, setLoading]   = useState(true);
  const [reloadKey, setReloadKey] = useState(0);

  // Recovery action: pull paid invoices + subscription state from Stripe for
  // every customer. Used when webhook delivery has failed and the local DB
  // diverged from Stripe's truth. Idempotent — re-running is safe.
  const [resyncing, setResyncing] = useState(false);
  const [resyncMsg, setResyncMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  async function runResync() {
    if (resyncing) return;
    if (!confirm('Pull paid invoices and current subscription state from Stripe for every customer with a stripe_customer_id? This is safe to re-run.')) return;
    setResyncing(true);
    setResyncMsg(null);
    try {
      const d = await staffApi.post('/billing/stripe/resync', {}) as {
        users_processed: number; invoices_inserted: number; users_updated: number;
      };
      setResyncMsg({
        kind: 'ok',
        text: `Synced ${d.users_processed} customer(s): +${d.invoices_inserted} invoice(s), ${d.users_updated} subscription update(s).`,
      });
      setReloadKey(k => k + 1);
    } catch (err: unknown) {
      setResyncMsg({ kind: 'err', text: (err as { data?: { error?: string } })?.data?.error ?? 'Resync failed' });
    } finally {
      setResyncing(false);
    }
  }

  useEffect(() => {
    setLoading(true);
    staffApi.get(`/billing/invoices?page=${page}`)
      .then((d: unknown) => {
        const r = d as { invoices: Invoice[]; pages: number; total: number };
        setInvoices(r.invoices); setPages(r.pages); setTotal(r.total);
      })
      .finally(() => setLoading(false));
  }, [page, reloadKey]);

  return (
    <>
      <div className="flex items-center justify-between mb-3">
        <p className="text-xs text-gray-500">
          If a webhook delivery failed, use Resync to pull authoritative invoice + subscription state from Stripe.
        </p>
        <button
          onClick={runResync}
          disabled={resyncing}
          className="px-3 py-1.5 rounded-lg border border-amber-500/40 text-amber-400 hover:bg-amber-500/10 text-xs font-semibold disabled:opacity-50"
        >
          {resyncing ? 'Resyncing…' : 'Resync from Stripe'}
        </button>
      </div>
      {resyncMsg && (
        <div className={`mb-3 rounded-lg border px-3 py-2 text-xs ${
          resyncMsg.kind === 'ok'
            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
            : 'border-red-500/30 bg-red-500/10 text-red-300'
        }`}>
          {resyncMsg.text}
        </div>
      )}
      <div className="rounded-xl border border-gray-800 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-900 border-b border-gray-800 text-left">
              {['Date', 'Org', 'Amount', 'Provider', 'Status', 'PDF'].map(h => (
                <th key={h} className="px-4 py-3 text-xs text-gray-500 font-semibold uppercase tracking-wider">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-800">
            {loading && <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-500">Loading…</td></tr>}
            {!loading && invoices.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-500">No invoices yet</td></tr>}
            {!loading && invoices.map(inv => (
              <tr key={inv.id} className="bg-gray-950 hover:bg-gray-900 transition">
                <td className="px-4 py-3 text-gray-400 whitespace-nowrap">{fmtDate(inv.created_at)}</td>
                <td className="px-4 py-3 text-white">{inv.org_name}<br /><span className="text-xs text-gray-600">{inv.org_email}</span></td>
                <td className="px-4 py-3 text-gray-200 font-semibold whitespace-nowrap">
                  {new Intl.NumberFormat('en-US', { style: 'currency', currency: (inv.currency || 'usd').toUpperCase() }).format(inv.amount_cents / 100)}
                </td>
                <td className="px-4 py-3">
                  <span className={`text-xs font-semibold px-2 py-0.5 rounded ${inv.provider === 'stripe' ? 'bg-blue-500/20 text-blue-400' : 'bg-yellow-500/20 text-yellow-400'}`}>
                    {inv.provider}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <span className={`text-xs font-semibold px-2 py-0.5 rounded ${inv.status === 'paid' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-gray-700 text-gray-400'}`}>
                    {inv.status}
                  </span>
                </td>
                <td className="px-4 py-3">
                  {inv.invoice_pdf ? (
                    <a href={inv.invoice_pdf} target="_blank" rel="noreferrer" className="text-xs text-amber-400 hover:underline">PDF</a>
                  ) : inv.invoice_url ? (
                    <a href={inv.invoice_url} target="_blank" rel="noreferrer" className="text-xs text-amber-400 hover:underline">View</a>
                  ) : <span className="text-gray-700">—</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="flex items-center justify-between text-sm text-gray-500 mt-3">
          <span>{total} invoices</span>
          <div className="flex gap-2">
            <button disabled={page <= 1} onClick={() => setPage(p => p - 1)} className="px-3 py-1 rounded bg-gray-800 hover:bg-gray-700 disabled:opacity-40">Prev</button>
            <span className="px-2 py-1">{page} / {pages}</span>
            <button disabled={page >= pages} onClick={() => setPage(p => p + 1)} className="px-3 py-1 rounded bg-gray-800 hover:bg-gray-700 disabled:opacity-40">Next</button>
          </div>
        </div>
      )}
    </>
  );
}

// ── Tab: Subscriptions ────────────────────────────────────────────────────────

function SubscriptionsTab() {
  const [subs, setSubs]     = useState<Subscription[]>([]);
  const [page, setPage]     = useState(1);
  const [pages, setPages]   = useState(1);
  const [total, setTotal]   = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    staffApi.get(`/billing/subscriptions?page=${page}`)
      .then((d: unknown) => {
        const r = d as { subscriptions: Subscription[]; pages: number; total: number };
        setSubs(r.subscriptions); setPages(r.pages); setTotal(r.total);
      })
      .finally(() => setLoading(false));
  }, [page]);

  const STATUS_COLORS: Record<string, string> = {
    active:    'bg-emerald-500/20 text-emerald-400',
    past_due:  'bg-red-500/20 text-red-400',
    canceled:  'bg-gray-700 text-gray-400',
    trialing:  'bg-blue-500/20 text-blue-400',
  };

  return (
    <>
      <div className="rounded-xl border border-gray-800 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-900 border-b border-gray-800 text-left">
              {['Org', 'Plan', 'Provider', 'Status', 'Cycle', 'Since'].map(h => (
                <th key={h} className="px-4 py-3 text-xs text-gray-500 font-semibold uppercase tracking-wider">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-800">
            {loading && <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-500">Loading…</td></tr>}
            {!loading && subs.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-500">No subscriptions</td></tr>}
            {!loading && subs.map(s => (
              <tr key={s.id} className="bg-gray-950 hover:bg-gray-900 transition">
                <td className="px-4 py-3 text-white">{s.org_name}<br /><span className="text-xs text-gray-600">{s.email}</span></td>
                <td className="px-4 py-3"><span className="capitalize text-gray-300">{s.plan}</span></td>
                <td className="px-4 py-3 text-gray-400 capitalize">{s.billing_provider || '—'}</td>
                <td className="px-4 py-3">
                  <span className={`text-xs font-semibold px-2 py-0.5 rounded ${STATUS_COLORS[s.subscription_status] ?? 'bg-gray-700 text-gray-400'}`}>
                    {s.subscription_status}
                  </span>
                </td>
                <td className="px-4 py-3 text-gray-400 capitalize">{s.billing_cycle}</td>
                <td className="px-4 py-3 text-gray-500 whitespace-nowrap">{fmtDate(s.plan_updated_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="flex items-center justify-between text-sm text-gray-500 mt-3">
          <span>{total} subscriptions</span>
          <div className="flex gap-2">
            <button disabled={page <= 1} onClick={() => setPage(p => p - 1)} className="px-3 py-1 rounded bg-gray-800 hover:bg-gray-700 disabled:opacity-40">Prev</button>
            <span className="px-2 py-1">{page} / {pages}</span>
            <button disabled={page >= pages} onClick={() => setPage(p => p + 1)} className="px-3 py-1 rounded bg-gray-800 hover:bg-gray-700 disabled:opacity-40">Next</button>
          </div>
        </div>
      )}
    </>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

type Tab = 'overview' | 'plans' | 'invoices' | 'subscriptions';

export default function BillingPage() {
  const [tab, setTab] = useState<Tab>('overview');

  const TABS: { id: Tab; label: string }[] = [
    { id: 'overview',       label: 'Overview' },
    { id: 'plans',          label: 'Plans Manager' },
    { id: 'invoices',       label: 'Invoices' },
    { id: 'subscriptions',  label: 'Subscriptions' },
  ];

  return (
    <StaffLayout requiredPerm={PERMISSIONS.BILLING_VIEW}>
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-white">Billing</h1>
          <p className="text-sm text-gray-500 mt-0.5">Revenue metrics, plan management, and subscription overview</p>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-gray-800">
          {TABS.map(t => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`px-4 py-2 text-sm font-medium border-b-2 transition ${tab === t.id ? 'border-amber-500 text-amber-400' : 'border-transparent text-gray-500 hover:text-gray-300'}`}>
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'overview'      && <OverviewTab />}
        {tab === 'plans'         && <PlansTab />}
        {tab === 'invoices'      && <InvoicesTab />}
        {tab === 'subscriptions' && <SubscriptionsTab />}
      </div>
    </StaffLayout>
  );
}
