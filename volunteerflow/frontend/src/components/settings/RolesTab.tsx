import { useState, useEffect } from 'react';
import {
  Shield, Check, AlertTriangle, Plus, Trash2, X,
} from 'lucide-react';
import Card from '@/components/Card';
import Button from '@/components/Button';
import { PlanGate } from '@/components/PlanGate';
import { api } from '@/lib/api';
import {
  Field, SectionTitle, SaveBanner, inputClass, selectClass,
  OrgRole, TeamMember, DEFAULT_PERMISSIONS,
} from '@/components/settings/_shared';

const PERM_KEYS = Object.keys(DEFAULT_PERMISSIONS);

const ROLE_COLORS = [
  'bg-primary-100 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300',
  'bg-warning-100 text-warning-700 dark:bg-warning-900/30 dark:text-warning-300',
  'bg-success-100 text-success-700 dark:bg-success-900/30 dark:text-success-300',
  'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300',
  'bg-pink-100 text-pink-700 dark:bg-pink-900/30 dark:text-pink-300',
  'bg-neutral-100 text-neutral-600 dark:bg-neutral-700 dark:text-neutral-300',
];

export function RolesTab() {
  const [roles, setRoles] = useState<OrgRole[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [loading, setLoading] = useState(true);
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [showAddRole, setShowAddRole] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleColor, setNewRoleColor] = useState(ROLE_COLORS[0]);
  const [addError, setAddError] = useState('');

  useEffect(() => {
    Promise.all([
      api.get<OrgRole[]>('/roles'),
      api.get<Array<{ id: string; name: string; email: string; role: string; joinedAt: string }>>('/team'),
    ]).then(([roleRows, teamRows]) => {
      setRoles(roleRows);
      if (roleRows.length) setSelectedRoleId(roleRows[0].id);
      setTeam(teamRows.map((u) => ({
        id: u.id, name: u.name || u.email, email: u.email,
        role: u.role,
        joinedAt: u.joinedAt || '', lastActive: u.joinedAt || '',
      })));
    }).catch(() => {}).finally(() => setLoading(false));
  }, []);

  const role = roles.find((r) => r.id === selectedRoleId);

  function togglePerm(key: string) {
    if (!role || role.isSystem) return;
    setRoles((prev) =>
      prev.map((r) =>
        r.id === selectedRoleId
          ? { ...r, permissions: { ...r.permissions, [key]: !r.permissions[key] } }
          : r
      )
    );
  }

  async function handleSave() {
    if (!role) return;
    setSaving(true);
    setSaveError('');
    try {
      await api.put(`/roles/${role.id}`, {
        name: role.name,
        description: role.description,
        color: role.color,
        permissions: role.permissions,
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err: unknown) {
      setSaveError((err as { message?: string })?.message || 'Failed to save role.');
    } finally {
      setSaving(false);
    }
  }

  async function handleAddRole() {
    if (!newRoleName.trim()) { setAddError('Name is required'); return; }
    setAddError('');
    try {
      const created = await api.post<OrgRole>('/roles', {
        name: newRoleName.trim(),
        color: newRoleColor,
        permissions: Object.fromEntries(PERM_KEYS.map((k) => [k, false])),
      });
      setRoles((prev) => [...prev, created]);
      setSelectedRoleId(created.id);
      setShowAddRole(false);
      setNewRoleName('');
      setNewRoleColor(ROLE_COLORS[0]);
    } catch (err: unknown) {
      setAddError((err as { message?: string })?.message || 'Failed to create role.');
    }
  }

  async function handleDeleteRole(id: string) {
    try {
      await api.delete(`/roles/${id}`);
      setRoles((prev) => {
        const next = prev.filter((r) => r.id !== id);
        if (selectedRoleId === id && next.length) setSelectedRoleId(next[0].id);
        return next;
      });
    } catch { /* silent */ }
  }

  async function handleTeamRoleChange(memberId: string, roleId: string) {
    try {
      await api.put(`/team/${memberId}/role`, { role: roleId });
      setTeam((prev) => prev.map((m) => m.id === memberId ? { ...m, role: roleId } : m));
    } catch { /* silent */ }
  }

  const enabledCount = role ? Object.values(role.permissions).filter(Boolean).length : 0;
  const totalCount = PERM_KEYS.length;

  return (
    <PlanGate feature="role_permissions">
    {loading ? (
      <div className="flex items-center justify-center py-16">
        <div className="w-6 h-6 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
      </div>
    ) : (
    <div className="space-y-6">
      <Card className="p-6">
        <div className="flex items-start justify-between mb-5">
          <SectionTitle title="Roles & Permissions" subtitle="Configure what each role can access in your organization" />
          <Button onClick={() => setShowAddRole(true)}>
            <Plus className="w-4 h-4 mr-2" />
            Add Role
          </Button>
        </div>

        {showAddRole && (
          <div className="mb-5 p-4 bg-primary-50 dark:bg-primary-900/20 border border-primary-200 dark:border-primary-800 rounded-lg">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">Create new role</h3>
              <button onClick={() => { setShowAddRole(false); setAddError(''); }} className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-end gap-3">
              <div className="flex-1">
                <Field label="Role Name">
                  <input
                    value={newRoleName}
                    onChange={(e) => setNewRoleName(e.target.value)}
                    placeholder="e.g. Event Leader"
                    className={inputClass}
                    onKeyDown={(e) => e.key === 'Enter' && handleAddRole()}
                  />
                </Field>
              </div>
              <div className="w-48">
                <Field label="Color">
                  <select value={newRoleColor} onChange={(e) => setNewRoleColor(e.target.value)} className={selectClass}>
                    {ROLE_COLORS.map((c, i) => (
                      <option key={i} value={c}>{['Blue', 'Amber', 'Green', 'Purple', 'Pink', 'Gray'][i]}</option>
                    ))}
                  </select>
                </Field>
              </div>
              <Button onClick={handleAddRole} disabled={!newRoleName.trim()}>Create</Button>
            </div>
            {addError && <p className="mt-2 text-xs text-danger-600 dark:text-danger-400">{addError}</p>}
          </div>
        )}

        {roles.length === 0 ? (
          <p className="text-sm text-neutral-500 dark:text-neutral-400 py-8 text-center">No roles found. Add your first role above.</p>
        ) : (
          <div className="flex gap-4">
            {/* Role list */}
            <div className="w-52 flex-shrink-0 space-y-1">
              {roles.map((r) => (
                <div
                  key={r.id}
                  className={`flex items-center justify-between px-3 py-2.5 rounded-lg transition-colors cursor-pointer group ${
                    selectedRoleId === r.id
                      ? 'bg-primary-50 dark:bg-primary-900/20 border border-primary-200 dark:border-primary-700'
                      : 'hover:bg-neutral-50 dark:hover:bg-neutral-700 border border-transparent'
                  }`}
                  onClick={() => setSelectedRoleId(r.id)}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-sm font-medium text-neutral-800 dark:text-neutral-200 truncate">{r.name}</span>
                    {r.isSystem && <span title="System role"><Shield className="w-3 h-3 text-neutral-400 flex-shrink-0" /></span>}
                  </div>
                  {!r.isSystem && (
                    <button
                      onClick={(e) => { e.stopPropagation(); handleDeleteRole(r.id); }}
                      className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-neutral-400 hover:text-danger-500 dark:hover:text-danger-400 transition-all flex-shrink-0"
                      title="Delete role"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            {/* Permission editor */}
            {role && (
              <div className="flex-1 border border-neutral-200 dark:border-neutral-700 rounded-xl p-5">
                <div className="flex items-start justify-between mb-4">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${role.color}`}>{role.name}</span>
                      {role.isSystem && (
                        <span className="text-xs text-neutral-400 dark:text-neutral-500 flex items-center gap-1">
                          <Shield className="w-3 h-3" /> System role
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">{role.description}</p>
                  </div>
                  <span className="text-xs text-neutral-400">{enabledCount} of {totalCount} permissions</span>
                </div>

                <div className="space-y-1">
                  {PERM_KEYS.map((key) => {
                    const enabled = role.permissions[key] ?? false;
                    return (
                      <div
                        key={key}
                        className={`flex items-center justify-between px-3 py-2 rounded-lg transition-colors ${
                          !role.isSystem ? 'cursor-pointer hover:bg-neutral-50 dark:hover:bg-neutral-700' : ''
                        }`}
                        onClick={() => togglePerm(key)}
                      >
                        <span className={`text-sm ${enabled ? 'text-neutral-800 dark:text-neutral-200' : 'text-neutral-400 dark:text-neutral-500'}`}>
                          {DEFAULT_PERMISSIONS[key]}
                        </span>
                        <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 transition-colors ${
                          enabled ? 'bg-success-500 border-success-500' : 'border-neutral-300 dark:border-neutral-600'
                        }`}>
                          {enabled && <Check className="w-3 h-3 text-white" />}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {!role.isSystem && (
                  <div className="mt-4">
                    {saveError && (
                      <p className="mb-2 text-xs text-danger-600 dark:text-danger-400 flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" />{saveError}
                      </p>
                    )}
                    <SaveBanner saved={saved} onSave={handleSave} saving={saving} />
                  </div>
                )}
                {role.isSystem && (
                  <p className="mt-4 text-xs text-neutral-400 dark:text-neutral-500 italic">System roles cannot be modified.</p>
                )}
              </div>
            )}
          </div>
        )}
      </Card>

      <Card className="p-6">
        <SectionTitle title="Role Assignment" subtitle="Assign roles to your team members" />
        {team.length === 0 ? (
          <p className="text-sm text-neutral-500 dark:text-neutral-400">No team members found.</p>
        ) : (
          <div className="space-y-3">
            {team.map((member) => {
              const memberRole = roles.find((r) => r.id === member.role);
              return (
                <div key={member.id} className="flex items-center justify-between py-2 border-b border-neutral-100 dark:border-neutral-700 last:border-0">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center text-sm font-bold text-primary-600 dark:text-primary-400">
                      {member.name.split(' ').map((n) => n[0]).join('').toUpperCase()}
                    </div>
                    <div>
                      <p className="text-sm font-medium text-neutral-800 dark:text-neutral-200">{member.name}</p>
                      <p className="text-xs text-neutral-400">{member.email}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {memberRole && (
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${memberRole.color}`}>
                        {memberRole.name}
                      </span>
                    )}
                    <select
                      value={member.role}
                      onChange={(e) => handleTeamRoleChange(member.id, e.target.value)}
                      className="text-sm border border-neutral-200 dark:border-neutral-600 rounded-lg px-2 py-1.5 bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
                    >
                      {roles.map((r) => (
                        <option key={r.id} value={r.id}>{r.name}</option>
                      ))}
                    </select>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
    )}
    </PlanGate>
  );
}
