# QR Style Presets Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let customers pick from 6 ready-made QR style presets in the `/qr` creator, persisted per-QR.

**Architecture:** A shared `QR_STYLE_PRESETS` catalog drives a gallery picker in `QrCreator`. The selected preset's `dotShape/cornerShape/fgColor/bgColor` flow into the live preview and the POST payload. The backend validates shapes via a new pure `sanitizeShape` helper and persists them on `qr_codes`; `resolveQrStyle` (unchanged) already gives per-QR fields priority over the org template, so every render surface stays consistent.

**Tech Stack:** Node/Express + Postgres (`pg`) backend, Jest tests; Next.js/React + TypeScript frontend.

---

## File Structure

- `volunteerflow/backend/src/lib/resolveQrStyle.js` — add `ALLOWED_DOT_SHAPES`, `ALLOWED_CORNER_SHAPES`, `sanitizeShape()` exports (pure, testable).
- `volunteerflow/backend/src/__tests__/resolveQrStyle.test.js` — add tests for `sanitizeShape`.
- `volunteerflow/backend/src/routes/qr.js` — persist `dot_shape`/`corner_shape` on POST; extend PATCH `fieldMap` for style fields.
- `volunteerflow/frontend/src/lib/qrManager.ts` — add `QrStylePreset` type + `QR_STYLE_PRESETS` catalog.
- `volunteerflow/frontend/src/pages/qr.tsx` — Style gallery in `QrCreator`; wire preview + payload.

---

## Task 1: Backend — shape-validation helper

**Files:**
- Modify: `volunteerflow/backend/src/lib/resolveQrStyle.js`
- Test: `volunteerflow/backend/src/__tests__/resolveQrStyle.test.js`

- [ ] **Step 1: Write the failing tests**

Append inside the existing top-level `describe` block (or add a new `describe`) in `resolveQrStyle.test.js`:

```js
const { sanitizeShape } = require('../lib/resolveQrStyle');

describe('sanitizeShape', () => {
  test('returns a valid dot shape unchanged', () => {
    expect(sanitizeShape('rounded', 'dot')).toBe('rounded');
    expect(sanitizeShape('classy', 'dot')).toBe('classy');
  });
  test('returns a valid corner shape unchanged', () => {
    expect(sanitizeShape('leaf', 'corner')).toBe('leaf');
  });
  test('returns null for an invalid shape', () => {
    expect(sanitizeShape('paw', 'dot')).toBeNull();      // paw is a silhouette, not a dot shape
    expect(sanitizeShape('classy', 'corner')).toBeNull(); // not a valid corner shape
    expect(sanitizeShape('', 'dot')).toBeNull();
    expect(sanitizeShape(undefined, 'corner')).toBeNull();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd volunteerflow/backend && npx jest resolveQrStyle -t sanitizeShape`
Expected: FAIL — `sanitizeShape is not a function`.

- [ ] **Step 3: Implement the helper**

In `resolveQrStyle.js`, add near the top (after `'use strict';`):

```js
const ALLOWED_DOT_SHAPES = new Set(['square', 'rounded', 'dots', 'classy']);
const ALLOWED_CORNER_SHAPES = new Set(['square', 'rounded', 'dots', 'leaf']);

/**
 * Validate a client-supplied shape value. Returns the value if allowed for the
 * given kind, else null (so the resolver falls back to template/default).
 * @param {*} value
 * @param {'dot'|'corner'} kind
 * @returns {string|null}
 */
function sanitizeShape(value, kind) {
  const set = kind === 'corner' ? ALLOWED_CORNER_SHAPES : ALLOWED_DOT_SHAPES;
  return typeof value === 'string' && set.has(value) ? value : null;
}
```

Update the bottom export from:

```js
module.exports = { resolveQrStyle, DEFAULT_STYLE };
```

to:

```js
module.exports = { resolveQrStyle, DEFAULT_STYLE, sanitizeShape, ALLOWED_DOT_SHAPES, ALLOWED_CORNER_SHAPES };
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `cd volunteerflow/backend && npx jest resolveQrStyle`
Expected: PASS (existing resolveQrStyle tests + new sanitizeShape tests).

- [ ] **Step 5: Commit**

```bash
git add volunteerflow/backend/src/lib/resolveQrStyle.js volunteerflow/backend/src/__tests__/resolveQrStyle.test.js
git commit -m "feat(qr): add sanitizeShape helper for per-QR style validation"
```

---

## Task 2: Backend — persist style on POST + PATCH

**Files:**
- Modify: `volunteerflow/backend/src/routes/qr.js`

- [ ] **Step 1: Import the helper**

In `qr.js`, change:

```js
  const { resolveQrStyle, DEFAULT_STYLE } = require('../lib/resolveQrStyle');
