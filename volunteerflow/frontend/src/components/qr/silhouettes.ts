import type { Silhouette } from '@/lib/qrManager';

/**
 * Silhouette registry. Each entry defines:
 *
 *  - `mask`: the QR-bounding shape. The QR matrix is rendered inside the
 *    silhouette area (size×size) and clipped to this path. All paths use
 *    normalized 0..1 coords; the renderer scales them at draw time.
 *
 *  - `decoration` (optional): solid-fill shapes drawn on top of the masked
 *    QR — used for purely-cosmetic flourishes that should NOT contain QR
 *    modules (e.g. paw toes that float above the pad).
 *
 *  - `qrBounds` (optional): sub-rectangle of the silhouette bbox the QR
 *    should be rendered into. Defaults to the full bbox `{0,0,1,1}`.
 *    Used when the mask is smaller than the silhouette bbox (e.g. the
 *    paw pad sits in the bottom 65%, with toes occupying the top 35%).
 *    The QR is square — it fits the smaller of `w`/`h` and is centered
 *    inside `qrBounds`.
 *
 * Geometry constraint: the QR's three finder patterns (top-left, top-right,
 * bottom-left of the QR matrix) MUST land inside the `mask`, or the code
 * becomes unscannable. With `qrBounds`, the QR is positioned inside that
 * sub-rectangle, so the mask only needs to cover that sub-rectangle.
 */
export interface SilhouetteDef {
  mask: string;
  decoration?: string;
  qrBounds?: { x: number; y: number; w: number; h: number };
}

// Build an elliptical toe path in 0..1 coords (used by paw decoration)
function toe(cx: number, cy: number, rx: number, ry: number): string {
  return `M ${cx} ${cy} m ${-rx} 0 a ${rx} ${ry} 0 1 0 ${rx * 2} 0 a ${rx} ${ry} 0 1 0 ${-rx * 2} 0 Z`;
}

