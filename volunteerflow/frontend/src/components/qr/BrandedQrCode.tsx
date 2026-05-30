import { useMemo } from 'react';
import QRCode from 'qrcode';
import type { ResolvedQrStyle } from '@/lib/qrManager';
import {
  DOT_SHAPES,
  CORNER_OUTER_SHAPES,
  CORNER_INNER_SHAPES,
} from './shapes';
import { SILHOUETTES } from './silhouettes';

interface BrandedQrCodeProps {
  value: string;
  size?: number;
  style: ResolvedQrStyle;
  /** id assigned to the inner SVG element so downloadQr() can target it */
  id?: string;
  /** Override error correction. Default 'H' if logo present, else 'M'. */
  errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H';
  className?: string;
}

interface ModuleGrid {
  size: number;        // grid dimension, e.g. 21, 25, 29 ...
  data: boolean[][];
}

function buildMatrix(value: string, ec: 'L' | 'M' | 'Q' | 'H'): ModuleGrid {
  // Use the library's AUTO-version pick — gives a clean, readable QR
  // with medium-sized modules that read like a normal QR. Forcing a
  // higher version produced an overly noisy, unscannable look.
  const code = QRCode.create(value, { errorCorrectionLevel: ec });
  const dim = code.modules.size;
  const buf = code.modules.data;
  const data: boolean[][] = [];
  for (let row = 0; row < dim; row++) {
    const r: boolean[] = [];
    for (let col = 0; col < dim; col++) r.push(!!buf[row * dim + col]);
    data.push(r);
  }
  return { size: dim, data };
}

// 7×7 finder pattern at TL, TR, BL — recognized by their fixed position
function isFinderModule(row: number, col: number, dim: number): boolean {
  if (row < 7 && col < 7) return true;
  if (row < 7 && col >= dim - 7) return true;
  if (row >= dim - 7 && col < 7) return true;
  return false;
}

