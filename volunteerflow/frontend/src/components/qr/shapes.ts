import type { DotShape, CornerShape } from '@/lib/qrManager';

// Each path generator returns an SVG `d` string drawing one module within
// the bounding box (x, y, size).
type PathFn = (x: number, y: number, size: number) => string;

// ─── Data-module dot shapes ───────────────────────────────────────────────────

export const DOT_SHAPES: Record<DotShape, PathFn> = {
  square: (x, y, s) =>
    `M${x} ${y}h${s}v${s}h-${s}z`,

  rounded: (x, y, s) => {
    const r = s * 0.3;
    return `M${x + r} ${y}h${s - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${s - 2 * r}a${r} ${r} 0 0 1 -${r} ${r}h-${s - 2 * r}a${r} ${r} 0 0 1 -${r} -${r}v-${s - 2 * r}a${r} ${r} 0 0 1 ${r} -${r}z`;
  },

  dots: (x, y, s) => {
    const r = s / 2;
    return `M${x + r} ${y}a${r} ${r} 0 1 0 0 ${s}a${r} ${r} 0 1 0 0 -${s}z`;
  },

  // Classy: rounded on TL+BR, sharp on TR+BL
  classy: (x, y, s) => {
    const r = s * 0.45;
    return `M${x + r} ${y}h${s - r}v${s - r}a${r} ${r} 0 0 1 -${r} ${r}h-${s - r}v-${s - r}a${r} ${r} 0 0 1 ${r} -${r}z`;
  },
};

// ─── Finder-pattern (corner-square) shapes ───────────────────────────────────
// Each finder pattern is 7×7 modules: outer ring, inner space, inner 3×3 dot.
// We render the full 7s as a unit so we can shape it (rounded/leaf etc.).
// Function takes the top-left of the 7×7 area and the size of one module.

export const CORNER_OUTER_SHAPES: Record<CornerShape, PathFn> = {
  square: (x, y, s) => {
    const w = s * 7;
    const inner = s * 5; // hole
    const ix = x + s, iy = y + s;
    return `M${x} ${y}h${w}v${w}h-${w}z M${ix} ${iy}h${inner}v${inner}h-${inner}z`;
  },

  rounded: (x, y, s) => {
    const w = s * 7, r = s * 1.6;
    const ix = x + s, iy = y + s, iw = s * 5, ir = s * 1.0;
    return [
      `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${w - 2 * r}a${r} ${r} 0 0 1 -${r} ${r}h-${w - 2 * r}a${r} ${r} 0 0 1 -${r} -${r}v-${w - 2 * r}a${r} ${r} 0 0 1 ${r} -${r}z`,
      `M${ix + ir} ${iy}h${iw - 2 * ir}a${ir} ${ir} 0 0 1 ${ir} ${ir}v${iw - 2 * ir}a${ir} ${ir} 0 0 1 -${ir} ${ir}h-${iw - 2 * ir}a${ir} ${ir} 0 0 1 -${ir} -${ir}v-${iw - 2 * ir}a${ir} ${ir} 0 0 1 ${ir} -${ir}z`,
    ].join(' ');
  },

  dots: (x, y, s) => {
    // Outer: a circle ring (annulus) inscribed in the 7×7 box
    const cx = x + s * 3.5, cy = y + s * 3.5;
    const rOuter = s * 3.5, rInnerOfRing = s * 2.5;
    return [
      `M${cx + rOuter} ${cy}a${rOuter} ${rOuter} 0 1 1 -${rOuter * 2} 0a${rOuter} ${rOuter} 0 1 1 ${rOuter * 2} 0z`,
      `M${cx + rInnerOfRing} ${cy}a${rInnerOfRing} ${rInnerOfRing} 0 1 0 -${rInnerOfRing * 2} 0a${rInnerOfRing} ${rInnerOfRing} 0 1 0 ${rInnerOfRing * 2} 0z`,
    ].join(' ');
    // Note: inner-dot drawn separately by `CORNER_INNER_SHAPES`.
  },

  leaf: (x, y, s) => {
    // Outer: rounded square but only TL + BR rounded
    const w = s * 7, R = s * 2.4;
    const ix = x + s, iy = y + s, iw = s * 5, ir = s * 1.6;
    return [
      `M${x + R} ${y}h${w - R}v${w - R}a${R} ${R} 0 0 1 -${R} ${R}h-${w - R}v-${w - R}a${R} ${R} 0 0 1 ${R} -${R}z`,
      `M${ix + ir} ${iy}h${iw - ir}v${iw - ir}a${ir} ${ir} 0 0 1 -${ir} ${ir}h-${iw - ir}v-${iw - ir}a${ir} ${ir} 0 0 1 ${ir} -${ir}z`,
    ].join(' ');
  },
};

// Inner 3×3 dot (drawn on top of the outer ring, in fg color)
export const CORNER_INNER_SHAPES: Record<CornerShape, PathFn> = {
  square: (x, y, s) => {
    const ix = x + s * 2, iy = y + s * 2, w = s * 3;
    return `M${ix} ${iy}h${w}v${w}h-${w}z`;
  },
  rounded: (x, y, s) => {
    const ix = x + s * 2, iy = y + s * 2, w = s * 3, r = s * 0.7;
    return `M${ix + r} ${iy}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${w - 2 * r}a${r} ${r} 0 0 1 -${r} ${r}h-${w - 2 * r}a${r} ${r} 0 0 1 -${r} -${r}v-${w - 2 * r}a${r} ${r} 0 0 1 ${r} -${r}z`;
  },
  dots: (x, y, s) => {
    const cx = x + s * 3.5, cy = y + s * 3.5, r = s * 1.5;
    return `M${cx + r} ${cy}a${r} ${r} 0 1 1 -${r * 2} 0a${r} ${r} 0 1 1 ${r * 2} 0z`;
  },
  leaf: (x, y, s) => {
    const ix = x + s * 2, iy = y + s * 2, w = s * 3, r = s * 1.0;
    return `M${ix + r} ${iy}h${w - r}v${w - r}a${r} ${r} 0 0 1 -${r} ${r}h-${w - r}v-${w - r}a${r} ${r} 0 0 1 ${r} -${r}z`;
  },
};

export const DOT_SHAPE_LABELS: Record<DotShape, string> = {
  square:  'Square',
  rounded: 'Rounded',
  dots:    'Dots',
  classy:  'Classy',
};

export const CORNER_SHAPE_LABELS: Record<CornerShape, string> = {
  square: 'Square',
  rounded: 'Rounded',
  dots:    'Circle',
  leaf:    'Leaf',
};