```

to:

```js
  const { resolveQrStyle, DEFAULT_STYLE, sanitizeShape } = require('../lib/resolveQrStyle');
```

- [ ] **Step 2: Persist dot_shape/corner_shape on POST**

In the `router.post('/codes', ...)` handler, just after the logo override block
(`const logoSize = ...`), add:

```js
      // Per-QR style preset overrides (fall back to org template when null).
      const dotShape = sanitizeShape(b.dotShape, 'dot');
      const cornerShape = sanitizeShape(b.cornerShape, 'corner');
```

Then change the INSERT. From:

```js
      const { rows } = await pool.query(
        `INSERT INTO qr_codes
           (id, org_id, name, type, content, display_value,
            fg_color, bg_color, style, size, include_margin, status, campaign_id,
            logo_src, logo_url, logo_size)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
         RETURNING *`,
        [id, req.orgId,
         (b.name || 'QR Code').slice(0, 200),
         qrType,
         effectiveContent,
         (b.displayValue || b.content).trim(),
         b.fgColor || '#1e3a5f',
         b.bgColor || '#ffffff',
         b.style    || 'rounded',
         Number.isInteger(b.size) ? b.size : 256,
         b.includeMargin !== false,
         b.status || 'active',
         b.campaignId || null,
         logoSrc,
         logoUrl,
         logoSize]
      );
```

to:

```js
      const { rows } = await pool.query(
        `INSERT INTO qr_codes
           (id, org_id, name, type, content, display_value,
            fg_color, bg_color, style, size, include_margin, status, campaign_id,
            logo_src, logo_url, logo_size, dot_shape, corner_shape)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
         RETURNING *`,
        [id, req.orgId,
         (b.name || 'QR Code').slice(0, 200),
         qrType,
         effectiveContent,
         (b.displayValue || b.content).trim(),
         (b.fgColor || '#1e3a5f').slice(0, 9),
         (b.bgColor || '#ffffff').slice(0, 9),
         b.style    || 'rounded',
         Number.isInteger(b.size) ? b.size : 256,
         b.includeMargin !== false,
         b.status || 'active',
         b.campaignId || null,
         logoSrc,
         logoUrl,
         logoSize,
         dotShape,
         cornerShape]
      );
```

- [ ] **Step 3: Allow style fields in PATCH**

In `router.patch('/codes/:id', ...)`, change the `fieldMap` + sanitizing loop. From:

```js
      const fieldMap = {
        name: 'name', status: 'status', campaignId: 'campaign_id',
        totalScans: 'total_scans', lastScannedAt: 'last_scanned_at',
        logoSrc: 'logo_src', logoUrl: 'logo_url', logoSize: 'logo_size',
      };
      for (const [jsKey, colKey] of Object.entries(fieldMap)) {
        if (req.body[jsKey] !== undefined) {
          let val = req.body[jsKey] ?? null;
          // Sanitize per-QR logo overrides.
          if (jsKey === 'logoSrc') val = ['org', 'custom', 'none'].includes(val) ? val : null;
          if (jsKey === 'logoUrl' && typeof val === 'string') val = val.slice(0, 2000000);
          if (jsKey === 'logoSize' && val != null) val = clampLogoSize(val);
          sets.push(`${colKey} = $${idx++}`);
          vals.push(val);
        }
      }
```

to:

```js
      const fieldMap = {
        name: 'name', status: 'status', campaignId: 'campaign_id',
        totalScans: 'total_scans', lastScannedAt: 'last_scanned_at',
        logoSrc: 'logo_src', logoUrl: 'logo_url', logoSize: 'logo_size',
        dotShape: 'dot_shape', cornerShape: 'corner_shape',
        fgColor: 'fg_color', bgColor: 'bg_color',
      };
      for (const [jsKey, colKey] of Object.entries(fieldMap)) {
        if (req.body[jsKey] !== undefined) {
          let val = req.body[jsKey] ?? null;
          // Sanitize per-QR overrides.
          if (jsKey === 'logoSrc') val = ['org', 'custom', 'none'].includes(val) ? val : null;
          if (jsKey === 'logoUrl' && typeof val === 'string') val = val.slice(0, 2000000);
          if (jsKey === 'logoSize' && val != null) val = clampLogoSize(val);
          if (jsKey === 'dotShape') val = sanitizeShape(val, 'dot');
          if (jsKey === 'cornerShape') val = sanitizeShape(val, 'corner');
          if ((jsKey === 'fgColor' || jsKey === 'bgColor') && typeof val === 'string') val = val.slice(0, 9);
          sets.push(`${colKey} = $${idx++}`);
          vals.push(val);
        }
      }
