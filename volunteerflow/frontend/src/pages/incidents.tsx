import { useState, useEffect, useCallback } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import Layout from '@/components/Layout';
import Card from '@/components/Card';
import Button from '@/components/Button';
import { api } from '@/lib/api';
import { PlanGate } from '@/components/PlanGate';
import { usePlan } from '@/context/usePlan';
import {
  AlertTriangle, Search, Filter, Plus, X, ChevronDown,
  User, Calendar, RefreshCw, ExternalLink, Lock,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type Severity = 'low' | 'medium' | 'high' | 'critical';
type Status = 'open' | 'investigating' | 'resolved' | 'closed';

interface Incident {
  id: string;
  volunteerId: string;
  volunteerName: string;
  incidentDate: string;
  title: string;
  description: string;
  severity: Severity;
  status: Status;
  createdAt: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const SEVERITY_STYLES: Record<Severity, string> = {
  low:      'bg-neutral-100 text-neutral-600 dark:bg-neutral-700 dark:text-neutral-400',
  medium:   'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400',
  high:     'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400',
  critical: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
};

const STATUS_STYLES: Record<Status, string> = {
  open:          'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
  investigating: 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400',
  resolved:      'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
  closed:        'bg-neutral-100 text-neutral-500 dark:bg-neutral-700 dark:text-neutral-400',
};

const inputClass = 'w-full px-3 py-2 text-sm border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none placeholder-neutral-400 dark:placeholder-neutral-500';

function fmtDate(d: string) {
  return new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function IncidentsPage() {
  const { can, planReady } = usePlan();
  const canUseIncidents = planReady && can('incidents');
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterSeverity, setFilterSeverity] = useState<Severity | ''>('');
  const [filterStatus, setFilterStatus] = useState<Status | ''>('');
  const [showFilters, setShowFilters] = useState(false);
  const [hipaaModeEnabled, setHipaaModeEnabled] = useState(false);

  // New incident form
  const [showForm, setShowForm] = useState(false);
  const [volunteerSearch, setVolunteerSearch] = useState('');
  const [volunteerResults, setVolunteerResults] = useState<{ id: string; name: string }[]>([]);
  const [selectedVolunteer, setSelectedVolunteer] = useState<{ id: string; name: string } | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formDate, setFormDate] = useState('');
  const [formSeverity, setFormSeverity] = useState<Severity>('low');
  const [formDescription, setFormDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(() => {
    if (!canUseIncidents) { setLoading(false); return; }
    setLoading(true);
    api.get<{ data: Incident[] }>('/incidents')
      .then(r => setIncidents((r as any).data ?? []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [canUseIncidents]);

  useEffect(() => {
    load();
    api.get<{ hipaaModeEnabled: boolean }>('/settings/features')
      .then(r => setHipaaModeEnabled((r as any).hipaaModeEnabled === true))
      .catch(() => {});
  }, [load]);

  // Volunteer search for the report form
  useEffect(() => {
    if (!volunteerSearch.trim()) { setVolunteerResults([]); return; }
    const t = setTimeout(() => {
      api.get<{ data: { id: string; firstName: string; lastName: string }[] }>(`/volunteers?q=${encodeURIComponent(volunteerSearch)}&limit=6`)
        .then(r => setVolunteerResults(((r as any).data ?? []).map((v: any) => ({ id: v.id, name: `${v.firstName} ${v.lastName}`.trim() }))))
        .catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [volunteerSearch]);

  const handleSubmit = async () => {
    if (!selectedVolunteer || !formTitle.trim() || !formDate) return;
    setSubmitting(true);
    try {
      const r = await api.post<{ data: Incident }>(`/volunteers/${selectedVolunteer.id}/incidents`, {
        title: formTitle.trim(),
        incidentDate: formDate,
        severity: formSeverity,
        description: formDescription.trim(),
      });
      setIncidents(prev => [(r as any).data, ...prev]);
      setShowForm(false);
      setSelectedVolunteer(null); setVolunteerSearch(''); setFormTitle(''); setFormDate(''); setFormSeverity('low'); setFormDescription('');
    } catch { /* ignore */ } finally { setSubmitting(false); }
  };

  const handleStatusChange = async (incident: Incident, status: Status) => {
    try {
      await api.patch(`/incidents/${incident.id}`, { status });
      setIncidents(prev => prev.map(i => i.id === incident.id ? { ...i, status } : i));
    } catch { /* ignore */ }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this incident record?')) return;
    try {
      await api.delete(`/incidents/${id}`);
      setIncidents(prev => prev.filter(i => i.id !== id));
    } catch { /* ignore */ }
  };

  const filtered = incidents.filter(i => {
    if (filterSeverity && i.severity !== filterSeverity) return false;
    if (filterStatus && i.status !== filterStatus) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return i.title.toLowerCase().includes(q) || i.volunteerName?.toLowerCase().includes(q) || i.description?.toLowerCase().includes(q);
    }
    return true;
  });

  const openCount = incidents.filter(i => i.status === 'open' || i.status === 'investigating').length;

  return (
    <Layout>
      <Head><title>Incidents — VolunteerFlow</title></Head>
      <PlanGate feature="incidents">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">

        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-100 dark:bg-red-900/30 flex items-center justify-center">
              <AlertTriangle className="w-5 h-5 text-red-600 dark:text-red-400" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">Incidents</h1>
              <p className="text-sm text-neutral-500 dark:text-neutral-400">
                {openCount > 0 ? `${openCount} open incident${openCount !== 1 ? 's' : ''} requiring attention` : 'Injury and safety incident log'}
              </p>
            </div>
          </div>
          <Button onClick={() => setShowForm(true)} className="flex items-center gap-2">
            <Plus className="w-4 h-4" /> Report Incident
          </Button>
        </div>

        {/* HIPAA banner */}
        {hipaaModeEnabled && (
          <div className="flex items-center gap-2 px-4 py-3 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 rounded-xl text-xs text-amber-700 dark:text-amber-400">
            <Lock className="w-4 h-4 flex-shrink-0" />
            HIPAA Mode is active — all incident data access is logged for compliance.
          </div>
        )}

        {/* Report form */}
        {showForm && (
          <Card className="p-6">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">Report New Incident</h2>
              <button onClick={() => setShowForm(false)} className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors">
                <X className="w-4 h-4 text-neutral-400" />
              </button>
            </div>
            <div className="space-y-4">
              {/* Volunteer picker */}
              <div className="relative">
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">Volunteer *</label>
                {selectedVolunteer ? (
                  <div className="flex items-center gap-2 px-3 py-2 border border-neutral-300 dark:border-neutral-600 rounded-lg bg-neutral-50 dark:bg-neutral-800">
                    <User className="w-4 h-4 text-neutral-400" />
                    <span className="text-sm text-neutral-900 dark:text-neutral-100 flex-1">{selectedVolunteer.name}</span>
                    <button onClick={() => setSelectedVolunteer(null)} className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <>
                    <input
                      className={inputClass}
                      placeholder="Search by volunteer name…"
                      value={volunteerSearch}
                      onChange={e => setVolunteerSearch(e.target.value)}
                    />
                    {volunteerResults.length > 0 && (
                      <div className="absolute z-10 w-full mt-1 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl shadow-lg overflow-hidden">
                        {volunteerResults.map(v => (
                          <button
                            key={v.id}
                            className="w-full flex items-center gap-2 px-3 py-2.5 text-sm text-left hover:bg-neutral-50 dark:hover:bg-neutral-700 transition-colors"
                            onClick={() => { setSelectedVolunteer(v); setVolunteerSearch(''); setVolunteerResults([]); }}
                          >
                            <User className="w-4 h-4 text-neutral-400 flex-shrink-0" />
                            {v.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">Title *</label>
                  <input className={inputClass} placeholder="Brief description" value={formTitle} onChange={e => setFormTitle(e.target.value)} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">Incident Date *</label>
                  <input type="date" className={inputClass} value={formDate} onChange={e => setFormDate(e.target.value)} />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">Severity</label>
                <select className={inputClass} value={formSeverity} onChange={e => setFormSeverity(e.target.value as Severity)}>
                  <option value="low">Low — minor, no treatment needed</option>
                  <option value="medium">Medium — first aid required</option>
                  <option value="high">High — medical attention required</option>
                  <option value="critical">Critical — emergency / hospitalisation</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">Description</label>
                <textarea
                  className={`${inputClass} resize-none`}
                  rows={4}
                  placeholder="Describe what happened, where, and any immediate action taken…"
                  value={formDescription}
                  onChange={e => setFormDescription(e.target.value)}
                />
              </div>

              <div className="flex gap-3 justify-end pt-1">
                <button onClick={() => setShowForm(false)} className="px-4 py-2 text-sm text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-lg transition-colors">
                  Cancel
                </button>
                <Button
                  disabled={submitting || !selectedVolunteer || !formTitle.trim() || !formDate}
                  onClick={handleSubmit}
                >
                  {submitting ? 'Saving…' : 'Save Incident'}
                </Button>
              </div>
            </div>
          </Card>
        )}

        {/* Search + filters */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
            <input
              className="w-full pl-9 pr-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 rounded-xl focus:ring-2 focus:ring-primary-500 outline-none"
              placeholder="Search incidents…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => setShowFilters(v => !v)}
              className={`flex items-center gap-2 px-3 py-2 text-sm rounded-xl border transition-colors ${showFilters ? 'bg-primary-50 dark:bg-primary-900/30 border-primary-300 dark:border-primary-700 text-primary-700 dark:text-primary-400' : 'bg-white dark:bg-neutral-800 border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-50 dark:hover:bg-neutral-700'}`}
            >
              <Filter className="w-4 h-4" />
              Filters
              {(filterSeverity || filterStatus) && (
                <span className="w-1.5 h-1.5 rounded-full bg-primary-500" />
              )}
            </button>
            <button onClick={load} className="flex items-center gap-2 px-3 py-2 text-sm rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-50 dark:hover:bg-neutral-700 transition-colors">
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {showFilters && (
          <div className="flex flex-wrap gap-3 p-4 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl border border-neutral-200 dark:border-neutral-700">
            <div className="flex items-center gap-2">
              <label className="text-xs font-medium text-neutral-500 dark:text-neutral-400 whitespace-nowrap">Severity</label>
              <select
                className="text-sm border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 rounded-lg px-2.5 py-1.5 outline-none focus:ring-2 focus:ring-primary-500"
                value={filterSeverity}
                onChange={e => setFilterSeverity(e.target.value as any)}
              >
                <option value="">All</option>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs font-medium text-neutral-500 dark:text-neutral-400 whitespace-nowrap">Status</label>
              <select
                className="text-sm border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 rounded-lg px-2.5 py-1.5 outline-none focus:ring-2 focus:ring-primary-500"
                value={filterStatus}
                onChange={e => setFilterStatus(e.target.value as any)}
              >
                <option value="">All</option>
                <option value="open">Open</option>
                <option value="investigating">Investigating</option>
                <option value="resolved">Resolved</option>
                <option value="closed">Closed</option>
              </select>
            </div>
            {(filterSeverity || filterStatus) && (
              <button onClick={() => { setFilterSeverity(''); setFilterStatus(''); }} className="text-xs text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 flex items-center gap-1">
                <X className="w-3 h-3" /> Clear
              </button>
            )}
          </div>
        )}

        {/* Stats bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {(['open', 'investigating', 'resolved', 'closed'] as Status[]).map(s => (
            <button
              key={s}
              onClick={() => setFilterStatus(filterStatus === s ? '' : s)}
              className={`p-3 rounded-xl border text-left transition-all ${filterStatus === s ? 'ring-2 ring-primary-400' : ''} ${s === 'open' ? 'bg-red-50 dark:bg-red-900/10 border-red-200 dark:border-red-800' : s === 'investigating' ? 'bg-orange-50 dark:bg-orange-900/10 border-orange-200 dark:border-orange-800' : s === 'resolved' ? 'bg-green-50 dark:bg-green-900/10 border-green-200 dark:border-green-800' : 'bg-neutral-50 dark:bg-neutral-800 border-neutral-200 dark:border-neutral-700'}`}
            >
              <p className="text-xl font-bold text-neutral-900 dark:text-neutral-100">{incidents.filter(i => i.status === s).length}</p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 capitalize mt-0.5">{s}</p>
            </button>
          ))}
        </div>

        {/* List */}
        <Card className="divide-y divide-neutral-100 dark:divide-neutral-700">
          {loading ? (
            <div className="flex justify-center py-16">
              <div className="w-6 h-6 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-neutral-400 dark:text-neutral-500">
              <AlertTriangle className="w-10 h-10 mb-3 opacity-30" />
              <p className="text-sm font-medium">No incidents found</p>
              <p className="text-xs mt-1">{incidents.length === 0 ? 'No incidents have been reported yet.' : 'Try adjusting your filters.'}</p>
            </div>
          ) : (
            filtered.map(incident => (
              <div key={incident.id} className="flex items-start gap-4 px-5 py-4 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors group">
                <AlertTriangle className={`w-4 h-4 mt-1 flex-shrink-0 ${incident.severity === 'critical' ? 'text-red-500' : incident.severity === 'high' ? 'text-orange-500' : incident.severity === 'medium' ? 'text-yellow-500' : 'text-neutral-400'}`} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center flex-wrap gap-2 mb-1">
                    <span className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{incident.title}</span>
                    <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full capitalize ${SEVERITY_STYLES[incident.severity]}`}>{incident.severity}</span>
                    <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full capitalize ${STATUS_STYLES[incident.status]}`}>{incident.status}</span>
                  </div>
                  {incident.description && (
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-1.5 line-clamp-2">{incident.description}</p>
                  )}
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-neutral-400">
                    <span className="flex items-center gap-1">
                      <User className="w-3 h-3" />
                      <Link href={`/volunteers/${incident.volunteerId}`} className="hover:text-primary-500 transition-colors">
                        {incident.volunteerName}
                      </Link>
                    </span>
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      {fmtDate(incident.incidentDate)}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                  {/* Status changer */}
                  <div className="relative group/status">
                    <button className="flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors text-neutral-600 dark:text-neutral-400">
                      Status <ChevronDown className="w-3 h-3" />
                    </button>
                    <div className="absolute right-0 top-full mt-1 z-10 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl shadow-lg overflow-hidden hidden group-hover/status:block w-36">
                      {(['open', 'investigating', 'resolved', 'closed'] as Status[]).map(s => (
                        <button
                          key={s}
                          onClick={() => handleStatusChange(incident, s)}
                          className={`w-full text-left px-3 py-2 text-xs capitalize hover:bg-neutral-50 dark:hover:bg-neutral-700 transition-colors ${incident.status === s ? 'font-semibold text-primary-600 dark:text-primary-400' : 'text-neutral-700 dark:text-neutral-300'}`}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                  <Link
                    href={`/volunteers/${incident.volunteerId}`}
                    className="p-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors text-neutral-400"
                    title="View volunteer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </Link>
                  <button
                    onClick={() => handleDelete(incident.id)}
                    className="p-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-red-50 dark:hover:bg-red-900/20 hover:border-red-200 dark:hover:border-red-700 hover:text-red-500 dark:hover:text-red-400 transition-colors text-neutral-400"
                    title="Delete"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </Card>
      </div>
      </PlanGate>
    </Layout>
  );
}
