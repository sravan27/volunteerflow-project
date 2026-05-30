# QR Style Presets — Design

**Date:** 2026-05-30
**Status:** Approved (pending spec review)

## Goal

Let customers pick from multiple ready-made QR code styles in the customer QR
creator (`/qr` page). The full fine-grained styling engine already exists but
is staff-only (org brand template) after the `d3d4cc0` pivot. This restores
customer-facing style choice via curated one-click **presets** — the simplest
UX, hardest to produce an ugly or unscannable code.

Out of scope: per-QR custom color pickers / shape controls (the "full controls"
path), silhouettes, and frames. Those remain org-template territory. The
per-QR center-logo control (added separately) is independent and composes with
any preset.

## Preset Catalog

New shared constant `QR_STYLE_PRESETS` in
`volunteerflow/frontend/src/lib/qrManager.ts`. Each preset:

```ts
interface QrStylePreset {
  id: string;
  label: string;
  dotShape: DotShape;     // 'square' | 'rounded' | 'dots' | 'classy'
  cornerShape: CornerShape; // 'square' | 'rounded' | 'dots' | 'leaf'
  fgColor: string;        // hex
  bgColor: string;        // hex
}
```

| id      | label   | dotShape | cornerShape | fgColor   | bgColor   |
|---------|---------|----------|-------------|-----------|-----------|
| classic | Classic | square   | square      | `#000000` | `#ffffff` |
| rounded | Rounded | rounded  | rounded     | `#1e3a5f` | `#ffffff` |
| dots    | Dots    | dots     | dots        | `#1e3a5f` | `#ffffff` |
| classy  | Classy  | classy   | rounded     | `#111827` | `#ffffff` |
| ocean   | Ocean   | rounded  | rounded     | `#0369a1` | `#f0f9ff` |
| forest  | Forest  | dots     | leaf        | `#064e3b` | `#ffffff` |

All presets are dark-on-light → high contrast → scannable. Default selection:
`rounded`.

## Creator UI

In `QrCreator` (`volunteerflow/frontend/src/pages/qr.tsx`):

- Add a **Style** section: a grid of mini `BrandedQrCode` previews, one per
  preset, each labelled. Clicking selects that preset (highlighted border,
  matching the existing logo/shape gallery pattern in `BrandingControls`).
- Selected preset drives the large live preview (combined with the chosen
  center logo). State: `const [styleId, setStyleId] = useState('rounded')`.
- The big preview's `style` object uses the selected preset's
  `dotShape`/`cornerShape`/`fgColor`/`bgColor` instead of today's hardcoded
  values, plus the existing `previewLogo`/`logoSize`.

## Persistence

**Backend `POST /api/qr/codes`** (`volunteerflow/backend/src/routes/qr.js`):
- Persist `dot_shape` and `corner_shape`, validated against allowed sets
  (`square|rounded|dots|classy` and `square|rounded|dots|leaf`); invalid → `null`
  (falls back to template/default).
- `fg_color` / `bg_color` are already persisted — the creator now sends the
  preset's colors.

**Backend `PATCH /api/qr/codes/:id`:**
- Extend `fieldMap` with `dotShape→dot_shape`, `cornerShape→corner_shape`,
  `fgColor→fg_color`, `bgColor→bg_color`, with the same validation, so a QR's
  style can be changed later.

**Frontend payload** (`handleSave` in `QrCreator`): include `dotShape`,
`cornerShape`, `fgColor`, `bgColor` from the selected preset.

**No schema work:** `qr_codes` already has `dot_shape`, `corner_shape`,
`fg_color`, `bg_color` columns with `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`
migrations present. `resolveQrStyle` already resolves per-QR fields with
priority over the org template, so saved/rendered codes (incl. the tracking
redirect download) reflect the chosen preset automatically via the existing
server-resolved `resolvedStyle`.

## Data Flow

1. Customer picks a preset in `QrCreator` → `styleId` state.
2. Live preview renders preset shapes/colors + logo.
3. Save → POST sends `dotShape/cornerShape/fgColor/bgColor` (+ logo fields).
4. Backend validates + inserts into `qr_codes`.
5. List/card/download read `resolvedStyle` (server-resolved: per-QR preset wins
   over template) → consistent rendering everywhere.

## Validation & Edge Cases

- Unknown `dotShape`/`cornerShape` from client → stored `null` → resolver falls
  back to org template then default. No crash.
- Colors: stored as-is (sliced to 9 chars, matching existing fg/bg handling).
  Preset colors are all valid hex.
- Scannability: presets are curated dark-on-light; error-correction stays `M`
  (or `H` when a logo is present, handled by `BrandedQrCode`).

## Files Touched (~3)

1. `volunteerflow/frontend/src/lib/qrManager.ts` — add `QrStylePreset` type +
   `QR_STYLE_PRESETS` catalog.
2. `volunteerflow/frontend/src/pages/qr.tsx` — Style gallery in `QrCreator`,
   wire preview + payload.
3. `volunteerflow/backend/src/routes/qr.js` — persist `dot_shape`/`corner_shape`
   on POST; extend PATCH `fieldMap` for style fields.

## Testing

- Unit (backend): `resolveQrStyle` already covered; add a small assertion that
  POST-stored `dot_shape`/`corner_shape` round-trip through `resolveBatch`.
- Manual: create a QR with each preset → verify list card + downloaded PNG match
  the chosen style → scan one to confirm it still resolves.
