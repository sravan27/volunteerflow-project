import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { DEFAULT_THEME, type ThemeColors } from '@/hooks/useBranding';

// Generate a full 10-shade primary palette from a hex accent color.
// Uses the same blend algorithm as the web volunteer portal (applyPrimaryPalette).
function hexToRgb(hex: string): [number, number, number] | null {
  const h = hex.replace('#', '');
  if (h.length !== 6) return null;
  const r = parseInt(h.substring(0, 2), 16);
  const g = parseInt(h.substring(2, 4), 16);
  const b = parseInt(h.substring(4, 6), 16);
  if (isNaN(r) || isNaN(g) || isNaN(b)) return null;
  return [r, g, b];
}

function blendHex(c1: [number, number, number], c2: [number, number, number], t: number): string {
  const ch = c1.map((v, i) => Math.round(v + (c2[i] - v) * t));
  return '#' + ch.map(c => c.toString(16).padStart(2, '0')).join('');
}

export function generatePrimary(accentHex: string): Record<string, string> {
  const color = hexToRgb(accentHex);
  if (!color) return generatePrimary(DEFAULT_THEME.accent);
  const white: [number, number, number] = [255, 255, 255];
  const black: [number, number, number] = [0, 0, 0];
  return {
    '50':  blendHex(white, color, 0.06),
    '100': blendHex(white, color, 0.13),
    '200': blendHex(white, color, 0.26),
    '300': blendHex(white, color, 0.44),
    '400': blendHex(white, color, 0.64),
    '500': accentHex,
    '600': blendHex(color, black, 0.18),
    '700': blendHex(color, black, 0.34),
    '800': blendHex(color, black, 0.48),
    '900': blendHex(color, black, 0.60),
  };
}

export interface BrandColors extends ThemeColors {
  /** Full primary shade scale generated from accent — matches web portal palette */
  primary: Record<string, string>;
}

const DEFAULT_BRAND: BrandColors = {
  ...DEFAULT_THEME,
  primary: generatePrimary(DEFAULT_THEME.accent),
};

const BrandingContext = createContext<BrandColors>(DEFAULT_BRAND);

export function useBrandColors(): BrandColors {
  return useContext(BrandingContext);
}

export function BrandingProvider({ colors, children }: { colors: ThemeColors | null | undefined; children: ReactNode }) {
  const value = useMemo<BrandColors>(() => {
    const theme = colors ?? DEFAULT_THEME;
    return { ...theme, primary: generatePrimary(theme.accent) };
  }, [colors]);

  return (
    <BrandingContext.Provider value={value}>
      {children}
    </BrandingContext.Provider>
  );
}
