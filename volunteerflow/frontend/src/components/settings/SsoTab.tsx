import { useState, useEffect } from 'react';
import {
  LogIn, CheckCircle2, Check, AlertCircle, Copy,
} from 'lucide-react';
import Card from '@/components/Card';
import Button from '@/components/Button';
import { PlanGate } from '@/components/PlanGate';
import { api } from '@/lib/api';
import { usePlan } from '@/context/usePlan';
import { Field, inputClass, selectClass } from '@/components/settings/_shared';

export function SsoTab() {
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
                {(() => {
                  const origin = typeof window !== 'undefined' ? window.location.origin : '';
                  return [
                    ['ACS URL', `${origin}/api/sso/callback`],
                    ['Entity ID', origin],
                    ['Metadata URL', `${origin}/api/sso/metadata`],
                  ];
                })().map(([label, val]) => (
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