export default function BrandedQrCode({
  value,
  size = 256,
  style,
  id,
  errorCorrectionLevel,
  className,
}: BrandedQrCodeProps) {
  const ec: 'L' | 'M' | 'Q' | 'H' = (style.silhouette !== 'none')
    ? 'H'
    : (errorCorrectionLevel ?? (style.logoSrc ? 'H' : 'M'));
  const maskId = `qr-mask-${(id || 'svg').replace(/[^a-zA-Z0-9]/g, '_')}`;
  const silDef = style.silhouette !== 'none'
    ? SILHOUETTES[style.silhouette as Exclude<typeof style.silhouette, 'none'>]
    : null;
  const useMask = !!silDef;
  const qrBounds = silDef?.qrBounds ?? { x: 0, y: 0, w: 1, h: 1 };

  // Pixel-space QR rendering area (square, centered inside qrBounds)
  const qrAreaW = size * qrBounds.w;
  const qrAreaH = size * qrBounds.h;
  const qrAreaSize = Math.min(qrAreaW, qrAreaH);
  const qrAreaX = size * qrBounds.x + (qrAreaW - qrAreaSize) / 2;
  const qrAreaY = size * qrBounds.y + (qrAreaH - qrAreaSize) / 2;

  const { matrix, modulePx } = useMemo(() => {
    const m = buildMatrix(value || ' ', ec);
    return { matrix: m, modulePx: qrAreaSize / (m.size + 2) }; // 1-module margin each side
  }, [value, ec, qrAreaSize]);

  const margin = modulePx; // 1-module margin
  const dotShape = DOT_SHAPES[style.dotShape] || DOT_SHAPES.square;
  const cornerOuter = CORNER_OUTER_SHAPES[style.cornerShape] || CORNER_OUTER_SHAPES.square;
  const cornerInner = CORNER_INNER_SHAPES[style.cornerShape] || CORNER_INNER_SHAPES.square;

  // Build path strings
  const dotPaths: string[] = [];
  for (let row = 0; row < matrix.size; row++) {
    for (let col = 0; col < matrix.size; col++) {
      if (!matrix.data[row][col]) continue;
      if (isFinderModule(row, col, matrix.size)) continue;
      const x = margin + col * modulePx;
      const y = margin + row * modulePx;
      dotPaths.push(dotShape(x, y, modulePx));
    }
  }
  const dotsD = dotPaths.join(' ');

  // Filler dots — decorative QR-like dots in the silhouette area outside the
  // QR rectangle (e.g. the rounded edges of the paw pad around the QR).
  // Aligned to the QR's grid so the boundary is seamless; clipped by the
  // mask so anything outside the silhouette never renders. Only generated
  // when the QR is constrained to a sub-rectangle (`qrBounds`); other
  // silhouettes already have the QR filling their full bbox.
  //
  // Scannability: skip the QR matrix area + a 1-module quiet zone around it
  // (the qrArea bbox extends 1 module past the matrix on each side, so by
  // skipping `row in [-1, matrix.size]` we leave that quiet zone untouched
  // before the first filler dot can land at row=-2 / row=matrix.size+1).
  const fillerPaths: string[] = [];
  if (silDef?.qrBounds && !style.silhouetteEmptyExtras) {
    const gridOriginX = qrAreaX + margin; // matches the QR's first module
    const gridOriginY = qrAreaY + margin;
    const startCol = Math.floor(-gridOriginX / modulePx) - 1;
    const endCol = Math.ceil((size - gridOriginX) / modulePx) + 1;
    const startRow = Math.floor(-gridOriginY / modulePx) - 1;
    const endRow = Math.ceil((size - gridOriginY) / modulePx) + 1;

    for (let row = startRow; row < endRow; row++) {
      for (let col = startCol; col < endCol; col++) {
        // Skip the QR matrix + its 1-module quiet zone (the qrArea bbox)
        if (row >= -1 && row <= matrix.size && col >= -1 && col <= matrix.size) continue;
        // Deterministic ~50% on/off via Wang-style integer mix — produces
        // a properly random-looking QR-like noise pattern (the prior
        // single-XOR hash showed visible diagonal/horizontal bands at
        // small scales like the toes).
        let h = (row + 1024) * 374761393 ^ (col + 1024) * 668265263;
        h = (h ^ (h >>> 16)) >>> 0;
        h = Math.imul(h, 0x85ebca6b) >>> 0;
        h = (h ^ (h >>> 13)) >>> 0;
        h = Math.imul(h, 0xc2b2ae35) >>> 0;
        h = (h ^ (h >>> 16)) >>> 0;
        if ((h & 0xff) >= 0x80) continue;
        const x = gridOriginX + col * modulePx;
        const y = gridOriginY + row * modulePx;
        fillerPaths.push(dotShape(x, y, modulePx));
      }
    }
  }
  const fillerD = fillerPaths.join(' ');

  // Three finder patterns
  const finderPositions: Array<[number, number]> = [
    [0, 0],
    [0, matrix.size - 7],
    [matrix.size - 7, 0],
  ];
  const finderOuterPaths = finderPositions.map(([r, c]) =>
    cornerOuter(margin + c * modulePx, margin + r * modulePx, modulePx),
  ).join(' ');
  const finderInnerPaths = finderPositions.map(([r, c]) =>
    cornerInner(margin + c * modulePx, margin + r * modulePx, modulePx),
  ).join(' ');

  // Frame metrics
  const framePad = style.frame ? size * 0.06 : 0;
  const captionH = style.frame && style.caption ? size * 0.10 : 0;
  const totalW = size + framePad * 2;
  const totalH = size + framePad * 2 + captionH;

  // Logo overlay — sized relative to the QR area (which may be smaller than
  // the silhouette bbox when `qrBounds` is set, e.g. the paw pad), and
  // centered on the QR's visual center so the logo lands inside the pattern.
  // Rendered without a background plate so logos with transparent areas
  // sit cleanly on the QR. EC level 'H' provides ~30% recovery for the
  // modules the logo covers.
  const logoBoxSize = qrAreaSize * style.logoSize;
  const logoX = framePad + qrAreaX + (qrAreaSize - logoBoxSize) / 2;
  const logoY = framePad + qrAreaY + (qrAreaSize - logoBoxSize) / 2;

  return (
    <svg
      id={id}
      className={className}
      width={totalW}
      height={totalH}
      viewBox={`0 0 ${totalW} ${totalH}`}
      xmlns="http://www.w3.org/2000/svg"
    >
      {/* Silhouette mask (only when silhouette !== 'none') */}
      {useMask && silDef && (
        <defs>
          <mask id={maskId} maskUnits="userSpaceOnUse">
            {/* Path is in 0-1 normalized space; transform scales it to the QR area */}
            <g transform={`translate(${framePad}, ${framePad}) scale(${size}, ${size})`}>
              <path d={silDef.mask} fill="white" />
            </g>
          </mask>
        </defs>
      )}

      {/* Frame (renders OUTSIDE the mask so the silhouette doesn't clip it) */}
      {style.frame && (
        <rect
          x={0}
          y={0}
          width={totalW}
          height={totalH}
          rx={size * 0.04}
          fill={style.frameColor}
        />
      )}

      {/* Masked group: QR bg + modules. The bg rect spans the full silhouette
          bbox so the mask reveals the bg color across the entire silhouette
          shape — even when the QR is constrained to a sub-rectangle (e.g.
          the paw pad). */}
      <g {...(useMask ? { mask: `url(#${maskId})` } : {})}>
        <rect
          x={framePad}
          y={framePad}
          width={size}
          height={size}
          rx={style.frame ? size * 0.02 : 0}
          fill={style.bgColor}
        />
        {fillerD && (
          <g transform={`translate(${framePad}, ${framePad})`} fill={style.fgColor}>
            <path d={fillerD} />
          </g>
        )}
        <g transform={`translate(${framePad + qrAreaX}, ${framePad + qrAreaY})`} fill={style.fgColor}>
          <path d={dotsD} />
          {/* evenodd so each finder's inner subpath punches the 5×5 light
              separator instead of filling it — without it the finder renders
              as a solid 7×7 block and the QR is undetectable by scanners. */}
          <path d={finderOuterPaths} fillRule="evenodd" />
          <path d={finderInnerPaths} />
        </g>
      </g>

      {/* Silhouette outline — traces the mask path so the boundary reads
          cleanly against the page. Stroke is sized in pixels (≈1.2% of QR,
          min 2px) and divided by `size` to compensate for the scale
          transform that interprets path coords as 0..1. */}
      {useMask && silDef && (
        <g transform={`translate(${framePad}, ${framePad}) scale(${size}, ${size})`}>
          <path
            d={silDef.mask}
            fill="none"
            stroke={style.fgColor}
            strokeWidth={Math.max(2, size * 0.010) / size}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </g>
      )}

      {/* Decoration — solid-fill flourishes drawn on top of the masked QR
          (e.g. paw toes that float above the pad). Filled in fgColor. */}
      {useMask && silDef?.decoration && (
        <g transform={`translate(${framePad}, ${framePad}) scale(${size}, ${size})`}>
          <path d={silDef.decoration} fill={style.fgColor} />
        </g>
      )}

      {/* Logo overlay (renders OUTSIDE the mask so the logo isn't clipped).
          Image is circle-clipped and sits on a white ring plate so it
          reads cleanly against any QR pattern beneath it. EC level 'H'
          provides ~30% recovery for the modules the logo+ring cover. */}
      {style.logoSrc && (() => {
        const cx = logoX + logoBoxSize / 2;
        const cy = logoY + logoBoxSize / 2;
        const rImg = logoBoxSize / 2;
        const rRing = rImg + Math.max(3, size * 0.018);
        const clipId = `qr-logo-clip-${(id || 'svg').replace(/[^a-zA-Z0-9]/g, '_')}`;
        return (
          <>
            <defs>
              <clipPath id={clipId}>
                <circle cx={cx} cy={cy} r={rImg} />
              </clipPath>
            </defs>
            <circle cx={cx} cy={cy} r={rRing} fill={style.bgColor} />
            <image
              href={style.logoSrc}
              x={logoX}
              y={logoY}
              width={logoBoxSize}
              height={logoBoxSize}
              preserveAspectRatio="xMidYMid slice"
              clipPath={`url(#${clipId})`}
            />
          </>
        );
      })()}

      {/* Caption (also outside mask) */}
      {style.frame && style.caption && (
        <text
          x={totalW / 2}
          y={framePad + size + captionH * 0.7}
          textAnchor="middle"
          fontFamily="ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto"
          fontSize={captionH * 0.6}
          fontWeight={600}
          fill={style.bgColor}
        >
          {style.caption}
        </text>
      )}
    </svg>
  );
}
