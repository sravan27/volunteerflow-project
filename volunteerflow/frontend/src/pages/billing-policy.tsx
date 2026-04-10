import Head from 'next/head';
import PublicNav from '@/components/PublicNav';
import PublicFooter from '@/components/PublicFooter';

const pageStyles = `
  .legal-page { background: #0a0f1e; min-height: 100vh; font-family: var(--font-dm-sans), sans-serif; color: white; }
  .legal-section { max-width: 760px; margin: 0 auto; padding: 100px 24px 80px; }
  .legal-section h1 { font-family: var(--font-playfair), serif; font-size: clamp(32px, 4vw, 48px); font-weight: 700; margin-bottom: 12px; }
  .legal-section .updated { font-size: 14px; color: rgba(255,255,255,0.35); margin-bottom: 48px; }
  .legal-section h2 { font-size: 18px; font-weight: 700; color: white; margin: 40px 0 12px; }
  .legal-section h3 { font-size: 15px; font-weight: 700; color: rgba(255,255,255,0.85); margin: 24px 0 8px; }
  .legal-section p { font-size: 15px; color: rgba(255,255,255,0.55); line-height: 1.8; margin-bottom: 16px; }
  .legal-section ul { padding-left: 20px; margin-bottom: 16px; }
  .legal-section ul li { font-size: 15px; color: rgba(255,255,255,0.55); line-height: 1.8; margin-bottom: 6px; }
  .legal-divider { border: none; border-top: 1px solid rgba(255,255,255,0.07); margin: 8px 0; }
  .legal-link { color: #34d399; text-decoration: none; }
  .legal-link:hover { text-decoration: underline; }
  .plan-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; margin: 24px 0; }
  .plan-card { background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.08); border-radius: 12px; padding: 20px; }
  .plan-card-name { font-size: 13px; font-weight: 700; color: rgba(255,255,255,0.3); text-transform: uppercase; letter-spacing: 0.6px; margin-bottom: 8px; }
  .plan-card-desc { font-size: 13px; color: rgba(255,255,255,0.5); line-height: 1.6; }
  .refund-highlight { background: rgba(16,185,129,0.07); border: 1px solid rgba(16,185,129,0.15); border-radius: 12px; padding: 20px 24px; margin: 24px 0; }
  .refund-highlight p { color: rgba(255,255,255,0.7); margin-bottom: 0; }
  @media (max-width: 600px) { .plan-grid { grid-template-columns: 1fr; } }
`;

