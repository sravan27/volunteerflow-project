import { useState, useRef, useEffect, useCallback } from 'react';
import { apiBase } from '@/lib/apiBase';
import toast from 'react-hot-toast';
import { api } from '@/lib/api';
import Head from 'next/head';
import Layout from '@/components/Layout';
import Card from '@/components/Card';
import Button from '@/components/Button';
import { PlanGate } from '@/components/PlanGate';
import {
  Globe,
  Palette,
  Code2,
  Eye,
  Check,
  ExternalLink,
  Save,
  RefreshCw,
  AlertCircle,
  Maximize2,
  X,
  ChevronRight,
  Copy,
  Megaphone,
  Pin,
  Trash2,
  Plus,
  Pencil,
  Calendar,
  SlidersHorizontal,
  Monitor,
  Clock,
  LogIn,
  LogOut,
  ArrowLeftRight,
  ShoppingCart,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type PortalTab = 'themes' | 'settings' | 'custom' | 'preview' | 'announcements' | 'kiosk' | 'sales';

interface Announcement {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  expiresAt: string | null;
  createdBy: string;
  createdAt: string;
}

interface Theme {
  id: string;
  name: string;
  description: string;
  badge?: string;
  colors: {
    bg: string;
    header: string;
    headerText: string;
    accent: string;
    accentText: string;
    card: string;
    text: string;
    subtext: string;
    border: string;
    heroGradient?: string;
  };
}

// ─── Theme Definitions (fallback — used when API hasn't loaded yet or fails) ──

const THEMES: Theme[] = [
  {
    id: 'default',
    name: 'Default',
    description: 'Clean white layout with blue accents — works for any organization.',
    badge: 'Default',
    colors: {
      bg: '#f8fafc',
      header: '#2563eb',
      headerText: '#ffffff',
      accent: '#2563eb',
      accentText: '#ffffff',
      card: '#ffffff',
      text: '#1e293b',
      subtext: '#64748b',
      border: '#e2e8f0',
    },
  },
  {
    id: 'dark_pro',
    name: 'Dark Pro',
    description: 'Modern dark theme with purple highlights. Great for tech-forward orgs.',
    colors: {
      bg: '#0f172a',
      header: '#1e1b4b',
      headerText: '#e0e7ff',
      accent: '#7c3aed',
      accentText: '#ffffff',
      card: '#1e293b',
      text: '#e2e8f0',
      subtext: '#94a3b8',
      border: '#334155',
    },
  },
  {
    id: 'ocean',
    name: 'Ocean',
    description: 'Calming teal and navy palette. Perfect for environmental or coastal causes.',
    colors: {
      bg: '#f0fdfa',
      header: '#0f766e',
      headerText: '#ffffff',
      accent: '#0d9488',
      accentText: '#ffffff',
      card: '#ffffff',
      text: '#134e4a',
      subtext: '#5eead4',
      border: '#ccfbf1',
    },
  },
  {
    id: 'forest',
    name: 'Forest',
    description: 'Earthy greens and warm tones. Ideal for nature and conservation groups.',
    colors: {
      bg: '#f7fee7',
      header: '#3f6212',
      headerText: '#ffffff',
      accent: '#65a30d',
      accentText: '#ffffff',
      card: '#ffffff',
      text: '#1a2e05',
      subtext: '#4d7c0f',
      border: '#d9f99d',
    },
  },
  {
    id: 'sunset',
    name: 'Sunset',
    description: 'Warm oranges and coral. Energetic and welcoming for community events.',
    colors: {
      bg: '#fff7ed',
      header: '#c2410c',
      headerText: '#ffffff',
      accent: '#ea580c',
      accentText: '#ffffff',
      card: '#ffffff',
      text: '#431407',
      subtext: '#9a3412',
      border: '#fed7aa',
    },
  },
  {
    id: 'lavender',
    name: 'Lavender',
    description: 'Soft purple and pink palette. Welcoming for health, senior, or youth orgs.',
    colors: {
      bg: '#faf5ff',
      header: '#7e22ce',
      headerText: '#ffffff',
      accent: '#9333ea',
      accentText: '#ffffff',
      card: '#ffffff',
      text: '#3b0764',
      subtext: '#7c3aed',
      border: '#e9d5ff',
    },
  },
  {
    id: 'charcoal',
    name: 'Charcoal',
    description: 'Minimal and professional. Works well for corporate volunteer programs.',
    colors: {
      bg: '#f9fafb',
      header: '#111827',
      headerText: '#f9fafb',
      accent: '#374151',
      accentText: '#ffffff',
      card: '#ffffff',
      text: '#111827',
      subtext: '#6b7280',
      border: '#e5e7eb',
    },
  },
  {
    id: 'rose',
    name: 'Rose',
    description: 'Warm pink and red for causes focused on compassion and care.',
    colors: {
      bg: '#fff1f2',
      header: '#be123c',
      headerText: '#ffffff',
      accent: '#e11d48',
      accentText: '#ffffff',
      card: '#ffffff',
      text: '#4c0519',
      subtext: '#9f1239',
      border: '#fecdd3',
    },
  },
  // ── Gradient themes ──────────────────────────────────────────────────────────
  {
    id: 'aurora',
    name: 'Aurora',
    description: 'Northern lights gradient on deep navy. Striking for science or environmental orgs.',
    badge: 'Gradient',
    colors: {
      bg: '#030712',
      header: '#0c1445',
      headerText: '#a5f3fc',
      accent: '#06b6d4',
      accentText: '#ffffff',
      card: '#0f172a',
      text: '#e0f2fe',
      subtext: '#7dd3fc',
      border: '#1e3a5f',
      heroGradient: 'linear-gradient(135deg, #0c1445 0%, #064e3b 45%, #0f2d48 100%)',
    },
  },
  {
    id: 'golden_hour',
    name: 'Golden Hour',
    description: 'Amber to rose sunset gradient. Warm and vibrant for community or creative orgs.',
    badge: 'Gradient',
    colors: {
      bg: '#fffbeb',
      header: '#b45309',
      headerText: '#ffffff',
      accent: '#d97706',
      accentText: '#ffffff',
      card: '#ffffff',
      text: '#1c1917',
      subtext: '#78350f',
      border: '#fde68a',
      heroGradient: 'linear-gradient(135deg, #f59e0b 0%, #f97316 55%, #db2777 100%)',
    },
  },
  {
    id: 'galaxy',
    name: 'Midnight Galaxy',
    description: 'Deep space purples and indigo gradient. Dramatic for tech, arts, or youth programs.',
    badge: 'Gradient',
    colors: {
      bg: '#09090f',
      header: '#150b2e',
      headerText: '#e9d5ff',
      accent: '#a855f7',
      accentText: '#ffffff',
      card: '#130d24',
      text: '#f3e8ff',
      subtext: '#c084fc',
      border: '#2e1065',
      heroGradient: 'linear-gradient(135deg, #150b2e 0%, #4c1d95 50%, #1e1b4b 100%)',
    },
  },
  {
    id: 'coral_reef',
    name: 'Coral Reef',
    description: 'Coral to turquoise gradient. Bright and tropical for environmental or coastal causes.',
    badge: 'Gradient',
    colors: {
      bg: '#f0fdfa',
      header: '#0f766e',
      headerText: '#ffffff',
      accent: '#0d9488',
      accentText: '#ffffff',
      card: '#ffffff',
      text: '#0f172a',
      subtext: '#0f766e',
      border: '#b2f5ea',
      heroGradient: 'linear-gradient(135deg, #f97316 0%, #ef4444 42%, #0d9488 100%)',
    },
  },
  {
    id: 'neon_city',
    name: 'Neon City',
    description: 'Electric pink to violet on dark. Bold for music, arts, or youth events.',
    badge: 'Gradient',
    colors: {
      bg: '#09090f',
      header: '#18041a',
      headerText: '#fce7f3',
      accent: '#ec4899',
      accentText: '#ffffff',
      card: '#120519',
      text: '#fdf4ff',
      subtext: '#f0abfc',
      border: '#3b0764',
      heroGradient: 'linear-gradient(135deg, #db2777 0%, #7c3aed 50%, #2563eb 100%)',
    },
  },
  {
    id: 'mountain_mist',
    name: 'Mountain Mist',
    description: 'Slate to stone gradient. Calm and professional for wellness or corporate programs.',
    badge: 'Gradient',
    colors: {
      bg: '#f8fafc',
      header: '#334155',
      headerText: '#f1f5f9',
      accent: '#475569',
      accentText: '#ffffff',
      card: '#ffffff',
      text: '#1e293b',
      subtext: '#64748b',
      border: '#e2e8f0',
      heroGradient: 'linear-gradient(135deg, #1e293b 0%, #334155 50%, #475569 100%)',
    },
  },
];

// ─── Helpers ─────────────────────────────────────────────────────────────────

const DEFAULT_CUSTOM_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{{org_name}} — Volunteer Portal</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: system-ui, sans-serif; background: #f8fafc; color: #1e293b; }

    header {
      background: #2563eb;
      color: white;
      padding: 24px 40px;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    header h1 { font-size: 22px; font-weight: 700; }
    header p { font-size: 13px; opacity: 0.8; margin-top: 2px; }

    .hero {
      background: linear-gradient(135deg, #1d4ed8, #3b82f6);
      color: white;
      padding: 60px 40px;
      text-align: center;
    }
    .hero h2 { font-size: 32px; font-weight: 800; margin-bottom: 12px; }
    .hero p { font-size: 16px; opacity: 0.85; margin-bottom: 28px; }
    .hero button {
      background: white;
      color: #2563eb;
      border: none;
      padding: 12px 28px;
      border-radius: 8px;
      font-size: 15px;
      font-weight: 600;
      cursor: pointer;
    }

    .events { padding: 40px; max-width: 900px; margin: 0 auto; }
    .events h3 { font-size: 20px; font-weight: 700; margin-bottom: 20px; }

    .event-card {
      background: white;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 20px 24px;
      margin-bottom: 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .event-card h4 { font-size: 16px; font-weight: 600; }
    .event-card p { font-size: 13px; color: #64748b; margin-top: 4px; }
    .event-card button {
      background: #2563eb;
      color: white;
      border: none;
      padding: 8px 18px;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
    }

    footer {
      text-align: center;
      padding: 24px;
      font-size: 12px;
      color: #94a3b8;
      border-top: 1px solid #e2e8f0;
      margin-top: 40px;
    }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>{{org_name}}</h1>
      <p>Volunteer Portal</p>
    </div>
    <div style="font-size:13px; opacity:0.85;">{{event_count}} open opportunities</div>
  </header>

  <section class="hero">
    <h2>{{hero_heading}}</h2>
    <p>{{hero_subtext}}</p>
    <button>Browse Opportunities</button>
  </section>

  <section class="events">
    <h3>Upcoming Events</h3>

    <div class="event-card">
      <div>
        <h4>Community Clean-up Drive</h4>
        <p>Apr 15, 2026 · Central Park · 25 spots left</p>
      </div>
      <button>Sign Up</button>
    </div>

    <div class="event-card">
      <div>
        <h4>Youth Mentorship Saturday</h4>
        <p>Apr 20, 2026 · Downtown Community Center · 6 spots left</p>
      </div>
      <button>Sign Up</button>
    </div>

    <div class="event-card">
      <div>
        <h4>Food Bank Distribution Day</h4>
        <p>Apr 25, 2026 · Regional Food Bank · 40 spots</p>
      </div>
      <button>Sign Up</button>
    </div>
  </section>

  <footer>Powered by VolunteerFlow &mdash; {{org_name}}</footer>
</body>
</html>`;

// Build preview HTML from a theme
function buildThemeHTML(theme: Theme, orgName: string, opts?: { welcomeMessage?: string; showVolunteerCount?: boolean }): string {
  const c = theme.colors;
  const heading = opts?.welcomeMessage?.trim() || 'Make a Difference Today';
  const showCount = opts?.showVolunteerCount !== false;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${orgName} — Volunteer Portal</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: system-ui, sans-serif; background: ${c.bg}; color: ${c.text}; }
    header { background: ${c.header}; color: ${c.headerText}; padding: 20px 36px; display: flex; align-items: center; justify-content: space-between; }
    header h1 { font-size: 20px; font-weight: 700; }
    header p { font-size: 12px; opacity: 0.75; margin-top: 2px; }
    .hero { background: ${c.heroGradient ?? c.header}; color: ${c.headerText}; padding: 52px 36px; text-align: center; }
    .hero h2 { font-size: 28px; font-weight: 800; margin-bottom: 10px; }
    .hero p { font-size: 15px; opacity: 0.8; margin-bottom: 24px; }
    .hero button { background: ${c.card}; color: ${c.accent}; border: none; padding: 11px 26px; border-radius: 8px; font-size: 14px; font-weight: 700; cursor: pointer; }
    .events { padding: 36px; max-width: 860px; margin: 0 auto; }
    .events h3 { font-size: 18px; font-weight: 700; margin-bottom: 16px; color: ${c.text}; }
    .event-card { background: ${c.card}; border: 1px solid ${c.border}; border-radius: 12px; padding: 18px 22px; margin-bottom: 14px; display: flex; align-items: center; justify-content: space-between; }
    .event-card h4 { font-size: 15px; font-weight: 600; color: ${c.text}; }
    .event-card p { font-size: 12px; color: ${c.subtext}; margin-top: 3px; }
    .event-card button { background: ${c.accent}; color: ${c.accentText}; border: none; padding: 8px 16px; border-radius: 8px; font-size: 12px; font-weight: 600; cursor: pointer; white-space: nowrap; }
    footer { text-align: center; padding: 20px; font-size: 11px; color: ${c.subtext}; border-top: 1px solid ${c.border}; margin-top: 36px; }
  </style>
</head>
<body>
  <header>
    <div><h1>${orgName}</h1><p>Volunteer Portal</p></div>
    ${showCount ? '<div style="font-size:12px;opacity:0.75;">3 open opportunities</div>' : ''}
  </header>
  <section class="hero">
    <h2>${heading}</h2>
    <p>Browse open volunteer opportunities and sign up in minutes.</p>
    <button>Browse Opportunities</button>
  </section>
  <section class="events">
    <h3>Upcoming Events</h3>
    <div class="event-card">
      <div><h4>Community Clean-up Drive</h4><p>Apr 15, 2026 &nbsp;·&nbsp; Central Park &nbsp;·&nbsp; 25 spots left</p></div>
      <button>Sign Up</button>
    </div>
    <div class="event-card">
      <div><h4>Youth Mentorship Saturday</h4><p>Apr 20, 2026 &nbsp;·&nbsp; Downtown Community Center &nbsp;·&nbsp; 6 spots left</p></div>
      <button>Sign Up</button>
    </div>
    <div class="event-card">
      <div><h4>Food Bank Distribution Day</h4><p>Apr 25, 2026 &nbsp;·&nbsp; Regional Food Bank &nbsp;·&nbsp; 40 spots</p></div>
      <button>Sign Up</button>
    </div>
  </section>
  <footer>Powered by VolunteerFlow &mdash; ${orgName}</footer>
</body>
</html>`;
}

// ─── Theme Mini-Preview Card ──────────────────────────────────────────────────

function ThemeMiniPreview({ theme }: { theme: Theme }) {
  const c = theme.colors;
  return (
    <div
      className="w-full rounded-lg overflow-hidden border-2"
      style={{ borderColor: c.border, background: c.bg }}
    >
      {/* Header bar */}
      <div style={{ background: c.header, padding: '8px 10px' }} className="flex items-center justify-between">
        <div>
          <div style={{ color: c.headerText, fontSize: 9, fontWeight: 700 }}>Green Future</div>
          <div style={{ color: c.headerText, fontSize: 7, opacity: 0.7 }}>Volunteer Portal</div>
        </div>
        <div style={{ color: c.headerText, fontSize: 7, opacity: 0.7 }}>3 events</div>
      </div>
      {/* Hero strip */}
      <div style={{ background: c.heroGradient ?? c.header, padding: '10px', textAlign: 'center', borderBottom: `1px solid ${c.border}` }}>
        <div style={{ color: c.headerText, fontSize: 8, fontWeight: 700, marginBottom: 4 }}>Make a Difference Today</div>
        <div style={{ display: 'inline-block', background: c.card, color: c.accent, fontSize: 7, fontWeight: 600, padding: '3px 8px', borderRadius: 4 }}>
          Browse
        </div>
      </div>
      {/* Event cards */}
      <div style={{ padding: '8px' }} className="space-y-1.5">
        {['Community Clean-up', 'Youth Mentorship', 'Food Bank Day'].map((name) => (
          <div
            key={name}
            style={{ background: c.card, border: `1px solid ${c.border}`, borderRadius: 5, padding: '5px 7px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
          >
            <div style={{ color: c.text, fontSize: 7, fontWeight: 600 }}>{name}</div>
            <div style={{ background: c.accent, color: c.accentText, fontSize: 6, padding: '2px 5px', borderRadius: 3 }}>Sign Up</div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Live Preview iframe ──────────────────────────────────────────────────────

function LivePreview({ html, src, themeColors, fullscreen, onFullscreen }: { html?: string; src?: string; themeColors?: object; fullscreen: boolean; onFullscreen: () => void }) {
  const iframeRef = useRef<HTMLIFrameElement>(null);

  // src mode: send theme colors to the iframe via postMessage (instant, no reload)
  const sendTheme = useCallback(() => {
    if (!src || !themeColors) return;
    iframeRef.current?.contentWindow?.postMessage(
      { type: 'PREVIEW_THEME', colors: themeColors },
      window.location.origin
    );
  }, [src, themeColors]);

  // Re-send whenever theme changes (iframe already loaded)
  useEffect(() => { sendTheme(); }, [sendTheme]);

  return (
    <div className={`flex flex-col ${fullscreen ? 'fixed inset-0 z-50 bg-white' : 'h-full'}`}>
      <div className="flex items-center justify-between px-4 py-2 bg-neutral-100 dark:bg-neutral-700 border-b border-neutral-200 dark:border-neutral-600">
        <div className="flex items-center gap-1.5">
          <div className="w-3 h-3 rounded-full bg-danger-400" />
          <div className="w-3 h-3 rounded-full bg-warning-400" />
          <div className="w-3 h-3 rounded-full bg-success-400" />
        </div>
        <span className="text-xs text-neutral-400 font-mono">yourportal.volunteerflow.us</span>
        <button
          onClick={onFullscreen}
          className="p-1 rounded text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 transition-colors"
          title={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
        >
          {fullscreen ? <X className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>
      </div>
      {src ? (
        <iframe
          ref={iframeRef}
          src={src}
          onLoad={sendTheme}
          className="flex-1 w-full border-0"
          title="Portal Preview"
        />
      ) : (
        // html mode: use srcDoc — no need for allow-same-origin, avoids SecurityError
        <iframe
          srcDoc={html ?? ''}
          className="flex-1 w-full border-0"
          title="Portal Preview"
          sandbox="allow-scripts allow-forms"
        />
      )}
    </div>
  );
}

// ─── Variables Reference ──────────────────────────────────────────────────────

const TEMPLATE_VARS = [
  { token: '{{org_name}}', description: 'Your organization name' },
  { token: '{{hero_heading}}', description: 'Portal hero headline' },
  { token: '{{hero_subtext}}', description: 'Hero subheading / tagline' },
  { token: '{{event_count}}', description: 'Number of open events' },
  { token: '{{portal_url}}', description: 'Public portal URL' },
];

// ─── Main Page ────────────────────────────────────────────────────────────────

type PortalSettings = {
  selectedThemeId: string;
  customHtml: string;
  useCustom: boolean;
  showVolunteerCount: boolean;
  welcomeMessage: string;
  portalName: string;
};

type KioskMode = 'both' | 'checkin' | 'checkout';

type KioskSettings = {
  themeId: string;
  heading: string;
  subtext: string;
  mode: KioskMode;
  timeoutSeconds: number;
};

type SquareStatus = {
  connected: boolean;
  merchantId: string | null;
  locationName: string | null;
  terminalDeviceId: string | null;
  signupMode: 'apply' | 'qr';
};

type KioskProduct = {
  id: string;
  name: string;
  description: string;
  priceCents: number;
  enabled: boolean;
  sortOrder: number;
};

type ProductForm = {
  name: string;
  description: string;
  priceCents: string; // string for input, parsed on save
  enabled: boolean;
};

const EMPTY_PRODUCT_FORM: ProductForm = { name: '', description: '', priceCents: '', enabled: true };

const DEFAULT_SETTINGS: PortalSettings = {
  selectedThemeId: 'default',
  customHtml: DEFAULT_CUSTOM_HTML,
  useCustom: false,
  showVolunteerCount: true,
  welcomeMessage: '',
  portalName: '',
};

const DEFAULT_KIOSK: KioskSettings = {
  themeId: 'default',
  heading: 'Welcome!',
  subtext: 'Touch to sign in for your shift.',
  mode: 'both',
  timeoutSeconds: 30,
};

const COLOR_PRESETS = [
  { id: 'sky_blue',      label: 'Sky Blue',      themeId: 'default',  swatch: '#2563eb' },
  { id: 'forest_green',  label: 'Forest Green',  themeId: 'forest',   swatch: '#65a30d' },
  { id: 'slate',         label: 'Slate',          themeId: 'charcoal', swatch: '#475569' },
  { id: 'midnight_dark', label: 'Midnight Dark',  themeId: 'dark_pro', swatch: '#1e1b4b' },
];

function SquareTerminalPairing({ deviceId, onChange }: {
  deviceId: string | null;
  onChange: (deviceId: string | null) => void;
}) {
  const [code, setCode] = useState<string | null>(null);
  const [codeId, setCodeId] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [polling, setPolling] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => { if (pollRef.current) clearInterval(pollRef.current); }, []);

  const generate = async () => {
    setGenerating(true);
    try {
      const r = await api.post<{ codeId: string; code: string }>(
        '/portal/square/device-code', {}
      );
      setCode(r.code);
      setCodeId(r.codeId);
      setPolling(true);
      pollRef.current = setInterval(async () => {
        try {
          const p = await api.get<{ status: string; deviceId: string | null }>(
            `/portal/square/device-code/${encodeURIComponent(r.codeId)}`
          );
          if (p.status === 'PAIRED' && p.deviceId) {
            if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
            setPolling(false);
            await api.put('/portal/square/terminal-device', { deviceId: p.deviceId });
            onChange(p.deviceId);
            setCode(null);
            setCodeId(null);
            toast.success('Card reader paired!');
          } else if (p.status === 'EXPIRED') {
            if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
            setPolling(false);
            setCode(null);
            setCodeId(null);
            toast.error('Pairing code expired. Generate a new one.');
          }
        } catch { /* keep polling */ }
      }, 3000);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to create pairing code');
    } finally {
      setGenerating(false);
    }
  };

  const unpair = async () => {
    try {
      await api.put('/portal/square/terminal-device', { deviceId: null });
      onChange(null);
      toast.success('Card reader unpaired.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to unpair');
    }
  };

  return (
    <div className="rounded-xl border border-neutral-200 dark:border-neutral-700 p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">Card Reader (Square Terminal)</p>
          <p className="text-xs text-neutral-400 mt-0.5">Pair a Square Terminal or Square Register so customers can tap, swipe, or insert cards at the kiosk.</p>
        </div>
        {deviceId && (
          <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1.5 shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Paired
          </span>
        )}
      </div>

      {deviceId ? (
        <div className="flex items-center justify-between gap-3">
          <code className="text-xs font-mono text-neutral-500 dark:text-neutral-400 truncate">{deviceId}</code>
          <button onClick={unpair} className="text-xs font-medium text-red-600 dark:text-red-400 hover:underline shrink-0">Unpair</button>
        </div>
      ) : code ? (
        <div className="space-y-2">
          <p className="text-xs text-neutral-500">On your Square Terminal: <strong>Settings → Sign in with device code</strong>. Enter this code:</p>
          <div className="text-center py-4 bg-neutral-50 dark:bg-neutral-800 rounded-lg">
            <div className="text-4xl font-mono font-bold tracking-[0.4em] text-neutral-900 dark:text-neutral-100">{code}</div>
          </div>
          <p className="text-xs text-neutral-400 text-center">{polling ? 'Waiting for the reader to come online…' : 'Code generated.'}</p>
        </div>
      ) : (
        <button
          onClick={generate}
          disabled={generating}
          className="w-full px-4 py-2.5 bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 rounded-lg text-sm font-semibold hover:opacity-90 disabled:opacity-60"
        >
          {generating ? 'Generating code…' : 'Pair a Card Reader'}
        </button>
      )}
    </div>
  );
}

export default function PortalDesignerPage() {
  const [activeTab, setActiveTab] = useState<PortalTab>('themes');
  const [settings, setSettings] = useState<PortalSettings>(DEFAULT_SETTINGS);
  const [kiosk, setKiosk] = useState<KioskSettings>(DEFAULT_KIOSK);
  const [kioskSaving, setKioskSaving] = useState(false);
  const [squareStatus, setSquareStatus] = useState<SquareStatus>({ connected: false, merchantId: null, locationName: null, terminalDeviceId: null, signupMode: 'apply' });
  const [products, setProducts] = useState<KioskProduct[]>([]);
  const [productForm, setProductForm] = useState<ProductForm>(EMPTY_PRODUCT_FORM);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [productFormOpen, setProductFormOpen] = useState(false);
  const [salesLoading, setSalesLoading] = useState(false);
  const loadedRef = useRef(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [themes, setThemes] = useState<Theme[]>(THEMES);

  // Announcements state
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [annLoading, setAnnLoading] = useState(false);
  const [annLoaded, setAnnLoaded] = useState(false);
  const [annForm, setAnnForm] = useState<{ title: string; body: string; pinned: boolean; expiresAt: string } | null>(null);
  const [annEditId, setAnnEditId] = useState<string | null>(null);
  const [annSaving, setAnnSaving] = useState(false);

  // Read org name from the stored user object (set at login)
  const orgName = (() => {
    if (typeof window === 'undefined') return '';
    try {
      const u = JSON.parse(sessionStorage.getItem('vf_user') || '{}');
      return u.orgName || u.name || 'My Organisation';
    } catch { return 'My Organisation'; }
  })();

  // Load platform theme catalog from system_settings
  useEffect(() => {
    const base = apiBase;
    fetch(`${base}/portal/themes`)
      .then(r => r.ok ? r.json() : null)
      .then((data: unknown) => {
        if (Array.isArray(data) && data.length > 0 && (data[0] as Theme).colors) {
          setThemes(data as Theme[]);
        }
        // else keep THEMES fallback
      })
      .catch(() => { /* keep THEMES fallback */ });
  }, []);

  // Load portal settings once on mount
  const loadSettings = useCallback(async () => {
    if (loadedRef.current) return;
    loadedRef.current = true;
    try {
      const data = await api.get<{ themeId: string; customHtml: string; useCustom: boolean; showVolunteerCount: boolean; welcomeMessage: string; portalName: string }>(
        `/portal/settings/volunteer`
      );
      setSettings({
        selectedThemeId:    data.themeId || DEFAULT_SETTINGS.selectedThemeId,
        customHtml:         data.customHtml || DEFAULT_CUSTOM_HTML,
        useCustom:          data.useCustom,
        showVolunteerCount: data.showVolunteerCount !== false,
        welcomeMessage:     data.welcomeMessage || '',
        portalName:         data.portalName || '',
      });
    } catch {
      // keep defaults on error
    }
  }, []);

  useEffect(() => { loadSettings(); }, [loadSettings]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('tab') === 'sales') {
      setActiveTab('sales');
      if (params.get('connected') === '1') toast.success('Square connected successfully!');
      if (params.get('error') === 'square_oauth_failed') toast.error('Failed to connect Square. Please try again.');
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  // Load sales data when tab opened
  useEffect(() => {
    if (activeTab !== 'sales') return;
    setSalesLoading(true);
    Promise.all([
      api.get<SquareStatus>('/portal/square/status'),
      api.get<KioskProduct[]>('/portal/products'),
    ])
      .then(([status, prods]) => {
        setSquareStatus(status as unknown as SquareStatus);
        setProducts(prods as unknown as KioskProduct[]);
      })
      .catch(() => toast.error('Failed to load sales settings'))
      .finally(() => setSalesLoading(false));
  }, [activeTab]);

  // Load announcements when tab first opened
  useEffect(() => {
    if (activeTab !== 'announcements' || annLoaded) return;
    setAnnLoading(true);
    api.get<Announcement[]>('/announcements')
      .then(data => { setAnnouncements(Array.isArray(data) ? data : []); setAnnLoaded(true); })
      .catch(() => {})
      .finally(() => setAnnLoading(false));
  }, [activeTab, annLoaded]);

  async function handleAnnSave() {
    if (!annForm || !annForm.title.trim()) return;
    setAnnSaving(true);
    try {
      if (annEditId) {
        const updated = await api.put<Announcement>(`/announcements/${annEditId}`, annForm);
        setAnnouncements(prev => prev.map(a => a.id === annEditId ? updated : a));
      } else {
        const created = await api.post<Announcement>('/announcements', annForm);
        setAnnouncements(prev => [created, ...prev]);
      }
      setAnnForm(null);
      setAnnEditId(null);
    } catch {
      toast.error('Failed to save announcement');
    } finally {
      setAnnSaving(false);
    }
  }

  async function handleAnnDelete(id: string) {
    if (!confirm('Delete this announcement?')) return;
    try {
      await api.delete(`/announcements/${id}`);
      setAnnouncements(prev => prev.filter(a => a.id !== id));
    } catch {
      toast.error('Failed to delete');
    }
  }

  async function handleAnnTogglePin(ann: Announcement) {
    try {
      const updated = await api.put<Announcement>(`/announcements/${ann.id}`, { ...ann, pinned: !ann.pinned });
      setAnnouncements(prev => prev.map(a => a.id === ann.id ? updated : a));
    } catch {
      toast.error('Failed to update');
    }
  }

  const selectedThemeId    = settings.selectedThemeId;
  const customHtml         = settings.customHtml;
  const useCustom          = settings.useCustom;
  const showVolunteerCount = settings.showVolunteerCount;
  const welcomeMessage     = settings.welcomeMessage;
  const portalName         = settings.portalName;

  function updateSettings(patch: Partial<PortalSettings>) {
    setSettings(prev => ({ ...prev, ...patch }));
  }
  const setSelectedThemeId    = (id: string) => updateSettings({ selectedThemeId: id });
  const setCustomHtml         = (html: string) => updateSettings({ customHtml: html });
  const setUseCustom          = (v: boolean | ((p: boolean) => boolean)) =>
    updateSettings({ useCustom: typeof v === 'function' ? v(settings.useCustom) : v });
  const setShowVolunteerCount = (v: boolean) => updateSettings({ showVolunteerCount: v });
  const setWelcomeMessage     = (v: string)  => updateSettings({ welcomeMessage: v });
  const setPortalName         = (v: string)  => updateSettings({ portalName: v });

  const selectedTheme = themes.find(t => t.id === selectedThemeId) ?? themes[0] ?? THEMES[0];

  const DEFAULT_HERO_HEADING = 'Make a Difference Today';
  const DEFAULT_HERO_SUBTEXT = 'Browse open volunteer opportunities and sign up in minutes.';

  const previewHtml = useCustom
    ? customHtml
        .replace(/\{\{org_name\}\}/g, portalName || orgName)
        .replace(/\{\{hero_heading\}\}/g, welcomeMessage.trim() || DEFAULT_HERO_HEADING)
        .replace(/\{\{hero_subtext\}\}/g, DEFAULT_HERO_SUBTEXT)
        .replace(/\{\{event_count\}\}/g, '3')
        .replace(/\{\{portal_url\}\}/g, `${typeof window !== 'undefined' ? window.location.origin : ''}/volunteerportal`)
    : buildThemeHTML(selectedTheme, portalName || orgName, { welcomeMessage, showVolunteerCount });

  async function handleSave() {
    setSaving(true);
    try {
      await api.put(`/portal/settings/volunteer`, {
        themeId: selectedThemeId,
        customHtml,
        useCustom,
        showVolunteerCount,
        welcomeMessage,
        portalName,
      });
      toast.success(useCustom ? 'Custom design published!' : `"${selectedTheme.name}" theme published`);
    } catch {
      toast.error('Failed to save portal settings');
    } finally {
      setSaving(false);
    }
  }

  async function handleKioskSave() {
    setKioskSaving(true);
    try {
      await api.put(`/portal/settings/kiosk`, kiosk);
      toast.success('Kiosk settings saved');
    } catch {
      toast.error('Failed to save kiosk settings');
    } finally {
      setKioskSaving(false);
    }
  }

  async function handleProductSave() {
    const name = productForm.name.trim();
    const priceCents = Math.round(parseFloat(productForm.priceCents) * 100);
    if (!name) return toast.error('Product name is required');
    if (isNaN(priceCents) || priceCents < 0) return toast.error('Invalid price');

    try {
      if (editingProductId) {
        const updated = await api.put<KioskProduct>(`/portal/products/${editingProductId}`, {
          name, description: productForm.description, priceCents, enabled: productForm.enabled,
        });
        setProducts(ps => ps.map(p => p.id === editingProductId ? updated as unknown as KioskProduct : p));
        toast.success('Product updated');
      } else {
        const created = await api.post<KioskProduct>('/portal/products', {
          name, description: productForm.description, priceCents, enabled: productForm.enabled,
        });
        setProducts(ps => [...ps, created as unknown as KioskProduct]);
        toast.success('Product added');
      }
      setProductFormOpen(false);
      setProductForm(EMPTY_PRODUCT_FORM);
      setEditingProductId(null);
    } catch {
      toast.error('Failed to save product');
    }
  }

  async function handleProductDelete(id: string) {
    try {
      await api.delete(`/portal/products/${id}`);
      setProducts(ps => ps.filter(p => p.id !== id));
      toast.success('Product removed');
    } catch {
      toast.error('Failed to delete product');
    }
  }

  async function handleSignupModeChange(mode: 'apply' | 'qr') {
    try {
      await api.put('/portal/square/signup-mode', { signupMode: mode });
      setSquareStatus(s => ({ ...s, signupMode: mode }));
      toast.success('Sign-up mode saved');
    } catch {
      toast.error('Failed to save sign-up mode');
    }
  }

  async function handleProductReorder(id: string, direction: 'up' | 'down') {
    const idx = products.findIndex(p => p.id === id);
    if (idx === -1) return;
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= products.length) return;
    const reordered = [...products];
    const aSort = reordered[idx].sortOrder;
    const bSort = reordered[swapIdx].sortOrder;
    // Swap sort orders (use index-based if equal)
    const newASort = aSort !== bSort ? bSort : direction === 'up' ? idx - 1 : idx + 1;
    const newBSort = aSort !== bSort ? aSort : direction === 'up' ? idx : idx - 2;
    try {
      await Promise.all([
        api.put(`/portal/products/${reordered[idx].id}`, { ...reordered[idx], sortOrder: newASort }),
        api.put(`/portal/products/${reordered[swapIdx].id}`, { ...reordered[swapIdx], sortOrder: newBSort }),
      ]);
      reordered[idx] = { ...reordered[idx], sortOrder: newASort };
      reordered[swapIdx] = { ...reordered[swapIdx], sortOrder: newBSort };
      const sorted = [...reordered].sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
      setProducts(sorted);
    } catch {
      toast.error('Failed to reorder products');
    }
  }

  async function handleSquareDisconnect() {
    try {
      await api.delete('/portal/square/disconnect');
      setSquareStatus({ connected: false, merchantId: null, locationName: null, terminalDeviceId: null, signupMode: squareStatus.signupMode });
      toast.success('Square disconnected');
    } catch {
      toast.error('Failed to disconnect Square');
    }
  }

  function handleCopyHtml() {
    navigator.clipboard.writeText(customHtml).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  function insertVar(token: string) {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const before = customHtml.slice(0, start);
    const after = customHtml.slice(end);
    const next = before + token + after;
    setCustomHtml(next);
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    }, 0);
  }

  const TABS: { id: PortalTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'themes',        label: 'Themes',        icon: Palette },
    { id: 'settings',      label: 'Settings',      icon: SlidersHorizontal },
    { id: 'custom',        label: 'Custom HTML',   icon: Code2 },
    { id: 'preview',       label: 'Preview',       icon: Eye },
    { id: 'announcements', label: 'Announcements', icon: Megaphone },
    { id: 'kiosk',         label: 'Kiosk Portal',  icon: Monitor },
    { id: 'sales',         label: 'Sales',          icon: ShoppingCart },
  ];

  return (
    <Layout>
      <Head><title>Portal Designer — VolunteerFlow</title></Head>
      <div className="p-6 space-y-5 max-w-7xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Globe className="w-6 h-6 text-primary-600" />
              <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">Portal Designer</h1>
            </div>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              Customize your public portal — one portal, your branding, your group name.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <a
              href="/volunteerportal"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 text-sm text-primary-600 dark:text-primary-400 hover:underline"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Open live portal
            </a>
            <Button onClick={handleSave} disabled={saving}>
              {saving
                ? <><div className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin mr-2" />Publishing…</>
                : <><Save className="w-4 h-4 mr-2" />Publish Changes</>
              }
            </Button>
          </div>
        </div>

        {/* Active mode badge */}
        <div className="flex items-center gap-2 text-sm">
          <span className="text-neutral-500 dark:text-neutral-400">Active design:</span>
          {useCustom ? (
            <span className="flex items-center gap-1 px-2.5 py-0.5 bg-violet-100 dark:bg-violet-900/30 text-violet-700 dark:text-violet-300 rounded-full text-xs font-semibold">
              <Code2 className="w-3 h-3" /> Custom HTML
            </span>
          ) : (
            <span className="flex items-center gap-1 px-2.5 py-0.5 bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300 rounded-full text-xs font-semibold">
              <Palette className="w-3 h-3" /> {selectedTheme.name} theme
            </span>
          )}
        </div>

        {/* Tab bar */}
        <div className="flex gap-1 bg-neutral-100 dark:bg-neutral-800 rounded-xl p-1 w-fit">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={`flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-medium transition-colors ${
                activeTab === id
                  ? 'bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 shadow-sm'
                  : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200'
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </div>

        {/* ── THEMES TAB ───────────────────────────────────────────────────── */}
        {activeTab === 'themes' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Theme grid */}
            <div className="lg:col-span-2 grid grid-cols-2 sm:grid-cols-3 gap-4">
              {themes.map(theme => {
                const isSelected = selectedThemeId === theme.id && !useCustom;
                const plan = (theme as Theme & { plan?: string }).plan;
                const planLocked = plan && plan !== 'all';
                return (
                  <button
                    key={theme.id}
                    onClick={() => { setSelectedThemeId(theme.id); setUseCustom(false); }}
                    className={`relative text-left rounded-xl border-2 p-3 transition-all ${
                      isSelected
                        ? 'border-primary-500 ring-2 ring-primary-200 dark:ring-primary-900'
                        : 'border-neutral-200 dark:border-neutral-700 hover:border-neutral-300 dark:hover:border-neutral-600'
                    }`}
                  >
                    {/* Selected checkmark */}
                    {isSelected && (
                      <div className="absolute top-2 right-2 w-5 h-5 bg-primary-500 rounded-full flex items-center justify-center z-10">
                        <Check className="w-3 h-3 text-white" />
                      </div>
                    )}
                    {/* Badge */}
                    {theme.badge && !planLocked && (
                      <div className="absolute top-2 left-2 px-1.5 py-0.5 bg-neutral-800 text-white text-[10px] font-semibold rounded z-10">
                        {theme.badge}
                      </div>
                    )}
                    {/* Plan lock badge */}
                    {planLocked && (
                      <div className="absolute top-2 left-2 px-1.5 py-0.5 bg-violet-600 text-white text-[10px] font-semibold rounded z-10 capitalize">
                        {plan}+
                      </div>
                    )}
                    <ThemeMiniPreview theme={theme} />
                    <div className="mt-2.5">
                      <p className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">{theme.name}</p>
                      <p className="text-xs text-neutral-400 dark:text-neutral-500 mt-0.5 line-clamp-2">{theme.description}</p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Live preview panel */}
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Live Preview</p>
                <button
                  onClick={() => setActiveTab('preview')}
                  className="text-xs text-primary-600 dark:text-primary-400 flex items-center gap-1 hover:underline"
                >
                  Full preview <ChevronRight className="w-3 h-3" />
                </button>
              </div>
              <div className="rounded-xl overflow-hidden border border-neutral-200 dark:border-neutral-700 h-[480px] bg-white dark:bg-neutral-800">
                <LivePreview
                  src="/volunteerportal"
                  themeColors={selectedTheme.colors}
                  fullscreen={false}
                  onFullscreen={() => { setActiveTab('preview'); }}
                />
              </div>
            </div>
          </div>
        )}

        {/* ── CUSTOM HTML TAB ──────────────────────────────────────────────── */}
        {activeTab === 'custom' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Editor */}
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">HTML Editor</p>
                  <p className="text-xs text-neutral-400 mt-0.5">Write full HTML + CSS. Use template variables below to inject live data.</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleCopyHtml}
                    className="flex items-center gap-1.5 text-xs text-neutral-500 hover:text-neutral-700 dark:text-neutral-400 dark:hover:text-neutral-200 px-2 py-1.5 rounded border border-neutral-200 dark:border-neutral-600 transition-colors"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-success-500" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copied!' : 'Copy'}
                  </button>
                  <button
                    onClick={() => setCustomHtml(DEFAULT_CUSTOM_HTML)}
                    className="flex items-center gap-1.5 text-xs text-neutral-500 hover:text-neutral-700 dark:text-neutral-400 dark:hover:text-neutral-200 px-2 py-1.5 rounded border border-neutral-200 dark:border-neutral-600 transition-colors"
                    title="Reset to default template"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Reset
                  </button>
                </div>
              </div>

              <textarea
                ref={textareaRef}
                value={customHtml}
                onChange={e => setCustomHtml(e.target.value)}
                spellCheck={false}
                className="flex-1 font-mono text-xs bg-neutral-900 text-green-300 border border-neutral-700 rounded-xl p-4 resize-none focus:outline-none focus:ring-2 focus:ring-primary-500 leading-relaxed"
                style={{ minHeight: 460, tabSize: 2 }}
              />

              {/* Template vars */}
              <Card className="p-4">
                <p className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-3 flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 text-primary-500" />
                  Template variables — click to insert at cursor
                </p>
                <div className="flex flex-wrap gap-2">
                  {TEMPLATE_VARS.map(v => (
                    <button
                      key={v.token}
                      onClick={() => insertVar(v.token)}
                      title={v.description}
                      className="flex items-center gap-1 px-2 py-1 bg-neutral-100 dark:bg-neutral-700 hover:bg-primary-50 dark:hover:bg-primary-900/20 hover:text-primary-700 dark:hover:text-primary-300 rounded text-xs font-mono text-neutral-600 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-600 transition-colors"
                    >
                      {v.token}
                    </button>
                  ))}
                </div>
              </Card>

              {/* Use custom toggle */}
              <div className="flex items-center justify-between p-4 bg-violet-50 dark:bg-violet-900/20 border border-violet-200 dark:border-violet-800 rounded-xl">
                <div>
                  <p className="text-sm font-semibold text-violet-800 dark:text-violet-200">Use this custom design</p>
                  <p className="text-xs text-violet-600 dark:text-violet-400 mt-0.5">Overrides the theme selection for your live portal</p>
                </div>
                <button
                  onClick={() => setUseCustom(v => !v)}
                  className={`relative w-11 h-6 rounded-full transition-colors flex-shrink-0 ${
                    useCustom ? 'bg-violet-600' : 'bg-neutral-300 dark:bg-neutral-600'
                  }`}
                >
                  <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${useCustom ? 'translate-x-5' : ''}`} />
                </button>
              </div>
            </div>

            {/* Live preview of custom HTML */}
            <div className="flex flex-col gap-3">
              <p className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Live Preview</p>
              <div className="rounded-xl overflow-hidden border border-neutral-200 dark:border-neutral-700 flex-1" style={{ minHeight: 560 }}>
                <LivePreview
                  html={customHtml
                    .replace(/\{\{org_name\}\}/g, orgName)
                    .replace(/\{\{hero_heading\}\}/g, 'Make a Difference Today')
                    .replace(/\{\{hero_subtext\}\}/g, 'Browse open volunteer opportunities and sign up in minutes.')
                    .replace(/\{\{event_count\}\}/g, '3')
                    .replace(/\{\{portal_url\}\}/g, 'yourportal.volunteerflow.us')}
                  fullscreen={false}
                  onFullscreen={() => setFullscreen(true)}
                />
              </div>
            </div>
          </div>
        )}

        {/* ── PREVIEW TAB ──────────────────────────────────────────────────── */}
        {activeTab === 'preview' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <p className="text-sm text-neutral-600 dark:text-neutral-400">
                  Previewing:{' '}
                  <span className="font-semibold text-neutral-800 dark:text-neutral-200">
                    {useCustom ? 'Custom HTML design' : `${selectedTheme.name} theme`}
                  </span>
                </p>
              </div>
              <button
                onClick={() => setFullscreen(true)}
                className="flex items-center gap-1.5 text-sm text-primary-600 dark:text-primary-400 hover:underline"
              >
                <Maximize2 className="w-4 h-4" /> Fullscreen
              </button>
            </div>
            <div className="rounded-xl overflow-hidden border border-neutral-200 dark:border-neutral-700" style={{ height: 640 }}>
              <LivePreview
                {...(useCustom ? { html: previewHtml } : { src: '/volunteerportal', themeColors: selectedTheme.colors })}
                fullscreen={false}
                onFullscreen={() => setFullscreen(true)}
              />
            </div>
          </div>
        )}

        {/* ── SETTINGS TAB ─────────────────────────────────────────────────── */}
        {activeTab === 'settings' && (
          <div className="max-w-2xl space-y-6">

            {/* Portal name */}
            <Card className="p-5">
              <label className="block text-sm font-semibold text-neutral-800 dark:text-neutral-200 mb-1">
                Portal name
              </label>
              <p className="text-xs text-neutral-400 mb-3">
                The name shown at the top of the portal — e.g. "Volunteer Hub", "Member Center", "Staff Portal". Leave blank to show your organization name.
              </p>
              <input
                type="text"
                value={portalName}
                onChange={e => setPortalName(e.target.value)}
                placeholder={orgName || 'e.g. Volunteer Hub'}
                className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500"
              />
              {portalName.trim() && (
                <p className="text-xs text-neutral-400 mt-2">
                  Shown as: <span className="font-medium text-neutral-700 dark:text-neutral-300">"{portalName.trim()}"</span>
                </p>
              )}
            </Card>

            {/* Color theme presets */}
            <Card className="p-5">
              <p className="text-sm font-semibold text-neutral-800 dark:text-neutral-200 mb-1">Color Theme</p>
              <p className="text-xs text-neutral-400 mb-4">Choose a preset color scheme for your portal. You can also pick any theme from the Themes tab.</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {COLOR_PRESETS.map(preset => {
                  const isActive = selectedThemeId === preset.themeId && !useCustom;
                  return (
                    <button
                      key={preset.id}
                      onClick={() => { setSelectedThemeId(preset.themeId); setUseCustom(false); }}
                      className={`flex flex-col items-center gap-2.5 p-3 rounded-xl border-2 transition-all ${
                        isActive
                          ? 'border-primary-500 ring-2 ring-primary-200 dark:ring-primary-900 bg-primary-50 dark:bg-primary-900/20'
                          : 'border-neutral-200 dark:border-neutral-700 hover:border-neutral-300 dark:hover:border-neutral-600'
                      }`}
                    >
                      <span
                        className="w-8 h-8 rounded-full shadow-inner border border-black/10 flex-shrink-0"
                        style={{ background: preset.swatch }}
                      />
                      <span className="text-xs font-medium text-neutral-700 dark:text-neutral-300 text-center leading-tight">{preset.label}</span>
                      {isActive && <Check className="w-3.5 h-3.5 text-primary-500" />}
                    </button>
                  );
                })}
              </div>
            </Card>

            {/* Volunteer count visibility */}
            <Card className="p-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">Show volunteer count</p>
                  <p className="text-xs text-neutral-400 mt-0.5">Display the number of open opportunities in the portal hero section.</p>
                </div>
                <button
                  onClick={() => setShowVolunteerCount(!showVolunteerCount)}
                  className={`relative w-11 h-6 rounded-full transition-colors flex-shrink-0 ${
                    showVolunteerCount ? 'bg-primary-600' : 'bg-neutral-300 dark:bg-neutral-600'
                  }`}
                >
                  <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${showVolunteerCount ? 'translate-x-5' : ''}`} />
                </button>
              </div>
            </Card>

            {/* Custom welcome message */}
            <Card className="p-5">
              <label className="block text-sm font-semibold text-neutral-800 dark:text-neutral-200 mb-1">
                Welcome message
              </label>
              <p className="text-xs text-neutral-400 mb-3">
                Replaces the default heading in the portal hero section. Leave blank to use the default.
              </p>
              <input
                type="text"
                value={welcomeMessage}
                onChange={e => setWelcomeMessage(e.target.value)}
                placeholder={DEFAULT_HERO_HEADING}
                className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500"
              />
              {welcomeMessage.trim() && (
                <p className="text-xs text-neutral-400 mt-2">
                  Preview: <span className="font-medium text-neutral-700 dark:text-neutral-300">"{welcomeMessage.trim()}"</span>
                </p>
              )}
            </Card>
          </div>
        )}

        {/* ── KIOSK TAB ────────────────────────────────────────────────────── */}
        {activeTab === 'kiosk' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Settings column */}
            <div className="space-y-5">
              <Card className="p-5 space-y-4">
                <div>
                  <p className="text-sm font-semibold text-neutral-800 dark:text-neutral-200 mb-0.5">Kiosk Portal</p>
                  <p className="text-xs text-neutral-400">Design the self-service check-in screen displayed on a shared tablet or kiosk device at your events.</p>
                </div>

                {/* Heading */}
                <div>
                  <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">Heading</label>
                  <input
                    type="text"
                    value={kiosk.heading}
                    onChange={e => setKiosk(k => ({ ...k, heading: e.target.value }))}
                    placeholder="Welcome!"
                    className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500"
                  />
                </div>

                {/* Subtext */}
                <div>
                  <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">Subtext</label>
                  <input
                    type="text"
                    value={kiosk.subtext}
                    onChange={e => setKiosk(k => ({ ...k, subtext: e.target.value }))}
                    placeholder="Touch to sign in for your shift."
                    className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500"
                  />
                </div>

                {/* Mode */}
                <div>
                  <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-2">Check-in mode</label>
                  <div className="grid grid-cols-3 gap-2">
                    {([
                      { id: 'both',     label: 'Check in & out', icon: ArrowLeftRight },
                      { id: 'checkin',  label: 'Check in only',  icon: LogIn },
                      { id: 'checkout', label: 'Check out only', icon: LogOut },
                    ] as const).map(({ id, label, icon: Icon }) => (
                      <button
                        key={id}
                        onClick={() => setKiosk(k => ({ ...k, mode: id }))}
                        className={`flex flex-col items-center gap-1.5 p-3 rounded-xl border-2 text-xs font-medium transition-all ${
                          kiosk.mode === id
                            ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20 text-primary-700 dark:text-primary-300'
                            : 'border-neutral-200 dark:border-neutral-700 text-neutral-500 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-neutral-600'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Theme */}
                <div>
                  <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-2">Theme</label>
                  <div className="grid grid-cols-4 gap-2">
                    {COLOR_PRESETS.map(preset => (
                      <button
                        key={preset.id}
                        onClick={() => setKiosk(k => ({ ...k, themeId: preset.themeId }))}
                        className={`flex flex-col items-center gap-1.5 p-2.5 rounded-xl border-2 transition-all ${
                          kiosk.themeId === preset.themeId
                            ? 'border-primary-500 ring-2 ring-primary-200 dark:ring-primary-900'
                            : 'border-neutral-200 dark:border-neutral-700 hover:border-neutral-300 dark:hover:border-neutral-600'
                        }`}
                      >
                        <span className="w-6 h-6 rounded-full border border-black/10" style={{ background: preset.swatch }} />
                        <span className="text-[10px] font-medium text-neutral-600 dark:text-neutral-400 text-center leading-tight">{preset.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Auto-reset timeout */}
                <div>
                  <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
                    Auto-reset after inactivity
                  </label>
                  <div className="flex items-center gap-3">
                    <Clock className="w-4 h-4 text-neutral-400 shrink-0" />
                    <input
                      type="range"
                      min={10}
                      max={120}
                      step={5}
                      value={kiosk.timeoutSeconds}
                      onChange={e => setKiosk(k => ({ ...k, timeoutSeconds: Number(e.target.value) }))}
                      className="flex-1 accent-primary-600"
                    />
                    <span className="text-sm font-semibold text-neutral-700 dark:text-neutral-300 w-16 text-right">
                      {kiosk.timeoutSeconds}s
                    </span>
                  </div>
                  <p className="text-xs text-neutral-400 mt-1">Returns to the welcome screen after {kiosk.timeoutSeconds} seconds with no interaction.</p>
                </div>
              </Card>

              <Button onClick={handleKioskSave} disabled={kioskSaving} className="w-full flex items-center justify-center gap-2">
                {kioskSaving
                  ? <><div className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />Saving…</>
                  : <><Save className="w-4 h-4" />Save Kiosk Settings</>
                }
              </Button>
            </div>

            {/* Preview column */}
            <div className="space-y-3">
              <p className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Preview</p>
              <div
                className="rounded-2xl overflow-hidden border border-neutral-200 dark:border-neutral-700 aspect-[9/16] max-h-[600px] flex flex-col items-center justify-center relative"
                style={{ background: themes.find(t => t.id === kiosk.themeId)?.colors.bg ?? '#f8fafc' }}
              >
                {/* Kiosk mock header */}
                <div
                  className="absolute top-0 left-0 right-0 h-16 flex items-center px-6"
                  style={{ background: themes.find(t => t.id === kiosk.themeId)?.colors.header ?? '#2563eb' }}
                >
                  <span className="text-white font-bold text-lg">{portalName || orgName || 'Your Organization'}</span>
                </div>

                {/* Kiosk welcome content */}
                <div className="flex flex-col items-center gap-4 px-8 text-center mt-10">
                  <div
                    className="w-24 h-24 rounded-full flex items-center justify-center"
                    style={{ background: `${themes.find(t => t.id === kiosk.themeId)?.colors.accent ?? '#2563eb'}20` }}
                  >
                    {kiosk.mode === 'checkin' ? (
                      <LogIn className="w-10 h-10" style={{ color: themes.find(t => t.id === kiosk.themeId)?.colors.accent ?? '#2563eb' }} />
                    ) : kiosk.mode === 'checkout' ? (
                      <LogOut className="w-10 h-10" style={{ color: themes.find(t => t.id === kiosk.themeId)?.colors.accent ?? '#2563eb' }} />
                    ) : (
                      <ArrowLeftRight className="w-10 h-10" style={{ color: themes.find(t => t.id === kiosk.themeId)?.colors.accent ?? '#2563eb' }} />
                    )}
                  </div>
                  <div>
                    <p className="text-2xl font-bold" style={{ color: themes.find(t => t.id === kiosk.themeId)?.colors.text ?? '#1e293b' }}>
                      {kiosk.heading || 'Welcome!'}
                    </p>
                    <p className="text-sm mt-1" style={{ color: themes.find(t => t.id === kiosk.themeId)?.colors.subtext ?? '#64748b' }}>
                      {kiosk.subtext || 'Touch to sign in for your shift.'}
                    </p>
                  </div>
                  <button
                    className="mt-2 px-8 py-3 rounded-xl text-sm font-bold shadow"
                    style={{ background: themes.find(t => t.id === kiosk.themeId)?.colors.accent ?? '#2563eb', color: '#fff' }}
                  >
                    {kiosk.mode === 'checkout' ? 'Check Out' : 'Check In'}
                  </button>
                  {kiosk.mode === 'both' && (
                    <button
                      className="px-8 py-2.5 rounded-xl text-sm font-semibold border"
                      style={{ borderColor: themes.find(t => t.id === kiosk.themeId)?.colors.border ?? '#e2e8f0', color: themes.find(t => t.id === kiosk.themeId)?.colors.text ?? '#1e293b' }}
                    >
                      Check Out
                    </button>
                  )}
                </div>

                {/* Reset timer indicator */}
                <p className="absolute bottom-4 text-xs opacity-40" style={{ color: themes.find(t => t.id === kiosk.themeId)?.colors.subtext ?? '#64748b' }}>
                  Resets after {kiosk.timeoutSeconds}s inactivity
                </p>
              </div>
            </div>
          </div>
        )}

        {/* ── SALES TAB ────────────────────────────────────────────────────── */}
        {activeTab === 'sales' && (
          <div className="space-y-6 max-w-2xl">
            {salesLoading && <p className="text-sm text-neutral-400">Loading…</p>}

            {/* Square Connect */}
            <Card className="p-5 space-y-4">
              <div>
                <p className="text-sm font-semibold text-neutral-800 dark:text-neutral-200 mb-0.5">Square Integration</p>
                <p className="text-xs text-neutral-400">Connect your Square account to accept card payments at events.</p>
              </div>
              {squareStatus.connected ? (
                <>
                  <div className="flex items-center justify-between gap-4 p-3 bg-emerald-50 dark:bg-emerald-900/20 rounded-xl border border-emerald-200 dark:border-emerald-800">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full bg-emerald-500" />
                      <span className="text-sm font-medium text-emerald-700 dark:text-emerald-300">
                        Connected{squareStatus.locationName ? ` · ${squareStatus.locationName}` : squareStatus.merchantId ? ` · ${squareStatus.merchantId}` : ''}
                      </span>
                    </div>
                    <button
                      onClick={handleSquareDisconnect}
                      className="text-xs text-red-600 dark:text-red-400 hover:underline font-medium"
                    >
                      Disconnect
                    </button>
                  </div>
                  <p className="text-xs text-neutral-400">
                    Card readers: plug in / sign in your Square Terminal under the same Square account. The kiosk auto-detects it during checkout — no pairing code needed.
                  </p>
                </>
              ) : (
                <a
                  href="/api/portal/square/oauth-url"
                  onClick={async (e) => {
                    e.preventDefault();
                    try {
                      const data = await api.get<{ url: string }>('/portal/square/oauth-url');
                      window.location.href = (data as unknown as { url: string }).url;
                    } catch (err) {
                      const msg = err instanceof Error ? err.message : '';
                      if (msg.includes('square_not_configured')) {
                        toast.error('Square is not configured on this VolunteerFlow instance. Contact support to enable it.');
                      } else {
                        toast.error('Failed to start Square connection');
                      }
                    }
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 rounded-xl text-sm font-semibold hover:opacity-90 transition-opacity"
                >
                  Connect with Square
                </a>
              )}
            </Card>

            {/* Product Catalog */}
            <Card className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold text-neutral-800 dark:text-neutral-200 mb-0.5">Product Catalog</p>
                  <p className="text-xs text-neutral-400">Items shown on the kiosk sales screen.</p>
                </div>
                <Button size="sm" onClick={() => { setProductForm(EMPTY_PRODUCT_FORM); setEditingProductId(null); setProductFormOpen(true); }}>
                  + Add Item
                </Button>
              </div>

              {products.length === 0 && !salesLoading && (
                <p className="text-sm text-neutral-400 text-center py-4">No products yet. Add items to enable sales on the kiosk.</p>
              )}

              <div className="space-y-2">
                {products.map(p => (
                  <div key={p.id} className="flex items-center justify-between gap-3 px-3 py-2.5 border border-neutral-200 dark:border-neutral-700 rounded-xl">
                    <div className="flex-1 min-w-0">
                      <span className="text-sm font-medium text-neutral-800 dark:text-neutral-200">{p.name}</span>
                      {p.description && <span className="text-xs text-neutral-400 ml-2">{p.description}</span>}
                    </div>
                    <span className="text-sm font-semibold text-neutral-700 dark:text-neutral-300 tabular-nums">
                      ${(p.priceCents / 100).toFixed(2)}
                    </span>
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${p.enabled ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300' : 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800'}`}>
                      {p.enabled ? 'Active' : 'Hidden'}
                    </span>
                    <div className="flex gap-0.5">
                      <button onClick={() => handleProductReorder(p.id, 'up')} className="p-1 rounded text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-700 disabled:opacity-20" disabled={products.indexOf(p) === 0} title="Move up">↑</button>
                      <button onClick={() => handleProductReorder(p.id, 'down')} className="p-1 rounded text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-700 disabled:opacity-20" disabled={products.indexOf(p) === products.length - 1} title="Move down">↓</button>
                    </div>
                    <button
                      onClick={() => { setProductForm({ name: p.name, description: p.description, priceCents: (p.priceCents / 100).toFixed(2), enabled: p.enabled }); setEditingProductId(p.id); setProductFormOpen(true); }}
                      className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
                    >Edit</button>
                    <button onClick={() => handleProductDelete(p.id)} className="text-xs text-red-500 hover:underline">Delete</button>
                  </div>
                ))}
              </div>

              {/* Inline product form */}
              {productFormOpen && (
                <div className="border border-neutral-200 dark:border-neutral-700 rounded-xl p-4 space-y-3 bg-neutral-50 dark:bg-neutral-800/50">
                  <p className="text-sm font-semibold text-neutral-700 dark:text-neutral-200">{editingProductId ? 'Edit Product' : 'New Product'}</p>
                  <input
                    className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500"
                    placeholder="Product name"
                    value={productForm.name}
                    onChange={e => setProductForm(f => ({ ...f, name: e.target.value }))}
                  />
                  <input
                    className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500"
                    placeholder="Description (optional)"
                    value={productForm.description}
                    onChange={e => setProductForm(f => ({ ...f, description: e.target.value }))}
                  />
                  <div className="flex items-center gap-3">
                    <span className="text-sm text-neutral-600 dark:text-neutral-400">$</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      className="w-32 px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
                      placeholder="0.00"
                      value={productForm.priceCents}
                      onChange={e => setProductForm(f => ({ ...f, priceCents: e.target.value }))}
                    />
                    <label className="flex items-center gap-2 text-sm text-neutral-600 dark:text-neutral-400 cursor-pointer ml-auto">
                      <input type="checkbox" checked={productForm.enabled} onChange={e => setProductForm(f => ({ ...f, enabled: e.target.checked }))} />
                      Active
                    </label>
                  </div>
                  <div className="flex gap-2 pt-1">
                    <Button size="sm" onClick={handleProductSave}>Save</Button>
                    <button className="text-sm text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200" onClick={() => { setProductFormOpen(false); setEditingProductId(null); }}>Cancel</button>
                  </div>
                </div>
              )}
            </Card>

            {/* Volunteer Sign-Up Mode */}
            <Card className="p-5 space-y-4">
              <div>
                <p className="text-sm font-semibold text-neutral-800 dark:text-neutral-200 mb-0.5">Volunteer Sign-Up Button</p>
                <p className="text-xs text-neutral-400">Controls what happens when someone taps "Volunteer Sign-Up" on the kiosk.</p>
              </div>
              <div className="space-y-2">
                {([
                  { value: 'apply', label: 'Full Application', desc: 'Opens the volunteer application form directly on this device.' },
                  { value: 'qr',    label: 'QR Code',          desc: 'Shows a QR code the person scans with their own phone, keeping the kiosk free.' },
                ] as const).map(opt => (
                  <label key={opt.value} className="flex items-start gap-3 cursor-pointer p-3 rounded-xl border border-neutral-200 dark:border-neutral-700 hover:border-primary-400 transition-colors">
                    <input
                      type="radio"
                      name="signupMode"
                      value={opt.value}
                      checked={squareStatus.signupMode === opt.value}
                      onChange={() => handleSignupModeChange(opt.value)}
                      className="mt-0.5 accent-primary-600"
                    />
                    <div>
                      <p className="text-sm font-medium text-neutral-800 dark:text-neutral-200">{opt.label}</p>
                      <p className="text-xs text-neutral-400 mt-0.5">{opt.desc}</p>
                    </div>
                  </label>
                ))}
              </div>
            </Card>
          </div>
        )}

        {/* ── ANNOUNCEMENTS TAB ────────────────────────────────────────────── */}
        {activeTab === 'announcements' && (
          <PlanGate feature="announcements">
          <div className="max-w-3xl space-y-4">
            {/* Header row */}
            <div className="flex items-center justify-between">
              <p className="text-sm text-neutral-500 dark:text-neutral-400">
                Post news and updates that appear in the volunteer portal home feed.
              </p>
              <button
                onClick={() => { setAnnEditId(null); setAnnForm({ title: '', body: '', pinned: false, expiresAt: '' }); }}
                className="flex items-center gap-2 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white text-sm font-medium rounded-lg transition-colors"
              >
                <Plus className="w-4 h-4" />
                New Announcement
              </button>
            </div>

            {/* Form */}
            {annForm && (
              <div className="bg-white dark:bg-neutral-800 border border-primary-200 dark:border-primary-800 rounded-xl p-5 shadow-sm space-y-3">
                <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                  {annEditId ? 'Edit Announcement' : 'New Announcement'}
                </h3>
                <input
                  type="text"
                  placeholder="Title"
                  value={annForm.title}
                  onChange={e => setAnnForm(f => f && ({ ...f, title: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
                <textarea
                  placeholder="Message body (supports line breaks)"
                  value={annForm.body}
                  rows={4}
                  onChange={e => setAnnForm(f => f && ({ ...f, body: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none"
                />
                <div className="flex flex-wrap gap-4 items-center">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={annForm.pinned}
                      onChange={e => setAnnForm(f => f && ({ ...f, pinned: e.target.checked }))}
                      className="w-4 h-4 rounded accent-primary-600"
                    />
                    <span className="text-sm text-neutral-700 dark:text-neutral-300 flex items-center gap-1">
                      <Pin className="w-3.5 h-3.5" /> Pin to top
                    </span>
                  </label>
                  <div className="flex items-center gap-2">
                    <Calendar className="w-3.5 h-3.5 text-neutral-400" />
                    <label className="text-sm text-neutral-500 dark:text-neutral-400">Expires</label>
                    <input
                      type="date"
                      value={annForm.expiresAt}
                      onChange={e => setAnnForm(f => f && ({ ...f, expiresAt: e.target.value }))}
                      className="text-sm border border-neutral-200 dark:border-neutral-600 rounded-lg px-2 py-1 bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
                    />
                  </div>
                </div>
                <div className="flex gap-2 pt-1">
                  <button
                    onClick={handleAnnSave}
                    disabled={annSaving || !annForm.title.trim()}
                    className="px-4 py-2 bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors"
                  >
                    {annSaving ? 'Saving…' : (annEditId ? 'Save Changes' : 'Post')}
                  </button>
                  <button
                    onClick={() => { setAnnForm(null); setAnnEditId(null); }}
                    className="px-4 py-2 border border-neutral-200 dark:border-neutral-600 text-sm text-neutral-600 dark:text-neutral-300 rounded-lg hover:bg-neutral-50 dark:hover:bg-neutral-700 transition-colors"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {/* List */}
            {annLoading ? (
              <div className="py-12 text-center text-neutral-400">
                <RefreshCw className="w-5 h-5 mx-auto mb-2 animate-spin opacity-40" />
                <p className="text-sm">Loading…</p>
              </div>
            ) : announcements.length === 0 ? (
              <div className="py-14 text-center text-neutral-400 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl">
                <Megaphone className="w-8 h-8 mx-auto mb-2 opacity-30" />
                <p className="text-sm font-medium">No announcements yet</p>
                <p className="text-xs mt-1 text-neutral-300 dark:text-neutral-500">Create one to show a news feed in the volunteer portal.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {announcements.map(ann => (
                  <div key={ann.id} className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl p-4 shadow-sm">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          {ann.pinned && (
                            <span className="flex items-center gap-1 px-1.5 py-0.5 bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 text-[10px] font-bold rounded uppercase tracking-wide">
                              <Pin className="w-2.5 h-2.5" /> Pinned
                            </span>
                          )}
                          {ann.expiresAt && (
                            <span className="flex items-center gap-1 text-[11px] text-neutral-400 dark:text-neutral-500">
                              <Calendar className="w-3 h-3" />
                              Expires {new Date(ann.expiresAt).toLocaleDateString()}
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{ann.title}</p>
                        {ann.body && (
                          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1 whitespace-pre-wrap line-clamp-3">{ann.body}</p>
                        )}
                        <p className="text-xs text-neutral-300 dark:text-neutral-600 mt-2">
                          Posted by {ann.createdBy} · {new Date(ann.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => handleAnnTogglePin(ann)}
                          title={ann.pinned ? 'Unpin' : 'Pin to top'}
                          className={`p-1.5 rounded-lg transition-colors ${ann.pinned ? 'text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-900/20' : 'text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-700'}`}
                        >
                          <Pin className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => { setAnnEditId(ann.id); setAnnForm({ title: ann.title, body: ann.body, pinned: ann.pinned, expiresAt: ann.expiresAt ? ann.expiresAt.slice(0, 10) : '' }); }}
                          className="p-1.5 rounded-lg text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleAnnDelete(ann.id)}
                          className="p-1.5 rounded-lg text-neutral-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-900/20 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          </PlanGate>
        )}
      </div>

      {/* Fullscreen overlay */}
      {fullscreen && (
        <div className="fixed inset-0 z-50 bg-white dark:bg-neutral-900 flex flex-col">
          <LivePreview
            {...(useCustom ? { html: previewHtml } : { src: '/volunteerportal', themeColors: selectedTheme.colors })}
            fullscreen
            onFullscreen={() => setFullscreen(false)}
          />
        </div>
      )}

    </Layout>
  );
}
