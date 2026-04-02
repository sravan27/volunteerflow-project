/**
 * BrandingContext — injects org-specific CSS variables and branding into the document.
 *
 * Usage:
 *   Wrap the app (or portal layout) with <BrandingProvider orgId="..." />.
 *   Components can call useBranding() to read current branding values.
 *
 * The provider fetches branding from GET /api/settings/branding (org_settings row)
 * and writes CSS variables to :root so components can use `var(--brand-primary)` etc.
 */

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  ReactNode,
} from 'react';
import { api } from '@/lib/api';

export interface OrgBranding {
  portalName: string;
  orgName: string;
  logoUrl: string;
  logoBase64: string;
  faviconUrl: string;
  brandPrimary: string;
  brandAccent: string;
  brandSecondary: string;
  welcomeHeading: string;
  welcomeSubtext: string;
  footerText: string;
  showPoweredBy: boolean;
  customFont: string;
  whiteLabelEnabled: boolean;
  portalHeroUrl: string;
}

const DEFAULT_BRANDING: OrgBranding = {
  portalName: 'VolunteerFlow',
  orgName: '',
  logoUrl: '',
  logoBase64: '',
  faviconUrl: '',
  brandPrimary: '#10b981',
  brandAccent: '#059669',
  brandSecondary: '#6366f1',
  welcomeHeading: '',
  welcomeSubtext: '',
  footerText: '',
  showPoweredBy: true,
  customFont: '',
  whiteLabelEnabled: false,
  portalHeroUrl: '',
};

interface BrandingContextValue {
  branding: OrgBranding;
  loading: boolean;
  refresh: () => Promise<void>;
}

const BrandingContext = createContext<BrandingContextValue>({
  branding: DEFAULT_BRANDING,
  loading: false,
  refresh: async () => {},
});

function injectCssVars(b: OrgBranding) {
  const root = document.documentElement;
  root.style.setProperty('--brand-primary',   b.brandPrimary);
  root.style.setProperty('--brand-accent',    b.brandAccent);
  root.style.setProperty('--brand-secondary', b.brandSecondary);

  // Custom font injection
  if (b.customFont) {
    // Dynamically load font from Google Fonts if not already loaded
    const fontId = `vf-custom-font-${b.customFont.replace(/\s+/g, '-').toLowerCase()}`;
    if (!document.getElementById(fontId)) {
      const link = document.createElement('link');
      link.id = fontId;
      link.rel = 'stylesheet';
      link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(b.customFont)}:wght@400;500;600&display=swap`;
      document.head.appendChild(link);
    }
    root.style.setProperty('--brand-font', `"${b.customFont}", system-ui, sans-serif`);
  } else {
    root.style.removeProperty('--brand-font');
  }

  // Favicon swap
  if (b.faviconUrl) {
    let favicon = document.querySelector<HTMLLinkElement>('link[rel~="icon"]');
    if (!favicon) {
      favicon = document.createElement('link');
      favicon.rel = 'icon';
      document.head.appendChild(favicon);
    }
    favicon.href = b.faviconUrl;
  }
}

function mapRow(row: Record<string, unknown>): OrgBranding {
  return {
    portalName:       String(row.portal_name    || row.org_name || 'VolunteerFlow'),
    orgName:          String(row.org_name        || ''),
    logoUrl:          String(row.logo_url        || ''),
    logoBase64:       String(row.logo_base64     || ''),
    faviconUrl:       String(row.favicon_url     || ''),
    brandPrimary:     String(row.brand_primary   || '#10b981'),
    brandAccent:      String(row.brand_accent    || '#059669'),
    brandSecondary:   String(row.brand_secondary || '#6366f1'),
    welcomeHeading:   String(row.welcome_heading || ''),
    welcomeSubtext:   String(row.welcome_subtext || ''),
    footerText:       String(row.footer_text     || ''),
    showPoweredBy:    Boolean(row.show_powered_by ?? true),
    customFont:       String(row.custom_font     || ''),
    whiteLabelEnabled: Boolean(row.white_label_enabled ?? false),
    portalHeroUrl:    String(row.portal_hero_url || ''),
  };
}

export function BrandingProvider({ children }: { children: ReactNode }) {
  const [branding, setBranding] = useState<OrgBranding>(DEFAULT_BRANDING);
  const [loading, setLoading]   = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.get('/settings/branding') as Record<string, unknown>;
      const settings = data?.settings as Record<string, unknown> | undefined;
      if (settings) {
        const mapped = mapRow(settings);
        setBranding(mapped);
        injectCssVars(mapped);
      }
    } catch {
      // Silently fall back to defaults if branding cannot be loaded
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return (
    <BrandingContext.Provider value={{ branding, loading, refresh }}>
      {children}
    </BrandingContext.Provider>
  );
}

export function useBranding(): BrandingContextValue {
  return useContext(BrandingContext);
}
