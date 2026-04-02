import React from 'react';
import { Check, Save } from 'lucide-react';
import Button from '@/components/Button';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: string;
  isOwner?: boolean;
  avatar?: string;
  joinedAt: string;
  lastActive: string;
}

export interface OrgRole {
  id: string;
  name: string;
  description: string;
  color: string;
  permissions: Record<string, boolean>;
  isSystem: boolean;
  sortOrder: number;
}

// ─── Constants ────────────────────────────────────────────────────────────────

export const TIMEZONES = [
  'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles',
  'America/Anchorage', 'Pacific/Honolulu', 'Europe/London', 'Europe/Paris',
  'Asia/Tokyo', 'Australia/Sydney',
];

export const LANGUAGES = ['English (US)', 'English (UK)', 'Español', 'Français', 'Deutsch', 'Português'];

// ─── Permissions ─────────────────────────────────────────────────────────────

export const DEFAULT_PERMISSIONS: Record<string, string> = {
  manage_volunteers: 'Manage volunteers (add, edit, delete)',
  view_volunteers: 'View volunteer profiles',
  manage_events: 'Manage events (create, edit, delete)',
  view_events: 'View events',
  manage_applications: 'Review & action applications',
  manage_hours: 'Log & approve hours',
  view_hours: 'View hours reports',
  manage_messages: 'Send messages & manage templates',
  manage_files: 'Upload & manage files',
  view_files: 'View files',
  manage_import: 'Import data',
  manage_badges: 'Issue & revoke badges',
  view_audit: 'View audit log',
  manage_settings: 'Change organization settings',
  manage_billing: 'Manage billing & subscription',
  manage_team: 'Invite & manage team members',
};

// ─── Shared CSS class strings ─────────────────────────────────────────────────

export const inputClass =
  'w-full px-3 py-2.5 text-sm border border-neutral-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none placeholder-neutral-400 dark:placeholder-neutral-500 transition-colors';

export const selectClass =
  'w-full px-3 py-2.5 text-sm border border-neutral-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none transition-colors';

// ─── Shared Helper Components ─────────────────────────────────────────────────

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">{label}</label>
      {children}
      {hint && <p className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400">{hint}</p>}
    </div>
  );
}

export function SectionTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="mb-5">
      <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">{title}</h2>
      {subtitle && <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">{subtitle}</p>}
    </div>
  );
}

export function Toggle({ checked, onChange }: { checked: boolean; onChange: () => void }) {
  return (
    <button
      onClick={onChange}
      className={`relative w-11 h-6 rounded-full transition-colors flex-shrink-0 ${
        checked ? 'bg-primary-600 dark:bg-primary-500' : 'bg-neutral-300 dark:bg-neutral-600'
      }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${
          checked ? 'translate-x-5' : ''
        }`}
      />
    </button>
  );
}

export function SaveBanner({ saved, onSave, saving }: { saved: boolean; onSave: () => void; saving?: boolean }) {
  return (
    <div className="flex items-center justify-end gap-3 pt-4 border-t border-neutral-100 dark:border-neutral-700 mt-6">
      {saved && (
        <span className="text-sm text-success-600 dark:text-success-400 flex items-center gap-1.5">
          <Check className="w-4 h-4" />
          Saved successfully
        </span>
      )}
      <Button onClick={onSave} disabled={saving}>
        {saving ? (
          <><span className="w-4 h-4 mr-2 border-2 border-white border-t-transparent rounded-full animate-spin inline-block" />Saving…</>
        ) : (
          <><Save className="w-4 h-4 mr-2" />Save Changes</>
        )}
      </Button>
    </div>
  );
}
