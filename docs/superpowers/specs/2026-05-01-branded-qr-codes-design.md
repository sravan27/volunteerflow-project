# Branded QR Codes — Design

**Date:** 2026-05-01
**Status:** Spec, awaiting plan
**Owner:** ppppowers17

## Summary

Add a system that lets each organization define a custom-branded QR code style — themed module shapes (paw, heart, leaf, star, hexagon, plus standard square/rounded/dots/classy), a center logo, brand colors, and an optional frame with caption. Every new QR a user generates inherits the org's default brand template, but each individual QR can override any field.

The example use case: a pet shelter sets a paw-print module shape with their logo in the middle, and every QR they generate (volunteer sign-up, donation page, event check-in) is on-brand by default.

## Goals

- One **default brand template per org** that auto-applies to new QR codes
- **Per-QR override** for any field (shape, colors, logo, frame, caption)
- A curated set of ~9 module shapes, including themed shapes (paw, heart, leaf, star, hexagon) that off-the-shelf libraries don't support
- Optional center logo, defaulting to the org's existing `org_settings.logo_url` (no extra upload step for users who already have an org logo)
- Optional frame with caption ("Scan to apply", "Donate now", etc.)
- All existing QR codes continue to render correctly, visually identical to today

## Non-goals

- Multiple named brand templates per org (data model supports it, but UI only exposes one default for v1)
- Customer-uploaded SVG dot shapes (out of scope; future C tier feature if needed)
- Full frame designer (per-side text, custom corner radius, multiple captions) — only the simple frame from spec
- Per-QR-shape scannability scoring beyond a coarse `'good' | 'risky'` hint

## Architecture

### Data model

**New table `qr_brand_templates`:**

| Column | Type | Notes |
|---|---|---|
| `id` | uuid | pk |
| `org_id` | uuid | fk → organizations |
| `name` | text | default `'Default'`; supports future multi-template UI |
| `is_default` | bool | exactly one row per org has `true` |
| `logo_src` | text | `'org' \| 'custom' \| 'none'` — `'org'` reuses `org_settings.logo_url` |
| `logo_url` | text | nullable; only used when `logo_src = 'custom'` |
| `logo_size` | real | `0.15`–`0.30` (fraction of QR width); default `0.22` |
| `dot_shape` | text | `'square'\|'rounded'\|'dots'\|'classy'\|'paw'\|'heart'\|'leaf'\|'star'\|'hexagon'` |
| `corner_shape` | text | `'square'\|'rounded'\|'dots'\|'leaf'` (separate, smaller set — themed shapes hurt finder-pattern scanability) |
| `fg_color` | text | hex |
| `bg_color` | text | hex |
| `frame` | bool | |
| `frame_color` | text | hex |
| `caption` | text | nullable, max 40 chars |
| `created_at` | timestamptz | |
| `updated_at` | timestamptz | |

**Extend `qr_codes` table** with nullable override columns:
- `template_id uuid` — fk → `qr_brand_templates.id`, nullable
- `dot_shape text` — overrides template
- `corner_shape text`
- `logo_src text`
- `logo_url text`
- `logo_size real`
- `frame bool`
- `frame_color text`
- `caption text`

Existing `fg_color`, `bg_color`, `style` columns stay; `style` becomes synonymous with `dot_shape` for backwards compatibility (the column is kept and read as `dot_shape` if `dot_shape` is null). Net new columns are all nullable; null means "inherit from template, then fall back to defaults."

