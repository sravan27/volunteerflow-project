# Trial Plan Selection & Enforcement — Design Spec

**Date:** 2026-04-11
**Status:** Approved

---

## Overview

When a new user registers, they choose a plan (Launch, Flow, or Impact) on the pricing screen. That plan becomes their active plan for a 30-day free trial — they experience the full features of what they chose. When the trial expires and they have no active subscription, every data API call returns `402 Payment Required`. The frontend renders a non-dismissible modal over the dashboard directing them to the billing tab to pay. Once payment completes the modal disappears.

---

## Flow

```
Sign Up → Pricing Screen (choose plan) → Welcome Screen → Dashboard (trial active)
                                                                    ↓
                                                          30 days later, no payment
                                                                    ↓
                                                     API returns 402 on data routes
                                                                    ↓
                                              TrialExpiredModal overlays dashboard
                                                                    ↓
                                              User pays via Stripe/PayPal checkout
                                                                    ↓
                                              subscription_status = 'active' → modal clears
```

---

## 1. Registration Changes

### Frontend — `auth.tsx`

**`SignUpPage`** receives two new props: `trialPlan: PlanKey` and `trialYearly: boolean`. These are passed down from `AuthPage` which already tracks `selectedPlan` and `yearly` state.

The register API call adds `plan` and `billingCycle`:

```ts
await api.post('/auth/register', {
  fullName: form.fullName,
  email: form.email,
  password: form.password,
  orgName: form.orgName,
  plan: trialPlan,
  billingCycle: trialYearly ? 'yearly' : 'monthly',
});
```

The `vf_user` sessionStorage object gains a `trialEndDate` field (ISO string) from the register response:

```ts
sessionStorage.setItem('vf_user', JSON.stringify({
  email: data.user.email,
  name: data.user.fullName,
  onboardingCompleted: false,
  trialEndDate: data.user.trialEndDate,
  plan: data.user.plan,
}));
```

**`AuthPage`** passes `selectedPlan` and `yearly` to `SignUpPage`:

```tsx
{screen === "signup" && (
  <SignUpPage
    trialPlan={selectedPlan}
    trialYearly={yearly}
    onSuccess={() => setScreen("pricing")}
    onGoSignIn={() => setSignInOpen(true)}
  />
)}
```

### Backend — `middleware/validate.js`

Register schema gains two optional fields:

```js
register: z.object({
  fullName     : nonEmpty(100),
  email,
  password,
  orgName      : nonEmpty(150),
  plan         : z.enum(['launch', 'flow', 'impact']).optional().default('launch'),
  billingCycle : z.enum(['monthly', 'yearly']).optional().default('monthly'),
  referralSource: z.string().max(100).optional().default(''),
}),
```

### Backend — `routes/auth.js`

Register handler:
- Destructures `plan` and `billingCycle` from `req.body`
- Adds them and `trial_end_date` to the INSERT:

```js
const { fullName, email, password, orgName, referralSource, plan, billingCycle } = req.body;
// ...
INSERT INTO users (id, email, password_hash, full_name, org_name, org_id,
  email_verified, email_verification_token, email_verification_expires,
  contact_name, contact_email, referral_source, plan, billing_cycle, trial_end_date)
VALUES ($1, $2, $3, $4, $5, $1, false, $6, $7, $4, $2, $8, $9, $10,
  NOW() + INTERVAL '30 days')
RETURNING id, email, full_name, org_name, plan, role, org_id, trial_end_date
```

Register response includes `trialEndDate`:

```js
res.status(201).json({
  success: true,
  data: {
    user: {
      id: user.id,
      email: user.email,
      fullName: user.full_name,
      orgName: user.org_name,
      role: user.role,
      plan: user.plan,
      onboardingCompleted: false,
      trialEndDate: user.trial_end_date,
    },
  },
});
```

### Backend — `routes/auth.js` `/me` endpoint

The `/me` SELECT adds `plan` and `trial_end_date`:

```sql
SELECT id, email, full_name, org_name, role, managed_program_id,
       onboarding_completed, plan, trial_end_date
FROM users WHERE id = $1
```

Response maps: `trialEndDate: u.trial_end_date ?? null`.

---

## 2. Trial Enforcement Middleware

### Backend — `middleware.js`

New function `requireActiveSubscription` added inside `createMiddleware`, exported alongside `requireAuth`:

