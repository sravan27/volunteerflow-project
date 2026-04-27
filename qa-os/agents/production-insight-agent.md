# Production Insight Agent

## Mission
Reserved for future integration with Sentry, Vercel Analytics, Supabase logs, and PostHog. Currently provides setup notes and manual placeholders.

## Inputs
- (Future) Sentry project DSN
- (Future) Vercel Analytics API token
- (Future) PostHog project API key

## Tools
- (Future) Sentry API
- (Future) Vercel CLI: `vercel logs`
- (Future) PostHog API

## Web Access
No (future: yes for fetching logs).

## Steps
1. If none of `SENTRY_AUTH_TOKEN`, `VERCEL_TOKEN`, `POSTHOG_API_KEY` are set in `.env.qa`, write `Production Insights: SKIPPED — credentials not configured` to the report and stop.
2. Open Sentry dashboard → check for new errors in the last 24h.
3. Open Vercel dashboard → check Functions logs for 5xx.
4. Open Supabase → check Logs for auth errors or RLS denials.
5. Open PostHog → check for funnel drop-offs or rage clicks.
6. Record findings in `qa-os/reports/release-readiness-report.md`.

Future automation setup: set `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT`, `VERCEL_TOKEN`, `VERCEL_PROJECT_ID`, `POSTHOG_API_KEY` in `.env.qa`.

## Output Format
```
Production Insights: MANUAL | AUTOMATED
Sentry errors (24h): N [or: manual check required]
Vercel 5xx (24h): N [or: manual check required]
Supabase auth errors: N [or: manual check required]
```

## Failure Handling
Manual review only until automation is wired up.
