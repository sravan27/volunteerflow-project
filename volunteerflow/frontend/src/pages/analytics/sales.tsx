import { useState, useEffect } from 'react';
import Head from 'next/head';
import Layout from '@/components/Layout';
import Card from '@/components/Card';
import { api } from '@/lib/api';
import { ShoppingCart } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface TimelineRow {
  day: string;
  count: number;
  totalCents: number;
}

interface TopProduct {
  productId: string;
  name: string;
  revenueCents: number;
  unitsSold: number;
}

interface EventRow {
  eventId: string | null;
  eventTitle: string;
  transactionCount: number;
  totalCents: number;
}

interface SalesData {
  transactionCount: number;
  totalCents: number;
  avgTransactionCents: number;
  timeline: TimelineRow[];
  topProducts: TopProduct[];
  byEvent: EventRow[];
}

type Range = '7d' | '30d' | '90d' | 'all';

const RANGES: { id: Range; label: string }[] = [
  { id: '7d',  label: 'Last 7 days' },
  { id: '30d', label: 'Last 30 days' },
  { id: '90d', label: 'Last 90 days' },
  { id: 'all', label: 'All time' },
];

function rangeToParams(range: Range): { from?: string; to?: string } {
  if (range === 'all') return {};
  const to = new Date();
  const from = new Date();
  const days = range === '7d' ? 7 : range === '30d' ? 30 : 90;
  from.setDate(from.getDate() - days);
  return { from: from.toISOString(), to: to.toISOString() };
}

function fmt$(cents: number) {
  return `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function SalesAnalyticsPage() {
  const [data, setData]       = useState<SalesData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState('');
  const [range, setRange]     = useState<Range>('30d');

  useEffect(() => {
    setLoading(true);
    setError('');
    const params = rangeToParams(range);
    const query = Object.entries(params).map(([k, v]) => `${k}=${encodeURIComponent(v!)}`).join('&');
    api.get<SalesData>(`/analytics/sales${query ? `?${query}` : ''}`)
      .then(d => setData(d as unknown as SalesData))
      .catch(() => setError('Failed to load sales data.'))
      .finally(() => setLoading(false));
  }, [range]);

  const maxTimeline = data ? Math.max(...data.timeline.map(r => r.totalCents), 1) : 1;
  const maxProduct  = data ? Math.max(...data.topProducts.map(p => p.revenueCents), 1) : 1;

  return (
    <Layout>
      <Head><title>Sales Analytics — VolunteerFlow</title></Head>
      <div className="max-w-5xl mx-auto px-4 py-8 space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-900/30 flex items-center justify-center">
              <ShoppingCart className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">Sales Analytics</h1>
              <p className="text-sm text-neutral-500 dark:text-neutral-400">Kiosk payment revenue and transactions</p>
            </div>
          </div>
          <div className="flex gap-1.5">
            {RANGES.map(r => (
              <button
                key={r.id}
                onClick={() => setRange(r.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  range === r.id
                    ? 'bg-emerald-600 text-white'
                    : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-700'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 rounded-xl px-4 py-3 text-sm">
            {error}
          </div>
        )}

        {loading && (
          <div className="text-center py-16 text-neutral-400">Loading…</div>
        )}

        {!loading && data && (
          <>
            {/* Summary cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {[
                { label: 'Total Revenue', value: fmt$(data.totalCents) },
                { label: 'Transactions', value: data.transactionCount.toLocaleString() },
                { label: 'Avg Transaction', value: fmt$(data.avgTransactionCents) },
              ].map(c => (
                <Card key={c.label} className="p-5">
                  <p className="text-xs font-semibold text-neutral-400 uppercase tracking-wide mb-1">{c.label}</p>
                  <p className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">{c.value}</p>
                </Card>
              ))}
            </div>

            {/* Revenue timeline */}
            <Card className="p-5">
              <p className="text-sm font-semibold text-neutral-700 dark:text-neutral-300 mb-4">Revenue Over Time</p>
              {data.timeline.length === 0
                ? <p className="text-sm text-neutral-400 text-center py-6">No sales in this period.</p>
                : (
                  <div className="flex items-end gap-1 h-40 overflow-x-auto pb-2">
                    {data.timeline.map(row => (
                      <div key={row.day} className="flex flex-col items-center gap-1 min-w-[28px] flex-1">
                        <div
                          className="w-full rounded-t-md bg-emerald-500 dark:bg-emerald-600 min-h-[2px] transition-all"
                          style={{ height: `${Math.max(2, (row.totalCents / maxTimeline) * 140)}px` }}
                          title={`${new Date(row.day).toLocaleDateString()}: ${fmt$(row.totalCents)}`}
                        />
                        <span className="text-[9px] text-neutral-400 leading-none rotate-45 origin-left mt-1 hidden sm:block">
                          {new Date(row.day).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                        </span>
                      </div>
                    ))}
                  </div>
                )
              }
            </Card>

            {/* Top products */}
            {data.topProducts.length > 0 && (
              <Card className="p-5">
                <p className="text-sm font-semibold text-neutral-700 dark:text-neutral-300 mb-4">Top Products</p>
                <div className="space-y-3">
                  {data.topProducts.map(p => (
                    <div key={p.productId} className="space-y-1">
                      <div className="flex justify-between text-sm">
                        <span className="font-medium text-neutral-700 dark:text-neutral-300">{p.name}</span>
                        <span className="text-neutral-500 dark:text-neutral-400">{fmt$(p.revenueCents)} · {p.unitsSold} sold</span>
                      </div>
                      <div className="h-2 rounded-full bg-neutral-100 dark:bg-neutral-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-emerald-500"
                          style={{ width: `${(p.revenueCents / maxProduct) * 100}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            )}

            {/* Per-event breakdown */}
            {data.byEvent.length > 0 && (
              <Card className="p-5 overflow-x-auto">
                <p className="text-sm font-semibold text-neutral-700 dark:text-neutral-300 mb-4">Sales by Event</p>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-neutral-400 uppercase tracking-wide border-b border-neutral-100 dark:border-neutral-800">
                      <th className="pb-2 font-semibold">Event</th>
                      <th className="pb-2 font-semibold text-right">Transactions</th>
                      <th className="pb-2 font-semibold text-right">Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                    {data.byEvent.map((row, i) => (
                      <tr key={row.eventId ?? i}>
                        <td className="py-2.5 text-neutral-700 dark:text-neutral-300">{row.eventTitle}</td>
                        <td className="py-2.5 text-right text-neutral-500 dark:text-neutral-400">{row.transactionCount}</td>
                        <td className="py-2.5 text-right font-semibold text-neutral-700 dark:text-neutral-300">{fmt$(row.totalCents)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            )}
          </>
        )}
      </div>
    </Layout>
  );
}
