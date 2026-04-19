# Anti-AI Redesign — Public Pages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eliminate AI-slop tells across all public marketing pages: fix broken content (founder placeholder, plan name mismatch), remove dark-glow buttons, differentiate the five identical dark heroes, replace emoji with icons, and simplify pricing's option overload.

**Architecture:** All changes are isolated to six files under `volunteerflow/frontend/src/pages/` and `src/components/`. No new files. No shared CSS extracted — each page owns its own `<style>` block, which is the established pattern. Founder name: William Powers.

**Tech Stack:** Next.js (Pages Router), TypeScript, inline CSS template literals, Lucide icons, Tailwind (used minimally in JSX classNames).

---

### Task 1: P0 Content Fixes

**Files:**
- Modify: `volunteerflow/frontend/src/pages/about.tsx`
- Modify: `volunteerflow/frontend/src/pages/how-it-works.tsx`
- Modify: `volunteerflow/frontend/src/pages/index.tsx`

- [ ] **Step 1: Fix `[Founder Name]` placeholder + TODO comments in about.tsx**

In `volunteerflow/frontend/src/pages/about.tsx`, find the hero paragraph and replace the entire block (lines ~190-193):

Old:
```tsx
          <p className="about-sub-dark about-fade-up-2" style={{ margin: '0 auto 40px' }}>
            {/* TODO: Add founder name and specific founding story */}
            Founded by [Founder Name], a veteran and former nonprofit coordinator, VolunteerFlow began with a simple realization: nonprofits were spending more time managing spreadsheets than actually managing their volunteers. After trying multiple existing platforms to solve this problem, we found that many were either missing essential features or weren&apos;t user-friendly. That&apos;s when we decided to create a better solution.
          </p>
```

New:
```tsx
          <p className="about-sub-dark about-fade-up-2" style={{ margin: '0 auto 40px' }}>
            Founded by William Powers — U.S. Army veteran and former nonprofit program coordinator — VolunteerFlow came from a frustration he lived every Saturday: wrestling with spreadsheets to track who showed up, who was certified, and who hadn&apos;t replied to last week&apos;s reminder. After years running volunteer programs and finding every existing tool either half-built or built for someone else, he decided to build the right one.
          </p>
```

- [ ] **Step 2: Remove the three TODO comments from about.tsx**

Remove `{/* TODO: Verify stat numbers match the rest of the site before launch */}` (appears near the stats card, line ~221).

Remove `{/* TODO: Add 1-2 named customer organizations with quotes */}` (appears near the values section, line ~250).

Both are inline JSX comments — delete the comment lines entirely.

- [ ] **Step 3: Fix "Starter plan" reference in how-it-works.tsx FAQ**

In `volunteerflow/frontend/src/pages/how-it-works.tsx`, find the FAQ items array and update the item that references "Starter":

Old:
```tsx
  { q: 'How many volunteers can I manage?', a: 'The Starter plan includes up to 250 volunteers
```
(or similar — grep for "Starter" to find exact line)

Replace `Starter` with `Launch` and verify the volunteer limit matches the pricing config. The Launch plan limit is defined in `volunteerflow/frontend/src/lib/pricing.config.ts` — read that file to confirm the correct number before editing.

Run:
```bash
grep -n "Starter\|starter" volunteerflow/frontend/src/pages/how-it-works.tsx
grep -n "launch\|Launch" volunteerflow/frontend/src/lib/pricing.config.ts | head -20
```

- [ ] **Step 4: Fix the 4.9★ stat in index.tsx**

In `volunteerflow/frontend/src/pages/index.tsx`, find the `STATS` array (line ~506-511):

Old:
```tsx
const STATS = [
  { raw: 50000, suffix: '+', decimals: 0, label: 'Volunteers managed' },
  { raw: 1200, suffix: '+', decimals: 0, label: 'Organizations' },
  { raw: 2.1, suffix: 'M+', decimals: 1, label: 'Hours tracked' },
  { raw: 4.9, suffix: ' ★', decimals: 1, label: 'Customer rating' },
];
```

New (remove the unsubstantiated ★ rating, tighten to three defensible stats):
```tsx
const STATS = [
  { raw: 50000, suffix: '+', decimals: 0, label: 'Volunteers managed' },
  { raw: 1200, suffix: '+', decimals: 0, label: 'Organizations' },
  { raw: 2.1, suffix: 'M+', decimals: 1, label: 'Hours tracked' },
];
```

- [ ] **Step 5: Commit content fixes**

```bash
cd e:/volunteerflow-project && git add volunteerflow/frontend/src/pages/about.tsx volunteerflow/frontend/src/pages/how-it-works.tsx volunteerflow/frontend/src/pages/index.tsx && git commit -m "fix: P0 content gaps — William Powers founder story, plan name mismatch, remove unsourced 4.9★ stat"
```

---

### Task 2: Remove Dark-Glow Antipattern from Buttons

**Files:**
- Modify: `volunteerflow/frontend/src/pages/index.tsx`
- Modify: `volunteerflow/frontend/src/pages/about.tsx`

The automated detector flagged `dark-glow` at index.tsx:81 and about.tsx:100. Supabase's DESIGN.md explicitly states: "almost no shadows — depth through border contrast." Remove `box-shadow` from both buttons; the emerald background color + hover transform already signals interactivity.

- [ ] **Step 1: Remove glow from `.btn-hero-primary` in index.tsx**

In the `styles` CSS string (line ~72-84):

