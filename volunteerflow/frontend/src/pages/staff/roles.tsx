import React, { useEffect, useState } from 'react';
import { StaffLayout } from '@/components/staff/StaffLayout';
import { PermissionGate } from '@/components/staff/PermissionGate';
import { staffApi, StaffApiError } from '@/lib/staffApi';
import { useStaffAuth } from '@/context/StaffAuthContext';

// ── types ──────────────────────────────────────────────────────────────────

interface Role {
  id: string;
  name: string;
  description?: string;
  permissions: Record<string, boolean>;
  is_system: boolean;
  sort_order: number;
  member_count?: number;
}

// ── permission catalogue ───────────────────────────────────────────────────

const PERMISSION_GROUPS: { label: string; perms: { key: string; label: string }[] }[] = [
  {
    label: 'Organizations',
    perms: [
      { key: 'orgs.view',            label: 'View orgs' },
      { key: 'orgs.view_sensitive',  label: 'View sensitive' },
      { key: 'orgs.edit_basic',      label: 'Edit basic' },
      { key: 'orgs.edit_contact',    label: 'Edit contact' },
      { key: 'orgs.edit_plan',       label: 'Edit plan' },
      { key: 'orgs.edit_status',     label: 'Edit status' },
      { key: 'orgs.edit_billing',    label: 'Edit billing' },
      { key: 'orgs.assign_rep',      label: 'Assign rep' },
      { key: 'orgs.manage_trial',    label: 'Manage trials' },
      { key: 'orgs.manage_lifetime', label: 'Grant lifetime access' },
    ],
  },
  {
    label: 'Support Tickets',
    perms: [
      { key: 'tickets.view',   label: 'View tickets' },
      { key: 'tickets.manage', label: 'Reply / update tickets' },
      { key: 'tickets.assign', label: 'Assign tickets' },
    ],
  },
  {
    label: 'Notes',
    perms: [
      { key: 'notes.view',     label: 'View notes' },
      { key: 'notes.create',   label: 'Create notes' },
      { key: 'notes.edit_own', label: 'Edit own notes' },
      { key: 'notes.edit_any', label: 'Edit any note' },
      { key: 'notes.delete',   label: 'Delete notes' },
    ],
  },
  {
    label: 'Audit',
    perms: [
      { key: 'audit.view_org', label: 'View org audit' },
      { key: 'audit.view_all', label: 'View all audit' },
      { key: 'audit.export',   label: 'Export audit' },
    ],
  },
  {
    label: 'Support Sessions',
    perms: [
      { key: 'support.view_mode',    label: 'View-only session' },
      { key: 'support.impersonation',label: 'Impersonate org' },
    ],
  },
  {
    label: 'Employees',
    perms: [
      { key: 'employees.view',    label: 'View employees' },
      { key: 'employees.create',  label: 'Create employees' },
      { key: 'employees.edit',    label: 'Edit employees' },
      { key: 'employees.disable', label: 'Disable employees' },
    ],
  },
  {
    label: 'Roles',
    perms: [
      { key: 'roles.view',   label: 'View roles' },
      { key: 'roles.manage', label: 'Manage roles' },
    ],
  },
  {
    label: 'Other',
    perms: [
      { key: 'feature_flags.manage',           label: 'Feature flags' },
      { key: 'dashboard.view_management_metrics', label: 'Management metrics' },
    ],
  },
  {
    label: 'QR Branding',
    perms: [
      { key: 'qr_branding.manage', label: 'Manage QR brand templates' },
    ],
  },
];

// ── create role modal ──────────────────────────────────────────────────────