```

- [ ] **Step 4: Syntax-check + run the backend suite**

Run: `cd volunteerflow/backend && node --check src/routes/qr.js && npx jest resolveQrStyle`
Expected: `qr.js` parses; Jest PASS.

- [ ] **Step 5: Commit**

```bash
git add volunteerflow/backend/src/routes/qr.js
git commit -m "feat(qr): persist per-QR dot/corner shape + colors on create and update"
```

---

## Task 3: Frontend — preset catalog

**Files:**
- Modify: `volunteerflow/frontend/src/lib/qrManager.ts`

- [ ] **Step 1: Add the type + catalog**

In `qrManager.ts`, after the `LogoSrc` type declaration (line ~11), add:

```ts
export interface QrStylePreset {
  id: string;
  label: string;
  dotShape: DotShape;
  cornerShape: CornerShape;
  fgColor: string;
  bgColor: string;
}

/** Curated, scannable (dark-on-light) one-click styles for the QR creator. */
export const QR_STYLE_PRESETS: QrStylePreset[] = [
  { id: 'classic', label: 'Classic', dotShape: 'square',  cornerShape: 'square',  fgColor: '#000000', bgColor: '#ffffff' },
  { id: 'rounded', label: 'Rounded', dotShape: 'rounded', cornerShape: 'rounded', fgColor: '#1e3a5f', bgColor: '#ffffff' },
  { id: 'dots',    label: 'Dots',    dotShape: 'dots',    cornerShape: 'dots',    fgColor: '#1e3a5f', bgColor: '#ffffff' },
  { id: 'classy',  label: 'Classy',  dotShape: 'classy',  cornerShape: 'rounded', fgColor: '#111827', bgColor: '#ffffff' },
  { id: 'ocean',   label: 'Ocean',   dotShape: 'rounded', cornerShape: 'rounded', fgColor: '#0369a1', bgColor: '#f0f9ff' },
  { id: 'forest',  label: 'Forest',  dotShape: 'dots',    cornerShape: 'leaf',    fgColor: '#064e3b', bgColor: '#ffffff' },
];
```

- [ ] **Step 2: Type-check**

Run: `cd volunteerflow/frontend && npx tsc --noEmit -p tsconfig.json 2>&1 | grep qrManager`
Expected: no output (no new errors from qrManager.ts).

- [ ] **Step 3: Commit**

```bash
git add volunteerflow/frontend/src/lib/qrManager.ts
git commit -m "feat(qr): add QR_STYLE_PRESETS catalog"
```

---

## Task 4: Frontend — Style gallery in QrCreator

**Files:**
- Modify: `volunteerflow/frontend/src/pages/qr.tsx`

- [ ] **Step 1: Import the catalog**

Change the qrManager import to add `QR_STYLE_PRESETS`:

```ts
import {
  buildQrContent, CAMPAIGN_COLORS, QR_STYLE_PRESETS,
  type SavedQrCode, type QrType, type QrAnalyticsData,
  type Campaign, type CampaignStatus, type LogoSrc,
} from '@/lib/qrManager';
```

- [ ] **Step 2: Add style state in `QrCreator`**

Immediately after the existing logo state block (the line
`const logoFileRef = useRef<HTMLInputElement>(null);`), add:

```ts
  // Style preset (per-QR shapes + colors)
  const [styleId, setStyleId] = useState('rounded');
  const preset = QR_STYLE_PRESETS.find((p) => p.id === styleId) ?? QR_STYLE_PRESETS[0];
```

- [ ] **Step 3: Drive the live preview from the preset**

In the right-hand "Live Preview" `BrandedQrCode`, change the hardcoded style fields. From:

```tsx
            style={{
              dotShape: 'rounded',
              cornerShape: 'rounded',
              fgColor: '#1e3a5f',
              bgColor: '#ffffff',
              logoSrc: previewLogo,
              logoSize,
              frame: false,
              frameColor: '#1e3a5f',
              caption: '',
              silhouette: 'none',
              silhouetteEmptyExtras: false,
            }}
```

to:

```tsx
            style={{
              dotShape: preset.dotShape,
              cornerShape: preset.cornerShape,
              fgColor: preset.fgColor,
              bgColor: preset.bgColor,
              logoSrc: previewLogo,
              logoSize,
              frame: false,
              frameColor: preset.fgColor,
              caption: '',
              silhouette: 'none',
              silhouetteEmptyExtras: false,
            }}
