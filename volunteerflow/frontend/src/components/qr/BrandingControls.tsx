// volunteerflow/frontend/src/components/qr/BrandingControls.tsx
import { useRef } from 'react';
import { Upload, AlertTriangle } from 'lucide-react';
import type { BrandTemplate, DotShape, CornerShape, LogoSrc, Silhouette } from '@/lib/qrManager';
import { resolveQrStyleClient } from './resolveQrStyleClient';
import { DOT_SHAPES, DOT_SHAPE_LABELS, CORNER_SHAPE_LABELS } from './shapes';
import { scannabilityHint } from './scannabilityHint';
import BrandedQrCode from './BrandedQrCode';
import { SILHOUETTE_LABELS } from './silhouettes';

interface Props {
  value: Partial<BrandTemplate>;
  onChange: (next: Partial<BrandTemplate>) => void;
  /** When provided, used to render the `Org logo` preview thumbnail. */
  orgLogoUrl?: string;
}

const inputCls = 'w-full px-3 py-2.5 text-sm border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 rounded-lg focus:ring-2 focus:ring-primary-500 outline-none';

export default function BrandingControls({ value, onChange, orgLogoUrl = '' }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const v = value;

  function set<K extends keyof BrandTemplate>(key: K, val: BrandTemplate[K]) {
    onChange({ ...v, [key]: val });
  }

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      onChange({ ...v, logoSrc: 'custom', logoUrl: reader.result as string });
    };
    reader.readAsDataURL(file);
  }

  // Compute resolved style for hint
  const resolved = resolveQrStyleClient(v, orgLogoUrl);
  const hint = scannabilityHint(resolved);

  const dotShapes: DotShape[] = ['square', 'rounded', 'dots', 'classy'];
  const silhouettes: Silhouette[] = ['none', 'paw', 'heart', 'leaf', 'star', 'shield'];
  const cornerShapes: CornerShape[] = ['square', 'rounded', 'dots', 'leaf'];

  return (
    <div className="space-y-5">
      {/* Silhouette */}
      <div>
        <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-2 uppercase tracking-wide">Silhouette</label>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
          {silhouettes.map((sil) => {
            const isActive = (v.silhouette || 'none') === sil;
            return (
              <button
                key={sil}
                type="button"
                onClick={() => set('silhouette', sil)}
                className={`p-2 rounded-xl border-2 transition-all ${isActive
                  ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20'
                  : 'border-neutral-200 dark:border-neutral-700 hover:border-neutral-300'}`}
              >
                <BrandedQrCode
                  id={`sil-preview-${sil}`}
                  value="https://x"
                  size={64}
                  style={{ ...resolved, silhouette: sil, logoSrc: '', frame: false }}
                />
                <div className="text-[10px] mt-1 text-center font-medium text-neutral-600 dark:text-neutral-300">
                  {SILHOUETTE_LABELS[sil]}
                </div>
              </button>
            );
          })}
        </div>
        {(v.silhouette || 'none') !== 'none' && (
          <label className="flex items-center gap-2 mt-3 text-xs text-neutral-600 dark:text-neutral-400 cursor-pointer">
            <input
              type="checkbox"
              checked={!!v.silhouetteEmptyExtras}
              onChange={(e) => set('silhouetteEmptyExtras', e.target.checked)}
            />
            <span>Leave extras empty (e.g. paw toes blank instead of QR-noise filled)</span>
          </label>
        )}
      </div>

      {/* Module shape gallery */}
      <div>
        <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-2 uppercase tracking-wide">Module Shape</label>
        <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
          {dotShapes.map((shape) => {
            const isActive = (v.dotShape || 'rounded') === shape;
            const SVG = 48;
            const PAD = 6;
            const d = DOT_SHAPES[shape](PAD, PAD, SVG - PAD * 2);
            return (
              <button
                key={shape}
                type="button"
                onClick={() => set('dotShape', shape)}
                aria-label={DOT_SHAPE_LABELS[shape]}
                aria-pressed={isActive}
                className={`p-2 rounded-xl border-2 transition-all flex flex-col items-center ${isActive
                  ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20'
                  : 'border-neutral-200 dark:border-neutral-700 hover:border-neutral-300'}`}
              >
                <BrandedQrCode
                  id={`dot-preview-${shape}`}
                  value="https://x"
                  size={64}
                  style={{ ...resolved, dotShape: shape, logoSrc: '', frame: false }}
                />
                <div className="text-[10px] mt-1 text-center font-medium text-neutral-600 dark:text-neutral-300">
                  {DOT_SHAPE_LABELS[shape]}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Corner shape */}
      <div>
        <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-2 uppercase tracking-wide">Corner Shape</label>
        <div className="flex gap-2">
          {cornerShapes.map((shape) => (
            <button
              key={shape}
              type="button"
              onClick={() => set('cornerShape', shape)}
              className={`flex-1 py-2 rounded-lg border text-xs font-semibold transition-all ${
                (v.cornerShape || 'rounded') === shape
                  ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20 text-primary-600'
                  : 'border-neutral-200 dark:border-neutral-700 text-neutral-500'
              }`}
            >{CORNER_SHAPE_LABELS[shape]}</button>
          ))}
        </div>
      </div>

      {/* Colors */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1.5 uppercase tracking-wide">Foreground</label>
          <div className="flex items-center gap-2">
            <input type="color" value={v.fgColor || '#000000'} onChange={(e) => set('fgColor', e.target.value)} className="w-10 h-10 rounded-lg border cursor-pointer" />
            <input value={v.fgColor || '#000000'} onChange={(e) => set('fgColor', e.target.value)} className={inputCls + ' font-mono'} maxLength={7} />
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1.5 uppercase tracking-wide">Background</label>
          <div className="flex items-center gap-2">
            <input type="color" value={v.bgColor || '#ffffff'} onChange={(e) => set('bgColor', e.target.value)} className="w-10 h-10 rounded-lg border cursor-pointer" />
            <input value={v.bgColor || '#ffffff'} onChange={(e) => set('bgColor', e.target.value)} className={inputCls + ' font-mono'} maxLength={7} />
          </div>
        </div>
      </div>

      {/* Logo */}
      <div>
        <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-2 uppercase tracking-wide">Center Logo</label>
        <div className="flex gap-2 mb-2">
          {(['org', 'custom', 'none'] as LogoSrc[]).map((src) => (
            <button
              key={src}
              type="button"
              onClick={() => set('logoSrc', src)}
              className={`flex-1 py-2 rounded-lg border text-xs font-semibold ${
                (v.logoSrc || 'org') === src
                  ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20 text-primary-600'
                  : 'border-neutral-200 dark:border-neutral-700 text-neutral-500'
              }`}
            >{src === 'org' ? 'Org Logo' : src === 'custom' ? 'Upload' : 'None'}</button>
          ))}
        </div>
        {v.logoSrc === 'org' && !orgLogoUrl && (
          <p className="text-xs text-warning-600">No org logo set — upload one in Organization settings, or pick Upload here.</p>
        )}
        {v.logoSrc === 'custom' && (
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => fileRef.current?.click()} className="flex items-center gap-2 px-3 py-2 text-xs font-medium border border-neutral-300 dark:border-neutral-600 rounded-lg hover:bg-neutral-50 dark:hover:bg-neutral-700">
              <Upload className="w-3.5 h-3.5" /> {v.logoUrl ? 'Replace image' : 'Upload image'}
            </button>
            {v.logoUrl && <img src={v.logoUrl} alt="logo preview" className="w-8 h-8 object-contain rounded" />}
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onFile} />
          </div>
        )}
        {v.logoSrc !== 'none' && (
          <div className="mt-3">
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1 uppercase tracking-wide">Logo Size: {Math.round((v.logoSize ?? 0.15) * 100)}%</label>
            <input type="range" min={0.15} max={0.30} step={0.01} value={v.logoSize ?? 0.15} onChange={(e) => set('logoSize', parseFloat(e.target.value))} className="w-full" />
          </div>
        )}
      </div>

      {/* Frame */}
      <div>
        <label className="flex items-center gap-2 mb-2">
          <input type="checkbox" checked={!!v.frame} onChange={(e) => set('frame', e.target.checked)} />
          <span className="text-xs font-semibold text-neutral-600 dark:text-neutral-400 uppercase tracking-wide">Frame with caption</span>
        </label>
        {v.frame && (
          <div className="grid grid-cols-2 gap-3 pl-6">
            <div>
              <label className="block text-xs text-neutral-500 mb-1">Frame color</label>
              <div className="flex items-center gap-2">
                <input type="color" value={v.frameColor || '#000000'} onChange={(e) => set('frameColor', e.target.value)} className="w-8 h-8 rounded border cursor-pointer" />
                <input value={v.frameColor || '#000000'} onChange={(e) => set('frameColor', e.target.value)} className={inputCls + ' font-mono text-xs'} maxLength={7} />
              </div>
            </div>
            <div>
              <label className="block text-xs text-neutral-500 mb-1">Caption</label>
              <input value={v.caption || ''} onChange={(e) => set('caption', e.target.value)} placeholder="SCAN ME" maxLength={40} className={inputCls + ' text-xs'} />
            </div>
          </div>
        )}
      </div>

      {/* Scannability warning */}
      {hint === 'risky' && (
        <div className="flex items-start gap-2 p-3 bg-warning-50 dark:bg-warning-900/20 border border-warning-200 dark:border-warning-800 rounded-lg">
          <AlertTriangle className="w-4 h-4 text-warning-600 flex-shrink-0 mt-0.5" />
          <p className="text-xs text-warning-700 dark:text-warning-400">
            This combination of themed shape + large logo may be hard to scan. Consider reducing the logo size below 22% or switching to a simpler dot shape.
          </p>
        </div>
      )}
    </div>
  );
}
