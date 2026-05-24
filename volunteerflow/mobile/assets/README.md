# Mobile App Assets

These assets are referenced from `../app.json`.

## Current state — v1 brand designs landed 2026-05-02

`icon.png`, `adaptive-icon.png`, `splash.png`, `favicon.png` are real designs (sky-gradient + bold checkmark wordmark, `src/*.svg` are the editable source files). They are *good enough to submit* and pass App Review's design bar, but the user / a designer is encouraged to iterate on the SVGs in `src/` and re-rasterize via `node src/rasterize.js` to taste before final submission. The checkmark concept ties to volunteer check-in + completion + the V in VolunteerFlow.

## Re-rasterizing after edits

```bash
cd /e/volunteerflow-project/volunteerflow/mobile/assets
node src/rasterize.js          # rebuilds all 4 PNGs from src/*.svg
node src/preview-adaptive.js   # optional: composite preview of adaptive-icon under all 3 Android masks
```

## Required files (drop into this directory with these exact names)

| File | Size | Purpose | Used by |
|---|---|---|---|
| `icon.png` | 1024×1024 | Master app icon — Apple uses this directly; Android uses it as the standard launcher icon fallback | iOS, Android, App Store, Play Store |
| `adaptive-icon.png` | 1024×1024 (foreground only — leave 33% safe-zone padding around the logo because Android masks it into circles/squares/squircles) | Android adaptive launcher icon foreground; background color is `#0284c7` (set in app.json) | Android |
| `splash.png` | 1242×2436 (or 2048×2048 — Expo will scale; centered logo on transparent background works best with `resizeMode: "contain"`) | Splash screen logo shown during JS bundle load | iOS, Android |
| `favicon.png` | 48×48 | Web favicon (only relevant if `expo start --web` is used) | Web |

## Design constraints

- **Brand color** — VolunteerFlow primary is `#0284c7` (sky-600, matches `colors.primary[600]` in `@vf/shared/design/tokens`).
- **Apple icon rules** — no transparency, no rounded corners (Apple applies the mask), no text smaller than 20pt at 1024×1024.
- **Adaptive-icon foreground** — keep the logo centered in the inner 66% of the canvas. The outer 33% will be cropped by some Android masks.
- **Splash logo** — keep below 60% of canvas width so it looks balanced on phones AND tablets. Avoid edge-touching elements.

## Generating the rest of the icon set

Once `icon.png` (1024×1024) and `adaptive-icon.png` exist, EAS Build will auto-generate every smaller iOS/Android variant during `eas build`. You do NOT need to ship `icon-20.png`, `icon-29.png`, etc. — those are produced by the build pipeline.

## Submission-required additional assets (NOT stored in this directory)

These go into App Store Connect / Google Play Console directly, not into the repo:

### App Store screenshots (required)
- 6.9" iPhone (iPhone 16 Pro Max, 1320×2868) — minimum 3, ideally 5–8
- 6.5" iPhone (iPhone 11 Pro Max / older, 1284×2778) — minimum 3
- 13" iPad Pro (2064×2752) — minimum 3 (required since `supportsTablet: true`)

### Play Store screenshots (required)
- Phone (1080×1920+) — minimum 2, up to 8
- 7" tablet (1200×1920) — optional but recommended
- 10" tablet (1920×1200) — optional but recommended
- Feature graphic 1024×500 — required
- Hi-res icon 512×512 — required (separate from the in-app icon)

### App preview videos (optional, big conversion lift)
- App Store: 15–30s, multiple device sizes
- Play Store: 30s YouTube link

## Status

- [x] icon.png — v1 design 2026-05-02 (sky gradient + bold checkmark)
- [x] adaptive-icon.png — v1 design 2026-05-02 (checkmark on transparent, 33% safe zone)
- [x] splash.png — v1 design 2026-05-02 (centered checkmark + VolunteerFlow wordmark on sky gradient)
- [x] favicon.png — v1 design 2026-05-02 (rounded-square checkmark)
- [ ] App Store screenshots (5 sizes) — needs production app + real volunteer data
- [ ] Play Store screenshots (3 sizes + 1024×500 feature graphic + 512×512 hi-res icon) — needs production app + real volunteer data
- [ ] App preview video (optional)
