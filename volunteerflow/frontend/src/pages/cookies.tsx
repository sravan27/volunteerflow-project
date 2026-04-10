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
  .cookie-table { width: 100%; border-collapse: collapse; margin-bottom: 24px; }
  .cookie-table th { font-size: 12px; font-weight: 700; color: rgba(255,255,255,0.3); text-transform: uppercase; letter-spacing: 0.6px; text-align: left; padding: 8px 12px; border-bottom: 1px solid rgba(255,255,255,0.08); }
  .cookie-table td { font-size: 14px; color: rgba(255,255,255,0.5); padding: 10px 12px; border-bottom: 1px solid rgba(255,255,255,0.05); vertical-align: top; line-height: 1.6; }
  .cookie-table tr:last-child td { border-bottom: none; }
  .cookie-badge { display: inline-block; font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 4px; }
  .badge-required { background: rgba(239,68,68,0.15); color: #f87171; }
  .badge-analytics { background: rgba(59,130,246,0.15); color: #60a5fa; }
  .badge-tracking { background: rgba(245,158,11,0.15); color: #fbbf24; }
`;

export default function CookiesPage() {
  return (
    <div className="legal-page">
      <Head>
        <title>Cookie &amp; Tracking Policy — VolunteerFlow</title>
        <meta name="description" content="VolunteerFlow Cookie and Tracking Policy — what cookies we use and your choices." />
      </Head>
      <style dangerouslySetInnerHTML={{ __html: pageStyles }} />
      <PublicNav />

      <div className="legal-section">
        <h1>Cookie &amp; Tracking Policy</h1>
        <p className="updated">Effective Date: April 2026</p>

        <p>
          VolunteerFlow uses cookies and tracking technologies to enhance user experience, measure platform usage, diagnose issues, and improve our services. This policy explains what cookies and tracking technologies we use, how we use them, and your choices regarding their use.
        </p>

        <hr className="legal-divider" />

        <h2>1. What Are Cookies</h2>
        <p>
          Cookies are small text files placed on your device when you visit a website or use a web application. <strong style={{ color: 'rgba(255,255,255,0.8)' }}>Session cookies</strong> are deleted when you close your browser. <strong style={{ color: 'rgba(255,255,255,0.8)' }}>Persistent cookies</strong> remain on your device until they expire or you delete them. Cookies cannot execute code, download files, or spread viruses.
        </p>

        <h2>2. Types of Cookies We Use</h2>

        <h3>2.1 Strictly Necessary Cookies</h3>
        <p>These cookies are essential for the platform to function and cannot be disabled:</p>
        <table className="cookie-table">
          <thead>
            <tr>
              <th>Cookie</th>
              <th>Purpose</th>
              <th>Expiry</th>
              <th>Type</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Authentication Token (JWT)</td>
              <td>Authenticates your login session. httpOnly and Secure flags prevent JavaScript access.</td>
              <td>7 days</td>
              <td><span className="cookie-badge badge-required">Required</span></td>
            </tr>
            <tr>
              <td>Session Management</td>
              <td>Tracks session state and protects against CSRF attacks.</td>
              <td>Session</td>
              <td><span className="cookie-badge badge-required">Required</span></td>
            </tr>
          </tbody>
        </table>

        <h3>2.2 Analytics Cookies</h3>
        <p>These cookies help us understand how the platform is used. No personally identifiable information is collected:</p>
        <table className="cookie-table">
          <thead>
            <tr>
              <th>Service</th>
              <th>Data Collected</th>
              <th>Type</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Vercel Analytics</td>
              <td>Page views, referrers, browser info, device type, general location. No PII collected.</td>
              <td><span className="cookie-badge badge-analytics">Analytics</span></td>
            </tr>
            <tr>
              <td>Vercel Speed Insights</td>
              <td>Core Web Vitals and performance metrics.</td>
              <td><span className="cookie-badge badge-analytics">Analytics</span></td>
            </tr>
          </tbody>
        </table>

        <h3>2.3 Error Tracking and Session Replay</h3>
        <p>We use Sentry to monitor application errors and capture session replays for debugging:</p>
        <table className="cookie-table">
          <thead>
            <tr>
              <th>Service</th>
              <th>Data Collected</th>
              <th>Sampling</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Sentry Error Tracking</td>
              <td>JavaScript errors, stack traces, IP address (for geographic error patterns)</td>
              <td>100% of errors</td>
            </tr>
            <tr>
              <td>Sentry Session Replay</td>
              <td>Clicks, scrolls, form interactions, page context. PII masking enabled (maskAllText: true). 90-day retention.</td>
              <td>100% on errors, 10% random sample</td>
            </tr>
          </tbody>
        </table>
        <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.35)', marginTop: -8 }}>
          Session replays are used exclusively for debugging and improving the platform. They are not used for marketing or shared externally.
        </p>

        <h3>2.4 Real-Time Messaging</h3>
        <p>
          Socket.IO maintains session-based connections for instant messaging and real-time notifications. These connections are terminated when your session ends and do not persist beyond the active session.
        </p>

        <h2>3. Third-Party Cookies</h2>
        <p>
          Stripe and PayPal may set their own cookies during checkout and payment processing. These cookies are governed by their respective privacy policies and we do not control them:
        </p>
        <ul>
          <li>Stripe Privacy Policy: stripe.com/privacy</li>
          <li>PayPal Privacy Policy: paypal.com/privacy</li>
        </ul>

        <h2>4. IP Address Collection</h2>
        <p>
          IP addresses are collected by VolunteerFlow, Sentry, and Vercel for the following purposes: routing and service delivery, security and fraud prevention, geographic analytics, and error diagnosis. IP addresses are not sold to third parties. Server logs containing IP addresses are retained for 30 days.
        </p>

        <h2>5. Session Replay and Privacy</h2>
        <p>
          Session replays capture your interactions with the platform, including clicks, scrolls, and form submissions. We have enabled PII masking in Sentry (maskAllText: true), which redacts common patterns of sensitive data such as email addresses, phone numbers, and payment information. Replays are used only for debugging purposes and retained for 90 days.
        </p>
        <p>
          To request deletion of your session replay data, contact <a href="mailto:legal@volunteerflow.io" className="legal-link">legal@volunteerflow.io</a>.
        </p>

        <h2>6. Your Choices</h2>
        <ul>
          <li><strong style={{ color: 'rgba(255,255,255,0.75)' }}>Authentication cookies:</strong> Cannot be disabled — they are required for login to function.</li>
          <li><strong style={{ color: 'rgba(255,255,255,0.75)' }}>Analytics:</strong> Use your browser settings to block or limit Vercel Analytics cookies.</li>
          <li><strong style={{ color: 'rgba(255,255,255,0.75)' }}>Vercel Analytics opt-out:</strong> Visit Vercel's opt-out page to disable analytics tracking.</li>
          <li><strong style={{ color: 'rgba(255,255,255,0.75)' }}>Sentry Session Replay opt-out:</strong> Contact <a href="mailto:legal@volunteerflow.io" className="legal-link">legal@volunteerflow.io</a> to opt out.</li>
        </ul>
        <p>
          Most browsers allow you to refuse cookies or alert you when a cookie is being set. You can view and delete cookies from your browser settings. Be aware that disabling authentication cookies will prevent you from staying signed in.
        </p>

        <h2>7. Do Not Track</h2>
        <p>
          We do not currently respond to Do Not Track (DNT) browser signals. You can still use your browser's cookie controls to limit tracking. We may choose to honour DNT signals in the future.
        </p>

        <h2>8. Pixel Tags and Web Beacons</h2>
        <p>
          We may use pixel tags and web beacons (small images embedded in pages) to measure engagement and track conversions. These work similarly to cookies and can be controlled through your browser settings.
        </p>

        <h2>9. Updates to This Policy</h2>
        <p>
          We may update this Cookie and Tracking Policy to reflect changes in our practices or technology. Material changes will be notified via email. Continued use of VolunteerFlow after the effective date of updates constitutes acceptance of the revised policy.
        </p>
        <p>
          For questions about this policy, contact <a href="mailto:legal@volunteerflow.io" className="legal-link">legal@volunteerflow.io</a>.
        </p>
        <p>
          This policy should be read alongside our <a href="/privacy" className="legal-link">Privacy Policy</a>.
        </p>

        <p style={{ marginTop: 40, fontSize: 13, color: 'rgba(255,255,255,0.25)' }}>
          © 2026 VolunteerFlow. All rights reserved.
        </p>
      </div>

      <PublicFooter />
    </div>
  );
}