export default function BillingPolicyPage() {
  return (
    <div className="legal-page">
      <Head>
        <title>Billing &amp; Refund Policy — VolunteerFlow</title>
        <meta name="description" content="VolunteerFlow Billing and Refund Policy — subscription plans, billing cycles, and refund terms." />
      </Head>
      <style dangerouslySetInnerHTML={{ __html: pageStyles }} />
      <PublicNav />

      <div className="legal-section">
        <h1>Billing &amp; Refund Policy</h1>
        <p className="updated">Effective Date: April 2026</p>

        <p>
          This Subscription, Billing &amp; Refund Policy describes how VolunteerFlow handles subscription plans, billing cycles, payment methods, refunds, and cancellations. It is incorporated into and part of our <a href="/terms" className="legal-link">Terms of Service</a>.
        </p>

        <hr className="legal-divider" />

        <h2>1. Subscription Plans</h2>

        <div className="plan-grid">
          <div className="plan-card">
            <div className="plan-card-name">Discover</div>
            <div className="plan-card-desc">Permanently free. No credit card required. 5 admin users, 2 workflows. Core features: volunteer directory, events, hours tracking, messaging, training, waivers.</div>
          </div>
          <div className="plan-card">
            <div className="plan-card-name">Grow</div>
            <div className="plan-card-desc">Monthly or annual billing. 15 admin users, 25 workflows. Includes custom branding, advanced analytics, surveys, Checkr integration, priority support, API access.</div>
          </div>
          <div className="plan-card">
            <div className="plan-card-name">Enterprise</div>
            <div className="plan-card-desc">Custom pricing. Unlimited admin users and workflows. SSO/SAML, dedicated API, white-labeling, AI features, Checkr at scale, custom integrations, dedicated account manager.</div>
          </div>
        </div>

        <h2>2. Billing Cycles</h2>
        <ul>
          <li><strong style={{ color: 'rgba(255,255,255,0.75)' }}>Monthly:</strong> Subscriptions bill every 30 days from your subscription start date.</li>
          <li><strong style={{ color: 'rgba(255,255,255,0.75)' }}>Annual:</strong> Subscriptions bill every 365 days at discounted rates (15–20% savings vs. monthly).</li>
        </ul>

        <h2>3. Payment Methods</h2>
        <p>
          VolunteerFlow accepts Stripe (credit and debit cards) and PayPal. Payment information is processed directly by our payment processors and is not stored on VolunteerFlow servers. Only payment tokens are retained for billing management.
        </p>

        <h2>4. Automatic Renewal</h2>
        <p>
          Subscriptions automatically renew unless cancelled. You will receive an email notification 7 days before your renewal date. You may cancel at any time in your account settings — cancellation is effective at the start of the next billing cycle.
        </p>

        <h2>5. Plan Changes</h2>

        <h3>5.1 Upgrades</h3>
        <p>
          Plan upgrades take effect immediately. Billing is prorated for the remaining days in your current billing period. Your renewal date shifts to the date of the upgrade.
        </p>

        <h3>5.2 Downgrades</h3>
        <p>
          Plan downgrades take effect at the start of the next billing cycle. No refund is issued for the current period. Some features may be restricted immediately upon downgrade at the next renewal.
        </p>

        <h2>6. Invoices</h2>
        <p>
          Invoices are generated automatically after each charge and are downloadable as PDF from your account dashboard. An email receipt is sent after each successful charge. For custom invoicing needs, contact <a href="mailto:billing@volunteerflow.us" className="legal-link">billing@volunteerflow.us</a>.
        </p>

        <h2>7. Failed Payments</h2>
        <ul>
          <li>VolunteerFlow will attempt to retry failed payments 3 times over 7 days.</li>
          <li>If all retry attempts fail, your account will be suspended (up to 30 days). Your data is retained during suspension.</li>
          <li>After 90 days of non-payment, your account may be terminated and data deleted.</li>
          <li>To restore access, update your payment method in your account settings.</li>
        </ul>

        <h2>8. Refund Policy</h2>

        <div className="refund-highlight">
          <p>
            <strong style={{ color: '#34d399' }}>Summary:</strong> Annual plans may be refunded within 14 days of purchase if you haven't used the platform significantly. Monthly plans are non-refundable.
          </p>
        </div>

        <h3>8.1 Annual Plan Refunds</h3>
        <p>
          A refund of the annual subscription fee is available within <strong style={{ color: 'rgba(255,255,255,0.8)' }}>14 days</strong> of initial purchase or renewal, provided you have not significantly used the platform. "Significant usage" means fewer than 10 volunteers added, fewer than 5 events created, and fewer than 10 total logins. To request a refund, contact <a href="mailto:billing@volunteerflow.us" className="legal-link">billing@volunteerflow.us</a>.
        </p>

        <h3>8.2 Monthly Plan Refunds</h3>
        <p>
          Monthly subscriptions are non-refundable for the current billing period. You may cancel at any time to prevent future charges.
        </p>

        <h3>8.3 No Refunds Apply To</h3>
        <ul>
          <li>Accounts terminated for violations of the Acceptable Use Policy or Terms of Service</li>
          <li>Subscriptions where the 14-day refund window has expired</li>
          <li>Cases where features were purchased but not used</li>
          <li>Partial periods after plan downgrades</li>
        </ul>

        <h2>9. Taxes</h2>
        <p>
          All prices are exclusive of applicable taxes. Applicable taxes (sales tax, VAT, GST) will be added to your invoice based on your billing address. You are responsible for any local taxes applicable to your organization.
        </p>

        <h2>10. Billing Disputes</h2>
        <p>
          If you believe you have been incorrectly charged, contact <a href="mailto:billing@volunteerflow.us" className="legal-link">billing@volunteerflow.us</a> before initiating a chargeback with your bank. Chargebacks without prior contact may result in account suspension. VolunteerFlow will work to resolve billing disputes within a reasonable timeframe.
        </p>

        <h2>11. Cancellation</h2>
        <p>
          You may cancel your subscription at any time through your account settings or by contacting <a href="mailto:support@volunteerflow.us" className="legal-link">support@volunteerflow.us</a>. There are no penalties for cancellation.
        </p>
        <ul>
          <li>You have a <strong style={{ color: 'rgba(255,255,255,0.8)' }}>30-day window</strong> after cancellation to export your organizational data.</li>
          <li>Data is deleted after <strong style={{ color: 'rgba(255,255,255,0.8)' }}>90 days</strong> following account closure.</li>
        </ul>

        <h2>12. Governing Law</h2>
        <p>
          This Billing &amp; Refund Policy is governed by the laws of the State of New York. Disputes are subject to the exclusive jurisdiction of New York County courts, consistent with VolunteerFlow's <a href="/terms" className="legal-link">Terms of Service</a>.
        </p>

        <p>
          For billing questions, contact <a href="mailto:billing@volunteerflow.us" className="legal-link">billing@volunteerflow.us</a>.
        </p>

        <p style={{ marginTop: 40, fontSize: 13, color: 'rgba(255,255,255,0.25)' }}>
          © 2026 VolunteerFlow. All rights reserved.
        </p>
      </div>

      <PublicFooter />
    </div>
  );
}
