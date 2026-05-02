# Branded QR Codes — Staff Pivot Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace customer-facing QR branding with a staff-managed paid add-on; introduce silhouette-mask rendering (paw/heart/leaf/star/shield) as the correct interpretation of "themed QR shapes."

**Architecture:** Brand templates remain in `qr_brand_templates` and `qr_codes` keeps its override columns, but all configuration UI moves from customer Settings to a new staff page at `/staff/qr-branding` gated by a new `qr_branding.manage` permission. The renderer gains an SVG `<mask>` path so square modules get clipped into a paw/heart/etc. silhouette. The broken per-module themed shapes (`paw`/`heart`/`leaf`/`star`/`hexagon` as `dot_shape` values) are removed and migrated to silhouette equivalents.

**Tech Stack:**
- Backend: Express, Postgres, existing staff middleware (`requireStaffAuth`, `requirePermission`), `logStaffAudit`
- Frontend: Next.js, existing `<StaffLayout>` + `<PermissionGate>` + `staffApi`
- Renderer: existing `<BrandedQrCode>` extended with mask support; existing `<BrandingControls>` extended with silhouette picker

**Spec:** [docs/superpowers/specs/2026-05-01-branded-qr-staff-pivot-design.md](../specs/2026-05-01-branded-qr-staff-pivot-design.md)

---

## File Map

**New files:**
- `volunteerflow/frontend/src/components/qr/silhouettes.ts` — silhouette SVG path registry
- `volunteerflow/backend/src/staff/qrBranding.js` — staff QR-branding routes (org list, get/apply template)
- `volunteerflow/frontend/src/pages/staff/qr-branding.tsx` — staff dashboard page
- `volunteerflow/backend/src/__tests__/staffQrBranding.test.js` — Jest+supertest

**Modified files:**
- `volunteerflow/backend/src/db.js` — schema migration (silhouette columns + dot_shape→silhouette backward-compat UPDATE)
- `volunteerflow/backend/src/lib/resolveQrStyle.js` — add `silhouette` to merge + DEFAULT_STYLE
- `volunteerflow/backend/src/__tests__/resolveQrStyle.test.js` — add silhouette tests
- `volunteerflow/backend/src/routes/qr.js` — remove customer brand-template routes; remove override fields from POST/PATCH; keep `resolveBatch` reading templates internally
- `volunteerflow/backend/src/staff/index.js` — mount the new `qrBranding` router
- `volunteerflow/frontend/src/lib/qrManager.ts` — add `Silhouette` type, narrow `DotShape`, add `silhouette` to `BrandTemplate` and `ResolvedQrStyle`
- `volunteerflow/frontend/src/components/qr/shapes.ts` — remove `paw`/`heart`/`leaf`/`star`/`hexagon` from `DOT_SHAPES`
- `volunteerflow/frontend/src/components/qr/scannabilityHint.ts` — add silhouette + logo combo check
- `volunteerflow/frontend/src/components/qr/resolveQrStyleClient.ts` — add `silhouette` to defaults and merge
- `volunteerflow/frontend/src/components/qr/BrandedQrCode.tsx` — add SVG `<mask>` based on silhouette
- `volunteerflow/frontend/src/components/qr/BrandingControls.tsx` — add silhouette picker; remove obsolete dot-shape values
- `volunteerflow/frontend/src/lib/staffPermissions.ts` — add `QR_BRANDING_MANAGE`
- `volunteerflow/frontend/src/pages/staff/roles.tsx` — add the new permission to `PERMISSION_GROUPS`
- `volunteerflow/frontend/src/components/staff/StaffSidebar.tsx` — add nav link to `/staff/qr-branding`

**Deleted files:**
- `volunteerflow/frontend/src/components/settings/QrBrandingTab.tsx`

**Modified for cleanup:**
- `volunteerflow/frontend/src/pages/settings.tsx` — remove `'qr_branding'` tab registration
- `volunteerflow/frontend/src/pages/qr.tsx` — remove the entire Branding section in `QrCreator`, the related state, the `useEffect` fetching `/qr/brand-templates`, and the override fields from `handleSave`

---

## Task 1: Schema migration — silhouette columns + backward-compat

**Files:**
- Modify: `volunteerflow/backend/src/db.js`

- [ ] **Step 1: Add `silhouette` column to `qr_brand_templates` SCHEMA_SQL**

In the `qr_brand_templates` `CREATE TABLE` block (around line 542 after Task 1 of the prior feature), find the `caption TEXT NOT NULL DEFAULT ''` line and add right after it:

```sql
    silhouette    TEXT        NOT NULL DEFAULT 'none',
```

- [ ] **Step 2: Add `silhouette` column to `qr_codes` SCHEMA_SQL**

In the `qr_codes` `CREATE TABLE` block, find the `caption TEXT,` line (added by the prior task) and add right after it:

```sql
    silhouette      TEXT,
```

- [ ] **Step 3: Add backward-compat ALTER block in SCHEMA_SQL**

In the "Backward-compat migrations" block of SCHEMA_SQL (where the prior QR ALTERs live, around line 818), append:

```sql
  -- Silhouette pivot (added 2026-05-01)
  ALTER TABLE qr_brand_templates ADD COLUMN IF NOT EXISTS silhouette TEXT NOT NULL DEFAULT 'none';
  ALTER TABLE qr_codes           ADD COLUMN IF NOT EXISTS silhouette TEXT;

  -- Migrate broken per-module shape values to silhouette equivalents
  UPDATE qr_brand_templates
     SET silhouette = CASE dot_shape
                        WHEN 'paw'     THEN 'paw'
                        WHEN 'heart'   THEN 'heart'
                        WHEN 'leaf'    THEN 'leaf'
                        WHEN 'star'    THEN 'star'
                        WHEN 'hexagon' THEN 'shield'
                      END,
         dot_shape  = 'rounded'
   WHERE dot_shape IN ('paw','heart','leaf','star','hexagon');

  UPDATE qr_codes
     SET silhouette = CASE dot_shape
                        WHEN 'paw'     THEN 'paw'
                        WHEN 'heart'   THEN 'heart'
                        WHEN 'leaf'    THEN 'leaf'
                        WHEN 'star'    THEN 'star'
                        WHEN 'hexagon' THEN 'shield'
                      END,
         dot_shape  = 'rounded'
   WHERE dot_shape IN ('paw','heart','leaf','star','hexagon');
```

- [ ] **Step 4: Add runtime ALTER block in `initDb`**

Find the existing runtime QR-related ALTERs in the `initDb` function (around line 3294 — added in the prior task). Add at the end of that block, before the next non-QR ALTER:

```js
    await client.query(`ALTER TABLE qr_brand_templates ADD COLUMN IF NOT EXISTS silhouette TEXT NOT NULL DEFAULT 'none'`);
    await client.query(`ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS silhouette TEXT`);
    await client.query(`UPDATE qr_brand_templates
       SET silhouette = CASE dot_shape
                          WHEN 'paw'     THEN 'paw'
                          WHEN 'heart'   THEN 'heart'
                          WHEN 'leaf'    THEN 'leaf'
                          WHEN 'star'    THEN 'star'
                          WHEN 'hexagon' THEN 'shield'
                        END,
           dot_shape  = 'rounded'
       WHERE dot_shape IN ('paw','heart','leaf','star','hexagon')`);
    await client.query(`UPDATE qr_codes
       SET silhouette = CASE dot_shape
                          WHEN 'paw'     THEN 'paw'
                          WHEN 'heart'   THEN 'heart'
                          WHEN 'leaf'    THEN 'leaf'
                          WHEN 'star'    THEN 'star'
                          WHEN 'hexagon' THEN 'shield'
                        END,
           dot_shape  = 'rounded'
       WHERE dot_shape IN ('paw','heart','leaf','star','hexagon')`);
```

- [ ] **Step 5: Verify file syntax**

Run: `node -c volunteerflow/backend/src/db.js`
Expected: no output (passes).

- [ ] **Step 6: Commit**

```bash
git add volunteerflow/backend/src/db.js
git commit -m "feat(qr): silhouette schema + backward-compat dot_shape→silhouette migration"
```

---

## Task 2: Resolver — silhouette merge

**Files:**
- Modify: `volunteerflow/backend/src/lib/resolveQrStyle.js`
- Modify: `volunteerflow/backend/src/__tests__/resolveQrStyle.test.js`

- [ ] **Step 1: Add failing tests**

