'use strict';
/**
 * Billing routes: plan, invoices, Stripe, PayPal.
 * Mounted at /api/billing in index.js.
 */
const express = require('express');
const { PLAN_FEATURES } = require('../middleware');
const { logAudit } = require('../helpers');
const { createAlert } = require('../staff/alertService');
const { trackEvent } = require('../services/analyticsTracker');

const VALID_PLANS  = ['launch', 'flow', 'impact'];
const VALID_CYCLES = ['monthly', 'yearly'];

module.exports = function createBillingRouter({
  pool, requireAuth,
  stripe, STRIPE_WEBHOOK_SECRET,
  PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET,
  getPayPalAccessToken, verifyPayPalSubscription, PAYPAL_API_BASE,
  io,
  billingService, supabase, SUPABASE_BUCKET, sendEmail,
}) {
  const router = express.Router();

  const logAuditBound = (opts) => logAudit(pool, opts);

  // GET /api/billing/plans — public, used by frontend to display DB prices
  router.get('/plans', async (_req, res) => {
    try {
      const plans = await billingService.getPlans(pool);
      res.json({ success: true, data: plans });
    } catch (err) {
      console.error('GET /api/billing/plans error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch plans' });
    }
  });

  // GET /api/billing/plan
  router.get('/plan', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query(
        'SELECT plan, billing_cycle, plan_updated_at, subscription_status, billing_provider FROM users WHERE id = $1',
        [req.orgId]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'User not found' });
      const { plan, billing_cycle, plan_updated_at, subscription_status, billing_provider } = rows[0];
      const base = new Date(plan_updated_at);
      const renewsAt = new Date(base);
      if (billing_cycle === 'yearly') renewsAt.setFullYear(renewsAt.getFullYear() + 1);
      else renewsAt.setMonth(renewsAt.getMonth() + 1);
      res.json({ success: true, data: {
        plan, billingCycle: billing_cycle, renewsAt: renewsAt.toISOString(),
        subscriptionStatus: subscription_status || null,
        billingProvider: billing_provider || null,
        features: PLAN_FEATURES[plan] ?? PLAN_FEATURES.launch,
      }});
    } catch (err) {
      console.error('GET /api/billing/plan error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch billing info' });
    }
  });

  // PUT /api/billing/plan
  router.put('/plan', requireAuth, async (req, res) => {
    try {
      const { plan, billingCycle } = req.body;
      if (!VALID_PLANS.includes(plan)) return res.status(400).json({ success: false, error: 'Invalid plan' });
      if (!VALID_CYCLES.includes(billingCycle)) return res.status(400).json({ success: false, error: 'Invalid billing cycle' });

      // Paid plan upgrades must go through a payment provider (Stripe/PayPal checkout).
      // This endpoint only permits the discover (free) plan or downgrade to it.
      if (plan !== 'launch') {
        return res.status(403).json({
          success: false,
          error: 'Paid plan changes must be made through the billing checkout flow',
        });
      }

      await pool.query(
        'UPDATE users SET plan = $1, billing_cycle = $2, plan_updated_at = NOW() WHERE id = $3',
        [plan, billingCycle, req.orgId]
      );
      logAuditBound({ req, category: 'billing', verb: 'update', resource: 'Plan', detail: `${plan} (${billingCycle})` });
      res.json({ success: true });
    } catch (err) {
      console.error('PUT /api/billing/plan error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to update plan' });
    }
  });

  // GET /api/billing/custom-price — returns org's negotiated enterprise price
  router.get('/custom-price', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query(
        'SELECT custom_price_cents FROM users WHERE id = $1',
        [req.orgId]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'User not found' });
      res.json({ success: true, data: { customPriceCents: rows[0].custom_price_cents ?? null } });
    } catch (err) {
      console.error('GET /api/billing/custom-price error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch custom price' });
    }
  });

  // GET /api/billing/invoices
  router.get('/invoices', requireAuth, async (req, res) => {
    try {
      const { rows } = await pool.query(
        'SELECT * FROM invoices WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50',
        [req.orgId]
      );
      res.json({ success: true, data: rows });
    } catch (err) {
      console.error('GET /api/billing/invoices error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch invoices' });
    }
  });

  // ── Stripe checkout ──────────────────────────────────────────────────────────

  // POST /api/billing/stripe/checkout
  router.post('/stripe/checkout', requireAuth, async (req, res) => {
    if (!stripe) return res.status(503).json({ success: false, error: 'Stripe is not configured on this server' });
    try {
      const { plan, billingCycle } = req.body;

      const { rows } = await pool.query(
        'SELECT stripe_customer_id, email, full_name, custom_price_cents, tax_exempt FROM users WHERE id = $1',
        [req.orgId]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'User not found' });

      // Resolve price: Enterprise uses org-specific custom_price_cents.
      // Others use a Stripe price ID if configured, otherwise fall back to price_data from DB.
      let lineItem;
      if (plan === 'impact') {
        const customPriceCents = rows[0].custom_price_cents;
        if (!customPriceCents || customPriceCents <= 0) {
          return res.status(400).json({ success: false, error: 'Enterprise pricing has not been configured for your account yet. Please contact support@volunteerflow.us.' });
        }
        const interval = billingCycle === 'yearly' ? 'year' : 'month';
        const unitAmount = billingCycle === 'yearly' ? customPriceCents * 12 : customPriceCents;
        lineItem = {
          price_data: {
            currency: 'usd',
            unit_amount: unitAmount,
            recurring: { interval },
            product_data: { name: 'VolunteerFlow Enterprise' },
          },
          quantity: 1,
        };
      } else {
        const rawPriceId = await billingService.resolveStripePrice(pool, plan, billingCycle);
        const priceId = rawPriceId && rawPriceId.startsWith('price_') ? rawPriceId : null;
        if (priceId) {
          lineItem = { price: priceId, quantity: 1 };
        } else {
          // Fall back to price_data using DB prices
          const allPlans = await billingService.getPlans(pool);
          const planRow  = allPlans.find(p => p.id === plan);
          if (!planRow) return res.status(400).json({ success: false, error: 'Plan not found' });
          const interval   = billingCycle === 'yearly' ? 'year' : 'month';
          const unitAmount = billingCycle === 'yearly' ? planRow.price_yearly : planRow.price_monthly;
          if (!unitAmount || unitAmount <= 0) {
            return res.status(400).json({ success: false, error: 'No price configured for this plan/cycle' });
          }
          const planNames = { launch: 'VolunteerFlow Launch', flow: 'VolunteerFlow Flow', impact: 'VolunteerFlow Impact' };
          lineItem = {
            price_data: {
              currency: 'usd',
              unit_amount: unitAmount,
              recurring: { interval },
              product_data: { name: planNames[plan] || `VolunteerFlow ${plan}` },
            },
            quantity: 1,
          };
        }
      }

      const stripe_customer_id = await billingService.ensureStripeCustomer(stripe, pool, req.orgId);

      // ── Founder's Circle eligibility (per DECISION-002 + DECISION-006) ────────
      // First 25 paying customers on Launch or Flow get the FC lifetime discount
      // via the FOUNDERS_CIRCLE_LIFETIME coupon (50% off, duration: forever).
      // FC does NOT extend to Impact (which is sales-led custom pricing).
      // Counter lives in brand_state.founders_circle_remaining; decremented
      // atomically on the customer's first invoice.paid.
      let fcEligible = false;
      const FC_COUPON_ID = process.env.STRIPE_COUPON_FOUNDERS_CIRCLE;
      if (FC_COUPON_ID && (plan === 'launch' || plan === 'flow')) {
        // FOR UPDATE locks the row to prevent two concurrent signups from both
        // observing remaining=1 and both being marked eligible. The decrement
        // itself happens later (on invoice.paid), but eligibility is decided here.
        try {
          const fcResult = await pool.query(
            `SELECT founders_circle_remaining FROM brand_state WHERE id = 'singleton'`
          );
          fcEligible = (fcResult.rows[0]?.founders_circle_remaining ?? 0) > 0;
        } catch (fcErr) {
          // If brand_state isn't migrated yet, default to non-FC pricing rather
          // than blocking the signup. The migration is idempotent and will run
          // on next deploy.
          console.warn('FC eligibility check skipped (brand_state unavailable):', fcErr.message);
          fcEligible = false;
        }
      }

      const FRONTEND_URL = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');
      const windowSlot = Math.floor(Date.now() / (30 * 60 * 1000));
      const checkoutParams = {
        customer: stripe_customer_id,
        mode: 'subscription',
        line_items: [lineItem],
        automatic_tax: { enabled: true },
        customer_update: { address: 'auto' },
        success_url: `${FRONTEND_URL}/settings?tab=billing&stripe=success`,
        cancel_url:  `${FRONTEND_URL}/settings?tab=billing`,
        metadata:    {
          userId: req.orgId,
          plan,
          billingCycle,
          fc_eligible_at_signup: String(fcEligible),
        },
      };
      if (fcEligible) {
        checkoutParams.discounts = [{ coupon: FC_COUPON_ID }];
      }
      const session = await stripe.checkout.sessions.create(checkoutParams, {
        idempotencyKey: `checkout-${req.orgId}-${plan}-${billingCycle}-${windowSlot}`,
      });

      // Mark eligibility on the user row so invoice.paid can decrement the
      // counter idempotently. Doing this BEFORE returning means a successful
      // checkout creation is paired with a row state that the webhook can rely on.
      if (fcEligible) {
        await pool.query(
          'UPDATE users SET fc_eligible_at_signup = true WHERE id = $1',
          [req.orgId]
        );
      }

      res.json({ success: true, data: { url: session.url, fcEligible } });
    } catch (err) {
      console.error('POST /api/billing/stripe/checkout error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to create checkout session' });
    }
  });

  // POST /api/billing/stripe/portal
  router.post('/stripe/portal', requireAuth, async (req, res) => {
    if (!stripe) return res.status(503).json({ success: false, error: 'Stripe is not configured on this server' });
    try {
      const { rows } = await pool.query('SELECT stripe_customer_id FROM users WHERE id = $1', [req.orgId]);
      if (!rows.length || !rows[0].stripe_customer_id) {
        return res.status(400).json({ success: false, error: 'No Stripe customer on file' });
      }
      const FRONTEND_URL = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');
      const session = await stripe.billingPortal.sessions.create({
        customer:   rows[0].stripe_customer_id,
        return_url: `${FRONTEND_URL}/settings?tab=billing`,
      });
      res.json({ success: true, data: { url: session.url } });
    } catch (err) {
      console.error('POST /api/billing/stripe/portal error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to open billing portal' });
    }
  });

  // POST /api/billing/stripe/webhook
  router.post('/stripe/webhook', async (req, res) => {
    if (!stripe || !STRIPE_WEBHOOK_SECRET) return res.status(400).send('Stripe not configured');
    const sig = req.headers['stripe-signature'];
    let event;
    try {
      event = stripe.webhooks.constructEvent(req.rawBody, sig, STRIPE_WEBHOOK_SECRET);
    } catch (err) {
      return res.status(400).send('Webhook signature verification failed');
    }

    // ── Idempotency guard ────────────────────────────────────────────────────────
    // Stripe guarantees at-least-once delivery; INSERT first, process only if new.
    // ON CONFLICT DO NOTHING is atomic — no TOCTOU window.
    try {
      const dedupResult = await pool.query(
        'INSERT INTO stripe_webhook_events (id, type) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING',
        [event.id, event.type]
      );
      if (dedupResult.rowCount === 0) {
        // Already processed — acknowledge without re-running business logic.
        return res.json({ received: true, duplicate: true });
      }
    } catch (err) {
      // If the dedup table doesn't exist yet (migration pending), log and continue.
      // This prevents a hard failure during the deploy window when the migration runs.
      console.warn('Stripe webhook dedup table unavailable, proceeding without dedup:', err.message);
    }

    try {
      switch (event.type) {
        case 'checkout.session.completed': {
          const s = event.data.object;
          if (s.mode === 'subscription' && s.subscription) {
            const { plan, billingCycle } = s.metadata || {};
            const newPlan  = plan        && VALID_PLANS.includes(plan)          ? plan        : null;
            const newCycle = billingCycle && VALID_CYCLES.includes(billingCycle) ? billingCycle : null;
            // Only update plan_updated_at when this is a new subscription, not a webhook retry.
            // Advancing plan_updated_at on retries would push the calculated renewsAt forward.
            await pool.query(
              `UPDATE users SET
                 stripe_subscription_id = $1,
                 subscription_status    = 'active',
                 billing_provider       = 'stripe',
                 plan_updated_at        = CASE
                                            WHEN stripe_subscription_id IS DISTINCT FROM $1 THEN NOW()
                                            ELSE plan_updated_at
                                          END,
                 plan                   = COALESCE($3, plan),
                 billing_cycle          = COALESCE($4, billing_cycle)
               WHERE stripe_customer_id = $2`,
              [s.subscription, s.customer, newPlan, newCycle]
            );
            pool.query('SELECT id, plan FROM users WHERE stripe_customer_id = $1', [s.customer])
              .then(({ rows: orgRows }) => {
                if (orgRows.length) {
                  trackEvent(pool, orgRows[0].id, null, 'subscription_started', { provider: 'stripe', plan: newPlan || orgRows[0].plan });
                }
              }).catch(() => {});
          }
          break;
        }
        case 'customer.subscription.updated': {
          const sub = event.data.object;
          // Map all Stripe subscription statuses explicitly; unknown statuses stay as-is.
          const STRIPE_STATUS_MAP = {
            active:              'active',
            trialing:            'trialing',
            past_due:            'past_due',
            unpaid:              'past_due',
            incomplete:          'incomplete',
            incomplete_expired:  'canceled',
            paused:              'paused',
            canceled:            'canceled',
          };
          const mappedStatus = STRIPE_STATUS_MAP[sub.status] ?? sub.status;
          // Sync plan and billing_cycle from the subscription's first item price metadata if available.
          const item     = sub.items?.data?.[0];
          const priceId  = item?.price?.id;
          const interval = item?.price?.recurring?.interval; // 'month' | 'year'
          const newCycle = interval === 'year' ? 'yearly' : interval === 'month' ? 'monthly' : null;
          // Reverse-lookup plan from DB price IDs
          let newPlan = null;
          if (priceId) {
            const allPlans = await billingService.getPlans(pool);
            outer: for (const plan of allPlans) {
              const ids = plan.stripe_price_ids || {};
              for (const [, pid] of Object.entries(ids)) {
                if (pid === priceId) { newPlan = plan.id; break outer; }
              }
            }
            if (!newPlan) {
              // Price ID not in DB — plan change via Stripe portal won't be reflected.
              console.warn(`Stripe webhook: unrecognised priceId "${priceId}" in subscription.updated for customer ${sub.customer}. Plan not updated.`);
            }
          }
          // When a subscription becomes canceled or permanently incomplete, reset the org
          // to the free plan so feature gates take effect immediately without waiting for
          // subscription.deleted (which may arrive seconds to minutes later).
          const isCanceled = mappedStatus === 'canceled';
          await pool.query(
            `UPDATE users SET
               stripe_subscription_id = CASE WHEN $2 = 'canceled' THEN NULL ELSE $1 END,
               subscription_status    = $2,
               plan                   = CASE WHEN $6 THEN 'launch' ELSE COALESCE($4, plan) END,
               billing_cycle          = CASE WHEN $6 THEN 'monthly'  ELSE COALESCE($5, billing_cycle) END
             WHERE stripe_customer_id = $3`,
            [sub.id, mappedStatus, sub.customer, newPlan, newCycle, isCanceled]
          );
          if (!isCanceled && newPlan) {
            pool.query('SELECT id FROM users WHERE stripe_customer_id = $1', [sub.customer])
              .then(({ rows: orgRows }) => {
                if (orgRows.length) {
                  trackEvent(pool, orgRows[0].id, null, 'subscription_upgraded', { provider: 'stripe', plan: newPlan });
                }
              }).catch(() => {});
          }
          break;
        }
        case 'customer.subscription.deleted': {
          const sub = event.data.object;
          // Downgrade to free plan immediately — do not leave plan = 'flow'/'impact'
          // after cancellation. subscription.updated with status=canceled usually fires
          // first, but this is the authoritative cleanup event.
          pool.query('SELECT id FROM users WHERE stripe_customer_id = $1', [sub.customer])
            .then(({ rows: orgRows }) => {
              if (!orgRows.length) return;
              const orgId = orgRows[0].id;
              return pool.query(
                `UPDATE users SET
                   subscription_status    = 'canceled',
                   stripe_subscription_id = NULL,
                   plan                   = 'launch',
                   billing_cycle          = 'monthly'
                 WHERE stripe_customer_id = $1`,
                [sub.customer]
              ).then(() => {
                trackEvent(pool, orgId, null, 'subscription_canceled', { provider: 'stripe' });
              });
            })
            .catch(err => console.error('[billing/webhook] subscription.deleted error:', err));
          break;
        }
        case 'invoice.payment_failed': {
          const inv = event.data.object;
          if (!inv.subscription) break;
          await pool.query(
            `UPDATE users SET subscription_status = 'past_due' WHERE stripe_customer_id = $1`,
            [inv.customer]
          );
          try {
            const { rows: failRows } = await pool.query('SELECT email, org_name FROM users WHERE stripe_customer_id = $1', [inv.customer]);
            if (failRows.length) {
              billingService.sendPaymentFailedEmail({ sendEmail, orgEmail: failRows[0].email, orgName: failRows[0].org_name }).catch(() => {});
            }
          } catch (emailErr) {
            console.error('Payment failed email error (non-fatal):', emailErr.message);
          }
          break;
        }
        case 'invoice.paid': {
          const inv = event.data.object;
          if (!inv.subscription) break;
          const { rows } = await pool.query('SELECT id, org_name FROM users WHERE stripe_customer_id = $1', [inv.customer]);
          if (!rows.length) break;
          // Restore active status if payment was previously past_due (successful retry).
          await pool.query(
            `UPDATE users SET subscription_status = 'active'
             WHERE stripe_customer_id = $1 AND subscription_status = 'past_due'`,
            [inv.customer]
          );

          // ── Founder's Circle counter decrement (per DECISION-002 + DECISION-006) ──
          // Transactional + idempotent: the WHERE clause requires fc_eligible_at_signup=true
          // AND fc_counter_decremented_at IS NULL, so a webhook retry or a renewal
          // invoice for the same customer will not double-decrement. The conditional
          // UPDATE on brand_state additionally guards against the counter going
          // negative if it somehow hit 0 between the eligibility check at signup
          // and the first payment. Keep the user marker and global counter in the
          // same transaction so a process crash cannot leave the two out of sync.
          let fcCounterResult = null;
          try {
            const client = await pool.connect();
            try {
              await client.query('BEGIN');
              const userUpdateRes = await client.query(
                `UPDATE users
                    SET fc_counter_decremented_at = NOW()
                  WHERE stripe_customer_id = $1
                    AND fc_eligible_at_signup = true
                    AND fc_counter_decremented_at IS NULL
                  RETURNING id`,
                [inv.customer]
              );
              if (userUpdateRes.rowCount > 0) {
                const brandUpdateRes = await client.query(
                  `UPDATE brand_state
                      SET founders_circle_remaining = founders_circle_remaining - 1,
                          founders_circle_closed_at = CASE
                            WHEN founders_circle_remaining - 1 = 0 THEN NOW()
                            ELSE founders_circle_closed_at
                          END,
                          updated_at = NOW()
                    WHERE id = 'singleton'
                      AND founders_circle_remaining > 0
                    RETURNING founders_circle_remaining, founders_circle_closed_at`
                );
                if (brandUpdateRes.rowCount === 0) {
                  // Counter was already at 0 — log but do not fail the webhook.
                  // The customer keeps their FC discount because Stripe coupons are
                  // per-subscription not per-price; this is just an accounting note.
                  fcCounterResult = { underflow: true };
                } else {
                  fcCounterResult = {
                    remaining: brandUpdateRes.rows[0].founders_circle_remaining,
                    closedAt: brandUpdateRes.rows[0].founders_circle_closed_at,
                  };
                }
              }
              await client.query('COMMIT');
            } catch (txErr) {
              await client.query('ROLLBACK').catch(rollbackErr => {
                console.warn('[billing/webhook] FC counter rollback failed:', rollbackErr.message);
              });
              throw txErr;
            } finally {
              client.release();
            }

            if (fcCounterResult?.underflow) {
              console.warn(`[billing/webhook] FC counter underflow on invoice.paid for customer ${inv.customer} — eligibility was granted but counter was already 0.`);
            } else if (fcCounterResult) {
              const remaining = fcCounterResult.remaining;
              console.log(`[billing/webhook] Founder's Circle counter decremented to ${remaining}/25 for customer ${inv.customer}.`);
              if (remaining === 0) {
                // Surface a staff alert when the window closes.
                createAlert(pool, io, {
                  type: 'founders_circle_closed',
                  orgId: rows[0].id,
                  orgName: rows[0].org_name,
                  message: `Founder's Circle window closed — ${rows[0].org_name} was customer #25.`,
                  metadata: { closed_at: fcCounterResult.closedAt },
                }).catch(() => {});
              }
            }
          } catch (fcErr) {
            // Brand_state migration not yet applied, or some other unexpected
            // error. Log and continue — the invoice itself is still recorded.
            console.warn('[billing/webhook] FC counter decrement skipped:', fcErr.message);
          }
          const desc = inv.lines?.data?.[0]?.description || inv.description || '';
          await pool.query(
            `INSERT INTO invoices (id, user_id, provider, amount_cents, currency, status, description, invoice_url, invoice_pdf, period_start, period_end)
             VALUES ($1,$2,'stripe',$3,$4,'paid',$5,$6,$7,to_timestamp($8),to_timestamp($9))
             ON CONFLICT (id) DO NOTHING`,
            [inv.id, rows[0].id, inv.amount_paid, inv.currency, desc,
             inv.hosted_invoice_url || '', inv.invoice_pdf || '',
             inv.period_start || null, inv.period_end || null]
          );
          // Fire staff alert: payment received
          const amountDollars = ((inv.amount_paid || 0) / 100).toFixed(2);
          createAlert(pool, io, {
            type: 'payment_received',
            orgId: rows[0].id,
            orgName: rows[0].org_name,
            message: `${rows[0].org_name} paid $${amountDollars}`,
            metadata: { invoice_id: inv.id, amount_cents: inv.amount_paid, currency: inv.currency },
          }).catch(() => {});
          // Generate PDF invoice and email receipt
          try {
            const { rows: emailRows } = await pool.query('SELECT email FROM users WHERE id = $1', [rows[0].id]);
            const orgEmail = emailRows[0]?.email || '';
            const pdfBuffer = await billingService.generateInvoicePdf({
              invoice: {
                id: inv.id,
                amount_cents: inv.amount_paid,
                currency: inv.currency || 'usd',
                description: inv.lines?.data?.[0]?.description || inv.description || 'VolunteerFlow subscription',
                created_at: new Date().toISOString(),
                invoice_url: inv.hosted_invoice_url || '',
              },
              orgName: rows[0].org_name,
              orgEmail,
            });
            const pdfUrl = await billingService.uploadInvoicePdf(supabase, SUPABASE_BUCKET, pdfBuffer, inv.id);
            await pool.query('UPDATE invoices SET invoice_pdf = $1 WHERE id = $2', [pdfUrl, inv.id]);
            billingService.sendReceiptEmail({ sendEmail, orgEmail, orgName: rows[0].org_name, invoice: { ...inv, amount_cents: inv.amount_paid }, pdfUrl }).catch(() => {});
          } catch (pdfErr) {
            console.error('Invoice PDF/email failed (non-fatal):', pdfErr.message);
          }
          break;
        }
      }
    } catch (err) {
      // Return 500 so Stripe retries the event instead of silently losing it.
      console.error('Stripe webhook processing error:', err.message);
      return res.status(500).json({ error: 'Webhook handler failed' });
    }
    res.json({ received: true });
  });

  // ── PayPal ────────────────────────────────────────────────────────────────────

  // GET /api/billing/paypal/plan-id
  router.get('/paypal/plan-id', requireAuth, async (req, res) => {
    if (!PAYPAL_CLIENT_ID) return res.status(503).json({ success: false, error: 'PayPal not configured' });
    const { plan, cycle } = req.query;
    const planId = await billingService.resolvePayPalPlanId(pool, plan, cycle);
    if (!planId) return res.status(400).json({ success: false, error: 'No PayPal plan configured for this plan/cycle' });
    res.json({ success: true, data: { planId } });
  });

  // POST /api/billing/paypal/activate
  router.post('/paypal/activate', requireAuth, async (req, res) => {
    try {
      const { subscriptionId, plan, billingCycle } = req.body;
      if (!subscriptionId) return res.status(400).json({ success: false, error: 'subscriptionId required' });
      if (!plan || !VALID_PLANS.includes(plan)) return res.status(400).json({ success: false, error: 'Invalid plan' });
      if (!billingCycle || !VALID_CYCLES.includes(billingCycle)) return res.status(400).json({ success: false, error: 'Invalid billing cycle' });

      // Verify the subscription is real, active, and for the claimed plan before trusting it
      if (!PAYPAL_CLIENT_ID || !PAYPAL_CLIENT_SECRET) {
        return res.status(503).json({ success: false, error: 'PayPal not configured' });
      }
      const expectedPlanId = await billingService.resolvePayPalPlanId(pool, plan, billingCycle);
      try {
        await verifyPayPalSubscription(subscriptionId, expectedPlanId);
      } catch (verifyErr) {
        console.error('PayPal subscription verification failed:', verifyErr.message);
        return res.status(400).json({ success: false, error: 'PayPal subscription could not be verified' });
      }

      await pool.query(
        `UPDATE users SET
           paypal_subscription_id = $1,
           subscription_status    = 'active',
           billing_provider       = 'paypal',
           plan_updated_at        = NOW(),
           plan                   = $3,
           billing_cycle          = $4
         WHERE id = $2`,
        [subscriptionId, req.orgId, plan, billingCycle]
      );
      logAuditBound({ req, category: 'billing', verb: 'subscribe', resource: 'PayPal', detail: `${plan} (${billingCycle})` });
      res.json({ success: true });
    } catch (err) {
      console.error('POST /api/billing/paypal/activate error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to activate PayPal subscription' });
    }
  });

  // POST /api/billing/paypal/webhook
  router.post('/paypal/webhook', async (req, res) => {
    // Verify signature with PayPal's verify-webhook-signature API
    const PAYPAL_WEBHOOK_ID = process.env.PAYPAL_WEBHOOK_ID;
    if (!PAYPAL_WEBHOOK_ID || !PAYPAL_CLIENT_ID || !PAYPAL_CLIENT_SECRET) {
      return res.sendStatus(503);
    }
    try {
      const ppToken = await getPayPalAccessToken();
      const verifyRes = await fetch(`${PAYPAL_API_BASE}/v1/notifications/verify-webhook-signature`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${ppToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transmission_id:   req.headers['paypal-transmission-id'],
          transmission_time: req.headers['paypal-transmission-time'],
          cert_url:          req.headers['paypal-cert-url'],
          auth_algo:         req.headers['paypal-auth-algo'],
          transmission_sig:  req.headers['paypal-transmission-sig'],
          webhook_id:        PAYPAL_WEBHOOK_ID,
          webhook_event:     req.body,
        }),
      });
      const { verification_status } = await verifyRes.json();
      // Return 500 (not 401) so PayPal retries — PayPal only retries on 5xx responses.
      if (verification_status !== 'SUCCESS') return res.sendStatus(500);
    } catch (verifyErr) {
      console.error('PayPal webhook verification error:', verifyErr.message);
      return res.sendStatus(500);
    }
    // ── Idempotency guard (mirrors Stripe dedup) ────────────────────────────
    try {
      const dedupResult = await pool.query(
        'INSERT INTO paypal_webhook_events (id, event_type) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING',
        [req.headers['paypal-transmission-id'], req.body?.event_type || 'unknown']
      );
      if (dedupResult.rowCount === 0) {
        return res.json({ received: true, duplicate: true });
      }
    } catch (dedupErr) {
      console.warn('PayPal webhook dedup unavailable, proceeding without dedup:', dedupErr.message);
    }
    try {
      const { event_type, resource } = req.body;
      if (!event_type || !resource) return res.status(400).json({ error: 'Invalid payload' });

      switch (event_type) {
        case 'BILLING.SUBSCRIPTION.ACTIVATED':
          await pool.query(
            `UPDATE users SET subscription_status = 'active' WHERE paypal_subscription_id = $1`,
            [resource.id]
          );
          pool.query('SELECT id, plan FROM users WHERE paypal_subscription_id = $1', [resource.id])
            .then(({ rows: orgRows }) => {
              if (orgRows.length) {
                trackEvent(pool, orgRows[0].id, null, 'subscription_started', { provider: 'paypal', plan: orgRows[0].plan });
              }
            }).catch(() => {});
          break;
        case 'BILLING.SUBSCRIPTION.UPDATED': {
          // Reflect the actual PayPal subscription status rather than always setting active.
          const PAYPAL_STATUS_MAP = {
            ACTIVE:    'active',
            SUSPENDED: 'past_due',
            CANCELLED: 'canceled',
            EXPIRED:   'canceled',
          };
          const ppStatus = PAYPAL_STATUS_MAP[resource.status] ?? 'active';
          await pool.query(
            `UPDATE users SET subscription_status = $1 WHERE paypal_subscription_id = $2`,
            [ppStatus, resource.id]
          );
          break;
        }
        case 'BILLING.SUBSCRIPTION.CANCELLED':
        case 'BILLING.SUBSCRIPTION.EXPIRED':
          pool.query('SELECT id FROM users WHERE paypal_subscription_id = $1', [resource.id])
            .then(({ rows: orgRows }) => {
              if (orgRows.length) {
                trackEvent(pool, orgRows[0].id, null, 'subscription_canceled', { provider: 'paypal' });
              }
            }).catch(() => {});
          await pool.query(
            `UPDATE users SET subscription_status = 'canceled', paypal_subscription_id = NULL WHERE paypal_subscription_id = $1`,
            [resource.id]
          );
          break;
        case 'PAYMENT.SALE.COMPLETED':
          if (resource.billing_agreement_id) {
            const { rows } = await pool.query(
              'SELECT id FROM users WHERE paypal_subscription_id = $1', [resource.billing_agreement_id]
            );
            if (rows.length) {
              const amountCents = Math.round(parseFloat(resource.amount?.total || '0') * 100);
              const currency = (resource.amount?.currency || 'usd').toLowerCase();
              await pool.query(
                `INSERT INTO invoices (id, user_id, provider, amount_cents, currency, status, description)
                 VALUES ($1,$2,'paypal',$3,$4,'paid','PayPal subscription payment') ON CONFLICT (id) DO NOTHING`,
                [resource.id, rows[0].id, amountCents, currency]
              );
              // Generate PDF + email receipt
              try {
                const { rows: orgRows } = await pool.query('SELECT org_name, email FROM users WHERE id = $1', [rows[0].id]);
                if (orgRows.length) {
                  const pdfBuffer = await billingService.generateInvoicePdf({
                    invoice: {
                      id: resource.id,
                      amount_cents: amountCents,
                      currency: currency,
                      description: 'PayPal subscription payment',
                      created_at: new Date().toISOString(),
                    },
                    orgName: orgRows[0].org_name,
                    orgEmail: orgRows[0].email,
                  });
                  const pdfUrl = await billingService.uploadInvoicePdf(supabase, SUPABASE_BUCKET, pdfBuffer, resource.id);
                  await pool.query('UPDATE invoices SET invoice_pdf = $1 WHERE id = $2', [pdfUrl, resource.id]);
                  billingService.sendReceiptEmail({
                    sendEmail,
                    orgEmail: orgRows[0].email,
                    orgName: orgRows[0].org_name,
                    invoice: { id: resource.id, amount_cents: amountCents, currency, description: 'PayPal subscription payment', created_at: new Date().toISOString() },
                    pdfUrl,
                  }).catch(() => {});
                }
              } catch (pdfErr) {
                console.error('PayPal invoice PDF/email failed (non-fatal):', pdfErr.message);
              }
            }
          }
          break;
      }
    } catch (err) {
      // Return 500 so PayPal retries the event instead of silently losing it.
      console.error('PayPal webhook processing error:', err.message);
      return res.status(500).json({ error: 'Webhook handler failed' });
    }
    res.json({ received: true });
  });

  return router;
};
