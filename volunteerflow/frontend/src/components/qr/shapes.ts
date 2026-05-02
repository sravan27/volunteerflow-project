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

  // ── Themed shapes — hand-tuned to scan reliably at QR module size ────────

  // Paw: a wide oval pad with four toe pads arranged in an arc above
  paw: (x, y, s) => {
    const cx = x + s / 2;
    // Pad — wide, low oval (kidney-bean stand-in)
    const padCy   = y + s * 0.74;
    const padRx   = s * 0.34;
    const padRy   = s * 0.22;
    // Toes — inner pair higher and closer, outer pair lower and wider
    const toeRx        = s * 0.105;
    const toeRy        = s * 0.135;
    const innerToeY    = y + s * 0.21;
    const innerToeOff  = s * 0.115;
    const outerToeY    = y + s * 0.36;
    const outerToeOff  = s * 0.31;
    const oval = (cX: number, cY: number, rx: number, ry: number) =>
      `M${cX - rx} ${cY}a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 -${rx * 2} 0z`;
    return [
      oval(cx, padCy, padRx, padRy),
      oval(cx - outerToeOff, outerToeY, toeRx, toeRy),
      oval(cx - innerToeOff, innerToeY, toeRx, toeRy),
      oval(cx + innerToeOff, innerToeY, toeRx, toeRy),
      oval(cx + outerToeOff, outerToeY, toeRx, toeRy),
    ].join(' ');
  },

  // Heart
  heart: (x, y, s) => {
    const cx = x + s / 2, top = y + s * 0.18;
    return `M${cx} ${top + s * 0.16} C${cx - s * 0.5} ${top - s * 0.18}, ${cx - s * 0.5} ${top + s * 0.5}, ${cx} ${y + s} C${cx + s * 0.5} ${top + s * 0.5}, ${cx + s * 0.5} ${top - s * 0.18}, ${cx} ${top + s * 0.16}z`;
  },

  // Leaf: pointed oval tilted 45°
  leaf: (x, y, s) =>
    `M${x} ${y + s} Q${x} ${y}, ${x + s} ${y} Q${x + s} ${y + s}, ${x} ${y + s}z`,

  // Five-point star
  star: (x, y, s) => {
    const cx = x + s / 2, cy = y + s / 2;
    const outer = s * 0.5, inner = s * 0.22;
    let d = '';
    for (let i = 0; i < 10; i++) {
      const angle = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 === 0 ? outer : inner;
      const px = cx + r * Math.cos(angle);
      const py = cy + r * Math.sin(angle);
      d += (i === 0 ? 'M' : 'L') + px.toFixed(2) + ' ' + py.toFixed(2) + ' ';
    }
    return d + 'z';
  },

  // Regular hexagon, flat-top
  hexagon: (x, y, s) => {
    const cx = x + s / 2, cy = y + s / 2, r = s / 2;
    const h = (Math.sqrt(3) / 2) * r;
    return `M${cx - r} ${cy} L${cx - r / 2} ${cy - h} L${cx + r / 2} ${cy - h} L${cx + r} ${cy} L${cx + r / 2} ${cy + h} L${cx - r / 2} ${cy + h} z`;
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
  paw:     'Paw',
  heart:   'Heart',
  leaf:    'Leaf',
  star:    'Star',
  hexagon: 'Hexagon',
};

export const CORNER_SHAPE_LABELS: Record<CornerShape, string> = {
  square: 'Square',
  rounded: 'Rounded',
  dots:    'Circle',
  leaf:    'Leaf',
};
