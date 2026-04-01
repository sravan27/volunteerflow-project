import { useState, useEffect } from 'react';
import Head from 'next/head';
import Layout from '@/components/Layout';
import Card from '@/components/Card';
import Button from '@/components/Button';
import { api } from '@/lib/api';
import { PlanGate } from '@/components/PlanGate';
import {
  Layers,
  Plus,
  Pencil,
  Trash2,
  Check,
  X,
  Clock,
  Users,
  Calendar,
  Search,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Program {
  id: string;
  name: string;
  description: string;
  color: string;
  icon: string;
  manager_user_id: string | null;
  manager_name?: string | null;
  is_active: boolean;
  total_hours?: number;
  volunteer_count?: number;
  event_count?: number;
  created_at: string;
}

interface TeamMember { id: string; first_name: string; last_name: string; email: string; }

// ─── Color + icon palettes ────────────────────────────────────────────────────

const COLORS = [
  '#6366f1', '#0ea5e9', '#10b981', '#f59e0b',
  '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6',
  '#f97316', '#84cc16',
];

const ICONS = ['📁', '🌍', '🏥', '🎓', '🌿', '🐾', '🏗️', '🤝', '⚡', '🎯'];

// ─── Program Form Modal ───────────────────────────────────────────────────────

interface ModalProps {
  prog?: Program;
  team: TeamMember[];
  onSave: (data: Partial<Program>) => Promise<void>;
  onClose: () => void;
}

function ProgramModal({ prog, team, onSave, onClose }: ModalProps) {
  const isEdit = !!prog;
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name:            prog?.name ?? '',
    description:     prog?.description ?? '',
    color:           prog?.color ?? '#6366f1',
    icon:            prog?.icon ?? '📁',
    manager_user_id: prog?.manager_user_id ?? '',
    is_active:       prog?.is_active ?? true,
  });

  const set = (k: string) => (v: unknown) => setForm((f) => ({ ...f, [k]: v }));

  const handleSave = async () => {
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      await onSave({
        id:              prog?.id,
        name:            form.name.trim(),
        description:     form.description.trim(),
        color:           form.color,
        icon:            form.icon,
        manager_user_id: form.manager_user_id || null,
        is_active:       form.is_active,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-200 dark:border-neutral-700">
          <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
            {isEdit ? 'Edit Program' : 'New Program'}
          </h2>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4 overflow-y-auto max-h-[70vh]">
          {/* Preview */}
          <div className="flex items-center gap-3 p-3 bg-neutral-50 dark:bg-neutral-800 rounded-xl">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center text-xl flex-shrink-0" style={{ backgroundColor: form.color + '20' }}>
              {form.icon}
            </div>
            <div>
              <p className="text-sm font-bold text-neutral-900 dark:text-neutral-100">{form.name || 'Program name'}</p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">{form.description || 'No description'}</p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">Program Name <span className="text-danger-500">*</span></label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => set('name')(e.target.value)}
              placeholder="e.g. Environmental Education"
              className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">Description</label>
            <textarea
              value={form.description}
              onChange={(e) => set('description')(e.target.value)}
              rows={2}
              placeholder="Brief description of this program's focus..."
              className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-2">Color</label>
              <div className="flex flex-wrap gap-2">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    onClick={() => set('color')(c)}
                    className={`w-7 h-7 rounded-lg transition-transform ${form.color === c ? 'scale-110 ring-2 ring-offset-1 ring-neutral-400' : 'hover:scale-105'}`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-2">Icon</label>
              <div className="flex flex-wrap gap-2">
                {ICONS.map((ic) => (
                  <button
                    key={ic}
                    onClick={() => set('icon')(ic)}
                    className={`w-8 h-8 rounded-lg text-lg flex items-center justify-center transition-colors ${form.icon === ic ? 'bg-neutral-200 dark:bg-neutral-600' : 'hover:bg-neutral-100 dark:hover:bg-neutral-700'}`}
                  >
                    {ic}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">Program Manager (optional)</label>
            <select
              value={form.manager_user_id}
              onChange={(e) => set('manager_user_id')(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
            >
              <option value="">— No manager —</option>
              {team.map((m) => (
                <option key={m.id} value={m.id}>{m.first_name} {m.last_name} ({m.email})</option>
              ))}
            </select>
            <p className="text-[11px] text-neutral-400 mt-1">Managers can only see data for their assigned program.</p>
          </div>

          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">Active</p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">Inactive programs are hidden from event and hours forms.</p>
            </div>
            <button
              onClick={() => set('is_active')(!form.is_active)}
              className={`relative w-10 h-5 rounded-full transition-colors flex-shrink-0 ${form.is_active ? 'bg-primary-500' : 'bg-neutral-300 dark:bg-neutral-600'}`}
            >
              <span className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${form.is_active ? 'translate-x-5' : ''}`} />
            </button>
          </div>
        </div>

        <div className="flex gap-3 px-6 pb-6">
          <Button variant="secondary" onClick={onClose} className="flex-1">Cancel</Button>
          <Button onClick={handleSave} disabled={!form.name.trim() || saving} className="flex-1 flex items-center justify-center gap-2">
            <Check className="w-4 h-4" />{saving ? 'Saving…' : (isEdit ? 'Save changes' : 'Create program')}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function ProgramsPage() {
  const [programs, setPrograms] = useState<Program[]>([]);
  const [team, setTeam]         = useState<TeamMember[]>([]);
  const [loading, setLoading]   = useState(true);
  const [search, setSearch]     = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editProg, setEditProg]   = useState<Program | undefined>();
  const [toast, setToast]         = useState('');

  const showToast = (msg: string) => { setToast(msg); setTimeout(() => setToast(''), 3000); };

  const load = async () => {
    try {
      const data = await api.get<{ data: Program[] }>('/programs');
      setPrograms((data as any).data ?? []);
    } catch { /* silent */ }
  };

  useEffect(() => {
    Promise.all([
      load(),
      api.get<{ data: TeamMember[] }>('/team').then((r) => setTeam((r as any).data ?? [])),
    ]).finally(() => setLoading(false));
  }, []);

  const handleSave = async (payload: Partial<Program>) => {
    try {
      if (payload.id) {
        await api.put(`/programs/${payload.id}`, payload);
        showToast('Program updated');
      } else {
        await api.post('/programs', payload);
        showToast('Program created');
      }
      await load();
      setShowModal(false);
      setEditProg(undefined);
    } catch (err: any) {
      showToast(err?.message ?? 'Failed to save');
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this program? This will not delete associated events or hours.')) return;
    try {
      await api.delete(`/programs/${id}`);
      setPrograms((p) => p.filter((x) => x.id !== id));
      showToast('Program deleted');
    } catch { showToast('Failed to delete'); }
  };

  const filtered = programs.filter((p) =>
    !search || p.name.toLowerCase().includes(search.toLowerCase()) || p.description.toLowerCase().includes(search.toLowerCase())
  );

  const totalHours    = programs.reduce((s, p) => s + Number(p.total_hours ?? 0), 0);
  const activeCount   = programs.filter((p) => p.is_active).length;

  return (
    <Layout>
      <Head><title>Programs — VolunteerFlow</title></Head>
      <PlanGate feature="programs">
      <div className="p-6 max-w-7xl mx-auto">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 mb-6 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">Programs</h1>
            <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
              Departments or focus areas that events and volunteer hours roll up under.
            </p>
          </div>
          <Button onClick={() => { setEditProg(undefined); setShowModal(true); }} className="flex items-center gap-2">
            <Plus className="w-4 h-4" /> New Program
          </Button>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          {[
            { label: 'Total programs',  value: programs.length,       icon: Layers,   color: 'text-primary-600 dark:text-primary-400',  bg: 'bg-primary-50 dark:bg-primary-900/20'  },
            { label: 'Active programs', value: activeCount,           icon: Check,    color: 'text-success-600 dark:text-success-400',  bg: 'bg-success-50 dark:bg-success-900/20'  },
            { label: 'Total hours',     value: totalHours.toFixed(1), icon: Clock,    color: 'text-warning-600 dark:text-warning-400',  bg: 'bg-warning-50 dark:bg-warning-900/20'  },
            { label: 'With managers',   value: programs.filter(p => p.manager_user_id).length, icon: Users, color: 'text-indigo-600 dark:text-indigo-400', bg: 'bg-indigo-50 dark:bg-indigo-900/20' },
          ].map((stat) => {
            const Icon = stat.icon;
            return (
              <Card key={stat.label} className="flex items-center gap-4">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${stat.bg}`}>
                  <Icon className={`w-5 h-5 ${stat.color}`} />
                </div>
                <div>
                  <p className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">{stat.value}</p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">{stat.label}</p>
                </div>
              </Card>
            );
          })}
        </div>

        {/* Search */}
        <div className="relative mb-4 max-w-sm">
          <Search className="absolute left-3 top-2.5 w-4 h-4 text-neutral-400" />
          <input
            type="text"
            placeholder="Search programs…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
          />
        </div>

        {/* Program grid */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-44 rounded-2xl bg-neutral-100 dark:bg-neutral-800 animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <div className="w-16 h-16 rounded-2xl bg-primary-50 dark:bg-primary-900/20 flex items-center justify-center mb-4">
              <Layers className="w-8 h-8 text-primary-400" />
            </div>
            <p className="text-lg font-bold text-neutral-900 dark:text-neutral-100 mb-2">
              {search ? 'No programs match your search' : 'No programs yet'}
            </p>
            <p className="text-sm text-neutral-500 dark:text-neutral-400 max-w-sm mb-6">
              Programs let you organize events and hours into named departments. Assign a program manager to scope their data access.
            </p>
            {!search && (
              <Button onClick={() => { setEditProg(undefined); setShowModal(true); }} className="flex items-center gap-2">
                <Plus className="w-4 h-4" /> Create your first program
              </Button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map((prog) => (
              <Card key={prog.id} className="group relative flex flex-col gap-3 hover:shadow-md transition-shadow">
                {/* Color bar */}
                <div className="absolute top-0 left-0 right-0 h-1 rounded-t-2xl" style={{ backgroundColor: prog.color }} />

                <div className="flex items-start justify-between mt-1">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl flex items-center justify-center text-xl flex-shrink-0" style={{ backgroundColor: prog.color + '20' }}>
                      {prog.icon}
                    </div>
                    <div>
                      <p className="text-sm font-bold text-neutral-900 dark:text-neutral-100">{prog.name}</p>
                      {!prog.is_active && (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-neutral-100 dark:bg-neutral-700 text-neutral-500 dark:text-neutral-400">
                          Inactive
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      onClick={() => { setEditProg(prog); setShowModal(true); }}
                      className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-400 transition-colors"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDelete(prog.id)}
                      className="p-1.5 rounded-lg hover:bg-danger-50 dark:hover:bg-danger-900/20 text-neutral-400 hover:text-danger-500 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {prog.description && (
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 line-clamp-2">{prog.description}</p>
                )}

                <div className="flex items-center gap-4 pt-1 border-t border-neutral-100 dark:border-neutral-800">
                  <div className="flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                    <Clock className="w-3.5 h-3.5" />
                    <span>{Number(prog.total_hours ?? 0).toFixed(1)}h</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                    <Users className="w-3.5 h-3.5" />
                    <span>{prog.volunteer_count ?? 0} volunteers</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>{prog.event_count ?? 0} events</span>
                  </div>
                </div>

                {prog.manager_name && (
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Manager: <span className="font-semibold text-neutral-700 dark:text-neutral-300">{prog.manager_name}</span>
                  </p>
                )}
              </Card>
            ))}
          </div>
        )}
      </div>

      {showModal && (
        <ProgramModal
          prog={editProg}
          team={team}
          onSave={handleSave}
          onClose={() => { setShowModal(false); setEditProg(undefined); }}
        />
      )}

      {toast && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2 px-4 py-3 bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 text-sm font-semibold rounded-xl shadow-2xl">
          <Check className="w-4 h-4 text-success-400 dark:text-success-600" />
          {toast}
        </div>
      )}
      </PlanGate>
    </Layout>
  );
}
