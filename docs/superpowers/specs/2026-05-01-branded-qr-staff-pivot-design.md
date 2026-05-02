# Branded QR Codes — Staff-Sold Pivot

**Date:** 2026-05-01 (same day as initial branded-qr ship)
**Status:** Spec, awaiting plan
**Owner:** ppppowers17
**Supersedes (partially):** [docs/superpowers/specs/2026-05-01-branded-qr-codes-design.md](./2026-05-01-branded-qr-codes-design.md)

## Why

The shipped feature implemented branded QRs as a customer self-serve tool — the "paw" option meant "render each individual data dot as a tiny paw icon." The user actually wanted the *whole QR silhouetted into a paw shape* (square modules masked through a paw outline, with a circular logo in the middle), and they want this to be a **staff-managed paid add-on**, not a customer self-serve feature.

This spec corrects both: silhouette-mask rendering, plus a re-home of all configuration UI from customer settings to the internal staff dashboard.

## Goals

- **Silhouette as a separate concept.** Modules render as squares (best scannability); an SVG mask clips the QR into a paw / heart / leaf / star / shield silhouette.
- **Staff-only configuration.** Only staff users with a `qr_branding.manage` permission can configure or apply branded designs to a customer org.
- **Customer-side cleanup.** Remove the Settings → QR Branding tab and the per-QR Customize toggle from the customer-facing UI. Customers' QRs render with the staff-applied template silently.
- **Replace, not stack.** The shipped per-module themed shapes (paw/heart/leaf/star/hexagon as `dot_shape` values) were the wrong interpretation and are removed. `dot_shape` keeps only `square`, `rounded`, `dots`, `classy`.
- **Migration.** Any existing brand templates created with `dot_shape ∈ {paw,heart,leaf,star,hexagon}` are mapped to `dot_shape='rounded'` + `silhouette=<matching>`.

## Non-goals

- **Read-only preview for customers.** Deferred — once customers ask "what does my paid design look like?", we'll add a read-only Settings tab. Not in v1.
- **Per-QR customer overrides.** The data model keeps the override columns on `qr_codes` (so staff can override per-QR if needed), but the customer-facing Customize toggle goes away. Customer cannot override.
- **Pricing / billing integration.** Out of scope. Staff sells the design externally; this feature only handles design + apply.
- **Custom uploaded silhouette SVGs.** Curated set only (paw, heart, leaf, star, shield in v1).
- **Bulk apply to multiple orgs at once.** Single-org workflow in v1.

## Architecture

### Silhouette concept

A silhouette is a single SVG path that defines the visible region of the QR. Module rendering is unchanged inside that region; modules outside are clipped away.

```ts
type Silhouette = 'none' | 'paw' | 'heart' | 'leaf' | 'star' | 'shield';
```

Silhouettes are an *additional* dimension to brand templates, **not** a replacement for `dot_shape`. A staff designer can pair `dot_shape: 'rounded'` with `silhouette: 'paw'`, or `dot_shape: 'square'` with `silhouette: 'heart'`, etc. The default is `silhouette: 'none'` (a normal rectangular QR).

### Scannability constraints

Silhouette masking removes pixels that QR scanners would otherwise read. The QR error correction level recovers from up to ~30% of damaged/missing modules. Constraints:

- When `silhouette !== 'none'`, the renderer forces `errorCorrectionLevel = 'H'` (~30% recovery)
- The three finder patterns (7×7 corner squares) MUST sit entirely inside the silhouette — every silhouette path is hand-tuned to satisfy this
- The center alignment pattern (in larger QRs) must also be inside
- Logo cutout area + masked-away area combined must not exceed ~25% of total modules — `scannabilityHint` upgraded to detect this and return `'risky'`

These are necessary conditions; whether a given silhouette + logo combination *actually* scans on a real phone is empirical and verified manually.

### Data model

**`qr_brand_templates`:**
- Add column `silhouette TEXT NOT NULL DEFAULT 'none'`

