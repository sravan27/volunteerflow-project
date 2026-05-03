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
  // Paw print: a rounded teardrop "pad" with a clear apex at the top center,
  // wide rounded base — holding the QR — plus four floating toes drawn
  // solid on top as decoration. The QR is constrained inside the pad via
  // `qrBounds` so the apex doesn't clip the top finder patterns.
  paw: {
    // Pad — apex at (0.50, 0.30), curves outward to full width by y=0.75,
    // wide flat-ish bottom with rounded corners.
    mask:
      'M 0.50 0.30 ' +
      'C 0.78 0.32, 1.00 0.50, 1.00 0.75 ' +
      'C 1.00 0.92, 0.90 1.00, 0.70 1.00 ' +
      'L 0.30 1.00 ' +
      'C 0.10 1.00, 0.00 0.92, 0.00 0.75 ' +
      'C 0.00 0.50, 0.22 0.32, 0.50 0.30 Z',
    // Four floating toes. Inner pair sits higher and is noticeably larger;
    // outer pair sits lower and is slightly smaller. All are gently
    // elliptical (taller than wide) to read as organic blobs, not circles.
    // Geometry: every toe must fit inside the 0..1 bbox or it gets clipped
    // by the SVG viewBox — keep `cy - ry >= 0`.
    decoration: [
      toe(0.13, 0.235, 0.100, 0.110), // outer-left  (smaller, lower)
      toe(0.37, 0.140, 0.115, 0.125), // inner-left  (larger, higher)
      toe(0.63, 0.140, 0.115, 0.125), // inner-right (larger, higher)
      toe(0.87, 0.235, 0.100, 0.110), // outer-right (smaller, lower)
    ].join(' '),
    // QR fits inside the pad's wide lower section (apex is decorative-only).
    // Filler dots from BrandedQrCode fill the rounded edges between the QR
    // rectangle and the pad mask, mimicking continuous QR pattern.
    qrBounds: { x: 0.02, y: 0.40, w: 0.96, h: 0.58 },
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
