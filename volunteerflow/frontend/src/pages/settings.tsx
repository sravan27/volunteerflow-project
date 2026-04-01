import { useState, useRef, useEffect, useCallback } from 'react';
import { useRouter } from 'next/router';
import dynamic from 'next/dynamic';

const QRCodeSVG = dynamic(() => import('qrcode.react').then(m => ({ default: m.QRCodeSVG })), { ssr: false });
import Head from 'next/head';
import Layout from '@/components/Layout';
import Card from '@/components/Card';
import Button from '@/components/Button';
import { useTheme } from '@/context/ThemeContext';
import { usePlan } from '@/context/usePlan';
import { api } from '@/lib/api';
import { PLANS, PlanId, BillingCycle, PlanFeatures, getYearlySavings, FeatureKey } from '@/lib/pricing.config';
import {
  Building2,
  Bell,
  Shield,
  Palette,
  Users,
  CreditCard,
  Database,
  Upload,
  Save,
  X,
  Check,
  Sun,
  Moon,
  Monitor,
  Globe,
  Mail,
  Smartphone,
  ChevronRight,
  AlertTriangle,
  Eye,
  EyeOff,
  Plus,
  Trash2,
  Edit,
  Copy,
  ExternalLink,
  Paintbrush,
  Puzzle,
  KeyRound,
  CheckCircle2,
  MapPin,
  Lock,
  Code,
  RefreshCw,
  AlertCircle,
  Clock,
  LogIn,
  Zap,
  FileCheck2,
  ChevronDown,
  Crown,
  MessageSquare,
  Send,
  AlarmCheck,
  Target,
} from 'lucide-react';

import { PlanGate } from '@/components/PlanGate';
const PaymentGatewayModal = dynamic(() => import('@/components/PaymentGatewayModal'), { ssr: false });

// ─── Types ────────────────────────────────────────────────────────────────────

type SettingsTab =
  | 'organization'
  | 'team'
  | 'roles'
  | 'locations'
  | 'notifications'
  | 'messaging'
  | 'appearance'
  | 'security'
  | 'billing'
  | 'data'
  | 'integrations'
  | 'api'
  | 'waivers'
  | 'sso';

interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: string;
  isOwner?: boolean;
  avatar?: string;
  joinedAt: string;
  lastActive: string;
}

interface OrgRole {
  id: string;
  name: string;
  description: string;
  color: string;
  permissions: Record<string, boolean>;
  isSystem: boolean;
  sortOrder: number;
}

const TIMEZONES = [
  'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles',
  'America/Anchorage', 'Pacific/Honolulu', 'Europe/London', 'Europe/Paris',
  'Asia/Tokyo', 'Australia/Sydney',
];

const LANGUAGES = ['English (US)', 'English (UK)', 'Español', 'Français', 'Deutsch', 'Português'];

// ─── Helpers ──────────────────────────────────────────────────────────────────

const inputClass =
  'w-full px-3 py-2.5 text-sm border border-neutral-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none placeholder-neutral-400 dark:placeholder-neutral-500 transition-colors';

const selectClass =
  'w-full px-3 py-2.5 text-sm border border-neutral-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none transition-colors';

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">{label}</label>
      {children}
      {hint && <p className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400">{hint}</p>}
    </div>
  );
}

function SectionTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="mb-5">
      <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">{title}</h2>
      {subtitle && <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">{subtitle}</p>}
    </div>
  );
}