```

- [ ] **Step 4: Send style in the save payload**

In `handleSave`, extend the `payload` object. From:

```ts
      const payload = {
        name: name.trim() || `${typeInfo.label} QR`,
        type, content, displayValue: destination,
        size: 256, includeMargin: true, status: 'active',
        campaignId: campaignId || undefined,
        logoSrc: logoChoice,
        logoUrl: logoChoice === 'custom' ? logoUrl : '',
        logoSize,
      };
```

to:

```ts
      const payload = {
        name: name.trim() || `${typeInfo.label} QR`,
        type, content, displayValue: destination,
        size: 256, includeMargin: true, status: 'active',
        campaignId: campaignId || undefined,
        logoSrc: logoChoice,
        logoUrl: logoChoice === 'custom' ? logoUrl : '',
        logoSize,
        dotShape: preset.dotShape,
        cornerShape: preset.cornerShape,
        fgColor: preset.fgColor,
        bgColor: preset.bgColor,
      };
```

- [ ] **Step 5: Add the Style gallery UI**

Insert this block in the left-hand form, immediately BEFORE the `{/* Center logo */}` block:

```tsx
        {/* Style preset */}
        <div>
          <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-2 uppercase tracking-wide">Style</label>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {QR_STYLE_PRESETS.map((p) => {
              const isActive = styleId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setStyleId(p.id)}
                  aria-pressed={isActive}
                  className={`p-2 rounded-xl border-2 transition-all flex flex-col items-center ${isActive
                    ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20'
                    : 'border-neutral-200 dark:border-neutral-700 hover:border-neutral-300'}`}
                >
                  <BrandedQrCode
                    id={`style-preview-${p.id}`}
                    value="https://x"
                    size={56}
                    style={{
                      dotShape: p.dotShape,
                      cornerShape: p.cornerShape,
                      fgColor: p.fgColor,
                      bgColor: p.bgColor,
                      logoSrc: '',
                      logoSize: 0.22,
                      frame: false,
                      frameColor: p.fgColor,
                      caption: '',
                      silhouette: 'none',
                      silhouetteEmptyExtras: false,
                    }}
                  />
                  <div className="text-[10px] mt-1 text-center font-medium text-neutral-600 dark:text-neutral-300">{p.label}</div>
                </button>
              );
            })}
          </div>
        </div>

```

- [ ] **Step 6: Type-check**

Run: `cd volunteerflow/frontend && npx tsc --noEmit -p tsconfig.json 2>&1 | grep "qr.tsx"`
Expected: no output. (A pre-existing `BrandedQrCode.tsx` "Cannot find module 'qrcode'" error is unrelated and may still appear — only `qr.tsx` lines matter here.)

- [ ] **Step 7: Commit**

```bash
git add volunteerflow/frontend/src/pages/qr.tsx
git commit -m "feat(qr): style preset gallery in QR creator"
```

---

## Task 5: Manual verification

- [ ] **Step 1: Start backend + frontend**

Run backend and frontend dev servers (per project README).

- [ ] **Step 2: Verify the gallery + persistence**

1. Open `/qr` → Create New.
2. Confirm the **Style** gallery shows 6 distinct previews; click each and watch the large preview change shapes/colors.
3. Pick `Dots`, enter a URL, Save.
4. In the All QR Codes list, confirm the saved card thumbnail renders the Dots style (proves backend persisted + `resolvedStyle` reflects it).
5. Download the code (PNG) and scan it with a phone → confirms it resolves through the redirect.

- [ ] **Step 3: No code changes expected.** If a render mismatch appears between preview and saved card, the likely cause is the POST payload or `resolveBatch` precedence — re-check Task 2 Step 2 and Task 4 Step 4.

---

## Self-Review Notes

- **Spec coverage:** Preset catalog (Task 3), creator gallery + preview (Task 4), POST/PATCH persistence (Task 2), validation (Task 1), testing (Tasks 1 + 5). All spec sections covered.
- **Type consistency:** `dotShape`/`cornerShape`/`fgColor`/`bgColor` payload keys match the PATCH `fieldMap` and POST body reads (`b.dotShape`, `b.cornerShape`). `sanitizeShape(value, kind)` signature is consistent across Tasks 1 and 2. `QrStylePreset` fields match usage in `qr.tsx`.
- **No schema task:** columns + migrations already exist (verified in `db.js`).