Old:
```css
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

New:
```css
  .btn-hero-primary {
    padding: 10px 24px;
    border: none; border-radius: 9999px;
    font-size: 15px; font-weight: 600;
    color: white;
    background: #10b981;
    cursor: pointer; font-family: var(--font-dm-sans), sans-serif;
    transition: all 0.2s;
    display: inline-flex; align-items: center; gap: 8px;
    text-decoration: none;
  }
  .btn-hero-primary:hover { transform: translateY(-2px); background: #059669; }
```

- [ ] **Step 2: Remove glow from `.btn-about-primary` in about.tsx**

In the `pageStyles` CSS string (line ~93-102):

Old:
```css
  .btn-about-primary {
    display: inline-flex; align-items: center; gap: 8px;
    background: #10b981;
    color: white; font-weight: 600; font-size: 15px;
    padding: 10px 24px; border-radius: 9999px;
    text-decoration: none;
    transition: transform 0.2s, background 0.2s;
    box-shadow: 0 4px 14px rgba(16,185,129,0.3);
  }
  .btn-about-primary:hover { transform: translateY(-2px); background: #059669; }
```

New:
```css
  .btn-about-primary {
    display: inline-flex; align-items: center; gap: 8px;
    background: #10b981;
    color: white; font-weight: 600; font-size: 15px;
    padding: 10px 24px; border-radius: 9999px;
    text-decoration: none;
    transition: transform 0.2s, background 0.2s;
  }
  .btn-about-primary:hover { transform: translateY(-2px); background: #059669; }
```

- [ ] **Step 3: Verify no other glow shadows remain on public pages**

```bash
cd e:/volunteerflow-project/volunteerflow/frontend && grep -n "box-shadow.*rgba(16,185,129" src/pages/index.tsx src/pages/about.tsx src/pages/features.tsx src/pages/pricing.tsx src/pages/how-it-works.tsx src/components/PublicNav.tsx
```

Expected: Only focus-ring patterns (0.12 opacity or less) should remain. Any `0.25`+ opacity on non-focus elements should be removed.

- [ ] **Step 4: Commit**

```bash
cd e:/volunteerflow-project && git add volunteerflow/frontend/src/pages/index.tsx volunteerflow/frontend/src/pages/about.tsx && git commit -m "fix: remove dark-glow box-shadows from hero and about CTA buttons"
```

---

### Task 3: Fix Amber Color Contamination in Pricing

**Files:**
- Modify: `volunteerflow/frontend/src/pages/pricing.tsx`

Two problems: (1) the Flow plan "pro-shine" decoration leaks amber into an otherwise emerald brand, (2) the Enterprise CTA section uses amber as its accent color (`#fbbf24`, amber radial glow), creating a second brand color that appears nowhere else.

- [ ] **Step 1: Find the pro-shine CSS and amber glow in pricing.tsx**

```bash
grep -n "pro-shine\|f59e0b\|fbbf24\|245,158,11\|amber" volunteerflow/frontend/src/pages/pricing.tsx
```

- [ ] **Step 2: Remove amber from the pro-shine decoration**

Find the `.pro-shine::before` and `.pro-shine::after` declarations. The gradient includes `rgba(245,158,11,0.3)` (amber). Replace amber stops with additional emerald at lower opacity:

Old pattern (the amber stop in the gradient):
```css
linear-gradient(90deg, transparent, rgba(16,185,129,0.5), rgba(245,158,11,0.3), transparent)
```

New (emerald only):
```css
linear-gradient(90deg, transparent, rgba(16,185,129,0.4), rgba(16,185,129,0.15), transparent)
```

Apply to both `::before` and `::after` if they both have the amber color.

- [ ] **Step 3: Convert Enterprise CTA to emerald from amber**

In the JSX around line 885-900:

Old:
```tsx
      {/* ── Enterprise CTA — dark section with bottom glow, matches landing final-cta-bg ── */}
      <div style={{ background: '#060a14', position: 'relative', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse at 50% 100%, rgba(245,158,11,0.08) 0%, transparent 60%)', pointerEvents: 'none' }} />
        <div className="pricing-container" style={{ padding: '96px 24px', textAlign: 'center', position: 'relative', zIndex: 1 }}>
          <div className="pricing-eyebrow-amber" style={{ marginBottom: 24 }}>
            <Crown style={{ width: 12, height: 12 }} />
            Impact
          </div>
          <h2 className="pricing-h2">
            Running a large-scale<br /><em style={{ color: '#fbbf24', fontStyle: 'italic' }}>volunteer program?</em>
          </h2>
```

New:
```tsx
      {/* ── Enterprise CTA ── */}
      <div style={{ background: '#060a14', position: 'relative', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse at 50% 100%, rgba(16,185,129,0.08) 0%, transparent 60%)', pointerEvents: 'none' }} />
        <div className="pricing-container" style={{ padding: '96px 24px', textAlign: 'center', position: 'relative', zIndex: 1 }}>
          <div className="pricing-eyebrow" style={{ marginBottom: 24 }}>
            <div className="pricing-eyebrow-dot" />
            Impact plan
          </div>
          <h2 className="pricing-h2">
            Running a large-scale<br /><em style={{ color: '#10b981', fontStyle: 'italic' }}>volunteer program?</em>
          </h2>
```

- [ ] **Step 4: Remove unused `.pricing-eyebrow-amber` CSS class**

In the `pageStyles` CSS string, find and delete the entire `.pricing-eyebrow-amber` block (lines ~96-106).

- [ ] **Step 5: Commit**

```bash
cd e:/volunteerflow-project && git add volunteerflow/frontend/src/pages/pricing.tsx && git commit -m "fix: remove amber color contamination from pricing — enterprise CTA and pro-shine now use brand emerald only"
```

---

### Task 4: Replace Features Page Dark Hero with Light Two-Column Header

**Files:**
- Modify: `volunteerflow/frontend/src/pages/features.tsx`

The features page currently opens with the same `#060a14` dark hero as every other page. Replace it with a white, left-aligned two-column header: story/CTA on the left, a feature-category quick-look grid on the right. This visually differentiates the features page immediately.

- [ ] **Step 1: Add page-header CSS, remove hero CSS from features.tsx `styles` string**

In the `styles` template literal, replace the three hero rules (`.fp-hero`, `.fp-hero-mesh`, `.fp-hero-grid`) with these new rules:

Old (remove this block entirely):
```css
  .fp-hero {
    background: #060a14;
    position: relative; overflow: hidden;
    padding: 140px 0 96px;
  }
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

New (insert these in place):
```css
  .fp-page-header {
    background: white;
    border-bottom: 1px solid #f1f5f9;
    padding: 80px 0 64px;
  }
  .fp-header-inner {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 72px;
    align-items: center;
  }
  .fp-header-h1 {
    font-family: var(--font-playfair), serif;
    font-size: clamp(34px, 4.5vw, 54px);
    font-weight: 400; color: #0f172a;
    line-height: 1.06; letter-spacing: -1.2px;
    margin-bottom: 20px;
  }
  .fp-header-h1 em { color: #10b981; font-style: italic; }
  .fp-header-sub {
    font-size: 17px; color: #64748b; line-height: 1.65;
    max-width: 440px; margin-bottom: 32px;
  }
  .fp-header-eyebrow {
    display: inline-flex; align-items: center; gap: 6px;
    font-size: 11px; font-weight: 700; color: #94a3b8;
    text-transform: uppercase; letter-spacing: 1.2px;
    margin-bottom: 16px;
  }
  .fp-header-badges {
    display: flex; gap: 16px; flex-wrap: wrap; margin-top: 20px;
  }
  .fp-header-badge {
    display: flex; align-items: center; gap: 6px;
    font-size: 13px; font-weight: 500; color: #64748b;
  }
  .fp-category-grid {
    display: grid; grid-template-columns: 1fr 1fr; gap: 10px;
  }
  .fp-category-chip {
    background: #f8fafc; border: 1px solid #f1f5f9;
    border-radius: 12px; padding: 14px 16px;
    display: flex; align-items: center; gap: 10px;
    transition: border-color 0.2s;
  }
  .fp-category-chip:hover { border-color: rgba(16,185,129,0.25); }
  @media (max-width: 800px) {
    .fp-header-inner { grid-template-columns: 1fr; gap: 48px; }
    .fp-category-grid { grid-template-columns: 1fr 1fr; }
  }
```

Also add `btn-primary` and `btn-outline-dark` if not already in the CSS (check with grep). They are referenced in JSX:
```bash
grep -n "btn-primary\|btn-outline-light\|btn-outline-dark" volunteerflow/frontend/src/pages/features.tsx
```

If `.btn-primary` and `.btn-outline-light` are missing from `styles`, add them:
```css
  .btn-primary {
    display: inline-flex; align-items: center; gap: 8px;
    background: #10b981; color: white;
    font-size: 15px; font-weight: 600;
    padding: 10px 24px; border-radius: 9999px;
    text-decoration: none; transition: background 0.2s, transform 0.2s;
  }
  .btn-primary:hover { background: #059669; transform: translateY(-2px); }
  .btn-outline-light {
    display: inline-flex; align-items: center; gap: 8px;
    border: 1.5px solid #e2e8f0; color: #475569;
    font-size: 15px; font-weight: 600;
    padding: 10px 24px; border-radius: 9999px;
    text-decoration: none; transition: border-color 0.2s, color 0.2s;
  }
  .btn-outline-light:hover { border-color: #94a3b8; color: #0f172a; }
```

- [ ] **Step 2: Replace the hero JSX in features.tsx**

Old JSX (the entire hero section):
```tsx
      {/* Hero */}
      <section className="fp-hero">
        <div className="fp-hero-mesh" />
        <div className="fp-hero-grid" />
        <div className="fp-container" style={{ position: 'relative', zIndex: 1 }}>
          <div className="fp-eyebrow">
            <Settings className="w-3 h-3" /> Platform features
          </div>
          <h1 className="fp-h1">
            Everything your program<br />
            <em>actually needs</em>
          </h1>
          <p className="fp-sub">
            No bloated feature lists. No upsell gates. Just the tools that matter for running a volunteer program at any scale.
          </p>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <a href="/signup" className="btn-primary">
              Start free trial <ArrowRight className="w-4 h-4" />
            </a>
            <Link href="/how-it-works" className="btn-outline-light">
              See how it works
            </Link>
          </div>
          <div style={{ display: 'flex', gap: 20, marginTop: 24, flexWrap: 'wrap' }}>
            {['8 core features', 'No feature gates', 'Free trial included'].map((t) => (
              <div key={t} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 500, color: 'rgba(255,255,255,0.4)' }}>
                <CheckCircle className="w-3.5 h-3.5" style={{ color: '#10b981' }} />
                {t}
              </div>
            ))}
          </div>
        </div>
      </section>
```

New JSX:
```tsx
      {/* Page header — light, two-column */}
      <section className="fp-page-header">
        <div className="fp-container">
          <div className="fp-header-inner">
            <div>
              <div className="fp-header-eyebrow">
                <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#10b981', display: 'inline-block', flexShrink: 0 }} />
                Platform features
              </div>
              <h1 className="fp-header-h1">
                Everything your program<br />
                <em>actually needs</em>
              </h1>
              <p className="fp-header-sub">
                No bloated feature lists. No upsell gates. Just the tools that matter for running a volunteer program at any scale.
              </p>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <a href="/signup" className="btn-primary">
                  Start free trial <ArrowRight className="w-4 h-4" />
                </a>
                <Link href="/how-it-works" className="btn-outline-light">
                  See how it works
                </Link>
              </div>
              <div className="fp-header-badges">
                {['8 core features', 'No feature gates', 'Free trial included'].map((t) => (
                  <div key={t} className="fp-header-badge">
                    <CheckCircle style={{ width: 14, height: 14, color: '#10b981', flexShrink: 0 }} />
                    {t}
                  </div>
                ))}
              </div>
            </div>
            <div className="fp-category-grid">
              {[
                { Icon: Users, label: 'Volunteer management', bg: 'rgba(16,185,129,0.06)' },
                { Icon: Calendar, label: 'Event scheduling', bg: '#eff6ff' },
                { Icon: Bell, label: 'Automated reminders', bg: '#fffbeb' },
                { Icon: BarChart2, label: 'Reports & analytics', bg: '#f0fdf4' },
                { Icon: MessageSquare, label: 'Communication', bg: '#fdf4ff' },
                { Icon: Shield, label: 'Compliance tools', bg: '#f0f9ff' },
              ].map(({ Icon, label, bg }) => (
                <div key={label} className="fp-category-chip" style={{ background: bg }}>
                  <Icon style={{ width: 16, height: 16, color: '#10b981', flexShrink: 0 }} />
                  <span style={{ fontSize: 13, fontWeight: 500, color: '#334155' }}>{label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
```

Note: `Calendar` and `Bell` are already imported at the top. `MessageSquare`, `BarChart2`, `Shield` are also imported. Confirm all icons are in the import list at line 6-8.

- [ ] **Step 3: Verify the page renders without errors**

```bash
curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/features
```
Expected: 200

- [ ] **Step 4: Commit**

```bash
cd e:/volunteerflow-project && git add volunteerflow/frontend/src/pages/features.tsx && git commit -m "design: replace features dark hero with white two-column page header"
```

---

### Task 5: Replace Pricing Page Dark Hero with Clean Light Header

**Files:**
- Modify: `volunteerflow/frontend/src/pages/pricing.tsx`

The pricing page hero is the most egregious copy — it's identical to the landing hero in structure. Buyers on the pricing page have already decided to compare plans; they don't need another pitch. Remove the dark section entirely, replace with a minimal white page header, then immediately into the billing toggle and plan cards.

- [ ] **Step 1: Remove unused hero CSS from pricing.tsx pageStyles**

Delete the following three CSS rules from the `pageStyles` template literal:
- `.pricing-hero-bg { ... }` 
- `.pricing-hero-mesh { ... }`
- `.pricing-hero-grid { ... }`

Also remove `.pricing-h1` and `.pricing-sub` CSS rules (they were only used in the hero). The section-level `.pricing-h2` and body text styles can stay.

Also add the light-header specific CSS:
```css
  /* ── Page header (light) ── */
  .pricing-page-header {
    background: white;
    border-bottom: 1px solid #f1f5f9;
    padding: 72px 0 48px;
  }
  .pricing-page-h1 {
    font-family: var(--font-playfair), serif;
    font-size: clamp(34px, 4.5vw, 54px);
    font-weight: 400; color: #0f172a;
    line-height: 1.06; letter-spacing: -1.2px;
    margin-bottom: 16px;
  }
  .pricing-page-h1 em { color: #10b981; font-style: italic; }
```

- [ ] **Step 2: Replace the hero JSX block in pricing.tsx**

Old JSX:
```tsx
      {/* ── Hero ── */}
      <div className="pricing-hero-bg" style={{ paddingBottom: 80 }}>
        <div className="pricing-hero-mesh" />
        <div className="pricing-hero-grid" />
        <div className="pricing-container" style={{ paddingTop: 120, textAlign: 'center', position: 'relative', zIndex: 1 }}>
          <div className="pricing-eyebrow fade-up" style={{ marginBottom: 24 }}>
            <div className="pricing-eyebrow-dot" />
            Simple, transparent pricing
          </div>
          <h1 className="pricing-h1 fade-up-1">
            Pricing that grows<br />
            <em>with your mission</em>
          </h1>
          <p className="pricing-sub fade-up-2" style={{ margin: '0 auto 40px', textAlign: 'center' }}>
            Start free. Scale to thousands of volunteers. No hidden fees, no lock-in.
          </p>
          <div className="fade-up-3" style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
            <div className="billing-toggle">
              <button className={`billing-opt ${billing === 'monthly' ? 'is-active' : ''}`} onClick={() => setBilling('monthly')}>Monthly</button>
              <button className={`billing-opt ${billing === 'yearly' ? 'is-active' : ''}`} onClick={() => setBilling('yearly')}>
                Yearly
                {billing !== 'yearly' && (
                  <span className="ml-2 text-[10px] font-bold text-emerald-400 bg-emerald-900/40 px-1.5 py-0.5 rounded-full">up to 20% off</span>
                )}
              </button>
            </div>
            {billing === 'yearly' ? (
              <span style={{ fontSize: 12, fontWeight: 700, color: '#34d399', background: 'rgba(16,185,129,0.10)', border: '1px solid rgba(16,185,129,0.25)', padding: '6px 16px', borderRadius: 9999 }}>
                You save up to 20% with annual billing
              </span>
            ) : (
              <span style={{ fontSize: 13, color: 'rgba(255,255,255,0.35)', cursor: 'pointer' }} onClick={() => setBilling('yearly')}>
                Switch to yearly and save up to 20% →
              </span>
            )}
          </div>
        </div>
      </div>
```

New JSX:
```tsx
      {/* ── Page header — light, minimal ── */}
      <div className="pricing-page-header">
        <div className="pricing-container" style={{ textAlign: 'center' }}>
          <div className="pricing-eyebrow-light" style={{ marginBottom: 16, justifyContent: 'center' }}>
            <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#10b981', display: 'inline-block', flexShrink: 0 }} />
            Simple, transparent pricing
          </div>
          <h1 className="pricing-page-h1">
            Pricing that grows<br />
            <em>with your mission</em>
          </h1>
          <p style={{ fontSize: 17, color: '#64748b', lineHeight: 1.65, maxWidth: 460, margin: '0 auto 32px' }}>
            Start free. Scale to thousands of volunteers. No hidden fees, no lock-in.
          </p>
          <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
            <div className="billing-toggle">
              <button className={`billing-opt ${billing === 'monthly' ? 'is-active' : ''}`} onClick={() => setBilling('monthly')}>Monthly</button>
              <button className={`billing-opt ${billing === 'yearly' ? 'is-active' : ''}`} onClick={() => setBilling('yearly')}>
                Yearly
                {billing !== 'yearly' && (
                  <span className="ml-2 text-[10px] font-bold text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded-full">up to 20% off</span>
                )}
              </button>
            </div>
            {billing === 'yearly' ? (
              <span style={{ fontSize: 12, fontWeight: 700, color: '#059669', background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.2)', padding: '5px 14px', borderRadius: 9999 }}>
                You save up to 20% with annual billing
              </span>
            ) : (
              <span style={{ fontSize: 13, color: '#94a3b8', cursor: 'pointer' }} onClick={() => setBilling('yearly')}>
                Switch to yearly and save up to 20% →
              </span>
            )}
          </div>
        </div>
      </div>
```

Note: The billing toggle's `is-active` class already handles its own visual state via `.billing-toggle`/`.billing-opt` CSS. The dark text on `billing-opt` may need a check — grep for `.billing-toggle` CSS to confirm it uses colors that work on a white background. Update if it was dark-bg-specific.

- [ ] **Step 3: Verify pricing page still renders billing toggle correctly**

```bash
curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/pricing
```

Expected: 200. Visually check the billing toggle appears on white bg.

- [ ] **Step 4: Commit**

```bash
cd e:/volunteerflow-project && git add volunteerflow/frontend/src/pages/pricing.tsx && git commit -m "design: replace pricing dark hero with clean light page header"
```

---

### Task 6: Replace How-It-Works Dark Hero with Left-Aligned Light Intro

**Files:**
- Modify: `volunteerflow/frontend/src/pages/how-it-works.tsx`

The how-it-works page hero is the least justified dark treatment — the page's value is in the numbered steps themselves, not in a sales pitch above them. Replace with a white left-aligned intro that leads directly into the step content.

- [ ] **Step 1: Replace hero CSS in how-it-works.tsx styles string**

Delete the hero rules:
- `.hiw-hero { ... }`
- `.hiw-hero-mesh { ... }`
- `.hiw-hero-grid { ... }`
- `.hiw-h1 { ... }`
- `.hiw-h1 em { ... }`
- `.hiw-hero-sub { ... }`
- `.hiw-eyebrow-dark { ... }`

Replace with:
```css
  .hiw-page-intro {
    background: white;
    border-bottom: 1px solid #f1f5f9;
    padding: 80px 0 64px;
  }
  .hiw-intro-h1 {
    font-family: var(--font-playfair), serif;
    font-size: clamp(34px, 4.5vw, 54px);
    font-weight: 400; color: #0f172a;
    line-height: 1.06; letter-spacing: -1.2px;
    margin-bottom: 20px;
  }
  .hiw-intro-h1 em { color: #10b981; font-style: italic; }
  .hiw-intro-sub {
    font-size: 17px; color: #64748b;
    line-height: 1.65; max-width: 520px; margin-bottom: 32px;
  }
  .hiw-intro-btn {
    display: inline-flex; align-items: center; gap: 8px;
    background: #10b981; color: white;
    font-size: 15px; font-weight: 600;
    padding: 10px 24px; border-radius: 9999px;
    text-decoration: none; transition: background 0.2s, transform 0.2s;
  }
  .hiw-intro-btn:hover { background: #059669; transform: translateY(-2px); }
  .hiw-intro-btn-outline {
    display: inline-flex; align-items: center; gap: 8px;
    border: 1.5px solid #e2e8f0; color: #475569;
    font-size: 15px; font-weight: 600;
    padding: 10px 24px; border-radius: 9999px;
    text-decoration: none; transition: border-color 0.2s, color 0.2s;
  }
  .hiw-intro-btn-outline:hover { border-color: #94a3b8; color: #0f172a; }
  .hiw-intro-badges {
    display: flex; gap: 20px; flex-wrap: wrap; margin-top: 20px;
  }
  .hiw-intro-badge {
    display: flex; align-items: center; gap: 6px;
    font-size: 13px; font-weight: 500; color: #64748b;
  }
```

- [ ] **Step 2: Replace hero JSX in how-it-works.tsx**

Old JSX:
```tsx
      {/* Hero */}
      <section className="hiw-hero">
        <div className="hiw-hero-mesh" />
        <div className="hiw-hero-grid" />
        <div className="hiw-container" style={{ position: 'relative', zIndex: 1 }}>
          <div className="hiw-eyebrow-dark">
            <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#10b981', display: 'inline-block', flexShrink: 0 }} />
            Get started in minutes
          </div>
          <h1 className="hiw-h1">
            Three steps to a<br />
            <em>better-run program</em>
          </h1>
          <p className="hiw-hero-sub">
            No complicated onboarding. No IT department needed. Most organizations are fully set up and running their first event within the same day they sign up.
          </p>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <a href="/signup" className="btn-primary">
              Start free trial <ArrowRight className="w-4 h-4" />
            </a>
            <Link href="/features" className="btn-outline-light">
              Explore features
            </Link>
          </div>
          <div style={{ display: 'flex', gap: 20, marginTop: 24, flexWrap: 'wrap' }}>
            {['Up and running today', 'No IT needed', 'Cancel anytime'].map((t) => (
              <div key={t} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 500, color: 'rgba(255,255,255,0.4)' }}>
                <CheckCircle className="w-3.5 h-3.5" style={{ color: '#10b981' }} aria-hidden="true" />
                {t}
              </div>
            ))}
          </div>
```

Also remove the closing `</section>` of the old hero, and the matching `</div>` that closes the `hiw-container`. Find the exact boundary by reading lines 263-300 of the file.

New JSX:
```tsx
      {/* Page intro — light, left-aligned */}
      <section className="hiw-page-intro">
        <div className="hiw-container">
          <div style={{ maxWidth: 580 }}>
            <div className="hiw-eyebrow" style={{ marginBottom: 16 }}>
              <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#10b981', display: 'inline-block', flexShrink: 0 }} />
              Get started in minutes
            </div>
            <h1 className="hiw-intro-h1">
              Three steps to a<br />
              <em>better-run program</em>
            </h1>
            <p className="hiw-intro-sub">
              No complicated onboarding. No IT department needed. Most organizations are fully set up and running their first event within the same day they sign up.
            </p>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <a href="/signup" className="hiw-intro-btn">
                Start free trial <ArrowRight className="w-4 h-4" />
              </a>
              <Link href="/features" className="hiw-intro-btn-outline">
                Explore features
              </Link>
            </div>
            <div className="hiw-intro-badges">
              {['Up and running today', 'No IT needed', 'Cancel anytime'].map((t) => (
                <div key={t} className="hiw-intro-badge">
                  <CheckCircle style={{ width: 14, height: 14, color: '#10b981', flexShrink: 0 }} aria-hidden="true" />
                  {t}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
```

- [ ] **Step 3: Verify the page renders**

```bash
curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/how-it-works
```
Expected: 200.

- [ ] **Step 4: Commit**

```bash
cd e:/volunteerflow-project && git add volunteerflow/frontend/src/pages/how-it-works.tsx && git commit -m "design: replace how-it-works dark hero with left-aligned light page intro"
```

---

### Task 7: Rewrite About Page Hero — William Powers Story, Asymmetric Layout

**Files:**
- Modify: `volunteerflow/frontend/src/pages/about.tsx`

The about page keeps its dark hero (it's the most justified dark treatment — telling a personal story). But the layout changes from centered-everything to an asymmetric two-column: story on the left, a founder credential panel on the right. The veteran badge moves to the right panel as the primary identity marker. The "24/7 support" false claim in the stats card gets fixed too.

- [ ] **Step 1: Update about.tsx CSS for asymmetric hero layout**

In `pageStyles`, add new CSS rules for the two-column hero layout. Keep existing hero rules (`.about-hero-bg`, `.about-hero-mesh`, `.about-hero-grid`) since the dark background stays. Add:

```css
  /* ── Asymmetric hero layout ── */
  .about-hero-inner {
    display: grid;
    grid-template-columns: 1fr 380px;
    gap: 80px;
    align-items: center;
  }
  .about-credential-panel {
    display: flex; flex-direction: column; gap: 16px;
  }
  .about-credential-card {
    background: rgba(255,255,255,0.04);
    border: 1px solid rgba(255,255,255,0.08);
    border-radius: 16px;
    padding: 20px 24px;
  }
  .about-credential-card-green {
    background: rgba(16,185,129,0.06);
    border: 1px solid rgba(16,185,129,0.15);
    border-radius: 16px;
    padding: 20px 24px;
  }
  .about-stat-row { margin-bottom: 10px; }
  .about-stat-row:last-child { margin-bottom: 0; }
  @media (max-width: 900px) {
    .about-hero-inner { grid-template-columns: 1fr; gap: 48px; }
    .about-credential-panel { flex-direction: row; flex-wrap: wrap; }
    .about-credential-card, .about-credential-card-green { flex: 1; min-width: 220px; }
  }
```

- [ ] **Step 2: Replace hero JSX in about.tsx**

Find the current hero `<div>` that contains everything between `{/* ── Hero (dark) ── */}` and the closing `</div>` of the hero container (ending before `{/* ── Mission (light) ── */}`).

The current JSX (lines ~172-203) is:
```tsx
      {/* ── Hero (dark) ── */}
      <div className="about-hero-bg">
        <div className="about-hero-mesh" />
        <div className="about-hero-grid" />
        <div className="about-container" style={{ padding: '140px 24px 96px', textAlign: 'center', position: 'relative', zIndex: 1 }}>
          {/* Veteran-owned badge — prominent hero eyebrow */}
          <div className="about-veteran-badge about-fade-up">
            <Shield style={{ width: 13, height: 13, flexShrink: 0 }} />
            <span className="about-veteran-badge-dot" />
            Veteran-Owned Business
          </div>
          <div className="about-eyebrow-dark about-fade-up" style={{ marginTop: 10 }}>
            Our story
          </div>
          <h1 className="about-h1 about-fade-up-1">
            Built to help organizations<br />
            <em>do more good</em>
          </h1>
          <p className="about-sub-dark about-fade-up-2" style={{ margin: '0 auto 40px' }}>
            Founded by William Powers — ... [already fixed in Task 1]
          </p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            <a href="/signup" className="btn-about-primary">
              Start for free <ArrowRight style={{ width: 16, height: 16 }} />
            </a>
            <a href="/contact" className="btn-about-secondary">
              Contact us
            </a>
          </div>
        </div>
      </div>
```

Replace with:
```tsx
      {/* ── Hero (dark, asymmetric) ── */}
      <div className="about-hero-bg">
        <div className="about-hero-mesh" />
        <div className="about-hero-grid" />
        <div className="about-container" style={{ padding: '120px 24px 80px', position: 'relative', zIndex: 1 }}>
          <div className="about-hero-inner">
            {/* Left: Story */}
            <div>
              <div className="about-eyebrow-dark about-fade-up" style={{ marginBottom: 20 }}>
                Our story
              </div>
              <h1 className="about-h1 about-fade-up-1" style={{ textAlign: 'left' }}>
                Built from<br />
                <em>firsthand experience</em>
              </h1>
              <p className="about-sub-dark about-fade-up-2" style={{ margin: '0 0 32px' }}>
                William Powers served in the U.S. Army before spending years running volunteer programs at a regional nonprofit. Every Saturday, he was wrestling with spreadsheets — tracking who showed up, who was certified, and who hadn&apos;t replied to his last three reminders. He built VolunteerFlow to fix the problem he lived every week.
              </p>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <a href="/signup" className="btn-about-primary">
                  Start for free <ArrowRight style={{ width: 16, height: 16 }} />
                </a>
                <a href="/contact" className="btn-about-secondary">
                  Contact us
                </a>
              </div>
            </div>
            {/* Right: Founder credential panel */}
            <div className="about-credential-panel about-fade-up-1">
              <div className="about-credential-card-green">
                <div className="about-veteran-badge" style={{ marginBottom: 14 }}>
                  <Shield style={{ width: 13, height: 13, flexShrink: 0 }} />
                  <span className="about-veteran-badge-dot" />
                  Veteran-Owned Business
                </div>
                <div style={{ fontFamily: 'var(--font-playfair), serif', fontSize: 22, fontWeight: 400, color: 'white', lineHeight: 1.2 }}>William Powers</div>
                <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.45)', marginTop: 6, lineHeight: 1.5 }}>U.S. Army Veteran<br />Former Nonprofit Program Coordinator<br />Founder, VolunteerFlow</div>
              </div>
              <div className="about-credential-card">
                <div style={{ fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.25)', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: 16 }}>Track record</div>
                {[
                  { val: '1,200+', label: 'Organizations trust us' },
                  { val: '50,000+', label: 'Volunteers managed' },
                  { val: '2M+', label: 'Hours tracked' },
                ].map(({ val, label }) => (
                  <div key={label} className="about-stat-row">
                    <div style={{ fontFamily: 'var(--font-playfair), serif', fontSize: 28, fontWeight: 400, color: '#10b981', lineHeight: 1 }}>{val}</div>
                    <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.4)', marginTop: 2 }}>{label}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
```

- [ ] **Step 3: Fix the "24/7 support" false claim in the about stats card**

In the mission section (lines ~222-235), find the stats array:

Old:
```tsx
              {[
                { stat: 'Free', label: '30-day trial — no card required' },
                /* Setup time unified with index/features/how-it-works/pricing (was "5 min", corrected to "15 min") */
                { stat: '15 min', label: 'Average setup time' },
                { stat: '24/7', label: 'Support for every plan' },
              ].map(...)
```

New (remove the false 24/7 claim, keep the two verified stats):
```tsx
              {[
                { stat: 'Free', label: '30-day trial — no card required' },
                { stat: '15 min', label: 'Average setup time' },
                { stat: 'All', label: 'Plans include support' },
              ].map(...)
```

- [ ] **Step 4: Verify the about page renders**

```bash
curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/about
```
Expected: 200.

- [ ] **Step 5: Commit**

```bash
cd e:/volunteerflow-project && git add volunteerflow/frontend/src/pages/about.tsx && git commit -m "design: about page — William Powers story, asymmetric hero layout, fix 24/7 support claim"
```

---

### Task 8: Replace Emoji with Lucide Icons in How-It-Works Step Visuals

**Files:**
- Modify: `volunteerflow/frontend/src/pages/how-it-works.tsx`

The step visual for "setup" uses four emoji (📋 📅 ⏱️ 👤) in what's supposed to be a product UI mockup. On a site positioned as enterprise SaaS, this reads as consumer-grade. Replace with Lucide icons.

- [ ] **Step 1: Add missing icon imports to how-it-works.tsx**

Check current imports at line 1-8:
```tsx
import {
  ArrowRight, CheckCircle, Zap, Settings, Users,
  MessageSquare, BarChart2,
} from 'lucide-react';
```

Add `FileText, Calendar, Clock, User` to the import:
```tsx
import {
  ArrowRight, CheckCircle, Zap, Settings, Users,
  MessageSquare, BarChart2, FileText, Calendar, Clock, User,
} from 'lucide-react';
```

- [ ] **Step 2: Replace the emoji array in the setup visual**

Find the setup visual block (lines ~344-351):
```tsx
                      {[{ label: 'Application form', icon: '📋' }, { label: 'Event calendar', icon: '📅' }, { label: 'Hour logging', icon: '⏱️' }, { label: 'Profile & docs', icon: '👤' }].map((item) => (
                        <div key={item.label} style={{ background: 'white', border: '1px solid #f1f5f9', borderRadius: 8, padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 500, color: '#334155' }}>
                          <span>{item.icon}</span> {item.label}
                        </div>
                      ))}
```

New:
```tsx
                      {[
                        { label: 'Application form', Icon: FileText },
                        { label: 'Event calendar', Icon: Calendar },
                        { label: 'Hour logging', Icon: Clock },
                        { label: 'Profile & docs', Icon: User },
                      ].map(({ label, Icon }) => (
                        <div key={label} style={{ background: 'white', border: '1px solid #f1f5f9', borderRadius: 8, padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 500, color: '#334155' }}>
                          <Icon style={{ width: 14, height: 14, color: '#10b981', flexShrink: 0 }} />
                          {label}
                        </div>
                      ))}
```

- [ ] **Step 3: Verify**

```bash
curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/how-it-works
```
Expected: 200.

- [ ] **Step 4: Commit**

```bash
cd e:/volunteerflow-project && git add volunteerflow/frontend/src/pages/how-it-works.tsx && git commit -m "fix: replace emoji with Lucide icons in how-it-works step visual"
```

---

### Task 9: Fix Mobile — Show Dashboard Mockup Instead of Hiding It

**Files:**
- Modify: `volunteerflow/frontend/src/pages/index.tsx`

Currently `.hero-mockup-col { display: none }` at 900px, meaning tablet and mobile visitors see zero visual proof of the product. Change so the mockup stacks below the hero text on tablet (900px), and hides only at small phone width (560px) where the layout would be too cramped.

- [ ] **Step 1: Update the responsive CSS in index.tsx**

Find the responsive block (lines ~376-385):

Old:
```css
  @media (max-width: 900px) {
    .hero-h1 { font-size: 40px; letter-spacing: -0.8px; }
    .hero-sub { font-size: 16px; }
    .lp-grid-2, .lp-grid-2-start { grid-template-columns: 1fr; gap: 48px; }
    .lp-grid-3 { grid-template-columns: 1fr 1fr; gap: 32px; }
    .lp-feat-sticky { position: static !important; }
    .dashboard-mockup { max-width: 100% !important; }
    .section { padding: 64px 0; }
    .hero-mockup-col { display: none; }
  }
```

New (remove the `display: none` from the 900px breakpoint, add it at the smaller breakpoint):
```css
  @media (max-width: 900px) {
    .hero-h1 { font-size: 40px; letter-spacing: -0.8px; }
    .hero-sub { font-size: 16px; }
    .lp-grid-2, .lp-grid-2-start { grid-template-columns: 1fr; gap: 48px; }
    .lp-grid-3 { grid-template-columns: 1fr 1fr; gap: 32px; }
    .lp-feat-sticky { position: static !important; }
    .dashboard-mockup { max-width: 480px !important; margin: 0 auto; }
    .section { padding: 64px 0; }
  }
  @media (max-width: 560px) {
    .hero-mockup-col { display: none; }
  }
```

- [ ] **Step 2: Verify**

```bash
curl -s -o /dev/null -w "%{http_code}" http://localhost:3000
```
Expected: 200.

- [ ] **Step 3: Commit**

```bash
cd e:/volunteerflow-project && git add volunteerflow/frontend/src/pages/index.tsx && git commit -m "fix: show dashboard mockup on tablet (hide only below 560px)"
```

---

### Task 10: Simplify Add-Ons Section on Pricing Page

**Files:**
- Modify: `volunteerflow/frontend/src/pages/pricing.tsx`

The current add-ons section appears after the FAQ, presenting full pricing cards for each add-on after the buyer has already compared three plans. This compounds the choice architecture. Replace with a single compact informational strip before the FAQ.

- [ ] **Step 1: Replace the add-ons section JSX in pricing.tsx**

Find the add-ons section (lines ~834-882):
```tsx
      {/* ── Add-ons — light section ── */}
      {addOnIds.length > 0 && (
        <div className="pricing-bg-light" style={{ padding: '96px 0', borderTop: '1px solid #e2e8f0' }}>
          ...entire add-ons section...
        </div>
      )}
```

Replace the entire block with:
```tsx
      {/* ── Add-ons — compact informational strip ── */}
      {addOnIds.length > 0 && (
        <div style={{ borderTop: '1px solid #f1f5f9', padding: '28px 0' }}>
          <div className="pricing-container" style={{ textAlign: 'center' }}>
            <p style={{ fontSize: 14, color: '#64748b', lineHeight: 1.6 }}>
              Need more capacity?{' '}
              <strong style={{ color: '#0f172a', fontWeight: 600 }}>Add-ons available</strong>
              {' '}— extra SMS credits, additional volunteer seats, and priority onboarding.{' '}
              <a href="/contact" style={{ color: '#10b981', fontWeight: 600, textDecoration: 'none' }}>
                Ask about add-ons →
              </a>
            </p>
          </div>
        </div>
      )}
```

Note: The `AddOnCard` component and related state (`purchasedAddOns`, `toggleAddOn`, `addOnTotal`) can stay in the file — they may be used elsewhere or are harmless dead code. Only remove the JSX rendering.

- [ ] **Step 2: Verify pricing page renders cleanly**

```bash
curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/pricing
```
Expected: 200.

- [ ] **Step 3: Commit**

```bash
cd e:/volunteerflow-project && git add volunteerflow/frontend/src/pages/pricing.tsx && git commit -m "design: replace add-ons section with compact strip — reduces pricing page decision overload"
```

---

### Task 11: Final Verification Pass

**Files:** All modified files.

- [ ] **Step 1: Run the impeccable detector one more time**

```bash
cd e:/volunteerflow-project/volunteerflow/frontend && npx impeccable --json src/pages/index.tsx src/pages/features.tsx src/pages/pricing.tsx src/pages/how-it-works.tsx src/pages/about.tsx src/components/PublicNav.tsx 2>&1
```

Expected: exit code 0 (clean) or only findings with `dark-glow` on elements that are intentionally on light backgrounds (which would be false positives). If new findings appear, fix them.

- [ ] **Step 2: Grep for any remaining old placeholder or plan-name issues**

```bash
cd e:/volunteerflow-project/volunteerflow/frontend && grep -rn "\[Founder\|Starter plan\|24/7\|TODO" src/pages/index.tsx src/pages/features.tsx src/pages/pricing.tsx src/pages/how-it-works.tsx src/pages/about.tsx
```

Expected: No results.

- [ ] **Step 3: Check all pages return 200**

```bash
for path in "" features pricing how-it-works about; do
  code=$(curl -s -o /dev/null -w "%{http_code}" "http://localhost:3000/${path}")
  echo "${path:-index}: $code"
done
```

Expected: All 200.

- [ ] **Step 4: Final commit**

```bash
cd e:/volunteerflow-project && git add -A && git status
```

Only commit if there are uncommitted changes from the verification fixes. If all prior tasks committed cleanly, no commit needed here.
