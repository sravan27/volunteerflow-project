import React, { useEffect, useState } from 'react';
import Head from 'next/head';
import { StaffLayout } from '@/components/staff/StaffLayout';
import { useStaffAuth } from '@/context/StaffAuthContext';
import { staffApi } from '@/lib/staffApi';

interface ManagedTag {
  id: string;
  name: string;
  color: string;
  assigned_count: number | string;
}

const PRESET_COLORS = ['#f59e0b', '#10b981', '#ef4444', '#6b7280', '#3b82f6', '#8b5cf6'];

export default function TagSettingsPage() {
  const { canDo } = useStaffAuth();
  const canManage = canDo('crm.manage');

  const [tags, setTags]         = useState<ManagedTag[]>([]);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState('');
  const [newName, setNewName]   = useState('');
  const [newColor, setNewColor] = useState(PRESET_COLORS[0]);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  useEffect(() => {
    let cancelled = false;
    staffApi.get('/tags')
      .then((res: unknown) => { if (!cancelled) setTags((res as { tags: ManagedTag[] }).tags); })
      .catch(() => { if (!cancelled) setError('Failed to load tags.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    setCreateError('');
    try {
      const res = await staffApi.post('/tags', { name: newName.trim(), color: newColor }) as { tag: ManagedTag };
      setTags(prev => [...prev, { ...res.tag, assigned_count: 0 }]);
      setNewName('');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to create tag.';
      setCreateError(msg);
    } finally {
      setCreating(false);
    }
  }

  async function handleDelete(tag: ManagedTag) {
    const count = parseInt(String(tag.assigned_count), 10);
    if (count > 0) {
      if (!window.confirm(`This tag is assigned to ${count} org(s). Deleting will remove it from all of them. Continue?`)) return;
    }
    try {
      await staffApi.delete(`/tags/${tag.id}`);
      setTags(prev => prev.filter(t => t.id !== tag.id));
    } catch {
      // non-critical
    }
  }

  return (
    <StaffLayout>
      <Head><title>Tag Settings — Staff</title></Head>
      <div className="max-w-2xl mx-auto space-y-8 py-8">
        <h1 className="text-lg font-bold text-gray-100">Manage Tags</h1>

        {error && <p className="text-sm text-red-400">{error}</p>}
        {loading && <p className="text-sm text-gray-500">Loading…</p>}

        {!loading && (
          <div className="rounded-xl border border-gray-800 bg-gray-900 overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-800 text-xs text-gray-500 uppercase tracking-wider">
                  <th className="text-left px-4 py-3">Tag</th>
                  <th className="text-left px-4 py-3">Assigned to</th>
                  {canManage && <th className="px-4 py-3" />}
                </tr>
              </thead>
              <tbody>
                {tags.length === 0 && (
                  <tr>
                    <td colSpan={3} className="px-4 py-6 text-center text-gray-600 italic">
                      No tags yet. Create one below.
                    </td>
                  </tr>
                )}
                {tags.map(tag => (
                  <tr key={tag.id} className="border-b border-gray-800/50 last:border-0">
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-2">
                        <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: tag.color }} />
                        <span className="text-gray-200">{tag.name}</span>
                      </span>
                    </td>
                    <td className="px-4 py-3 text-gray-500">
                      {tag.assigned_count} org{parseInt(String(tag.assigned_count), 10) !== 1 ? 's' : ''}
                    </td>
                    {canManage && (
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => handleDelete(tag)}
                          className="text-xs text-gray-600 hover:text-red-400 transition-colors"
                        >
                          Delete
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {canManage && (
          <div className="rounded-xl border border-gray-800 bg-gray-900 p-5 space-y-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-gray-500">New Tag</h2>
            <form onSubmit={handleCreate} className="flex flex-wrap items-end gap-3">
              <div className="flex-1 min-w-[180px]">
                <label className="text-xs text-gray-400 mb-1 block">Name</label>
                <input
                  type="text"
                  value={newName}
                  onChange={e => setNewName(e.target.value)}
                  placeholder="e.g. VIP, At Risk…"
                  maxLength={40}
                  className="w-full bg-gray-800 text-gray-100 placeholder-gray-600 rounded-lg px-3 py-2 text-sm border border-gray-700 focus:ring-2 focus:ring-amber-500 outline-none"
                />
              </div>
              <div>
                <label className="text-xs text-gray-400 mb-1 block">Color</label>
                <div className="flex gap-1.5">
                  {PRESET_COLORS.map(c => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setNewColor(c)}
                      className={`w-6 h-6 rounded-full border-2 transition-all ${newColor === c ? 'border-white scale-110' : 'border-transparent'}`}
                      style={{ backgroundColor: c }}
                      aria-label={c}
                    />
                  ))}
                </div>
              </div>
              <button
                type="submit"
                disabled={creating || !newName.trim()}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-600 disabled:bg-amber-800 text-gray-900 font-semibold text-sm rounded-lg transition-colors"
              >
                {creating ? 'Creating…' : 'Create'}
              </button>
            </form>
            {createError && <p className="text-xs text-red-400">{createError}</p>}
          </div>
        )}
      </div>
    </StaffLayout>
  );
}
