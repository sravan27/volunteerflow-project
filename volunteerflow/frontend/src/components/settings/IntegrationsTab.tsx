import { useState, useEffect } from 'react';
import { useRouter } from 'next/router';
import {
  Shield, CheckCircle2, Check, Eye, EyeOff, AlertCircle, AlertTriangle,
  Zap, Plus, Trash2, X, Send, Clock, MessageSquare, Globe, RefreshCw,
  ExternalLink, Puzzle,
} from 'lucide-react';
import Card from '@/components/Card';
import Button from '@/components/Button';
import { PlanGate } from '@/components/PlanGate';
import { api } from '@/lib/api';
import { usePlan } from '@/context/usePlan';
import { Field, inputClass, selectClass } from '@/components/settings/_shared';

// ─── Constants ────────────────────────────────────────────────────────────────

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

// ─── Main IntegrationsTab ─────────────────────────────────────────────────────

export function IntegrationsTab() {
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
    // Fetch BGC config first; only fetch the live package catalog if a provider is configured,
    // otherwise the backend returns 400 'Checkr not configured' / 'Sterling not configured'
    // and pollutes the console on every page load.
    Promise.all([
      api.get<{ checkrApiKeySet: boolean; checkrPackage: string }>('/settings')
        .then((data) => {
          setKeyIsSet(!!data.checkrApiKeySet);
          setForm((f) => ({ ...f, checkrPackage: data.checkrPackage || 'tasker_standard' }));
          return data;
        })
        .catch(() => null),
      api.get<{ data: { provider: string; sterling: SterlingCfg; settings: BgcSettings } }>('/integrations/bgc')
        .then(({ data }) => {
          setBgcProvider((data.provider as 'checkr' | 'sterling') || 'checkr');
          setSterlingCfg(data.sterling || {});
          setBgcSettings(data.settings || {});
          return data;
        })
        .catch(() => null),
    ])
      .then(([settings, bgc]) => {
        const checkrConfigured = !!settings?.checkrApiKeySet;
        const sterlingConfigured = !!(bgc?.sterling?.apiKey && bgc?.sterling?.clientId);
        if (!checkrConfigured && !sterlingConfigured) return;
        setPkgLoading(true);
        return api.get<{ data: LivePackage[] }>('/background-checks/packages')
          .then(({ data }) => { if (data?.length) setLivePackages(data); })
          .catch(() => {})
          .finally(() => setPkgLoading(false));
      })
      .finally(() => setLoading(false));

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
      <PlanGate feature="integrations_flow" mode="blur">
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
              {slackSet && <span className="text-xs text-success-600 dark:text-success-400 font-medium">&#x25CF; Connected</span>}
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
                  <li>Choose <strong>From scratch</strong>, name it (e.g. &quot;VolunteerFlow&quot;), pick your workspace</li>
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
              {teamsSet && <span className="text-xs text-success-600 dark:text-success-400 font-medium">&#x25CF; Connected</span>}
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
                  <li>Give it a name (e.g. &quot;VolunteerFlow&quot;) and optionally upload a logo</li>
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
      <PlanGate feature="integrations_flow" mode="blur">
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
            <li>Under <strong>Development → Keys &amp; OAuth</strong>, copy your <strong>Client ID</strong> and <strong>Client Secret</strong></li>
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
      <PlanGate feature="integrations_flow" mode="blur">
      <ZapierMakeSection />
      </PlanGate>

      <Card className="p-6 opacity-60">
        <div className="flex items-center gap-4">
          <div className="w-10 h-10 rounded-lg bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center flex-shrink-0">
            <Puzzle className="w-5 h-5 text-neutral-400" />
          </div>
          <div>
            <p className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">More integrations coming soon</p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">Blackbaud, HubSpot, and more — email us at support@volunteerflow.us to request one</p>
          </div>
        </div>
      </Card>
    </div>
  );
}