**`qr_codes`:**
- Add nullable column `silhouette TEXT` (per-QR override; only set by staff in v1)

**Removed values from `dot_shape` enum:**
- `'paw'`, `'heart'`, `'leaf'`, `'star'`, `'hexagon'` are no longer valid for `dot_shape`. Backward-compat migration translates any existing rows with these values into `dot_shape='rounded'` + `silhouette='<matching name>'` (where `'hexagon'` falls back to `silhouette='shield'` since hexagon ≈ shield-shaped silhouette).

### Permissions

- New staff permission: `qr_branding.manage`
- Granted via existing `staff_users` permission system
- All brand-template CRUD routes (`POST/PUT/DELETE /api/qr/brand-templates`) gain `requireStaffAuth + requirePermission('qr_branding.manage')` instead of plain `requireAuth`
- `GET /api/qr/brand-templates` is repurposed as a staff-only endpoint accepting an `?orgId=` query param to fetch a specific customer's template
- The internal `resolveBatch` (used by customer `/api/qr/codes`) still reads the customer's template — customers don't need direct API access to it
- Customer endpoint `GET /api/qr/brand-templates` (without orgId) is removed

### Staff dashboard surface

New page at **/staff/qr-branding** (existing staff dashboard area). Single-page layout:

- **Left:** Customer org picker — searchable list of organizations the staff user has access to
- **Right:** When an org is selected:
  - Live `<BrandedQrCode>` preview (~280px) using sample content `https://volunteerflow.app`
  - `<BrandingControls>` form (existing component, with the new silhouette picker added as a row)
  - "Apply Design" button — saves to the selected org's brand template
- **Bottom:** "Recent designs" list (last 10 designs the staff has applied across all orgs) — sourced from existing `audit_logs` table by filtering `category='qr' AND verb IN ('created','updated') AND resource='QR Brand Template'`. No new table needed.

### Customer-side cleanup

