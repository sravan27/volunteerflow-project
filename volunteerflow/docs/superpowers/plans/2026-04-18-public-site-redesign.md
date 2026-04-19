# Public Site Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the muted army-green palette across all public-facing pages with a Supabase-inspired emerald-on-navy design system — clean, minimal, border-defined cards, pill CTAs, tight serif headings.

**Architecture:** Each file is a self-contained Next.js page or component with an inline `<style>` tag containing a CSS template literal. No shared CSS file exists — changes are made file-by-file. The DESIGN.md at `e:/volunteerflow-project/DESIGN.md` and the spec at `volunteerflow/docs/superpowers/specs/2026-04-18-public-site-redesign-design.md` are the authoritative references.

**Tech Stack:** Next.js (Pages Router), TypeScript, Tailwind (minimal usage), inline CSS template literals, Lucide icons, DM Sans + Playfair Display fonts via CSS variables `var(--font-dm-sans)` and `var(--font-playfair)`.

---

## Design Token Reference

Use these values throughout all tasks. Never use the old values.

| Old value | New value | Role |
|-----------|-----------|------|
| `#0e1c14` | `#060a14` | Hero/nav/footer background |
| `#0d1a11` | `#060a14` | Footer background |
| `#1a7a4a` | `#10b981` | Primary emerald |
| `#155f3a` | `#059669` | Emerald hover |
| `#6bba8a` | `#34d399` | Light emerald accent (on dark) |
| `rgba(26,122,74,0.xx)` | `rgba(16,185,129,0.xx)` | Emerald transparency (keep same alpha) |
| `rgba(107,186,138,0.xx)` | `rgba(16,185,129,0.xx)` | Emerald transparency |
| `rgba(14,28,20,0.95)` | `rgba(6,10,20,0.97)` | Scrolled nav bg |
| `#dcf5e8` | transparent (remove) | Old light eyebrow bg |
| `#16a34a` | `#94a3b8` | Old light eyebrow text → now muted |
| `border-radius: 8px` on buttons | `border-radius: 9999px` | Pill shape |
| `border-radius: 10px` on buttons | `border-radius: 9999px` | Pill shape |
| `border-radius: 12px` on buttons | `border-radius: 9999px` | Pill shape |

## Eyebrow Pattern (replaces all colored pill eyebrows)

Every section eyebrow — whether on dark backgrounds (old: `rgba(26,122,74,0.12)` bg) or light backgrounds (old: `#dcf5e8` bg) — is replaced with this pattern:

**On dark backgrounds:**
```css
.eyebrow-dark {
  display: inline-flex; align-items: center; gap: 8px;
  background: rgba(16,185,129,0.10);
  border: 1px solid rgba(16,185,129,0.25);
  border-radius: 9999px; padding: 4px 12px;
  font-size: 11px; font-weight: 700;
  color: #34d399;
  text-transform: uppercase; letter-spacing: 0.5px;
  margin-bottom: 20px;
  font-family: var(--font-dm-sans), sans-serif;
}
```