function CreateRoleModal({ onClose, onCreated }: { onClose: () => void; onCreated: (r: Role) => void }) {
  const [name,        setName]        = useState('');
  const [description, setDescription] = useState('');
  const [saving,      setSaving]      = useState(false);
  const [error,       setError]       = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true); setError('');
    try {
      const res = await staffApi.post('/roles', { name: name.trim(), description: description.trim() || undefined, permissions: {} }) as { role: Role };
      onCreated(res.role);
      onClose();
    } catch (err) {
      setError(err instanceof StaffApiError ? err.message : 'Failed to create role');
    } finally { setSaving(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="bg-gray-900 border border-gray-700 rounded-2xl p-6 w-full max-w-md shadow-2xl">
        <h2 className="text-lg font-bold text-white mb-4">Create Custom Role</h2>
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className="text-xs text-gray-400 mb-1 block">Role name</label>
            <input
              autoFocus required
              className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-amber-500"
              placeholder="e.g. Onboarding Lead"
              value={name}
              onChange={e => setName(e.target.value)}
            />
          </div>
          <div>
            <label className="text-xs text-gray-400 mb-1 block">Description <span className="text-gray-600">(optional)</span></label>
            <input
              className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-amber-500"
              placeholder="What this role is for…"
              value={description}
              onChange={e => setDescription(e.target.value)}
            />
          </div>
          {error && <p className="text-red-400 text-sm">{error}</p>}
          <div className="flex gap-2 pt-1">
            <button type="button" onClick={onClose}
              className="flex-1 py-2 rounded-lg border border-gray-700 text-gray-300 text-sm hover:bg-gray-800">
              Cancel
            </button>
            <button type="submit" disabled={saving || !name.trim()}
              className="flex-1 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-gray-900 font-semibold text-sm disabled:opacity-50">
              {saving ? 'Creating…' : 'Create Role'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── role editor panel ──────────────────────────────────────────────────────

interface RoleRowProps {
  role: Role;
  canManage: boolean;
  onSaved: (r: Role) => void;
  onDeleted: (id: string) => void;
}

function RoleRow({ role, canManage, onSaved, onDeleted }: RoleRowProps) {
  const [expanded,    setExpanded]    = useState(false);
  const [localPerms,  setLocalPerms]  = useState<Record<string, boolean>>({ ...role.permissions });
  const [description, setDescription] = useState(role.description ?? '');
  const [saving,      setSaving]      = useState(false);
  const [deleting,    setDeleting]    = useState(false);
  const [saveError,   setSaveError]   = useState('');
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [dirty,       setDirty]       = useState(false);

  const activeCount = Object.values(localPerms).filter(Boolean).length;

  function toggle(key: string) {
    if (!canManage) return;
    setLocalPerms(prev => ({ ...prev, [key]: !prev[key] }));
    setDirty(true);
  }

  function toggleAll(keys: string[], on: boolean) {
    if (!canManage) return;
    setLocalPerms(prev => {
      const next = { ...prev };
      keys.forEach(k => { next[k] = on; });
      return next;
    });
    setDirty(true);
  }

  async function save() {
    setSaving(true); setSaveError(''); setSaveSuccess(false);
    try {
      const res = await staffApi.patch(`/roles/${role.id}`, {
        permissions: localPerms,
        description: description.trim() || undefined,
      }) as { role: Role };
      onSaved(res.role);
      setDirty(false);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err) {
      setSaveError(err instanceof StaffApiError ? err.message : 'Failed to save');
    } finally { setSaving(false); }
  }

  async function deleteRole() {
    if (!confirm(`Delete role "${role.name}"? This cannot be undone.`)) return;
    setDeleting(true);
    try {
      await staffApi.delete(`/roles/${role.id}`);
      onDeleted(role.id);
    } catch (err) {
      setSaveError(err instanceof StaffApiError ? err.message : 'Failed to delete role');
      setDeleting(false);
    }
  }

  return (
    <div className="border-b border-gray-800 last:border-0">
      {/* Header row */}
      <div className="flex items-center gap-3 px-4 py-3 hover:bg-gray-800/30 transition-colors">
        <button
          className="flex-1 flex items-center gap-3 text-left min-w-0"
          onClick={() => setExpanded(e => !e)}
        >
          <span className="font-medium text-gray-200 truncate">{role.name}</span>
          {role.is_system
            ? <span className="text-[10px] bg-amber-900/40 text-amber-400 border border-amber-700/50 rounded-full px-2 py-0.5 shrink-0">System</span>
            : <span className="text-[10px] bg-blue-900/30 text-blue-400 border border-blue-700/40 rounded-full px-2 py-0.5 shrink-0">Custom</span>
          }
          <span className="text-xs text-gray-500 hidden sm:block truncate">{role.description || ''}</span>
        </button>

        <div className="flex items-center gap-3 shrink-0">
          {role.member_count !== undefined && (
            <span className="text-xs text-gray-600">{role.member_count} member{role.member_count !== 1 ? 's' : ''}</span>
          )}
          <span className="text-xs text-gray-500">{activeCount} perm{activeCount !== 1 ? 's' : ''}</span>
          {canManage && !role.is_system && (
            <button
              onClick={deleteRole}
              disabled={deleting}
              title="Delete role"
              className="text-gray-700 hover:text-red-400 text-sm transition disabled:opacity-40 px-1"
            >
              {deleting ? '…' : '✕'}
            </button>
          )}
          <button onClick={() => setExpanded(e => !e)} className="text-gray-600 text-xs px-1">
            {expanded ? '▲' : '▼'}
          </button>
        </div>
      </div>

      {/* Expanded editor */}
      {expanded && (
        <div className="px-4 pb-5 pt-2 bg-gray-900/60 border-t border-gray-800/60">
          {saveError && (
            <div className="mb-3 text-sm text-red-400 bg-red-900/20 border border-red-800 rounded-lg px-3 py-2">{saveError}</div>
          )}
          {saveSuccess && (
            <div className="mb-3 text-sm text-emerald-400 bg-emerald-900/20 border border-emerald-800 rounded-lg px-3 py-2">
              Permissions saved.
            </div>
          )}

          {/* Description (editable for custom roles) */}
          {canManage && !role.is_system && (
            <div className="mb-4">
              <label className="text-xs text-gray-500 mb-1 block">Description</label>
              <input
                className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none focus:border-amber-500"
                value={description}
                onChange={e => { setDescription(e.target.value); setDirty(true); }}
                placeholder="Optional description…"
              />
            </div>
          )}

          {/* Permission groups */}
          <div className="space-y-4">
            {PERMISSION_GROUPS.map(group => {
              const keys = group.perms.map(p => p.key);
              const allOn  = keys.every(k => !!localPerms[k]);
              const noneOn = keys.every(k => !localPerms[k]);

              return (
                <div key={group.label}>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">{group.label}</span>
                    {canManage && (
                      <div className="flex gap-2">
                        <button
                          onClick={() => toggleAll(keys, true)}
                          disabled={allOn}
                          className="text-[10px] text-gray-600 hover:text-amber-400 disabled:opacity-30 transition"
                        >All on</button>
                        <span className="text-gray-700">·</span>
                        <button
                          onClick={() => toggleAll(keys, false)}
                          disabled={noneOn}
                          className="text-[10px] text-gray-600 hover:text-red-400 disabled:opacity-30 transition"
                        >All off</button>
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {group.perms.map(({ key, label }) => {
                      const active = !!localPerms[key];
                      return (
                        <label
                          key={key}
                          title={key}
                          className={`flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full border transition-colors select-none
                            ${canManage ? 'cursor-pointer' : 'cursor-default'}
                            ${active
                              ? 'bg-amber-900/40 text-amber-300 border-amber-700'
                              : 'bg-gray-800 text-gray-500 border-gray-700 hover:border-gray-600'
                            }`}
                        >
                          <input
                            type="checkbox"
                            checked={active}
                            onChange={() => toggle(key)}
                            disabled={!canManage}
                            className="w-3 h-3 accent-amber-500"
                          />
                          {label}
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {canManage && (
            <div className="flex items-center gap-3 mt-5">
              <button
                onClick={save}
                disabled={saving || !dirty}
                className="px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-gray-900 font-semibold text-sm transition-colors"
              >
                {saving ? 'Saving…' : 'Save Changes'}
              </button>
              {dirty && !saving && (
                <span className="text-xs text-amber-500">Unsaved changes</span>
              )}
            </div>
          )}

          {!canManage && (
            <p className="mt-4 text-xs text-gray-600">You need <code className="bg-gray-800 px-1 rounded">roles.manage</code> to edit permissions.</p>
          )}
        </div>
      )}
    </div>
  );
}

// ── page ──────────────────────────────────────────────────────────────────

export default function StaffRolesPage() {
  const { canDo } = useStaffAuth();
  const [roles,       setRoles]       = useState<Role[]>([]);
  const [loading,     setLoading]     = useState(true);
  const [error,       setError]       = useState('');
  const [showCreate,  setShowCreate]  = useState(false);

  const canManage = canDo('roles.manage');

  useEffect(() => {
    setLoading(true); setError('');
    (staffApi.get('/roles') as Promise<{ roles: Role[] }>)
      .then(res => setRoles(res.roles))
      .catch(err => setError(err instanceof StaffApiError ? err.message : 'Failed to load roles'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <StaffLayout requiredPerm="roles.view">
      <div className="max-w-5xl mx-auto space-y-6">

        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-gray-100">Roles &amp; Permissions</h1>
            <p className="text-sm text-gray-500 mt-0.5">
              Control what each staff role can access. System role permissions can be edited but not renamed or deleted.
            </p>
          </div>
          <PermissionGate perm="roles.manage">
            <button
              onClick={() => setShowCreate(true)}
              className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-gray-900 font-semibold rounded-lg text-sm"
            >
              + New Role
            </button>
          </PermissionGate>
        </div>

        {error && (
          <p className="text-sm text-red-400 bg-red-900/20 border border-red-800 rounded-lg px-4 py-2">{error}</p>
        )}
        {loading && <p className="text-sm text-gray-500">Loading roles…</p>}

        {!loading && !error && (
          <>
            {/* System roles */}
            {roles.filter(r => r.is_system).length > 0 && (
              <div className="rounded-xl border border-gray-800 bg-gray-900 overflow-hidden">
                <div className="px-4 py-2.5 border-b border-gray-800 bg-gray-900">
                  <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">System Roles</span>
                </div>
                {roles.filter(r => r.is_system).map(role => (
                  <RoleRow
                    key={role.id}
                    role={role}
                    canManage={canManage}
                    onSaved={updated => setRoles(prev => prev.map(r => r.id === updated.id ? updated : r))}
                    onDeleted={() => {}} // system roles can't be deleted
                  />
                ))}
              </div>
            )}

            {/* Custom roles */}
            <div className="rounded-xl border border-gray-800 bg-gray-900 overflow-hidden">
              <div className="px-4 py-2.5 border-b border-gray-800 bg-gray-900">
                <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">Custom Roles</span>
              </div>
              {roles.filter(r => !r.is_system).length === 0 ? (
                <div className="px-4 py-8 text-center text-sm text-gray-600">
                  No custom roles yet.{canManage && ' Click "+ New Role" to create one.'}
                </div>
              ) : (
                roles.filter(r => !r.is_system).map(role => (
                  <RoleRow
                    key={role.id}
                    role={role}
                    canManage={canManage}
                    onSaved={updated => setRoles(prev => prev.map(r => r.id === updated.id ? updated : r))}
                    onDeleted={id => setRoles(prev => prev.filter(r => r.id !== id))}
                  />
                ))
              )}
            </div>
          </>
        )}
      </div>

      {showCreate && (
        <CreateRoleModal
          onClose={() => setShowCreate(false)}
          onCreated={role => setRoles(prev => [...prev, role])}
        />
      )}
    </StaffLayout>
  );
}
