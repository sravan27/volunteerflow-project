# Next.js / Vercel QA

## When to Invoke
Use this skill when smoke or auth tests fail on page load or routing — before filing a bug report. Many apparent test failures are actually deployment or hydration issues with known diagnostic paths.

## Common Next.js Issues

### Hydration Mismatch
**Symptom:** Browser console logs `Text content did not match. Server: "..." Client: "..."` or React hydration error.
**Cause:** Server-rendered HTML does not match what React renders on the client. Common causes: date/time rendering without locale lock, conditional logic that differs between server and client (e.g., `typeof window !== 'undefined'`), third-party script injecting DOM nodes.
**Playwright detection:** `page.on('console', msg => ...)` — filter for messages containing "did not match" or "Hydration".

### 404 on Dynamic Routes
**Symptom:** `[slug]` or `[id]` pages return 404 on first load or after refresh.
**Cause:** Missing `getStaticPaths` fallback or incorrect `revalidate` config. Dynamic routes that are not pre-generated return 404 unless `fallback: 'blocking'` or `fallback: true` is set.
**Check:** Compare the failing URL pattern against `pages/` or `app/` directory structure.

### Broken `_app.tsx` Provider Chain
**Symptom:** Auth context, theme, or feature flags are undefined on a page that requires them; page crashes immediately.
**Cause:** A provider was removed, reordered, or its required props changed.
**Check:** Look for `Cannot read properties of undefined` or `useContext` errors in the console.

## Common Vercel Issues

### Function Timeout (504)
**Symptom:** API route or SSR page returns `504 Gateway Timeout` or Vercel's "This Serverless Function has timed out" error page.
**Cause:** Edge function or serverless function exceeds the plan timeout (default 10s on Hobby, 60s on Pro).
**Check:** Vercel dashboard > Functions tab > Duration column. Look for p99 > 9000ms.

### Cold Start on First Load
**Symptom:** First test in the suite always times out or is significantly slower than subsequent tests.
**Cause:** Vercel spins down serverless functions after inactivity. The first invocation incurs a cold start penalty (500ms–2000ms).
**Fix:** Add a warmup request in `globalSetup.ts` before any timed assertions.

### Missing Environment Variable in Production
**Symptom:** Feature behaves correctly locally or in preview but not in production. Often manifests as `undefined` in API responses or a silent crash.
**Check:** Vercel dashboard > Project Settings > Environment Variables. Verify the variable exists under the "Production" environment scope (not just Preview or Development).

## Build vs. Runtime Errors

| Type | How it appears |
|---|---|
| **Build error** | `500` with Vercel error page ("An error occurred with your deployment") — the build failed and no new code is live |
| **Runtime error** | Page loads but crashes or shows broken UI — the build succeeded but code throws at execution time |

Build errors are visible in the Vercel dashboard under Deployments. Runtime errors appear in the browser console and in Playwright's `page.on('pageerror', ...)` listener.

## Playwright Debugging Tips

Capture all client-side errors during a test:
```typescript
page.on('console', msg => {
  if (msg.type() === 'error') console.log('Console error:', msg.text());
});

page.on('pageerror', err => {
  console.log('Page error:', err.message);
});
```

Add these listeners in `test.beforeEach` or at the top of a failing spec to get full visibility before the assertion fails.

## Quick Reference
- Hydration error: check console for "did not match", fix server/client divergence
- 404 dynamic route: check `getStaticPaths` fallback config
- 504: check Vercel function duration, add timeout handling
- Cold start: add warmup request in globalSetup
- Missing env var: Vercel dashboard > Settings > Environment Variables > Production scope
