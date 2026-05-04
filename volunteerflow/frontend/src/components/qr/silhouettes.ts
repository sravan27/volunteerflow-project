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

// Build an elliptical toe path in 0..1 coords. Optional `rotation` (in
// degrees, clockwise) tilts the ellipse around its center — used by the
// paw silhouette to angle the outer toes outward.
function toe(cx: number, cy: number, rx: number, ry: number, rotation = 0): string {
  if (rotation === 0) {
    return `M ${cx} ${cy} m ${-rx} 0 a ${rx} ${ry} 0 1 0 ${rx * 2} 0 a ${rx} ${ry} 0 1 0 ${-rx * 2} 0 Z`;
  }
  const rad = (rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = 2 * rx * cos;
  const dy = 2 * rx * sin;
  const sx = cx - rx * cos;
  const sy = cy - rx * sin;
  return `M ${sx} ${sy} a ${rx} ${ry} ${rotation} 1 0 ${dx} ${dy} a ${rx} ${ry} ${rotation} 1 0 ${-dx} ${-dy} Z`;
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
      // Pad — soft paw-pad / bean shape per the reference spec.
      // Coordinates ported from a 1024×1024 design (divided by 1024)
      // so the geometry matches the doodleboydoo reference exactly:
      // top arches over from the bottom-left up across the wide top
      // and back down to the bottom-right; the bottom traces a wavy
      // curve back to the start, giving the subtle inward dimples
      // seen in the reference.
      'M 0.166 0.880 ' +
        'C 0.094 0.770, 0.140 0.530, 0.318 0.412 ' +
        'C 0.410 0.350, 0.590 0.350, 0.682 0.412 ' +
        'C 0.860 0.530, 0.906 0.770, 0.834 0.880 ' +
        'C 0.694 0.918, 0.520 0.852, 0.410 0.886 ' +
        'C 0.305 0.896, 0.214 0.918, 0.166 0.880 Z',
      // Four toes — outer pair tilted outward (-15° / +15°), inner
      // pair upright. Lifted ~5% from the original spec coords so
      // there's a visible white gap above the pad apex (was too tight
      // after the pad was raised).
      toe(0.146, 0.370, 0.088, 0.127, -15), // left outer  (tilted)
      toe(0.356, 0.180, 0.117, 0.166,   0), // left inner
      toe(0.635, 0.180, 0.117, 0.166,   0), // right inner
      toe(0.845, 0.370, 0.088, 0.127,  15), // right outer (tilted)
    ].join(' '),
    // QR shifted slightly DOWN and scaled SLIGHTLY DOWN inside the
    // expanded pad so all three finder patterns land well inside the
    // mask — well clear of the silhouette edges.
    qrBounds: { x: 0.19, y: 0.46, w: 0.62, h: 0.42 },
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
