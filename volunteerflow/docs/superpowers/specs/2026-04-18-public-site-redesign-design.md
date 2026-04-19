# Public Site Redesign — Design Spec

## Overview

Full visual redesign of VolunteerFlow's public-facing pages. The goal is to replace the current muted army-green palette and inconsistent styling with a cohesive, production-grade design system inspired by Supabase's DESIGN.md — adapted for a clean, minimal SaaS marketing site.

**Approved design choices:**
- Color: Emerald (`#10b981`) on Navy (`#060a14`)
- Feel: Clean & Minimal (white body sections, border-defined cards)
- Nav: Always-dark navy throughout all pages
- Design reference: Supabase DESIGN.md (`e:/volunteerflow-project/DESIGN.md`)

---

## 1. Design Tokens

### Colors

| Token | Value | Use |
|-------|-------|-----|
| `--bg-hero` | `#060a14` | Hero sections, nav, footer, final CTA |
| `--emerald` | `#10b981` | Primary CTAs, em text, accents |
| `--emerald-light` | `#34d399` | Badge text, chip text on dark |
| `--emerald-border` | `rgba(16,185,129,0.25)` | Accent borders on dark backgrounds |
| `--emerald-bg` | `rgba(16,185,129,0.10)` | Badge/chip backgrounds on dark |
| `--bg-white` | `#ffffff` | Alternating body sections |
| `--bg-subtle` | `#f8fafc` | Alternating body sections |
| `--text-primary` | `#0f172a` | Body headings, card titles |
| `--text-secondary` | `#64748b` | Body copy, descriptions |
| `--text-muted` | `#94a3b8` | Eyebrows, stat labels, footer links |
| `--border` | `#e2e8f0` | Card borders, dividers, section separators |
| `--navy-text` | `rgba(255,255,255,0.85)` | Primary text on dark |
| `--navy-muted` | `rgba(255,255,255,0.45)` | Secondary text on dark |
| `--navy-subtle` | `rgba(255,255,255,0.06)` | Borders on dark surfaces |
| `--navy-border` | `rgba(255,255,255,0.10)` | Ghost button borders on dark |

**Remove entirely:** `#0e1c14`, `#1a7a4a`, `#6bba8a`, `#dcf5e8`, `#0d1a11`, `#155f3a`

### Typography (Supabase-inspired)

| Role | Family | Size | Weight | Line-height | Letter-spacing |
|------|--------|------|--------|-------------|----------------|
| Hero H1 | Playfair Display (serif) | clamp(38px, 5.5vw, 60px) | 400 | 1.02 | -1.5px |
| Section H2 | Playfair Display | clamp(28px, 4vw, 40px) | 400 | 1.08 | -1px |
| Use-case H3 | Playfair Display | clamp(20px, 2.5vw, 26px) | 400 | 1.25 | -0.4px |
| Section eyebrow | DM Sans | 10–11px | 700 | 1 | 1.2px |
| Body | DM Sans | 15px | 400 | 1.65 | normal |
| Card title | DM Sans | 14px | 600 | 1.4 | normal |
| Card desc | DM Sans | 13px | 400 | 1.55 | normal |
| Nav link | DM Sans | 13–14px | 500 | 1 | normal |
| Button | DM Sans | 13–15px | 600 | 1 | normal |
| Stat number | Playfair Display | 26–32px | 400 | 1 | -0.5px |

**Weight rule (Supabase):** 400 for all headings and body. 500 for nav links. 600 for buttons and card titles. Never 700+ on headings.

---

## 2. Component Specifications

### Navigation (`PublicNav.tsx`)

- Background (scrolled): `rgba(6,10,20,0.97)` with `backdrop-filter: blur(12px)`
- Background (top): transparent (stays dark — the hero is always dark)
- Border-bottom: `1px solid rgba(255,255,255,0.06)` when scrolled
- Logo: image + optional icon treatment
- Nav links: 13px DM Sans weight 500, `rgba(255,255,255,0.55)`, hover → white
- Sign in button: ghost pill — `border: 1px solid rgba(255,255,255,0.15)`, `border-radius: 9999px`, `padding: 6px 14px`
- Start free button: filled pill — `background: #10b981`, `border-radius: 9999px`, `padding: 6px 16px`, `color: white`
- Mobile menu: `background: rgba(6,10,20,0.97)`, same pill CTAs stacked

