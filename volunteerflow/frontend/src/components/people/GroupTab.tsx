import { useState, useMemo, useEffect } from 'react';
import { useRouter } from 'next/router';
import toast from 'react-hot-toast';
import Card from '@/components/Card';
import Button from '@/components/Button';
import { api } from '@/lib/api';
import {
  Search, Plus, Edit2, Trash2, X, Check, Link2,
  Mail, Phone, Settings2, Users, FileText, AlertTriangle,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface PeopleGroup {
  id: string;
  name: string;
  slug: string;
  color: string;
  createdAt: string;
  applicationTemplateId?: string | null;
}

interface GroupMember {
  id: string;
  groupId: string;
  name: string;
  email: string;
  phone: string;
  status: string;
  notes: string;
  joinedAt: string;
}

// ─── Local helpers ─────────────────────────────────────────────────────────────

const inputCls =
  'w-full px-3 py-2 text-sm border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none placeholder-neutral-400 dark:placeholder-neutral-500';

export const GROUP_COLORS = [
  '#6366f1', '#2563eb', '#0891b2', '#059669',
  '#d97706', '#dc2626', '#7c3aed', '#db2777',
];

function getInitials(name: string): string {
  return name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
}

// ─── MemberModal ───────────────────────────────────────────────────────────────

function MemberModal({
  groupId,
  member,
  onClose,
  onSave,
}: {
  groupId: string;
  member: Partial<GroupMember> | null;
  onClose: () => void;
  onSave: (m: GroupMember) => void;
}) {
  const isNew = !member?.id;
  const [form, setForm] = useState({
    name:   member?.name   ?? '',
    email:  member?.email  ?? '',
    phone:  member?.phone  ?? '',
    status: member?.status ?? 'active',
    notes:  member?.notes  ?? '',
  });
  const [saving, setSaving] = useState(false);

  const set = (k: keyof typeof form, v: string) => setForm((prev) => ({ ...prev, [k]: v }));

  const handleSave = async () => {
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      let saved: GroupMember;
      if (isNew) {
        saved = await api.post<GroupMember>(`/people/groups/${groupId}/members`, form);
      } else {
        saved = await api.put<GroupMember>(`/people/groups/${groupId}/members/${member!.id}`, form);
      }
      onSave(saved);
    } catch {
      toast.error('Failed to save member');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="member-modal-title"
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
      className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4"
    >
      <div className="bg-white dark:bg-neutral-800 rounded-2xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-neutral-200 dark:border-neutral-700">
          <h2 id="member-modal-title" className="text-base font-bold text-neutral-900 dark:text-neutral-100">
            {isNew ? 'Add Member' : 'Edit Member'}
          </h2>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-400 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
                Name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                autoFocus
                value={form.name}
                onChange={(e) => set('name', e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSave()}
                placeholder="Full name"
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">Email</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => set('email', e.target.value)}
                placeholder="email@example.com"
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">Phone</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => set('phone', e.target.value)}
                placeholder="+1 555-0000"
                className={inputCls}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">Status</label>
              <select value={form.status} onChange={(e) => set('status', e.target.value)} className={inputCls}>
                <option value="active">Active</option>
                <option value="pending">Pending</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">Notes</label>
              <textarea
                value={form.notes}
                onChange={(e) => set('notes', e.target.value)}
                placeholder="Optional notes…"
                rows={3}
                className={inputCls + ' resize-none'}
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-3 p-5 border-t border-neutral-200 dark:border-neutral-700">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSave} disabled={!form.name.trim() || saving}>
            <Check className="w-4 h-4 mr-1.5" />
            {isNew ? 'Add Member' : 'Save Changes'}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ─── EditGroupModal ────────────────────────────────────────────────────────────

function EditGroupModal({
  group,
  onClose,
  onSave,
}: {
  group: PeopleGroup;
  onClose: () => void;
  onSave: (updated: PeopleGroup) => void;
}) {
  const [name, setName] = useState(group.name);
  const [color, setColor] = useState(group.color);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!name.trim()) return;
    setSaving(true);
    try {
      const updated = await api.put<PeopleGroup>(`/people/groups/${group.id}`, { name, color });
      onSave(updated);
    } catch {
      toast.error('Failed to update group');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-group-modal-title"
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
      className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4"
    >
      <div className="bg-white dark:bg-neutral-800 rounded-2xl shadow-2xl w-full max-w-sm">
        <div className="flex items-center justify-between p-5 border-b border-neutral-200 dark:border-neutral-700">
          <h2 id="edit-group-modal-title" className="text-base font-bold text-neutral-900 dark:text-neutral-100">Edit Group</h2>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-400 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">Group Name</label>
            <input
              type="text"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSave()}
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-2">Color</label>
            <div className="flex gap-2 flex-wrap">
              {GROUP_COLORS.map((c) => (
                <button
                  key={c}
                  onClick={() => setColor(c)}
                  aria-label={`Select color ${c}`}
                  aria-pressed={color === c}
                  className={`w-7 h-7 rounded-full border-2 transition-all ${
                    color === c ? 'border-neutral-900 dark:border-neutral-100 scale-110' : 'border-transparent hover:scale-105'
                  }`}
                  style={{ background: c }}
                />
              ))}
            </div>
          </div>
        </div>
        <div className="flex justify-end gap-3 p-5 border-t border-neutral-200 dark:border-neutral-700">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSave} disabled={!name.trim() || saving}>
            <Check className="w-4 h-4 mr-1.5" /> Save
          </Button>
        </div>
      </div>
    </div>
  );
}

// ─── GroupTab ──────────────────────────────────────────────────────────────────

interface TemplateOption { id: string; name: string; }

export function GroupTab({
  group,
  onDelete,
  onUpdate,
  templates = [],
}: {
  group: PeopleGroup;
  onDelete: () => void;
  onUpdate: (updated: PeopleGroup) => void;
  templates?: TemplateOption[];
}) {
  const router = useRouter();
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [showModal, setShowModal] = useState(false);
  const [editingMember, setEditingMember] = useState<GroupMember | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [showEditGroup, setShowEditGroup] = useState(false);
  const [confirmDeleteGroup, setConfirmDeleteGroup] = useState(false);
  const [deletingGroup, setDeletingGroup] = useState(false);

  useEffect(() => {
    setLoading(true);
    setError(false);
    api.get<GroupMember[]>(`/people/groups/${group.id}/members`)
      .then(setMembers)
      .catch(() => { setError(true); })
      .finally(() => setLoading(false));
  }, [group.id]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return members.filter((m) => {
      const matchSearch = !q || m.name.toLowerCase().includes(q) || m.email.toLowerCase().includes(q);
      const matchStatus = statusFilter === 'all' || m.status === statusFilter;
      return matchSearch && matchStatus;
    });
  }, [members, search, statusFilter]);

  const signupUrl = useMemo(() => {
    const base = typeof window !== 'undefined' ? window.location.origin : '';
    const params = new URLSearchParams({ group: group.slug });
    if (group.applicationTemplateId) params.set('form', group.applicationTemplateId);
    return `${base}/apply?${params.toString()}`;
  }, [group.slug, group.applicationTemplateId]);

  const handleSaveMember = (saved: GroupMember) => {
    const isEdit = !!editingMember;
    setMembers((prev) => {
      const idx = prev.findIndex((m) => m.id === saved.id);
      return idx !== -1 ? prev.map((m) => (m.id === saved.id ? saved : m)) : [...prev, saved];
    });
    setShowModal(false);
    setEditingMember(null);
    toast.success(isEdit ? 'Member updated' : 'Member added');
  };

  const handleDeleteMember = async (id: string) => {
    if (pendingDeleteId !== id) { setPendingDeleteId(id); return; }
    try {
      await api.delete(`/people/groups/${group.id}/members/${id}`);
      setMembers((prev) => prev.filter((m) => m.id !== id));
      setPendingDeleteId(null);
      toast.success('Member removed');
    } catch {
      toast.error('Failed to delete member');
    }
  };

  const handleDeleteGroup = async () => {
    setDeletingGroup(true);
    try {
      await api.delete(`/people/groups/${group.id}`);
      toast.success(`"${group.name}" group deleted`);
      onDelete();
    } catch {
      toast.error('Failed to delete group');
    } finally {
      setDeletingGroup(false);
    }
  };

  const statusBadge = (s: string) => {
    if (s === 'active') return 'bg-success-100 text-success-700 dark:bg-success-900/30 dark:text-success-400';
    if (s === 'pending') return 'bg-warning-100 text-warning-700 dark:bg-warning-900/30 dark:text-warning-400';
    return 'bg-neutral-100 text-neutral-500 dark:bg-neutral-700 dark:text-neutral-400';
  };

  return (
    <div className="space-y-4">
      {/* Signup link banner */}
      <div
        className="flex items-center gap-3 p-4 rounded-xl border"
        style={{ background: group.color + '18', borderColor: group.color + '50' }}
      >
        <Link2 className="w-4 h-4 flex-shrink-0" style={{ color: group.color }} />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">{group.name} Signup Link</p>
        </div>
        {/* Form selector */}
        {templates.length > 0 && (
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <FileText className="w-3.5 h-3.5 text-neutral-400" />
            <select
              value={group.applicationTemplateId ?? ''}
              onChange={async (e) => {
                const formId = e.target.value || null;
                const updated = { ...group, applicationTemplateId: formId };
                onUpdate(updated);
                try {
                  await api.put(`/people/groups/${group.id}`, { name: group.name, color: group.color, applicationTemplateId: formId });
                } catch {
                  onUpdate(group); // rollback
                  toast.error('Failed to update form link');
                }
              }}
              className="text-xs border border-neutral-300 dark:border-neutral-600 rounded-lg px-2 py-1.5 bg-white dark:bg-neutral-700 text-neutral-700 dark:text-neutral-300 outline-none focus:ring-2 focus:ring-primary-500 cursor-pointer"
              style={{ borderColor: group.color + '70' }}
            >
              <option value="">No form linked</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </div>
        )}
        {templates.length === 0 && !group.applicationTemplateId && (
          <span className="text-xs text-neutral-400 dark:text-neutral-500 flex-shrink-0">No form linked</span>
        )}
        <button
          onClick={() => navigator.clipboard.writeText(signupUrl)
            .then(() => toast.success('Link copied!'))
            .catch(() => toast.error('Copy failed — check browser permissions'))
          }
          className="px-3 py-1.5 text-xs font-semibold border rounded-lg flex-shrink-0 transition-opacity hover:opacity-70"
          style={{ color: group.color, borderColor: group.color + '70' }}
        >
          Copy Link
        </button>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
          <input
            type="text"
            placeholder="Search by name or email…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={inputCls + ' pl-9'}
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className={inputCls + ' sm:w-40'}
        >
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="pending">Pending</option>
          <option value="inactive">Inactive</option>
        </select>
        <div className="flex gap-2 flex-shrink-0">
          <Button variant="secondary" onClick={() => setShowEditGroup(true)} title="Edit group settings">
            <Settings2 className="w-4 h-4" />
          </Button>
          {confirmDeleteGroup ? (
            <>
              <Button
                onClick={handleDeleteGroup}
                disabled={deletingGroup}
                className="bg-red-600 hover:bg-red-700 text-white border-red-600 disabled:opacity-50"
              >
                {deletingGroup ? 'Deleting…' : 'Confirm Delete'}
              </Button>
              <Button variant="secondary" onClick={() => setConfirmDeleteGroup(false)}>
                Cancel
              </Button>
            </>
          ) : (
            <Button
              variant="secondary"
              onClick={() => setConfirmDeleteGroup(true)}
              title="Delete group"
              aria-label="Delete group"
              className="text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20"
            >
              <Trash2 className="w-4 h-4" />
            </Button>
          )}
          <Button onClick={() => { setEditingMember(null); setShowModal(true); }}>
            <Plus className="w-4 h-4 mr-1" />
            Add Member
          </Button>
        </div>
      </div>

      {/* Members grid */}
      {error && !loading && (
        <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-danger-50 dark:bg-danger-900/20 border border-danger-200 dark:border-danger-800 text-sm text-danger-700 dark:text-danger-400">
          <AlertTriangle className="w-4 h-4 flex-shrink-0" />
          Failed to load members. Please refresh the page.
        </div>
      )}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-36 rounded-xl bg-neutral-100 dark:bg-neutral-800 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="py-16 text-center text-neutral-400 dark:text-neutral-500">
          <Users className="w-10 h-10 mx-auto mb-3 opacity-40" />
          <p className="text-sm font-medium">
            {search || statusFilter !== 'all'
              ? 'No members match your search.'
              : 'No members yet — add the first one!'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((m) => (
            <div key={m.id} className="group relative">
              <div className="cursor-pointer" onClick={() => router.push(`/people/groups/${group.id}/${m.id}`)}>
              <Card className="p-4 flex flex-col gap-3 hover:shadow-md transition-shadow">
                {/* Avatar + name */}
                <div className="flex items-start gap-3">
                  <div
                    className="w-11 h-11 rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0 text-white"
                    style={{ background: group.color }}
                  >
                    {getInitials(m.name)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-neutral-900 dark:text-neutral-100 truncate">{m.name}</p>
                    <span className={`inline-block mt-0.5 px-2 py-0.5 rounded-full text-xs font-semibold ${statusBadge(m.status)}`}>
                      {m.status.charAt(0).toUpperCase() + m.status.slice(1)}
                    </span>
                  </div>
                  {/* Actions */}
                  <div className="flex gap-1 flex-shrink-0 items-center sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                    {pendingDeleteId === m.id ? (
                      <>
                        <button
                          onClick={(e) => { e.stopPropagation(); handleDeleteMember(m.id); }}
                          className="px-2 py-1 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 transition-colors"
                        >
                          Delete
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); setPendingDeleteId(null); }}
                          className="px-2 py-1 rounded-lg bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300 text-xs font-semibold"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          onClick={(e) => { e.stopPropagation(); setEditingMember(m); setShowModal(true); }}
                          className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300 transition-colors"
                          title="Edit"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); handleDeleteMember(m.id); }}
                          className="p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 text-neutral-400 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                          title="Delete"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Contact info */}
                <div className="space-y-1 text-sm text-neutral-600 dark:text-neutral-400">
                  {m.email && (
                    <div className="flex items-center gap-2 min-w-0">
                      <Mail className="w-3.5 h-3.5 flex-shrink-0 text-neutral-400" />
                      <span className="truncate">{m.email}</span>
                    </div>
                  )}
                  {m.phone && (
                    <div className="flex items-center gap-2 min-w-0">
                      <Phone className="w-3.5 h-3.5 flex-shrink-0 text-neutral-400" />
                      <span className="truncate">{m.phone}</span>
                    </div>
                  )}
                </div>

                {m.notes && (
                  <p className="text-xs text-neutral-400 dark:text-neutral-500 line-clamp-2">{m.notes}</p>
                )}
              </Card>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modals */}
      {showModal && (
        <MemberModal
          groupId={group.id}
          member={editingMember}
          onClose={() => { setShowModal(false); setEditingMember(null); }}
          onSave={handleSaveMember}
        />
      )}
      {showEditGroup && (
        <EditGroupModal
          group={group}
          onClose={() => setShowEditGroup(false)}
          onSave={(updated) => {
            onUpdate(updated);
            setShowEditGroup(false);
            toast.success('Group updated');
          }}
        />
      )}
    </div>
  );
}