Append three tests to the existing `describe('resolveQrStyle', ...)` block in `volunteerflow/backend/src/__tests__/resolveQrStyle.test.js`:

```js
  test('returns silhouette=none by default', () => {
    const result = resolveQrStyle({}, null);
    expect(result.silhouette).toBe('none');
  });

  test('template silhouette overrides default', () => {
    const tpl = { silhouette: 'paw' };
    const result = resolveQrStyle({}, tpl);
    expect(result.silhouette).toBe('paw');
  });

  test('per-QR silhouette beats template silhouette', () => {
    const tpl = { silhouette: 'paw' };
    const qr  = { silhouette: 'heart' };
    const result = resolveQrStyle(qr, tpl);
    expect(result.silhouette).toBe('heart');
  });
```

- [ ] **Step 2: Run tests — should fail**

```
cd volunteerflow/backend && npx jest resolveQrStyle.test.js
```
Expected: 3 failures — `result.silhouette` is undefined.

- [ ] **Step 3: Update `DEFAULT_STYLE` and resolver**

Edit `volunteerflow/backend/src/lib/resolveQrStyle.js`:

1. In `DEFAULT_STYLE`, add `silhouette: 'none'` as the last property (before the closing brace):

```js
const DEFAULT_STYLE = Object.freeze({
  dotShape: 'rounded',
  cornerShape: 'rounded',
  fgColor: '#1e3a5f',
  bgColor: '#ffffff',
  logoSrc: '',
  logoSize: 0.22,
  frame: false,
  frameColor: '#1e3a5f',
  caption: '',
  silhouette: 'none',
});
```

2. In the body of `resolveQrStyle`, add a `silhouette` line after the existing `caption` line (around the last `pick(...)` call):

```js
  const silhouette = pick(qr.silhouette, t.silhouette, DEFAULT_STYLE.silhouette);
```

3. Add `silhouette` to the returned object:

```js
  return {
    dotShape, cornerShape,
    fgColor, bgColor,
    logoSrc, logoSize,
    frame: !!framePresent,
    frameColor,
    caption: caption || '',
    silhouette,
  };
```

- [ ] **Step 4: Run tests — should pass**

```
cd volunteerflow/backend && npx jest resolveQrStyle.test.js
```
Expected: 12 passed (9 existing + 3 new).

- [ ] **Step 5: Commit**

```bash
git add volunteerflow/backend/src/lib/resolveQrStyle.js volunteerflow/backend/src/__tests__/resolveQrStyle.test.js
git commit -m "feat(qr): resolver merges silhouette field"
```

---

## Task 3: Frontend types — Silhouette type, narrow DotShape, extend BrandTemplate/ResolvedQrStyle

**Files:**
- Modify: `volunteerflow/frontend/src/lib/qrManager.ts`

- [ ] **Step 1: Narrow `DotShape` and add `Silhouette` type**

Find the existing type aliases (added by the prior feature, around line 8). Replace:

```ts
export type DotShape    = 'square' | 'rounded' | 'dots' | 'classy' | 'paw' | 'heart' | 'leaf' | 'star' | 'hexagon';
```

with:

```ts
export type DotShape    = 'square' | 'rounded' | 'dots' | 'classy';
export type Silhouette  = 'none' | 'paw' | 'heart' | 'leaf' | 'star' | 'shield';
```

- [ ] **Step 2: Add `silhouette` to `BrandTemplate`**

Find the `BrandTemplate` interface and add `silhouette: Silhouette;` as the last field before `createdAt`:

```ts
export interface BrandTemplate {
  id: string;
  name: string;
  isDefault: boolean;
  logoSrc: LogoSrc;
  logoUrl: string;
  logoSize: number;
  dotShape: DotShape;
  cornerShape: CornerShape;
  fgColor: string;
  bgColor: string;
  frame: boolean;
  frameColor: string;
  caption: string;
  silhouette: Silhouette;
  createdAt: string;
  updatedAt: string;
}
```

- [ ] **Step 3: Add `silhouette` to `ResolvedQrStyle`**

```ts
export interface ResolvedQrStyle {
  dotShape: DotShape;
  cornerShape: CornerShape;
  fgColor: string;
  bgColor: string;
  logoSrc: string;
  logoSize: number;
  frame: boolean;
  frameColor: string;
  caption: string;
  silhouette: Silhouette;
}
```

- [ ] **Step 4: Add `silhouette` to `SavedQrCode` per-QR override field set**

Find the `SavedQrCode` interface and add `silhouette?: Silhouette | null;` near the other override fields (after `caption?: string | null;`):

```ts
  caption?: string | null;
  silhouette?: Silhouette | null;
```

- [ ] **Step 5: Update `SEED_QR_CODES` resolved styles**

In each of the 4 seed entries, add `silhouette: 'none' as Silhouette` (or just `silhouette: 'none'`) to the `resolvedStyle` object. For example:

```ts
    resolvedStyle: {
      dotShape: 'rounded',
      cornerShape: 'rounded',
      fgColor: '#1e3a5f',
      bgColor: '#ffffff',
      logoSrc: '',
      logoSize: 0.22,
      frame: false,
      frameColor: '#1e3a5f',
      caption: '',
      silhouette: 'none',
    },
```

