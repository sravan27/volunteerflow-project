import { useEffect, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { ChevronLeft, Plus, Pencil, Eye, EyeOff, CheckCircle, XCircle } from 'lucide-react';
import Layout from '@/components/Layout';
import { useAdminGuard } from '@/hooks/useAdminGuard';
import { api } from '@/lib/api';
import toast from 'react-hot-toast';
import type { Community } from '@/lib/forum.types';

const ALL_ROLES = ['admin', 'volunteer', 'member', 'employee', 'leader'];

interface FormState {
  name        : string;
  slug        : string;
  description : string;
  icon        : string;
  visibility  : 'public' | 'members_only';
  allowedRoles: string[];
  rules       : string;
  isActive    : boolean;
}

const BLANK: FormState = {
  name        : '',
  slug        : '',
  description : '',
  icon        : '',
  visibility  : 'members_only',
  allowedRoles: [...ALL_ROLES],
  rules       : '',
  isActive    : true,
};

function slugify(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function CommunityFormModal({
  initial,
  editId,
  onClose,
  onSaved,
}: {
  initial : FormState;
  editId  : string | null;
  onClose : () => void;
  onSaved : (c: Community) => void;
}) {
  const [form, setForm] = useState<FormState>(initial);
  const [busy, setBusy] = useState(false);
  const isEdit = !!editId;

  function toggleRole(role: string) {
    setForm((f) => ({
      ...f,
      allowedRoles: f.allowedRoles.includes(role)
        ? f.allowedRoles.filter((r) => r !== role)
        : [...f.allowedRoles, role],
    }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const payload = {
        name        : form.name.trim(),
        slug        : slugify(form.slug || form.name),
        description : form.description.trim() || undefined,
        icon        : form.icon.trim() || undefined,
        visibility  : form.visibility,
        allowed_roles: form.allowedRoles,
        rules       : form.rules.trim() || undefined,
        is_active   : form.isActive,
      };

      let data: Community;
      if (isEdit) {
        data = await api.put<Community>(`/forum/admin/communities/${editId}`, payload);
        toast.success('Community updated.');
      } else {
        data = await api.post<Community>('/forum/admin/communities', payload);
        toast.success('Community created.');
      }
      onSaved(data);
    } catch (err: unknown) {
      toast.error((err as { message?: string })?.message ?? 'Save failed.');
    } finally {
      setBusy(false);
    }
  }

  const field = 'w-full text-sm rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3 py-2.5 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500';
  const label = 'block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-xl w-full max-w-lg my-auto">
        <div className="px-5 pt-5 pb-4 border-b border-neutral-100 dark:border-neutral-800">
          <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
            {isEdit ? 'Edit community' : 'New community'}
          </h2>
        </div>
        <form onSubmit={submit} className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={label}>Name *</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm((f) => ({
                  ...f, name: e.target.value,
                  slug: f.slug || slugify(e.target.value),
                }))}
                maxLength={100}
                className={field}
                placeholder="General Discussion"
              />
            </div>
            <div>
              <label className={label}>Slug *</label>
              <input
                required
                value={form.slug}
                onChange={(e) => setForm((f) => ({ ...f, slug: slugify(e.target.value) }))}
                maxLength={60}
                className={field}
                placeholder="general-discussion"
              />
            </div>
          </div>

          <div>
            <label className={label}>Description</label>
            <textarea
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              rows={2}
              maxLength={500}
              className={field}
              placeholder="What is this community for?"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={label}>Icon (emoji)</label>
              <input
                value={form.icon}
                onChange={(e) => setForm((f) => ({ ...f, icon: e.target.value }))}
                maxLength={4}
                className={field}
                placeholder="💬"
              />
            </div>
            <div>
              <label className={label}>Visibility</label>
              <select
                value={form.visibility}
                onChange={(e) => setForm((f) => ({ ...f, visibility: e.target.value as FormState['visibility'] }))}
                className={field}
              >
                <option value="members_only">Members only</option>
                <option value="public">Public</option>
              </select>
            </div>
          </div>

          <div>
            <label className={label}>Allowed roles</label>
            <div className="flex flex-wrap gap-2 mt-1">
              {ALL_ROLES.map((role) => (
                <button
                  key={role}
                  type="button"
                  onClick={() => toggleRole(role)}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                    form.allowedRoles.includes(role)
                      ? 'bg-primary-100 dark:bg-primary-900/30 border-primary-300 dark:border-primary-700 text-primary-700 dark:text-primary-300'
                      : 'bg-neutral-100 dark:bg-neutral-800 border-neutral-200 dark:border-neutral-700 text-neutral-500 dark:text-neutral-400'
                  }`}
                >
                  {role}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className={label}>Community rules</label>
            <textarea
              value={form.rules}
              onChange={(e) => setForm((f) => ({ ...f, rules: e.target.value }))}
              rows={3}
              maxLength={2000}
              className={field}
              placeholder="Optional — displayed to members when posting."
            />
          </div>

          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="isActive"
              checked={form.isActive}
              onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
              className="accent-primary-600"
            />
            <label htmlFor="isActive" className="text-sm text-neutral-700 dark:text-neutral-300">Active (visible to members)</label>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-100 dark:border-neutral-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-sm font-medium bg-primary-600 hover:bg-primary-700 text-white rounded-lg transition-colors disabled:opacity-50"
            >
              {busy ? 'Saving…' : isEdit ? 'Save changes' : 'Create'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function CommunitiesAdmin() {
  const guard = useAdminGuard();
  const [communities, setCommunities] = useState<Community[]>([]);
  const [loading,     setLoading]     = useState(true);
  const [showForm,    setShowForm]    = useState(false);
  const [editTarget,  setEditTarget]  = useState<Community | null>(null);

  useEffect(() => {
    if (guard !== 'allowed') return;
    api.get<Community[]>('/forum/admin/communities')
      .then(setCommunities)
      .catch(() => toast.error('Failed to load communities.'))
      .finally(() => setLoading(false));
  }, [guard]);

  function openCreate() { setEditTarget(null); setShowForm(true); }
  function openEdit(c: Community) { setEditTarget(c); setShowForm(true); }

  function handleSaved(saved: Community) {
    setCommunities((prev) => {
      const idx = prev.findIndex((c) => c.id === saved.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...prev[idx], ...saved };
        return next;
      }
      return [saved, ...prev];
    });
    setShowForm(false);
  }

  if (guard === 'loading') {
    return <Layout><div className="flex items-center justify-center h-64 text-neutral-400">Checking access…</div></Layout>;
  }

  const formInitial: FormState = editTarget
    ? {
        name        : editTarget.name,
        slug        : editTarget.slug,
        description : editTarget.description ?? '',
        icon        : editTarget.icon ?? '',
        visibility  : editTarget.visibility as FormState['visibility'],
        allowedRoles: editTarget.allowedRoles,
        rules       : editTarget.rules ?? '',
        isActive    : editTarget.isActive,
      }
    : BLANK;

  return (
    <Layout>
      <Head><title>Manage Communities · Forum Admin · VolunteerFlow</title></Head>

      <div className="max-w-4xl mx-auto px-4 py-8">
        <div className="flex items-center justify-between mb-6">
          <div>
            <Link href="/admin/forum" className="inline-flex items-center gap-1 text-xs text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300 mb-2 transition-colors">
              <ChevronLeft className="w-3.5 h-3.5" /> Forum Admin
            </Link>
            <h1 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">Communities</h1>
          </div>
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-primary-600 hover:bg-primary-700 text-white rounded-xl transition-colors"
          >
            <Plus className="w-4 h-4" />
            New community
          </button>
        </div>

        {loading && (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => <div key={i} className="h-16 rounded-2xl bg-neutral-100 dark:bg-neutral-800 animate-pulse" />)}
          </div>
        )}

        {!loading && communities.length === 0 && (
          <p className="text-sm text-neutral-400 dark:text-neutral-500 text-center py-12">No communities yet.</p>
        )}

        <div className="space-y-3">
          {communities.map((c) => (
            <div key={c.id} className="flex items-center gap-4 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-100 dark:border-neutral-800 p-4">
              <div className="w-10 h-10 rounded-xl bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center text-xl shrink-0">
                {c.icon ?? '💬'}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 truncate">{c.name}</p>
                  {c.isActive
                    ? <CheckCircle className="w-3.5 h-3.5 text-success-500 shrink-0" />
                    : <XCircle className="w-3.5 h-3.5 text-neutral-300 dark:text-neutral-600 shrink-0" />}
                </div>
                <p className="text-xs text-neutral-400 dark:text-neutral-500 truncate">
                  /{c.slug} · {c.postCount} posts ·{' '}
                  {c.visibility === 'public' ? <Eye className="w-3 h-3 inline" /> : <EyeOff className="w-3 h-3 inline" />}
                  {' '}{c.visibility}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Link
                  href={`/community/${c.slug}`}
                  className="px-3 py-1.5 text-xs font-medium text-neutral-600 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-700 rounded-lg hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors"
                >
                  View
                </Link>
                <button
                  onClick={() => openEdit(c)}
                  className="px-3 py-1.5 text-xs font-medium text-neutral-600 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-700 rounded-lg hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors flex items-center gap-1"
                >
                  <Pencil className="w-3 h-3" />
                  Edit
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {showForm && (
        <CommunityFormModal
          initial={formInitial}
          editId={editTarget?.id ?? null}
          onClose={() => setShowForm(false)}
          onSaved={handleSaved}
        />
      )}
    </Layout>
  );
}