export const SILHOUETTES: Record<Exclude<Silhouette, 'none'>, SilhouetteDef> = {
  // Paw print: a rounded "pad" plus four well-separated egg toes — all
  // five regions are part of the SAME mask, so the filler dots from
  // BrandedQrCode flow into the toes too (giving every toe its own
  // pseudo-QR pattern). The mask outline traces all 5 boundaries.
  // Geometry constraint: every toe must fit inside the 0..1 bbox or it
  // gets clipped by the SVG viewBox — keep `cy - ry >= 0`. Toes must
  // also leave a visible white gap above the pad (toe.bottom < pad.top
  // at the toe's x), and the pad must cover the QR's three finder
  // patterns at the chosen `qrBounds`.
  paw: {
    mask: [
      // Pad — wide "cushion" with a subtle TWO-SHOULDER top (gentle dip
      // at center where the inner toes frame the logo) and a rounded
      // bottom. Sits in y=0.43..0.95 so there's whitespace below.
      //   • Center top at (0.50, 0.47); shoulder peaks at (0.30, 0.43)
      //     and (0.70, 0.43) — only ~0.04 dip so it reads as a single
      //     pad with a soft waist, not two mounds.
      //   • Smooth bezier flows from each shoulder to side and around
      //     to a flat-bottom segment at y=0.95 from x=0.24..0.76
      //     (keeps the BL finder inside the mask).
      // To make the center dip read as a SMOOTH valley (not a sharp V),
      // the curves entering/leaving (0.50, 0.47) both have horizontal
      // tangents (control points share the endpoint's y). The shoulder
      // peaks at (0.30, 0.43) and (0.70, 0.43) likewise have horizontal
      // tangents so the top reads as one continuous curve, not corners.
      'M 0.50 0.47 ' +
        'C 0.56 0.47, 0.64 0.43, 0.70 0.43 ' +
        'C 0.84 0.43, 0.95 0.56, 0.95 0.72 ' +
        'C 0.95 0.85, 0.86 0.95, 0.76 0.95 ' +
        'L 0.24 0.95 ' +
        'C 0.14 0.95, 0.05 0.85, 0.05 0.72 ' +
        'C 0.05 0.56, 0.16 0.43, 0.30 0.43 ' +
        'C 0.36 0.43, 0.44 0.47, 0.50 0.47 Z',
      // Four toes — tall eggs (ry > rx) clustered tightly above the
      // pad, with a slightly larger gap at center (where the inner
      // pair frames the logo). Outer toes smaller and lower than the
      // inner pair, mimicking a real paw arch.
      //   • outer-inner gap ≈ 0.025; center gap ≈ 0.060
      //   • all toe bottoms clear the pad apex with whitespace
      toe(0.18, 0.30, 0.085, 0.125), // outer-left  — bottom y=0.425
      toe(0.39, 0.18, 0.090, 0.135), // inner-left  — bottom y=0.315
      toe(0.61, 0.18, 0.090, 0.135), // inner-right
      toe(0.82, 0.30, 0.085, 0.125), // outer-right
    ].join(' '),
    // QR fits inside the pad's wide lower section. Filler dots from
    // BrandedQrCode fill the rest of the silhouette (rounded pad edges +
    // the toes), mimicking continuous QR pattern across all 5 regions.
    qrBounds: { x: 0.05, y: 0.55, w: 0.90, h: 0.40 },
  },

  // Heart: bilateral symmetric, with the pointed bottom centered.
  // Two top humps cover TL + TR finder patterns; bottom point clears BL finder
  // by widening the heart's bottom half.
  heart: {
    mask:
      'M 0.50 1.00 ' +
      'L 0.00 0.45 ' +
      'C 0.00 0.18, 0.13 0.00, 0.30 0.00 ' +
      'C 0.40 0.00, 0.46 0.06, 0.50 0.18 ' +
      'C 0.54 0.06, 0.60 0.00, 0.70 0.00 ' +
      'C 0.87 0.00, 1.00 0.18, 1.00 0.45 ' +
      'L 0.50 1.00 Z',
  },

  // Leaf: pointed oval tilted vertically, fat enough to keep finders inside
  leaf: {
    mask:
      'M 0.50 0.00 ' +
      'C 0.85 0.15, 1.00 0.40, 1.00 0.65 ' +
      'C 1.00 0.85, 0.85 1.00, 0.50 1.00 ' +
      'C 0.15 1.00, 0.00 0.85, 0.00 0.65 ' +
      'C 0.00 0.40, 0.15 0.15, 0.50 0.00 Z',
  },

  // Star: 5-point with concavities tuned so finder corners stay inside
  // (slightly chunky points instead of sharp ones).
  star: {
    mask:
      'M 0.50 0.00 ' +
      'L 0.62 0.30 ' +
      'L 1.00 0.32 ' +
      'L 0.72 0.55 ' +
      'L 0.82 0.95 ' +
      'L 0.50 0.72 ' +
      'L 0.18 0.95 ' +
      'L 0.28 0.55 ' +
      'L 0.00 0.32 ' +
      'L 0.38 0.30 Z',
  },

  // Shield: rounded-top, pointed-bottom — finder corners covered by
  // the top edge being mostly flat.
  shield: {
    mask:
      'M 0.10 0.00 ' +
      'L 0.90 0.00 ' +
      'C 0.95 0.00, 1.00 0.05, 1.00 0.15 ' +
      'L 1.00 0.55 ' +
      'C 1.00 0.80, 0.75 0.95, 0.50 1.00 ' +
      'C 0.25 0.95, 0.00 0.80, 0.00 0.55 ' +
      'L 0.00 0.15 ' +
      'C 0.00 0.05, 0.05 0.00, 0.10 0.00 Z',
  },
};

export const SILHOUETTE_LABELS: Record<Silhouette, string> = {
  none:   'None (rectangle)',
  paw:    'Paw print',
  heart:  'Heart',
  leaf:   'Leaf',
  star:   'Star',
  shield: 'Shield',
};