**Resolution order** at render time (highest precedence first):
1. Per-QR override field
2. Template field (looked up via `template_id`, or the org's `is_default = true` template if `template_id` is null)
3. Hardcoded defaults

The server performs this merge in `mapQrCode()` and returns each QR with its **fully resolved** style — the frontend only renders what it gets.

### Rendering component

`frontend/src/components/qr/BrandedQrCode.tsx` (~250 LOC). Pure SVG output, no canvas; scales cleanly and integrates with the existing `downloadQr()` helper that serializes a target SVG to PNG/JPG/SVG/PDF.

**Props (resolved style; no template lookup):**
```ts
{
  value: string;              // QR content
  size: number;
  dotShape: DotShape;
  cornerShape: CornerShape;
  fgColor: string;
  bgColor: string;
  logoSrc?: string;           // resolved data URL or http URL; undefined = no logo
  logoSize: number;           // 0.15–0.30
  frame: boolean;
  frameColor: string;
  caption?: string;
  errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H';
  id?: string;                // for download targeting
}
```

**Implementation:**
- Generate the QR matrix using the `qrcode` npm package's `create(value, { errorCorrectionLevel })` (returns a 2D boolean grid)
- For each `true` cell that is **not** part of a finder pattern, alignment pattern, or timing pattern, emit an SVG `<path>` using the dot-shape registry
- For finder-pattern corners (the three large squares), emit using the corner-shape registry
- Center logo: if `logoSrc` is set, blank out a square in the matrix center sized to `logoSize`, then overlay an `<image>` element with rounded clipping
- Frame: outer `<g>` containing a rounded rect at `frameColor` and a centered `<text>` element if `caption` is set
- Auto-bump `errorCorrectionLevel` to `'H'` whenever a logo is present (overrides caller's choice if lower)

**Shape registry** at `frontend/src/components/qr/shapes.ts`:
```ts
type DotShape = 'square' | 'rounded' | 'dots' | 'classy' | 'paw' | 'heart' | 'leaf' | 'star' | 'hexagon';
type CornerShape = 'square' | 'rounded' | 'dots' | 'leaf';

export const DOT_SHAPES: Record<DotShape, (cx: number, cy: number, size: number) => string> = {
  square:  (cx, cy, s) => `M${cx-s/2} ${cy-s/2} h${s} v${s} h-${s} z`,
  rounded: (cx, cy, s) => /* rounded square path */,
  dots:    (cx, cy, s) => /* circle as path */,
  // ... and so on
};
```

Each entry is a pure function returning an SVG `d` string for a single module. Themed shapes (paw, heart, etc.) are hand-tuned SVG paths designed to read as the icon at module size while preserving enough mass to be scannable.

**Scannability hint:** the component exports a helper `scannabilityHint(props): 'good' | 'risky'` returning `'risky'` when:
- `dotShape ∈ {paw, heart, leaf}` AND `logoSize > 0.22`, OR
- `errorCorrectionLevel = 'L'` with any themed shape

The UI uses this to show a warning (not block) on the brand template editor.

### UI surface

**1. Org Settings → new "QR Branding" tab** (`frontend/src/components/settings/QrBrandingTab.tsx`):

- Live `<BrandedQrCode>` preview on the right at ~280px
- Left: form with these sections:
  - **Module shape** — visual gallery, 9 cards (each rendering a tiny mini-QR with that shape)
  - **Corner shape** — 4 cards
  - **Colors** — fg/bg pickers (reusing the existing `<input type="color">` pattern from `qr.tsx`)
  - **Logo** — radio: `Org logo (current)` / `Upload custom` / `None` + size slider
  - **Frame** — toggle, color picker (when on), caption text input (when on)
- Single "Save Brand Template" button writing to `PUT /api/qr/brand-templates/:id`
- "Risky" warning banner when `scannabilityHint === 'risky'`

**2. `/qr` Create tab — expand `QrCreator`:**

- Existing form stays intact; live preview switches from `<QRCodeSVG>` to `<BrandedQrCode>`
- New collapsible **"Branding"** section below colors:
  - Top: pill showing current resolution — *"Using **Default brand** (paw, navy)"* — with toggle: `Use defaults` / `Customize this code`
  - Customize mode reveals the same controls as the brand template editor, pre-filled from the template, with each field clearable to revert to the template value
- Existing `QrCard` (in All QR Codes list) and the hidden full-size download SVG also swap to `<BrandedQrCode>`

### API

Add to `backend/src/routes/qr.js`:

| Method | Path | Description |
|---|---|---|
| GET | `/api/qr/brand-templates` | List org's templates (auto-creates a `'Default'` if none exists, returns at least 1) |
| POST | `/api/qr/brand-templates` | Create new template |
| PUT | `/api/qr/brand-templates/:id` | Update |
| DELETE | `/api/qr/brand-templates/:id` | Delete; rejects if it's the org's last template |

Existing endpoints get extended:
- `POST /api/qr/codes` and `PATCH /api/qr/codes/:id` accept the new override fields + `templateId`
- `GET /api/qr/codes` and `GET /api/qr/codes/:id` return each code with its **resolved** style merged in (template fields filled where overrides are null)

All endpoints scoped to `req.orgId` per existing pattern. Auth, write rate-limit, and audit logging match existing QR routes.

### Migration

Per `MEMORY.md` — schema changes need a paired ALTER TABLE block.

In `backend/src/db.js`:
1. Add `qr_brand_templates` to SCHEMA_SQL
2. Add to the existing migration block:
   ```sql
   CREATE TABLE IF NOT EXISTS qr_brand_templates (...);
   ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS template_id uuid;
   ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS dot_shape text;
   -- ... etc for every new column
   ```
3. On startup, also seed a `'Default'` brand template for any org that doesn't have one (idempotent insert keyed on `org_id WHERE is_default = true`)

Existing QR codes auto-display with their saved `fg_color`/`bg_color` and `dot_shape` resolved to `'square'` (the default for nulls) — visually identical to today.

### Testing

- **Unit:** every shape in `DOT_SHAPES` and `CORNER_SHAPES` returns a valid SVG `d` string (parseable, non-empty) for module sizes 4–16
- **Unit:** `resolveQrStyle(qr, template, defaults)` merges fields with correct precedence; null overrides fall through; full overrides win
- **Unit:** `scannabilityHint` returns `'risky'` for the documented combinations and `'good'` otherwise
- **Integration:** `POST /api/qr/brand-templates` then `POST /api/qr/codes` with `templateId` then `GET` returns merged resolved style
- **Integration:** deleting an org's last template returns 4xx
- **Manual:** scan QRs with each themed shape × {with logo, without logo} on a real phone; document any shape/size combinations that fail to scan

## Open questions

None — all design decisions made during brainstorming:
- Org default + per-QR override (D)
- Curated themed shape pack with custom SVG paths (B)
- Default to org logo, allow override (C)
- Optional frame with caption (B)
- Custom thin renderer over `qr-code-styling` library (Option 2)

## Risks

- **Themed shapes hurt scannability if poorly tuned.** Mitigation: hand-tune each path with on-device scan testing; ship the scannability hint; force `errorCorrectionLevel = 'H'` whenever a logo is present.
- **Existing QR rendering uses `qrcode.react`; swapping introduces a regression risk.** Mitigation: `<BrandedQrCode>` defaults (`dotShape='square'`, no logo, no frame) produce visually identical output to today's `<QRCodeSVG>`; verify with side-by-side preview during implementation.
- **`logoSrc='org'` requires the org's logo to be loaded into the resolved style server-side.** If `org_settings.logo_url` is empty, the QR renders with no logo — not a hard error, but worth surfacing in the editor as "Org logo not set — upload one in General Settings."