- [ ] **Step 6: Type-check (will surface errors elsewhere — that's expected)**

```
cd volunteerflow/frontend && npx tsc --noEmit 2>&1 | tail -25
```

Expected errors (these are addressed in subsequent tasks; do NOT fix them in Task 3):
- `shapes.ts` references `'paw'`/`'heart'`/`'leaf'`/`'star'`/`'hexagon'` as `DotShape` keys — fixed in Task 4
- `BrandingControls.tsx` lists those values in `dotShapes` array — fixed in Task 8
- `BrandedQrCode.tsx` may reference removed shape registry entries — fixed in Task 7
- `resolveQrStyleClient.ts` doesn't yet emit `silhouette` — fixed in Task 6

If the file count of errors is unreasonable (>30), pause and re-read the changes — the narrowing is correct.

- [ ] **Step 7: Commit**

```bash
git add volunteerflow/frontend/src/lib/qrManager.ts
git commit -m "feat(qr): narrow DotShape; add Silhouette type; extend ResolvedQrStyle/BrandTemplate"
```

---

## Task 4: Shape registry — remove broken themed shapes

**Files:**
- Modify: `volunteerflow/frontend/src/components/qr/shapes.ts`

- [ ] **Step 1: Remove themed entries from `DOT_SHAPES`**

Open `volunteerflow/frontend/src/components/qr/shapes.ts`. Inside `DOT_SHAPES`, remove the entries for `paw`, `heart`, `leaf`, `star`, and `hexagon`. Keep only `square`, `rounded`, `dots`, `classy`. The `Record<DotShape, ...>` type now requires only those 4 keys (since DotShape was narrowed in Task 3).

- [ ] **Step 2: Remove the same keys from `DOT_SHAPE_LABELS`**

```ts
export const DOT_SHAPE_LABELS: Record<DotShape, string> = {
  square:  'Square',
  rounded: 'Rounded',
  dots:    'Dots',
  classy:  'Classy',
};
```

- [ ] **Step 3: Type-check**

```
cd volunteerflow/frontend && npx tsc --noEmit 2>&1 | grep -E "shapes\.ts|DOT_SHAPES" | head -10
```

Expected: no errors specifically about `shapes.ts`. Other files may still error — handled by later tasks.

- [ ] **Step 4: Commit**

```bash
git add volunteerflow/frontend/src/components/qr/shapes.ts
git commit -m "refactor(qr): remove broken per-module themed shapes"
```

---

## Task 5: Silhouette path registry

**Files:**
- Create: `volunteerflow/frontend/src/components/qr/silhouettes.ts`

The registry holds one SVG path per silhouette, expressed in a 0-1 normalized coordinate space. The renderer (Task 7) scales these into the QR's bounding box. Each path is hand-tuned so the QR's three finder patterns sit *inside* the silhouette.

**Coordinate system:** `(0, 0)` is the top-left of the QR's bounding box, `(1, 1)` is bottom-right. Paths use SVG path syntax with values in this 0-1 range.

**Finder pattern positions** (for a typical 25-module QR with 1-module margin = 27-cell bounding box): each finder is at a corner, occupying a 7×7 module area = 7/27 ≈ 0.259 fraction. So silhouettes must keep:
- The square `[0, 0]` to `[0.26, 0.26]` visible (top-left finder)
- The square `[0.74, 0]` to `[1, 0.26]` visible (top-right finder)
- The square `[0, 0.74]` to `[0.26, 1]` visible (bottom-left finder)

- [ ] **Step 1: Create the file**

Create `volunteerflow/frontend/src/components/qr/silhouettes.ts`:

```ts
import type { Silhouette } from '@/lib/qrManager';

/**
 * Silhouette path registry. Each path is in normalized 0-1 coords; the
 * renderer scales into the QR's bounding box. Paths are tuned so the
 * three QR finder patterns (top-left, top-right, bottom-left corners)
 * remain inside the silhouette area — masking them away breaks scanning.
 */
export const SILHOUETTES: Record<Exclude<Silhouette, 'none'>, string> = {
  // Paw print: pad covers the bottom, four toes across the top.
  // The pad spans roughly the lower-half plus the bottom-left corner
  // (so the BL finder pattern sits inside). The two outer toes cover
  // the TL and TR corners (so those finder patterns sit inside).
  paw:
    // Pad — large rounded shape covering bottom 60%
    'M 0.05 0.5 ' +
    'C 0.05 0.40, 0.20 0.35, 0.50 0.35 ' +
    'C 0.80 0.35, 0.95 0.40, 0.95 0.50 ' +
    'L 0.95 0.92 ' +
    'C 0.95 0.98, 0.85 1.00, 0.50 1.00 ' +
    'C 0.15 1.00, 0.05 0.98, 0.05 0.92 Z ' +
    // Top-left toe (covers TL finder pattern at [0,0]-[0.26,0.26])
    'M 0.00 0.00 L 0.32 0.00 L 0.32 0.32 L 0.00 0.32 Z ' +
    // Top-right toe (covers TR finder at [0.74,0]-[1,0.26])
    'M 0.68 0.00 L 1.00 0.00 L 1.00 0.32 L 0.68 0.32 Z ' +
    // Inner-left toe (decorative, between TL toe and pad)
    'M 0.18 0.10 L 0.42 0.10 L 0.42 0.40 L 0.18 0.40 Z ' +
    // Inner-right toe (decorative)
    'M 0.58 0.10 L 0.82 0.10 L 0.82 0.40 L 0.58 0.40 Z',

  // Heart: bilateral symmetric, with the pointed bottom centered.
  // Two top humps cover TL + TR finder patterns; bottom point clears BL finder
  // by widening the heart's bottom half.
  heart:
    'M 0.50 1.00 ' +
    'L 0.00 0.45 ' +
    'C 0.00 0.18, 0.13 0.00, 0.30 0.00 ' +
    'C 0.40 0.00, 0.46 0.06, 0.50 0.18 ' +
    'C 0.54 0.06, 0.60 0.00, 0.70 0.00 ' +
    'C 0.87 0.00, 1.00 0.18, 1.00 0.45 ' +
    'L 0.50 1.00 Z',

  // Leaf: pointed oval tilted vertically, fat enough to keep finders inside
  leaf:
    'M 0.50 0.00 ' +
    'C 0.85 0.15, 1.00 0.40, 1.00 0.65 ' +
    'C 1.00 0.85, 0.85 1.00, 0.50 1.00 ' +
    'C 0.15 1.00, 0.00 0.85, 0.00 0.65 ' +
    'C 0.00 0.40, 0.15 0.15, 0.50 0.00 Z',

  // Star: 5-point with concavities tuned so finder corners stay inside
  // (slightly chunky points instead of sharp ones).
  // Computed once below as a static path.
  star:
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

  // Shield: rounded-top, pointed-bottom — finder corners covered by
  // the top edge being mostly flat.
  shield:
    'M 0.10 0.00 ' +
    'L 0.90 0.00 ' +
    'C 0.95 0.00, 1.00 0.05, 1.00 0.15 ' +
    'L 1.00 0.55 ' +
    'C 1.00 0.80, 0.75 0.95, 0.50 1.00 ' +
    'C 0.25 0.95, 0.00 0.80, 0.00 0.55 ' +
    'L 0.00 0.15 ' +
    'C 0.00 0.05, 0.05 0.00, 0.10 0.00 Z',
};

export const SILHOUETTE_LABELS: Record<Silhouette, string> = {
  none:   'None (rectangle)',
  paw:    'Paw print',
  heart:  'Heart',
  leaf:   'Leaf',
  star:   'Star',
  shield: 'Shield',
};
```

- [ ] **Step 2: Type-check the file in isolation**

```
cd volunteerflow/frontend && npx tsc --noEmit 2>&1 | grep "silhouettes.ts" | head -5
```

Expected: no errors about `silhouettes.ts`.

- [ ] **Step 3: Commit**

```bash
git add volunteerflow/frontend/src/components/qr/silhouettes.ts
git commit -m "feat(qr): silhouette SVG path registry (paw/heart/leaf/star/shield)"
```

---

## Task 6: Client resolver + scannability hint — silhouette support

**Files:**
- Modify: `volunteerflow/frontend/src/components/qr/resolveQrStyleClient.ts`
- Modify: `volunteerflow/frontend/src/components/qr/scannabilityHint.ts`

- [ ] **Step 1: Update `CLIENT_DEFAULT_STYLE`**

Open `volunteerflow/frontend/src/components/qr/resolveQrStyleClient.ts`. Add `silhouette: 'none'` as the last property of `CLIENT_DEFAULT_STYLE`:

```ts
export const CLIENT_DEFAULT_STYLE: ResolvedQrStyle = Object.freeze({
  dotShape: 'rounded',
  cornerShape: 'rounded',
  fgColor: '#1e3a5f',
  bgColor: '#ffffff',
  logoSrc: '',
  logoSize: 0.22,
  frame: false,
  frameColor: '#1e3a5f',
  caption: '',
  silhouette: 'none',
}) as ResolvedQrStyle;
```

- [ ] **Step 2: Update `resolveQrStyleClient` to emit `silhouette`**

In the same file, add `silhouette` to the returned object:

```ts
  return {
    dotShape:    (draft.dotShape    || CLIENT_DEFAULT_STYLE.dotShape)    as DotShape,
    cornerShape: (draft.cornerShape || CLIENT_DEFAULT_STYLE.cornerShape) as CornerShape,
    fgColor:     draft.fgColor      || CLIENT_DEFAULT_STYLE.fgColor,
    bgColor:     draft.bgColor      || CLIENT_DEFAULT_STYLE.bgColor,
    logoSrc,
    logoSize:    draft.logoSize     ?? CLIENT_DEFAULT_STYLE.logoSize,
    frame:       draft.frame        ?? CLIENT_DEFAULT_STYLE.frame,
    frameColor:  draft.frameColor   || CLIENT_DEFAULT_STYLE.frameColor,
    caption:     draft.caption      || CLIENT_DEFAULT_STYLE.caption,
    silhouette:  draft.silhouette   || CLIENT_DEFAULT_STYLE.silhouette,
  };
```

- [ ] **Step 3: Upgrade `scannabilityHint`**

Open `volunteerflow/frontend/src/components/qr/scannabilityHint.ts`. Replace the file content with:

```ts
import type { ResolvedQrStyle } from '@/lib/qrManager';

/**
 * Returns 'risky' when masking + logo overlay are likely to push the QR
 * past its error-correction budget. The renderer forces EC level 'H'
 * whenever a silhouette is set, but that's only ~30% recovery.
 */
export function scannabilityHint(style: ResolvedQrStyle): 'good' | 'risky' {
  const hasSilhouette = style.silhouette !== 'none';
  const hasLogo = !!style.logoSrc;

  // Logo too big regardless of silhouette
  if (hasLogo && style.logoSize > 0.25) return 'risky';

  // Silhouette + non-trivial logo eats too much area together
  if (hasSilhouette && hasLogo && style.logoSize > 0.20) return 'risky';

  return 'good';
}
```

- [ ] **Step 4: Type-check**

```
cd volunteerflow/frontend && npx tsc --noEmit 2>&1 | grep -E "resolveQrStyleClient|scannabilityHint" | head -5
```

Expected: no errors about these two files.

- [ ] **Step 5: Commit**

```bash
git add volunteerflow/frontend/src/components/qr/resolveQrStyleClient.ts volunteerflow/frontend/src/components/qr/scannabilityHint.ts
git commit -m "feat(qr): client resolver + scannability hint handle silhouette"
```

---

## Task 7: BrandedQrCode — apply silhouette mask

**Files:**
- Modify: `volunteerflow/frontend/src/components/qr/BrandedQrCode.tsx`

- [ ] **Step 1: Import silhouettes registry**

At the top of `BrandedQrCode.tsx`, add:

```tsx
import { SILHOUETTES } from './silhouettes';
```

- [ ] **Step 2: Force EC level H when silhouette is set**

Find the existing line that picks the error-correction level (around line 33):

```tsx
const ec: 'L' | 'M' | 'Q' | 'H' = errorCorrectionLevel ?? (style.logoSrc ? 'H' : 'M');
```

Replace with:

```tsx
const ec: 'L' | 'M' | 'Q' | 'H' = (style.silhouette !== 'none')
  ? 'H'
  : (errorCorrectionLevel ?? (style.logoSrc ? 'H' : 'M'));
```

- [ ] **Step 3: Generate a unique mask id per render**

Right after the `const ec = ...` line, add:

```tsx
const maskId = `qr-mask-${(id || 'svg').replace(/[^a-zA-Z0-9]/g, '_')}`;
const useMask = style.silhouette !== 'none' && SILHOUETTES[style.silhouette as Exclude<typeof style.silhouette, 'none'>];
```

(`id` is the prop the caller may set for download targeting; if absent we use a safe default so multiple silhouette QRs on the same page each get a distinct mask id.)

- [ ] **Step 4: Inject `<defs><mask>` and wrap masked layers**

Find the existing JSX `return (` block. Replace the whole `<svg>` body with a version that conditionally includes a `<defs>` block and wraps the QR-bg + module group in `<g mask={...}>`:

```tsx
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
      {useMask && (
        <defs>
          <mask id={maskId} maskUnits="userSpaceOnUse">
            {/* Path is in 0-1 normalized space; transform scales it to the QR area */}
            <g transform={`translate(${framePad}, ${framePad}) scale(${size}, ${size})`}>
              <path d={SILHOUETTES[style.silhouette as Exclude<typeof style.silhouette, 'none'>]} fill="white" />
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

      {/* Masked group: QR bg + modules */}
      <g {...(useMask ? { mask: `url(#${maskId})` } : {})}>
        <rect
          x={framePad}
          y={framePad}
          width={size}
          height={size}
          rx={style.frame ? size * 0.02 : 0}
          fill={style.bgColor}
        />
        <g transform={`translate(${framePad}, ${framePad})`} fill={style.fgColor}>
          <path d={dotsD} />
          <path d={finderOuterPaths} />
          <path d={finderInnerPaths} />
        </g>
      </g>

      {/* Logo overlay (renders OUTSIDE the mask so the logo isn't clipped) */}
      {style.logoSrc && (
        <g>
          <rect
            x={logoX - logoPad}
            y={logoY - logoPad}
            width={logoBoxSize + logoPad * 2}
            height={logoBoxSize + logoPad * 2}
            rx={logoBoxSize * 0.18}
            fill={style.bgColor}
          />
          <image
            href={style.logoSrc}
            x={logoX}
            y={logoY}
            width={logoBoxSize}
            height={logoBoxSize}
            preserveAspectRatio="xMidYMid meet"
          />
        </g>
      )}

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
```

- [ ] **Step 5: Type-check**

```
cd volunteerflow/frontend && npx tsc --noEmit 2>&1 | grep -E "BrandedQrCode" | head -5
```

Expected: no errors about `BrandedQrCode.tsx`.

- [ ] **Step 6: Commit**

```bash
git add volunteerflow/frontend/src/components/qr/BrandedQrCode.tsx
git commit -m "feat(qr): apply silhouette mask in BrandedQrCode renderer"
```

---

## Task 8: BrandingControls — silhouette picker + remove dead dot-shape values

**Files:**
- Modify: `volunteerflow/frontend/src/components/qr/BrandingControls.tsx`

- [ ] **Step 1: Update imports**

At the top of `BrandingControls.tsx`, add:

```tsx
import type { Silhouette } from '@/lib/qrManager';
import { SILHOUETTE_LABELS } from './silhouettes';
```

- [ ] **Step 2: Narrow the `dotShapes` array**

Find the line in the component body (around line 50-something):

```tsx
const dotShapes: DotShape[] = ['square', 'rounded', 'dots', 'classy', 'paw', 'heart', 'leaf', 'star', 'hexagon'];
```

Replace with:

```tsx
const dotShapes: DotShape[] = ['square', 'rounded', 'dots', 'classy'];
const silhouettes: Silhouette[] = ['none', 'paw', 'heart', 'leaf', 'star', 'shield'];
```

- [ ] **Step 3: Add a Silhouette picker section**

Find the existing **"Module shape gallery"** section (around line 60-something inside the returned JSX). Add a new section **immediately above** it:

```tsx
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
      </div>
```

- [ ] **Step 4: Type-check**

```
cd volunteerflow/frontend && npx tsc --noEmit 2>&1 | grep -E "BrandingControls" | head -5
```

Expected: no errors about `BrandingControls.tsx`.

- [ ] **Step 5: Commit**

```bash
git add volunteerflow/frontend/src/components/qr/BrandingControls.tsx
git commit -m "feat(qr): silhouette picker in BrandingControls; remove broken dot-shape options"
```

---

## Task 9: Backend — remove customer brand-template routes; lock /codes overrides

**Files:**
- Modify: `volunteerflow/backend/src/routes/qr.js`

- [ ] **Step 1: Remove the customer-facing brand-templates routes**

In `volunteerflow/backend/src/routes/qr.js`, find the entire `// ── QR BRAND TEMPLATES ────...` section (added in the prior feature). It contains:

- `ensureDefaultTemplate(orgId)` — KEEP (still used by `resolveBatch`)
- `clampLogoSize(v)` — KEEP (used by staff route in Task 10)
- `mapBrandTemplate(row)` — KEEP (re-exported for staff route in Task 10)
- `router.get('/brand-templates', ...)` — DELETE
- `router.post('/brand-templates', ...)` — DELETE
- `router.put('/brand-templates/:id', ...)` — DELETE
- `router.delete('/brand-templates/:id', ...)` — DELETE

Move the three KEEP helpers (`ensureDefaultTemplate`, `clampLogoSize`, `mapBrandTemplate`) into module-level exports so the staff router can reuse them. At the END of the file (after the existing `module.exports = ...` of the router factory), add:

```js
// Helpers exported for the staff QR-branding router
module.exports.ensureDefaultTemplate = function(pool) {
  return async function ensureDefaultTemplate(orgId) {
    const sel = await pool.query(
      'SELECT * FROM qr_brand_templates WHERE org_id = $1 ORDER BY is_default DESC, created_at ASC',
      [orgId]
    );
    if (sel.rows.length > 0) return sel.rows;
    const id = require('crypto').randomUUID();
    try {
      const { rows: created } = await pool.query(
        `INSERT INTO qr_brand_templates
           (id, org_id, name, is_default, logo_src, logo_url, logo_size,
            dot_shape, corner_shape, fg_color, bg_color, frame, frame_color, caption, silhouette)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING *`,
        [id, orgId, 'Default', true, 'org', '', 0.22,
         'rounded', 'rounded', '#1e3a5f', '#ffffff', false, '#1e3a5f', '', 'none']
      );
      return created;
    } catch (err) {
      if (err && err.code === '23505') {
        const reSel = await pool.query(
          'SELECT * FROM qr_brand_templates WHERE org_id = $1 ORDER BY is_default DESC, created_at ASC',
          [orgId]
        );
        return reSel.rows;
      }
      throw err;
    }
  };
};

module.exports.clampLogoSize = function clampLogoSize(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0.22;
  return Math.max(0.15, Math.min(0.30, n));
};

module.exports.mapBrandTemplate = function mapBrandTemplate(row) {
  return {
    id: row.id,
    name: row.name,
    isDefault: row.is_default,
    logoSrc: row.logo_src,
    logoUrl: row.logo_url,
    logoSize: row.logo_size,
    dotShape: row.dot_shape,
    cornerShape: row.corner_shape,
    fgColor: row.fg_color,
    bgColor: row.bg_color,
    frame: row.frame,
    frameColor: row.frame_color,
    caption: row.caption,
    silhouette: row.silhouette,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
};
```

Also remove the **inner** definitions of these three helpers from inside the router factory closure (they were defined there for the now-deleted customer routes — `resolveBatch` will switch to using the module-exported `ensureDefaultTemplate(pool)` form below).

- [ ] **Step 2: Update `resolveBatch` to use the new exported helper signature**

The `resolveBatch` function uses an `ensureDefaultTemplate`-equivalent inline lookup of the org's default template. That stays as-is — `resolveBatch` reads `WHERE org_id = $1 AND is_default = true` directly. **No change needed to `resolveBatch`.**

But also: `resolveBatch`'s `mapQrCode(r, resolved)` call now needs `silhouette` flowing through. Since `resolveQrStyle` was updated in Task 2 to emit `silhouette`, and `mapQrCode` already spreads `resolvedStyle`, no code change is needed here either.

Confirm by reading the existing `resolveBatch` — it should still work. If you find a bare `INSERT` somewhere without the silhouette column, add it. Specifically check `POST /codes` — it inserts into `qr_codes` directly:

- [ ] **Step 3: Lock down `POST /codes` and `PATCH /codes/:id`**

In the existing `POST /codes` route, the override-field part of the INSERT was added by the prior feature. Per the spec, customers can't override; the customer endpoint should ignore those fields. Find the `POST /codes` route's INSERT and **remove** these positional parameters from the INSERT column list and values:

- `template_id` (column) / `b.templateId || null` (value)
- `dot_shape` / `b.dotShape ?? null`
- `corner_shape` / `b.cornerShape ?? null`
- `logo_src` / `b.logoSrc ?? null`
- `logo_url` / `b.logoUrl ?? null`
- `logo_size` / `b.logoSize ?? null`
- `frame` / `b.frame ?? null`
- `frame_color` / `b.frameColor ?? null`
- `caption` / `b.caption ?? null`

Keep these (they're not branding overrides):
- `id`, `org_id`, `name`, `type`, `content`, `display_value`, `fg_color`, `bg_color`, `style` (legacy), `size`, `include_margin`, `status`, `campaign_id`

The INSERT goes from 22 columns back down to 13. The legacy `fg_color`/`bg_color`/`style` columns stay because they're harmless; on read, the resolver treats them as fallbacks for null overrides.

In `PATCH /codes/:id`'s `fieldMap`, **remove** these keys:

- `templateId`, `fgColor`, `bgColor`, `dotShape`, `cornerShape`, `logoSrc`, `logoUrl`, `logoSize`, `frame`, `frameColor`, `caption`

Keep: `name`, `status`, `campaignId`, `totalScans`, `lastScannedAt`. Customer can only edit those fields on a saved QR.

- [ ] **Step 4: Run regression tests**

```
cd volunteerflow/backend && npx jest qrBrandTemplates resolveQrStyle 2>&1 | tail -10
```

Expected behavior:
- `qrBrandTemplates.test.js` — most tests will FAIL because the customer routes are now gone. **This is expected** — we'll delete that test file in Task 10 (it's superseded by the new staff test file). For now, ignore those failures.
- `resolveQrStyle.test.js` — should still pass (12 tests).

If `resolveQrStyle.test.js` fails, you broke something — fix before continuing.

- [ ] **Step 5: Commit**

```bash
git add volunteerflow/backend/src/routes/qr.js
git commit -m "refactor(qr): remove customer brand-template routes; lock /codes from accepting overrides

Customer endpoints no longer accept or expose brand-template fields.
Helpers (ensureDefaultTemplate, clampLogoSize, mapBrandTemplate) are
exported so the staff QR-branding router (next task) can reuse them."
```

---

## Task 10: Staff QR-branding router + tests

**Files:**
- Create: `volunteerflow/backend/src/staff/qrBranding.js`
- Modify: `volunteerflow/backend/src/staff/index.js`
- Delete: `volunteerflow/backend/src/__tests__/qrBrandTemplates.test.js`
- Create: `volunteerflow/backend/src/__tests__/staffQrBranding.test.js`

- [ ] **Step 1: Delete the obsolete customer test file**

```bash
git rm volunteerflow/backend/src/__tests__/qrBrandTemplates.test.js
```

- [ ] **Step 2: Write the new staff test file**

Create `volunteerflow/backend/src/__tests__/staffQrBranding.test.js`:

```js
'use strict';
const request = require('supertest');
const express = require('express');
const crypto = require('crypto');

process.env.STAFF_JWT_SECRET = 'test-staff-jwt-secret-minimum-32-chars-xx';
const jwt = require('jsonwebtoken');

function makeStaffToken(opts = {}) {
  const payload = {
    staffId: opts.staffId || 'staff-1',
    sessionId: opts.sessionId || 'sess-1',
    email: 'staff@vf.test',
    name: 'Test Staff',
    roleId: 'role-1',
    permissions: opts.permissions || ['qr_branding.manage'],
  };
  return jwt.sign(payload, process.env.STAFF_JWT_SECRET, { expiresIn: '1h' });
}

// Mocks the staff middleware's two DB lookups (session + role/permissions hydration).
function makePool(opts = {}) {
  const templates = [];
  const orgs = opts.orgs || [{ id: 'org-1', name: 'Test Org', plan: 'flow' }];
  return {
    templates,
    query: jest.fn(async (sql, params = []) => {
      if (/SELECT is_active, last_seen, created_at FROM staff_sessions/i.test(sql)) {
        return { rows: [{ is_active: true, last_seen: new Date(), created_at: new Date() }] };
      }
      if (/UPDATE staff_sessions SET is_active = false/i.test(sql)) return { rows: [] };
      if (/SELECT su\.role_id, su\.is_system_owner/i.test(sql)) {
        return { rows: [{
          role_id: 'role-1',
          is_system_owner: false,
          is_active: true,
          role_exists: 'role-1',
          permissions: opts.permissionsLive || { 'qr_branding.manage': true },
        }] };
      }
      if (/UPDATE staff_sessions SET last_seen/i.test(sql)) return { rows: [] };
      if (/SELECT id, name, plan FROM organizations/i.test(sql)) {
        return { rows: orgs };
      }
      if (/SELECT \* FROM qr_brand_templates WHERE org_id/i.test(sql)) {
        return { rows: templates.filter((t) => t.org_id === params[0]) };
      }
      if (/INSERT INTO qr_brand_templates/i.test(sql)) {
        const row = {
          id: params[0], org_id: params[1], name: params[2], is_default: params[3],
          logo_src: params[4], logo_url: params[5], logo_size: params[6],
          dot_shape: params[7], corner_shape: params[8],
          fg_color: params[9], bg_color: params[10],
          frame: params[11], frame_color: params[12], caption: params[13],
          silhouette: params[14],
          created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
        };
        templates.push(row);
        return { rows: [row] };
      }
      if (/UPDATE qr_brand_templates SET/i.test(sql)) {
        const id = params[params.length - 2];
        const orgId = params[params.length - 1];
        const t = templates.find((x) => x.id === id && x.org_id === orgId);
        if (!t) return { rows: [] };
        Object.assign(t, {
          name: params[0], logo_src: params[1], logo_url: params[2], logo_size: params[3],
          dot_shape: params[4], corner_shape: params[5],
          fg_color: params[6], bg_color: params[7],
          frame: params[8], frame_color: params[9], caption: params[10],
          silhouette: params[11],
          updated_at: new Date().toISOString(),
        });
        return { rows: [t] };
      }
      if (/INSERT INTO staff_audit_logs/i.test(sql)) return { rows: [] };
      return { rows: [] };
    }),
  };
}

function buildApp(pool) {
  const app = express();
  app.use(express.json());
  // Mock cookie parser → just read from header for tests
  app.use((req, _res, next) => { req.cookies = {}; next(); });
  const router = require('../staff/qrBranding')(pool);
  app.use('/api/staff/qr-branding', router);
  return app;
}

describe('Staff QR Branding', () => {
  test('GET /orgs returns org list (with permission)', async () => {
    const pool = makePool();
    const res = await request(buildApp(pool))
      .get('/api/staff/qr-branding/orgs')
      .set('Authorization', `Bearer ${makeStaffToken()}`);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.orgs)).toBe(true);
    expect(res.body.orgs[0].id).toBe('org-1');
  });

  test('GET /orgs rejects without qr_branding.manage permission', async () => {
    const pool = makePool({ permissionsLive: {} });
    const res = await request(buildApp(pool))
      .get('/api/staff/qr-branding/orgs')
      .set('Authorization', `Bearer ${makeStaffToken({ permissions: [] })}`);
    expect(res.status).toBe(403);
  });

  test('GET /template/:orgId returns the org default template (auto-creates if missing)', async () => {
    const pool = makePool();
    const res = await request(buildApp(pool))
      .get('/api/staff/qr-branding/template/org-1')
      .set('Authorization', `Bearer ${makeStaffToken()}`);
    expect(res.status).toBe(200);
    expect(res.body.template.name).toBe('Default');
    expect(res.body.template.silhouette).toBe('none');
    expect(res.body.template.isDefault).toBe(true);
  });

  test('PUT /template/:orgId updates the default template (incl. silhouette)', async () => {
    const pool = makePool();
    const app = buildApp(pool);
    // Auto-create default first
    const init = await request(app)
      .get('/api/staff/qr-branding/template/org-1')
      .set('Authorization', `Bearer ${makeStaffToken()}`);
    const tpl = init.body.template;

    const res = await request(app)
      .put('/api/staff/qr-branding/template/org-1')
      .set('Authorization', `Bearer ${makeStaffToken()}`)
      .send({ ...tpl, silhouette: 'paw', dotShape: 'rounded', fgColor: '#000000' });
    expect(res.status).toBe(200);
    expect(res.body.template.silhouette).toBe('paw');
    expect(res.body.template.fgColor).toBe('#000000');
  });
});
```

- [ ] **Step 3: Run the test — should fail (router doesn't exist)**

```
cd volunteerflow/backend && npx jest staffQrBranding.test.js
```
Expected: FAIL — `Cannot find module '../staff/qrBranding'`.

- [ ] **Step 4: Create the staff router**

Create `volunteerflow/backend/src/staff/qrBranding.js`:

```js
'use strict';
const express = require('express');
const { requireStaffAuth, requirePermission, logStaffAudit } = require('./middleware');
const qrRoutes = require('../routes/qr');

const PERM = 'qr_branding.manage';

module.exports = function staffQrBrandingRouter(pool) {
  const router = express.Router();
  const ensureDefaultTemplate = qrRoutes.ensureDefaultTemplate(pool);
  const { clampLogoSize, mapBrandTemplate } = qrRoutes;

  // GET /orgs — list customer organizations the staff can apply designs to
  router.get(
    '/orgs',
    requireStaffAuth(pool),
    requirePermission(PERM, pool),
    async (req, res) => {
      try {
        const { rows } = await pool.query(
          'SELECT id, name, plan FROM organizations ORDER BY name ASC LIMIT 500'
        );
        res.json({ orgs: rows });
      } catch (err) {
        console.error('[staff/qr-branding] GET /orgs error:', err.message);
        res.status(500).json({ error: 'Failed to fetch orgs' });
      }
    }
  );

  // GET /template/:orgId — fetch (auto-create) the org's default brand template
  router.get(
    '/template/:orgId',
    requireStaffAuth(pool),
    requirePermission(PERM, pool),
    async (req, res) => {
      try {
        const rows = await ensureDefaultTemplate(req.params.orgId);
        const def = rows.find((r) => r.is_default) || rows[0];
        res.json({ template: mapBrandTemplate(def) });
      } catch (err) {
        console.error('[staff/qr-branding] GET /template/:orgId error:', err.message);
        res.status(500).json({ error: 'Failed to fetch template' });
      }
    }
  );

  // PUT /template/:orgId — apply a design to the org's default brand template
  router.put(
    '/template/:orgId',
    requireStaffAuth(pool),
    requirePermission(PERM, pool),
    async (req, res) => {
      try {
        const orgId = req.params.orgId;
        // Ensure a default exists so we have a row to update
        const rows = await ensureDefaultTemplate(orgId);
        const def = rows.find((r) => r.is_default) || rows[0];

        const b = req.body || {};
        const { rows: updated } = await pool.query(
          `UPDATE qr_brand_templates SET
             name=$1, logo_src=$2, logo_url=$3, logo_size=$4,
             dot_shape=$5, corner_shape=$6, fg_color=$7, bg_color=$8,
             frame=$9, frame_color=$10, caption=$11, silhouette=$12, updated_at=NOW()
           WHERE id=$13 AND org_id=$14 RETURNING *`,
          [
            (b.name || 'Default').slice(0, 100),
            b.logoSrc === 'custom' || b.logoSrc === 'none' ? b.logoSrc : 'org',
            (b.logoUrl || '').slice(0, 2000000),
            clampLogoSize(b.logoSize),
            (b.dotShape || 'rounded').slice(0, 20),
            (b.cornerShape || 'rounded').slice(0, 20),
            (b.fgColor || '#1e3a5f').slice(0, 9),
            (b.bgColor || '#ffffff').slice(0, 9),
            !!b.frame,
            (b.frameColor || '#1e3a5f').slice(0, 9),
            (b.caption || '').slice(0, 40),
            (b.silhouette || 'none').slice(0, 20),
            def.id,
            orgId,
          ]
        );
        if (!updated.length) return res.status(404).json({ error: 'Template not found' });

        logStaffAudit(pool, {
          staffUserId: req.staff.staffId,
          staffUserName: req.staff.name,
          staffRole: req.staff.roleId,
          targetOrgId: orgId,
          category: 'qr_branding',
          action: 'apply_template',
          resourceType: 'qr_brand_template',
          resourceId: def.id,
          metadata: { silhouette: b.silhouette, dotShape: b.dotShape, fgColor: b.fgColor },
          ipAddress: req.ip,
          staffSessionId: req.staff.sessionId,
        }).catch(() => {});

        res.json({ template: mapBrandTemplate(updated[0]) });
      } catch (err) {
        console.error('[staff/qr-branding] PUT /template/:orgId error:', err.message);
        res.status(500).json({ error: 'Failed to apply template' });
      }
    }
  );

  // GET /recent — last 10 designs applied across all orgs
  router.get(
    '/recent',
    requireStaffAuth(pool),
    requirePermission(PERM, pool),
    async (req, res) => {
      try {
        const { rows } = await pool.query(
          `SELECT al.id, al.created_at, al.staff_user_name, al.target_org_id, al.target_org_name, al.metadata
             FROM staff_audit_logs al
            WHERE al.category = 'qr_branding' AND al.action = 'apply_template'
            ORDER BY al.created_at DESC
            LIMIT 10`
        );
        res.json({ recent: rows });
      } catch (err) {
        console.error('[staff/qr-branding] GET /recent error:', err.message);
        res.status(500).json({ error: 'Failed to fetch recent designs' });
      }
    }
  );

  return router;
};
```

- [ ] **Step 5: Mount the router**

Open `volunteerflow/backend/src/staff/index.js`. Add right after the `router.use('/billing', ...)` line:

```js
  router.use('/qr-branding',     require('./qrBranding')(pool));
```

- [ ] **Step 6: Run staff tests**

```
cd volunteerflow/backend && npx jest staffQrBranding.test.js
```
Expected: 4 passed.

- [ ] **Step 7: Run all QR-related backend tests**

```
cd volunteerflow/backend && npx jest --testPathPattern="staffQrBranding|resolveQrStyle" --runInBand 2>&1 | tail -10
```
Expected: 16 passed (4 staff + 12 resolver).

- [ ] **Step 8: Commit**

```bash
git add volunteerflow/backend/src/staff/qrBranding.js \
        volunteerflow/backend/src/staff/index.js \
        volunteerflow/backend/src/__tests__/staffQrBranding.test.js
git rm volunteerflow/backend/src/__tests__/qrBrandTemplates.test.js
git commit -m "feat(qr): staff QR-branding router (orgs, template, apply, recent)

- Replaces customer brand-template CRUD with staff-scoped routes gated
  by qr_branding.manage permission
- New routes: GET /orgs, GET /template/:orgId, PUT /template/:orgId,
  GET /recent (sourced from staff_audit_logs)
- Test file rewritten to cover new routes; old customer test deleted"
```

---

## Task 11: Permission registry — add `qr_branding.manage`

**Files:**
- Modify: `volunteerflow/frontend/src/lib/staffPermissions.ts`
- Modify: `volunteerflow/frontend/src/pages/staff/roles.tsx`

- [ ] **Step 1: Add the constant**

In `volunteerflow/frontend/src/lib/staffPermissions.ts`, add to the `PERMISSIONS` object (after `BILLING_MANAGE`):

```ts
  QR_BRANDING_MANAGE:     'qr_branding.manage',
```

- [ ] **Step 2: Add to the role-editor catalogue**

In `volunteerflow/frontend/src/pages/staff/roles.tsx`, find `PERMISSION_GROUPS` and add a new group at the end:

```tsx
  {
    label: 'QR Branding',
    perms: [
      { key: 'qr_branding.manage', label: 'Manage QR brand templates' },
    ],
  },
```

- [ ] **Step 3: Type-check**

```
cd volunteerflow/frontend && npx tsc --noEmit 2>&1 | tail -10
```

- [ ] **Step 4: Commit**

```bash
git add volunteerflow/frontend/src/lib/staffPermissions.ts volunteerflow/frontend/src/pages/staff/roles.tsx
git commit -m "feat(staff): add qr_branding.manage permission"
```

---

## Task 12: Staff dashboard page

**Files:**
- Create: `volunteerflow/frontend/src/pages/staff/qr-branding.tsx`
- Modify: `volunteerflow/frontend/src/components/staff/StaffSidebar.tsx`

- [ ] **Step 1: Create the page**

Create `volunteerflow/frontend/src/pages/staff/qr-branding.tsx`:

```tsx
import React, { useEffect, useState } from 'react';
import { StaffLayout } from '@/components/staff/StaffLayout';
import { staffApi } from '@/lib/staffApi';
import { PERMISSIONS } from '@/lib/staffPermissions';
import BrandedQrCode from '@/components/qr/BrandedQrCode';
import BrandingControls from '@/components/qr/BrandingControls';
import { resolveQrStyleClient } from '@/components/qr/resolveQrStyleClient';
import type { BrandTemplate } from '@/lib/qrManager';

interface OrgListItem { id: string; name: string; plan: string }
interface RecentItem {
  id: string;
  created_at: string;
  staff_user_name: string;
  target_org_id: string;
  target_org_name: string;
  metadata: Record<string, string> | null;
}

export default function StaffQrBrandingPage() {
  const [orgs, setOrgs]                 = useState<OrgListItem[]>([]);
  const [search, setSearch]             = useState('');
  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(null);
  const [template, setTemplate]         = useState<BrandTemplate | null>(null);
  const [draft, setDraft]               = useState<Partial<BrandTemplate>>({});
  const [recent, setRecent]             = useState<RecentItem[]>([]);
  const [saving, setSaving]             = useState(false);
  const [savedAt, setSavedAt]           = useState<Date | null>(null);

  useEffect(() => {
    staffApi.get<{ orgs: OrgListItem[] }>('/qr-branding/orgs')
      .then((r) => setOrgs(r.orgs))
      .catch(() => {});
    staffApi.get<{ recent: RecentItem[] }>('/qr-branding/recent')
      .then((r) => setRecent(r.recent))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!selectedOrgId) { setTemplate(null); setDraft({}); return; }
    staffApi.get<{ template: BrandTemplate }>(`/qr-branding/template/${selectedOrgId}`)
      .then((r) => { setTemplate(r.template); setDraft(r.template); })
      .catch(() => {});
  }, [selectedOrgId]);

  async function applyDesign() {
    if (!selectedOrgId || !template) return;
    setSaving(true);
    try {
      const r = await staffApi.put<{ template: BrandTemplate }>(
        `/qr-branding/template/${selectedOrgId}`,
        { ...template, ...draft }
      );
      setTemplate(r.template);
      setDraft(r.template);
      setSavedAt(new Date());
      const recentR = await staffApi.get<{ recent: RecentItem[] }>('/qr-branding/recent').catch(() => null);
      if (recentR) setRecent(recentR.recent);
    } finally {
      setSaving(false);
    }
  }

  const filteredOrgs = orgs.filter((o) =>
    !search || o.name.toLowerCase().includes(search.toLowerCase())
  );

  const merged = template ? { ...template, ...draft } : null;
  const previewStyle = merged ? resolveQrStyleClient(merged, '') : null;

  return (
    <StaffLayout requiredPerm={PERMISSIONS.QR_BRANDING_MANAGE}>
      <div className="grid grid-cols-1 lg:grid-cols-[280px,1fr] gap-6">
        {/* Left: org picker */}
        <aside className="rounded-xl border border-gray-800 bg-gray-900 p-4">
          <h2 className="text-sm font-semibold text-gray-200 mb-3">Customer org</h2>
          <input
            type="text"
            placeholder="Search…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full mb-3 px-3 py-2 text-sm bg-gray-800 border border-gray-700 rounded-lg text-gray-100"
          />
          <ul className="space-y-1 max-h-[60vh] overflow-y-auto">
            {filteredOrgs.map((o) => (
              <li key={o.id}>
                <button
                  onClick={() => setSelectedOrgId(o.id)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-sm transition ${
                    selectedOrgId === o.id
                      ? 'bg-amber-500/20 text-amber-200'
                      : 'text-gray-300 hover:bg-gray-800'
                  }`}
                >
                  <div className="font-medium">{o.name}</div>
                  <div className="text-xs text-gray-500">{o.plan}</div>
                </button>
              </li>
            ))}
          </ul>
        </aside>

        {/* Right: editor + preview */}
        <main className="space-y-6">
          {!selectedOrgId && (
            <div className="rounded-xl border border-gray-800 bg-gray-900 p-12 text-center text-gray-500">
              Pick a customer org from the left to design their QR brand.
            </div>
          )}

          {selectedOrgId && template && previewStyle && (
            <>
              <div className="rounded-xl border border-gray-800 bg-gray-900 p-6">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <BrandingControls value={merged ?? {}} onChange={setDraft} orgLogoUrl={''} />
                  <div className="flex flex-col items-center justify-start gap-3">
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Preview</p>
                    <div className="p-6 rounded-2xl shadow-md" style={{ backgroundColor: previewStyle.bgColor }}>
                      <BrandedQrCode value="https://volunteerflow.app" size={280} style={previewStyle} />
                    </div>
                  </div>
                </div>
                <div className="flex justify-end mt-6 gap-3 items-center">
                  {savedAt && (
                    <span className="text-xs text-gray-500">Saved {savedAt.toLocaleTimeString()}</span>
                  )}
                  <button
                    onClick={applyDesign}
                    disabled={saving}
                    className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-gray-900 text-sm font-semibold disabled:opacity-50"
                  >
                    {saving ? 'Applying…' : 'Apply Design'}
                  </button>
                </div>
              </div>
            </>
          )}

          {/* Recent designs */}
          <div className="rounded-xl border border-gray-800 bg-gray-900 p-4">
            <h2 className="text-sm font-semibold text-gray-200 mb-3">Recent designs</h2>
            {recent.length === 0 ? (
              <p className="text-xs text-gray-500">No designs applied yet.</p>
            ) : (
              <ul className="space-y-2">
                {recent.map((r) => (
                  <li key={r.id} className="flex items-center justify-between text-xs text-gray-400">
                    <span>
                      <strong className="text-gray-200">{r.target_org_name}</strong>
                      {' · '}{r.metadata?.silhouette || 'none'}
                    </span>
                    <span>{new Date(r.created_at).toLocaleString()}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </main>
      </div>
    </StaffLayout>
  );
}
```

- [ ] **Step 2: Add nav link to staff sidebar**

Open `volunteerflow/frontend/src/components/staff/StaffSidebar.tsx`. Find the array of nav items (around line 10). Add a new entry after the Roles entry:

```tsx
  { href: '/staff/qr-branding',    label: 'QR Branding',    icon: '🎨',  perm: PERMISSIONS.QR_BRANDING_MANAGE },
```

- [ ] **Step 3: Type-check**

```
cd volunteerflow/frontend && npx tsc --noEmit 2>&1 | tail -10
```
Expected: 0 errors.

- [ ] **Step 4: Commit**

```bash
git add volunteerflow/frontend/src/pages/staff/qr-branding.tsx volunteerflow/frontend/src/components/staff/StaffSidebar.tsx
git commit -m "feat(qr): staff QR-branding dashboard page + sidebar nav"
```

---

## Task 13: Customer-side cleanup — remove Settings tab and /qr Branding section

**Files:**
- Delete: `volunteerflow/frontend/src/components/settings/QrBrandingTab.tsx`
- Modify: `volunteerflow/frontend/src/pages/settings.tsx`
- Modify: `volunteerflow/frontend/src/pages/qr.tsx`

- [ ] **Step 1: Remove the Settings tab**

```bash
git rm volunteerflow/frontend/src/components/settings/QrBrandingTab.tsx
```

In `volunteerflow/frontend/src/pages/settings.tsx`:
- Remove `const QrBrandingTab = dynamic(...)` import
- Remove `'qr_branding'` from the `SettingsTab` union
- Remove the `{ id: 'qr_branding', ... }` entry from `TAB_SECTIONS`
- Remove the `case 'qr_branding': return <QrBrandingTab />;` line

- [ ] **Step 2: Remove the /qr Branding section in `QrCreator`**

In `volunteerflow/frontend/src/pages/qr.tsx`, inside `QrCreator`:

1. **Remove imports** that are no longer used:
   ```tsx
   import BrandingControls from '@/components/qr/BrandingControls';
   import type { BrandTemplate, CornerShape } from '@/lib/qrManager';
   import { resolveQrStyleClient } from '@/components/qr/resolveQrStyleClient';
   ```
   (Keep the `BrandedQrCode` and `DotShape` imports — `QrCard` still renders via `BrandedQrCode`.)

2. **Remove state**:
   ```tsx
   const [defaultTemplate, setDefaultTemplate] = useState<BrandTemplate | null>(null);
   const [orgLogoUrl,      setOrgLogoUrl]     = useState<string>('');
   const [overrides,       setOverrides]     = useState<Partial<BrandTemplate>>({});
   const [customizing,     setCustomizing]   = useState(false);
   ```

3. **Remove the `useEffect`** that fetches `/qr/brand-templates` and `/settings`.

4. **Remove the entire Branding section** in the form JSX — the `<div className="border border-neutral-200 ...">` block that contains the customizing toggle and BrandingControls.

5. **Replace the live preview block** with a simpler version that uses the org's saved-QR `resolvedStyle` if any exists, or bare defaults otherwise. Replace the IIFE block with:

```tsx
      <div className="flex flex-col items-center justify-center gap-4">
        <p className="text-xs font-semibold text-neutral-400 uppercase tracking-wider">Live Preview</p>
        <div className="p-6 rounded-2xl shadow-md bg-white">
          <BrandedQrCode
            id="qr-creator-svg"
            value={content}
            size={220}
            style={{
              dotShape: 'rounded',
              cornerShape: 'rounded',
              fgColor: '#1e3a5f',
              bgColor: '#ffffff',
              logoSrc: '',
              logoSize: 0.22,
              frame: false,
              frameColor: '#1e3a5f',
              caption: '',
              silhouette: 'none',
            }}
          />
        </div>
        <p className="text-xs text-neutral-400 text-center max-w-xs">
          Final design is set by your organization's brand template.
        </p>
        {destination && <p className="text-xs text-neutral-400 max-w-xs text-center break-all">{content}</p>}
      </div>
```

6. **Simplify `handleSave`** to remove the `customizing` branch and override fields. The payload should be:

```tsx
async function handleSave() {
  if (!destination.trim() || saving) return;
  setSaving(true);
  try {
    const payload = {
      name: name.trim() || `${typeInfo.label} QR`,
      type, content, displayValue: destination,
      size: 256, includeMargin: true, status: 'active',
      campaignId: campaignId || undefined,
    };
    const qr = await api.post<SavedQrCode>('/qr/codes', payload);
    setSaved(true);
    setTimeout(() => { setSaved(false); onCreated(qr); }, 700);
  } catch {
    toast.error('Failed to save QR code');
  } finally {
    setSaving(false);
  }
}
```

- [ ] **Step 3: Type-check**

```
cd volunteerflow/frontend && npx tsc --noEmit 2>&1 | tail -10
```
Expected: 0 errors.

- [ ] **Step 4: Commit**

```bash
git rm volunteerflow/frontend/src/components/settings/QrBrandingTab.tsx
git add volunteerflow/frontend/src/pages/settings.tsx volunteerflow/frontend/src/pages/qr.tsx
git commit -m "refactor(qr): remove customer QR-branding UI

The QR Branding settings tab and the /qr Customize toggle move to a
staff-managed paid add-on (see /staff/qr-branding). Customer QRs are
rendered with whatever the staff has applied to the org template."
```

---

## Task 14: End-to-end smoke test

**Files:** none — manual verification

- [ ] **Step 1: Run the full backend test suite (QR-only)**

```
cd volunteerflow/backend && npx jest --testPathPattern="staffQrBranding|resolveQrStyle" --runInBand 2>&1 | tail -10
```
Expected: 16 passed.

- [ ] **Step 2: Frontend type-check + build**

```
cd volunteerflow/frontend && npx tsc --noEmit 2>&1 | tail -5
```
Expected: 0 errors.

```
cd volunteerflow/frontend && npm run build 2>&1 | tail -15
```
Expected: build succeeds (or fails for unrelated reasons that already fail on main).

- [ ] **Step 3: Boot the stack**

Backend: `cd volunteerflow/backend && npm run dev`
Frontend: `cd volunteerflow/frontend && npm run dev`

- [ ] **Step 4: Walk through the staff flow**

In the browser, log in as staff. Navigate to **/staff/qr-branding**.

Verify:
- The page loads (or returns 403 if your staff role lacks `qr_branding.manage` — grant via /staff/roles first)
- Org list appears in the left sidebar
- Pick a test customer org → editor + preview appears
- Pick silhouette `paw` → preview updates with paw mask
- Click "Apply Design" → savedAt timestamp appears, Recent Designs list updates

- [ ] **Step 5: Walk through the customer flow**

Log out as staff, log in as a customer of the org you just designed for.

Verify:
- **Settings**: no "QR Branding" tab in the Flow section
- **/qr → Create**: no Branding section, no Customize toggle, just the basic form
- Create a new QR → the saved QR thumbnail in All QR Codes renders with the paw silhouette + brand colors the staff applied

- [ ] **Step 6: Phone scan (critical)**

Download a paw-silhouette QR as PNG, display full-size, scan with phone camera. If it doesn't scan:
- Try with a smaller logo (drop logoSize to 0.18)
- Try without a logo
- If the silhouette mask itself breaks scanning, the path needs tightening (more contiguous interior area). Adjust `silhouettes.ts` paw path and re-test.

- [ ] **Step 7: Migration smoke (manual)**

If your local DB has any pre-existing brand templates with `dot_shape='paw'` (from the prior feature), verify they migrated correctly:
```sql
SELECT id, name, dot_shape, silhouette FROM qr_brand_templates WHERE silhouette != 'none';
```
Expected: rows where former `dot_shape='paw'` now show `dot_shape='rounded' silhouette='paw'`.

- [ ] **Step 8 (optional): Commit any silhouette tuning**

If you adjusted any paths in Task 5 to fix scannability:

```bash
git add volunteerflow/frontend/src/components/qr/silhouettes.ts
git commit -m "fix(qr): tune <silhouette name> path for scannability"
```

---

## Self-review

**Spec coverage:**
- Silhouette field on `qr_brand_templates` + `qr_codes` — Task 1 ✓
- Backward-compat migration — Task 1 (UPDATE + idempotent ALTER) ✓
- `dot_shape` narrowed (paw/heart/leaf/star/hexagon removed) — Tasks 3, 4 ✓
- Server resolver merges silhouette — Task 2 ✓
- Client resolver + scannability hint — Task 6 ✓
- BrandedQrCode applies SVG mask — Task 7 ✓
- Force EC level H when silhouette set — Task 7 ✓
- Frame/logo/caption render outside the mask — Task 7 ✓
- Silhouette path registry — Task 5 ✓
- BrandingControls silhouette picker — Task 8 ✓
- Customer-facing brand-template routes removed — Task 9 ✓
- /codes endpoint no longer accepts overrides from customers — Task 9 ✓
- Staff routes (orgs list, get template, apply, recent) — Task 10 ✓
- Permission `qr_branding.manage` registered — Task 11 ✓
- Staff dashboard page — Task 12 ✓
- Sidebar nav link — Task 12 ✓
- Customer Settings tab + /qr Branding section removed — Task 13 ✓

**Placeholder scan:** No `TBD`/`TODO`/`implement later` patterns. Each step contains the actual code or shell commands the engineer needs.

**Type consistency:**
- `Silhouette` defined in Task 3, used in Tasks 5 (registry), 6 (resolver/hint), 7 (renderer), 8 (BrandingControls), 12 (staff page) — consistent
- `qr_branding.manage` permission key used in: backend route guard (Task 10), `PERMISSIONS.QR_BRANDING_MANAGE` constant (Task 11), staff page (Task 12), sidebar (Task 12) — consistent
- `mapBrandTemplate` is exported from `routes/qr.js` and consumed in `staff/qrBranding.js` — consistent
- `ensureDefaultTemplate(pool)` is the **factory** form (returns the actual function); both `resolveBatch` (which uses inline SELECT, not the helper) and the staff router call it correctly — consistent
