import { useState, useRef, useEffect } from 'react';
import {
  Globe, Mail, Upload, X, Check, AlertTriangle,
  Users, CheckCircle2, AlarmCheck, MapPin, Code,
  FileCheck2, Shield, Lock, Zap, Copy, ExternalLink,
  Plus, Trash2, Target, MessageCircle,
} from 'lucide-react';
import Card from '@/components/Card';
import Button from '@/components/Button';
import { PlanGate } from '@/components/PlanGate';
import { api } from '@/lib/api';
import {
  Field, SectionTitle, Toggle, SaveBanner, inputClass, selectClass,
  TIMEZONES, LANGUAGES, OrgRole,
} from '@/components/settings/_shared';

export default function OrganizationTab() {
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
  // All feature-flag booleans batched into a single object — one setState = one re-render
  const [features, setFeatures] = useState({
    skillsMatchingEnabled: false,
    onboardingWorkflowEnabled: false,
    referenceChecksEnabled: false,
    orientationTrackingEnabled: false,
    publicBoardEnabled: false,
    mapViewEnabled: false,
    embeddableWidgetEnabled: false,
    incidentReportingEnabled: false,
    healthCertsEnabled: false,
    insuranceCertsEnabled: false,
    hipaaModeEnabled: false,
    chatEnabled: false,
  });
  const setFlag = (key: keyof typeof features, val: boolean) =>
    setFeatures((f) => ({ ...f, [key]: val }));
  // Convenience destructure for reading
  const {
    skillsMatchingEnabled, onboardingWorkflowEnabled, referenceChecksEnabled,
    orientationTrackingEnabled, publicBoardEnabled, mapViewEnabled,
    embeddableWidgetEnabled, incidentReportingEnabled,
    healthCertsEnabled, insuranceCertsEnabled, hipaaModeEnabled,
    chatEnabled,
  } = features;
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
        // Single setState for all feature flags — one re-render instead of 11
        setFeatures({
          skillsMatchingEnabled:    fd.skillsMatchingEnabled    === true,
          onboardingWorkflowEnabled: fd.onboardingWorkflowEnabled === true,
          referenceChecksEnabled:   fd.referenceChecksEnabled   === true,
          orientationTrackingEnabled: fd.orientationTrackingEnabled === true,
          publicBoardEnabled:       fd.publicBoardEnabled       === true,
          mapViewEnabled:           fd.mapViewEnabled           === true,
          embeddableWidgetEnabled:  fd.embeddableWidgetEnabled  === true,
          incidentReportingEnabled: fd.incidentReportingEnabled === true,
          healthCertsEnabled:       fd.healthCertsEnabled       === true,
          insuranceCertsEnabled:    fd.insuranceCertsEnabled    === true,
          hipaaModeEnabled:         fd.hipaaModeEnabled         === true,
          chatEnabled:              fd.chatEnabled              === true,
        });
        if (fd.orgId) setOrgId(fd.orgId);
        // Fire all conditional sub-fetches in parallel rather than sequentially
        const subFetches: Promise<void>[] = [
          api.get<{ data: OrgGoal[] }>('/settings/goals')
            .then((r) => setOrgGoals((r as any)?.data ?? []))
            .catch(() => {}),
        ];
        if (fd.orientationTrackingEnabled) {
          subFetches.push(
            api.get<{ data: OrientationSession[] }>('/settings/orientation-sessions')
              .then((r) => setOrientationSessions((r as any)?.data ?? []))
              .catch(() => {}),
          );
        }
        if (fd.onboardingWorkflowEnabled) {
          subFetches.push(
            api.get<{ data: OnboardingTask[] }>('/settings/onboarding-tasks')
              .then((r) => setOnboardingTasks((r as any)?.data ?? []))
              .catch(() => {}),
          );
        }
        Promise.all(subFetches).catch(() => {});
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
    setFlag('skillsMatchingEnabled', next);
    setSavingFeatures(true);
    try {
      await api.put('/settings/features', { skillsMatchingEnabled: next });
    } catch {
      setFlag('skillsMatchingEnabled', !next);
    } finally {
      setSavingFeatures(false);
    }
  };

  const handleToggleOrientationTracking = async () => {
    const next = !orientationTrackingEnabled;
    setFlag('orientationTrackingEnabled', next);
    setSavingFeatures(true);
    try {
      await api.put('/settings/features', { orientationTrackingEnabled: next });
      if (next && orientationSessions.length === 0) {
        const r = await api.get<{ data: OrientationSession[] }>('/settings/orientation-sessions');
        setOrientationSessions((r as any)?.data ?? []);
      }
    } catch {
      setFlag('orientationTrackingEnabled', !next);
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
    setFlag('referenceChecksEnabled', next);
    setSavingFeatures(true);
    try {
      await api.put('/settings/features', { referenceChecksEnabled: next });
    } catch {
      setFlag('referenceChecksEnabled', !next);
    } finally {
      setSavingFeatures(false);
    }
  };

  const handleToggleOnboardingWorkflow = async () => {
    const next = !onboardingWorkflowEnabled;
    setFlag('onboardingWorkflowEnabled', next);
    setSavingFeatures(true);
    try {
      await api.put('/settings/features', { onboardingWorkflowEnabled: next });
      if (next && onboardingTasks.length === 0) {
        const r = await api.get<{ data: OnboardingTask[] }>('/settings/onboarding-tasks');
        setOnboardingTasks((r as any)?.data ?? []);
      }
    } catch {
      setFlag('onboardingWorkflowEnabled', !next);
    } finally {
      setSavingFeatures(false);
    }
  };

  const handleTogglePublicBoard = async () => {
    const next = !publicBoardEnabled;
    setFlag('publicBoardEnabled', next);
    setSavingFeatures(true);
    try {
      await api.put('/settings/features', { publicBoardEnabled: next });
    } catch { setFlag('publicBoardEnabled', !next); } finally { setSavingFeatures(false); }
  };

  const handleToggleMapView = async () => {
    const next = !mapViewEnabled;
    setFlag('mapViewEnabled', next);
    setSavingFeatures(true);
    try {
      await api.put('/settings/features', { mapViewEnabled: next });
    } catch { setFlag('mapViewEnabled', !next); } finally { setSavingFeatures(false); }
  };

  const handleToggleEmbeddableWidget = async () => {
    const next = !embeddableWidgetEnabled;
    setFlag('embeddableWidgetEnabled', next);
    setSavingFeatures(true);
    try {
      await api.put('/settings/features', { embeddableWidgetEnabled: next });
    } catch { setFlag('embeddableWidgetEnabled', !next); } finally { setSavingFeatures(false); }
  };

  const handleToggleIncidentReporting = async () => {
    const next = !incidentReportingEnabled;
    setFlag('incidentReportingEnabled', next);
    setSavingFeatures(true);
    try {
      await api.put('/settings/features', { incidentReportingEnabled: next });
    } catch { setFlag('incidentReportingEnabled', !next); } finally { setSavingFeatures(false); }
  };

  const handleToggleHealthCerts = async () => {
    const next = !healthCertsEnabled;
    setFlag('healthCertsEnabled', next);
    setSavingFeatures(true);
    try {
      await api.put('/settings/features', { healthCertsEnabled: next });
    } catch { setFlag('healthCertsEnabled', !next); } finally { setSavingFeatures(false); }
  };

  const handleToggleInsuranceCerts = async () => {
    const next = !insuranceCertsEnabled;
    setFlag('insuranceCertsEnabled', next);
    setSavingFeatures(true);
    try {
      await api.put('/settings/features', { insuranceCertsEnabled: next });
    } catch { setFlag('insuranceCertsEnabled', !next); } finally { setSavingFeatures(false); }
  };

  const handleToggleHipaaMode = async (confirmed = false) => {
    if (!hipaaModeEnabled && !confirmed) {
      setShowHipaaConfirm(true);
      return;
    }
    setShowHipaaConfirm(false);
    const next = !hipaaModeEnabled;
    setFlag('hipaaModeEnabled', next);
    setSavingFeatures(true);
    try {
      await api.put('/settings/features', { hipaaModeEnabled: next });
    } catch { setFlag('hipaaModeEnabled', !next); } finally { setSavingFeatures(false); }
  };

  const handleToggleChat = async () => {
    const next = !chatEnabled;
    setFlag('chatEnabled', next);
    setSavingFeatures(true);
    try {
      await api.put('/settings/features', { chatEnabled: next });
    } catch { setFlag('chatEnabled', !next); } finally { setSavingFeatures(false); }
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
              <div className="w-8 h-8 rounded-lg bg-blue-100 dark:bg-blue-900/40 flex items-center justify-center flex-shrink-0 mt-0.5">
                <MessageCircle className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              </div>
              <div>
                <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">Organization Chat</p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Enable real-time chat between all volunteers and staff in a shared channel. Shows as a floating widget in the dashboard and as a tab in the volunteer portal.
                </p>
              </div>
            </div>
            <Toggle checked={chatEnabled} onChange={handleToggleChat} />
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
                <span className="flex-1 min-w-0 truncate text-sm text-neutral-900 dark:text-neutral-100">{goal.title}</span>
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
        <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
          <input
            type="text"
            value={newGoalTitle}
            onChange={(e) => setNewGoalTitle(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') handleAddGoal(); }}
            placeholder="e.g., 500 volunteer hours in Q2…"
            className={inputClass + ' flex-1 min-w-0'}
          />
          <div className="flex gap-2 items-center">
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
              className="flex-1 sm:flex-none shrink-0 min-w-0 px-3 py-2.5 text-sm border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none"
            >
              <option value="this_month">This month</option>
              <option value="this_quarter">This quarter</option>
              <option value="this_year">This year</option>
              <option value="all_time">All time</option>
            </select>
            <Button onClick={handleAddGoal} disabled={addingGoal || !newGoalTitle.trim() || !newGoalHours} className="shrink-0">
              <Plus className="w-4 h-4 mr-1" />Add
            </Button>
          </div>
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
