import { useState, useEffect } from 'react';
import { Plus, Trash2, X, Check } from 'lucide-react';
import Card from '@/components/Card';
import Button from '@/components/Button';
import { api } from '@/lib/api';
import {
  Field, SectionTitle, inputClass, selectClass,
  TeamMember, OrgRole, DEFAULT_PERMISSIONS,
} from '@/components/settings/_shared';

export default function TeamTab() {
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [orgRoles, setOrgRoles] = useState<OrgRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [showInvite, setShowInvite] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRoleId, setInviteRoleId] = useState('role_member');
  const [inviteSent, setInviteSent] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState('');

  useEffect(() => {
    Promise.allSettled([
      api.get<Array<{ id: string; name: string; email: string; role: string; isOwner: boolean; joinedAt: string }>>('/team'),
      api.get<OrgRole[]>('/roles'),
    ]).then(([teamResult, rolesResult]) => {
      if (teamResult.status === 'fulfilled') {
        setTeam(teamResult.value.map((u) => ({
          id: u.id, name: u.name || u.email, email: u.email,
          role: u.role, isOwner: u.isOwner,
          joinedAt: u.joinedAt || '', lastActive: u.joinedAt || '',
        })));
      }
      if (rolesResult.status === 'fulfilled') {
        setOrgRoles(rolesResult.value);
        if (rolesResult.value.length) setInviteRoleId(rolesResult.value[0].id);
      }
    }).finally(() => setLoading(false));
  }, []);

  const roleMap = Object.fromEntries(orgRoles.map((r) => [r.id, r]));

  const handleInvite = () => {
    const email = inviteEmail.trim();
    if (!email || inviting) return;
    setInviting(true);
    setInviteError('');
    api.post<{ id: string; email: string; role: string }>('/team/invite', { email, roleId: inviteRoleId })
      .then((created) => {
        setTeam((t) => [...t, {
          id: created.id, name: created.email, email: created.email,
          role: created.role, isOwner: false, joinedAt: '', lastActive: '',
        }]);
        setInviteSent(true);
        setTimeout(() => {
          setInviteSent(false);
          setShowInvite(false);
          setInviteEmail('');
        }, 2000);
      })
      .catch((err) => {
        setInviteError(err?.message || 'Failed to send invitation. Please try again.');
      })
      .finally(() => setInviting(false));
  };

  const handleRemove = (id: string) => {
    api.delete(`/team/${id}`)
      .then(() => setTeam((t) => t.filter((m) => m.id !== id)))
      .catch(() => {});
  };

  const handleRoleChange = (id: string, roleId: string) => {
    api.put(`/team/${id}/role`, { role: roleId })
      .then(() => setTeam((t) => t.map((m) => (m.id === id ? { ...m, role: roleId } : m))))
      .catch(() => {});
  };

  const getInitials = (name: string) => name.split(' ').map((n) => n[0]).join('').toUpperCase();

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <div className="w-6 h-6 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Card className="p-6">
        <div className="flex items-center justify-between mb-5">
          <SectionTitle title="Team Members" subtitle={`${team.length} member${team.length !== 1 ? 's' : ''} with access to your organization`} />
          <Button onClick={() => setShowInvite(true)}>
            <Plus className="w-4 h-4 mr-2" />
            Invite Member
          </Button>
        </div>

        {showInvite && (
          <div className="mb-5 p-4 bg-primary-50 dark:bg-primary-900/20 border border-primary-200 dark:border-primary-800 rounded-lg">
            <div className="flex items-start justify-between mb-3">
              <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">Invite a team member</h3>
              <button onClick={() => { setShowInvite(false); setInviteError(''); }} className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300">
                <X className="w-4 h-4" />
              </button>
            </div>
            {inviteSent ? (
              <div className="flex items-center gap-2 text-success-600 dark:text-success-400 text-sm font-medium">
                <Check className="w-4 h-4" />
                Invitation sent to {inviteEmail}
              </div>
            ) : (
              <div className="flex items-end gap-3">
                <div className="flex-1">
                  <Field label="Email Address">
                    <input
                      type="email"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      placeholder="colleague@example.com"
                      className={inputClass}
                    />
                  </Field>
                </div>
                <div className="w-44">
                  <Field label="Role">
                    <select value={inviteRoleId} onChange={(e) => setInviteRoleId(e.target.value)} className={selectClass}>
                      {orgRoles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                    </select>
                  </Field>
                </div>
                <Button onClick={handleInvite} disabled={!inviteEmail.trim() || inviting}>
                  {inviting ? 'Sending…' : 'Send Invite'}
                </Button>
              </div>
            )}
            {inviteError && !inviteSent && (
              <p className="mt-2 text-xs font-medium text-danger-600 dark:text-danger-400">{inviteError}</p>
            )}
          </div>
        )}

        <div className="space-y-2">
          {team.map((member) => {
            const memberRole = roleMap[member.role];
            return (
              <div
                key={member.id}
                className="flex items-center gap-4 p-4 border border-neutral-200 dark:border-neutral-700 rounded-lg hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors"
              >
                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-primary-400 to-primary-600 flex items-center justify-center text-white text-sm font-bold flex-shrink-0">
                  {member.avatar ? (
                    <img src={member.avatar} className="w-full h-full rounded-full object-cover" />
                  ) : (
                    getInitials(member.name)
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{member.name}</p>
                    {member.isOwner && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-primary-100 text-primary-700 dark:bg-primary-900/40 dark:text-primary-300">
                        Owner
                      </span>
                    )}
                    {!member.isOwner && memberRole && (
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${memberRole.color}`}>
                        {memberRole.name}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">{member.email}</p>
                  {member.joinedAt && (
                    <p className="text-[10px] text-neutral-400 dark:text-neutral-500 mt-0.5">
                      Joined {new Date(member.joinedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 flex-shrink-0">
                  {!member.isOwner && (
                    <>
                      <select
                        value={member.role}
                        onChange={(e) => handleRoleChange(member.id, e.target.value)}
                        className="text-xs px-2 py-1.5 border border-neutral-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 focus:ring-1 focus:ring-primary-500 outline-none"
                      >
                        {orgRoles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                      </select>
                      <button
                        onClick={() => handleRemove(member.id)}
                        className="p-1.5 rounded hover:bg-danger-50 dark:hover:bg-danger-900/30 text-neutral-400 hover:text-danger-600 dark:hover:text-danger-400 transition-colors"
                        title="Remove member"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {orgRoles.length > 0 && (
        <Card className="p-6">
          <SectionTitle title="Role Permissions" subtitle="What each role can access — configure in the Roles tab" />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-700">
                  <th className="text-left py-2 pr-4 font-semibold text-neutral-700 dark:text-neutral-300">Permission</th>
                  {orgRoles.map((r) => (
                    <th key={r.id} className={`text-center py-2 px-3 font-semibold text-xs ${r.color.split(' ').filter(c => c.startsWith('text-')).join(' ')}`}>
                      {r.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {Object.entries(DEFAULT_PERMISSIONS).map(([key, label]) => (
                  <tr key={key}>
                    <td className="py-2 pr-4 text-neutral-600 dark:text-neutral-400 text-xs">{label}</td>
                    {orgRoles.map((r) => (
                      <td key={r.id} className="py-2 px-3 text-center">
                        {r.permissions[key] ? (
                          <Check className="w-3.5 h-3.5 text-success-600 dark:text-success-400 mx-auto" />
                        ) : (
                          <span className="text-neutral-300 dark:text-neutral-600 text-base leading-none">—</span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