function Toggle({ checked, onChange }: { checked: boolean; onChange: () => void }) {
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

function SaveBanner({ saved, onSave, saving }: { saved: boolean; onSave: () => void; saving?: boolean }) {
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

// ─── Tab: Organization ────────────────────────────────────────────────────────

function OrganizationTab() {
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({
    orgName: '',
    website: '',
    orgEmail: '',
    phone: '',
    address: '',
    timezone: 'America/New_York',
    language: 'English (US)',
    description: '',
    taxId: '',
  });

  // Logo & identity (moved from Branding tab)
  const [logoPreview, setLogoPreview] = useState('');
  const logoRef = useRef<HTMLInputElement>(null);
  const [brandingForm, setBrandingForm] = useState({
    portalName: '', subdomain: '',
    primaryColor: '#10b981', accentColor: '#0d9488',
    welcomeHeading: '', welcomeSubtext: '', footerText: '', showPoweredBy: true,
  });
  const [skillsMatchingEnabled, setSkillsMatchingEnabled] = useState(false);
  const [onboardingWorkflowEnabled, setOnboardingWorkflowEnabled] = useState(false);
  const [referenceChecksEnabled, setReferenceChecksEnabled] = useState(false);
  const [orientationTrackingEnabled, setOrientationTrackingEnabled] = useState(false);
  const [publicBoardEnabled, setPublicBoardEnabled] = useState(false);
  const [mapViewEnabled, setMapViewEnabled] = useState(false);
  const [embeddableWidgetEnabled, setEmbeddableWidgetEnabled] = useState(false);
  const [incidentReportingEnabled, setIncidentReportingEnabled] = useState(false);
  const [healthCertsEnabled, setHealthCertsEnabled] = useState(false);
  const [insuranceCertsEnabled, setInsuranceCertsEnabled] = useState(false);
  const [hipaaModeEnabled, setHipaaModeEnabled] = useState(false);
  const [showHipaaConfirm, setShowHipaaConfirm] = useState(false);
  const [orgId, setOrgId] = useState('');
  const [savingFeatures, setSavingFeatures] = useState(false);
  const [widgetCopied, setWidgetCopied] = useState(false);

  // Orientation sessions
  interface OrientationSession { id: string; title: string; description: string; isRequired: boolean; sortOrder: number; }
  const [orientationSessions, setOrientationSessions] = useState<OrientationSession[]>([]);
  const [newSessionTitle, setNewSessionTitle] = useState('');
  const [newSessionRequired, setNewSessionRequired] = useState(true);
  const [addingSession, setAddingSession] = useState(false);
  const [deletingSessionId, setDeletingSessionId] = useState<string | null>(null);

  // Org goals
  interface OrgGoal { id: string; title: string; targetHours: number; period: string; isActive: boolean; }
  const [orgGoals, setOrgGoals] = useState<OrgGoal[]>([]);
  const [newGoalTitle, setNewGoalTitle] = useState('');
  const [newGoalHours, setNewGoalHours] = useState('');
  const [newGoalPeriod, setNewGoalPeriod] = useState('this_year');
  const [addingGoal, setAddingGoal] = useState(false);
  const [deletingGoalId, setDeletingGoalId] = useState<string | null>(null);

  // Onboarding task templates
  interface OnboardingTask { id: string; title: string; description: string; required: boolean; sortOrder: number; }
  const [onboardingTasks, setOnboardingTasks] = useState<OnboardingTask[]>([]);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskRequired, setNewTaskRequired] = useState(true);
  const [addingTask, setAddingTask] = useState(false);
  const [deletingTaskId, setDeletingTaskId] = useState<string | null>(null);

  useEffect(() => {
    Promise.allSettled([
      api.get<Record<string, string>>('/settings'),
      api.get<{
        portalName: string; subdomain: string; primaryColor: string; accentColor: string;
        welcomeHeading: string; welcomeSubtext: string; footerText: string;
        showPoweredBy: boolean; logoBase64: string;
      }>('/branding'),
      api.get<{ data: { skillsMatchingEnabled: boolean } }>('/settings/features'),
    ]).then(([settingsResult, brandingResult, featuresResult]) => {
      if (settingsResult.status === 'fulfilled') {
        const data = settingsResult.value;
        setForm((f) => ({
          ...f,
          orgName:     data.orgName     || '',
          website:     data.website     || '',
          orgEmail:    data.orgEmail    || '',
          phone:       data.phone       || '',
          address:     data.address     || '',
          timezone:    data.timezone    || 'America/New_York',
          language:    data.language    || 'English (US)',
          description: data.description || '',
          taxId:       data.taxId       || '',
        }));
        // Logo is stored in settings (no plan gate) — load it here
        if ((data as any).logoBase64) setLogoPreview((data as any).logoBase64);
      }
      if (brandingResult.status === 'fulfilled') {
        const d = brandingResult.value;
        setBrandingForm({
          portalName: d.portalName, subdomain: d.subdomain, primaryColor: d.primaryColor,
          accentColor: d.accentColor, welcomeHeading: d.welcomeHeading,
          welcomeSubtext: d.welcomeSubtext, footerText: d.footerText, showPoweredBy: d.showPoweredBy,
        });
      }
      if (featuresResult.status === 'fulfilled') {
        const fd = (featuresResult.value as any)?.data ?? {};
        setSkillsMatchingEnabled(fd.skillsMatchingEnabled === true);
        setReferenceChecksEnabled(fd.referenceChecksEnabled === true);
        setPublicBoardEnabled(fd.publicBoardEnabled === true);
        setMapViewEnabled(fd.mapViewEnabled === true);
        setEmbeddableWidgetEnabled(fd.embeddableWidgetEnabled === true);
        setIncidentReportingEnabled(fd.incidentReportingEnabled === true);
        setHealthCertsEnabled(fd.healthCertsEnabled === true);
        setInsuranceCertsEnabled(fd.insuranceCertsEnabled === true);
        setHipaaModeEnabled(fd.hipaaModeEnabled === true);
        if (fd.orgId) setOrgId(fd.orgId);
        api.get<{ data: OrgGoal[] }>('/settings/goals')
          .then((r) => setOrgGoals((r as any)?.data ?? []))
          .catch(() => {});
        const orientationOn = fd.orientationTrackingEnabled === true;
        setOrientationTrackingEnabled(orientationOn);
        if (orientationOn) {
          api.get<{ data: OrientationSession[] }>('/settings/orientation-sessions')
            .then((r) => setOrientationSessions((r as any)?.data ?? []))
            .catch(() => {});
        }
        const onboardingOn = fd.onboardingWorkflowEnabled === true;
        setOnboardingWorkflowEnabled(onboardingOn);
        if (onboardingOn) {
          api.get<{ data: OnboardingTask[] }>('/settings/onboarding-tasks')
            .then((r) => setOnboardingTasks((r as any)?.data ?? []))
            .catch(() => {});
        }
      }
    }).finally(() => setLoading(false));
  }, []);

  const set = (k: string) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const MAX = 512;
      const scale = Math.min(1, MAX / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
      setLogoPreview(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.src = objectUrl;
  };

  const handleSave = async () => {
    setSaving(true);
    setSaveError('');
    try {
      // Logo is saved via /settings (no plan gate) so it always persists
      await api.put('/settings', { ...form, logoBase64: logoPreview });
      // Branding (portal content/colors) is best-effort; silently ignored on plans without access
      await api.put('/branding', brandingForm).catch(() => {});
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err: unknown) {
      setSaveError((err as { message?: string })?.message || 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleSkillsMatching = async () => {
    const next = !skillsMatchingEnabled;
    setSkillsMatchingEnabled(next);
    setSavingFeatures(true);
    try {
      await api.put('/settings/features', { skillsMatchingEnabled: next });
    } catch {
      setSkillsMatchingEnabled(!next);
    } finally {
      setSavingFeatures(false);
    }
  };

  const handleToggleOrientationTracking = async () => {
    const next = !orientationTrackingEnabled;
    setOrientationTrackingEnabled(next);
    setSavingFeatures(true);
    try {
      await api.put('/settings/features', { orientationTrackingEnabled: next });
      if (next && orientationSessions.length === 0) {
        const r = await api.get<{ data: OrientationSession[] }>('/settings/orientation-sessions');
        setOrientationSessions((r as any)?.data ?? []);
      }
    } catch {
      setOrientationTrackingEnabled(!next);
    } finally {
      setSavingFeatures(false);
    }
  };

  const handleAddOrientationSession = async () => {
    if (!newSessionTitle.trim()) return;
    setAddingSession(true);
    try {
      const r = await api.post<{ data: OrientationSession }>('/settings/orientation-sessions', {
        title: newSessionTitle.trim(), isRequired: newSessionRequired,
      });
      setOrientationSessions((s) => [...s, (r as any).data]);
      setNewSessionTitle('');
    } catch { /* ignore */ } finally { setAddingSession(false); }
  };

  const handleDeleteOrientationSession = async (sessionId: string) => {
    setDeletingSessionId(sessionId);
    try {
      await api.delete(`/settings/orientation-sessions/${sessionId}`);
      setOrientationSessions((s) => s.filter((t) => t.id !== sessionId));
    } catch { /* ignore */ } finally { setDeletingSessionId(null); }
  };

  const handleAddGoal = async () => {
    const hours = parseInt(newGoalHours, 10);
    if (!newGoalTitle.trim() || !hours || hours <= 0) return;
    setAddingGoal(true);
    try {
      const r = await api.post<{ data: OrgGoal }>('/settings/goals', {
        title: newGoalTitle.trim(), targetHours: hours, period: newGoalPeriod,
      });
      setOrgGoals((g) => [...g, (r as any).data]);
      setNewGoalTitle('');
      setNewGoalHours('');
    } catch { /* ignore */ } finally { setAddingGoal(false); }
  };

  const handleDeleteGoal = async (goalId: string) => {
    setDeletingGoalId(goalId);
    try {
      await api.delete(`/settings/goals/${goalId}`);
      setOrgGoals((g) => g.filter((x) => x.id !== goalId));
    } catch { /* ignore */ } finally { setDeletingGoalId(null); }
  };

  const handleToggleReferenceChecks = async () => {
    const next = !referenceChecksEnabled;
    setReferenceChecksEnabled(next);
    setSavingFeatures(true);
    try {
      await api.put('/settings/features', { referenceChecksEnabled: next });
    } catch {
      setReferenceChecksEnabled(!next);
    } finally {
      setSavingFeatures(false);
    }
  };

  const handleToggleOnboardingWorkflow = async () => {
    const next = !onboardingWorkflowEnabled;
    setOnboardingWorkflowEnabled(next);
    setSavingFeatures(true);
    try {
      await api.put('/settings/features', { onboardingWorkflowEnabled: next });
      if (next && onboardingTasks.length === 0) {
        const r = await api.get<{ data: OnboardingTask[] }>('/settings/onboarding-tasks');
        setOnboardingTasks((r as any)?.data ?? []);
      }
    } catch {
      setOnboardingWorkflowEnabled(!next);
    } finally {
      setSavingFeatures(false);
    }
  };

  const handleTogglePublicBoard = async () => {
    const next = !publicBoardEnabled;
    setPublicBoardEnabled(next);
    setSavingFeatures(true);
    try {
      await api.put('/settings/features', { publicBoardEnabled: next });
    } catch { setPublicBoardEnabled(!next); } finally { setSavingFeatures(false); }
  };

  const handleToggleMapView = async () => {
    const next = !mapViewEnabled;
    setMapViewEnabled(next);
    setSavingFeatures(true);
    try {
      await api.put('/settings/features', { mapViewEnabled: next });
    } catch { setMapViewEnabled(!next); } finally { setSavingFeatures(false); }
  };

  const handleToggleEmbeddableWidget = async () => {
    const next = !embeddableWidgetEnabled;
    setEmbeddableWidgetEnabled(next);
    setSavingFeatures(true);
    try {
      await api.put('/settings/features', { embeddableWidgetEnabled: next });
    } catch { setEmbeddableWidgetEnabled(!next); } finally { setSavingFeatures(false); }
  };

  const handleToggleIncidentReporting = async () => {
    const next = !incidentReportingEnabled;
    setIncidentReportingEnabled(next);
    setSavingFeatures(true);
    try {
      await api.put('/settings/features', { incidentReportingEnabled: next });
    } catch { setIncidentReportingEnabled(!next); } finally { setSavingFeatures(false); }
  };

  const handleToggleHealthCerts = async () => {
    const next = !healthCertsEnabled;
    setHealthCertsEnabled(next);
    setSavingFeatures(true);
    try {
      await api.put('/settings/features', { healthCertsEnabled: next });
    } catch { setHealthCertsEnabled(!next); } finally { setSavingFeatures(false); }
  };

  const handleToggleInsuranceCerts = async () => {
    const next = !insuranceCertsEnabled;
    setInsuranceCertsEnabled(next);
    setSavingFeatures(true);
    try {
      await api.put('/settings/features', { insuranceCertsEnabled: next });
    } catch { setInsuranceCertsEnabled(!next); } finally { setSavingFeatures(false); }
  };

  const handleToggleHipaaMode = async (confirmed = false) => {
    if (!hipaaModeEnabled && !confirmed) {
      setShowHipaaConfirm(true);
      return;
    }
    setShowHipaaConfirm(false);
    const next = !hipaaModeEnabled;
    setHipaaModeEnabled(next);
    setSavingFeatures(true);
    try {
      await api.put('/settings/features', { hipaaModeEnabled: next });
    } catch { setHipaaModeEnabled(!next); } finally { setSavingFeatures(false); }
  };

  const handleAddOnboardingTask = async () => {
    if (!newTaskTitle.trim()) return;
    setAddingTask(true);
    try {
      const r = await api.post<{ data: OnboardingTask }>('/settings/onboarding-tasks', {
        title: newTaskTitle.trim(), required: newTaskRequired,
      });
      setOnboardingTasks((t) => [...t, (r as any).data]);
      setNewTaskTitle('');
      setNewTaskRequired(true);
    } catch { /* ignore */ } finally {
      setAddingTask(false);
    }
  };

  const handleDeleteOnboardingTask = async (id: string) => {
    setDeletingTaskId(id);
    try {
      await api.delete(`/settings/onboarding-tasks/${id}`);
      setOnboardingTasks((t) => t.filter((x) => x.id !== id));
    } catch { /* ignore */ } finally {
      setDeletingTaskId(null);
    }
  };

  const handleToggleTaskRequired = async (task: OnboardingTask) => {
    const updated = { ...task, required: !task.required };
    setOnboardingTasks((t) => t.map((x) => x.id === task.id ? updated : x));
    try {
      await api.put(`/settings/onboarding-tasks/${task.id}`, {
        title: task.title, description: task.description,
        required: updated.required, sortOrder: task.sortOrder,
      });
    } catch {
      setOnboardingTasks((t) => t.map((x) => x.id === task.id ? task : x)); // revert
    }
  };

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
        <SectionTitle title="Organization Identity" subtitle="Your organization's basic information." />
        <div className="space-y-4 mb-6 pb-6 border-b border-neutral-100 dark:border-neutral-700">
          <Field label="Organization Name">
            <input type="text" value={form.orgName} onChange={(e) => set('orgName')(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Description">
            <textarea
              value={form.description}
              onChange={(e) => set('description')(e.target.value)}
              rows={3}
              className={inputClass + ' resize-none'}
            />
          </Field>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Website">
            <div className="relative">
              <Globe className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
              <input type="url" value={form.website} onChange={(e) => set('website')(e.target.value)} className={inputClass + ' !pl-9'} />
            </div>
          </Field>
          <Field label="Contact Email">
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
              <input type="email" value={form.orgEmail} onChange={(e) => set('orgEmail')(e.target.value)} className={inputClass + ' !pl-9'} />
            </div>
          </Field>
          <Field label="Phone Number">
            <input type="tel" value={form.phone} onChange={(e) => set('phone')(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Tax ID / EIN" hint="Used for donation receipts and legal documents">
            <input type="text" value={form.taxId} onChange={(e) => set('taxId')(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Address" hint="Shown on event listings and volunteer communications">
            <input type="text" value={form.address} onChange={(e) => set('address')(e.target.value)} className={inputClass} />
          </Field>
        </div>
      </Card>

      <PlanGate feature="custom_branding">
        <Card className="p-6">
          <SectionTitle title="Logo & Identity" subtitle="Customize how your organization appears in the volunteer portal" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div>
              <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-3">Organization Logo</label>
              <div
                onClick={() => logoRef.current?.click()}
                className="flex flex-col items-center justify-center border-2 border-dashed border-neutral-200 dark:border-neutral-700 rounded-xl p-6 cursor-pointer hover:border-primary-300 dark:hover:border-primary-700 transition-colors"
              >
                {logoPreview ? (
                  <img src={logoPreview} alt="Logo" className="max-h-20 object-contain mb-2" />
                ) : (
                  <>
                    <Upload className="w-8 h-8 text-neutral-300 dark:text-neutral-600 mb-2" />
                    <p className="text-sm font-medium text-neutral-600 dark:text-neutral-400">Upload logo</p>
                    <p className="text-xs text-neutral-400 mt-1">PNG or SVG · 400×100px recommended</p>
                  </>
                )}
                <input ref={logoRef} type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
              </div>
              {logoPreview && (
                <button onClick={() => setLogoPreview('')} className="mt-2 text-xs text-danger-500 dark:text-danger-400 hover:underline flex items-center gap-1">
                  <X className="w-3 h-3" /> Remove logo
                </button>
              )}
            </div>
            <div className="space-y-4">
              <Field label="Portal Name">
                <input
                  type="text"
                  value={brandingForm.portalName}
                  placeholder="e.g. Green Future Volunteer Hub"
                  onChange={(e) => setBrandingForm((b) => ({ ...b, portalName: e.target.value }))}
                  className={inputClass}
                />
              </Field>
              <Field label="Portal URL Subdomain" hint={brandingForm.subdomain ? `Volunteers will visit: ${brandingForm.subdomain}.volunteerflow.app` : 'Choose a unique subdomain for your volunteer portal'}>
                <div className="flex items-center border border-neutral-300 dark:border-neutral-600 rounded-lg overflow-hidden bg-white dark:bg-neutral-700">
                  <span className="px-3 py-2.5 text-sm text-neutral-400 bg-neutral-50 dark:bg-neutral-800 border-r border-neutral-200 dark:border-neutral-600 whitespace-nowrap">https://</span>
                  <input
                    type="text"
                    value={brandingForm.subdomain}
                    placeholder="your-org-name"
                    onChange={(e) => setBrandingForm((b) => ({ ...b, subdomain: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') }))}
                    className="flex-1 px-3 py-2.5 text-sm bg-transparent text-neutral-900 dark:text-neutral-100 outline-none"
                  />
                  <span className="px-3 py-2.5 text-sm text-neutral-400 bg-neutral-50 dark:bg-neutral-800 border-l border-neutral-200 dark:border-neutral-600 whitespace-nowrap">.volunteerflow.app</span>
                </div>
              </Field>
            </div>
          </div>
        </Card>
      </PlanGate>

      <Card className="p-6">
        <SectionTitle title="Regional Settings" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Timezone">
            <select value={form.timezone} onChange={(e) => set('timezone')(e.target.value)} className={selectClass}>
              {TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>{tz.replace('_', ' ')}</option>
              ))}
            </select>
          </Field>
          <Field label="Language">
            <select value={form.language} onChange={(e) => set('language')(e.target.value)} className={selectClass}>
              {LANGUAGES.map((l) => (
                <option key={l} value={l}>{l}</option>
              ))}
            </select>
          </Field>
        </div>
      </Card>

      <Card className="p-6">
        <SectionTitle title="Features" subtitle="Enable or disable optional platform features for your organization." />
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-primary-100 dark:bg-primary-900/40 flex items-center justify-center flex-shrink-0 mt-0.5">
                <Zap className="w-4 h-4 text-primary-600 dark:text-primary-400" />
              </div>
              <div>
                <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">Skills &amp; Interest Matching</p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Auto-suggest volunteers for events based on their skills and tags matching the event&apos;s tags.
                </p>
              </div>
            </div>
            <Toggle checked={skillsMatchingEnabled} onChange={handleToggleSkillsMatching} />
          </div>
          <div className="border-t border-neutral-100 dark:border-neutral-700 pt-4 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-success-100 dark:bg-success-900/40 flex items-center justify-center flex-shrink-0 mt-0.5">
                <CheckCircle2 className="w-4 h-4 text-success-600 dark:text-success-400" />
              </div>
              <div>
                <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">Onboarding Workflow</p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Require volunteers to complete a checklist of tasks before they become active. Configure tasks below.
                </p>
              </div>
            </div>
            <Toggle checked={onboardingWorkflowEnabled} onChange={handleToggleOnboardingWorkflow} />
          </div>
          <div className="border-t border-neutral-100 dark:border-neutral-700 pt-4 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-violet-100 dark:bg-violet-900/40 flex items-center justify-center flex-shrink-0 mt-0.5">
                <Users className="w-4 h-4 text-violet-600 dark:text-violet-400" />
              </div>
              <div>
                <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">Reference Checks</p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Collect and track reference contacts for volunteers. Log outreach status and notes on each reference.
                </p>
              </div>
            </div>
            <Toggle checked={referenceChecksEnabled} onChange={handleToggleReferenceChecks} />
          </div>
          <div className="border-t border-neutral-100 dark:border-neutral-700 pt-4 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-900/40 flex items-center justify-center flex-shrink-0 mt-0.5">
                <AlarmCheck className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              </div>
              <div>
                <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">Orientation &amp; Induction Tracking</p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Track attendance at orientation and induction sessions, separate from online training courses.
                </p>
              </div>
            </div>
            <Toggle checked={orientationTrackingEnabled} onChange={handleToggleOrientationTracking} />
          </div>
          <div className="border-t border-neutral-100 dark:border-neutral-700 pt-4 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-sky-100 dark:bg-sky-900/40 flex items-center justify-center flex-shrink-0 mt-0.5">
                <Globe className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              </div>
              <div>
                <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">Public Opportunity Board</p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Publish a searchable, public-facing listing of open volunteer roles — no login required.
                </p>
              </div>
            </div>
            <Toggle checked={publicBoardEnabled} onChange={handleTogglePublicBoard} />
          </div>
          {publicBoardEnabled && (
            <div className="border-t border-neutral-100 dark:border-neutral-700 pt-4 flex items-center justify-between gap-4 pl-11">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-emerald-100 dark:bg-emerald-900/40 flex items-center justify-center flex-shrink-0 mt-0.5">
                  <MapPin className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                </div>
                <div>
                  <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">Map View</p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                    Let visitors switch to a map showing event locations (requires lat/lng set on events).
                  </p>
                </div>
              </div>
              <Toggle checked={mapViewEnabled} onChange={handleToggleMapView} />
            </div>
          )}
          <div className="border-t border-neutral-100 dark:border-neutral-700 pt-4 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-purple-100 dark:bg-purple-900/40 flex items-center justify-center flex-shrink-0 mt-0.5">
                <Code className="w-4 h-4 text-purple-600 dark:text-purple-400" />
              </div>
              <div>
                <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">Embeddable Widget</p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Generate an iframe snippet you can paste on your own website to show open opportunities.
                </p>
              </div>
            </div>
            <Toggle checked={embeddableWidgetEnabled} onChange={handleToggleEmbeddableWidget} />
          </div>
          {/* ── Compliance ── */}
          <div className="border-t border-neutral-100 dark:border-neutral-700 pt-4 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-red-100 dark:bg-red-900/40 flex items-center justify-center flex-shrink-0 mt-0.5">
                <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400" />
              </div>
              <div>
                <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">Incident Reporting</p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Allow staff to log volunteer injuries and incidents with severity, description, and follow-up tracking.
                </p>
              </div>
            </div>
            <Toggle checked={incidentReportingEnabled} onChange={handleToggleIncidentReporting} />
          </div>
          <div className="border-t border-neutral-100 dark:border-neutral-700 pt-4 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-teal-100 dark:bg-teal-900/40 flex items-center justify-center flex-shrink-0 mt-0.5">
                <FileCheck2 className="w-4 h-4 text-teal-600 dark:text-teal-400" />
              </div>
              <div>
                <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">Vaccination &amp; Health Certifications</p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Track vaccine records, health screenings, and certifications with expiry date reminders.
                </p>
              </div>
            </div>
            <Toggle checked={healthCertsEnabled} onChange={handleToggleHealthCerts} />
          </div>
          <div className="border-t border-neutral-100 dark:border-neutral-700 pt-4 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-indigo-100 dark:bg-indigo-900/40 flex items-center justify-center flex-shrink-0 mt-0.5">
                <Shield className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              </div>
              <div>
                <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">Insurance Certificate Uploads</p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Require volunteers to upload proof of personal liability or other insurance before participating.
                </p>
              </div>
            </div>
            <Toggle checked={insuranceCertsEnabled} onChange={handleToggleInsuranceCerts} />
          </div>
          <div className="border-t border-neutral-100 dark:border-neutral-700 pt-4 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-900/40 flex items-center justify-center flex-shrink-0 mt-0.5">
                <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              </div>
              <div>
                <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">HIPAA Mode</p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Enforce access controls on health data, comprehensive audit logging, and data-handling notices for all health records.
                </p>
                {hipaaModeEnabled && (
                  <p className="text-xs text-amber-600 dark:text-amber-400 mt-1 flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3" />
                    Active — all health &amp; incident access is being logged.
                  </p>
                )}
              </div>
            </div>
            <Toggle checked={hipaaModeEnabled} onChange={() => handleToggleHipaaMode()} />
          </div>
        </div>
        {savingFeatures && (
          <p className="text-xs text-neutral-400 dark:text-neutral-500 mt-3">Saving…</p>
        )}
      </Card>

      {/* HIPAA confirmation dialog */}
      {showHipaaConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-xl w-full max-w-md mx-4 p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/40 flex items-center justify-center flex-shrink-0">
                <Lock className="w-5 h-5 text-amber-600 dark:text-amber-400" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">Enable HIPAA Mode?</h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">Review the implications before proceeding.</p>
              </div>
            </div>
            <div className="space-y-2 mb-5 text-sm text-neutral-600 dark:text-neutral-400">
              <p>Enabling HIPAA Mode will:</p>
              <ul className="list-disc list-inside space-y-1 pl-1">
                <li>Log every access to health, vaccination, and incident records</li>
                <li>Restrict health data visibility to admin and manager roles only</li>
                <li>Display data-handling notices throughout the app</li>
                <li>Add audit trail entries for all exports and edits</li>
              </ul>
              <p className="text-xs text-neutral-400 dark:text-neutral-500 mt-2">
                Note: This does not provide complete HIPAA compliance on its own. Consult your legal team.
              </p>
            </div>
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => setShowHipaaConfirm(false)}
                className="px-4 py-2 text-sm rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => handleToggleHipaaMode(true)}
                className="px-4 py-2 text-sm rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-medium transition-colors"
              >
                Enable HIPAA Mode
              </button>
            </div>
          </div>
        </div>
      )}

      {(publicBoardEnabled || embeddableWidgetEnabled) && orgId && (
        <Card className="p-6">
          <SectionTitle title="Public Links" subtitle="Share these links to let anyone browse your open volunteer opportunities." />
          <div className="space-y-4">
            {publicBoardEnabled && (
              <div>
                <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1.5 uppercase tracking-wide">Public Board URL</p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 text-xs bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-lg px-3 py-2 text-neutral-700 dark:text-neutral-300 truncate">
                    {typeof window !== 'undefined' ? `${window.location.origin}/board/${orgId}` : `/board/${orgId}`}
                  </code>
                  <button
                    onClick={() => {
                      const url = `${window.location.origin}/board/${orgId}`;
                      navigator.clipboard.writeText(url).catch(() => {});
                      setWidgetCopied(false);
                    }}
                    className="p-2 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors"
                    title="Copy URL"
                  >
                    <Copy className="w-4 h-4 text-neutral-500" />
                  </button>
                  <a
                    href={`/board/${orgId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-2 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors"
                    title="Open in new tab"
                  >
                    <ExternalLink className="w-4 h-4 text-neutral-500" />
                  </a>
                </div>
              </div>
            )}
            {embeddableWidgetEnabled && (
              <div>
                <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1.5 uppercase tracking-wide">Widget Embed Code</p>
                <div className="relative">
                  <pre className="text-xs bg-neutral-900 dark:bg-neutral-950 text-emerald-400 rounded-lg p-3 overflow-x-auto whitespace-pre-wrap break-all select-all">{`<iframe\n  src="${typeof window !== 'undefined' ? window.location.origin : ''}/embed/${orgId}"\n  width="100%"\n  height="600"\n  frameborder="0"\n  style="border:none;border-radius:8px;"\n  title="Volunteer Opportunities"\n></iframe>`}</pre>
                  <button
                    onClick={() => {
                      const code = `<iframe\n  src="${window.location.origin}/embed/${orgId}"\n  width="100%"\n  height="600"\n  frameborder="0"\n  style="border:none;border-radius:8px;"\n  title="Volunteer Opportunities"\n></iframe>`;
                      navigator.clipboard.writeText(code).then(() => { setWidgetCopied(true); setTimeout(() => setWidgetCopied(false), 2000); }).catch(() => {});
                    }}
                    className="absolute top-2 right-2 flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-neutral-700 hover:bg-neutral-600 text-white transition-colors"
                  >
                    {widgetCopied ? <><Check className="w-3 h-3" /> Copied!</> : <><Copy className="w-3 h-3" /> Copy</>}
                  </button>
                </div>
              </div>
            )}
          </div>
        </Card>
      )}

      {onboardingWorkflowEnabled && (
        <Card className="p-6">
          <SectionTitle
            title="Onboarding Tasks"
            subtitle="These tasks are assigned to every new volunteer. All required tasks must be completed before a volunteer is auto-activated."
          />
          <div className="space-y-2 mb-4">
            {onboardingTasks.length === 0 && (
              <p className="text-sm text-neutral-400 dark:text-neutral-500 italic text-center py-4">
                No tasks yet — add one below.
              </p>
            )}
            {onboardingTasks.map((task) => (
              <div key={task.id} className="flex items-center gap-3 px-3 py-2.5 rounded-lg bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-100 dark:border-neutral-700">
                <CheckCircle2 className="w-4 h-4 text-neutral-300 dark:text-neutral-600 flex-shrink-0" />
                <span className="flex-1 text-sm text-neutral-900 dark:text-neutral-100">{task.title}</span>
                <button
                  onClick={() => handleToggleTaskRequired(task)}
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border transition-colors ${
                    task.required
                      ? 'bg-warning-100 dark:bg-warning-900/40 text-warning-700 dark:text-warning-400 border-warning-200 dark:border-warning-800'
                      : 'bg-neutral-100 dark:bg-neutral-700 text-neutral-500 dark:text-neutral-400 border-neutral-200 dark:border-neutral-600'
                  }`}
                  title="Click to toggle required/optional"
                >
                  {task.required ? 'Required' : 'Optional'}
                </button>
                <button
                  onClick={() => handleDeleteOnboardingTask(task.id)}
                  disabled={deletingTaskId === task.id}
                  className="p-1 rounded text-neutral-400 hover:text-danger-500 dark:hover:text-danger-400 hover:bg-danger-50 dark:hover:bg-danger-900/20 transition-colors disabled:opacity-40"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
          <div className="flex gap-2 items-center">
            <input
              type="text"
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleAddOnboardingTask(); }}
              placeholder="e.g., Sign waiver, Attend orientation, ID verified…"
              className={inputClass + ' flex-1'}
            />
            <button
              onClick={() => setNewTaskRequired((r) => !r)}
              className={`shrink-0 text-xs font-medium px-3 py-2.5 rounded-lg border transition-colors ${
                newTaskRequired
                  ? 'bg-warning-50 dark:bg-warning-900/20 text-warning-700 dark:text-warning-400 border-warning-200 dark:border-warning-700'
                  : 'bg-neutral-50 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 border-neutral-200 dark:border-neutral-600'
              }`}
              title="Toggle required/optional for new task"
            >
              {newTaskRequired ? 'Required' : 'Optional'}
            </button>
            <Button onClick={handleAddOnboardingTask} disabled={addingTask || !newTaskTitle.trim()}>
              <Plus className="w-4 h-4 mr-1" />Add
            </Button>
          </div>
          <p className="text-xs text-neutral-400 dark:text-neutral-500 mt-3">
            Volunteers with status <span className="font-medium">Pending</span> are auto-promoted to <span className="font-medium">Active</span> when all required tasks are checked off.
          </p>
        </Card>
      )}

      {orientationTrackingEnabled && (
        <Card className="p-6">
          <SectionTitle
            title="Orientation Sessions"
            subtitle="Define the sessions volunteers attend during induction. These appear on each volunteer's Orientation tab."
          />
          <div className="space-y-2 mb-4">
            {orientationSessions.length === 0 && (
              <p className="text-sm text-neutral-400 dark:text-neutral-500 italic text-center py-4">
                No sessions yet — add one below.
              </p>
            )}
            {orientationSessions.map((session) => (
              <div key={session.id} className="flex items-center gap-3 px-3 py-2.5 rounded-lg bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-100 dark:border-neutral-700">
                <AlarmCheck className="w-4 h-4 text-neutral-300 dark:text-neutral-600 flex-shrink-0" />
                <span className="flex-1 text-sm text-neutral-900 dark:text-neutral-100">{session.title}</span>
                <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                  session.isRequired
                    ? 'bg-warning-100 dark:bg-warning-900/40 text-warning-700 dark:text-warning-400 border-warning-200 dark:border-warning-800'
                    : 'bg-neutral-100 dark:bg-neutral-700 text-neutral-500 dark:text-neutral-400 border-neutral-200 dark:border-neutral-600'
                }`}>
                  {session.isRequired ? 'Required' : 'Optional'}
                </span>
                <button
                  onClick={() => handleDeleteOrientationSession(session.id)}
                  disabled={deletingSessionId === session.id}
                  className="p-1 rounded text-neutral-400 hover:text-danger-500 dark:hover:text-danger-400 hover:bg-danger-50 dark:hover:bg-danger-900/20 transition-colors disabled:opacity-40"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
          <div className="flex gap-2 items-center">
            <input
              type="text"
              value={newSessionTitle}
              onChange={(e) => setNewSessionTitle(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleAddOrientationSession(); }}
              placeholder="e.g., Welcome briefing, Health & safety induction, Site tour…"
              className={inputClass + ' flex-1'}
            />
            <button
              onClick={() => setNewSessionRequired((r) => !r)}
              className={`shrink-0 text-xs font-medium px-3 py-2.5 rounded-lg border transition-colors ${
                newSessionRequired
                  ? 'bg-warning-50 dark:bg-warning-900/20 text-warning-700 dark:text-warning-400 border-warning-200 dark:border-warning-700'
                  : 'bg-neutral-50 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 border-neutral-200 dark:border-neutral-600'
              }`}
              title="Toggle required/optional for new session"
            >
              {newSessionRequired ? 'Required' : 'Optional'}
            </button>
            <Button onClick={handleAddOrientationSession} disabled={addingSession || !newSessionTitle.trim()}>
              <Plus className="w-4 h-4 mr-1" />Add
            </Button>
          </div>
        </Card>
      )}

      <Card className="p-6">
        <SectionTitle
          title="Community Goals"
          subtitle="Set org-wide hours targets that appear on the volunteer portal. Volunteers can see group progress and feel motivated to contribute."
        />
        <div className="space-y-2 mb-4">
          {orgGoals.length === 0 && (
            <p className="text-sm text-neutral-400 dark:text-neutral-500 italic text-center py-4">
              No goals yet — add one below.
            </p>
          )}
          {orgGoals.map((goal) => {
            const periodLabels: Record<string, string> = {
              this_month: 'This month', this_quarter: 'This quarter',
              this_year: 'This year', all_time: 'All time',
            };
            return (
              <div key={goal.id} className="flex items-center gap-3 px-3 py-2.5 rounded-lg bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-100 dark:border-neutral-700">
                <Target className="w-4 h-4 text-neutral-300 dark:text-neutral-600 flex-shrink-0" />
                <span className="flex-1 text-sm text-neutral-900 dark:text-neutral-100">{goal.title}</span>
                <span className="text-xs text-neutral-500 dark:text-neutral-400 shrink-0">{goal.targetHours}h</span>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-primary-100 dark:bg-primary-900/40 text-primary-700 dark:text-primary-400 border border-primary-200 dark:border-primary-800 shrink-0">
                  {periodLabels[goal.period] ?? goal.period}
                </span>
                <button
                  onClick={() => handleDeleteGoal(goal.id)}
                  disabled={deletingGoalId === goal.id}
                  className="p-1 rounded text-neutral-400 hover:text-danger-500 dark:hover:text-danger-400 hover:bg-danger-50 dark:hover:bg-danger-900/20 transition-colors disabled:opacity-40"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
        <div className="flex gap-2 items-center">
          <input
            type="text"
            value={newGoalTitle}
            onChange={(e) => setNewGoalTitle(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') handleAddGoal(); }}
            placeholder="e.g., 500 volunteer hours in Q2…"
            className={inputClass + ' flex-1'}
          />
          <input
            type="number"
            value={newGoalHours}
            onChange={(e) => setNewGoalHours(e.target.value)}
            placeholder="Hours"
            min={1}
            className={inputClass + ' w-24 shrink-0'}
          />
          <select
            value={newGoalPeriod}
            onChange={(e) => setNewGoalPeriod(e.target.value)}
            className="shrink-0 px-3 py-2.5 text-sm border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none"
          >
            <option value="this_month">This month</option>
            <option value="this_quarter">This quarter</option>
            <option value="this_year">This year</option>
            <option value="all_time">All time</option>
          </select>
          <Button onClick={handleAddGoal} disabled={addingGoal || !newGoalTitle.trim() || !newGoalHours}>
            <Plus className="w-4 h-4 mr-1" />Add
          </Button>
        </div>
      </Card>

      {saveError && (
        <div className="flex items-center gap-2 text-sm text-danger-600 dark:text-danger-400 bg-danger-50 dark:bg-danger-900/20 border border-danger-200 dark:border-danger-800 rounded-lg px-3 py-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          {saveError}
        </div>
      )}
      <SaveBanner saved={saved} saving={saving} onSave={handleSave} />
    </div>
  );
}

// ─── Tab: Team ────────────────────────────────────────────────────────────────

function TeamTab() {
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [orgRoles, setOrgRoles] = useState<OrgRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [showInvite, setShowInvite] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRoleId, setInviteRoleId] = useState('role_member');
  const [inviteSent, setInviteSent] = useState(false);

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
    if (!inviteEmail.trim()) return;
    setInviteSent(true);
    setTimeout(() => {
      setInviteSent(false);
      setShowInvite(false);
      setInviteEmail('');
    }, 2000);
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
              <button onClick={() => setShowInvite(false)} className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300">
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
                <Button onClick={handleInvite} disabled={!inviteEmail.trim()}>
                  Send Invite
                </Button>
              </div>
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

// ─── Tab: Notifications ───────────────────────────────────────────────────────

const NOTIF_DEFAULTS = {
  email_new_app: true, email_app_approved: true, email_app_rejected: false,
  email_event_reminder: true, email_new_volunteer: true, email_weekly_digest: true,
  email_billing: true,
  push_new_app: false, push_event_reminder: true, push_new_volunteer: false,
  digest_frequency: 'weekly',
  quiet_hours_enabled: false, quiet_start: '22:00', quiet_end: '08:00',
};

function NotificationsTab() {
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [loading, setLoading] = useState(true);
  const [prefs, setPrefs] = useState(NOTIF_DEFAULTS);

  useEffect(() => {
    api.get<typeof NOTIF_DEFAULTS>('/notifications')
      .then((data) => setPrefs({ ...NOTIF_DEFAULTS, ...data }))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const toggle = (k: string) => setPrefs((p) => ({ ...p, [k]: !p[k as keyof typeof p] }));
  const set = (k: string) => (v: string) => setPrefs((p) => ({ ...p, [k]: v }));

  const handleSave = async () => {
    setSaving(true);
    setSaveError('');
    try {
      await api.put('/notifications', prefs);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err: unknown) {
      setSaveError((err as { message?: string })?.message || 'Failed to save preferences.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <div className="w-6 h-6 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const notifGroups = [
    {
      icon: Mail, title: 'Email Notifications', subtitle: 'Receive updates in your inbox',
      items: [
        { key: 'email_new_app', label: 'New volunteer application', desc: 'When someone submits an application form' },
        { key: 'email_app_approved', label: 'Application approved', desc: 'Confirmation when you approve an applicant' },
        { key: 'email_app_rejected', label: 'Application rejected', desc: 'Confirmation when you reject an applicant' },
        { key: 'email_event_reminder', label: 'Event reminders', desc: '24 hours before an event starts' },
        { key: 'email_new_volunteer', label: 'New volunteer joins', desc: 'When a volunteer completes onboarding' },
        { key: 'email_weekly_digest', label: 'Weekly digest', desc: 'Summary of activity and metrics' },
        { key: 'email_billing', label: 'Billing notifications', desc: 'Invoices, renewals, and payment issues' },
      ],
    },
    {
      icon: Smartphone, title: 'Push Notifications', subtitle: 'In-app and browser notifications',
      items: [
        { key: 'push_new_app', label: 'New application alert', desc: 'Instant notification for new submissions' },
        { key: 'push_event_reminder', label: 'Event reminders', desc: 'Alert before events you\'re coordinating' },
        { key: 'push_new_volunteer', label: 'Volunteer activity', desc: 'When volunteers complete check-in steps' },
      ],
    },
  ];

  return (
    <div className="space-y-6">
      {notifGroups.map((group) => {
        const GroupIcon = group.icon;
        return (
          <Card key={group.title} className="p-6">
            <div className="flex items-center gap-3 mb-5">
              <div className="w-10 h-10 rounded-lg bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center">
                <GroupIcon className="w-5 h-5 text-primary-600 dark:text-primary-400" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">{group.title}</h2>
                <p className="text-sm text-neutral-500 dark:text-neutral-400">{group.subtitle}</p>
              </div>
            </div>
            <div className="space-y-4">
              {group.items.map((item) => (
                <div key={item.key} className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">{item.label}</p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">{item.desc}</p>
                  </div>
                  <Toggle
                    checked={prefs[item.key as keyof typeof prefs] as boolean}
                    onChange={() => toggle(item.key)}
                  />
                </div>
              ))}
            </div>
          </Card>
        );
      })}

      <Card className="p-6">
        <SectionTitle title="Digest Settings" subtitle="Control how and when you receive summaries" />
        <div className="space-y-4">
          <Field label="Digest Frequency">
            <select value={prefs.digest_frequency} onChange={(e) => set('digest_frequency')(e.target.value)} className={selectClass}>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly (Monday)</option>
              <option value="biweekly">Bi-weekly</option>
              <option value="monthly">Monthly</option>
              <option value="never">Never</option>
            </select>
          </Field>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">Quiet Hours</p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">Suppress non-critical notifications during these hours</p>
            </div>
            <Toggle checked={prefs.quiet_hours_enabled} onChange={() => toggle('quiet_hours_enabled')} />
          </div>
          {prefs.quiet_hours_enabled && (
            <div className="grid grid-cols-2 gap-4 pl-4 border-l-2 border-primary-200 dark:border-primary-800">
              <Field label="From">
                <input type="time" value={prefs.quiet_start} onChange={(e) => set('quiet_start')(e.target.value)} className={inputClass} />
              </Field>
              <Field label="To">
                <input type="time" value={prefs.quiet_end} onChange={(e) => set('quiet_end')(e.target.value)} className={inputClass} />
              </Field>
            </div>
          )}
        </div>
      </Card>

      {saveError && (
        <div className="flex items-center gap-2 text-sm text-danger-600 dark:text-danger-400 bg-danger-50 dark:bg-danger-900/20 border border-danger-200 dark:border-danger-800 rounded-lg px-3 py-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          {saveError}
        </div>
      )}
      <SaveBanner saved={saved} onSave={handleSave} saving={saving} />
    </div>
  );
}

// ─── Tab: Appearance ─────────────────────────────────────────────────────────

// RGB channel values (space-separated) for each accent color — used to set CSS vars at runtime
const ACCENT_PALETTES: Record<string, Record<string, string>> = {
  // ── Classic solid colors ──────────────────────────────────────────────────
  blue:     { '50':'239 246 255','100':'219 234 254','200':'191 219 254','300':'147 197 253','400':'96 165 250', '500':'59 130 246', '600':'37 99 235',  '700':'29 78 216',  '800':'30 64 175',  '900':'30 58 138'  },
  purple:   { '50':'245 243 255','100':'237 233 254','200':'221 214 254','300':'196 181 253','400':'167 139 250','500':'139 92 246', '600':'124 58 237', '700':'109 40 217', '800':'91 33 182',  '900':'76 29 149'  },
  green:    { '50':'240 253 244','100':'220 252 231','200':'187 247 208','300':'134 239 172','400':'74 222 128', '500':'34 197 94',  '600':'22 163 74',  '700':'21 128 61',  '800':'22 101 52',  '900':'20 83 45'   },
  orange:   { '50':'255 247 237','100':'255 237 213','200':'254 215 170','300':'253 186 116','400':'251 146 60', '500':'249 115 22', '600':'234 88 12',  '700':'194 65 12',  '800':'154 52 18',  '900':'124 45 18'  },
  red:      { '50':'254 242 242','100':'254 226 226','200':'254 202 202','300':'252 165 165','400':'248 113 113','500':'239 68 68',  '600':'220 38 38',  '700':'185 28 28',  '800':'153 27 27',  '900':'127 29 29'  },
  teal:     { '50':'240 253 250','100':'204 251 241','200':'153 246 228','300':'94 234 212', '400':'45 212 191', '500':'20 184 166', '600':'13 148 136', '700':'15 118 110', '800':'17 94 89',   '900':'19 78 74'   },
  // ── Signature themes (hue shifts across light→dark scale) ─────────────────
  // Sunset: golden peachy tints → orange-red buttons → deep wine darks
  sunset:   { '50':'255 247 237','100':'255 237 208','200':'255 212 160','300':'255 175 108','400':'255 137 55','500':'245 90 40',  '600':'218 58 35',  '700':'182 36 58',  '800':'148 22 66',  '900':'112 14 54'  },
  // Ocean: pale sky-blue tints → cerulean buttons → deep navy darks
  ocean:    { '50':'240 249 255','100':'214 240 253','200':'170 222 250','300':'108 196 240','400':'52 164 224','500':'8 136 204',  '600':'4 108 172',  '700':'3 86 140',   '800':'4 66 108',   '900':'5 50 80'    },
  // Aurora: teal-mint tints → indigo buttons → deep violet darks (biggest hue shift)
  aurora:   { '50':'237 255 252','100':'207 252 244','200':'162 244 232','300':'110 226 210','400':'90 178 236','500':'99 102 241', '600':'79 70 229',  '700':'67 56 202',  '800':'58 46 172',  '900':'49 38 148'  },
  // Ember: warm golden tints → deep amber buttons → rich brown darks
  ember:    { '50':'255 252 232','100':'255 243 198','200':'255 228 152','300':'252 204 82', '400':'240 170 28','500':'215 133 8',  '600':'182 102 4',  '700':'146 74 4',   '800':'114 54 4',   '900':'86 38 4'    },
  // Rose: blush-pink tints → warm rose buttons → deep berry darks
  rose:     { '50':'255 241 244','100':'255 215 223','200':'255 182 200','300':'252 145 172','400':'244 106 146','500':'230 68 114','600':'208 45 91',  '700':'176 31 72',  '800':'145 24 57',  '900':'116 18 44'  },
  // Midnight: dusty lavender tints → rich indigo buttons → deep midnight darks
  midnight: { '50':'245 244 255','100':'230 228 252','200':'206 203 245','300':'172 168 236','400':'134 128 218','500':'100 96 198','600':'80 74 178',  '700':'63 56 152',  '800':'48 40 126',  '900':'36 28 100'  },
};

function applyAccentColor(color: string) {
  const palette = ACCENT_PALETTES[color];
  if (!palette || typeof document === 'undefined') return;
  const root = document.documentElement;
  Object.entries(palette).forEach(([shade, channels]) => {
    root.style.setProperty(`--primary-${shade}`, channels);
  });
}

function applyDensity(density: string) {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-density', density);
}

function AppearanceTab() {
  const { theme, setTheme } = useTheme();
  const { can } = usePlan();

  // ── Admin UI appearance (localStorage) ──────────────────────────────────────
  const [saved, setSaved]             = useState(false);
  const [accentColor, setAccentColor] = useState('blue');
  const [density, setDensity]         = useState('comfortable');
  const [dateFormat, setDateFormat]   = useState('MMM D, YYYY');

  useEffect(() => {
    try {
      const stored = localStorage.getItem('vf_appearance');
      if (stored) {
        const p = JSON.parse(stored);
        if (p.accentColor && ACCENT_PALETTES[p.accentColor]) {
          setAccentColor(p.accentColor);
          applyAccentColor(p.accentColor);
        }
        if (p.density) { setDensity(p.density); applyDensity(p.density); }
        if (p.dateFormat) setDateFormat(p.dateFormat);
      }
    } catch { /* ignore corrupt data */ }
  }, []);

  // ── Portal content (API) ─────────────────────────────────────────────────────
  const [brandingLoading, setBrandingLoading] = useState(true);
  const [brandingSaving, setBrandingSaving]   = useState(false);
  const [brandingError, setBrandingError]     = useState('');
  const [brandingForm, setBrandingForm] = useState({
    portalName: '', subdomain: '',
    primaryColor: '#10b981', accentColor: '#0d9488', // hidden — preserved on save, edited in Portal Designer
    welcomeHeading: '', welcomeSubtext: '', footerText: '', showPoweredBy: true,
    publicProfilesEnabled: false, referralTrackingEnabled: false,
  });

  useEffect(() => {
    api.get<{
      portalName: string; subdomain: string; primaryColor: string; accentColor: string;
      welcomeHeading: string; welcomeSubtext: string; footerText: string;
      showPoweredBy: boolean; publicProfilesEnabled: boolean; referralTrackingEnabled: boolean;
    }>('/branding').then((d) => {
      setBrandingForm({
        portalName: d.portalName ?? '', subdomain: d.subdomain ?? '',
        primaryColor: d.primaryColor ?? '#10b981', accentColor: d.accentColor ?? '#0d9488',
        welcomeHeading: d.welcomeHeading ?? '', welcomeSubtext: d.welcomeSubtext ?? '',
        footerText: d.footerText ?? '', showPoweredBy: d.showPoweredBy ?? true,
        publicProfilesEnabled: d.publicProfilesEnabled ?? false,
        referralTrackingEnabled: d.referralTrackingEnabled ?? false,
      });
    }).catch(() => {}).finally(() => setBrandingLoading(false));
  }, []);

  const setBranding = (k: string) => (v: string | boolean) =>
    setBrandingForm(f => ({ ...f, [k]: v }));

  const handleSave = async () => {
    localStorage.setItem('vf_appearance', JSON.stringify({ accentColor, density, dateFormat }));
    setBrandingSaving(true);
    setBrandingError('');
    try {
      await api.put('/branding', brandingForm);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err: unknown) {
      setBrandingError(err instanceof Error ? err.message : 'Failed to save branding settings');
    } finally {
      setBrandingSaving(false);
    }
  };

  const themeOptions = [
    { value: 'light'  as const, icon: Sun,     label: 'Light',  desc: 'Clean white interface' },
    { value: 'dark'   as const, icon: Moon,    label: 'Dark',   desc: 'Easy on the eyes'      },
    { value: 'system' as const, icon: Monitor, label: 'System', desc: 'Follows OS setting'    },
  ];

  const solidColors = [
    { value: 'blue',   color: 'bg-blue-500',   ring: 'ring-blue-500',   label: 'Blue'   },
    { value: 'purple', color: 'bg-purple-500',  ring: 'ring-purple-500', label: 'Purple' },
    { value: 'green',  color: 'bg-green-500',   ring: 'ring-green-500',  label: 'Green'  },
    { value: 'orange', color: 'bg-orange-500',  ring: 'ring-orange-500', label: 'Orange' },
    { value: 'red',    color: 'bg-red-500',     ring: 'ring-red-500',    label: 'Red'    },
    { value: 'teal',   color: 'bg-teal-500',    ring: 'ring-teal-500',   label: 'Teal'   },
  ];

  const signatureThemes = [
    { value: 'sunset',   label: 'Sunset',   desc: 'Golden orange to deep crimson', gradient: 'linear-gradient(135deg, #ff8937 0%, #da3a23 55%, #700e36 100%)' },
    { value: 'ocean',    label: 'Ocean',    desc: 'Sky blue to deep navy',          gradient: 'linear-gradient(135deg, #6cc4f0 0%, #0888cc 55%, #053250 100%)' },
    { value: 'aurora',   label: 'Aurora',   desc: 'Teal haze to deep indigo',       gradient: 'linear-gradient(135deg, #a2f4e8 0%, #6366f1 55%, #312694 100%)' },
    { value: 'ember',    label: 'Ember',    desc: 'Warm gold to rich brown',        gradient: 'linear-gradient(135deg, #fccc52 0%, #d78508 55%, #562604 100%)' },
    { value: 'rose',     label: 'Rose',     desc: 'Blush pink to deep berry',       gradient: 'linear-gradient(135deg, #fc91ac 0%, #e64472 55%, #74122c 100%)' },
    { value: 'midnight', label: 'Midnight', desc: 'Dusty lavender to deep indigo',  gradient: 'linear-gradient(135deg, #aca8ec 0%, #6460c6 55%, #241c64 100%)' },
  ];

  return (
    <div className="space-y-6">

      {/* ── Theme ─────────────────────────────────────────────────────────── */}
      <Card className="p-6">
        <SectionTitle title="Theme" subtitle="Choose how VolunteerFlow looks for you" />
        <div className="grid grid-cols-3 gap-3">
          {themeOptions.map((opt) => {
            const Icon = opt.icon;
            const isActive = theme === opt.value;
            return (
              <button
                key={opt.value}
                onClick={() => setTheme(opt.value)}
                className={`flex flex-col items-center gap-2 p-4 rounded-xl border-2 transition-all ${
                  isActive
                    ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/30'
                    : 'border-neutral-200 dark:border-neutral-700 hover:border-neutral-300 dark:hover:border-neutral-600'
                }`}
              >
                <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${isActive ? 'bg-primary-100 dark:bg-primary-900/50' : 'bg-neutral-100 dark:bg-neutral-800'}`}>
                  <Icon className={`w-5 h-5 ${isActive ? 'text-primary-600 dark:text-primary-400' : 'text-neutral-500 dark:text-neutral-400'}`} />
                </div>
                <div className="text-center">
                  <p className={`text-sm font-semibold ${isActive ? 'text-primary-700 dark:text-primary-300' : 'text-neutral-700 dark:text-neutral-300'}`}>{opt.label}</p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">{opt.desc}</p>
                </div>
                {isActive && <Check className="w-4 h-4 text-primary-600 dark:text-primary-400" />}
              </button>
            );
          })}
        </div>
      </Card>

      {/* ── Accent Color (admin dashboard only) ───────────────────────────── */}
      <Card className="p-6">
        <SectionTitle title="Accent Color" subtitle="Personalize the primary color used across the admin dashboard" />
        <div className="flex items-center gap-1.5 mb-4 px-3 py-2 bg-neutral-50 dark:bg-neutral-800/50 rounded-lg border border-neutral-200 dark:border-neutral-700">
          <Paintbrush className="w-3.5 h-3.5 text-neutral-400 flex-shrink-0" />
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            These colors apply to this admin dashboard only. Volunteer portal colors are configured in{' '}
            <strong className="text-neutral-600 dark:text-neutral-300">Portal Designer</strong>.
          </p>
        </div>
        <p className="text-xs font-semibold text-neutral-400 dark:text-neutral-500 uppercase tracking-wider mb-2">Classic</p>
        <div className="flex flex-wrap gap-3 mb-5">
          {solidColors.map((c) => (
            <button
              key={c.value}
              onClick={() => { setAccentColor(c.value); applyAccentColor(c.value); }}
              className={`w-9 h-9 rounded-full ${c.color} transition-all ${
                accentColor === c.value
                  ? `ring-2 ring-offset-2 ${c.ring} ring-offset-white dark:ring-offset-neutral-900 scale-110`
                  : 'hover:scale-105'
              }`}
              title={c.label}
            />
          ))}
        </div>
        <p className="text-xs font-semibold text-neutral-400 dark:text-neutral-500 uppercase tracking-wider mb-2">Signature Themes</p>
        <div className="grid grid-cols-3 gap-2.5">
          {signatureThemes.map((t) => {
            const isActive = accentColor === t.value;
            return (
              <button
                key={t.value}
                onClick={() => { setAccentColor(t.value); applyAccentColor(t.value); }}
                className={`relative overflow-hidden rounded-xl border-2 transition-all text-left ${
                  isActive
                    ? 'border-neutral-800 dark:border-neutral-200 shadow-md scale-[1.03]'
                    : 'border-transparent hover:border-neutral-300 dark:hover:border-neutral-600 hover:shadow-sm'
                }`}
              >
                <div className="h-10 w-full" style={{ background: t.gradient }} />
                <div className="px-2.5 py-2 bg-white dark:bg-neutral-800">
                  <p className="text-xs font-semibold text-neutral-800 dark:text-neutral-100 leading-tight">{t.label}</p>
                  <p className="text-[10px] text-neutral-400 dark:text-neutral-500 leading-tight mt-0.5">{t.desc}</p>
                </div>
                {isActive && (
                  <div className="absolute top-1.5 right-1.5 w-5 h-5 bg-white/90 dark:bg-neutral-900/90 rounded-full flex items-center justify-center shadow-sm">
                    <Check className="w-3 h-3 text-neutral-800 dark:text-neutral-100" />
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </Card>

      {/* ── Display Preferences ───────────────────────────────────────────── */}
      <Card className="p-6">
        <SectionTitle title="Display Preferences" />
        <div className="space-y-4">
          <Field label="Interface Density">
            <div className="grid grid-cols-3 gap-2">
              {['compact', 'comfortable', 'spacious'].map((d) => (
                <button
                  key={d}
                  onClick={() => { setDensity(d); applyDensity(d); }}
                  className={`py-2 px-3 rounded-lg border-2 text-sm font-medium capitalize transition-all ${
                    density === d
                      ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300'
                      : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:border-neutral-300'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Date Format">
            <select value={dateFormat} onChange={(e) => setDateFormat(e.target.value)} className={selectClass}>
              <option value="MMM D, YYYY">Mar 18, 2024</option>
              <option value="MM/DD/YYYY">03/18/2024</option>
              <option value="DD/MM/YYYY">18/03/2024</option>
              <option value="YYYY-MM-DD">2024-03-18</option>
            </select>
          </Field>
        </div>
      </Card>

      {/* ── Portal Branding (plan-gated) ───────────────────────────────────── */}
      <PlanGate feature="custom_branding">
        {brandingLoading ? (
          <div className="animate-pulse space-y-4">
            {[1, 2].map(i => <div key={i} className="h-40 bg-neutral-100 dark:bg-neutral-800 rounded-xl" />)}
          </div>
        ) : (
          <>
            {brandingError && (
              <div className="flex items-center gap-2 p-3 rounded-lg bg-danger-50 dark:bg-danger-900/20 border border-danger-200 dark:border-danger-800 text-danger-700 dark:text-danger-400 text-sm">
                <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                {brandingError}
              </div>
            )}

            {/* Volunteer Portal Link */}
            <Card className="p-6">
              <SectionTitle title="Volunteer Portal Link" subtitle="Share this link with volunteers to access their portal" />
              <div className="flex items-center gap-3">
                <div className="flex-1 flex items-center gap-2 px-3 py-2.5 bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg">
                  <ExternalLink className="w-4 h-4 text-neutral-400 flex-shrink-0" />
                  <a
                    href="/volunteerportal"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm text-primary-600 dark:text-primary-400 font-mono truncate hover:underline"
                  >
                    {typeof window !== 'undefined' ? `${window.location.origin}/volunteerportal` : '/volunteerportal'}
                  </a>
                </div>
                <Button variant="outline" size="sm" onClick={() => navigator.clipboard.writeText(`${window.location.origin}/volunteerportal`)}>
                  <Copy className="w-4 h-4 mr-1.5" />
                  Copy
                </Button>
              </div>
            </Card>

            {/* Portal Content */}
            <Card className="p-6">
              <SectionTitle title="Portal Content" subtitle="Text and labels shown on the volunteer-facing portal" />
              <div className="space-y-4">
                <Field label="Welcome heading">
                  <input type="text" value={brandingForm.welcomeHeading} placeholder="Make a Difference Today" onChange={(e) => setBranding('welcomeHeading')(e.target.value)} className={inputClass} />
                </Field>
                <Field label="Welcome subtext">
                  <textarea
                    value={brandingForm.welcomeSubtext}
                    placeholder="Join our community of passionate volunteers and help create lasting change."
                    onChange={(e) => setBranding('welcomeSubtext')(e.target.value)}
                    rows={2}
                    className={`${inputClass} resize-none`}
                  />
                </Field>
                <Field label="Portal footer text">
                  <input type="text" value={brandingForm.footerText} placeholder={`© ${new Date().getFullYear()} Your Organization · All rights reserved`} onChange={(e) => setBranding('footerText')(e.target.value)} className={inputClass} />
                </Field>
                <div className="flex items-center justify-between p-3 bg-neutral-50 dark:bg-neutral-800/50 rounded-lg">
                  <div>
                    <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">Public volunteer profiles</p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                      Allow volunteers to share a public link showing their hours, badges, and impact
                    </p>
                  </div>
                  <button
                    onClick={() => setBranding('publicProfilesEnabled')(!brandingForm.publicProfilesEnabled)}
                    className={`relative w-11 h-6 rounded-full transition-colors flex-shrink-0 ${brandingForm.publicProfilesEnabled ? 'bg-primary-600 dark:bg-primary-500' : 'bg-neutral-300 dark:bg-neutral-600'}`}
                  >
                    <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${brandingForm.publicProfilesEnabled ? 'translate-x-5' : ''}`} />
                  </button>
                </div>
                <div className="flex items-center justify-between p-3 bg-neutral-50 dark:bg-neutral-800/50 rounded-lg">
                  <div>
                    <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">Volunteer referral tracking</p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                      Show a "Who referred you?" field on the volunteer application form and track referral sources
                    </p>
                  </div>
                  <button
                    onClick={() => setBranding('referralTrackingEnabled')(!brandingForm.referralTrackingEnabled)}
                    className={`relative w-11 h-6 rounded-full transition-colors flex-shrink-0 ${brandingForm.referralTrackingEnabled ? 'bg-primary-600 dark:bg-primary-500' : 'bg-neutral-300 dark:bg-neutral-600'}`}
                  >
                    <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${brandingForm.referralTrackingEnabled ? 'translate-x-5' : ''}`} />
                  </button>
                </div>
                <div className={`flex items-center justify-between p-3 bg-neutral-50 dark:bg-neutral-800/50 rounded-lg ${!can('white_labeling') ? 'opacity-60' : ''}`}>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">Show "Powered by VolunteerFlow"</p>
                      {!can('white_labeling') && <Lock className="w-3 h-3 text-neutral-400" />}
                    </div>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                      {can('white_labeling') ? 'Displays a small badge in the footer of the volunteer portal' : 'Upgrade to Enterprise to hide the VolunteerFlow badge'}
                    </p>
                  </div>
                  <button
                    onClick={() => can('white_labeling') && setBranding('showPoweredBy')(!brandingForm.showPoweredBy)}
                    disabled={!can('white_labeling')}
                    className={`relative w-11 h-6 rounded-full transition-colors flex-shrink-0 ${brandingForm.showPoweredBy ? 'bg-primary-600 dark:bg-primary-500' : 'bg-neutral-300 dark:bg-neutral-600'} ${!can('white_labeling') ? 'cursor-not-allowed' : ''}`}
                  >
                    <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${brandingForm.showPoweredBy ? 'translate-x-5' : ''}`} />
                  </button>
                </div>
              </div>
            </Card>
          </>
        )}
      </PlanGate>

      <SaveBanner saved={saved} saving={brandingSaving || brandingLoading} onSave={handleSave} />
    </div>
  );
}

// ─── Tab: Security ────────────────────────────────────────────────────────────

interface ActiveSession {
  id: string;
  device: string;
  ipAddress: string;
  createdAt: string;
  lastSeen: string;
  current: boolean;
}

function formatRelativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 2) return 'Active now';
  if (mins < 60) return `${mins} minutes ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hour${hrs === 1 ? '' : 's'} ago`;
  const days = Math.floor(hrs / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

function SecurityTab() {
  const [pwSaved, setPwSaved] = useState(false);
  const [pwSaving, setPwSaving] = useState(false);
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [passwordForm, setPasswordForm] = useState({ current: '', next: '', confirm: '' });
  const [passwordError, setPasswordError] = useState('');

  const [twoFactor, setTwoFactor] = useState(false);
  const [tfaPhase, setTfaPhase] = useState<'idle' | 'setup' | 'disable'>('idle');
  const [tfaData, setTfaData] = useState<{ secret: string; otpauth: string } | null>(null);
  const [tfaCode, setTfaCode] = useState('');
  const [tfaPassword, setTfaPassword] = useState('');
  const [tfaError, setTfaError] = useState('');
  const [tfaLoading, setTfaLoading] = useState(false);

  const [sessionTimeout, setSessionTimeout] = useState('8');
  const [timeoutSaved, setTimeoutSaved] = useState(false);
  const [timeoutSaving, setTimeoutSaving] = useState(false);

  const [sessions, setSessions] = useState<ActiveSession[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  useEffect(() => {
    api.get<{ twoFactorEnabled: boolean; sessionTimeout: string }>('/auth/security-settings').then((d) => {
      setTwoFactor(d.twoFactorEnabled);
      setSessionTimeout(d.sessionTimeout);
    }).catch(() => {});

    api.get<ActiveSession[]>('/auth/sessions').then((d) => {
      setSessions(d);
    }).catch(() => {}).finally(() => setSessionsLoading(false));
  }, []);

  const pwStrength = (p: string) => {
    if (!p) return null;
    const score = [p.length >= 8, /[A-Z]/.test(p), /[0-9]/.test(p), /[^A-Za-z0-9]/.test(p)].filter(Boolean).length;
    if (score <= 1) return { label: 'Weak', color: 'bg-danger-500', width: '25%' };
    if (score === 2) return { label: 'Fair', color: 'bg-warning-500', width: '50%' };
    if (score === 3) return { label: 'Good', color: 'bg-primary-500', width: '75%' };
    return { label: 'Strong', color: 'bg-success-500', width: '100%' };
  };

  const strength = pwStrength(passwordForm.next);

  const startTfaSetup = async () => {
    setTfaError('');
    setTfaLoading(true);
    try {
      const d = await api.post<{ secret: string; otpauth: string }>('/auth/2fa/setup', {});
      setTfaData(d);
      setTfaCode('');
      setTfaPhase('setup');
    } catch (err: unknown) {
      setTfaError((err as { message?: string })?.message ?? 'Failed to start setup');
    } finally {
      setTfaLoading(false);
    }
  };

  const verifyTfa = async () => {
    if (!tfaData || tfaCode.replace(/\s/g, '').length < 6) return;
    setTfaError('');
    setTfaLoading(true);
    try {
      await api.post('/auth/2fa/verify', { secret: tfaData.secret, token: tfaCode });
      setTwoFactor(true);
      setTfaPhase('idle');
      setTfaData(null);
      setTfaCode('');
    } catch (err: unknown) {
      setTfaError((err as { message?: string })?.message ?? 'Verification failed');
    } finally {
      setTfaLoading(false);
    }
  };

  const disableTfa = async () => {
    if (!tfaPassword) return;
    setTfaError('');
    setTfaLoading(true);
    try {
      await api.delete('/auth/2fa', { body: { password: tfaPassword } });
      setTwoFactor(false);
      setTfaPhase('idle');
      setTfaPassword('');
    } catch (err: unknown) {
      setTfaError((err as { message?: string })?.message ?? 'Failed to disable 2FA');
    } finally {
      setTfaLoading(false);
    }
  };

  const cancelTfa = () => {
    setTfaPhase('idle');
    setTfaData(null);
    setTfaCode('');
    setTfaPassword('');
    setTfaError('');
  };

  const saveTimeout = async () => {
    setTimeoutSaving(true);
    try {
      await api.put('/auth/security-settings', { sessionTimeout });
      setTimeoutSaved(true);
      setTimeout(() => setTimeoutSaved(false), 3000);
    } catch {
      // silent
    } finally {
      setTimeoutSaving(false);
    }
  };

  const revokeSession = async (id: string) => {
    setRevokingId(id);
    try {
      await api.delete(`/auth/sessions/${id}`);
      setSessions((prev) => prev.filter((s) => s.id !== id));
    } catch {
      // silent — leave session in list
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <Card className="p-6">
        <SectionTitle title="Change Password" subtitle="Use a strong, unique password for your account" />
        <div className="space-y-4 max-w-md">
          {([
            ['current', 'Current Password', showCurrent, setShowCurrent],
            ['next', 'New Password', showNew, setShowNew],
            ['confirm', 'Confirm New Password', showConfirm, setShowConfirm],
          ] as const).map(([key, label, show, setShow]) => (
            <Field key={key} label={label}>
              <div className="relative">
                <input
                  type={show ? 'text' : 'password'}
                  value={passwordForm[key]}
                  onChange={(e) => setPasswordForm((f) => ({ ...f, [key]: e.target.value }))}
                  placeholder="••••••••"
                  className={inputClass + ' !pr-10'}
                />
                <button type="button" onClick={() => setShow(!show)} className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300">
                  {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {key === 'next' && passwordForm.next && strength && (
                <div className="mt-2">
                  <div className="h-1.5 bg-neutral-200 dark:bg-neutral-700 rounded-full overflow-hidden">
                    <div className={`h-full rounded-full transition-all ${strength.color}`} style={{ width: strength.width }} />
                  </div>
                  <p className="text-xs mt-1 text-neutral-500 dark:text-neutral-400">Strength: <span className="font-semibold">{strength.label}</span></p>
                </div>
              )}
            </Field>
          ))}
          {passwordError && (
            <p role="alert" className="flex items-center gap-2 text-sm text-danger-600 dark:text-danger-400 bg-danger-50 dark:bg-danger-900/20 border border-danger-200 dark:border-danger-800 rounded-lg px-3 py-2">
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              {passwordError}
            </p>
          )}
          <Button
            disabled={pwSaving}
            onClick={async () => {
              if (!passwordForm.current) { setPasswordError('Please enter your current password.'); return; }
              if (passwordForm.next.length < 8) { setPasswordError('New password must be at least 8 characters.'); return; }
              if (passwordForm.next !== passwordForm.confirm) { setPasswordError('New passwords do not match.'); return; }
              setPasswordError('');
              setPwSaving(true);
              try {
                await api.put('/auth/password', { currentPassword: passwordForm.current, newPassword: passwordForm.next });
                setPwSaved(true);
                setPasswordForm({ current: '', next: '', confirm: '' });
                setTimeout(() => setPwSaved(false), 3000);
              } catch (err: unknown) {
                const msg = (err as { message?: string })?.message;
                setPasswordError(msg === 'Current password is incorrect' ? 'Current password is incorrect.' : 'Failed to update password. Please try again.');
              } finally {
                setPwSaving(false);
              }
            }}
          >
            {pwSaving ? (
              <><span className="w-4 h-4 mr-2 border-2 border-white border-t-transparent rounded-full animate-spin inline-block" />Updating…</>
            ) : pwSaved ? (
              <><Check className="w-4 h-4 mr-2" />Updated!</>
            ) : 'Update Password'}
          </Button>
        </div>
      </Card>

      <Card className="p-6">
        <SectionTitle title="Two-Factor Authentication" subtitle="Add an extra layer of security to your account" />
        {/* Status row */}
        <div className="flex items-center justify-between p-4 bg-neutral-50 dark:bg-neutral-800/50 rounded-lg border border-neutral-200 dark:border-neutral-700">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${twoFactor ? 'bg-success-100 dark:bg-success-900/30' : 'bg-neutral-100 dark:bg-neutral-700'}`}>
              <Shield className={`w-5 h-5 ${twoFactor ? 'text-success-600 dark:text-success-400' : 'text-neutral-500 dark:text-neutral-400'}`} />
            </div>
            <div>
              <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">Authenticator App</p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                {twoFactor ? 'Enabled — using an authenticator app' : 'Not configured'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {twoFactor && <span className="text-xs font-semibold text-success-600 dark:text-success-400 bg-success-100 dark:bg-success-900/30 px-2 py-1 rounded-full">Enabled</span>}
            {tfaPhase === 'idle' && (
              <Button
                size="sm"
                variant={twoFactor ? 'outline' : 'primary'}
                disabled={tfaLoading}
                onClick={twoFactor ? () => { setTfaPhase('disable'); setTfaError(''); } : startTfaSetup}
              >
                {tfaLoading
                  ? <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin inline-block" />
                  : twoFactor ? 'Disable' : 'Set up'}
              </Button>
            )}
          </div>
        </div>

        {/* Error in idle phase (e.g. API call failed before QR shown) */}
        {tfaPhase === 'idle' && tfaError && (
          <p role="alert" className="mt-3 flex items-center gap-2 text-sm text-danger-600 dark:text-danger-400 bg-danger-50 dark:bg-danger-900/20 border border-danger-200 dark:border-danger-800 rounded-lg px-3 py-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />{tfaError}
          </p>
        )}

        {/* Setup phase — QR code + verification */}
        {tfaPhase === 'setup' && tfaData && (
          <div className="mt-4 p-5 border border-primary-200 dark:border-primary-800 rounded-lg bg-primary-50/40 dark:bg-primary-900/10 space-y-4">
            <div>
              <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">Scan with your authenticator app</p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">Use Google Authenticator, Authy, or any TOTP-compatible app.</p>
            </div>
            <div className="flex flex-col sm:flex-row gap-6 items-start">
              <div className="p-3 bg-white rounded-xl border border-neutral-200 dark:border-neutral-600 shrink-0 shadow-sm">
                <QRCodeSVG value={tfaData.otpauth} size={160} level="M" />
              </div>
              <div className="space-y-4 flex-1">
                <div>
                  <p className="text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">Can't scan? Enter this key manually:</p>
                  <code className="text-xs font-mono bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 px-3 py-2 rounded-lg block break-all text-neutral-700 dark:text-neutral-300 select-all leading-relaxed">
                    {tfaData.secret.match(/.{1,4}/g)?.join(' ') ?? tfaData.secret}
                  </code>
                </div>
                <Field label="Enter the 6-digit code from your app">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={7}
                    placeholder="000 000"
                    value={tfaCode}
                    onChange={(e) => setTfaCode(e.target.value.replace(/[^0-9\s]/g, ''))}
                    onKeyDown={(e) => e.key === 'Enter' && verifyTfa()}
                    className={`${inputClass} tracking-[0.35em] text-center font-mono max-w-[10rem]`}
                    autoFocus
                  />
                </Field>
              </div>
            </div>
            {tfaError && (
              <p role="alert" className="flex items-center gap-2 text-sm text-danger-600 dark:text-danger-400 bg-danger-50 dark:bg-danger-900/20 border border-danger-200 dark:border-danger-800 rounded-lg px-3 py-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />{tfaError}
              </p>
            )}
            <div className="flex gap-3">
              <Button disabled={tfaLoading || tfaCode.replace(/\s/g, '').length < 6} onClick={verifyTfa}>
                {tfaLoading ? <><span className="w-4 h-4 mr-2 border-2 border-white border-t-transparent rounded-full animate-spin inline-block" />Verifying…</> : 'Verify & Enable'}
              </Button>
              <Button variant="outline" onClick={cancelTfa} disabled={tfaLoading}>Cancel</Button>
            </div>
          </div>
        )}

        {/* Disable phase — password confirmation */}
        {tfaPhase === 'disable' && (
          <div className="mt-4 p-5 border border-danger-200 dark:border-danger-800 rounded-lg bg-danger-50/40 dark:bg-danger-900/10 space-y-4">
            <div>
              <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">Confirm your password to disable 2FA</p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">Your account will no longer require a second factor when signing in.</p>
            </div>
            <div className="max-w-xs">
              <Field label="Current password">
                <input
                  type="password"
                  placeholder="••••••••"
                  value={tfaPassword}
                  onChange={(e) => setTfaPassword(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && disableTfa()}
                  className={inputClass}
                  autoFocus
                />
              </Field>
            </div>
            {tfaError && (
              <p role="alert" className="flex items-center gap-2 text-sm text-danger-600 dark:text-danger-400 bg-danger-50 dark:bg-danger-900/20 border border-danger-200 dark:border-danger-800 rounded-lg px-3 py-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />{tfaError}
              </p>
            )}
            <div className="flex gap-3">
              <Button variant="danger" disabled={tfaLoading || !tfaPassword} onClick={disableTfa}>
                {tfaLoading ? <><span className="w-4 h-4 mr-2 border-2 border-white border-t-transparent rounded-full animate-spin inline-block" />Disabling…</> : 'Disable 2FA'}
              </Button>
              <Button variant="outline" onClick={cancelTfa} disabled={tfaLoading}>Cancel</Button>
            </div>
          </div>
        )}
      </Card>

      <Card className="p-6">
        <SectionTitle title="Active Sessions" subtitle="Devices currently signed in to your account" />
        <div className="space-y-3 mb-5">
          {sessionsLoading ? (
            <div className="py-6 flex justify-center">
              <span className="w-5 h-5 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : sessions.length === 0 ? (
            <p className="text-sm text-neutral-500 dark:text-neutral-400 py-4 text-center">No active sessions found.</p>
          ) : sessions.map((s) => (
            <div key={s.id} className="flex items-center justify-between p-4 border border-neutral-200 dark:border-neutral-700 rounded-lg">
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">{s.device}</p>
                  {s.current && <span className="text-[10px] font-bold text-primary-600 dark:text-primary-400 bg-primary-50 dark:bg-primary-900/30 px-2 py-0.5 rounded-full">This device</span>}
                </div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  {s.ipAddress ? `${s.ipAddress} · ` : ''}{formatRelativeTime(s.lastSeen)}
                </p>
              </div>
              {!s.current && (
                <Button size="sm" variant="outline" disabled={revokingId === s.id} onClick={() => revokeSession(s.id)}>
                  {revokingId === s.id ? <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin inline-block" /> : 'Revoke'}
                </Button>
              )}
            </div>
          ))}
        </div>

        <div className="flex items-end gap-3">
          <div className="flex-1 max-w-xs">
            <Field label="Auto-logout after inactivity">
              <select value={sessionTimeout} onChange={(e) => setSessionTimeout(e.target.value)} className={selectClass}>
                <option value="1">1 hour</option>
                <option value="4">4 hours</option>
                <option value="8">8 hours</option>
                <option value="24">24 hours</option>
                <option value="never">Never</option>
              </select>
            </Field>
          </div>
          <Button size="sm" disabled={timeoutSaving} onClick={saveTimeout} className="mb-0.5">
            {timeoutSaving ? (
              <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin inline-block" />
            ) : timeoutSaved ? (
              <><Check className="w-4 h-4 mr-1.5" />Saved</>
            ) : 'Save'}
          </Button>
        </div>
      </Card>
    </div>
  );
}

// ─── Tab: SSO / SAML ──────────────────────────────────────────────────────────

function SsoTab() {
  const { can: canSso } = usePlan();
  type SsoProvider = 'okta' | 'azure' | 'google' | 'custom';
  interface SsoConfig { isEnabled: boolean; provider: SsoProvider; metadataUrl: string; entityId: string; ssoUrl: string; sloUrl: string; x509Cert: string; nameIdFormat: string; attrEmail: string; attrName: string; }
  const SSO_DEFAULTS: SsoConfig = { isEnabled: false, provider: 'custom', metadataUrl: '', entityId: '', ssoUrl: '', sloUrl: '', x509Cert: '', nameIdFormat: 'email', attrEmail: 'email', attrName: 'name' };
  const [ssoConfig, setSsoConfig] = useState<SsoConfig>(SSO_DEFAULTS);
  const [ssoLoading, setSsoLoading] = useState(false);
  const [ssoSaving, setSsoSaving] = useState(false);
  const [ssoSaved, setSsoSaved] = useState(false);
  const [ssoError, setSsoError] = useState('');
  const [ssoManual, setSsoManual] = useState(false);

  const SSO_PROVIDERS: { value: SsoProvider; label: string; hint: string }[] = [
    { value: 'okta',   label: 'Okta',             hint: 'Enter your Okta Metadata URL from Admin → Applications → App → Sign On → Identity Provider metadata' },
    { value: 'azure',  label: 'Azure AD / Entra',  hint: 'Enter the App Federation Metadata URL from Azure AD → Enterprise Applications → App → Single sign-on' },
    { value: 'google', label: 'Google Workspace',  hint: 'Download metadata from Admin Console → Apps → SAML Apps → App → Service Provider Details' },
    { value: 'custom', label: 'Custom SAML 2.0',   hint: 'Enter your IdP metadata URL or configure fields manually' },
  ];

  useEffect(() => {
    if (canSso('sso_saml')) {
      setSsoLoading(true);
      api.get<{ data: SsoConfig }>('/sso').then((d) => setSsoConfig(d.data ?? SSO_DEFAULTS)).catch(() => {}).finally(() => setSsoLoading(false));
    }
  }, []);

  const saveSso = async () => {
    setSsoSaving(true);
    setSsoError('');
    try {
      await api.put('/sso', ssoConfig);
      setSsoSaved(true);
      setTimeout(() => setSsoSaved(false), 3000);
    } catch (err: unknown) {
      setSsoError((err as { message?: string })?.message || 'Failed to save SSO configuration.');
    } finally {
      setSsoSaving(false);
    }
  };

  return (
    <PlanGate feature="sso_saml" mode="blur">
      <div className="space-y-6">
      <Card className="p-6">
        <div className="flex items-start gap-4 mb-6">
          <div className="w-10 h-10 rounded-lg bg-indigo-100 dark:bg-indigo-900/30 flex items-center justify-center flex-shrink-0">
            <LogIn className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
          </div>
          <div className="flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">SSO / SAML Integration</h2>
              {ssoConfig.isEnabled && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-success-100 dark:bg-success-900/30 text-success-700 dark:text-success-400">
                  <CheckCircle2 className="w-3 h-3" /> Enabled
                </span>
              )}
            </div>
            <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">
              Let your team sign in with Okta, Azure AD, Google Workspace, or any SAML 2.0 identity provider.
            </p>
          </div>
        </div>

        {ssoLoading ? (
          <div className="flex justify-center py-8">
            <span className="w-5 h-5 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : (
          <div className="space-y-5">
            {/* Enable toggle */}
            <div className="flex items-center justify-between p-3 bg-neutral-50 dark:bg-neutral-800/50 rounded-lg">
              <div>
                <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">Enable SSO</p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">Require team members to sign in via your identity provider</p>
              </div>
              <button
                onClick={() => setSsoConfig(c => ({ ...c, isEnabled: !c.isEnabled }))}
                className={`relative w-11 h-6 rounded-full transition-colors flex-shrink-0 ${ssoConfig.isEnabled ? 'bg-primary-600 dark:bg-primary-500' : 'bg-neutral-300 dark:bg-neutral-600'}`}
              >
                <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${ssoConfig.isEnabled ? 'translate-x-5' : ''}`} />
              </button>
            </div>

            {/* Provider selector */}
            <Field label="Identity Provider">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {SSO_PROVIDERS.map((p) => (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => setSsoConfig(c => ({ ...c, provider: p.value }))}
                    className={`px-3 py-2 rounded-lg border text-sm font-medium transition-colors ${ssoConfig.provider === p.value ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20 text-primary-700 dark:text-primary-300' : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-neutral-600'}`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                {SSO_PROVIDERS.find(p => p.value === ssoConfig.provider)?.hint}
              </p>
            </Field>

              {/* Metadata URL or manual fields */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
                    IdP Metadata URL <span className="text-neutral-400 font-normal">(recommended)</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setSsoManual(v => !v)}
                    className="text-xs text-primary-600 dark:text-primary-400 hover:underline"
                  >
                    {ssoManual ? 'Use metadata URL' : 'Configure manually'}
                  </button>
                </div>
                {!ssoManual ? (
                  <input
                    type="url"
                    value={ssoConfig.metadataUrl}
                    onChange={e => setSsoConfig(c => ({ ...c, metadataUrl: e.target.value }))}
                    placeholder="https://your-idp.example.com/metadata.xml"
                    className={inputClass}
                  />
                ) : (
                  <div className="space-y-4 pt-1">
                    <Field label="Entity ID / Issuer">
                      <input type="url" value={ssoConfig.entityId} onChange={e => setSsoConfig(c => ({ ...c, entityId: e.target.value }))} placeholder="https://your-idp.example.com/issuer" className={inputClass} />
                    </Field>
                    <Field label="SSO URL (Single Sign-On)">
                      <input type="url" value={ssoConfig.ssoUrl} onChange={e => setSsoConfig(c => ({ ...c, ssoUrl: e.target.value }))} placeholder="https://your-idp.example.com/sso/saml" className={inputClass} />
                    </Field>
                    <Field label="SLO URL (Single Logout)" hint="Optional — required for single-logout support">
                      <input type="url" value={ssoConfig.sloUrl} onChange={e => setSsoConfig(c => ({ ...c, sloUrl: e.target.value }))} placeholder="https://your-idp.example.com/slo/saml" className={inputClass} />
                    </Field>
                    <Field label="x509 Certificate" hint="Paste the PEM-encoded public certificate from your IdP">
                      <textarea
                        rows={5}
                        value={ssoConfig.x509Cert}
                        onChange={e => setSsoConfig(c => ({ ...c, x509Cert: e.target.value }))}
                        placeholder="-----BEGIN CERTIFICATE-----&#10;MIIBkTCB+wIJ...&#10;-----END CERTIFICATE-----"
                        className={`${inputClass} resize-y font-mono text-xs`}
                      />
                    </Field>
                    <Field label="NameID Format">
                      <select value={ssoConfig.nameIdFormat} onChange={e => setSsoConfig(c => ({ ...c, nameIdFormat: e.target.value }))} className={selectClass}>
                        <option value="email">Email Address (urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress)</option>
                        <option value="persistent">Persistent (urn:oasis:names:tc:SAML:2.0:nameid-format:persistent)</option>
                        <option value="transient">Transient (urn:oasis:names:tc:SAML:2.0:nameid-format:transient)</option>
                        <option value="unspecified">Unspecified</option>
                      </select>
                    </Field>
                  </div>
                )}
              </div>

              {/* Attribute mapping */}
              <div className="rounded-lg border border-neutral-200 dark:border-neutral-700 p-4 space-y-3">
                <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Attribute Mapping</p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">Map SAML assertion attributes to VolunteerFlow user fields. Use the attribute name your IdP sends.</p>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Email attribute">
                    <input type="text" value={ssoConfig.attrEmail} onChange={e => setSsoConfig(c => ({ ...c, attrEmail: e.target.value }))} placeholder="email" className={inputClass} />
                  </Field>
                  <Field label="Display name attribute">
                    <input type="text" value={ssoConfig.attrName} onChange={e => setSsoConfig(c => ({ ...c, attrName: e.target.value }))} placeholder="name" className={inputClass} />
                  </Field>
                </div>
              </div>

              {/* SP details (read-only) */}
              <div className="rounded-lg bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-200 dark:border-neutral-700 p-4 space-y-2">
                <p className="text-xs font-semibold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider mb-2">Your Service Provider (SP) Details</p>
                {[
                  ['ACS URL', 'https://app.volunteerflow.us/api/sso/callback'],
                  ['Entity ID', 'https://app.volunteerflow.us'],
                  ['Metadata URL', 'https://app.volunteerflow.us/api/sso/metadata'],
                ].map(([label, val]) => (
                  <div key={label} className="flex items-center gap-2">
                    <span className="text-xs text-neutral-500 dark:text-neutral-400 w-24 flex-shrink-0">{label}</span>
                    <code className="text-xs bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded px-2 py-1 flex-1 truncate text-neutral-700 dark:text-neutral-300">{val}</code>
                    <button type="button" onClick={() => navigator.clipboard.writeText(val)} className="p-1 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300 flex-shrink-0"><Copy className="w-3.5 h-3.5" /></button>
                  </div>
                ))}
              </div>

              {ssoError && (
                <p className="flex items-center gap-2 text-sm text-danger-600 dark:text-danger-400 bg-danger-50 dark:bg-danger-900/20 border border-danger-200 dark:border-danger-800 rounded-lg px-3 py-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />{ssoError}
                </p>
              )}

              <div className="flex items-center gap-3 pt-1">
                <Button onClick={saveSso} disabled={ssoSaving} className="flex items-center gap-2">
                  {ssoSaving ? <><span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />Saving…</> : ssoSaved ? <><Check className="w-4 h-4" />Saved</> : 'Save SSO Configuration'}
                </Button>
              </div>
            </div>
          )}
        </Card>
      </div>
    </PlanGate>
  );
}

// ─── Tab: Roles & Permissions ─────────────────────────────────────────────────

const DEFAULT_PERMISSIONS: Record<string, string> = {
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

const PERM_KEYS = Object.keys(DEFAULT_PERMISSIONS);

const ROLE_COLORS = [
  'bg-primary-100 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300',
  'bg-warning-100 text-warning-700 dark:bg-warning-900/30 dark:text-warning-300',
  'bg-success-100 text-success-700 dark:bg-success-900/30 dark:text-success-300',
  'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300',
  'bg-pink-100 text-pink-700 dark:bg-pink-900/30 dark:text-pink-300',
  'bg-neutral-100 text-neutral-600 dark:bg-neutral-700 dark:text-neutral-300',
];

function RolesTab() {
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

// ─── Tab: Branding ────────────────────────────────────────────────────────────


interface BillingData {
  plan: PlanId;
  billingCycle: BillingCycle;
  renewsAt: string;
  subscriptionStatus: string | null;
  billingProvider: string | null;
  features?: Partial<PlanFeatures>;
}

interface Invoice {
  id: string;
  provider: string;
  amount_cents: number;
  currency: string;
  status: string;
  description: string;
  invoice_url: string;
  invoice_pdf: string;
  period_start: string | null;
  period_end: string | null;
  created_at: string;
}

const PAYPAL_CLIENT_ID = process.env.NEXT_PUBLIC_PAYPAL_CLIENT_ID || '';

// ─── Change Plan Modal ────────────────────────────────────────────────────────

function ChangePlanModal({
  isOpen,
  onClose,
  currentPlan,
  currentCycle,
  onSelectPlan,
}: {
  isOpen: boolean;
  onClose: () => void;
  currentPlan: PlanId;
  currentCycle: BillingCycle;
  onSelectPlan: (plan: PlanId, cycle: BillingCycle) => void;
}) {
  const [cycle, setCycle] = useState<BillingCycle>(currentCycle);

  useEffect(() => {
    if (isOpen) setCycle(currentCycle);
  }, [isOpen, currentCycle]);

  if (!isOpen) return null;

  const plans: PlanId[] = ['discover', 'grow'];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl p-6 w-full max-w-2xl mx-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">Change Plan</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 transition-colors focus:outline-none"
            aria-label="Close"
          >
            <X size={20} />
          </button>
        </div>

        {/* Billing cycle toggle */}
        <div className="flex items-center gap-2 mb-6 mt-4">
          <span className="text-sm text-neutral-500 dark:text-neutral-400 mr-1">Billing:</span>
          {(['monthly', 'yearly'] as BillingCycle[]).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCycle(c)}
              className={`px-4 py-1.5 rounded-full text-sm font-medium transition ${
                cycle === c
                  ? 'bg-primary-600 text-white'
                  : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-700'
              }`}
            >
              {c === 'monthly' ? 'Monthly' : (
                <span>Yearly <span className="text-xs opacity-80">save ~{getYearlySavings(PLANS.grow)}%</span></span>
              )}
            </button>
          ))}
        </div>

        {/* Plan cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {plans.map((planId) => {
            const p = PLANS[planId];
            const isCurrent = planId === currentPlan;
            const price = cycle === 'yearly' ? p.yearlyPrice : p.monthlyPrice;
            return (
              <div
                key={planId}
                className={`rounded-xl border-2 p-5 relative ${
                  isCurrent
                    ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20'
                    : 'border-neutral-200 dark:border-neutral-700'
                }`}
              >
                {isCurrent && (
                  <span className="absolute top-3 right-3 text-xs font-bold text-primary-600 dark:text-primary-400 bg-primary-100 dark:bg-primary-900/40 px-2 py-0.5 rounded-full">
                    Current
                  </span>
                )}
                {p.badge && !isCurrent && (
                  <span className="absolute top-3 right-3 text-xs font-bold text-amber-600 dark:text-amber-400 bg-amber-100 dark:bg-amber-900/40 px-2 py-0.5 rounded-full">
                    {p.badge}
                  </span>
                )}
                <h3 className="text-base font-bold text-neutral-900 dark:text-neutral-100 mb-1">{p.name}</h3>
                <div className="mb-3">
                  <span className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">${price}</span>
                  <span className="text-sm text-neutral-500 dark:text-neutral-400 ml-1">/{cycle === 'yearly' ? 'year' : 'month'}</span>
                </div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-4">{p.description}</p>
                <ul className="space-y-1.5 mb-5">
                  {[
                    `${p.limits.adminUsers === 'unlimited' ? 'Unlimited' : `Up to ${p.limits.adminUsers}`} admin seats`,
                    'Unlimited volunteers',
                    `${p.limits.storageGb === 'unlimited' ? 'Unlimited' : `${p.limits.storageGb} GB`} storage`,
                    ...(planId === 'grow' ? ['Custom branding & hours tracking', 'Applicant vetting & file library'] : []),
                  ].map((feat) => (
                    <li key={feat} className="flex items-center gap-1.5 text-xs text-neutral-600 dark:text-neutral-400">
                      <Check size={12} className="text-success-500 shrink-0" />
                      {feat}
                    </li>
                  ))}
                </ul>
                <Button
                  variant={isCurrent ? 'outline' : 'primary'}
                  className="w-full"
                  disabled={isCurrent}
                  onClick={() => { if (!isCurrent) onSelectPlan(planId, cycle); }}
                >
                  {isCurrent ? 'Current plan' : planId === 'grow' ? 'Upgrade to Grow' : 'Downgrade to Discover'}
                </Button>
              </div>
            );
          })}
        </div>

        <p className="text-xs text-neutral-400 dark:text-neutral-500 mt-4 text-center">
          Need Enterprise?{' '}
          <a href="mailto:hello@volunteerflow.us" className="underline hover:text-neutral-600 dark:hover:text-neutral-300">
            Contact us
          </a>
        </p>
      </div>
    </div>
  );
}

function BillingTab() {
  const { _loadFromServer } = usePlan();
  const [loading, setLoading] = useState(true);
  const [billingData, setBillingData] = useState<BillingData | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [cycleUpdating, setCycleUpdating] = useState(false);
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [portalLoading, setPortalLoading] = useState(false);
  const [paypalError, setPaypalError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [isGatewayOpen, setIsGatewayOpen] = useState(false);
  const [isChangePlanOpen, setIsChangePlanOpen] = useState(false);
  const [pendingPlan, setPendingPlan] = useState<{ plan: PlanId; billingCycle: BillingCycle } | null>(null);

  const refresh = useCallback(() => {
    setLoading(true);
    Promise.all([
      api.get<BillingData>('/billing/plan'),
      api.get<Invoice[]>('/billing/invoices'),
    ]).then(([billing, invs]) => {
      setBillingData(billing);
      _loadFromServer(billing.plan, billing.features ?? {});
      setInvoices(invs);
    }).catch(() => {}).finally(() => setLoading(false));
  }, [_loadFromServer]);

  useEffect(() => {
    refresh();
    // Show success message if redirected back from Stripe
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('stripe') === 'success') {
      setSuccessMsg('Subscription activated! Your plan is now live.');
      const url = new URL(window.location.href);
      url.searchParams.delete('stripe');
      window.history.replaceState({}, '', url.toString());
    }
  }, [refresh]);

  const plan = billingData ? PLANS[billingData.plan] : null;
  const price = billingData?.billingCycle === 'yearly' ? plan?.yearlyPrice : plan?.monthlyPrice;
  const isSubscribed = billingData?.subscriptionStatus === 'active';
  const hasPaidPlan = plan?.monthlyPrice != null;

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

  const formatAmount = (cents: number, currency: string) =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency: currency.toUpperCase() }).format(cents / 100);

  const switchCycle = async (cycle: BillingCycle) => {
    if (!billingData || billingData.billingCycle === cycle || cycleUpdating) return;
    const prev = billingData;
    setBillingData({ ...billingData, billingCycle: cycle });
    setCycleUpdating(true);
    try {
      await api.put('/billing/plan', { plan: billingData.plan, billingCycle: cycle });
    } catch {
      setBillingData(prev);
    } finally {
      setCycleUpdating(false);
    }
  };

  const handleStripeCheckout = async () => {
    if (!billingData) return;
    setCheckoutLoading(true);
    const target = pendingPlan ?? { plan: billingData.plan, billingCycle: billingData.billingCycle };
    try {
      const { url } = await api.post<{ url: string }>('/billing/stripe/checkout', {
        plan: target.plan, billingCycle: target.billingCycle,
      });
      window.location.href = url;
    } catch (err: any) {
      setPaypalError(err?.message || 'Failed to start Stripe checkout');
      setCheckoutLoading(false);
    }
  };

  const handleStripePortal = async () => {
    setPortalLoading(true);
    try {
      const { url } = await api.post<{ url: string }>('/billing/stripe/portal', {});
      window.location.href = url;
    } catch (err: any) {
      setPaypalError(err?.message || 'Failed to open billing portal');
      setPortalLoading(false);
    }
  };

  const handlePayPalApprove = async (data: { subscriptionID: string | null }) => {
    if (!billingData || !data.subscriptionID) return;
    const target = pendingPlan ?? { plan: billingData.plan, billingCycle: billingData.billingCycle };
    try {
      await api.post('/billing/paypal/activate', {
        subscriptionId: data.subscriptionID,
        plan: target.plan,
        billingCycle: target.billingCycle,
      });
      setSuccessMsg('PayPal subscription activated! Your plan is now live.');
      setPendingPlan(null);
      refresh();
    } catch (err: any) {
      setPaypalError(err?.message || 'Failed to activate PayPal subscription');
    }
  };

  const handleSelectPlan = async (newPlan: PlanId, newCycle: BillingCycle) => {
    if (!billingData) return;
    setIsChangePlanOpen(false);
    const planOrder: PlanId[] = ['discover', 'grow', 'enterprise'];
    const isUpgrade = planOrder.indexOf(newPlan) > planOrder.indexOf(billingData.plan as PlanId);
    if (isUpgrade) {
      setPendingPlan({ plan: newPlan, billingCycle: newCycle });
      setIsGatewayOpen(true);
    } else {
      // Downgrade — update via API directly
      try {
        await api.put('/billing/plan', { plan: newPlan, billingCycle: newCycle });
        setSuccessMsg(`Plan changed to ${PLANS[newPlan].name}. Changes take effect at the end of your billing period.`);
        refresh();
      } catch (err: any) {
        setPaypalError(err?.message || 'Failed to change plan');
      }
    }
  };

  if (loading) {
    return <div className="flex justify-center py-16"><span className="w-6 h-6 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" /></div>;
  }

  return (
    <div className="space-y-6">
      {successMsg && (
        <div className="flex items-center gap-3 p-4 bg-success-50 dark:bg-success-900/20 border border-success-200 dark:border-success-800 rounded-xl">
          <Check className="w-5 h-5 text-success-600 dark:text-success-400 shrink-0" />
          <p className="text-sm font-medium text-success-800 dark:text-success-200">{successMsg}</p>
          <button onClick={() => setSuccessMsg('')} className="ml-auto text-success-600 hover:text-success-800"><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* Current Plan */}
      <Card className="p-6">
        <div className="flex items-start justify-between mb-5">
          <SectionTitle title="Current Plan" />
          <Button size="sm" variant="outline" onClick={() => setIsChangePlanOpen(true)}>Change Plan</Button>
        </div>
        {plan ? (
          <div className="p-4 bg-primary-50 dark:bg-primary-900/20 border border-primary-200 dark:border-primary-800 rounded-xl">
            <div className="flex items-center justify-between mb-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-bold text-neutral-900 dark:text-neutral-100">{plan.name}</h3>
                  {isSubscribed ? (
                    <span className="text-xs font-bold text-success-600 dark:text-success-400 bg-success-100 dark:bg-success-900/40 px-2 py-0.5 rounded-full">Active</span>
                  ) : (
                    <span className="text-xs font-bold text-neutral-500 dark:text-neutral-400 bg-neutral-100 dark:bg-neutral-800 px-2 py-0.5 rounded-full">
                      {hasPaidPlan ? 'Unpaid' : 'Free'}
                    </span>
                  )}
                </div>
                <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1">
                  {isSubscribed
                    ? `Billed ${billingData!.billingCycle} · Renews ${formatDate(billingData!.renewsAt)}`
                    : plan.description}
                </p>
              </div>
              {price != null ? (
                <div className="text-right">
                  <p className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">${price}</p>
                  <p className="text-sm text-neutral-500 dark:text-neutral-400">/{billingData!.billingCycle === 'yearly' ? 'year' : 'month'}</p>
                </div>
              ) : (
                <span className="text-sm font-semibold text-neutral-500 dark:text-neutral-400">Custom pricing</span>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 pt-4 border-t border-primary-200 dark:border-primary-800">
              {([
                ['Admin seats', plan.limits.adminUsers === 'unlimited' ? 'Unlimited' : `Up to ${plan.limits.adminUsers}`],
                ['Volunteers', plan.limits.volunteers === 'unlimited' ? 'Unlimited' : String(plan.limits.volunteers)],
                ['Storage', plan.limits.storageGb === 'unlimited' ? 'Unlimited' : `${plan.limits.storageGb} GB`],
                ['Events', plan.limits.eventsPerMonth === 'unlimited' ? 'Unlimited' : `${plan.limits.eventsPerMonth}/mo`],
              ] as [string, string][]).map(([k, v]) => (
                <div key={k}>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">{k}</p>
                  <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{v}</p>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-sm text-neutral-500">No active plan found.</p>
        )}
      </Card>

      {/* Billing Cycle (only for paid plans) */}
      {hasPaidPlan && (
        <Card className="p-6">
          <SectionTitle title="Billing Cycle" subtitle="Switch between monthly and yearly — yearly saves you money" />
          <div className="flex gap-3 mt-1">
            {(['monthly', 'yearly'] as BillingCycle[]).map((cycle) => {
              const active = billingData?.billingCycle === cycle;
              const savings = cycle === 'yearly' && plan ? getYearlySavings(plan) : 0;
              return (
                <button
                  key={cycle}
                  disabled={cycleUpdating}
                  onClick={() => switchCycle(cycle)}
                  className={`flex-1 max-w-[14rem] p-4 rounded-xl border-2 text-left transition-all ${
                    active
                      ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20'
                      : 'border-neutral-200 dark:border-neutral-700 hover:border-neutral-300 dark:hover:border-neutral-600 cursor-pointer'
                  }`}
                >
                  <p className={`text-sm font-semibold ${active ? 'text-primary-700 dark:text-primary-300' : 'text-neutral-700 dark:text-neutral-300'}`}>
                    {cycle === 'monthly' ? 'Monthly' : 'Yearly'}
                  </p>
                  <p className="text-xs mt-0.5 text-neutral-500 dark:text-neutral-400">
                    {cycle === 'yearly' && savings > 0
                      ? <span className="text-success-600 dark:text-success-400 font-medium">Save {savings}% vs monthly</span>
                      : 'Pay month-to-month'}
                  </p>
                </button>
              );
            })}
          </div>
        </Card>
      )}

      {/* Payment / Subscription */}
      {hasPaidPlan && (
        <Card className="p-6">
          <SectionTitle
            title={isSubscribed ? 'Subscription' : 'Subscribe'}
            subtitle={isSubscribed ? 'Manage your payment method and subscription' : 'Choose a payment method to activate your plan'}
          />

          {paypalError && (
            <div className="mb-4 flex items-center gap-2 p-3 bg-danger-50 dark:bg-danger-900/20 border border-danger-200 dark:border-danger-800 rounded-lg text-sm text-danger-700 dark:text-danger-300">
              <AlertTriangle className="w-4 h-4 shrink-0" />{paypalError}
              <button onClick={() => setPaypalError('')} className="ml-auto"><X className="w-4 h-4" /></button>
            </div>
          )}

          {isSubscribed ? (
            /* ── Manage existing subscription ── */
            <div className="space-y-4">
              <div className="flex items-center gap-3 p-4 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl border border-neutral-200 dark:border-neutral-700">
                <div className="w-10 h-10 rounded-full bg-success-100 dark:bg-success-900/30 flex items-center justify-center shrink-0">
                  <Check className="w-5 h-5 text-success-600 dark:text-success-400" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">Subscription active</p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                    via {billingData?.billingProvider === 'paypal' ? 'PayPal' : 'Stripe'} · renews {formatDate(billingData!.renewsAt)}
                  </p>
                </div>
              </div>

              {billingData?.billingProvider !== 'paypal' && (
                <Button
                  variant="outline"
                  onClick={handleStripePortal}
                  disabled={portalLoading}
                  className="w-full sm:w-auto"
                >
                  <ExternalLink className="w-4 h-4 mr-2" />
                  {portalLoading ? 'Opening…' : 'Manage billing & payment method'}
                </Button>
              )}
            </div>
          ) : (
            /* ── Subscribe UI ── */
            <div className="space-y-4">
              <p className="text-sm text-neutral-600 dark:text-neutral-400">
                Activate your <strong>{plan?.name}</strong> plan for{' '}
                <strong>${price}/{billingData?.billingCycle === 'yearly' ? 'year' : 'month'}</strong>.
              </p>
              <Button
                variant="primary"
                onClick={() => setIsGatewayOpen(true)}
                className="w-full sm:w-auto"
              >
                Subscribe
              </Button>
              <PaymentGatewayModal
                isOpen={isGatewayOpen}
                onClose={() => { setIsGatewayOpen(false); setPendingPlan(null); }}
                planName={pendingPlan ? PLANS[pendingPlan.plan].name : (plan?.name ?? '')}
                billingCycle={pendingPlan?.billingCycle ?? billingData?.billingCycle ?? 'monthly'}
                price={
                  pendingPlan
                    ? (pendingPlan.billingCycle === 'yearly' ? PLANS[pendingPlan.plan].yearlyPrice : PLANS[pendingPlan.plan].monthlyPrice) ?? 0
                    : price ?? 0
                }
                plan={pendingPlan?.plan ?? billingData?.plan ?? ''}
                onStripeClick={handleStripeCheckout}
                onPayPalApprove={handlePayPalApprove}
                onPayPalError={() => setPaypalError('PayPal encountered an error. Please try again or use card payment.')}
                stripeLoading={checkoutLoading}
              />
            </div>
          )}
        </Card>
      )}

      <ChangePlanModal
        isOpen={isChangePlanOpen}
        onClose={() => setIsChangePlanOpen(false)}
        currentPlan={(billingData?.plan ?? 'discover') as PlanId}
        currentCycle={billingData?.billingCycle ?? 'monthly'}
        onSelectPlan={handleSelectPlan}
      />

      {/* Billing History */}
      <Card className="p-6">
        <SectionTitle title="Billing History" />
        {invoices.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 text-center">
            <div className="w-12 h-12 rounded-full bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center mb-3">
              <Database className="w-6 h-6 text-neutral-400" />
            </div>
            <p className="text-sm font-medium text-neutral-600 dark:text-neutral-400">No invoices yet</p>
            <p className="text-xs text-neutral-400 dark:text-neutral-500 mt-1">Your billing history will appear here after your first charge</p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-700">
            <table className="w-full text-sm">
              <thead className="bg-neutral-50 dark:bg-neutral-800/50">
                <tr>
                  {['Date', 'Description', 'Amount', 'Status', ''].map((h) => (
                    <th key={h} className="text-left text-xs font-semibold text-neutral-500 dark:text-neutral-400 px-4 py-3">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/30 transition-colors">
                    <td className="px-4 py-3 text-neutral-600 dark:text-neutral-400 whitespace-nowrap">
                      {new Date(inv.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                    </td>
                    <td className="px-4 py-3 text-neutral-700 dark:text-neutral-300">{inv.description || `${inv.provider === 'paypal' ? 'PayPal' : 'Stripe'} subscription`}</td>
                    <td className="px-4 py-3 font-semibold text-neutral-900 dark:text-neutral-100 whitespace-nowrap">{formatAmount(inv.amount_cents, inv.currency)}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full ${
                        inv.status === 'paid'
                          ? 'bg-success-100 dark:bg-success-900/30 text-success-700 dark:text-success-300'
                          : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400'
                      }`}>
                        {inv.status === 'paid' && <Check className="w-3 h-3" />}
                        {inv.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {inv.invoice_url && (
                        <a href={inv.invoice_url} target="_blank" rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-primary-600 dark:text-primary-400 hover:underline">
                          <ExternalLink className="w-3 h-3" />View
                        </a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

// ─── Tab: Data ────────────────────────────────────────────────────────────────

interface RetentionSettings { volunteers: string; events: string; applications: string; }

type DangerAction = 'applications' | 'account' | null;

const EXPORT_TYPES = [
  { type: 'volunteers',   label: 'Volunteer Data',   desc: 'All volunteer profiles, skills, and contact info', format: 'CSV' },
  { type: 'events',       label: 'Event History',    desc: 'All events, shifts, and participation records',    format: 'CSV' },
  { type: 'applications', label: 'Applications',     desc: 'All submissions joined with volunteer and event',  format: 'CSV' },
  { type: 'hours',        label: 'Hours Logs',       desc: 'Volunteer hours audit — sorted by total hours',   format: 'CSV' },
  { type: 'full',         label: 'Full Data Export', desc: 'Everything — volunteers, events, applications, members, training', format: 'JSON' },
] as const;

const RETENTION_OPTIONS = [
  { value: '6',       label: '6 months' },
  { value: '12',      label: '12 months' },
  { value: '24',      label: '24 months' },
  { value: '36',      label: '36 months' },
  { value: 'forever', label: 'Keep forever' },
];

function DataTab() {
  const [exportingType, setExportingType] = useState<string | null>(null);
  const [exportError, setExportError] = useState('');

  const [retention, setRetention] = useState<RetentionSettings>({ volunteers: '12', events: '36', applications: '24' });
  const [retentionLoading, setRetentionLoading] = useState(true);
  const [retentionSaving, setRetentionSaving] = useState(false);
  const [retentionSaved, setRetentionSaved] = useState(false);

  const [dangerAction, setDangerAction] = useState<DangerAction>(null);
  const [dangerConfirm, setDangerConfirm] = useState('');
  const [dangerLoading, setDangerLoading] = useState(false);
  const [dangerError, setDangerError] = useState('');

  useEffect(() => {
    api.get<RetentionSettings>('/data/retention')
      .then(setRetention)
      .catch(() => {})
      .finally(() => setRetentionLoading(false));
  }, []);

  const handleExport = async (type: string) => {
    setExportingType(type);
    setExportError('');
    try {
      const token = typeof window !== 'undefined' ? sessionStorage.getItem('vf_token') : null;
      const base = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api').replace(/\/$/, '');
      const res = await fetch(`${base}/data/export?type=${type}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const ext = type === 'full' ? 'json' : 'csv';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${type}-export.${ext}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setExportError(err?.message || 'Export failed. Please try again.');
    } finally {
      setExportingType(null);
    }
  };

  const saveRetention = async () => {
    setRetentionSaving(true);
    try {
      await api.put('/data/retention', retention);
      setRetentionSaved(true);
      setTimeout(() => setRetentionSaved(false), 2500);
    } catch { /* silent */ } finally {
      setRetentionSaving(false);
    }
  };

  const openDanger = (action: DangerAction) => {
    setDangerAction(action);
    setDangerConfirm('');
    setDangerError('');
  };

  const executeDanger = async () => {
    if (!dangerAction) return;
    const required = dangerAction === 'account' ? 'DELETE ORGANIZATION' : 'DELETE';
    if (dangerConfirm !== required) {
      setDangerError(`Type "${required}" exactly to confirm`);
      return;
    }
    setDangerLoading(true);
    setDangerError('');
    try {
      await api.delete(`/data/${dangerAction}`);
      setDangerAction(null);
      if (dangerAction === 'account') {
        // Wipe local state and redirect to auth
        sessionStorage.removeItem('vf_token');
        sessionStorage.removeItem('vf_user');
        window.location.href = '/landing';
      }
    } catch (err: any) {
      setDangerError(err?.message || 'Action failed. Please try again.');
    } finally {
      setDangerLoading(false);
    }
  };

  const selectClass = 'text-sm px-3 py-2 border border-neutral-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none';

  return (
    <div className="space-y-6">
      {/* Export Data */}
      <Card className="p-6">
        <SectionTitle title="Export Data" subtitle="Download your organization's data — files are generated fresh on demand" />
        {exportError && (
          <div className="mb-4 flex items-center gap-2 p-3 bg-danger-50 dark:bg-danger-900/20 border border-danger-200 dark:border-danger-800 rounded-lg text-sm text-danger-700 dark:text-danger-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />{exportError}
          </div>
        )}
        <div className="space-y-2">
          {EXPORT_TYPES.map(({ type, label, desc, format }) => {
            const isExporting = exportingType === type;
            const anyExporting = exportingType !== null;
            return (
              <div key={type} className="flex items-center justify-between p-4 border border-neutral-200 dark:border-neutral-700 rounded-lg hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors">
                <div>
                  <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{label}</p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">{desc} · <span className="font-medium">{format}</span></p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={anyExporting}
                  onClick={() => handleExport(type)}
                >
                  {isExporting ? (
                    <><span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin mr-1.5" />Exporting…</>
                  ) : (
                    <><Upload className="w-3.5 h-3.5 mr-1.5" />Export</>
                  )}
                </Button>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Data Retention */}
      <Card className="p-6">
        <SectionTitle title="Data Retention" subtitle="Control how long historical records are kept before auto-deletion" />
        {retentionLoading ? (
          <div className="flex justify-center py-6"><span className="w-5 h-5 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" /></div>
        ) : (
          <>
            <div className="space-y-4 mt-1">
              {([
                ['volunteers',   'Volunteer records',   'Inactive volunteer profiles and contact info'],
                ['events',       'Completed event data','Event details and participation logs'],
                ['applications', 'Application records', 'Submitted forms and approval decisions'],
              ] as [keyof RetentionSettings, string, string][]).map(([key, label, hint]) => (
                <div key={key} className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">{label}</p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">{hint}</p>
                  </div>
                  <select
                    className={selectClass}
                    value={retention[key]}
                    onChange={(e) => setRetention(prev => ({ ...prev, [key]: e.target.value }))}
                  >
                    {RETENTION_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                </div>
              ))}
            </div>
            <div className="mt-4 flex items-center gap-3">
              <Button size="sm" variant="primary" onClick={saveRetention} disabled={retentionSaving}>
                {retentionSaving ? 'Saving…' : retentionSaved ? <><Check className="w-3.5 h-3.5 mr-1" />Saved</> : 'Save retention settings'}
              </Button>
            </div>
          </>
        )}
      </Card>

      {/* Danger Zone */}
      <Card className="p-6 border-2 border-danger-200 dark:border-danger-900">
        <div className="flex items-start gap-3 mb-5">
          <div className="w-10 h-10 rounded-lg bg-danger-100 dark:bg-danger-900/40 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5 text-danger-600 dark:text-danger-400" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-danger-700 dark:text-danger-400">Danger Zone</h2>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">These actions are permanent and cannot be undone.</p>
          </div>
        </div>

        <div className="space-y-3">
          {/* Reset applications */}
          <div className="p-4 bg-danger-50 dark:bg-danger-900/20 rounded-lg border border-danger-200 dark:border-danger-900">
            {dangerAction === 'applications' ? (
              <div className="space-y-3">
                <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">Confirm: Reset all application records?</p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">This deletes every submitted application. Volunteers and events are preserved.</p>
                {dangerError && <p className="text-xs text-danger-600 dark:text-danger-400">{dangerError}</p>}
                <p className="text-xs text-neutral-600 dark:text-neutral-400">Type <strong>DELETE</strong> to confirm</p>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={dangerConfirm}
                    onChange={(e) => setDangerConfirm(e.target.value)}
                    placeholder="DELETE"
                    className={inputClass + ' max-w-[12rem]'}
                    autoFocus
                  />
                  <Button size="sm" variant="danger" onClick={executeDanger} disabled={dangerLoading}>
                    {dangerLoading ? 'Deleting…' : 'Confirm reset'}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setDangerAction(null)} disabled={dangerLoading}>Cancel</Button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">Reset all application records</p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">Permanently deletes all submitted applications and vetting data</p>
                </div>
                <Button size="sm" variant="danger" onClick={() => openDanger('applications')}>Reset Applications</Button>
              </div>
            )}
          </div>

          {/* Delete org */}
          <div className="p-4 bg-danger-50 dark:bg-danger-900/20 rounded-lg border border-danger-200 dark:border-danger-900">
            {dangerAction === 'account' ? (
              <div className="space-y-3">
                <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">Confirm: Delete all organization data?</p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">Wipes volunteers, events, applications, files, training records, and resets your account. You will be logged out.</p>
                {dangerError && <p className="text-xs text-danger-600 dark:text-danger-400">{dangerError}</p>}
                <p className="text-xs text-neutral-600 dark:text-neutral-400">Type <strong>DELETE ORGANIZATION</strong> to confirm</p>
                <div className="flex items-center gap-2 flex-wrap">
                  <input
                    type="text"
                    value={dangerConfirm}
                    onChange={(e) => setDangerConfirm(e.target.value)}
                    placeholder="DELETE ORGANIZATION"
                    className={inputClass + ' max-w-[16rem]'}
                    autoFocus
                  />
                  <Button size="sm" variant="danger" onClick={executeDanger} disabled={dangerLoading}>
                    {dangerLoading ? 'Deleting…' : 'Confirm delete'}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setDangerAction(null)} disabled={dangerLoading}>Cancel</Button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">Delete organization</p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">Permanently removes all volunteers, events, applications, files, and training data</p>
                </div>
                <Button size="sm" variant="danger" onClick={() => openDanger('account')}>Delete Organization</Button>
              </div>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}

// ─── Tab: Messaging ───────────────────────────────────────────────────────────

interface OrgSettings {
  emailFromName: string;
  emailFromAddress: string;
  smsFromName: string;
}

function MessagingTab() {
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<OrgSettings>({
    emailFromName: '',
    emailFromAddress: '',
    smsFromName: '',
  });

  useEffect(() => {
    api.get<OrgSettings>('/settings')
      .then((data) => setForm({
        emailFromName: data.emailFromName || '',
        emailFromAddress: data.emailFromAddress || '',
        smsFromName: data.smsFromName || '',
      }))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const set = (k: keyof OrgSettings) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  const handleSave = async () => {
    setSaving(true);
    setSaveError('');
    try {
      const updated = await api.put<OrgSettings>('/messaging', form);
      setForm(updated);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err: unknown) {
      setSaveError((err as { message?: string })?.message || 'Failed to save messaging settings.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <div className="w-6 h-6 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Email sender */}
      <Card className="p-6">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-lg bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center flex-shrink-0">
            <Mail className="w-5 h-5 text-primary-600 dark:text-primary-400" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">Email Sender Identity</h2>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              How your organisation appears in the "From" field of outgoing emails
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <Field label="Sender Name" hint='The display name recipients see, e.g. "Springfield Animal Shelter"'>
            <input
              type="text"
              value={form.emailFromName}
              onChange={(e) => set('emailFromName')(e.target.value)}
              placeholder="Your Organisation Name"
              className={inputClass}
              maxLength={100}
            />
          </Field>

          <Field
            label="Sender Email Address"
            hint="Auto-generated from your sender name — powered by volunteerflow.us. No domain setup required."
          >
            <div className="flex items-center gap-2 px-3 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-lg text-sm text-neutral-600 dark:text-neutral-400 font-mono select-all">
              {form.emailFromAddress || 'yourorg@volunteerflow.us'}
            </div>
          </Field>
        </div>
      </Card>

      {/* SMS sender */}
      <Card className="p-6">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-lg bg-violet-100 dark:bg-violet-900/30 flex items-center justify-center flex-shrink-0">
            <Smartphone className="w-5 h-5 text-violet-600 dark:text-violet-400" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">SMS Sender Identity</h2>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              Alphanumeric sender ID shown instead of a phone number (where supported)
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <Field
            label="SMS Sender Name"
            hint="Max 11 characters, letters and numbers only. Not supported in the US or Canada — those regions always show your Twilio number."
          >
            <input
              type="text"
              value={form.smsFromName}
              onChange={(e) => set('smsFromName')(e.target.value.replace(/[^a-zA-Z0-9]/g, '').slice(0, 11))}
              placeholder="MyOrg"
              className={inputClass}
              maxLength={11}
            />
          </Field>
          {form.smsFromName && (
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Preview: recipients in supported regions will see <strong>{form.smsFromName}</strong> as the sender.
            </p>
          )}
        </div>
      </Card>

      {saveError && (
        <div className="flex items-center gap-2 text-sm text-danger-600 dark:text-danger-400 bg-danger-50 dark:bg-danger-900/20 border border-danger-200 dark:border-danger-800 rounded-lg px-3 py-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          {saveError}
        </div>
      )}
      <SaveBanner saved={saved} onSave={handleSave} saving={saving} />
    </div>
  );
}

// ─── Tab: Integrations ────────────────────────────────────────────────────────

// Fallback packages shown before live catalog loads or when provider is disconnected
const CHECKR_PACKAGES_FALLBACK = [
  { value: 'tasker_standard',   label: 'Tasker Standard — SSN trace, sex offender, national criminal' },
  { value: 'tasker_pro',        label: 'Tasker Pro — Standard + employment verification' },
  { value: 'driver_standard',   label: 'Driver Standard — Includes MVR check' },
  { value: 'volunteer_basic',   label: 'Volunteer Basic — Identity + national criminal' },
];
const STERLING_PACKAGES_FALLBACK = [
  { value: 'standard_criminal',      label: 'Standard Criminal' },
  { value: 'enhanced_criminal',      label: 'Enhanced Criminal (7-year)' },
  { value: 'federal_criminal',       label: 'Federal Criminal' },
  { value: 'sex_offender',           label: 'Sex Offender Registry' },
  { value: 'mvr',                    label: 'Motor Vehicle Record (MVR)' },
  { value: 'employment_verification',label: 'Employment Verification' },
  { value: 'education_verification', label: 'Education Verification' },
  { value: 'comprehensive',          label: 'Comprehensive (Criminal + MVR + Employment)' },
];

// ─── Locations Tab ────────────────────────────────────────────────────────────

interface Location {
  id: string;
  name: string;
  address: string;
  color: string;
  description: string;
  active: boolean;
}

const LOCATION_COLORS = [
  '#6366f1', '#8b5cf6', '#ec4899', '#ef4444',
  '#f97316', '#eab308', '#22c55e', '#10b981',
  '#14b8a6', '#06b6d4', '#3b82f6', '#64748b',
];

const BLANK_LOC = { name: '', address: '', color: '#6366f1', description: '' };

function LocationsTab() {
  const [locations, setLocations] = useState<Location[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Location | null>(null);
  const [form, setForm] = useState(BLANK_LOC);
  const [error, setError] = useState('');
  const [deleteError, setDeleteError] = useState('');

  useEffect(() => {
    api.get<Location[]>('/locations')
      .then(setLocations)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const openCreate = () => { setEditing(null); setForm(BLANK_LOC); setError(''); setShowForm(true); };
  const openEdit = (loc: Location) => { setEditing(loc); setForm({ name: loc.name, address: loc.address, color: loc.color, description: loc.description }); setError(''); setShowForm(true); };
  const cancel = () => { setShowForm(false); setEditing(null); setError(''); };

  const save = async () => {
    if (!form.name.trim()) { setError('Name is required'); return; }
    setSaving(true); setError('');
    try {
      if (editing) {
        const r = await api.put<Location>(`/locations/${editing.id}`, form);
        setLocations((p) => p.map((l) => l.id === editing.id ? r : l));
      } else {
        const r = await api.post<Location>('/locations', form);
        setLocations((p) => [...p, r]);
      }
      cancel();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (loc: Location) => {
    setDeleteError('');
    try {
      await api.delete(`/locations/${loc.id}`);
      setLocations((p) => p.filter((l) => l.id !== loc.id));
    } catch (e: unknown) {
      setDeleteError(e instanceof Error ? e.message : 'Failed to delete location');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            Create branches or sites within your organization. Assign volunteers and events to locations, and optionally restrict staff members to only see their location&apos;s data.
          </p>
        </div>
        <Button onClick={openCreate} className="flex items-center gap-2 shrink-0">
          <Plus className="w-4 h-4" /> Add Location
        </Button>
      </div>

      {deleteError && (
        <div className="flex items-start gap-2 p-3 bg-danger-50 dark:bg-danger-900/20 border border-danger-200 dark:border-danger-800 rounded-xl text-sm text-danger-700 dark:text-danger-400">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /> {deleteError}
        </div>
      )}

      {/* Form */}
      {showForm && (
        <Card className="p-6 border-2 border-primary-200 dark:border-primary-800 space-y-4">
          <h3 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
            {editing ? 'Edit Location' : 'New Location'}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">Name *</label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Downtown Office"
                className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">Address</label>
              <input
                type="text"
                value={form.address}
                onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                placeholder="123 Main St, City, ST"
                className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">Description</label>
              <input
                type="text"
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="Optional description"
                className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-2">Color</label>
              <div className="flex flex-wrap gap-2">
                {LOCATION_COLORS.map((c) => (
                  <button
                    key={c}
                    onClick={() => setForm((f) => ({ ...f, color: c }))}
                    className={`w-7 h-7 rounded-full transition-all ${form.color === c ? 'ring-2 ring-offset-2 ring-neutral-400 dark:ring-neutral-500 scale-110' : 'hover:scale-105'}`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>
          </div>
          {error && <p className="text-sm text-danger-600 dark:text-danger-400">{error}</p>}
          <div className="flex gap-2 pt-1">
            <Button onClick={save} disabled={saving}>{saving ? 'Saving…' : editing ? 'Save Changes' : 'Create Location'}</Button>
            <Button variant="secondary" onClick={cancel}>Cancel</Button>
          </div>
        </Card>
      )}

      {/* List */}
      {loading ? (
        <div className="space-y-2">{[...Array(2)].map((_, i) => <div key={i} className="h-16 rounded-xl bg-neutral-100 dark:bg-neutral-800 animate-pulse" />)}</div>
      ) : locations.length === 0 ? (
        <div className="text-center py-12 text-neutral-400">
          <MapPin className="w-8 h-8 mx-auto mb-2 opacity-30" />
          <p className="text-sm">No locations yet. Add your first branch or site.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {locations.map((loc) => (
            <Card key={loc.id} className="flex items-center gap-4">
              <div className="w-3 h-10 rounded-full shrink-0" style={{ backgroundColor: loc.color }} />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{loc.name}</p>
                  {!loc.active && (
                    <span className="text-[11px] font-bold px-1.5 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-800 text-neutral-500">Inactive</span>
                  )}
                </div>
                {loc.address && <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">{loc.address}</p>}
                {loc.description && <p className="text-xs text-neutral-400 truncate">{loc.description}</p>}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button onClick={() => openEdit(loc)} className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200">
                  <Edit className="w-4 h-4" />
                </button>
                <button onClick={() => remove(loc)} className="p-1.5 rounded-lg hover:bg-danger-50 dark:hover:bg-danger-900/20 text-neutral-400 hover:text-danger-600 dark:hover:text-danger-400">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <div className="p-4 rounded-xl bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-200 dark:border-neutral-700 text-sm text-neutral-600 dark:text-neutral-400 space-y-1.5">
        <p className="font-semibold text-neutral-700 dark:text-neutral-300">How locations work</p>
        <p>1. Create locations here for each branch, site, or office.</p>
        <p>2. Assign volunteers and events to a location when creating or editing them.</p>
        <p>3. In <strong>Team</strong> settings, assign a staff member to a location and enable <strong>Location Restricted</strong> — they will only see data for that location.</p>
        <p>4. Admins can filter the dashboard to any location using the switcher in the sidebar.</p>
      </div>
    </div>
  );
}

// ─── Tab: API Access ──────────────────────────────────────────────────────────

interface ApiKey {
  id: string;
  name: string;
  keyPrefix: string;
  isActive: boolean;
  createdAt: string;
  lastUsedAt: string | null;
}

function ApiAccessTab() {
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [newKeyName, setNewKeyName] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [newlyCreatedKey, setNewlyCreatedKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [revoking, setRevoking] = useState<string | null>(null);

  useEffect(() => {
    api.get<{ data: ApiKey[] }>('/developer/keys')
      .then((res) => setKeys((res as any).data ?? []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handleCreate = async () => {
    if (!newKeyName.trim()) return;
    setCreating(true);
    try {
      const res = await api.post<{ data: ApiKey & { rawKey: string } }>('/developer/keys', { name: newKeyName.trim() });
      const created = (res as any).data;
      setKeys((prev) => [{ id: created.id, name: created.name, keyPrefix: created.keyPrefix, isActive: created.isActive, createdAt: created.createdAt, lastUsedAt: null }, ...prev]);
      setNewlyCreatedKey(created.rawKey);
      setNewKeyName('');
      setShowForm(false);
    } catch {
      // ignore
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (id: string) => {
    if (!confirm('Revoke this API key? Any integrations using it will stop working immediately.')) return;
    setRevoking(id);
    try {
      await api.delete(`/developer/keys/${id}`);
      setKeys((prev) => prev.filter((k) => k.id !== id));
    } catch {
      // ignore
    } finally {
      setRevoking(null);
    }
  };

  const handleCopy = async (text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const baseUrl = typeof window !== 'undefined' ? window.location.origin : 'https://yourapp.com';

  return (
    <div className="space-y-6">
      {/* Newly created key banner */}
      {newlyCreatedKey && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20 p-4">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-amber-800 dark:text-amber-300 mb-1">Copy your API key now — it won&apos;t be shown again</p>
              <div className="flex items-center gap-2 mt-2">
                <code className="flex-1 text-xs font-mono bg-white dark:bg-neutral-800 border border-amber-200 dark:border-amber-700 rounded-lg px-3 py-2 text-neutral-800 dark:text-neutral-200 truncate">
                  {newlyCreatedKey}
                </code>
                <button
                  onClick={() => handleCopy(newlyCreatedKey)}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition-colors shrink-0"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
                <button onClick={() => setNewlyCreatedKey(null)} className="p-2 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-900/40 text-amber-600">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* API Keys list */}
      <Card className="p-6">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2">
            <Code className="w-5 h-5 text-primary-600 dark:text-primary-400" />
            <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">API Keys</h2>
          </div>
          {!showForm && (
            <Button size="sm" onClick={() => setShowForm(true)}>
              <Plus className="w-4 h-4 mr-1.5" /> New Key
            </Button>
          )}
        </div>

        {showForm && (
          <div className="flex items-center gap-2 mb-5 p-3 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl border border-neutral-200 dark:border-neutral-700">
            <input
              type="text"
              value={newKeyName}
              onChange={(e) => setNewKeyName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleCreate()}
              placeholder="Key name (e.g. Production, Zapier)"
              className="flex-1 px-3 py-2 text-sm border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none"
              autoFocus
            />
            <Button size="sm" onClick={handleCreate} disabled={creating || !newKeyName.trim()}>
              {creating ? <RefreshCw className="w-4 h-4 animate-spin" /> : 'Generate'}
            </Button>
            <button onClick={() => { setShowForm(false); setNewKeyName(''); }} className="p-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-500">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-10">
            <div className="w-6 h-6 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : keys.length === 0 ? (
          <div className="text-center py-10">
            <KeyRound className="w-8 h-8 text-neutral-300 dark:text-neutral-600 mx-auto mb-2" />
            <p className="text-sm text-neutral-500 dark:text-neutral-400">No API keys yet. Generate one to get started.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {keys.map((key) => (
              <div key={key.id} className="flex items-center gap-4 px-4 py-3 rounded-xl bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-100 dark:border-neutral-700/50">
                <KeyRound className="w-4 h-4 text-neutral-400 shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-neutral-800 dark:text-neutral-200">{key.name}</p>
                  <p className="text-xs font-mono text-neutral-400 dark:text-neutral-500 mt-0.5">{key.keyPrefix}</p>
                </div>
                <div className="text-right text-xs text-neutral-400 dark:text-neutral-500 shrink-0">
                  <div className="flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {key.lastUsedAt
                      ? `Last used ${new Date(key.lastUsedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`
                      : 'Never used'}
                  </div>
                  <div className="mt-0.5">
                    Created {new Date(key.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                  </div>
                </div>
                <button
                  onClick={() => handleRevoke(key.id)}
                  disabled={revoking === key.id}
                  className="p-2 rounded-lg text-neutral-400 hover:text-danger-600 hover:bg-danger-50 dark:hover:bg-danger-900/20 transition-colors disabled:opacity-50"
                  title="Revoke key"
                >
                  {revoking === key.id ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                </button>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Authentication reference */}
      <Card className="p-6">
        <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 mb-4 flex items-center gap-2">
          <Code className="w-4 h-4 text-neutral-400" /> Authentication
        </h3>
        <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-4">
          Pass your API key as a Bearer token in the <code className="text-xs bg-neutral-100 dark:bg-neutral-800 px-1 py-0.5 rounded">Authorization</code> header on every request.
        </p>
        <div className="rounded-lg bg-neutral-900 dark:bg-neutral-950 p-4 text-xs font-mono text-neutral-100 space-y-1 overflow-x-auto">
          <div><span className="text-neutral-400"># Base URL</span></div>
          <div className="text-green-400">{baseUrl}/api</div>
          <div className="mt-3"><span className="text-neutral-400"># Example request</span></div>
          <div><span className="text-blue-400">curl</span> {baseUrl}/api/volunteers \</div>
          <div className="pl-4"><span className="text-yellow-400">-H</span> <span className="text-amber-300">&quot;Authorization: Bearer vf_live_...&quot;</span></div>
        </div>
      </Card>
    </div>
  );
}

// ─── Tab: Integrations ────────────────────────────────────────────────────────

const WEBHOOK_EVENTS: { value: string; label: string; group: string }[] = [
  { value: 'volunteer.created',      label: 'Volunteer created',      group: 'Volunteers' },
  { value: 'volunteer.updated',      label: 'Volunteer updated',      group: 'Volunteers' },
  { value: 'volunteer.approved',     label: 'Volunteer approved',     group: 'Volunteers' },
  { value: 'volunteer.rejected',     label: 'Volunteer rejected',     group: 'Volunteers' },
  { value: 'event.created',          label: 'Event created',          group: 'Events' },
  { value: 'event.published',        label: 'Event published',        group: 'Events' },
  { value: 'event.updated',          label: 'Event updated',          group: 'Events' },
  { value: 'event.deleted',          label: 'Event deleted',          group: 'Events' },
  { value: 'application.submitted',  label: 'Application submitted',  group: 'Applications' },
  { value: 'application.approved',   label: 'Application approved',   group: 'Applications' },
  { value: 'application.rejected',   label: 'Application rejected',   group: 'Applications' },
  { value: 'hours.approved',         label: 'Hours approved',         group: 'Hours' },
  { value: 'message.sent',           label: 'Message sent',           group: 'Messaging' },
];

const WEBHOOK_GROUPS = Array.from(new Set(WEBHOOK_EVENTS.map(e => e.group)));

interface Webhook { id: string; url: string; events: string[]; isActive: boolean; createdAt: string; lastTriggeredAt: string | null; lastStatus: string | null; }

interface ChatConfig {
  webhookUrl: string;
  webhookSet: boolean;
  events: string[];
}

function IntegrationsTab() {
  const [loading, setLoading]       = useState(true);
  const [saving, setSaving]         = useState(false);
  const [saved, setSaved]           = useState(false);
  const [saveError, setSaveError]   = useState('');
  const [showKey, setShowKey]       = useState(false);
  const [keyIsSet, setKeyIsSet]     = useState(false);
  const [form, setForm] = useState({ checkrApiKey: '', checkrPackage: 'tasker_standard' });

  // BGC provider + Sterling + automation state
  type SterlingCfg = Record<string, string | boolean>;
  type BgcSettings = Record<string, boolean | string | number>;
  type LivePackage = { slug: string; name: string; description: string; price: string | null; screenings: string[] };
  const [bgcProvider, setBgcProvider]     = useState<'checkr' | 'sterling'>('checkr');
  const [sterlingCfg, setSterlingCfg]     = useState<SterlingCfg>({});
  const [bgcSettings, setBgcSettings]     = useState<BgcSettings>({});
  const [bgcSaving, setBgcSaving]         = useState(false);
  const [bgcSaved, setBgcSaved]           = useState(false);
  const [bgcError, setBgcError]           = useState('');
  const [bgcTesting, setBgcTesting]       = useState(false);
  const [bgcTestMsg, setBgcTestMsg]       = useState('');
  const [livePackages, setLivePackages]   = useState<LivePackage[] | null>(null);
  const [pkgLoading, setPkgLoading]       = useState(false);

  // Webhooks state
  const { can } = usePlan();
  const [webhooks, setWebhooks] = useState<Webhook[]>([]);
  const [whLoading, setWhLoading] = useState(false);
  const [whForm, setWhForm] = useState({ url: '', secret: '', events: [] as string[] });
  const [whFormOpen, setWhFormOpen] = useState(false);
  const [whAdding, setWhAdding] = useState(false);
  const [whError, setWhError] = useState('');
  const [showSecret, setShowSecret] = useState(false);

  // Slack / Teams state
  const [slackUrl, setSlackUrl]         = useState('');
  const [slackSet, setSlackSet]         = useState(false);
  const [slackEvents, setSlackEvents]   = useState<string[]>([]);
  const [teamsUrl, setTeamsUrl]         = useState('');
  const [teamsSet, setTeamsSet]         = useState(false);
  const [teamsEvents, setTeamsEvents]   = useState<string[]>([]);
  const [chatSaving, setChatSaving]     = useState(false);
  const [chatSaved, setChatSaved]       = useState(false);
  const [chatError, setChatError]       = useState('');
  const [slackTesting, setSlackTesting] = useState(false);
  const [teamsTesting, setTeamsTesting] = useState(false);
  const [slackTestMsg, setSlackTestMsg] = useState('');
  const [teamsTestMsg, setTeamsTestMsg] = useState('');

  useEffect(() => {
    api.get<{ checkrApiKeySet: boolean; checkrPackage: string }>('/settings')
      .then((data) => {
        setKeyIsSet(!!data.checkrApiKeySet);
        setForm((f) => ({ ...f, checkrPackage: data.checkrPackage || 'tasker_standard' }));
      })
      .catch(() => {})
      .finally(() => setLoading(false));

    api.get<{ data: { provider: string; sterling: SterlingCfg; settings: BgcSettings } }>('/integrations/bgc')
      .then(({ data }) => {
        setBgcProvider((data.provider as 'checkr' | 'sterling') || 'checkr');
        setSterlingCfg(data.sterling || {});
        setBgcSettings(data.settings || {});
      })
      .catch(() => {});

    // Fetch live package catalog — runs independently, best-effort
    setPkgLoading(true);
    api.get<{ data: LivePackage[] }>('/background-checks/packages')
      .then(({ data }) => { if (data?.length) setLivePackages(data); })
      .catch(() => {})
      .finally(() => setPkgLoading(false));

    if (can('custom_integrations')) {
      setWhLoading(true);
      api.get<{ data: Webhook[] }>('/webhooks')
        .then(d => setWebhooks(d.data ?? []))
        .catch(() => {})
        .finally(() => setWhLoading(false));
    }

    api.get<{ data: { slack: ChatConfig; teams: ChatConfig } }>('/integrations/chat')
      .then(({ data }) => {
        setSlackSet(data.slack.webhookSet);
        setSlackEvents(data.slack.events);
        setTeamsSet(data.teams.webhookSet);
        setTeamsEvents(data.teams.events);
      })
      .catch(() => {});
  }, []);

  const toggleEvent = (ev: string) => {
    setWhForm(f => ({
      ...f,
      events: f.events.includes(ev) ? f.events.filter(e => e !== ev) : [...f.events, ev],
    }));
  };

  const addWebhook = async () => {
    setWhError('');
    setWhAdding(true);
    try {
      const created = await api.post<{ data: Webhook }>('/webhooks', whForm);
      setWebhooks(prev => [created.data, ...prev]);
      setWhForm({ url: '', secret: '', events: [] });
      setWhFormOpen(false);
    } catch (err: unknown) {
      setWhError((err as { message?: string })?.message || 'Failed to add webhook.');
    } finally {
      setWhAdding(false);
    }
  };

  const toggleWebhook = async (id: string, isActive: boolean) => {
    setWebhooks(prev => prev.map(w => w.id === id ? { ...w, isActive } : w));
    api.patch(`/webhooks/${id}`, { isActive }).catch(() => {
      setWebhooks(prev => prev.map(w => w.id === id ? { ...w, isActive: !isActive } : w));
    });
  };

  const deleteWebhook = async (id: string) => {
    setWebhooks(prev => prev.filter(w => w.id !== id));
    api.delete(`/webhooks/${id}`).catch(() => {
      api.get<{ data: Webhook[] }>('/webhooks').then(d => setWebhooks(d.data ?? [])).catch(() => {});
    });
  };

  // CRM / Marketing state
  type CrmConfig = Record<string, string | boolean>;
  const [crmConfigs, setCrmConfigs] = useState<Record<string, CrmConfig>>({
    mailchimp: {}, bloomerang: {}, salesforce: {}, donorperfect: {},
  });
  const [crmSaving, setCrmSaving]   = useState<Record<string, boolean>>({});
  const [crmSaved, setCrmSaved]     = useState<Record<string, boolean>>({});
  const [crmErrors, setCrmErrors]   = useState<Record<string, string>>({});
  const [crmTesting, setCrmTesting] = useState<Record<string, boolean>>({});
  const [crmTestMsg, setCrmTestMsg] = useState<Record<string, string>>({});

  useEffect(() => {
    ['mailchimp', 'bloomerang', 'salesforce', 'donorperfect'].forEach(p => {
      api.get<{ data: CrmConfig }>(`/integrations/crm/${p}`)
        .then(({ data }) => setCrmConfigs(prev => ({ ...prev, [p]: data ?? {} })))
        .catch(() => {});
    });
  }, []);

  const setCrm = (platform: string, key: string, value: string | boolean) =>
    setCrmConfigs(prev => ({ ...prev, [platform]: { ...prev[platform], [key]: value } }));

  const saveCrm = async (platform: string) => {
    setCrmSaving(prev => ({ ...prev, [platform]: true }));
    setCrmErrors(prev => ({ ...prev, [platform]: '' }));
    try {
      const { data } = await api.put<{ data: CrmConfig }>(`/integrations/crm/${platform}`, crmConfigs[platform]);
      setCrmConfigs(prev => ({ ...prev, [platform]: data }));
      setCrmSaved(prev => ({ ...prev, [platform]: true }));
      setTimeout(() => setCrmSaved(prev => ({ ...prev, [platform]: false })), 3000);
    } catch (err: unknown) {
      setCrmErrors(prev => ({ ...prev, [platform]: (err as { message?: string })?.message || 'Failed to save.' }));
    } finally {
      setCrmSaving(prev => ({ ...prev, [platform]: false }));
    }
  };

  const testCrm = async (platform: string) => {
    setCrmTesting(prev => ({ ...prev, [platform]: true }));
    setCrmTestMsg(prev => ({ ...prev, [platform]: '' }));
    try {
      await api.post(`/integrations/crm/${platform}/test`, {});
      setCrmTestMsg(prev => ({ ...prev, [platform]: 'Connection successful!' }));
    } catch (err: unknown) {
      setCrmTestMsg(prev => ({ ...prev, [platform]: (err as { message?: string })?.message || 'Test failed.' }));
    } finally {
      setCrmTesting(prev => ({ ...prev, [platform]: false }));
    }
  };

  // QuickBooks Online state
  const router = useRouter();
  type QbConfig = Record<string, string | boolean | number>;
  const [qbConfig, setQbConfig]       = useState<QbConfig>({});
  const [qbSaving, setQbSaving]       = useState(false);
  const [qbSaved, setQbSaved]         = useState(false);
  const [qbError, setQbError]         = useState('');
  const [qbConnecting, setQbConnecting] = useState(false);
  const [qbDisconnecting, setQbDisconnecting] = useState(false);
  const [qbTesting, setQbTesting]     = useState(false);
  const [qbTestMsg, setQbTestMsg]     = useState('');
  const [qbBanner, setQbBanner]       = useState<'connected' | 'error' | null>(null);

  useEffect(() => {
    api.get<{ data: QbConfig }>('/integrations/quickbooks')
      .then(({ data }) => setQbConfig(data ?? {}))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const { qb } = router.query;
    if (qb === 'connected') { setQbBanner('connected'); setQbConfig(prev => ({ ...prev, _isConnected: true })); }
    else if (qb === 'error') setQbBanner('error');
    if (qb) router.replace('/settings?tab=integrations', undefined, { shallow: true });
  }, [router.query]);

  const saveQb = async () => {
    setQbSaving(true); setQbError('');
    try {
      const { data } = await api.put<{ data: QbConfig }>('/integrations/quickbooks', qbConfig);
      setQbConfig(data ?? {});
      setQbSaved(true);
      setTimeout(() => setQbSaved(false), 3000);
    } catch (err: unknown) {
      setQbError((err as { message?: string })?.message || 'Failed to save.');
    } finally {
      setQbSaving(false);
    }
  };

  const connectQb = async () => {
    setQbConnecting(true);
    try {
      const { data } = await api.get<{ data: { url: string } }>('/integrations/quickbooks/oauth/connect');
      window.location.href = (data as { url: string }).url;
    } catch (err: unknown) {
      setQbError((err as { message?: string })?.message || 'Could not start OAuth. Save your Client ID first.');
      setQbConnecting(false);
    }
  };

  const disconnectQb = async () => {
    setQbDisconnecting(true);
    try {
      await api.delete('/integrations/quickbooks/disconnect');
      setQbConfig(prev => { const n = { ...prev }; delete n.realmId; (n as Record<string, boolean>)._isConnected = false; return n; });
    } catch (err: unknown) {
      setQbError((err as { message?: string })?.message || 'Failed to disconnect.');
    } finally {
      setQbDisconnecting(false);
    }
  };

  const testQb = async () => {
    setQbTesting(true); setQbTestMsg('');
    try {
      const { data } = await api.post<{ data: { companyName: string } }>('/integrations/quickbooks/test', {});
      setQbTestMsg(`Connected to ${(data as { companyName: string }).companyName}`);
    } catch (err: unknown) {
      setQbTestMsg((err as { message?: string })?.message || 'Test failed.');
    } finally {
      setQbTesting(false);
    }
  };

  const toggleChatEvent = (platform: 'slack' | 'teams', ev: string) => {
    if (platform === 'slack') {
      setSlackEvents(prev => prev.includes(ev) ? prev.filter(e => e !== ev) : [...prev, ev]);
    } else {
      setTeamsEvents(prev => prev.includes(ev) ? prev.filter(e => e !== ev) : [...prev, ev]);
    }
  };

  const handleChatSave = async () => {
    setChatSaving(true);
    setChatError('');
    try {
      const payload = {
        slack: { webhookUrl: slackUrl || undefined, events: slackEvents },
        teams: { webhookUrl: teamsUrl || undefined, events: teamsEvents },
      };
      const { data } = await api.put<{ data: { slack: ChatConfig; teams: ChatConfig } }>('/integrations/chat', payload);
      setSlackSet(data.slack.webhookSet);
      setSlackUrl('');
      setTeamsSet(data.teams.webhookSet);
      setTeamsUrl('');
      setChatSaved(true);
      setTimeout(() => setChatSaved(false), 3000);
    } catch (err: unknown) {
      setChatError((err as { message?: string })?.message || 'Failed to save.');
    } finally {
      setChatSaving(false);
    }
  };

  const handleChatTest = async (platform: 'slack' | 'teams') => {
    if (platform === 'slack') { setSlackTesting(true); setSlackTestMsg(''); }
    else { setTeamsTesting(true); setTeamsTestMsg(''); }
    try {
      await api.post('/integrations/chat/test', { platform });
      if (platform === 'slack') setSlackTestMsg('Test sent! Check your Slack channel.');
      else setTeamsTestMsg('Test sent! Check your Teams channel.');
    } catch (err: unknown) {
      const msg = (err as { message?: string })?.message || 'Test failed.';
      if (platform === 'slack') setSlackTestMsg(msg);
      else setTeamsTestMsg(msg);
    } finally {
      if (platform === 'slack') setSlackTesting(false);
      else setTeamsTesting(false);
    }
  };

  const handleBgcSave = async () => {
    setBgcSaving(true); setBgcError('');
    try {
      const body: Record<string, unknown> = { provider: bgcProvider, sterling: sterlingCfg, settings: bgcSettings };
      const { data } = await api.put<{ data: { provider: string; sterling: SterlingCfg; settings: BgcSettings } }>('/integrations/bgc', body);
      setBgcProvider((data.provider as 'checkr' | 'sterling') || 'checkr');
      setSterlingCfg(data.sterling || {});
      setBgcSettings(data.settings || {});
      setBgcSaved(true);
      setTimeout(() => setBgcSaved(false), 3000);
    } catch (err: unknown) {
      setBgcError((err as { message?: string })?.message || 'Failed to save.');
    } finally {
      setBgcSaving(false);
    }
  };

  const handleBgcTest = async () => {
    setBgcTesting(true); setBgcTestMsg('');
    try {
      const { data } = await api.post<{ data: { provider: string; packageCount?: number } }>('/integrations/bgc/test', {});
      const d = data as { provider: string; packageCount?: number };
      setBgcTestMsg(d.provider === 'sterling'
        ? 'Sterling connection successful!'
        : `Checkr connection successful — ${d.packageCount ?? '?'} packages available`);
    } catch (err: unknown) {
      setBgcTestMsg((err as { message?: string })?.message || 'Test failed.');
    } finally {
      setBgcTesting(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setSaveError('');
    try {
      await api.put('/integrations', form);
      if (form.checkrApiKey) setKeyIsSet(true);
      setForm((f) => ({ ...f, checkrApiKey: '' }));
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err: unknown) {
      setSaveError((err as { message?: string })?.message || 'Failed to save.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <div className="w-6 h-6 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Background Checks — Checkr + Sterling */}
      <PlanGate feature="background_checks_direct" mode="blur">
      <Card className="p-6">
        <div className="flex items-start gap-4 mb-6">
          <div className="w-10 h-10 rounded-lg bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center flex-shrink-0">
            <Shield className="w-5 h-5 text-blue-600 dark:text-blue-400" />
          </div>
          <div className="flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">Background Checks</h2>
              {(bgcProvider === 'checkr' ? keyIsSet : !!sterlingCfg._isSet) && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-success-100 dark:bg-success-900/30 text-success-700 dark:text-success-400">
                  <CheckCircle2 className="w-3 h-3" /> Connected · {bgcProvider === 'sterling' ? 'Sterling' : 'Checkr'}
                </span>
              )}
            </div>
            <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">
              FCRA-compliant background checks via Checkr or Sterling. Volunteers receive a secure invite — you never handle SSNs or sensitive data.
            </p>
          </div>
        </div>

        <div className="space-y-5">
          {/* Provider toggle */}
          <div>
            <p className="text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-2">Provider</p>
            <div className="flex gap-3">
              {(['checkr', 'sterling'] as const).map(p => (
                <label key={p} className={`flex items-center gap-2 px-4 py-2.5 rounded-lg border cursor-pointer text-sm font-medium transition-colors ${bgcProvider === p ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20 text-primary-700 dark:text-primary-300' : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-neutral-600'}`}>
                  <input type="radio" name="bgcProvider" value={p} checked={bgcProvider === p} onChange={() => setBgcProvider(p)} className="sr-only" />
                  {p === 'checkr' ? 'Checkr' : 'Sterling'}
                </label>
              ))}
            </div>
          </div>

          {bgcProvider === 'checkr' && (
            <>
              <Field label={keyIsSet ? 'Replace API Key' : 'API Key'} hint={keyIsSet ? 'A key is already saved. Enter a new one to replace it.' : 'Checkr Dashboard → Developer → API keys. Use a Live key for production.'}>
                <div className="relative">
                  <input type={showKey ? 'text' : 'password'} value={form.checkrApiKey}
                    onChange={e => setForm(f => ({ ...f, checkrApiKey: e.target.value }))}
                    placeholder={keyIsSet ? '••••••••••••••••••••••••' : 'sk_live_...'}
                    className={inputClass} autoComplete="new-password" />
                  <button type="button" onClick={() => setShowKey(v => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300">
                    {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </Field>
              <Field label="Default Package" hint={pkgLoading ? 'Loading packages from Checkr…' : livePackages ? `${livePackages.length} packages loaded from Checkr` : 'Screening package sent to volunteers. Can be overridden per invite.'}>
                <select value={form.checkrPackage} onChange={e => setForm(f => ({ ...f, checkrPackage: e.target.value }))} className={selectClass}>
                  {(livePackages
                    ? livePackages.map(p => ({ id: p.slug, label: `${p.name}${p.price ? ` — ${p.price}` : ''}` }))
                    : CHECKR_PACKAGES_FALLBACK.map(p => ({ id: p.value, label: p.label }))
                  ).map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
                </select>
              </Field>
              <div className="rounded-lg bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-200 dark:border-neutral-700 p-3 text-xs text-neutral-500 dark:text-neutral-400 space-y-1">
                <p className="font-semibold text-neutral-600 dark:text-neutral-300 text-xs">Checkr webhook URL — paste into Checkr Dashboard → Developer → Webhooks</p>
                <code className="block font-mono break-all text-neutral-700 dark:text-neutral-300 select-all">{typeof window !== 'undefined' ? `${window.location.origin.replace(':3000',':3001')}/api/background-checks/webhook` : '<BACKEND_URL>/api/background-checks/webhook'}</code>
              </div>
              {saveError && <p className="text-xs text-danger-600 dark:text-danger-400">{saveError}</p>}
              <div className="flex items-center gap-3 pt-1">
                <Button onClick={handleSave} disabled={saving} className="flex items-center gap-2">
                  {saving ? 'Saving…' : saved ? <><Check className="w-4 h-4" /> Saved</> : 'Save Checkr key'}
                </Button>
              </div>
            </>
          )}

          {bgcProvider === 'sterling' && (
            <>
              <div className="p-3 rounded-lg bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 text-xs text-blue-700 dark:text-blue-400 space-y-1">
                <p className="font-semibold">Sterling setup</p>
                <ol className="list-decimal list-inside space-y-0.5">
                  <li>Log in to <strong>sterlingcheck.com</strong> → Developer Settings → API Keys</li>
                  <li>Copy your <strong>Client ID</strong> and <strong>API Key</strong></li>
                  <li>Register the webhook URL below in Sterling → Webhooks</li>
                </ol>
              </div>
              <Field label="Client ID" hint="Sterling Developer Settings → Client ID">
                <input type="text" value={String(sterlingCfg.clientId || '')} onChange={e => setSterlingCfg(p => ({ ...p, clientId: e.target.value }))} placeholder="strl_client_..." className={inputClass} />
              </Field>
              <Field label={sterlingCfg._isSet ? 'Replace API Key' : 'API Key'} hint="Sterling Developer Settings → API Key">
                <input type="password" value={String(sterlingCfg.apiKey || '')} onChange={e => setSterlingCfg(p => ({ ...p, apiKey: e.target.value }))} placeholder={sterlingCfg._isSet ? '••••••••••••••••' : 'sk_live_...'} className={inputClass} autoComplete="new-password" />
              </Field>
              <Field label="Default Package" hint={pkgLoading ? 'Loading packages from Sterling…' : livePackages ? `${livePackages.length} packages loaded from Sterling` : 'Screening package name from your Sterling account'}>
                <select value={String(sterlingCfg.package || 'standard_criminal')} onChange={e => setSterlingCfg(p => ({ ...p, package: e.target.value }))} className={selectClass}>
                  {(livePackages
                    ? livePackages.map(p => ({ id: p.slug, label: `${p.name}${p.price ? ` — ${p.price}` : ''}` }))
                    : STERLING_PACKAGES_FALLBACK.map(p => ({ id: p.value, label: p.label }))
                  ).map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
                </select>
              </Field>
              <div className="rounded-lg bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-200 dark:border-neutral-700 p-3 text-xs text-neutral-500 dark:text-neutral-400 space-y-1">
                <p className="font-semibold text-neutral-600 dark:text-neutral-300 text-xs">Sterling webhook URL — register in Sterling → Webhooks</p>
                <code className="block font-mono break-all text-neutral-700 dark:text-neutral-300 select-all">{typeof window !== 'undefined' ? `${window.location.origin.replace(':3000',':3001')}/api/background-checks/webhook/sterling` : '<BACKEND_URL>/api/background-checks/webhook/sterling'}</code>
              </div>
            </>
          )}

          <hr className="border-neutral-200 dark:border-neutral-700" />

          {/* Automation settings — shared */}
          <div>
            <p className="text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-2">Automation</p>
            <div className="space-y-2">
              {([
                ['autoApproveOnClear',       'Auto-approve volunteer when background check comes back Clear'],
                ['flagOnConsider',           'Keep volunteer in Pending when result is Consider or Suspended'],
                ['requireBgcBeforeApproval', 'Block manual approval until a background check is complete'],
                ['notifyOnComplete',         'Email me when a background check completes'],
              ] as [string, string][]).map(([key, label]) => (
                <label key={key} className="flex items-center gap-2 text-xs cursor-pointer">
                  <input type="checkbox" checked={!!bgcSettings[key]} onChange={e => setBgcSettings(p => ({ ...p, [key]: e.target.checked }))} className="rounded border-neutral-300 dark:border-neutral-600 text-primary-600" />
                  <span className="text-neutral-700 dark:text-neutral-300">{label}</span>
                </label>
              ))}
              <div className="flex items-center gap-3 pt-1">
                <label className="text-xs text-neutral-700 dark:text-neutral-300 whitespace-nowrap">Background check valid for</label>
                <input
                  type="number" min={1} max={10}
                  value={Number(bgcSettings.bgcValidYears ?? 3)}
                  onChange={e => setBgcSettings(p => ({ ...p, bgcValidYears: Math.max(1, Math.min(10, Number(e.target.value))) }))}
                  className="w-16 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-800 px-2 py-1 text-xs text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
                <span className="text-xs text-neutral-500 dark:text-neutral-400">years (used to flag checks nearing expiry)</span>
              </div>
            </div>
          </div>

          {bgcTestMsg && <p className={`text-xs ${bgcTestMsg.includes('successful') ? 'text-success-600 dark:text-success-400' : 'text-danger-600 dark:text-danger-400'}`}>{bgcTestMsg}</p>}
          {bgcError && <p className="text-xs text-danger-600 dark:text-danger-400">{bgcError}</p>}

          <div className="flex items-center gap-3 pt-1">
            <Button onClick={handleBgcSave} disabled={bgcSaving} className="flex items-center gap-2">
              {bgcSaving ? 'Saving…' : bgcSaved ? <><Check className="w-4 h-4" /> Saved</> : 'Save BGC settings'}
            </Button>
            <button onClick={handleBgcTest} disabled={bgcTesting} className="flex items-center gap-1.5 text-xs text-primary-600 dark:text-primary-400 hover:underline disabled:opacity-50">
              <Send className="w-3 h-3" />{bgcTesting ? 'Testing…' : 'Test connection'}
            </button>
          </div>
        </div>
      </Card>
      </PlanGate>

      {/* Webhooks */}
      <PlanGate feature="custom_integrations" mode="blur">
        <Card className="p-6">
          <div className="flex items-start gap-4 mb-6">
            <div className="w-10 h-10 rounded-lg bg-violet-100 dark:bg-violet-900/30 flex items-center justify-center flex-shrink-0">
              <Zap className="w-5 h-5 text-violet-600 dark:text-violet-400" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">Webhooks</h2>
                {webhooks.length > 0 && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-violet-100 dark:bg-violet-900/30 text-violet-700 dark:text-violet-400">
                    {webhooks.length} configured
                  </span>
                )}
              </div>
              <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">
                Push real-time event notifications to any HTTPS endpoint. Payloads are signed with HMAC-SHA256 so you can verify they came from VolunteerFlow.
              </p>
            </div>
            <button
              onClick={() => { setWhFormOpen(v => !v); setWhError(''); }}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-lg bg-violet-600 hover:bg-violet-700 text-white transition-colors flex-shrink-0"
            >
              <Plus className="w-4 h-4" /> Add Webhook
            </button>
          </div>

          {/* Add form */}
          {whFormOpen && (
            <div className="mb-6 rounded-lg border border-violet-200 dark:border-violet-800 bg-violet-50 dark:bg-violet-950/30 p-4 space-y-4">
              <Field label="Endpoint URL" hint="Must be an HTTPS URL that accepts POST requests.">
                <input
                  type="url"
                  value={whForm.url}
                  onChange={e => setWhForm(f => ({ ...f, url: e.target.value }))}
                  placeholder="https://your-server.com/webhooks/volunteerflow"
                  className={inputClass}
                />
              </Field>

              <Field label="Secret (optional)" hint="Used to sign payloads. Verify the X-VolunteerFlow-Signature header in your handler.">
                <div className="relative">
                  <input
                    type={showSecret ? 'text' : 'password'}
                    value={whForm.secret}
                    onChange={e => setWhForm(f => ({ ...f, secret: e.target.value }))}
                    placeholder="your-webhook-secret"
                    className={inputClass}
                    autoComplete="off"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSecret(v => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300"
                  >
                    {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </Field>

              <div>
                <p className="text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-2">
                  Events <span className="text-red-500 ml-0.5">*</span>
                </p>
                <div className="space-y-3">
                  {WEBHOOK_GROUPS.map(group => (
                    <div key={group}>
                      <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1.5">{group}</p>
                      <div className="flex flex-wrap gap-2">
                        {WEBHOOK_EVENTS.filter(e => e.group === group).map(ev => {
                          const checked = whForm.events.includes(ev.value);
                          return (
                            <button
                              key={ev.value}
                              type="button"
                              onClick={() => toggleEvent(ev.value)}
                              className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                                checked
                                  ? 'bg-violet-600 text-white border-violet-600'
                                  : 'bg-white dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border-neutral-300 dark:border-neutral-600 hover:border-violet-400'
                              }`}
                            >
                              {ev.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {whError && (
                <p className="flex items-center gap-1.5 text-sm text-danger-600 dark:text-danger-400">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" /> {whError}
                </p>
              )}

              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={addWebhook}
                  disabled={whAdding || !whForm.url || whForm.events.length === 0}
                  className="px-4 py-2 text-sm font-semibold rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white transition-colors"
                >
                  {whAdding ? 'Adding…' : 'Add Webhook'}
                </button>
                <button
                  type="button"
                  onClick={() => { setWhFormOpen(false); setWhForm({ url: '', secret: '', events: [] }); setWhError(''); }}
                  className="px-4 py-2 text-sm font-medium rounded-lg text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Webhook list */}
          {whLoading ? (
            <div className="flex items-center justify-center py-8">
              <div className="w-5 h-5 border-2 border-violet-500 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : webhooks.length === 0 ? (
            <div className="text-center py-8 text-neutral-400 dark:text-neutral-500">
              <Zap className="w-8 h-8 mx-auto mb-2 opacity-40" />
              <p className="text-sm">No webhooks configured yet.</p>
              <p className="text-xs mt-0.5">Add one above to start receiving real-time events.</p>
            </div>
          ) : (
            <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {webhooks.map(hook => (
                <div key={hook.id} className="py-4 flex items-start gap-3">
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <code className="text-xs font-mono text-neutral-700 dark:text-neutral-300 truncate max-w-xs">{hook.url}</code>
                      {hook.lastStatus && (
                        <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium ${
                          hook.lastStatus === 'ok'
                            ? 'bg-success-100 dark:bg-success-900/30 text-success-700 dark:text-success-400'
                            : 'bg-danger-100 dark:bg-danger-900/30 text-danger-700 dark:text-danger-400'
                        }`}>
                          {hook.lastStatus === 'ok' ? <CheckCircle2 className="w-3 h-3 mr-1" /> : <AlertCircle className="w-3 h-3 mr-1" />}
                          {hook.lastStatus}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {hook.events.map(ev => {
                        const label = WEBHOOK_EVENTS.find(e => e.value === ev)?.label ?? ev;
                        return (
                          <span key={ev} className="px-1.5 py-0.5 rounded text-xs bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400">
                            {label}
                          </span>
                        );
                      })}
                    </div>
                    {hook.lastTriggeredAt && (
                      <p className="flex items-center gap-1 text-xs text-neutral-400 dark:text-neutral-500">
                        <Clock className="w-3 h-3" /> Last triggered {new Date(hook.lastTriggeredAt).toLocaleString()}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    {/* Active toggle */}
                    <button
                      type="button"
                      onClick={() => toggleWebhook(hook.id, !hook.isActive)}
                      className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors focus:outline-none ${
                        hook.isActive ? 'bg-violet-600' : 'bg-neutral-300 dark:bg-neutral-600'
                      }`}
                      title={hook.isActive ? 'Disable webhook' : 'Enable webhook'}
                    >
                      <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${hook.isActive ? 'translate-x-4.5' : 'translate-x-0.5'}`} />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteWebhook(hook.id)}
                      className="p-1.5 rounded text-neutral-400 hover:text-danger-500 hover:bg-danger-50 dark:hover:bg-danger-900/20 transition-colors"
                      title="Delete webhook"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </PlanGate>

      {/* Slack + Teams */}
      <PlanGate feature="integrations_grow" mode="blur">
      <Card className="p-6">
        <div className="flex items-start gap-4 mb-6">
          <div className="w-10 h-10 rounded-lg bg-green-100 dark:bg-green-900/30 flex items-center justify-center flex-shrink-0">
            <MessageSquare className="w-5 h-5 text-green-600 dark:text-green-400" />
          </div>
          <div className="flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">Slack &amp; Microsoft Teams</h2>
              {(slackSet || teamsSet) && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-success-100 dark:bg-success-900/30 text-success-700 dark:text-success-400">
                  <CheckCircle2 className="w-3 h-3" /> {[slackSet && 'Slack', teamsSet && 'Teams'].filter(Boolean).join(' + ')} connected
                </span>
              )}
            </div>
            <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">
              Send real-time notifications to your Slack channels or Teams workspace when key events happen.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Slack */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 mb-1">
              <div className="w-5 h-5 rounded bg-[#4A154B] flex items-center justify-center flex-shrink-0">
                <svg viewBox="0 0 24 24" className="w-3 h-3 fill-white"><path d="M5.042 15.165a2.528 2.528 0 0 1-2.52 2.523A2.528 2.528 0 0 1 0 15.165a2.527 2.527 0 0 1 2.522-2.52h2.52v2.52zm1.271 0a2.527 2.527 0 0 1 2.521-2.52 2.527 2.527 0 0 1 2.521 2.52v6.313A2.528 2.528 0 0 1 8.834 24a2.528 2.528 0 0 1-2.521-2.522v-6.313zM8.834 5.042a2.528 2.528 0 0 1-2.521-2.52A2.528 2.528 0 0 1 8.834 0a2.528 2.528 0 0 1 2.521 2.522v2.52H8.834zm0 1.271a2.528 2.528 0 0 1 2.521 2.521 2.528 2.528 0 0 1-2.521 2.521H2.522A2.528 2.528 0 0 1 0 8.834a2.528 2.528 0 0 1 2.522-2.521h6.312zm10.122 2.521a2.528 2.528 0 0 1 2.522-2.521A2.528 2.528 0 0 1 24 8.834a2.528 2.528 0 0 1-2.522 2.521h-2.522V8.834zm-1.268 0a2.528 2.528 0 0 1-2.523 2.521 2.527 2.527 0 0 1-2.52-2.521V2.522A2.527 2.527 0 0 1 15.165 0a2.528 2.528 0 0 1 2.523 2.522v6.312zm-2.523 10.122a2.528 2.528 0 0 1 2.523 2.522A2.528 2.528 0 0 1 15.165 24a2.527 2.527 0 0 1-2.52-2.522v-2.522h2.52zm0-1.268a2.527 2.527 0 0 1-2.52-2.523 2.526 2.526 0 0 1 2.52-2.52h6.313A2.527 2.527 0 0 1 24 15.165a2.528 2.528 0 0 1-2.522 2.523h-6.313z"/></svg>
              </div>
              <p className="text-sm font-medium text-neutral-800 dark:text-neutral-200">Slack</p>
              {slackSet && <span className="text-xs text-success-600 dark:text-success-400 font-medium">● Connected</span>}
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                {slackSet ? 'Replace Incoming Webhook URL' : 'Incoming Webhook URL'}
              </label>
              <input
                type="password"
                value={slackUrl}
                onChange={e => setSlackUrl(e.target.value)}
                placeholder={slackSet ? '••••••••••••••••' : 'https://hooks.slack.com/services/…'}
                className={inputClass}
                autoComplete="new-password"
              />
              <div className="mt-2 rounded-lg bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-200 dark:border-neutral-700 p-3 text-xs text-neutral-500 dark:text-neutral-400 space-y-1">
                <p className="font-semibold text-neutral-700 dark:text-neutral-300">How to get your Slack webhook URL</p>
                <ol className="list-decimal list-inside space-y-0.5">
                  <li>Go to <strong>api.slack.com/apps</strong> and click <strong>Create New App</strong></li>
                  <li>Choose <strong>From scratch</strong>, name it (e.g. "VolunteerFlow"), pick your workspace</li>
                  <li>Under <strong>Features</strong>, click <strong>Incoming Webhooks</strong> and toggle it on</li>
                  <li>Click <strong>Add New Webhook to Workspace</strong>, choose the channel to post to</li>
                  <li>Copy the webhook URL and paste it above</li>
                </ol>
              </div>
            </div>
            <div>
              <p className="text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-2">Notify on</p>
              <div className="space-y-1 max-h-48 overflow-y-auto pr-1">
                {WEBHOOK_EVENTS.map(ev => (
                  <label key={ev.value} className="flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={slackEvents.includes(ev.value)}
                      onChange={() => toggleChatEvent('slack', ev.value)}
                      className="rounded border-neutral-300 dark:border-neutral-600 text-primary-600"
                    />
                    <span className="text-neutral-700 dark:text-neutral-300">{ev.label}</span>
                  </label>
                ))}
              </div>
            </div>
            {slackTestMsg && (
              <p className={`text-xs ${slackTestMsg.includes('sent') ? 'text-success-600 dark:text-success-400' : 'text-danger-600 dark:text-danger-400'}`}>
                {slackTestMsg}
              </p>
            )}
            {slackSet && (
              <button
                onClick={() => handleChatTest('slack')}
                disabled={slackTesting}
                className="flex items-center gap-1.5 text-xs text-primary-600 dark:text-primary-400 hover:underline disabled:opacity-50"
              >
                <Send className="w-3 h-3" />
                {slackTesting ? 'Sending…' : 'Send test message'}
              </button>
            )}
          </div>

          {/* Teams */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 mb-1">
              <div className="w-5 h-5 rounded bg-[#6264A7] flex items-center justify-center flex-shrink-0">
                <svg viewBox="0 0 24 24" className="w-3 h-3 fill-white"><path d="M20.625 7.5h-4.5v9.375c0 .621-.504 1.125-1.125 1.125H9.375A1.125 1.125 0 0 1 8.25 16.875V7.5h-4.5A.375.375 0 0 0 3.375 7.875v9.75c0 .207.168.375.375.375h16.5a.375.375 0 0 0 .375-.375v-9.75A.375.375 0 0 0 20.625 7.5zM14.625 3H9.375A1.125 1.125 0 0 0 8.25 4.125V6.75h7.5V4.125A1.125 1.125 0 0 0 14.625 3z"/></svg>
              </div>
              <p className="text-sm font-medium text-neutral-800 dark:text-neutral-200">Microsoft Teams</p>
              {teamsSet && <span className="text-xs text-success-600 dark:text-success-400 font-medium">● Connected</span>}
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                {teamsSet ? 'Replace Incoming Webhook URL' : 'Incoming Webhook URL'}
              </label>
              <input
                type="password"
                value={teamsUrl}
                onChange={e => setTeamsUrl(e.target.value)}
                placeholder={teamsSet ? '••••••••••••••••' : 'https://…webhook.office.com/…'}
                className={inputClass}
                autoComplete="new-password"
              />
              <div className="mt-2 rounded-lg bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-200 dark:border-neutral-700 p-3 text-xs text-neutral-500 dark:text-neutral-400 space-y-1">
                <p className="font-semibold text-neutral-700 dark:text-neutral-300">How to get your Teams webhook URL</p>
                <ol className="list-decimal list-inside space-y-0.5">
                  <li>Open Microsoft Teams and go to the channel you want notifications in</li>
                  <li>Click <strong>···</strong> next to the channel name → <strong>Connectors</strong></li>
                  <li>Search for <strong>Incoming Webhook</strong> and click <strong>Configure</strong></li>
                  <li>Give it a name (e.g. "VolunteerFlow") and optionally upload a logo</li>
                  <li>Click <strong>Create</strong>, copy the webhook URL, and paste it above</li>
                </ol>
              </div>
            </div>
            <div>
              <p className="text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-2">Notify on</p>
              <div className="space-y-1 max-h-48 overflow-y-auto pr-1">
                {WEBHOOK_EVENTS.map(ev => (
                  <label key={ev.value} className="flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={teamsEvents.includes(ev.value)}
                      onChange={() => toggleChatEvent('teams', ev.value)}
                      className="rounded border-neutral-300 dark:border-neutral-600 text-primary-600"
                    />
                    <span className="text-neutral-700 dark:text-neutral-300">{ev.label}</span>
                  </label>
                ))}
              </div>
            </div>
            {teamsTestMsg && (
              <p className={`text-xs ${teamsTestMsg.includes('sent') ? 'text-success-600 dark:text-success-400' : 'text-danger-600 dark:text-danger-400'}`}>
                {teamsTestMsg}
              </p>
            )}
            {teamsSet && (
              <button
                onClick={() => handleChatTest('teams')}
                disabled={teamsTesting}
                className="flex items-center gap-1.5 text-xs text-primary-600 dark:text-primary-400 hover:underline disabled:opacity-50"
              >
                <Send className="w-3 h-3" />
                {teamsTesting ? 'Sending…' : 'Send test message'}
              </button>
            )}
          </div>
        </div>

        {chatError && (
          <p className="text-sm text-danger-600 dark:text-danger-400 mt-4">{chatError}</p>
        )}
        <div className="flex items-center gap-3 mt-5 pt-4 border-t border-neutral-200 dark:border-neutral-700">
          <Button onClick={handleChatSave} disabled={chatSaving} className="flex items-center gap-2">
            {chatSaving ? 'Saving…' : chatSaved ? <><Check className="w-4 h-4" /> Saved</> : 'Save'}
          </Button>
        </div>
      </Card>
      </PlanGate>

      {/* ── Mailchimp ── */}
      <PlanGate feature="integrations_grow" mode="blur">
      <Card className="p-6">
        <div className="flex items-start gap-4 mb-5">
          <div className="w-10 h-10 rounded-lg bg-[#FFE01B]/20 flex items-center justify-center flex-shrink-0">
            <svg viewBox="0 0 24 24" className="w-6 h-6" fill="#FFE01B"><path d="M11.97 1.77C6.3 1.77 1.7 6.37 1.7 12.04s4.6 10.27 10.27 10.27 10.27-4.6 10.27-10.27S17.64 1.77 11.97 1.77zm4.8 13.06c-.16.44-.52.8-.97.97-.23.08-.47.1-.7.06a1.4 1.4 0 0 1-.62-.3 3.7 3.7 0 0 1-2.51.98 3.7 3.7 0 0 1-3.7-3.7c0-.83.27-1.6.73-2.22-.02-.1-.03-.2-.03-.3 0-.76.62-1.38 1.38-1.38.28 0 .54.08.76.23.5-.18 1.04-.28 1.6-.28 2.44 0 4.43 1.86 4.57 4.2.04.6-.12 1.18-.51 1.74z"/></svg>
          </div>
          <div className="flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">Mailchimp</h2>
              {crmConfigs.mailchimp._isSet && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-success-100 dark:bg-success-900/30 text-success-700 dark:text-success-400">
                  <CheckCircle2 className="w-3 h-3" /> Connected
                </span>
              )}
            </div>
            <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">Sync approved volunteers to a Mailchimp audience for email marketing.</p>
          </div>
        </div>
        <div className="space-y-4">
          <Field label={crmConfigs.mailchimp._isSet ? 'Replace API Key' : 'API Key'} hint="Mailchimp → Account → Extras → API keys">
            <input type="password" value={String(crmConfigs.mailchimp.apiKey || '')} onChange={e => setCrm('mailchimp', 'apiKey', e.target.value)} placeholder={crmConfigs.mailchimp._isSet ? '••••••••••••••••' : 'xxxxxxxxxxxxxxxx-us1'} className={inputClass} autoComplete="new-password" />
          </Field>
          <Field label="Audience / List ID" hint="Mailchimp → Audience → Settings → Audience name and defaults → Audience ID">
            <input type="text" value={String(crmConfigs.mailchimp.audienceId || '')} onChange={e => setCrm('mailchimp', 'audienceId', e.target.value)} placeholder="abc123def4" className={inputClass} />
          </Field>
          <Field label="Tag (optional)" hint="Tag applied to synced contacts so you can segment them in Mailchimp">
            <input type="text" value={String(crmConfigs.mailchimp.tag || '')} onChange={e => setCrm('mailchimp', 'tag', e.target.value)} placeholder="VolunteerFlow" className={inputClass} />
          </Field>
          <div className="space-y-2">
            <p className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Sync triggers</p>
            {[['syncOnCreate', 'Sync when volunteer is created'], ['syncOnApprove', 'Sync when volunteer is approved (recommended)'], ['unsubOnReject', 'Unsubscribe when volunteer is rejected/inactive']].map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 text-xs cursor-pointer">
                <input type="checkbox" checked={!!crmConfigs.mailchimp[key]} onChange={e => setCrm('mailchimp', key, e.target.checked)} className="rounded border-neutral-300 dark:border-neutral-600 text-primary-600" />
                <span className="text-neutral-700 dark:text-neutral-300">{label}</span>
              </label>
            ))}
          </div>
          {crmTestMsg.mailchimp && <p className={`text-xs ${crmTestMsg.mailchimp.includes('success') ? 'text-success-600 dark:text-success-400' : 'text-danger-600 dark:text-danger-400'}`}>{crmTestMsg.mailchimp}</p>}
          {crmErrors.mailchimp && <p className="text-xs text-danger-600 dark:text-danger-400">{crmErrors.mailchimp}</p>}
          <div className="flex items-center gap-3 pt-1">
            <Button onClick={() => saveCrm('mailchimp')} disabled={!!crmSaving.mailchimp} className="flex items-center gap-2">
              {crmSaving.mailchimp ? 'Saving…' : crmSaved.mailchimp ? <><Check className="w-4 h-4" /> Saved</> : 'Save'}
            </Button>
            {crmConfigs.mailchimp._isSet && (
              <button onClick={() => testCrm('mailchimp')} disabled={!!crmTesting.mailchimp} className="flex items-center gap-1.5 text-xs text-primary-600 dark:text-primary-400 hover:underline disabled:opacity-50">
                <Send className="w-3 h-3" />{crmTesting.mailchimp ? 'Testing…' : 'Test connection'}
              </button>
            )}
          </div>
        </div>
      </Card>

      </PlanGate>

      <PlanGate feature="custom_integrations" mode="blur">
      {/* ── Bloomerang ── */}
      <Card className="p-6">
        <div className="flex items-start gap-4 mb-5">
          <div className="w-10 h-10 rounded-lg bg-orange-100 dark:bg-orange-900/30 flex items-center justify-center flex-shrink-0">
            <Globe className="w-5 h-5 text-orange-600 dark:text-orange-400" />
          </div>
          <div className="flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">Bloomerang</h2>
              {crmConfigs.bloomerang._isSet && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-success-100 dark:bg-success-900/30 text-success-700 dark:text-success-400">
                  <CheckCircle2 className="w-3 h-3" /> Connected
                </span>
              )}
            </div>
            <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">Sync volunteers as constituents in your Bloomerang donor database.</p>
          </div>
        </div>
        <div className="space-y-4">
          <Field label={crmConfigs.bloomerang._isSet ? 'Replace API Key' : 'API Key'} hint="Bloomerang → Settings → Integrations → API Keys → Generate new key">
            <input type="password" value={String(crmConfigs.bloomerang.apiKey || '')} onChange={e => setCrm('bloomerang', 'apiKey', e.target.value)} placeholder={crmConfigs.bloomerang._isSet ? '••••••••••••••••' : 'pub_...'} className={inputClass} autoComplete="new-password" />
          </Field>
          <Field label="Source Tag (optional)" hint="Label added to synced constituents so you can filter them in Bloomerang">
            <input type="text" value={String(crmConfigs.bloomerang.tag || '')} onChange={e => setCrm('bloomerang', 'tag', e.target.value)} placeholder="VolunteerFlow" className={inputClass} />
          </Field>
          <div className="space-y-2">
            <p className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Sync triggers</p>
            {[['syncOnCreate', 'Sync when volunteer is created'], ['syncOnApprove', 'Sync when volunteer is approved (recommended)'], ['unsubOnReject', 'Update status when volunteer is rejected/inactive']].map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 text-xs cursor-pointer">
                <input type="checkbox" checked={!!crmConfigs.bloomerang[key]} onChange={e => setCrm('bloomerang', key, e.target.checked)} className="rounded border-neutral-300 dark:border-neutral-600 text-primary-600" />
                <span className="text-neutral-700 dark:text-neutral-300">{label}</span>
              </label>
            ))}
          </div>
          {crmTestMsg.bloomerang && <p className={`text-xs ${crmTestMsg.bloomerang.includes('success') ? 'text-success-600 dark:text-success-400' : 'text-danger-600 dark:text-danger-400'}`}>{crmTestMsg.bloomerang}</p>}
          {crmErrors.bloomerang && <p className="text-xs text-danger-600 dark:text-danger-400">{crmErrors.bloomerang}</p>}
          <div className="flex items-center gap-3 pt-1">
            <Button onClick={() => saveCrm('bloomerang')} disabled={!!crmSaving.bloomerang} className="flex items-center gap-2">
              {crmSaving.bloomerang ? 'Saving…' : crmSaved.bloomerang ? <><Check className="w-4 h-4" /> Saved</> : 'Save'}
            </Button>
            {crmConfigs.bloomerang._isSet && (
              <button onClick={() => testCrm('bloomerang')} disabled={!!crmTesting.bloomerang} className="flex items-center gap-1.5 text-xs text-primary-600 dark:text-primary-400 hover:underline disabled:opacity-50">
                <Send className="w-3 h-3" />{crmTesting.bloomerang ? 'Testing…' : 'Test connection'}
              </button>
            )}
          </div>
        </div>
      </Card>

      {/* ── Salesforce NPSP ── */}
      <Card className="p-6">
        <div className="flex items-start gap-4 mb-5">
          <div className="w-10 h-10 rounded-lg bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center flex-shrink-0">
            <svg viewBox="0 0 24 24" className="w-6 h-6" fill="#00A1E0"><path d="M9.75 3.75a5.25 5.25 0 0 1 4.03 8.63 4.5 4.5 0 1 1-1.59 8.31A3.75 3.75 0 1 1 5.8 15.3a4.5 4.5 0 1 1 3.95-11.55zM12 2.25a9.75 9.75 0 1 0 0 19.5 9.75 9.75 0 0 0 0-19.5z"/></svg>
          </div>
          <div className="flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">Salesforce NPSP</h2>
              {crmConfigs.salesforce._isSet && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-success-100 dark:bg-success-900/30 text-success-700 dark:text-success-400">
                  <CheckCircle2 className="w-3 h-3" /> Connected
                </span>
              )}
            </div>
            <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">Sync volunteers as Contacts in Salesforce Nonprofit Success Pack.</p>
          </div>
        </div>
        <div className="space-y-4">
          <Field label="Instance URL" hint="Your Salesforce org URL, e.g. https://myorg.my.salesforce.com">
            <input type="text" value={String(crmConfigs.salesforce.instanceUrl || '')} onChange={e => setCrm('salesforce', 'instanceUrl', e.target.value)} placeholder="https://myorg.my.salesforce.com" className={inputClass} />
          </Field>
          <Field label="Consumer Key (Client ID)" hint="Salesforce → Setup → App Manager → Connected App → Consumer Key">
            <input type="text" value={String(crmConfigs.salesforce.clientId || '')} onChange={e => setCrm('salesforce', 'clientId', e.target.value)} placeholder="3MVG9..." className={inputClass} />
          </Field>
          <Field label="Consumer Secret (Client Secret)" hint="Salesforce → Setup → App Manager → Connected App → Consumer Secret">
            <input type="password" value={String(crmConfigs.salesforce.clientSecret || '')} onChange={e => setCrm('salesforce', 'clientSecret', e.target.value)} placeholder="••••••••••••••••" className={inputClass} autoComplete="new-password" />
          </Field>
          <Field label="Salesforce Username" hint="The username of the integration user (e.g. integration@myorg.com)">
            <input type="text" value={String(crmConfigs.salesforce.username || '')} onChange={e => setCrm('salesforce', 'username', e.target.value)} placeholder="integration@myorg.com" className={inputClass} />
          </Field>
          <Field label="Password + Security Token" hint="Concatenate your Salesforce password and security token (e.g. MyPassword123TOKEN). Get token: Settings → Reset My Security Token">
            <input type="password" value={String(crmConfigs.salesforce.password || '')} onChange={e => setCrm('salesforce', 'password', e.target.value)} placeholder="••••••••••••••••" className={inputClass} autoComplete="new-password" />
          </Field>
          <div className="space-y-2">
            <p className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Sync triggers</p>
            {[['syncOnCreate', 'Sync when volunteer is created'], ['syncOnApprove', 'Sync when volunteer is approved (recommended)'], ['unsubOnReject', 'Update contact when volunteer is rejected/inactive']].map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 text-xs cursor-pointer">
                <input type="checkbox" checked={!!crmConfigs.salesforce[key]} onChange={e => setCrm('salesforce', key, e.target.checked)} className="rounded border-neutral-300 dark:border-neutral-600 text-primary-600" />
                <span className="text-neutral-700 dark:text-neutral-300">{label}</span>
              </label>
            ))}
          </div>
          {crmTestMsg.salesforce && <p className={`text-xs ${crmTestMsg.salesforce.includes('success') ? 'text-success-600 dark:text-success-400' : 'text-danger-600 dark:text-danger-400'}`}>{crmTestMsg.salesforce}</p>}
          {crmErrors.salesforce && <p className="text-xs text-danger-600 dark:text-danger-400">{crmErrors.salesforce}</p>}
          <div className="flex items-center gap-3 pt-1">
            <Button onClick={() => saveCrm('salesforce')} disabled={!!crmSaving.salesforce} className="flex items-center gap-2">
              {crmSaving.salesforce ? 'Saving…' : crmSaved.salesforce ? <><Check className="w-4 h-4" /> Saved</> : 'Save'}
            </Button>
            {crmConfigs.salesforce._isSet && (
              <button onClick={() => testCrm('salesforce')} disabled={!!crmTesting.salesforce} className="flex items-center gap-1.5 text-xs text-primary-600 dark:text-primary-400 hover:underline disabled:opacity-50">
                <Send className="w-3 h-3" />{crmTesting.salesforce ? 'Testing…' : 'Test connection'}
              </button>
            )}
          </div>
        </div>
      </Card>

      {/* ── DonorPerfect ── */}
      <Card className="p-6">
        <div className="flex items-start gap-4 mb-5">
          <div className="w-10 h-10 rounded-lg bg-green-100 dark:bg-green-900/30 flex items-center justify-center flex-shrink-0">
            <Globe className="w-5 h-5 text-green-600 dark:text-green-400" />
          </div>
          <div className="flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">DonorPerfect</h2>
              {crmConfigs.donorperfect._isSet && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-success-100 dark:bg-success-900/30 text-success-700 dark:text-success-400">
                  <CheckCircle2 className="w-3 h-3" /> Connected
                </span>
              )}
            </div>
            <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">Sync volunteers as donors/constituents in DonorPerfect.</p>
          </div>
        </div>
        <div className="space-y-4">
          <Field label={crmConfigs.donorperfect._isSet ? 'Replace API Key' : 'API Key'} hint="DonorPerfect → Admin → API Keys → Generate New Key">
            <input type="password" value={String(crmConfigs.donorperfect.apiKey || '')} onChange={e => setCrm('donorperfect', 'apiKey', e.target.value)} placeholder={crmConfigs.donorperfect._isSet ? '••••••••••••••••' : 'dp_live_...'} className={inputClass} autoComplete="new-password" />
          </Field>
          <Field label="Instance URL (optional)" hint="Only needed for on-premise installs. Leave blank for DonorPerfect cloud.">
            <input type="text" value={String(crmConfigs.donorperfect.instanceUrl || '')} onChange={e => setCrm('donorperfect', 'instanceUrl', e.target.value)} placeholder="https://www.donorperfect.net/prod" className={inputClass} />
          </Field>
          <div className="space-y-2">
            <p className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Sync triggers</p>
            {[['syncOnCreate', 'Sync when volunteer is created'], ['syncOnApprove', 'Sync when volunteer is approved (recommended)'], ['unsubOnReject', 'Update record when volunteer is rejected/inactive']].map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 text-xs cursor-pointer">
                <input type="checkbox" checked={!!crmConfigs.donorperfect[key]} onChange={e => setCrm('donorperfect', key, e.target.checked)} className="rounded border-neutral-300 dark:border-neutral-600 text-primary-600" />
                <span className="text-neutral-700 dark:text-neutral-300">{label}</span>
              </label>
            ))}
          </div>
          {crmTestMsg.donorperfect && <p className={`text-xs ${crmTestMsg.donorperfect.includes('success') ? 'text-success-600 dark:text-success-400' : 'text-danger-600 dark:text-danger-400'}`}>{crmTestMsg.donorperfect}</p>}
          {crmErrors.donorperfect && <p className="text-xs text-danger-600 dark:text-danger-400">{crmErrors.donorperfect}</p>}
          <div className="flex items-center gap-3 pt-1">
            <Button onClick={() => saveCrm('donorperfect')} disabled={!!crmSaving.donorperfect} className="flex items-center gap-2">
              {crmSaving.donorperfect ? 'Saving…' : crmSaved.donorperfect ? <><Check className="w-4 h-4" /> Saved</> : 'Save'}
            </Button>
            {crmConfigs.donorperfect._isSet && (
              <button onClick={() => testCrm('donorperfect')} disabled={!!crmTesting.donorperfect} className="flex items-center gap-1.5 text-xs text-primary-600 dark:text-primary-400 hover:underline disabled:opacity-50">
                <Send className="w-3 h-3" />{crmTesting.donorperfect ? 'Testing…' : 'Test connection'}
              </button>
            )}
          </div>
        </div>
      </Card>

      {/* ── QuickBooks Online ── */}
      <Card className="p-6">
        <div className="flex items-start gap-4 mb-5">
          {/* QBO green logo mark */}
          <div className="w-10 h-10 rounded-lg bg-[#2CA01C]/10 dark:bg-[#2CA01C]/20 flex items-center justify-center flex-shrink-0">
            <svg viewBox="0 0 40 40" className="w-6 h-6" fill="none">
              <circle cx="20" cy="20" r="20" fill="#2CA01C"/>
              <path d="M20 8a12 12 0 1 0 0 24 12 12 0 0 0 0-24zm0 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16zm-3 5v6l5 3 1-1.7-4-2.3V17H17z" fill="white"/>
            </svg>
          </div>
          <div className="flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">QuickBooks Online</h2>
              {qbConfig._isConnected && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-success-100 dark:bg-success-900/30 text-success-700 dark:text-success-400">
                  <CheckCircle2 className="w-3 h-3" /> Connected{qbConfig.realmId ? ` · Company ${qbConfig.realmId}` : ''}
                </span>
              )}
            </div>
            <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">Sync volunteers as vendors and auto-create bills for stipend payments when hours are approved.</p>
          </div>
        </div>

        {/* OAuth result banners */}
        {qbBanner === 'connected' && (
          <div className="mb-4 flex items-center gap-2 p-3 rounded-lg bg-success-50 dark:bg-success-900/20 text-success-700 dark:text-success-400 text-sm">
            <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
            QuickBooks connected successfully!
            <button onClick={() => setQbBanner(null)} className="ml-auto"><X className="w-4 h-4" /></button>
          </div>
        )}
        {qbBanner === 'error' && (
          <div className="mb-4 flex items-center gap-2 p-3 rounded-lg bg-danger-50 dark:bg-danger-900/20 text-danger-700 dark:text-danger-400 text-sm">
            <AlertTriangle className="w-4 h-4 flex-shrink-0" />
            QuickBooks connection failed. Check your Client ID and Client Secret and try again.
            <button onClick={() => setQbBanner(null)} className="ml-auto"><X className="w-4 h-4" /></button>
          </div>
        )}

        {/* Step-by-step setup */}
        <div className="mb-5 p-3 rounded-lg bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800">
          <p className="text-xs font-semibold text-blue-800 dark:text-blue-300 mb-1">Setup instructions</p>
          <ol className="text-xs text-blue-700 dark:text-blue-400 space-y-1 list-decimal list-inside">
            <li>Go to <strong>developer.intuit.com</strong> → Sign in → My Apps → Create an app → QuickBooks Online and Payments</li>
            <li>Under <strong>Development → Keys & OAuth</strong>, copy your <strong>Client ID</strong> and <strong>Client Secret</strong></li>
            <li>Add <code className="bg-blue-100 dark:bg-blue-900/40 px-1 rounded">{typeof window !== 'undefined' ? `${window.location.origin.replace('3000','3001')}/api/integrations/quickbooks/oauth/callback` : '<BACKEND_URL>/api/integrations/quickbooks/oauth/callback'}</code> as a <strong>Redirect URI</strong></li>
            <li>Paste your credentials below, click <strong>Save</strong>, then click <strong>Connect with QuickBooks</strong></li>
            <li>Sign in with your QBO company account to grant access</li>
          </ol>
        </div>

        <div className="space-y-4">
          <Field label="Client ID" hint="From developer.intuit.com → Your App → Keys & OAuth">
            <input type="text" value={String(qbConfig.clientId || '')} onChange={e => setQbConfig(prev => ({ ...prev, clientId: e.target.value }))} placeholder="ABCDEFGHIJKLMNOPabcdefghijklmnop" className={inputClass} />
          </Field>
          <Field label={qbConfig.clientSecret ? 'Replace Client Secret' : 'Client Secret'} hint="Keep this secret — never share it">
            <input type="password" value={String(qbConfig.clientSecret || '')} onChange={e => setQbConfig(prev => ({ ...prev, clientSecret: e.target.value }))} placeholder={qbConfig.clientSecret ? '••••••••••••••••' : 'ABCDEFGHIJKLMNOPabcdefghijklmnop'} className={inputClass} autoComplete="new-password" />
          </Field>

          {qbError && <p className="text-xs text-danger-600 dark:text-danger-400">{qbError}</p>}

          <div className="flex items-center gap-3 pt-1">
            <Button onClick={saveQb} disabled={qbSaving} className="flex items-center gap-2">
              {qbSaving ? 'Saving…' : qbSaved ? <><Check className="w-4 h-4" /> Saved</> : 'Save credentials'}
            </Button>
            {!qbConfig._isConnected ? (
              <button
                onClick={connectQb}
                disabled={qbConnecting || !qbConfig.clientId}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#2CA01C] hover:bg-[#1e8015] disabled:opacity-50 text-white transition-colors"
              >
                <ExternalLink className="w-3 h-3" />
                {qbConnecting ? 'Opening…' : 'Connect with QuickBooks'}
              </button>
            ) : (
              <button
                onClick={disconnectQb}
                disabled={qbDisconnecting}
                className="flex items-center gap-1.5 text-xs text-danger-600 dark:text-danger-400 hover:underline disabled:opacity-50"
              >
                <X className="w-3 h-3" />{qbDisconnecting ? 'Disconnecting…' : 'Disconnect'}
              </button>
            )}
          </div>

          {qbConfig._isConnected && (
            <>
              <hr className="border-neutral-200 dark:border-neutral-700" />
              <p className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">Stipend billing</p>
              <Field label="Stipend rate ($/hour)" hint="Leave blank if you don't pay stipends — bill creation will be skipped">
                <input type="number" min="0" step="0.01" value={String(qbConfig.stipendRate || '')} onChange={e => setQbConfig(prev => ({ ...prev, stipendRate: e.target.value }))} placeholder="15.00" className={inputClass} />
              </Field>
              <Field label="Expense Account ID" hint="QuickBooks account to debit for stipends. Find it in Chart of Accounts — use the internal ID (visible in the URL when you open the account)">
                <input type="text" value={String(qbConfig.expenseAccountRef || '')} onChange={e => setQbConfig(prev => ({ ...prev, expenseAccountRef: e.target.value }))} placeholder="123" className={inputClass} />
              </Field>
              <div className="space-y-2">
                <p className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Sync triggers</p>
                {([
                  ['syncOnCreate',        'Create vendor in QuickBooks when volunteer is created'],
                  ['syncOnApprove',       'Sync vendor when volunteer is approved (recommended)'],
                  ['billOnHoursApproved', 'Create a Bill when volunteer hours are logged (requires stipend rate + account)'],
                ] as [string, string][]).map(([key, label]) => (
                  <label key={key} className="flex items-center gap-2 text-xs cursor-pointer">
                    <input type="checkbox" checked={!!qbConfig[key]} onChange={e => setQbConfig(prev => ({ ...prev, [key]: e.target.checked }))} className="rounded border-neutral-300 dark:border-neutral-600 text-primary-600" />
                    <span className="text-neutral-700 dark:text-neutral-300">{label}</span>
                  </label>
                ))}
              </div>
              {qbTestMsg && <p className={`text-xs ${qbTestMsg.startsWith('Connected') ? 'text-success-600 dark:text-success-400' : 'text-danger-600 dark:text-danger-400'}`}>{qbTestMsg}</p>}
              <div className="flex items-center gap-3 pt-1">
                <Button onClick={saveQb} disabled={qbSaving} className="flex items-center gap-2">
                  {qbSaving ? 'Saving…' : qbSaved ? <><Check className="w-4 h-4" /> Saved</> : 'Save'}
                </Button>
                <button onClick={testQb} disabled={qbTesting} className="flex items-center gap-1.5 text-xs text-primary-600 dark:text-primary-400 hover:underline disabled:opacity-50">
                  <Send className="w-3 h-3" />{qbTesting ? 'Testing…' : 'Test connection'}
                </button>
              </div>
            </>
          )}
        </div>
      </Card>
      </PlanGate>

      {/* Coming soon */}
      {/* Zapier / Make.com */}
      <PlanGate feature="integrations_grow" mode="blur">
      <ZapierMakeSection />
      </PlanGate>

      <Card className="p-6 opacity-60">
        <div className="flex items-center gap-4">
          <div className="w-10 h-10 rounded-lg bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center flex-shrink-0">
            <Puzzle className="w-5 h-5 text-neutral-400" />
          </div>
          <div>
            <p className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">More integrations coming soon</p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">Blackbaud, HubSpot, and more — email us at integrations@volunteerflow.com to request one</p>
          </div>
        </div>
      </Card>
    </div>
  );
}

// ─── Zapier / Make.com sub-section ────────────────────────────────────────────

function ZapierMakeSection() {
  const [zapierKey, setZapierKey]       = useState('');
  const [zapierSet, setZapierSet]       = useState(false);
  const [makeUrl, setMakeUrl]           = useState('');
  const [makeSet, setMakeSet]           = useState(false);
  const [saving, setSaving]             = useState(false);
  const [saved, setSaved]               = useState(false);
  const [error, setError]               = useState('');
  const [showKey, setShowKey]           = useState(false);
  const [testing, setTesting]           = useState<'zapier' | 'make' | null>(null);
  const [testMsg, setTestMsg]           = useState<Record<string, string>>({});

  useEffect(() => {
    api.get<{ zapierApiKeySet: boolean; makeWebhookUrlSet: boolean; makeWebhookUrl?: string }>('/integrations/automation')
      .then((d) => {
        setZapierSet(!!(d as any).zapierApiKeySet);
        setMakeSet(!!(d as any).makeWebhookUrlSet);
        if ((d as any).makeWebhookUrl) setMakeUrl((d as any).makeWebhookUrl);
      })
      .catch(() => {});
  }, []);

  const save = async () => {
    setSaving(true); setError(''); setSaved(false);
    try {
      await api.put('/integrations/automation', {
        ...(zapierKey ? { zapierApiKey: zapierKey } : {}),
        ...(makeUrl    ? { makeWebhookUrl: makeUrl }  : {}),
      });
      setSaved(true);
      if (zapierKey) { setZapierSet(true); setZapierKey(''); }
      if (makeUrl)   setMakeSet(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err: unknown) {
      setError((err as { message?: string })?.message || 'Failed to save.');
    } finally {
      setSaving(false);
    }
  };

  const testConnection = async (platform: 'zapier' | 'make') => {
    setTesting(platform); setTestMsg(prev => ({ ...prev, [platform]: '' }));
    try {
      await api.post(`/integrations/automation/${platform}/test`, {});
      setTestMsg(prev => ({ ...prev, [platform]: 'Test event sent successfully!' }));
    } catch (err: unknown) {
      setTestMsg(prev => ({ ...prev, [platform]: (err as { message?: string })?.message || 'Test failed.' }));
    } finally {
      setTesting(null);
    }
  };

  return (
    <Card className="p-6">
      <div className="flex items-start gap-4 mb-6">
        <div className="w-10 h-10 rounded-lg bg-orange-100 dark:bg-orange-900/30 flex items-center justify-center flex-shrink-0">
          <Zap className="w-5 h-5 text-orange-600 dark:text-orange-400" />
        </div>
        <div className="flex-1">
          <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">Zapier &amp; Make.com</h2>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">
            Connect VolunteerFlow to 5,000+ apps via Zapier or Make (formerly Integromat). Trigger automations when volunteers sign up, hours are logged, applications are approved, and more.
          </p>
        </div>
      </div>

      <div className="space-y-6">
        {/* Zapier */}
        <div className="rounded-lg border border-neutral-200 dark:border-neutral-700 p-4 space-y-3">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-[#FF4A00]/10 flex items-center justify-center flex-shrink-0">
              <Zap className="w-4 h-4 text-[#FF4A00]" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                Zapier
                {zapierSet && <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-success-100 dark:bg-success-900/30 text-success-700 dark:text-success-400"><CheckCircle2 className="w-3 h-3" />Connected</span>}
              </p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">Use your VolunteerFlow API key as the authentication token when setting up a Zapier trigger.</p>
            </div>
          </div>
          <div className="space-y-2">
            <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">
              {zapierSet ? 'Update API key (leave blank to keep current)' : 'API key for Zapier authentication'}
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <input
                  type={showKey ? 'text' : 'password'}
                  value={zapierKey}
                  onChange={(e) => setZapierKey(e.target.value)}
                  placeholder={zapierSet ? '••••••••••••••••' : 'Paste your VolunteerFlow API key'}
                  className={inputClass}
                />
                <button
                  type="button"
                  onClick={() => setShowKey(v => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300"
                >
                  {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {zapierSet && (
                <Button size="sm" variant="outline" disabled={testing === 'zapier'} onClick={() => testConnection('zapier')} className="shrink-0">
                  {testing === 'zapier' ? <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" /> : 'Test'}
                </Button>
              )}
            </div>
            {testMsg.zapier && (
              <p className={`text-xs ${testMsg.zapier.includes('success') ? 'text-success-600 dark:text-success-400' : 'text-danger-600 dark:text-danger-400'}`}>{testMsg.zapier}</p>
            )}
            <p className="text-xs text-neutral-400">
              Get your API key from <strong>Settings → API Access</strong>. In Zapier, choose &ldquo;VolunteerFlow&rdquo; or use the REST Hooks trigger with your API key as the Bearer token.
            </p>
          </div>
        </div>

        {/* Make.com */}
        <div className="rounded-lg border border-neutral-200 dark:border-neutral-700 p-4 space-y-3">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-purple-100 dark:bg-purple-900/30 flex items-center justify-center flex-shrink-0">
              <RefreshCw className="w-4 h-4 text-purple-600 dark:text-purple-400" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                Make.com <span className="text-xs font-normal text-neutral-400">(formerly Integromat)</span>
                {makeSet && <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-success-100 dark:bg-success-900/30 text-success-700 dark:text-success-400"><CheckCircle2 className="w-3 h-3" />Connected</span>}
              </p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">Paste the webhook URL from a Make.com &ldquo;Custom Webhook&rdquo; module to receive events.</p>
            </div>
          </div>
          <div className="space-y-2">
            <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Make.com webhook URL</label>
            <div className="flex gap-2">
              <input
                type="url"
                value={makeUrl}
                onChange={(e) => setMakeUrl(e.target.value)}
                placeholder="https://hook.eu2.make.com/abc123…"
                className={`${inputClass} flex-1`}
              />
              {makeSet && (
                <Button size="sm" variant="outline" disabled={testing === 'make'} onClick={() => testConnection('make')} className="shrink-0">
                  {testing === 'make' ? <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" /> : 'Test'}
                </Button>
              )}
            </div>
            {testMsg.make && (
              <p className={`text-xs ${testMsg.make.includes('success') ? 'text-success-600 dark:text-success-400' : 'text-danger-600 dark:text-danger-400'}`}>{testMsg.make}</p>
            )}
            <p className="text-xs text-neutral-400">
              In Make.com, create a scenario → add a &ldquo;Webhooks → Custom Webhook&rdquo; module → copy its URL here. VolunteerFlow will POST a JSON payload for each selected event.
            </p>
          </div>
        </div>

        {/* Shared events info */}
        <div className="rounded-lg bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-200 dark:border-neutral-700 p-4">
          <p className="text-xs font-semibold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider mb-2">Events sent to Zapier &amp; Make.com</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
            {['volunteer.created', 'volunteer.updated', 'application.submitted', 'application.approved', 'hours.logged', 'hours.confirmed', 'event.published', 'badge.issued', 'waiver.signed'].map((ev) => (
              <span key={ev} className="text-xs font-mono bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded px-2 py-1 text-neutral-600 dark:text-neutral-400">{ev}</span>
            ))}
          </div>
          <p className="text-xs text-neutral-400 mt-2">The same event payloads sent to your webhooks (Settings → Integrations → Webhooks) are also forwarded to Zapier and Make.com.</p>
        </div>

        {error && (
          <p className="flex items-center gap-2 text-sm text-danger-600 dark:text-danger-400 bg-danger-50 dark:bg-danger-900/20 border border-danger-200 dark:border-danger-800 rounded-lg px-3 py-2">
            <AlertCircle className="w-4 h-4 shrink-0" />{error}
          </p>
        )}

        <div className="flex items-center gap-3 pt-1">
          <Button onClick={save} disabled={saving || (!zapierKey && !makeUrl)} className="flex items-center gap-2">
            {saving ? <><span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />Saving…</> : saved ? <><Check className="w-4 h-4" />Saved</> : 'Save Automation Settings'}
          </Button>
        </div>
      </div>
    </Card>
  );
}

// ─── Tab: Waivers ─────────────────────────────────────────────────────────────

interface WaiverTemplate {
  id: string;
  name: string;
  content: string;
  version: number;
  isRequired: boolean;
  isActive: boolean;
  requireSignature: boolean;
  requireDate: boolean;
  signatureCount: number;
  createdAt: string;
  updatedAt: string;
}

function WaiversTab() {
  const [templates, setTemplates] = useState<WaiverTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<WaiverTemplate | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', content: '', isRequired: false, isActive: true, requireSignature: false, requireDate: false });
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    api.get<WaiverTemplate[]>('/waivers/templates')
      .then((res: any) => setTemplates(Array.isArray(res) ? res : (res?.data ?? [])))
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  const openCreate = () => {
    setEditing(null);
    setForm({ name: '', content: '', isRequired: false, isActive: true, requireSignature: false, requireDate: false });
    setSaveError('');
    setModalOpen(true);
  };

  const openEdit = (t: WaiverTemplate) => {
    setEditing(t);
    setForm({ name: t.name, content: t.content, isRequired: t.isRequired, isActive: t.isActive, requireSignature: t.requireSignature ?? false, requireDate: t.requireDate ?? false });
    setSaveError('');
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!form.name.trim()) { setSaveError('Name is required'); return; }
    setSaving(true);
    setSaveError('');
    try {
      if (editing) {
        const res: any = await api.put(`/waivers/templates/${editing.id}`, form);
        setTemplates(ts => ts.map(t => t.id === editing.id
          ? { ...t, ...res.data, isRequired: form.isRequired, isActive: form.isActive, requireSignature: form.requireSignature, requireDate: form.requireDate }
          : t
        ));
      } else {
        const res: any = await api.post('/waivers/templates', form);
        setTemplates(ts => [res, ...ts]);
      }
      setModalOpen(false);
    } catch (e: any) {
      setSaveError(e.message || 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeleteId(null);
    setTemplates(ts => ts.filter(t => t.id !== id));
    try {
      await api.delete(`/waivers/templates/${id}`);
    } catch {
      api.get<WaiverTemplate[]>('/waivers/templates')
        .then((res: any) => setTemplates(Array.isArray(res) ? res : (res?.data ?? [])))
        .catch(() => {});
    }
  };

  if (loading) return (
    <div className="flex items-center justify-center py-16">
      <div className="w-6 h-6 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
    </div>
  );

  return (
    <PlanGate feature="waivers" mode="blur">
      <div className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 rounded-lg px-3 py-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            {error}
          </div>
        )}

        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-neutral-600 dark:text-neutral-400">
              Create liability waivers that volunteers sign before participating. All signatures are logged with timestamp and device info.
            </p>
          </div>
          <Button onClick={openCreate} className="flex-shrink-0">
            <Plus className="w-4 h-4 mr-2" />
            New Waiver
          </Button>
        </div>

        {templates.length === 0 ? (
          <Card className="p-10 text-center">
            <FileCheck2 className="w-10 h-10 text-neutral-300 dark:text-neutral-600 mx-auto mb-3" />
            <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">No waivers yet</p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1 mb-4">
              Create your first waiver to collect digital signatures from volunteers.
            </p>
            <Button onClick={openCreate} variant="outline">
              <Plus className="w-4 h-4 mr-2" />
              Create Waiver
            </Button>
          </Card>
        ) : (
          <div className="space-y-2">
            {templates.map(t => (
              <Card key={t.id} className="overflow-hidden">
                <div className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${t.isActive ? 'bg-primary-100 dark:bg-primary-900/30' : 'bg-neutral-100 dark:bg-neutral-700'}`}>
                        <FileCheck2 className={`w-4 h-4 ${t.isActive ? 'text-primary-600 dark:text-primary-400' : 'text-neutral-400'}`} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{t.name}</span>
                          {t.isRequired && (
                            <span className="text-[11px] font-medium px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400">Required</span>
                          )}
                          {!t.isActive && (
                            <span className="text-[11px] font-medium px-1.5 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-700 text-neutral-500 dark:text-neutral-400">Inactive</span>
                          )}
                          <span className="text-[11px] text-neutral-400 dark:text-neutral-500">v{t.version}</span>
                        </div>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                          {t.signatureCount} {t.signatureCount === 1 ? 'signature' : 'signatures'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 flex-shrink-0">
                      <button
                        onClick={() => setExpandedId(expandedId === t.id ? null : t.id)}
                        className="p-1.5 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300 rounded transition-colors"
                        title="Preview content"
                      >
                        <ChevronDown className={`w-4 h-4 transition-transform ${expandedId === t.id ? 'rotate-180' : ''}`} />
                      </button>
                      <button
                        onClick={() => openEdit(t)}
                        className="p-1.5 text-neutral-400 hover:text-primary-600 dark:hover:text-primary-400 rounded transition-colors"
                        title="Edit"
                      >
                        <Edit className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setDeleteId(t.id)}
                        className="p-1.5 text-neutral-400 hover:text-red-500 dark:hover:text-red-400 rounded transition-colors"
                        title="Delete"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {expandedId === t.id && t.content && (
                    <div className="mt-3 pt-3 border-t border-neutral-100 dark:border-neutral-700">
                      <pre className="text-xs text-neutral-600 dark:text-neutral-400 whitespace-pre-wrap font-sans leading-relaxed max-h-48 overflow-y-auto">
                        {t.content}
                      </pre>
                    </div>
                  )}
                </div>

                {deleteId === t.id && (
                  <div className="px-4 py-3 bg-red-50 dark:bg-red-900/20 border-t border-red-100 dark:border-red-800 flex items-center justify-between gap-3">
                    <p className="text-sm text-red-700 dark:text-red-300">
                      Delete <strong>{t.name}</strong>? This will remove all {t.signatureCount} signature{t.signatureCount !== 1 ? 's' : ''} too.
                    </p>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <button onClick={() => setDeleteId(null)} className="text-sm text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 transition-colors">Cancel</button>
                      <button onClick={() => handleDelete(t.id)} className="text-sm font-medium text-red-600 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300 transition-colors">Delete</button>
                    </div>
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}

        <p className="text-xs text-neutral-500 dark:text-neutral-400 pt-2">
          View full signature logs in the <a href="/waivers" className="text-primary-600 dark:text-primary-400 hover:underline">Waivers page</a>.
        </p>
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50" onClick={() => setModalOpen(false)} />
          <div className="relative bg-white dark:bg-neutral-800 rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-200 dark:border-neutral-700 flex-shrink-0">
              <h3 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                {editing ? 'Edit Waiver' : 'New Waiver'}
              </h3>
              <button onClick={() => setModalOpen(false)} className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4 overflow-y-auto flex-1">
              <Field label="Waiver Name">
                <input
                  className={inputClass}
                  value={form.name}
                  onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                  placeholder="e.g., General Liability Waiver"
                />
              </Field>
              <Field label="Waiver Content" hint="Paste or type the full text of your waiver. Volunteers will read this before signing.">
                <textarea
                  className={`${inputClass} min-h-[280px] resize-y font-mono text-xs`}
                  value={form.content}
                  onChange={e => setForm(f => ({ ...f, content: e.target.value }))}
                  placeholder="By signing this waiver, I acknowledge that..."
                />
              </Field>
              <div className="grid grid-cols-2 gap-4">
                <div className="flex items-center gap-3">
                  <Toggle checked={form.isRequired} onChange={() => setForm(f => ({ ...f, isRequired: !f.isRequired }))} />
                  <div>
                    <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Required</p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">Volunteers must sign before participating</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Toggle checked={form.isActive} onChange={() => setForm(f => ({ ...f, isActive: !f.isActive }))} />
                  <div>
                    <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Active</p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">Show to volunteers in the portal</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Toggle checked={form.requireSignature} onChange={() => setForm(f => ({ ...f, requireSignature: !f.requireSignature }))} />
                  <div>
                    <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Require Signature</p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">Volunteers must draw their signature</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Toggle checked={form.requireDate} onChange={() => setForm(f => ({ ...f, requireDate: !f.requireDate }))} />
                  <div>
                    <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Require Date</p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">Volunteers must enter the date signed</p>
                  </div>
                </div>
              </div>
              {editing && (
                <div className="flex items-start gap-2 text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 rounded-lg px-3 py-2">
                  <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                  <span>Changing the waiver content will bump the version number. Existing signatures remain valid but volunteers will be asked to re-sign if required.</span>
                </div>
              )}
              {saveError && (
                <div className="flex items-center gap-2 text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 rounded-lg px-3 py-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  {saveError}
                </div>
              )}
            </div>
            <div className="flex items-center justify-end gap-3 px-5 py-4 border-t border-neutral-200 dark:border-neutral-700 flex-shrink-0">
              <Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
              <Button onClick={handleSave} disabled={saving}>
                {saving ? (
                  <><span className="w-4 h-4 mr-2 border-2 border-white border-t-transparent rounded-full animate-spin inline-block" />Saving…</>
                ) : (
                  <><Save className="w-4 h-4 mr-2" />{editing ? 'Save Changes' : 'Create Waiver'}</>
                )}
              </Button>
            </div>
          </div>
        </div>
      )}
    </PlanGate>
  );
}


// ─── Main Page ─────────────────────────────────────────────────────────────────

const TABS: { id: SettingsTab; label: string; icon: typeof Building2; featureKey?: FeatureKey }[] = [
  { id: 'organization', label: 'Organization',  icon: Building2     },
  { id: 'team',         label: 'Team',           icon: Users         },
  { id: 'roles',        label: 'Roles & Perms',  icon: Shield        },
  { id: 'locations',    label: 'Locations',      icon: MapPin,        featureKey: 'locations' },
  { id: 'notifications',label: 'Notifications',  icon: Bell          },
  { id: 'messaging',    label: 'Messaging',      icon: Mail          },
  { id: 'appearance',   label: 'Appearance & Branding', icon: Palette   },
  { id: 'security',     label: 'Security',       icon: Shield        },
  { id: 'billing',      label: 'Billing',        icon: CreditCard    },
  { id: 'data',         label: 'Data & Privacy', icon: Database      },
  { id: 'integrations', label: 'Integrations',   icon: Puzzle        },
  { id: 'api',          label: 'API Access',     icon: Code,          featureKey: 'api_access' },
  { id: 'waivers',      label: 'Waivers',        icon: FileCheck2,    featureKey: 'waivers' },
  { id: 'sso',          label: 'SSO',            icon: LogIn,         featureKey: 'sso_saml' },
];

export default function Settings() {
  const [activeTab, setActiveTab] = useState<SettingsTab>('organization');
  const { can } = usePlan();

  const renderTab = () => {
    switch (activeTab) {
      case 'organization':  return <OrganizationTab />;
      case 'team':          return <TeamTab />;
      case 'roles':         return <RolesTab />;
      case 'locations':     return <LocationsTab />;
      case 'notifications': return <NotificationsTab />;
      case 'messaging':     return <MessagingTab />;
      case 'appearance':    return <AppearanceTab />;
      case 'security':      return <SecurityTab />;
      case 'billing':       return <BillingTab />;
      case 'data':          return <DataTab />;
      case 'integrations':  return <IntegrationsTab />;
      case 'api':           return <ApiAccessTab />;
      case 'waivers':       return <WaiversTab />;
      case 'sso':           return <SsoTab />;
    }
  };

  const activeTabMeta = TABS.find((t) => t.id === activeTab)!;

  return (
    <Layout>
      <Head><title>Settings — VolunteerFlow</title></Head>
      <div className="max-w-5xl mx-auto">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">Settings</h1>
          <p className="text-neutral-600 dark:text-neutral-400 mt-1">Manage your organization, team, and preferences</p>
        </div>

        <div className="flex gap-6">
          {/* Sidebar Nav */}
          <aside className="w-52 flex-shrink-0">
            <nav className="space-y-1 sticky top-20">
              {TABS.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                const isLocked = !!tab.featureKey && !can(tab.featureKey);
                if (isLocked) {
                  return (
                    <div
                      key={tab.id}
                      title="Upgrade to Enterprise to unlock this feature"
                      className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-neutral-400 dark:text-neutral-600 cursor-not-allowed select-none"
                    >
                      <Icon className="w-4 h-4 flex-shrink-0" />
                      {tab.label}
                      <Lock className="w-3 h-3 ml-auto flex-shrink-0" />
                    </div>
                  );
                }
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors text-left ${
                      isActive
                        ? 'bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300'
                        : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-neutral-900 dark:hover:text-neutral-200'
                    }`}
                  >
                    <Icon className={`w-4 h-4 flex-shrink-0 ${isActive ? 'text-primary-600 dark:text-primary-400' : ''}`} />
                    {tab.label}
                    {isActive && <ChevronRight className="w-3.5 h-3.5 ml-auto text-primary-500" />}
                  </button>
                );
              })}
            </nav>
          </aside>

          {/* Content */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-3 mb-5">
              <div className="w-8 h-8 rounded-lg bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center">
                <activeTabMeta.icon className="w-4 h-4 text-primary-600 dark:text-primary-400" />
              </div>
              <h2 className="text-lg font-bold text-neutral-900 dark:text-neutral-100">{activeTabMeta.label}</h2>
            </div>
            {renderTab()}
          </div>
        </div>
      </div>
    </Layout>
  );
}
