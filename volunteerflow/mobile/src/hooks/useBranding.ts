import { useQuery } from '@tanstack/react-query';
import { mobileFetcher } from '@/lib/fetcher';

export interface ThemeColors {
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
}

interface PortalSettings {
  themeColors: ThemeColors | null;
  portalName: string;
  logoBase64: string;
}

export const DEFAULT_THEME: ThemeColors = {
  bg: '#f8fafc',
  header: '#2563eb',
  headerText: '#ffffff',
  accent: '#2563eb',
  accentText: '#ffffff',
  card: '#ffffff',
  text: '#1e293b',
  subtext: '#64748b',
  border: '#e2e8f0',
};

export function useBranding() {
  return useQuery({
    queryKey: ['portal-branding'],
    queryFn: () => mobileFetcher.get<PortalSettings>('/portal/settings/volunteer'),
    staleTime: 1000 * 60 * 30, // cache 30 min — theme rarely changes
    select: (data) => ({
      ...data,
      themeColors: data.themeColors ?? DEFAULT_THEME,
    }),
  });
}