- Remove the `'qr_branding'` tab from `volunteerflow/frontend/src/pages/settings.tsx` and delete the file `volunteerflow/frontend/src/components/settings/QrBrandingTab.tsx`
- In `volunteerflow/frontend/src/pages/qr.tsx → QrCreator`:
  - Remove the entire "Branding" collapsible section
  - Remove `defaultTemplate`, `orgLogoUrl`, `overrides`, `customizing` state
  - Remove the `useEffect` that fetches `/qr/brand-templates`
  - The live preview block keeps using `<BrandedQrCode>` but driven from `defaultTemplate` only (fetched server-side via `/qr/codes` POST response which already returns `resolvedStyle` — actually we'll just show a simple preview using the org's current template by reading any saved QR's resolvedStyle from the existing list, or render with bare defaults)
  - Per-QR override fields are no longer included in the POST body (only `templateId` if needed, but in v1 customers never override)
- `QrCard` rendering keeps using `qr.resolvedStyle` — unchanged

### Renderer changes

`<BrandedQrCode>` gains:
- `style.silhouette: Silhouette` field on the prop type
- When `silhouette !== 'none'`:
  - Force `errorCorrectionLevel = 'H'` (overrides any caller value)
  - Insert `<defs><mask id={uniqueId}><path d={SILHOUETTES[silhouette]} fill="white" /></mask></defs>` — anything outside the path is implicitly black, so anything outside gets masked away
  - Wrap the QR background rect AND the data-modules `<g>` together in `<g mask={`url(#${uniqueId})`}>` so both the bg and modules are clipped to the silhouette
  - Frame and caption render *outside* the mask group: the frame `<rect>` surrounds the silhouette's bounding box at full size, caption sits below the silhouette area
  - Logo overlay also renders outside the mask (so the logo isn't clipped by the silhouette) — positioned at the center of the silhouette's bounding box, same as today

### Shape registry

New file `volunteerflow/frontend/src/components/qr/silhouettes.ts`:

```ts
export type Silhouette = 'none' | 'paw' | 'heart' | 'leaf' | 'star' | 'shield';

// Each path operates in normalized 0-1 coords; the renderer scales to the QR bounding box.
export const SILHOUETTES: Record<Exclude<Silhouette, 'none'>, string> = {
  paw:    /* hand-tuned path: 4 toes + pad, finder patterns at top-left toe, top-right toe, bottom-left of pad */,
  heart:  /* heart shape sized to fit a 25-modulesh-wide QR */,
  leaf:   /* leaf */,
  star:   /* 5-point star */,
  shield: /* shield/hexagon hybrid */,
};

export const SILHOUETTE_LABELS: Record<Silhouette, string> = {
  none: 'None (rectangle)',
  paw: 'Paw print',
  heart: 'Heart',
  leaf: 'Leaf',
  star: 'Star',
  shield: 'Shield',
};
```

### `dot_shape` registry cleanup

`shapes.ts` simplifies:
- `DOT_SHAPES` keeps `square`, `rounded`, `dots`, `classy` only
- Remove `paw`, `heart`, `leaf`, `star`, `hexagon` entries
- `DotShape` type narrows to `'square' | 'rounded' | 'dots' | 'classy'`

### Migration

In `db.js` runtime ALTER block:

```sql
ALTER TABLE qr_brand_templates ADD COLUMN IF NOT EXISTS silhouette TEXT NOT NULL DEFAULT 'none';
ALTER TABLE qr_codes           ADD COLUMN IF NOT EXISTS silhouette TEXT;

-- Backward-compat: migrate broken per-module shape values to silhouette equivalents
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

These updates are idempotent (no-op on already-migrated rows because the WHERE filter no longer matches).

### `scannabilityHint` upgrade

```ts
export function scannabilityHint(style: ResolvedQrStyle): 'good' | 'risky' {
  // Logo too large
  if (style.logoSrc && style.logoSize > 0.25) return 'risky';
  // Silhouette + logo combined eats too much area
  if (style.silhouette !== 'none' && style.logoSrc && style.logoSize > 0.20) return 'risky';
  // Silhouette alone is fine if hand-tuned, but flag if user explicitly drops EC
  // (we force 'H' in the renderer anyway, but defensive)
  return 'good';
}
```

### `resolveQrStyle` (server) — add silhouette merging

```js
const silhouette = pick(qr.silhouette, t.silhouette, 'none');
return { ...existing, silhouette };
```

Mirror in `resolveQrStyleClient` on the frontend.

## Testing

- **Unit (backend):** `resolveQrStyle` test extended with silhouette merge cases (silhouette per-QR override beats template, null fall-through to template, default 'none')
- **Unit (backend):** brand-template CRUD test extended to assert (a) staff permission gate rejects without `qr_branding.manage`, (b) accepts `silhouette` field
- **Migration test (manual):** seed a template row with `dot_shape='paw'`, run init, verify it becomes `dot_shape='rounded' silhouette='paw'`
- **Manual scan test:** generate a QR with each silhouette × {with logo, without logo} on a real phone

## Risks

- **Scannability of paw silhouette is the biggest risk.** The masked-away area between toes and pad in a real paw shape can easily exceed 30% of modules. Mitigation: hand-tune each silhouette path to maximize the contiguous interior area, force `errorCorrectionLevel='H'`, surface `scannabilityHint='risky'` in staff UI.
- **Customer-side cleanup may strand in-flight per-QR overrides.** If a customer already saved a QR with `dot_shape='paw'` and a custom logo before this rewrite, the migration above maps `dot_shape→'rounded' + silhouette='paw'` for the customer's saved QRs too — they'll now render correctly as silhouette QRs. Acceptable.
- **Staff permission system extension.** New permission `qr_branding.manage` needs to be added to whatever permission registry the staff system uses. May require staff role assignment for whoever's using it.

## Open questions

None — all design decisions captured during brainstorming:
- Customer sees nothing in v1 (option C)
- Replace per-module themed shapes; keep `square`/`rounded`/`dots`/`classy`
- Curated 5 silhouettes (paw, heart, leaf, star, shield)
- Staff-only via permission gate