```js
async function requireActiveSubscription(req, res, next) {
  // Skip: no user context (let requireAuth handle it), API keys, volunteers
  if (!req.user || req.user.role === 'volunteer') return next();

  try {
    const { rows } = await pool.query(
      'SELECT trial_end_date, subscription_status, plan FROM users WHERE id = $1',
      [req.user.sub]
    );
    const user = rows[0];
    if (!user) return next(); // let downstream handle missing user

    const trialEnd = user.trial_end_date ? new Date(user.trial_end_date) : null;
    const isSubscribed = ['active', 'trialing'].includes(user.subscription_status);

    // No trial set (legacy/admin accounts) → pass
    if (!trialEnd) return next();

    // Trial still active → pass
    if (trialEnd > new Date()) return next();

    // Trial expired and no active subscription → block
    if (!isSubscribed) {
      return res.status(402).json({
        success: false,
        error: 'trial_expired',
        trialPlan: user.plan,
        trialEndDate: user.trial_end_date,
      });
    }

    next();
  } catch (err) {
    console.error('[requireActiveSubscription] error:', err.message);
    next(); // fail open — don't lock users out on DB errors
  }
}
```

### Backend — `index.js`

`requireActiveSubscription` is imported from `createMiddleware` and applied as a global middleware **after** `generalLimiter` but **before** route mounting, with explicit exemptions:

```js
const { requireAuth, requirePlan, requireOrgContext, requireActiveSubscription } = createMiddleware(pool);

// Apply after rate limiting, exempt auth/billing/onboarding/portal/public.
// NOTE: this middleware is mounted at /api, so req.path is relative — e.g. '/auth/...' not '/api/auth/...'
app.use('/api', (req, res, next) => {
  const exempt = ['/auth', '/billing', '/onboarding', '/portal', '/public', '/push', '/staff'];
  if (exempt.some(p => req.path.startsWith(p))) return next();
  requireActiveSubscription(req, res, next);
});
```

---

## 3. Frontend — api.ts

The `request()` function in `api.ts` gains a 402 handler parallel to the existing 401. The same handler must also be added to the `upload()` method (which has its own fetch loop):

```ts
if (response.status === 402 && typeof window !== 'undefined') {
  const body = json as { trialPlan?: string; trialEndDate?: string };
  sessionStorage.setItem('vf_trial_expired', JSON.stringify({
    trialPlan: body.trialPlan ?? '',
    trialEndDate: body.trialEndDate ?? '',
  }));
  // Do NOT redirect — let the current page render, TrialExpiredModal will appear
}
```

The 402 still throws an `ApiError` after setting the flag — callers' existing catch blocks absorb it normally.

---

## 4. Frontend — TrialExpiredModal

### New file: `frontend/src/components/TrialExpiredModal.tsx`

Self-contained component. Reads `vf_trial_expired` from sessionStorage on mount. If present, renders a non-dismissible modal.

**Modal content:**
- Heading: "Your free trial has ended"
- Body: "Your 30-day trial of the **[Plan Name]** plan has expired. To keep using VolunteerFlow, choose a payment method below."
- Days-expired line (e.g. "Your trial ended 3 days ago") calculated from `trialEndDate`
- Primary CTA button: "Choose a Plan →" → `router.push('/settings?tab=billing')`
- No close/X button — modal is non-dismissible

**Clearing:** The modal calls `GET /api/billing/plan` on mount (already exists). If `subscriptionStatus === 'active'` it clears `vf_trial_expired` from sessionStorage and renders `null`. This handles the case where a user paid and then navigated back.

### Modified: `frontend/src/components/Layout.tsx`

Mount `<TrialExpiredModal />` unconditionally inside the authenticated layout wrapper (after the existing auth check). It self-manages visibility.

---

## 5. Billing Tab Integration

No changes required. The existing Stripe Checkout and PayPal Buttons already appear when `subscriptionStatus` is not `active`. After a successful payment, the Stripe/PayPal webhook updates `subscription_status = 'active'`, subsequent API calls no longer return 402, and `TrialExpiredModal` will find `vf_trial_expired` absent (or detect active subscription on its polling call) and disappear.

---

## Scope / Out of Scope

**In scope:**
- Plan selection sent at registration
- `trial_end_date` set on register
- `requireActiveSubscription` middleware (402 on expired trial)
- 402 handler in `api.ts`
- `TrialExpiredModal` in Layout

**Out of scope:**
- Trial expiry email reminders (separate feature)
- Staff dashboard trial management UI (already exists via BMS)
- Trial extension flow (already exists via staff panel)
- Existing users who registered before this feature (no `trial_end_date` set → middleware passes through)
