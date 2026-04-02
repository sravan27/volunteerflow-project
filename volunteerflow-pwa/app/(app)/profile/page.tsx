'use client';

import { useState } from 'react';
import { useProfile, useUpdateProfile, useBadges } from '@/hooks/useProfile';
import { useLogout } from '@/hooks/useAuth';
import { subscribeToPush } from '@/lib/push';
import { Skeleton } from '@/components/Skeleton';
import BadgeDisplay from '@/components/BadgeDisplay';
import { User, Phone, Clock, Bell, LogOut, Edit2, Check, X } from 'lucide-react';

export default function ProfilePage() {
  const { data: profile, isLoading } = useProfile();
  const { data: badges } = useBadges();
  const { mutate: update, isPending: saving } = useUpdateProfile();
  const logout = useLogout();

  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    phone: '',
    emergencyContactName: '',
    emergencyContactPhone: '',
  });
  const [pushStatus, setPushStatus] = useState<'idle' | 'pending' | 'done' | 'denied'>('idle');

  function startEdit() {
    setForm({
      firstName: profile?.firstName ?? '',
      lastName:  profile?.lastName  ?? '',
      phone:     profile?.phone     ?? '',
      emergencyContactName:  '',
      emergencyContactPhone: '',
    });
    setEditing(true);
  }

  function saveEdit() {
    update(form, { onSuccess: () => setEditing(false) });
  }

  async function handlePushSubscribe() {
    setPushStatus('pending');
    const ok = await subscribeToPush();
    setPushStatus(ok ? 'done' : 'denied');
  }

  if (isLoading) {
    return (
      <div className="px-4 py-6 space-y-4">
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-40 rounded-2xl" />
        <Skeleton className="h-32 rounded-2xl" />
      </div>
    );
  }

  return (
    <div className="min-h-full px-4 py-6 space-y-4">
      {/* Profile card */}
      <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-gray-100">
        <div className="flex items-start gap-4">
          {/* Avatar initials */}
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-blue-100 text-2xl font-bold text-blue-600">
            {(profile?.name ?? 'V')[0].toUpperCase()}
          </div>

          <div className="flex-1 min-w-0">
            {!editing ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="truncate text-lg font-bold text-gray-900">
                    {profile?.name}
                  </h2>
                  <button
                    onClick={startEdit}
                    className="shrink-0 rounded-lg p-1.5 text-gray-400 hover:bg-gray-100"
                    aria-label="Edit profile"
                  >
                    <Edit2 className="h-4 w-4" />
                  </button>
                </div>
                <p className="text-sm text-gray-500">{profile?.email}</p>
                {profile?.phone && (
                  <p className="mt-1 flex items-center gap-1 text-xs text-gray-400">
                    <Phone className="h-3 w-3" /> {profile.phone}
                  </p>
                )}
              </>
            ) : (
              <div className="space-y-2 w-full">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={form.firstName}
                    onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                    placeholder="First name"
                    className="w-full rounded-lg border border-gray-200 px-3 py-1.5 text-sm outline-none focus:border-blue-500"
                  />
                  <input
                    type="text"
                    value={form.lastName}
                    onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                    placeholder="Last name"
                    className="w-full rounded-lg border border-gray-200 px-3 py-1.5 text-sm outline-none focus:border-blue-500"
                  />
                </div>
                <input
                  type="tel"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="Phone"
                  className="w-full rounded-lg border border-gray-200 px-3 py-1.5 text-sm outline-none focus:border-blue-500"
                />
                <input
                  type="text"
                  value={form.emergencyContactName}
                  onChange={(e) => setForm({ ...form, emergencyContactName: e.target.value })}
                  placeholder="Emergency contact name"
                  className="w-full rounded-lg border border-gray-200 px-3 py-1.5 text-sm outline-none focus:border-blue-500"
                />
                <input
                  type="tel"
                  value={form.emergencyContactPhone}
                  onChange={(e) => setForm({ ...form, emergencyContactPhone: e.target.value })}
                  placeholder="Emergency contact phone"
                  className="w-full rounded-lg border border-gray-200 px-3 py-1.5 text-sm outline-none focus:border-blue-500"
                />
                <div className="flex gap-2">
                  <button
                    onClick={saveEdit}
                    disabled={saving}
                    className="flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5" /> Save
                  </button>
                  <button
                    onClick={() => setEditing(false)}
                    className="flex items-center gap-1 rounded-lg bg-gray-100 px-3 py-1.5 text-xs font-semibold text-gray-700"
                  >
                    <X className="h-3.5 w-3.5" /> Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3">
        <div className="flex items-center gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-100">
          <Clock className="h-5 w-5 text-blue-600" />
          <div>
            <p className="text-lg font-bold text-gray-900">{profile?.totalHours ?? 0}</p>
            <p className="text-xs text-gray-500">Total hours</p>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-100">
          <User className="h-5 w-5 text-purple-600" />
          <div>
            <p className="text-lg font-bold text-gray-900">{badges?.length ?? 0}</p>
            <p className="text-xs text-gray-500">Badges earned</p>
          </div>
        </div>
      </div>

      {/* Badges */}
      {badges && badges.length > 0 && (
        <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-100">
          <h3 className="mb-3 text-sm font-semibold text-gray-700">Badges</h3>
          <div className="flex flex-wrap gap-2">
            {badges.map((b) => (
              <BadgeDisplay key={b.id} badge={b} />
            ))}
          </div>
        </div>
      )}

      {/* Push notifications */}
      <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-100">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-gray-500" />
            <span className="text-sm font-medium text-gray-700">Push notifications</span>
          </div>
          {pushStatus === 'idle' && (
            <button
              onClick={handlePushSubscribe}
              className="rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-600"
            >
              Enable
            </button>
          )}
          {pushStatus === 'pending' && (
            <span className="text-xs text-gray-400">Enabling…</span>
          )}
          {pushStatus === 'done' && (
            <span className="text-xs font-semibold text-green-600">Enabled</span>
          )}
          {pushStatus === 'denied' && (
            <span className="text-xs text-red-500">Permission denied</span>
          )}
        </div>
      </div>

      {/* Logout */}
      <button
        onClick={logout}
        className="flex w-full items-center justify-center gap-2 rounded-2xl border border-red-100 bg-red-50 py-3.5 text-sm font-semibold text-red-600 transition active:scale-95"
      >
        <LogOut className="h-4 w-4" />
        Sign out
      </button>
    </div>
  );
}