### Footer (`PublicFooter.tsx`)

- Background: `#060a14` (was `#0e1c14`)
- Top border: `1px solid rgba(255,255,255,0.06)`
- Column titles: DM Sans, 10px, uppercase, letter-spacing 0.8px, `rgba(255,255,255,0.25)`
- Links: 12px, `rgba(255,255,255,0.4)`, hover → `rgba(255,255,255,0.75)`
- Bottom divider: `1px solid rgba(255,255,255,0.06)`
- Copyright: 11px, `rgba(255,255,255,0.2)`

### Hero Section (all public pages)

- Background: `#060a14`
- Mesh overlay: `radial-gradient(ellipse at 20% 50%, rgba(16,185,129,0.10) 0%, transparent 55%)`
- Grid texture: `rgba(255,255,255,0.02)` 1px lines at 40px intervals, masked radially
- Badge: DM Sans, uppercase, letter-spacing 0.3px, `rgba(16,185,129,0.10)` bg, `rgba(16,185,129,0.25)` border, `9999px` radius, `#34d399` text
- H1: Playfair Display, tight line-height 1.02, `em` tag → `#10b981` italic
- Sub: 15px DM Sans, `rgba(255,255,255,0.45)`, 1.65 line-height
- Primary CTA: `background: #10b981`, `border-radius: 9999px`, `padding: 10–12px 24–28px`, `box-shadow: 0 4px 16px rgba(16,185,129,0.35)`
- Secondary CTA: transparent, `border: 1px solid rgba(255,255,255,0.12)`, `border-radius: 9999px`

### Section Eyebrows

Replace the current colored pill eyebrows (`#dcf5e8` bg) with:
- DM Sans, uppercase
- 10–11px, weight 700, `#94a3b8` color
- Letter-spacing: 1.2px
- Small emerald dot (`width: 5px; height: 5px; border-radius: 50%; background: #10b981`) before the text
- No background color, no border — just text + dot

### Benefit / Feature Cards

- Background: `white`
- Border: `1px solid #e2e8f0`
- Border-radius: `12px`
- Padding: `20–24px`
- No box-shadow (Supabase principle — depth through border only)
- Hover: `border-color: rgba(16,185,129,0.3)` (emerald accent border as depth signal)
- Icon container: `background: #f8fafc`, `border: 1px solid #e2e8f0`, `border-radius: 9px`, `40x40px`
- Icon container (green variant): `background: rgba(16,185,129,0.08)`, `border: 1px solid rgba(16,185,129,0.2)`
- Title: 14px DM Sans weight 600 `#0f172a`
- Desc: 13px DM Sans weight 400 `#64748b`

### Tab Switcher (Use Cases)

- Container: `background: #f8fafc`, `border: 1px solid #e2e8f0`, `border-radius: 9999px`, `padding: 4px`
- Inactive tab: no background, `color: #64748b`, weight 500
- Active tab: `background: white`, `color: #0f172a`, weight 600, `box-shadow: 0 1px 3px rgba(0,0,0,0.08)`
- All tabs: `border-radius: 9999px`

### Feature Grid

- Outer container: `border: 1px solid #e2e8f0`, `border-radius: 12px`, `overflow: hidden`
- Grid: 2 columns, separated by `1px solid #e2e8f0` gaps (CSS grid with `gap: 1px; background: #e2e8f0`)
- Each cell: `background: white`, `padding: 24px`
- Icon: 36x36px, `border: 1px solid #e2e8f0`, `background: #f8fafc`, `border-radius: 8px`

### Steps (How It Works)

- Step number: 40x40px circle, `background: #060a14`, `border: 1px solid rgba(255,255,255,0.12)`, white text, Playfair Display 16px weight 400
- Title: 16px DM Sans weight 600
- Description: 13px DM Sans `#64748b`

### Stats Bar

- Background: white, `border-bottom: 1px solid #e2e8f0`
- Label: monospace, 10px uppercase, `#94a3b8`, letter-spacing 1.2px
- Stat number: Playfair Display 26px weight 400, `#0f172a`, letter-spacing -0.5px
- Dividers: `1px solid #e2e8f0`, height 32px

### Final CTA Section

