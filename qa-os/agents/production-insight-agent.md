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

## Current Status
Not yet automated. Manual steps below.

## Steps
1. Open Sentry dashboard → check for new errors in the last 24h.
2. Open Vercel dashboard → check Functions logs for 5xx.
3. Open Supabase → check Logs for auth errors or RLS denials.
4. Open PostHog → check for funnel drop-offs or rage clicks.
5. Record findings manually in `qa-os/reports/release-readiness-report.md`.

## Setup Notes for Future Automation
- Set `SENTRY_AUTH_TOKEN` and `SENTRY_ORG` / `SENTRY_PROJECT` in `.env.qa`
- Set `VERCEL_TOKEN` and `VERCEL_PROJECT_ID` for log fetching
- Set `POSTHOG_API_KEY` for event queries

## Output Format
```
Production Insights: MANUAL | AUTOMATED
Sentry errors (24h): N [or: manual check required]
Vercel 5xx (24h): N [or: manual check required]
Supabase auth errors: N [or: manual check required]
```

## Failure Handling
Manual review only until automation is wired up.
