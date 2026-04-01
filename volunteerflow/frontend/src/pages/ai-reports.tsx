import { useState, useEffect } from 'react';
import Head from 'next/head';
import Layout from '@/components/Layout';
import Card from '@/components/Card';
import Button from '@/components/Button';
import { api } from '@/lib/api';
import { PlanGate } from '@/components/PlanGate';
import {
  Sparkles,
  Calendar,
  Filter,
  BarChart2,
  Users,
  Clock,
  CalendarDays,
  UserPlus,
  TrendingUp,
  Activity,
  Lightbulb,
  ArrowRight,
  Clipboard,
  Printer,
  Loader2,
  AlertCircle,
  CheckCircle,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Program {
  id: string;
  name: string;
}

interface ReportMetrics {
  total_volunteers: number;
  total_hours: number;
  total_events: number;
  new_volunteers: number;
  retention_rate: number;
  avg_hours_per_volunteer: number;
}

interface AiReport {
  title: string;
  period: string;
  metrics: ReportMetrics;
  summary: string;
  insights: string[];
  recommendations: string[];
}

interface ReportForm {
  date_from: string;
  date_to: string;
  program_id: string;
}

// ─── Stat Card ────────────────────────────────────────────────────────────────

interface StatCardProps {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  color: string;
}

function StatCard({ icon, label, value, color }: StatCardProps) {
  return (
    <div className={`flex flex-col gap-2 p-4 rounded-xl border ${color}`}>
      <div className="flex items-center gap-2 text-sm font-medium opacity-75">
        {icon}
        <span>{label}</span>
      </div>
      <p className="text-3xl font-extrabold tracking-tight">{value}</p>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AiReportsPage() {
  const [programs, setPrograms] = useState<Program[]>([]);
  const [form, setForm] = useState<ReportForm>({
    date_from: '',
    date_to: '',
    program_id: '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<AiReport | null>(null);
  const [copied, setCopied] = useState(false);

  // Fetch programs for filter dropdown
  useEffect(() => {
    api
      .get<{ data: Program[] }>('/programs')
      .then((res) => setPrograms(res.data ?? []))
      .catch(() => setPrograms([]));
  }, []);

  const set = (k: keyof ReportForm) => (v: string) =>
    setForm((f) => ({ ...f, [k]: v }));

  const handleGenerate = async () => {
    if (!form.date_from || !form.date_to) {
      setError('Please select a date range.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const payload: Record<string, string> = {
        date_from: form.date_from,
        date_to: form.date_to,
      };
      if (form.program_id) payload.program_id = form.program_id;

      const result = await api.post<AiReport>('/ai/generate-report', payload);
      setReport(result);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to generate report. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const buildReportText = (r: AiReport): string => {
    const lines: string[] = [
      r.title,
      `Period: ${r.period}`,
      '',
      '── METRICS ──',
      `Total Volunteers: ${r.metrics.total_volunteers}`,
      `Total Hours: ${r.metrics.total_hours.toLocaleString()}`,
      `Total Events: ${r.metrics.total_events}`,
      `New Volunteers: ${r.metrics.new_volunteers}`,
      `Retention Rate: ${r.metrics.retention_rate}%`,
      `Avg Hours / Volunteer: ${r.metrics.avg_hours_per_volunteer}`,
      '',
      '── SUMMARY ──',
      r.summary,
      '',
      '── INSIGHTS ──',
      ...r.insights.map((i) => `• ${i}`),
      '',
      '── RECOMMENDATIONS ──',
      ...r.recommendations.map((rec) => `→ ${rec}`),
    ];
    return lines.join('\n');
  };

  const handleCopy = async () => {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(buildReportText(report));
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // fallback — ignore
    }
  };

  const handlePrint = () => window.print();

  return (
    <>
      <Head>
        <title>AI Report Generator — VolunteerFlow</title>
      </Head>

      <Layout>
        <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
          {/* ── Header ── */}
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-violet-100 dark:bg-violet-900/40 flex items-center justify-center flex-shrink-0">
              <Sparkles className="w-5 h-5 text-violet-600 dark:text-violet-400" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100 leading-tight">
                AI Report Generator
              </h1>
              <p className="text-sm text-neutral-500 dark:text-neutral-400">
                Generate grant-ready impact reports and insights from your volunteer data.
              </p>
            </div>
          </div>

          {/* ── Plan Gate wraps everything below ── */}
          <PlanGate feature="ai_reports" mode="blur">
            <div className="space-y-6">
              {/* ── Form Panel ── */}
              <Card className="p-6">
                <h2 className="text-sm font-bold text-neutral-700 dark:text-neutral-300 mb-4 uppercase tracking-wide flex items-center gap-2">
                  <Filter className="w-4 h-4" /> Report Parameters
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                  {/* Date From */}
                  <div>
                    <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" /> Start Date
                        <span className="text-red-500 ml-0.5">*</span>
                      </span>
                    </label>
                    <input
                      type="date"
                      value={form.date_from}
                      onChange={(e) => set('date_from')(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
                    />
                  </div>

                  {/* Date To */}
                  <div>
                    <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" /> End Date
                        <span className="text-red-500 ml-0.5">*</span>
                      </span>
                    </label>
                    <input
                      type="date"
                      value={form.date_to}
                      onChange={(e) => set('date_to')(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
                    />
                  </div>
                </div>

                {/* Program Filter */}
                <div className="mb-5">
                  <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
                    Program (optional)
                  </label>
                  <select
                    value={form.program_id}
                    onChange={(e) => set('program_id')(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
                  >
                    <option value="">— All programs —</option>
                    {programs.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Error */}
                {error && (
                  <div className="flex items-center gap-2 mb-4 p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg text-sm text-red-700 dark:text-red-400">
                    <AlertCircle className="w-4 h-4 flex-shrink-0" />
                    {error}
                  </div>
                )}

                <Button
                  onClick={handleGenerate}
                  disabled={loading || !form.date_from || !form.date_to}
                  className="gap-2"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Generating…
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      Generate Report
                    </>
                  )}
                </Button>
              </Card>

              {/* ── Loading State ── */}
              {loading && (
                <Card className="p-10 flex flex-col items-center justify-center gap-3 text-center">
                  <Loader2 className="w-10 h-10 text-violet-500 animate-spin" />
                  <p className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">
                    Analyzing your volunteer data…
                  </p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    This may take a few seconds.
                  </p>
                </Card>
              )}

              {/* ── Results Panel ── */}
              {!loading && report && (
                <div className="space-y-5" id="report-print-area">
                  {/* Title + Period */}
                  <Card className="p-6">
                    <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
                      <div>
                        <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">
                          {report.title}
                        </h2>
                        <span className="inline-flex items-center gap-1.5 mt-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-violet-100 dark:bg-violet-900/40 text-violet-700 dark:text-violet-300">
                          <CalendarDays className="w-3 h-3" />
                          {report.period}
                        </span>
                      </div>
                      <div className="flex gap-2 print:hidden">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={handleCopy}
                          className="gap-1.5"
                        >
                          {copied ? (
                            <>
                              <CheckCircle className="w-3.5 h-3.5 text-green-500" />
                              Copied!
                            </>
                          ) : (
                            <>
                              <Clipboard className="w-3.5 h-3.5" />
                              Copy Report
                            </>
                          )}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={handlePrint}
                          className="gap-1.5"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Print / Save PDF
                        </Button>
                      </div>
                    </div>

                    {/* Metrics Grid */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      <StatCard
                        icon={<Users className="w-4 h-4" />}
                        label="Total Volunteers"
                        value={report.metrics.total_volunteers.toLocaleString()}
                        color="border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-900/20 text-blue-900 dark:text-blue-100"
                      />
                      <StatCard
                        icon={<Clock className="w-4 h-4" />}
                        label="Total Hours"
                        value={report.metrics.total_hours.toLocaleString()}
                        color="border-green-200 dark:border-green-800 bg-green-50 dark:bg-green-900/20 text-green-900 dark:text-green-100"
                      />
                      <StatCard
                        icon={<CalendarDays className="w-4 h-4" />}
                        label="Total Events"
                        value={report.metrics.total_events.toLocaleString()}
                        color="border-orange-200 dark:border-orange-800 bg-orange-50 dark:bg-orange-900/20 text-orange-900 dark:text-orange-100"
                      />
                      <StatCard
                        icon={<UserPlus className="w-4 h-4" />}
                        label="New Volunteers"
                        value={report.metrics.new_volunteers.toLocaleString()}
                        color="border-purple-200 dark:border-purple-800 bg-purple-50 dark:bg-purple-900/20 text-purple-900 dark:text-purple-100"
                      />
                      <StatCard
                        icon={<TrendingUp className="w-4 h-4" />}
                        label="Retention Rate"
                        value={`${report.metrics.retention_rate}%`}
                        color="border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-900/20 text-teal-900 dark:text-teal-100"
                      />
                      <StatCard
                        icon={<Activity className="w-4 h-4" />}
                        label="Avg Hrs / Volunteer"
                        value={report.metrics.avg_hours_per_volunteer}
                        color="border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-900/20 text-rose-900 dark:text-rose-100"
                      />
                    </div>
                  </Card>

                  {/* Summary */}
                  <Card className="p-6">
                    <h3 className="text-sm font-bold text-neutral-700 dark:text-neutral-300 uppercase tracking-wide mb-3 flex items-center gap-2">
                      <BarChart2 className="w-4 h-4" /> Summary
                    </h3>
                    <p className="text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed whitespace-pre-wrap">
                      {report.summary}
                    </p>
                  </Card>

                  {/* Insights */}
                  {report.insights.length > 0 && (
                    <Card className="p-6">
                      <h3 className="text-sm font-bold text-neutral-700 dark:text-neutral-300 uppercase tracking-wide mb-3 flex items-center gap-2">
                        <Lightbulb className="w-4 h-4 text-yellow-500" /> Key Insights
                      </h3>
                      <ul className="space-y-2.5">
                        {report.insights.map((insight, i) => (
                          <li key={i} className="flex items-start gap-2.5 text-sm text-neutral-700 dark:text-neutral-300">
                            <Lightbulb className="w-4 h-4 text-yellow-400 flex-shrink-0 mt-0.5" />
                            <span>{insight}</span>
                          </li>
                        ))}
                      </ul>
                    </Card>
                  )}

                  {/* Recommendations */}
                  {report.recommendations.length > 0 && (
                    <Card className="p-6">
                      <h3 className="text-sm font-bold text-neutral-700 dark:text-neutral-300 uppercase tracking-wide mb-3 flex items-center gap-2">
                        <ArrowRight className="w-4 h-4 text-green-500" /> Recommendations
                      </h3>
                      <ul className="space-y-2.5">
                        {report.recommendations.map((rec, i) => (
                          <li key={i} className="flex items-start gap-2.5 text-sm text-neutral-700 dark:text-neutral-300">
                            <ArrowRight className="w-4 h-4 text-green-500 flex-shrink-0 mt-0.5" />
                            <span>{rec}</span>
                          </li>
                        ))}
                      </ul>
                    </Card>
                  )}
                </div>
              )}
            </div>
          </PlanGate>
        </div>
      </Layout>

      <style jsx global>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #report-print-area,
          #report-print-area * {
            visibility: visible;
          }
          #report-print-area {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
          }
          .print\\:hidden {
            display: none !important;
          }
        }
      `}</style>
    </>
  );
}
