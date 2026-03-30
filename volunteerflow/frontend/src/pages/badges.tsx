import { useState, useMemo, useEffect } from 'react';
import Head from 'next/head';
import Layout from '@/components/Layout';
import { PlanGate } from '@/components/PlanGate';
import Card from '@/components/Card';
import Button from '@/components/Button';
import { api } from '@/lib/api';
import {
  Award,
  Plus,
  Trash2,
  Edit2,
  X,
  Check,
  Search,
  Users,
  Star,
  RefreshCw,
  AlertCircle,
  Crown,
  CheckCircle2,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface BadgeType {
  id: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  criteria: string;
  issuedCount: number;
  createdAt: string;
}

interface IssuedBadge {
  id: string;
  badgeTypeId: string;
  typeName: string;
  typeIcon: string;
  typeColor: string;
  volunteerId: string;
  volunteerName: string;
  volunteerAvatar?: string;
  issuedBy: string;
  note: string;
  expiresAt?: string;
  issuedAt: string;
}

interface VolunteerOption {
  id: string;
  name: string;
  avatar?: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const BADGE_ICONS = ['🏅', '⭐', '🎖️', '🏆', '🌟', '🎗️', '🦺', '🐾', '🌱', '🤝', '🚀', '💪', '🎓', '🔑', '🛡️', '❤️'];
const BADGE_COLORS = [
  { name: 'Gold',   value: '#f59e0b' },
  { name: 'Silver', value: '#94a3b8' },
  { name: 'Bronze', value: '#b45309' },
  { name: 'Blue',   value: '#3b82f6' },
  { name: 'Green',  value: '#10b981' },
  { name: 'Purple', value: '#8b5cf6' },
  { name: 'Red',    value: '#ef4444' },
  { name: 'Teal',   value: '#14b8a6' },
];

// ─── Badge Type Modal ─────────────────────────────────────────────────────────

function BadgeTypeModal({
  initial,
  onSave,
  onClose,
  saving,
}: {
  initial?: BadgeType;
  onSave: (bt: Omit<BadgeType, 'issuedCount' | 'createdAt'>) => Promise<void>;
  onClose: () => void;
  saving: boolean;
}) {
  const blank = { id: '', name: '', description: '', icon: '🏅', color: '#f59e0b', criteria: '' };
  const [form, setForm] = useState(initial ? {
    id: initial.id, name: initial.name, description: initial.description,
    icon: initial.icon, color: initial.color, criteria: initial.criteria,
  } : blank);
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="w-full max-w-md bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-200 dark:border-neutral-700">
          <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">{initial ? 'Edit Badge' : 'New Badge Type'}</h2>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500"><X className="w-4 h-4" /></button>
        </div>
        <div className="p-6 space-y-4">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl flex items-center justify-center text-3xl flex-shrink-0" style={{ background: `${form.color}20`, border: `2px solid ${form.color}40` }}>
              {form.icon}
            </div>
            <div className="flex-1">
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">Badge name</label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => set('name')(e.target.value)}
                placeholder="e.g. 100 Hours Club"
                className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-2">Icon</label>
            <div className="flex flex-wrap gap-2">
              {BADGE_ICONS.map((ic) => (
                <button
                  key={ic}
                  type="button"
                  onClick={() => set('icon')(ic)}
                  className={`w-9 h-9 rounded-lg text-lg flex items-center justify-center transition-all ${form.icon === ic ? 'bg-primary-100 dark:bg-primary-900/40 ring-2 ring-primary-500 scale-110' : 'bg-neutral-100 dark:bg-neutral-800 hover:scale-105'}`}
                >
                  {ic}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-2">Color</label>
            <div className="flex gap-2 flex-wrap">
              {BADGE_COLORS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  onClick={() => set('color')(c.value)}
                  className="w-7 h-7 rounded-full flex items-center justify-center transition-transform hover:scale-110"
                  style={{ background: c.value }}
                  title={c.name}
                >
                  {form.color === c.value && <Check className="w-3.5 h-3.5 text-white" />}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">Description</label>
            <input
              type="text"
              value={form.description}
              onChange={(e) => set('description')(e.target.value)}
              placeholder="What this badge represents"
              className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">Earning criteria</label>
            <textarea
              value={form.criteria}
              onChange={(e) => set('criteria')(e.target.value)}
              rows={2}
              placeholder="How volunteers earn this badge"
              className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none"
            />
          </div>
        </div>
        <div className="flex gap-3 px-6 pb-6">
          <Button variant="secondary" onClick={onClose} className="flex-1">Cancel</Button>
          <Button
            onClick={() => form.name.trim() && onSave(form)}
            disabled={!form.name.trim() || saving}
            className="flex-1 flex items-center justify-center gap-2"
          >
            {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : null}
            {initial ? 'Save changes' : 'Create badge'}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ─── Issue Badge Modal ────────────────────────────────────────────────────────

function IssueModal({
  badgeTypes,
  volunteers,
  onIssue,
  onClose,
  issuing,
  issueError,
}: {
  badgeTypes: BadgeType[];
  volunteers: VolunteerOption[];
  onIssue: (badgeTypeId: string, volunteerId: string, note: string, expiresAt: string) => Promise<void>;
  onClose: () => void;
  issuing: boolean;
  issueError: string;
}) {
  const [badgeTypeId, setBadgeTypeId] = useState(badgeTypes[0]?.id ?? '');
  const [volunteerId, setVolunteerId] = useState('');
  const [note, setNote] = useState('');
  const [expiresAt, setExpiresAt] = useState('');

  const valid = badgeTypeId && volunteerId;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="w-full max-w-md bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-200 dark:border-neutral-700">
          <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">Issue Badge</h2>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500"><X className="w-4 h-4" /></button>
        </div>
        <div className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">Badge</label>
            <select
              value={badgeTypeId}
              onChange={(e) => setBadgeTypeId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
            >
              {badgeTypes.map((bt) => (
                <option key={bt.id} value={bt.id}>{bt.icon} {bt.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">Volunteer</label>
            <select
              value={volunteerId}
              onChange={(e) => setVolunteerId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
            >
              <option value="">— Select volunteer —</option>
              {volunteers.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">Note (optional)</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Reason for issuing this badge"
              className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">Expiry date (optional)</label>
            <input
              type="date"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
          </div>
          {issueError && (
            <p className="flex items-center gap-1.5 text-sm text-danger-600 dark:text-danger-400">
              <AlertCircle className="w-4 h-4 flex-shrink-0" /> {issueError}
            </p>
          )}
        </div>
        <div className="flex gap-3 px-6 pb-6">
          <Button variant="secondary" onClick={onClose} className="flex-1">Cancel</Button>
          <Button
            onClick={() => valid && onIssue(badgeTypeId, volunteerId, note, expiresAt)}
            disabled={!valid || issuing}
            className="flex-1 flex items-center justify-center gap-2"
          >
            {issuing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Award className="w-4 h-4" />}
            Issue badge
          </Button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

type PageTab = 'issued' | 'types' | 'milestones';

// ─── Milestones Tab ────────────────────────────────────────────────────────────

interface MilestoneDef {
  type: string;
  value: number;
  name: string;
  icon: string;
  color: string;
  description: string;
  enabled: boolean;
}

const MILESTONE_GROUPS = [
  { key: 'hours',       label: 'Hours Volunteered', emoji: '⏱️' },
  { key: 'events',      label: 'Events Attended',   emoji: '🎯' },
  { key: 'anniversary', label: 'Anniversaries',     emoji: '🎂' },
];

function MilestonesTab() {
  const [defs, setDefs] = useState<MilestoneDef[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [recalculating, setRecalculating] = useState(false);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);

  const showToast = (msg: string, ok = true) => {
    setToast({ msg, ok });
    setTimeout(() => setToast(null), 4000);
  };

  useEffect(() => {
    api.get<MilestoneDef[]>('/milestones/defs')
      .then(res => setDefs(Array.isArray(res) ? res : []))
      .catch(() => showToast('Failed to load milestone settings', false))
      .finally(() => setLoading(false));
  }, []);

  const toggle = (type: string, value: number) => {
    setDefs(prev => prev.map(d =>
      d.type === type && d.value === value ? { ...d, enabled: !d.enabled } : d
    ));
  };

  const save = async () => {
    setSaving(true);
    try {
      await api.put('/milestones/defs', { defs: defs.map(d => ({ type: d.type, value: d.value, enabled: d.enabled })) });
      showToast('Saved! Retroactive check running in the background.');
    } catch {
      showToast('Failed to save milestone settings', false);
    } finally {
      setSaving(false);
    }
  };

  const recalculate = async () => {
    setRecalculating(true);
    try {
      const res = await api.post<{ queued: number }>('/milestones/recalculate', {});
      showToast(`Recalculating for ${(res as any).queued ?? 0} volunteer(s) in the background.`);
    } catch {
      showToast('Recalculation failed', false);
    } finally {
      setRecalculating(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="w-8 h-8 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between mb-2">
        <p className="text-sm text-neutral-500 dark:text-neutral-400">
          Toggle which milestones volunteers can earn. Saving runs a retroactive check for all volunteers.
        </p>
        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            onClick={recalculate}
            disabled={recalculating}
            className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-neutral-600 dark:text-neutral-400 border border-neutral-300 dark:border-neutral-600 rounded-lg hover:bg-neutral-50 dark:hover:bg-neutral-800 disabled:opacity-50 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${recalculating ? 'animate-spin' : ''}`} />
            {recalculating ? 'Running…' : 'Recalculate All'}
          </button>
          <Button onClick={save} disabled={saving}>
            {saving ? 'Saving…' : 'Save Changes'}
          </Button>
        </div>
      </div>

      {MILESTONE_GROUPS.map(group => {
        const groupDefs = defs.filter(d => d.type === group.key);
        return (
          <Card key={group.key} className="p-5">
            <div className="flex items-center gap-2 mb-4">
              <span className="text-lg">{group.emoji}</span>
              <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{group.label}</h3>
            </div>
            <div className="space-y-2">
              {groupDefs.map(def => (
                <div
                  key={`${def.type}:${def.value}`}
                  className="flex items-center justify-between p-3 rounded-xl border border-neutral-100 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/50"
                >
                  <div className="flex items-center gap-3">
                    <div
                      className="w-9 h-9 rounded-lg flex items-center justify-center text-lg flex-shrink-0"
                      style={{ backgroundColor: def.color + '22', border: `2px solid ${def.color}44` }}
                    >
                      {def.icon}
                    </div>
                    <div>
                      <p className={`text-sm font-medium ${def.enabled ? 'text-neutral-900 dark:text-neutral-100' : 'text-neutral-400 dark:text-neutral-600 line-through'}`}>
                        {def.name}
                      </p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">{def.description}</p>
                    </div>
                  </div>
                  <button
                    onClick={() => toggle(def.type, def.value)}
                    className={`relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none ${
                      def.enabled ? 'bg-primary-600' : 'bg-neutral-200 dark:bg-neutral-700'
                    }`}
                    role="switch"
                    aria-checked={def.enabled}
                  >
                    <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${def.enabled ? 'translate-x-4' : 'translate-x-0'}`} />
                  </button>
                </div>
              ))}
            </div>
          </Card>
        );
      })}

      {toast && (
        <div className={`fixed bottom-6 right-6 z-50 flex items-center gap-2 px-4 py-3 rounded-xl shadow-lg text-sm font-medium text-white ${toast.ok ? 'bg-success-600' : 'bg-danger-600'}`}>
          {toast.ok ? <CheckCircle2 className="w-4 h-4 flex-shrink-0" /> : <AlertCircle className="w-4 h-4 flex-shrink-0" />}
          {toast.msg}
        </div>
      )}
    </div>
  );
}

export default function BadgesPage() {
  const [badgeTypes, setBadgeTypes] = useState<BadgeType[]>([]);
  const [issued, setIssued] = useState<IssuedBadge[]>([]);
  const [volunteers, setVolunteers] = useState<VolunteerOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<PageTab>('issued');
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('');

  const [showBadgeModal, setShowBadgeModal] = useState(false);
  const [editBadge, setEditBadge] = useState<BadgeType | undefined>();
  const [badgeSaving, setBadgeSaving] = useState(false);

  const [showIssueModal, setShowIssueModal] = useState(false);
  const [issuing, setIssuing] = useState(false);
  const [issueError, setIssueError] = useState('');

  const [toast, setToast] = useState('');
  const showToast = (msg: string) => { setToast(msg); setTimeout(() => setToast(''), 3000); };

  useEffect(() => {
    Promise.all([
      api.get<{ data: BadgeType[] }>('/badges/types'),
      api.get<{ data: IssuedBadge[] }>('/badges/issued'),
      api.get<{ data: { id: string; name: string; avatar?: string }[] }>('/volunteers?limit=500'),
    ])
      .then(([typesRes, issuedRes, volsRes]) => {
        setBadgeTypes((typesRes as any).data ?? []);
        setIssued((issuedRes as any).data ?? []);
        const vols = (volsRes as any).data ?? volsRes ?? [];
        setVolunteers(Array.isArray(vols) ? vols.map((v: any) => ({ id: v.id, name: v.name, avatar: v.avatar })) : []);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const filteredIssued = useMemo(() => {
    return issued.filter((b) => {
      if (filterType && b.badgeTypeId !== filterType) return false;
      if (search && !b.volunteerName.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
  }, [issued, search, filterType]);

  const saveBadgeType = async (form: Omit<BadgeType, 'issuedCount' | 'createdAt'>) => {
    setBadgeSaving(true);
    try {
      if (editBadge) {
        const updated = await api.put<{ data: BadgeType }>(`/badges/types/${form.id}`, form);
        setBadgeTypes((p) => p.map((x) => x.id === form.id ? { ...x, ...((updated as any).data ?? form) } : x));
        showToast('Badge updated');
      } else {
        const created = await api.post<{ data: BadgeType }>('/badges/types', form);
        setBadgeTypes((p) => [...p, { ...((created as any).data), issuedCount: 0 }]);
        showToast('Badge type created');
      }
      setShowBadgeModal(false);
      setEditBadge(undefined);
    } catch (err: unknown) {
      showToast((err as { message?: string })?.message || 'Failed to save badge type');
    } finally {
      setBadgeSaving(false);
    }
  };

  const deleteBadgeType = async (id: string) => {
    setBadgeTypes((p) => p.filter((bt) => bt.id !== id));
    setIssued((p) => p.filter((ib) => ib.badgeTypeId !== id));
    try {
      await api.delete(`/badges/types/${id}`);
      showToast('Badge type deleted');
    } catch {
      // Restore on error — refetch
      const res = await api.get<{ data: BadgeType[] }>('/badges/types').catch(() => null);
      if (res) setBadgeTypes((res as any).data ?? []);
    }
  };

  const issueNew = async (badgeTypeId: string, volunteerId: string, note: string, expiresAt: string) => {
    setIssueError('');
    setIssuing(true);
    try {
      const res = await api.post<{ data: IssuedBadge }>('/badges/issue', { badgeTypeId, volunteerId, note, expiresAt: expiresAt || undefined });
      const newBadge = (res as any).data;
      setIssued((p) => [newBadge, ...p]);
      setBadgeTypes((p) => p.map((bt) => bt.id === badgeTypeId ? { ...bt, issuedCount: bt.issuedCount + 1 } : bt));
      setShowIssueModal(false);
      showToast('Badge issued successfully');
    } catch (err: unknown) {
      setIssueError((err as { message?: string })?.message || 'Failed to issue badge');
    } finally {
      setIssuing(false);
    }
  };

  const revoke = async (id: string) => {
    const badge = issued.find((b) => b.id === id);
    setIssued((p) => p.filter((b) => b.id !== id));
    if (badge) {
      setBadgeTypes((p) => p.map((bt) => bt.id === badge.badgeTypeId ? { ...bt, issuedCount: Math.max(0, bt.issuedCount - 1) } : bt));
    }
    try {
      await api.delete(`/badges/issued/${id}`);
      showToast('Badge revoked');
    } catch {
      // Restore on error
      const [typesRes, issuedRes] = await Promise.all([
        api.get<{ data: BadgeType[] }>('/badges/types').catch(() => null),
        api.get<{ data: IssuedBadge[] }>('/badges/issued').catch(() => null),
      ]);
      if (typesRes) setBadgeTypes((typesRes as any).data ?? []);
      if (issuedRes) setIssued((issuedRes as any).data ?? []);
    }
  };

  return (
    <Layout>
      <Head><title>Badges — VolunteerFlow</title></Head>
      <PlanGate feature="credentials_badges">
      <div className="p-6 max-w-7xl mx-auto">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 mb-6 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">Credentials & Badges</h1>
            <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
              Define badge types and issue digital credentials to recognize volunteer achievements.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {tab === 'issued' && (
              <Button onClick={() => { setIssueError(''); setShowIssueModal(true); }} disabled={badgeTypes.length === 0} className="flex items-center gap-2">
                <Award className="w-4 h-4" /> Issue badge
              </Button>
            )}
            {tab === 'types' && (
              <Button onClick={() => { setEditBadge(undefined); setShowBadgeModal(true); }} className="flex items-center gap-2">
                <Plus className="w-4 h-4" /> New badge type
              </Button>
            )}
            {tab === 'milestones' && (
              <div className="flex items-center gap-1.5 text-xs text-neutral-400 dark:text-neutral-500">
                <Crown className="w-3.5 h-3.5" />
                Auto-awarded when earned
              </div>
            )}
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 mb-6 bg-neutral-100 dark:bg-neutral-800 p-1 rounded-xl w-fit">
          {([{ id: 'issued', label: `Issued (${issued.length})` }, { id: 'types', label: `Badge Types (${badgeTypes.length})` }, { id: 'milestones', label: 'Milestones' }] as const).map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
                tab === t.id
                  ? 'bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 shadow-sm'
                  : 'text-neutral-500 dark:text-neutral-400'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="w-8 h-8 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : (
          <>
            {/* Issued Badges */}
            {tab === 'issued' && (
              <div>
                <div className="flex flex-wrap gap-2 mb-4">
                  <div className="relative flex-1 min-w-[180px]">
                    <Search className="absolute left-3 top-2.5 w-4 h-4 text-neutral-400" />
                    <input
                      type="text"
                      placeholder="Search volunteers…"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
                    />
                  </div>
                  <select
                    value={filterType}
                    onChange={(e) => setFilterType(e.target.value)}
                    className="px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
                  >
                    <option value="">All badge types</option>
                    {badgeTypes.map((bt) => <option key={bt.id} value={bt.id}>{bt.icon} {bt.name}</option>)}
                  </select>
                </div>

                {filteredIssued.length === 0 ? (
                  <div className="text-center py-16 text-neutral-400 dark:text-neutral-500">
                    <Award className="w-10 h-10 mx-auto mb-3 opacity-30" />
                    <p className="text-sm">No badges issued yet. Start recognizing your volunteers!</p>
                    {badgeTypes.length === 0 && (
                      <p className="text-xs mt-2">Create a badge type first in the <button onClick={() => setTab('types')} className="underline">Badge Types</button> tab.</p>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {filteredIssued.map((ib) => (
                      <Card key={ib.id} className="relative group">
                        <button
                          onClick={() => revoke(ib.id)}
                          className="absolute top-3 right-3 p-1.5 rounded-lg opacity-0 group-hover:opacity-100 hover:bg-danger-50 dark:hover:bg-danger-900/20 text-neutral-400 hover:text-danger-500 transition-all"
                          title="Revoke badge"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                        <div className="flex items-start gap-3">
                          <div className="w-12 h-12 rounded-2xl flex items-center justify-center text-2xl flex-shrink-0" style={{ background: `${ib.typeColor}20`, border: `2px solid ${ib.typeColor}40` }}>
                            {ib.typeIcon}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-bold text-neutral-900 dark:text-neutral-100">{ib.typeName}</p>
                            <div className="flex items-center gap-2 mt-1">
                              {ib.volunteerAvatar ? (
                                <img src={ib.volunteerAvatar} alt={ib.volunteerName} className="w-5 h-5 rounded-full object-cover" />
                              ) : (
                                <div className="w-5 h-5 rounded-full bg-primary-100 dark:bg-primary-900/40 flex items-center justify-center text-[9px] font-bold text-primary-700 dark:text-primary-400">
                                  {ib.volunteerName[0]}
                                </div>
                              )}
                              <p className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">{ib.volunteerName}</p>
                            </div>
                            <p className="text-[11px] text-neutral-400 dark:text-neutral-500 mt-1">
                              Issued {new Date(ib.issuedAt).toLocaleDateString()} by {ib.issuedBy}
                            </p>
                            {ib.note && <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-1 italic">{ib.note}</p>}
                            {ib.expiresAt && (
                              <p className="text-[11px] text-warning-600 dark:text-warning-400 mt-1">Expires {ib.expiresAt}</p>
                            )}
                          </div>
                        </div>
                      </Card>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Badge Types */}
            {tab === 'types' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {badgeTypes.length === 0 ? (
                  <div className="col-span-3 text-center py-16 text-neutral-400 dark:text-neutral-500">
                    <Star className="w-10 h-10 mx-auto mb-3 opacity-30" />
                    <p className="text-sm">No badge types yet.</p>
                    <p className="text-xs mt-1">Create your first badge type to start recognizing volunteers.</p>
                  </div>
                ) : badgeTypes.map((bt) => (
                  <Card key={bt.id} className="group">
                    <div className="flex items-start justify-between gap-3 mb-3">
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-2xl flex items-center justify-center text-2xl flex-shrink-0" style={{ background: `${bt.color}20`, border: `2px solid ${bt.color}40` }}>
                          {bt.icon}
                        </div>
                        <div>
                          <p className="text-sm font-bold text-neutral-900 dark:text-neutral-100">{bt.name}</p>
                          <p className="text-xs text-neutral-500 dark:text-neutral-400 flex items-center gap-1 mt-0.5">
                            <Users className="w-3 h-3" /> {bt.issuedCount} issued
                          </p>
                        </div>
                      </div>
                      <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button onClick={() => { setEditBadge(bt); setShowBadgeModal(true); }} className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-400 transition-colors">
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => deleteBadgeType(bt.id)} className="p-1.5 rounded-lg hover:bg-danger-50 dark:hover:bg-danger-900/20 text-neutral-400 hover:text-danger-500 transition-colors">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-neutral-600 dark:text-neutral-400 mb-2">{bt.description}</p>
                    {bt.criteria && (
                      <div className="p-2 bg-neutral-50 dark:bg-neutral-800/50 rounded-lg">
                        <p className="text-[11px] font-semibold text-neutral-400 uppercase tracking-wider mb-0.5">Criteria</p>
                        <p className="text-xs text-neutral-600 dark:text-neutral-300">{bt.criteria}</p>
                      </div>
                    )}
                  </Card>
                ))}
              </div>
            )}

            {/* Milestones */}
            {tab === 'milestones' && <MilestonesTab />}
          </>
        )}
      </div>

      {showBadgeModal && (
        <BadgeTypeModal
          initial={editBadge}
          onSave={saveBadgeType}
          onClose={() => { setShowBadgeModal(false); setEditBadge(undefined); }}
          saving={badgeSaving}
        />
      )}
      {showIssueModal && (
        <IssueModal
          badgeTypes={badgeTypes}
          volunteers={volunteers}
          onIssue={issueNew}
          onClose={() => setShowIssueModal(false)}
          issuing={issuing}
          issueError={issueError}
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