- Background: `#060a14`
- Bottom mesh: `radial-gradient(ellipse at 50% 100%, rgba(16,185,129,0.12) 0%, transparent 60%)`
- Badge: same as hero badge (monospace, pill, emerald)
- H2: Playfair Display, tight line-height, `em` → `#10b981`
- Sub: `rgba(255,255,255,0.45)`
- Buttons: same pill treatment as hero

---

## 3. Page-by-Page Scope

### `pages/index.tsx` (Landing Page)

Replace all inline CSS. Apply new design tokens throughout. Sections:
1. Hero — new dark navy, grid texture, emerald badge, tight H1, pill CTAs, mockup
2. Stats bar — white bg, monospace label, serif numbers
3. How-it-works nudge strip — simplify or remove; keep content minimal
4. Benefits — white section, 4-col card grid, new eyebrow
5. Use Cases — subtle bg, pill tab switcher, left/right grid layout
6. Features teaser — white section, 2-col feature grid with 1px dividers
7. How it works teaser — subtle bg, 3-col steps
8. Outcomes/stats fallback — white section, 3 benefit cards with big stat numbers
9. Final CTA — dark navy with emerald glow
10. Footer — via PublicFooter component

### `pages/features.tsx`

- Replace dark green hero (`#0e1c14`) → `#060a14`
- Replace eyebrow badges (colored pills) → monospace dot + text
- Replace army green accents (`#1a7a4a`, `#6bba8a`) → emerald tokens
- Apply new card styles (border-defined, no shadows)
- Pill CTAs throughout

### `pages/pricing.tsx`

- Replace dark green hero → `#060a14`
- Replace plan card accent colors → emerald for primary/recommended plan
- Replace toggle/billing cycle UI → pill tab switcher style
- Apply new card borders and button pill shapes
- Replace colored badges → emerald border style

### `pages/how-it-works.tsx`

- Replace dark green hero → `#060a14`
- Replace step number circles → dark navy with `rgba(255,255,255,0.12)` border
- Apply new section eyebrows (monospace dot style)
- Replace accent colors throughout

### `pages/about.tsx`

- Replace dark green hero → `#060a14`
- Apply consistent section eyebrows and card styles
- Replace army green accents → emerald tokens

### `components/PublicNav.tsx`

- Replace `rgba(14,28,20,0.95)` → `rgba(6,10,20,0.97)`
- Replace `#1a7a4a` (primary button bg) → `#10b981`
- Replace `#155f3a` (hover) → `#059669`
- Convert CTA buttons from `border-radius: 8px` → `border-radius: 9999px` (pill)
- Mobile menu: same bg replacement

### `components/PublicFooter.tsx`

- Replace `#0e1c14` → `#060a14`
- Apply monospace column titles (10px uppercase letter-spacing 0.8px)
- Adjust link opacity to match new token system

---

## 4. Layout Principles

- Section padding: `80px 0` on desktop, `52px 0` on mobile (currently `96px`/`64px` — tighten slightly)
- Max content width: `1120px` (unchanged)
- Grid gaps: 16px for card grids, 48px for two-column feature layouts
- Section alternation: white → #f8fafc → white (unchanged pattern, just cleaner borders)
- Section borders: add `border-top: 1px solid #e2e8f0` between alternating sections for crispness

---

## 5. Depth System (Supabase principle)

No `box-shadow` on cards. Depth through:
- Border color differences (`#e2e8f0` default → `rgba(16,185,129,0.3)` on hover)
- Surface color differences (white card on `#f8fafc` background)
- 1px separators in the feature grid
- Hero shadows only on the dashboard mockup element (not cards)

---

## 6. Animations

Keep existing fade-up animations. No changes. The animation system is fine as-is.

---

## 7. Responsive

Keep existing breakpoint structure. Key changes:
- 900px: hero mockup hidden, grids collapse to 1-col (unchanged)
- 600px: single column everything (unchanged)
- Tab switcher: allow wrapping on mobile
- Feature grid: 1-col on mobile (currently works)

---

## 8. Out of Scope

- No content/copy changes
- No new sections added
- No page structure changes (just visual layer)
- Auth pages, dashboard, and internal app pages — not touched
- `pages/landing.tsx` (alternative file) — not touched, can be deleted separately
