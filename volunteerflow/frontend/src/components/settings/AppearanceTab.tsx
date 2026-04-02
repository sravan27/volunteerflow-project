import { useState, useEffect } from 'react';
import { Sun, Moon, Monitor, Check, AlertTriangle, Paintbrush, ExternalLink, Copy, Lock } from 'lucide-react';
import Card from '@/components/Card';
import Button from '@/components/Button';
import { PlanGate } from '@/components/PlanGate';
import { useTheme } from '@/context/ThemeContext';
import { usePlan } from '@/context/usePlan';
import { api } from '@/lib/api';
import { SectionTitle, SaveBanner, Field, inputClass, selectClass } from '@/components/settings/_shared';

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

export default function AppearanceTab() {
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
                      Show a &ldquo;Who referred you?&rdquo; field on the volunteer application form and track referral sources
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
                      <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">Show &ldquo;Powered by VolunteerFlow&rdquo;</p>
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
