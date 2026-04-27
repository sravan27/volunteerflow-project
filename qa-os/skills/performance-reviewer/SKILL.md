# Performance Reviewer

## When to Invoke
Use this skill after `performance.spec.ts` runs or after `performance-agent` reports findings. Determine whether measurements trigger hard gates and identify the likely root cause before filing a bug report.

## Thresholds

| Metric | Hard Gate | Warn Threshold | Advisory |
|---|---|---|---|
| LCP | > 6000ms = G8 (blocks release) | > 3000ms | — |
| TTFB | — | > 2000ms | — |
| CLS | — | — | Flag if > 0.1 |

G8 is a hard gate — LCP exceeding 6000ms blocks release.

## What LCP Measures
**Largest Contentful Paint** — the time from navigation start until the largest visible element (image or text block) is fully painted in the viewport. For VolunteerFlow this is typically the hero image or the primary H1 on the landing page.

A high LCP means users are waiting a long time before the page looks usable, even if the initial bytes arrived quickly.

## What TTFB Measures
**Time to First Byte** — the elapsed time from the navigation request until the browser receives the first byte of the HTTP response body. TTFB reflects server processing time: SSR render duration, database query time, and edge network latency are all included.

TTFB is not directly gated but a TTFB > 2000ms is almost always the cause of a high LCP.

## Common Causes of Slow LCP in Next.js

**Unoptimized images**
Using `<img>` instead of `next/image` means no automatic resizing, format conversion (WebP), or lazy loading hints. The hero image is a frequent offender.
Fix: replace `<img>` with `<Image>` from `next/image`. Set `priority` on above-the-fold images.

**Large JS bundles blocking render**
A large main bundle delays the paint because the browser cannot start rendering until critical JS is parsed. Check the Vercel build output for bundle size warnings.
Fix: use dynamic imports (`next/dynamic`) for non-critical components. Split vendor chunks.

**No SSR/SSG on critical pages**
Pages rendered entirely client-side (CSR) show a blank screen until JS executes.
Fix: use `getServerSideProps` or `getStaticProps` so the HTML arrives pre-rendered.

## Common Causes of Slow TTFB

**Vercel cold start**
First request after a period of inactivity incurs a cold start (500ms–2000ms) for serverless functions.
Mitigation: keep-alive requests in globalSetup, or upgrade to a Vercel plan with always-on instances.

**Supabase query on every request without caching**
SSR pages that run a Supabase query on every page load add database round-trip time to every TTFB.
Fix: use `React.cache`, SWR stale-while-revalidate, or `revalidate` in `getStaticProps` for data that does not change per-user.

**Large edge function payload**
Returning large JSON payloads from an edge function (e.g., full org dataset) adds serialization time and transfer time.
Fix: paginate responses, select only needed columns, or move heavy logic to a background job.

## CLS Notes
**Cumulative Layout Shift** is not currently gated but should be flagged if > 0.1. CLS > 0.1 means visible elements are jumping around after initial paint, which degrades perceived quality. Common causes: images without explicit `width`/`height`, dynamically injected banners, web fonts causing FOUT (flash of unstyled text).

## Quick Reference
- LCP > 6000ms = G8 hard gate, blocks release
- LCP > 3000ms = warn
- TTFB > 2000ms = warn (cold start or unoptimized query)
- CLS > 0.1 = advisory flag
- LCP fix: `next/image` with `priority`, SSR/SSG, reduce JS bundle
- TTFB fix: cache Supabase queries, warm up cold starts, paginate large payloads