**On light backgrounds (white / #f8fafc sections):**
```css
.eyebrow-light {
  display: inline-flex; align-items: center; gap: 6px;
  font-size: 11px; font-weight: 700;
  color: #94a3b8;
  text-transform: uppercase; letter-spacing: 1.2px;
  margin-bottom: 14px;
}
/* Render as: <div class="eyebrow-light"><span style="width:5px;height:5px;border-radius:50%;background:#10b981;display:inline-block"></span> section label</div> */
```

## Card Hover Pattern (replaces shadow-based hover)

```css
.card:hover {
  border-color: rgba(16,185,129,0.3);
  box-shadow: none; /* remove any existing box-shadow on hover */
  transform: translateY(-2px); /* keep subtle lift if present */
}
```

---

## File Map

| File | Change type |
|------|-------------|
| `frontend/src/components/PublicNav.tsx` | Colors, button pill radius |
| `frontend/src/components/PublicFooter.tsx` | Background color, column title style |
| `frontend/src/pages/index.tsx` | Full redesign — hero, eyebrows, cards, tabs, CTA |
| `frontend/src/pages/features.tsx` | Hero bg, eyebrows, accent colors, cards |
| `frontend/src/pages/pricing.tsx` | Hero bg, eyebrows, accent colors, plan card borders |
| `frontend/src/pages/how-it-works.tsx` | Hero bg, eyebrows, accent colors, step numbers |
| `frontend/src/pages/about.tsx` | Hero bg, eyebrows, accent colors |

---

## Task 1: PublicNav — Colors and Pill Buttons

**Files:**
- Modify: `frontend/src/components/PublicNav.tsx`

This component has a `navStyles` CSS template literal. The changes are: scrolled bg color, primary button color and radius, ghost button radius.

- [ ] **Step 1: Update nav CSS in `PublicNav.tsx`**

Open `frontend/src/components/PublicNav.tsx`. Find the `navStyles` template literal and make these exact replacements:

```css
/* BEFORE */
.lp-nav.scrolled {
  background: rgba(14,28,20,0.95);
  backdrop-filter: blur(12px);
  box-shadow: 0 1px 0 rgba(255,255,255,0.06);
}
```
```css
/* AFTER */
.lp-nav.scrolled {
  background: rgba(6,10,20,0.97);
  backdrop-filter: blur(12px);
  box-shadow: 0 1px 0 rgba(255,255,255,0.06);
}
```

```css
/* BEFORE */
.btn-nav-primary {
  ...
  background: #1a7a4a;
  ...
  box-shadow: 0 4px 12px rgba(26,122,74,0.35);
}
.btn-nav-primary:hover { background: #155f3a; transform: translateY(-1px); box-shadow: 0 6px 16px rgba(26,122,74,0.45); }
```
```css
/* AFTER */
.btn-nav-primary {
  padding: 8px 20px;
  border: none; border-radius: 9999px;
  font-size: 13.5px; font-weight: 700;
  color: white;
  background: #10b981;
  cursor: pointer;
  font-family: var(--font-dm-sans), sans-serif;
  transition: all 0.18s;
  text-decoration: none;
  display: inline-flex; align-items: center; gap: 6px;
  box-shadow: 0 4px 12px rgba(16,185,129,0.35);
}
.btn-nav-primary:hover { background: #059669; transform: translateY(-1px); box-shadow: 0 6px 16px rgba(16,185,129,0.45); }
```

```css
/* BEFORE */
.btn-nav-secondary {
  padding: 8px 18px;
  border: 1px solid rgba(255,255,255,0.15);
  border-radius: 8px;
  ...
}
```
```css
/* AFTER */
.btn-nav-secondary {
  padding: 8px 18px;
  border: 1px solid rgba(255,255,255,0.15);
  border-radius: 9999px;
  font-size: 13.5px; font-weight: 600;
  color: rgba(255,255,255,0.8);
  background: transparent;
  cursor: pointer;
  font-family: var(--font-dm-sans), sans-serif;
  transition: all 0.18s;
  text-decoration: none;
  display: inline-flex; align-items: center;
}
.btn-nav-secondary:hover { background: rgba(255,255,255,0.08); color: white; }
```

Also update the mobile menu background:
```css
/* BEFORE */
.mobile-menu {
  ...
  background: rgba(14,28,20,0.97);
  ...
}
```
```css
/* AFTER */
.mobile-menu {
  position: fixed; top: 80px; left: 0; right: 0; z-index: 99;
  background: rgba(6,10,20,0.97);
  backdrop-filter: blur(12px);
  border-bottom: 1px solid rgba(255,255,255,0.08);
  padding: 16px 24px 24px;
  display: flex; flex-direction: column; gap: 4px;
}
```

- [ ] **Step 2: Verify visually**

Start the dev server if not running: `cd frontend && npm run dev`
Open `http://localhost:3000/` and scroll down so the nav becomes scrolled (dark bg). Confirm:
- Nav background is near-black navy (not dark green)
- "Start free" button is emerald green (#10b981), pill-shaped
- "Sign in" button is pill-shaped with white border

- [ ] **Step 3: Commit**

```bash
git add frontend/src/components/PublicNav.tsx
git commit -m "design: nav — emerald pill CTAs, navy scrolled bg"
```

---

## Task 2: PublicFooter — Background and Column Titles

**Files:**
- Modify: `frontend/src/components/PublicFooter.tsx`

- [ ] **Step 1: Update footer CSS in `PublicFooter.tsx`**

Open `frontend/src/components/PublicFooter.tsx`. Find the `footerStyles` template literal and make these replacements:

```css
/* BEFORE */
.pub-footer { background: #0e1c14; font-family: var(--font-dm-sans), sans-serif; }
```
```css
/* AFTER */
.pub-footer { background: #060a14; font-family: var(--font-dm-sans), sans-serif; }
```

```css
/* BEFORE */
.pub-footer-col-title { font-size: 12px; font-weight: 700; color: rgba(255,255,255,0.3); text-transform: uppercase; letter-spacing: 0.8px; margin-bottom: 16px; }
```
```css
/* AFTER */
.pub-footer-col-title { font-size: 10px; font-weight: 700; color: rgba(255,255,255,0.25); text-transform: uppercase; letter-spacing: 1px; margin-bottom: 14px; }
```

```css
/* BEFORE */
.pub-footer-link { font-size: 14px; color: rgba(255,255,255,0.45); ... }
.pub-footer-link:hover { color: rgba(255,255,255,0.8); }
```
```css
/* AFTER */
.pub-footer-link { font-size: 12px; color: rgba(255,255,255,0.4); text-decoration: none; transition: color 0.15s; display: block; margin-bottom: 8px; }
.pub-footer-link:hover { color: rgba(255,255,255,0.75); }
```

- [ ] **Step 2: Verify visually**

Open any public page. Scroll to footer. Confirm:
- Footer background is near-black navy (not dark green)
- Column titles are slightly smaller, slightly more muted
- Links are readable

- [ ] **Step 3: Commit**

```bash
git add frontend/src/components/PublicFooter.tsx
git commit -m "design: footer — navy bg, refined column titles"
```

---

## Task 3: Landing Page (index.tsx) — Hero and Global Styles

**Files:**
- Modify: `frontend/src/pages/index.tsx`

This is the largest file. Split into two steps: first the dark-surface styles (hero, final CTA, nav-related), then the light-surface styles (cards, sections, eyebrows).

- [ ] **Step 1: Update hero and dark-surface CSS**

Open `frontend/src/pages/index.tsx`. In the `styles` template literal, make these replacements:

```css
/* BEFORE — hero background */
.hero-bg {
  background: #0a0f1e;
  ...
}
.hero-mesh {
  ...
  background:
    radial-gradient(ellipse at 20% 50%, rgba(16,185,129,0.12) 0%, transparent 55%),
    radial-gradient(ellipse at 80% 20%, rgba(16,185,129,0.06) 0%, transparent 45%),
    radial-gradient(ellipse at 60% 80%, rgba(245,158,11,0.07) 0%, transparent 40%);
}
```
```css
/* AFTER */
.hero-bg {
  background: #060a14;
  position: relative;
  overflow: hidden;
}
.hero-mesh {
  position: absolute; inset: 0; pointer-events: none;
  background:
    radial-gradient(ellipse at 20% 50%, rgba(16,185,129,0.10) 0%, transparent 55%),
    radial-gradient(ellipse at 80% 20%, rgba(16,185,129,0.05) 0%, transparent 45%);
}
.hero-grid {
  position: absolute; inset: 0; pointer-events: none;
  background-image: linear-gradient(rgba(255,255,255,0.02) 1px, transparent 1px),
                    linear-gradient(90deg, rgba(255,255,255,0.02) 1px, transparent 1px);
  background-size: 40px 40px;
  mask-image: radial-gradient(ellipse at 50% 0%, black 0%, transparent 70%);
}
```

```css
/* BEFORE — hero badge */
.hero-badge {
  ...
  background: rgba(16,185,129,0.12);
  border: 1px solid rgba(16,185,129,0.25);
  ...
  color: #34d399;
  ...
}
.hero-badge-dot { ... background: #10b981; ... }
```
```css
/* AFTER */
.hero-badge {
  display: inline-flex; align-items: center; gap: 6px;
  background: rgba(16,185,129,0.10);
  border: 1px solid rgba(16,185,129,0.25);
  border-radius: 9999px;
  padding: 4px 12px;
  font-size: 11px; font-weight: 700;
  color: #34d399;
  margin-bottom: 24px;
  text-transform: uppercase; letter-spacing: 0.3px;
}
.hero-badge-dot { width: 5px; height: 5px; border-radius: 50%; background: #10b981; }
```

```css
/* BEFORE — hero H1 */
.hero-h1 {
  ...
  font-size: clamp(42px, 6vw, 76px);
  font-weight: 600;
  color: white;
  line-height: 1.1;
  letter-spacing: -0.5px;
  margin-bottom: 24px;
}
.hero-h1 em { color: #6bba8a; font-style: italic; }
```
```css
/* AFTER */
.hero-h1 {
  font-family: var(--font-playfair), serif;
  font-size: clamp(38px, 5.5vw, 60px);
  font-weight: 400;
  color: white;
  line-height: 1.02;
  letter-spacing: -1.5px;
  margin-bottom: 20px;
}
.hero-h1 em { color: #10b981; font-style: italic; }
```

```css
/* BEFORE — primary hero button */
.btn-hero-primary {
  ...
  background: #1a7a4a;
  ...
  border-radius: 12px;
  ...
  box-shadow: 0 4px 16px rgba(0,0,0,0.3);
}
.btn-hero-primary:hover { ... background: #155f3a; }
```
```css
/* AFTER */
.btn-hero-primary {
  padding: 10px 24px;
  border: none; border-radius: 9999px;
  font-size: 15px; font-weight: 600;
  color: white;
  background: #10b981;
  cursor: pointer; font-family: var(--font-dm-sans), sans-serif;
  transition: all 0.2s;
  display: inline-flex; align-items: center; gap: 8px;
  box-shadow: 0 4px 16px rgba(16,185,129,0.35);
  text-decoration: none;
}
.btn-hero-primary:hover { transform: translateY(-2px); box-shadow: 0 8px 24px rgba(16,185,129,0.45); background: #059669; }
```

```css
/* BEFORE — secondary hero button */
.btn-hero-secondary {
  ...
  border-radius: 12px;
  ...
}
```
```css
/* AFTER */
.btn-hero-secondary {
  padding: 10px 20px;
  border: 1.5px solid rgba(255,255,255,0.15);
  border-radius: 9999px;
  font-size: 15px; font-weight: 600;
  color: rgba(255,255,255,0.75);
  background: transparent;
  cursor: pointer; font-family: var(--font-dm-sans), sans-serif;
  transition: all 0.2s;
  display: inline-flex; align-items: center; gap: 8px;
  text-decoration: none;
}
.btn-hero-secondary:hover { border-color: rgba(255,255,255,0.35); color: white; }
```

```css
/* BEFORE — micro copy check icons */
.hero-micro-item svg { color: #6bba8a; }
```
```css
/* AFTER */
.hero-micro-item svg { color: #10b981; }
```

```css
/* BEFORE — dashboard mockup */
.dashboard-mockup {
  ...
  box-shadow: 0 40px 80px rgba(0,0,0,0.5);
}
```
```css
/* AFTER */
.dashboard-mockup {
  background: #0d1420;
  border: 1px solid rgba(255,255,255,0.08);
  border-radius: 16px;
  overflow: hidden;
  box-shadow: 0 40px 80px rgba(0,0,0,0.5), 0 0 0 1px rgba(16,185,129,0.08);
}
```

```css
/* BEFORE — mockup stats trend */
.mockup-stat-trend { font-size: 11px; color: #10b981; font-weight: 600; margin-top: 4px; }
```
Keep this — `#10b981` is already the right token.

```css
/* BEFORE — final CTA */
.final-cta-bg {
  background: #0a0f1e;
  ...
}
.final-cta-bg::before {
  ...
  background: radial-gradient(ellipse at 50% 100%, rgba(16,185,129,0.15) 0%, transparent 60%);
}
```
```css
/* AFTER */
.final-cta-bg {
  background: #060a14;
  position: relative; overflow: hidden;
}
.final-cta-bg::before {
  content: '';
  position: absolute; inset: 0;
  background: radial-gradient(ellipse at 50% 100%, rgba(16,185,129,0.12) 0%, transparent 60%);
  pointer-events: none;
}
```

```css
/* BEFORE — footer class (if any reference in index) */
.footer { background: #0f172a; }
```
This class is only in landing.tsx (the alternate file), not index.tsx. Skip if absent.

- [ ] **Step 2: Update light-section CSS (eyebrows, cards, tabs)**

Still in `frontend/src/pages/index.tsx`, update these light-surface styles:

```css
/* BEFORE — section eyebrow (light bg) */
.section-eyebrow {
  display: inline-flex; align-items: center; gap: 8px;
  background: #f0fdf4; color: #16a34a;
  border-radius: 99px; padding: 5px 14px;
  font-size: 12px; font-weight: 700;
  text-transform: uppercase; letter-spacing: 0.5px;
  margin-bottom: 16px;
}
```
```css
/* AFTER */
.section-eyebrow {
  display: inline-flex; align-items: center; gap: 6px;
  font-size: 11px; font-weight: 700;
  color: #94a3b8;
  text-transform: uppercase; letter-spacing: 1.2px;
  margin-bottom: 14px;
}
```

In every JSX location that renders a `.section-eyebrow`, replace the inner icon with a dot span. For example:

```tsx
/* BEFORE */
<div className="section-eyebrow">
  <Zap className="w-3 h-3" /> Why teams choose VolunteerFlow
</div>
```
```tsx
/* AFTER */
<div className="section-eyebrow">
  <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#10b981', display: 'inline-block', flexShrink: 0 }} />
  Why teams choose VolunteerFlow
</div>
```
Do this for all eyebrow divs in the file (there are ~5).

```css
/* BEFORE — section H2 em */
.section-h2 em { color: #10b981; font-style: italic; }
```
Keep — already correct emerald.

```css
/* BEFORE — section H2 weight */
.section-h2 {
  ...
  font-weight: 600;
  ...
  letter-spacing: -0.8px; line-height: 1.15;
  ...
}
```
```css
/* AFTER */
.section-h2 {
  font-family: var(--font-playfair), serif;
  font-size: clamp(28px, 4vw, 40px);
  font-weight: 400; color: #0f172a;
  letter-spacing: -1px; line-height: 1.08;
  margin-bottom: 14px;
}
```

```css
/* BEFORE — benefit card hover */
.benefit-card:hover { border-color: #b5ddc8; box-shadow: 0 16px 40px rgba(0,0,0,0.07); transform: translateY(-4px); }
.benefit-card:hover::before { opacity: 1; background: linear-gradient(90deg, #10b981, #059669); }
```
```css
/* AFTER */
.benefit-card:hover { border-color: rgba(16,185,129,0.3); box-shadow: none; transform: translateY(-3px); }
/* Remove the ::before gradient bar — delete the .benefit-card::before rule entirely */
```

```css
/* BEFORE — usecase active tab */
.usecase-tab.active { background: #0f172a; color: white; border-color: #0f172a; }
```
Keep as-is — dark tab is correct.

```css
/* BEFORE — usecase tab (inactive) */
.usecase-tab {
  padding: 10px 22px; border-radius: 99px;
  ...
  border: 1.5px solid #e2e8f0;
  background: white; color: #64748b;
  ...
}
```
Keep as-is — already correct.

Update the use-case stats color:
```tsx
/* BEFORE — in JSX stats */
<div className="lp-display" style={{ fontSize: 28, fontWeight: 600, color: '#1a7a4a' }}>{s.val}</div>
```
```tsx
/* AFTER */
<div className="lp-display" style={{ fontSize: 28, fontWeight: 400, color: '#10b981', letterSpacing: '-0.5px' }}>{s.val}</div>
```

Update the outcome highlights stats:
```tsx
/* BEFORE */
<div className="lp-display" style={{ fontSize: 40, fontWeight: 600, color: item.accent, ... }}>{item.stat}</div>
```
```tsx
/* AFTER */
<div className="lp-display" style={{ fontSize: 38, fontWeight: 400, color: item.accent, lineHeight: 1, letterSpacing: '-0.5px', marginBottom: 8 }}>{item.stat}</div>
```

Update the use-case check icons:
```tsx
/* BEFORE */
<div style={{ width: 24, height: 24, borderRadius: '50%', background: '#dcf5e8', ... }}>
  <CheckCircle className="w-3.5 h-3.5" style={{ color: '#1a7a4a' }} />
</div>
```
```tsx
/* AFTER */
<div style={{ width: 22, height: 22, borderRadius: '50%', background: 'rgba(16,185,129,0.10)', border: '1px solid rgba(16,185,129,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
  <CheckCircle className="w-3 h-3" style={{ color: '#10b981' }} />
</div>
```

Update the step numbers:
```css
/* BEFORE */
.step-num {
  ...
  background: #0f172a; color: white;
  ...
}
```
```css
/* AFTER */
.step-num {
  width: 40px; height: 40px; border-radius: 50%;
  background: #060a14; color: white;
  border: 1px solid rgba(255,255,255,0.12);
  font-family: var(--font-playfair), serif;
  font-size: 18px; font-weight: 400;
  display: flex; align-items: center; justify-content: center;
  flex-shrink: 0;
  position: relative; z-index: 1;
}
```

Update the section padding (tighten slightly):
```css
/* BEFORE */
.section { padding: 96px 0; }
```
```css
/* AFTER */
.section { padding: 80px 0; }
```

Update the inline final CTA badge:
```tsx
/* BEFORE — in JSX */
<div style={{ ..., background: 'rgba(107,186,138,0.12)', border: '1px solid rgba(107,186,138,0.25)', ..., color: '#6bba8a', ... }}>
```
```tsx
/* AFTER */
<div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: 'rgba(16,185,129,0.10)', border: '1px solid rgba(16,185,129,0.25)', borderRadius: 9999, padding: '4px 12px', fontSize: 11, fontWeight: 700, color: '#34d399', marginBottom: 28, textTransform: 'uppercase', letterSpacing: '0.3px' }}>
```

Update the inline CTA H2:
```tsx
/* BEFORE */
<em style={{ color: '#10b981' }}>volunteer program?</em>
```
Keep as-is — already correct.

Update the inline final CTA check icons:
```tsx
/* BEFORE */
<CheckCircle className="w-3.5 h-3.5" style={{ color: '#6bba8a' }} />
```
```tsx
/* AFTER */
<CheckCircle className="w-3.5 h-3.5" style={{ color: '#10b981' }} />
```

Update the inline `btn-primary` class references (used in JSX as className):
In `PublicNav.tsx` there's no `btn-primary` class. In `index.tsx`, any element using `className="btn-primary"` needs that class defined. Add to the styles block:
```css
.btn-primary {
  display: inline-flex; align-items: center; gap: 8px;
  padding: 10px 22px; background: #10b981;
  border: none; border-radius: 9999px;
  font-size: 14px; font-weight: 600; color: white;
  cursor: pointer; font-family: var(--font-dm-sans), sans-serif;
  transition: all 0.18s; text-decoration: none;
  box-shadow: 0 4px 14px rgba(16,185,129,0.3);
}
.btn-primary:hover { background: #059669; transform: translateY(-1px); }
```

- [ ] **Step 3: Update the btn-outline-dark class**

```css
/* BEFORE */
.btn-outline-dark {
  padding: 14px 28px; border: 1.5px solid rgba(255,255,255,0.15); border-radius: 10px;
  ...
}
```
```css
/* AFTER */
.btn-outline-dark {
  padding: 10px 20px; border: 1.5px solid rgba(255,255,255,0.15); border-radius: 9999px;
  font-size: 14px; font-weight: 600; color: rgba(255,255,255,0.7);
  background: transparent;
  cursor: pointer; font-family: var(--font-dm-sans), sans-serif;
  transition: all 0.18s;
  display: inline-flex; align-items: center; gap: 8px;
  text-decoration: none;
}
.btn-outline-dark:hover { border-color: rgba(255,255,255,0.35); color: white; }
```

Also update the inline "Start free trial" button in the how-it-works section:
```tsx
/* BEFORE — inline style button */
<a href="/signup" style={{ padding: '14px 28px', border: '1.5px solid #e2e8f0', borderRadius: 10, ... }}>
```
```tsx
/* AFTER */
<a href="/signup" style={{ padding: '10px 20px', border: '1.5px solid #e2e8f0', borderRadius: 9999, fontSize: 14, fontWeight: 600, color: '#475569', background: 'white', cursor: 'pointer', fontFamily: 'var(--font-dm-sans), sans-serif', transition: 'all 0.18s', display: 'inline-flex', alignItems: 'center', gap: 8, textDecoration: 'none' }}>
```

- [ ] **Step 4: Verify landing page visually**

With dev server running, open `http://localhost:3000/`:
- Hero: near-black navy bg (not dark green), tight italic headline, emerald pill CTA
- Scroll to benefits: white bg, cards with `#e2e8f0` borders, no shadow on hover (just border color change)
- Eyebrows: small uppercase text with tiny green dot (no green pill background)
- Stats (if visible): serif numbers, dividers
- Use-case tabs: pill-shaped container with pill tabs
- Final CTA: dark navy with subtle emerald glow at bottom
- Footer: dark navy (not dark green)

- [ ] **Step 5: Commit**

```bash
git add frontend/src/pages/index.tsx
git commit -m "design: landing page — emerald/navy redesign, pill CTAs, minimal eyebrows"
```

---

## Task 4: Features Page (features.tsx)

**Files:**
- Modify: `frontend/src/pages/features.tsx`

- [ ] **Step 1: Update hero and dark eyebrow styles**

Open `frontend/src/pages/features.tsx`. In the `styles` template literal:

```css
/* BEFORE */
.fp-hero { background: #0e1c14; ... }
.fp-hero-mesh {
  ...
  background:
    radial-gradient(ellipse at 20% 60%, rgba(26,122,74,0.10) 0%, transparent 50%),
    radial-gradient(ellipse at 85% 25%, rgba(26,122,74,0.05) 0%, transparent 45%);
}
```
```css
/* AFTER */
.fp-hero { background: #060a14; position: relative; overflow: hidden; padding: 140px 0 96px; }
.fp-hero-mesh {
  position: absolute; inset: 0; pointer-events: none;
  background:
    radial-gradient(ellipse at 20% 60%, rgba(16,185,129,0.09) 0%, transparent 50%),
    radial-gradient(ellipse at 85% 25%, rgba(16,185,129,0.04) 0%, transparent 45%);
}
.fp-hero-grid {
  position: absolute; inset: 0; pointer-events: none;
  background-image: linear-gradient(rgba(255,255,255,0.02) 1px, transparent 1px),
                    linear-gradient(90deg, rgba(255,255,255,0.02) 1px, transparent 1px);
  background-size: 40px 40px;
  mask-image: radial-gradient(ellipse at 50% 0%, black 0%, transparent 70%);
}
```

```css
/* BEFORE — dark eyebrow on hero */
.fp-eyebrow {
  ...
  background: rgba(107,186,138,0.12);
  border: 1px solid rgba(107,186,138,0.25);
  ...
  color: #6bba8a;
  ...
}
```
```css
/* AFTER */
.fp-eyebrow {
  display: inline-flex; align-items: center; gap: 6px;
  background: rgba(16,185,129,0.10);
  border: 1px solid rgba(16,185,129,0.25);
  border-radius: 9999px; padding: 4px 12px;
  font-size: 11px; font-weight: 700;
  color: #34d399;
  text-transform: uppercase; letter-spacing: 0.5px;
  margin-bottom: 20px;
}
```

Find any light-section eyebrow classes (e.g., `.fp-eyebrow-light` or `.section-eyebrow`) that use `#f0fdf4`/`#dcf5e8` as background and replace with the dot pattern:
```css
/* BEFORE — light eyebrow */
.fp-section-eyebrow {
  background: #dcf5e8; color: #1a7a4a; border-radius: 99px; padding: 5px 14px; ...
}
```
```css
/* AFTER */
.fp-section-eyebrow {
  display: inline-flex; align-items: center; gap: 6px;
  font-size: 11px; font-weight: 700;
  color: #94a3b8;
  text-transform: uppercase; letter-spacing: 1.2px;
  margin-bottom: 14px;
}
```
In JSX, replace the inner icon/content with a green dot span (same pattern as Task 3 Step 2).

- [ ] **Step 2: Replace all remaining army-green accent values**

Search the entire `features.tsx` file for these patterns and replace:
- `#1a7a4a` → `#10b981`
- `#6bba8a` → `#34d399`
- `#0e1c14` → `#060a14`
- `rgba(26,122,74,` → `rgba(16,185,129,`
- `rgba(107,186,138,` → `rgba(16,185,129,`
- `#dcf5e8` → remove (use transparent + dot pattern in JSX)
- `border-radius: 8px` on buttons → `border-radius: 9999px`
- `border-radius: 10px` on buttons → `border-radius: 9999px`
- `border-radius: 12px` on buttons → `border-radius: 9999px`
- `font-weight: 600` on Playfair headings → `font-weight: 400`

- [ ] **Step 3: Update card hover style**

Find any card hover styles with box-shadow:
```css
/* BEFORE */
.fp-feature-card:hover { box-shadow: 0 16px 40px rgba(16,185,129,0.08); border-color: #d1fae5; ... }
```
```css
/* AFTER */
.fp-feature-card:hover { border-color: rgba(16,185,129,0.3); box-shadow: none; transform: translateY(-2px); }
```

- [ ] **Step 4: Verify visually**

Open `http://localhost:3000/features`:
- Hero: dark navy (not dark green), green dot badge, italic headline
- Light sections: no green pill eyebrows, just dot + uppercase text
- No army green anywhere (check every green element)

- [ ] **Step 5: Commit**

```bash
git add frontend/src/pages/features.tsx
git commit -m "design: features page — emerald/navy redesign"
```

---

## Task 5: Pricing Page (pricing.tsx)

**Files:**
- Modify: `frontend/src/pages/pricing.tsx`

- [ ] **Step 1: Update hero and eyebrow CSS**

Open `frontend/src/pages/pricing.tsx`. In `pageStyles`:

```css
/* BEFORE */
.pricing-hero-bg { background: #0e1c14; ... }
.pricing-hero-mesh {
  ...
  background:
    radial-gradient(ellipse at 20% 50%, rgba(26,122,74,0.10) 0%, transparent 55%),
    radial-gradient(ellipse at 80% 20%, rgba(26,122,74,0.05) 0%, transparent 45%);
}
```
```css
/* AFTER */
.pricing-hero-bg { background: #060a14; position: relative; overflow: hidden; }
.pricing-hero-mesh {
  position: absolute; inset: 0; pointer-events: none;
  background:
    radial-gradient(ellipse at 20% 50%, rgba(16,185,129,0.09) 0%, transparent 55%),
    radial-gradient(ellipse at 80% 20%, rgba(16,185,129,0.04) 0%, transparent 45%);
}
.pricing-hero-grid {
  position: absolute; inset: 0; pointer-events: none;
  background-image: linear-gradient(rgba(255,255,255,0.02) 1px, transparent 1px),
                    linear-gradient(90deg, rgba(255,255,255,0.02) 1px, transparent 1px);
  background-size: 40px 40px;
  mask-image: radial-gradient(ellipse at 50% 0%, black 0%, transparent 70%);
}
```

```css
/* BEFORE — dark eyebrow */
.pricing-eyebrow {
  ...
  background: rgba(107,186,138,0.12);
  border: 1px solid rgba(107,186,138,0.25);
  ...
  color: #6bba8a;
  ...
}
```
```css
/* AFTER */
.pricing-eyebrow {
  display: inline-flex; align-items: center; gap: 6px;
  background: rgba(16,185,129,0.10);
  border: 1px solid rgba(16,185,129,0.25);
  border-radius: 9999px; padding: 4px 12px;
  font-size: 11px; font-weight: 700;
  color: #34d399;
  text-transform: uppercase; letter-spacing: 0.5px;
  margin-bottom: 20px;
}
```

```css
/* BEFORE — light eyebrow */
.pricing-eyebrow-light {
  ...
  background: #dcf5e8; color: #1a7a4a;
  ...
}
```
```css
/* AFTER */
.pricing-eyebrow-light {
  display: inline-flex; align-items: center; gap: 6px;
  font-size: 11px; font-weight: 700;
  color: #94a3b8;
  text-transform: uppercase; letter-spacing: 1.2px;
  margin-bottom: 14px;
}
```

Update the pulsing dot:
```css
/* BEFORE */
.pricing-eyebrow-dot { width: 6px; height: 6px; border-radius: 50%; background: #6bba8a; ... }
```
```css
/* AFTER */
.pricing-eyebrow-dot { width: 5px; height: 5px; border-radius: 50%; background: #10b981; animation: pulse-dot 2s infinite; }
```

- [ ] **Step 2: Replace all remaining army-green values**

Search and replace throughout `pricing.tsx`:
- `#1a7a4a` → `#10b981`
- `#6bba8a` → `#34d399`
- `#0e1c14` → `#060a14`
- `rgba(26,122,74,` → `rgba(16,185,129,`
- `rgba(107,186,138,` → `rgba(16,185,129,`
- `#dcf5e8` → `rgba(16,185,129,0.08)` (when used as a card/badge background)
- Any button `border-radius: 8px`, `10px`, or `12px` → `9999px`
- `font-weight: 600` on Playfair Display elements → `font-weight: 400`

Note: The pricing page uses `PLAN_BORDER` Tailwind classes like `border-emerald-500` — these are correct and should remain unchanged. The `border-amber-500` for the impact plan is also fine.

- [ ] **Step 3: Verify visually**

Open `http://localhost:3000/pricing`:
- Hero: dark navy, no dark-green tint
- Plan cards: emerald border on recommended plan still works via Tailwind
- No army-green (`#1a7a4a`, `#6bba8a`) visible anywhere

- [ ] **Step 4: Commit**

```bash
git add frontend/src/pages/pricing.tsx
git commit -m "design: pricing page — emerald/navy redesign"
```

---

## Task 6: How It Works Page (how-it-works.tsx)

**Files:**
- Modify: `frontend/src/pages/how-it-works.tsx`

- [ ] **Step 1: Update hero and eyebrow CSS**

Open `frontend/src/pages/how-it-works.tsx`. In `styles`:

```css
/* BEFORE */
.hiw-hero { background: #0e1c14; ... }
.hiw-hero-mesh {
  ...
  background:
    radial-gradient(ellipse at 15% 60%, rgba(26,122,74,0.10) 0%, transparent 50%),
    radial-gradient(ellipse at 85% 25%, rgba(245,158,11,0.06) 0%, transparent 45%);
}
```
```css
/* AFTER */
.hiw-hero { background: #060a14; position: relative; overflow: hidden; padding: 140px 0 96px; }
.hiw-hero-mesh {
  position: absolute; inset: 0; pointer-events: none;
  background:
    radial-gradient(ellipse at 15% 60%, rgba(16,185,129,0.09) 0%, transparent 50%),
    radial-gradient(ellipse at 85% 25%, rgba(16,185,129,0.04) 0%, transparent 45%);
}
.hiw-hero-grid {
  position: absolute; inset: 0; pointer-events: none;
  background-image: linear-gradient(rgba(255,255,255,0.02) 1px, transparent 1px),
                    linear-gradient(90deg, rgba(255,255,255,0.02) 1px, transparent 1px);
  background-size: 40px 40px;
  mask-image: radial-gradient(ellipse at 50% 0%, black 0%, transparent 70%);
}
```

```css
/* BEFORE — dark eyebrow */
.hiw-eyebrow-dark {
  ...
  background: rgba(26,122,74,0.12);
  border: 1px solid rgba(26,122,74,0.25);
  ...
  color: #6bba8a;
  ...
}
```
```css
/* AFTER */
.hiw-eyebrow-dark {
  display: inline-flex; align-items: center; gap: 6px;
  background: rgba(16,185,129,0.10);
  border: 1px solid rgba(16,185,129,0.25);
  border-radius: 9999px; padding: 4px 12px;
  font-size: 11px; font-weight: 700;
  color: #34d399;
  text-transform: uppercase; letter-spacing: 0.5px;
  margin-bottom: 20px;
}
```

```css
/* BEFORE — light eyebrow */
.hiw-eyebrow {
  ...
  background: #f0fdf4; color: #16a34a;
  border-radius: 99px; padding: 5px 14px;
  ...
}
```
```css
/* AFTER */
.hiw-eyebrow {
  display: inline-flex; align-items: center; gap: 6px;
  font-size: 11px; font-weight: 700;
  color: #94a3b8;
  text-transform: uppercase; letter-spacing: 1.2px;
  margin-bottom: 14px;
}
```

In JSX, update all `.hiw-eyebrow` usages to include the dot span and remove the icon:
```tsx
/* BEFORE */
<div className="hiw-eyebrow"><Zap className="w-3 h-3" /> Label Text</div>
```
```tsx
/* AFTER */
<div className="hiw-eyebrow">
  <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#10b981', display: 'inline-block', flexShrink: 0 }} />
  Label Text
</div>
```

- [ ] **Step 2: Replace all remaining army-green values**

Search and replace throughout `how-it-works.tsx`:
- `#1a7a4a` → `#10b981`
- `#6bba8a` → `#34d399`
- `#0e1c14` → `#060a14`
- `rgba(26,122,74,` → `rgba(16,185,129,`
- `#f0fdf4` → transparent (handled by dot-only eyebrow)
- `#16a34a` → `#10b981` (any remaining icon/text in light sections)
- `#dcf5e8` → `rgba(16,185,129,0.08)`
- Button border-radius 8/10/12px → `9999px`
- `font-weight: 600` on Playfair → `font-weight: 400`

Update step numbers if they reference any green:
Find step-number circles and ensure they use `background: #060a14` with `border: 1px solid rgba(255,255,255,0.12)` if they appear on dark surfaces, or `background: #0f172a` with that same border on light/white page backgrounds.

- [ ] **Step 3: Verify visually**

Open `http://localhost:3000/how-it-works`:
- Hero: dark navy, no dark-green tint
- Step numbers: dark circle with subtle white border
- Light sections: dot eyebrows, no green pill backgrounds

- [ ] **Step 4: Commit**

```bash
git add frontend/src/pages/how-it-works.tsx
git commit -m "design: how-it-works page — emerald/navy redesign"
```

---

## Task 7: About Page (about.tsx)

**Files:**
- Modify: `frontend/src/pages/about.tsx`

- [ ] **Step 1: Update hero CSS**

Open `frontend/src/pages/about.tsx`. In `pageStyles`:

```css
/* BEFORE */
.about-hero-bg { background: #0e1c14; ... }
.about-hero-mesh {
  ...
  background:
    radial-gradient(ellipse at 20% 50%, rgba(26,122,74,0.12) 0%, transparent 55%),
    radial-gradient(ellipse at 80% 20%, rgba(26,122,74,0.06) 0%, transparent 45%),
    radial-gradient(ellipse at 60% 80%, rgba(245,158,11,0.07) 0%, transparent 40%);
}
```
```css
/* AFTER */
.about-hero-bg { background: #060a14; position: relative; overflow: hidden; }
.about-hero-mesh {
  position: absolute; inset: 0; pointer-events: none;
  background:
    radial-gradient(ellipse at 20% 50%, rgba(16,185,129,0.10) 0%, transparent 55%),
    radial-gradient(ellipse at 80% 20%, rgba(16,185,129,0.05) 0%, transparent 45%);
}
.about-hero-grid {
  position: absolute; inset: 0; pointer-events: none;
  background-image: linear-gradient(rgba(255,255,255,0.02) 1px, transparent 1px),
                    linear-gradient(90deg, rgba(255,255,255,0.02) 1px, transparent 1px);
  background-size: 40px 40px;
  mask-image: radial-gradient(ellipse at 50% 0%, black 0%, transparent 70%);
}
```

```css
/* BEFORE — veteran badge (hero pill) */
.about-veteran-badge {
  ...
  background: rgba(26,122,74,0.12);
  border: 1px solid rgba(107,186,138,0.30);
  ...
  color: #6bba8a;
  ...
}
.about-veteran-badge-dot { ... background: #6bba8a; ... }
```
```css
/* AFTER */
.about-veteran-badge {
  display: inline-flex; align-items: center; gap: 8px;
  background: rgba(16,185,129,0.10);
  border: 1px solid rgba(16,185,129,0.25);
  border-radius: 9999px; padding: 5px 12px;
  font-size: 11px; font-weight: 700; color: #34d399;
  text-transform: uppercase; letter-spacing: 0.3px;
  margin-bottom: 14px;
}
.about-veteran-badge-dot {
  width: 5px; height: 5px; border-radius: 50%;
  background: #10b981;
  flex-shrink: 0;
}
```

```css
/* BEFORE — dark eyebrow */
.about-eyebrow-dark {
  ...
  background: rgba(26,122,74,0.12);
  border: 1px solid rgba(26,122,74,0.25);
  ...
  color: #6bba8a;
  ...
}
```
```css
/* AFTER */
.about-eyebrow-dark {
  display: inline-flex; align-items: center; gap: 6px;
  background: rgba(16,185,129,0.10);
  border: 1px solid rgba(16,185,129,0.25);
  border-radius: 9999px; padding: 4px 12px;
  font-size: 11px; font-weight: 700;
  color: #34d399;
  text-transform: uppercase; letter-spacing: 0.5px;
  margin-bottom: 20px;
}
```

- [ ] **Step 2: Replace all remaining army-green values**

Search and replace throughout `about.tsx`:
- `#1a7a4a` → `#10b981`
- `#6bba8a` → `#34d399`
- `#0e1c14` → `#060a14`
- `rgba(26,122,74,` → `rgba(16,185,129,`
- `rgba(107,186,138,` → `rgba(16,185,129,`
- `#dcf5e8` → `rgba(16,185,129,0.08)`
- `#f0fdf4` → transparent
- `#16a34a` → `#10b981`
- Button border-radius 8/10/12px → `9999px`
- `font-weight: 600` on Playfair → `font-weight: 400`

Any light-section eyebrows using green pill styles → dot pattern (remove bg, add dot span in JSX).

- [ ] **Step 3: Verify visually**

Open `http://localhost:3000/about`:
- Hero: dark navy
- All green accents are vibrant emerald (#10b981), not muted army green
- No pill-shaped green eyebrow badges on light sections

- [ ] **Step 4: Commit**

```bash
git add frontend/src/pages/about.tsx
git commit -m "design: about page — emerald/navy redesign"
```

---

## Task 8: Cross-Site Verification Pass

- [ ] **Step 1: Run full visual pass across all pages**

With dev server running (`http://localhost:3000`), check each page:

| Page | Check |
|------|-------|
| `/` | Hero navy, pill CTAs, card hover border-only, dot eyebrows |
| `/features` | Hero navy, no green pill eyebrows |
| `/pricing` | Hero navy, recommended plan emerald border (Tailwind still works) |
| `/how-it-works` | Hero navy, dark step circles, dot eyebrows |
| `/about` | Hero navy, veteran badge uses new emerald, no army green |
| Nav (all pages) | Scrolled: near-black navy, pill "Start free" button |
| Footer (all pages) | Dark navy (not dark green) |

- [ ] **Step 2: Grep for leftover old values**

Run these to catch any missed replacements:

```bash
cd frontend/src
grep -rn "#0e1c14\|#1a7a4a\|#6bba8a\|#155f3a\|rgba(26,122,74\|rgba(107,186,138\|#dcf5e8\|#0d1a11" --include="*.tsx"
```

Expected output: no matches. If any appear, fix and commit.

```bash
grep -rn "border-radius: 8px\|border-radius: 10px\|border-radius: 12px" --include="*.tsx" | grep -i "btn\|button\|cta\|nav-cta"
```

If button elements still have non-pill border-radius, fix them.

- [ ] **Step 3: Final commit**

```bash
git add -A
git commit -m "design: public site redesign complete — emerald/navy, Supabase-inspired"
```
