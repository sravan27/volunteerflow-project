import Head from 'next/head';
import PublicNav from '@/components/PublicNav';
import PublicFooter from '@/components/PublicFooter';

const pageStyles = `
  .legal-page { background: #0a0f1e; min-height: 100vh; font-family: var(--font-dm-sans), sans-serif; color: white; }
  .legal-section { max-width: 760px; margin: 0 auto; padding: 100px 24px 80px; }
  .legal-section h1 { font-family: var(--font-playfair), serif; font-size: clamp(32px, 4vw, 48px); font-weight: 700; margin-bottom: 12px; }
  .legal-section .updated { font-size: 14px; color: rgba(255,255,255,0.35); margin-bottom: 48px; }
  .legal-section h2 { font-size: 18px; font-weight: 700; color: white; margin: 40px 0 12px; }
  .legal-section p { font-size: 15px; color: rgba(255,255,255,0.55); line-height: 1.8; margin-bottom: 16px; }
  .legal-section ul { padding-left: 20px; margin-bottom: 16px; }
  .legal-section ul li { font-size: 15px; color: rgba(255,255,255,0.55); line-height: 1.8; margin-bottom: 6px; }
  .legal-divider { border: none; border-top: 1px solid rgba(255,255,255,0.07); margin: 8px 0; }
  .legal-caps { font-size: 14px; color: rgba(255,255,255,0.55); line-height: 1.8; margin-bottom: 16px; text-transform: uppercase; letter-spacing: 0.2px; }
  .legal-notice { background: rgba(245,158,11,0.07); border: 1px solid rgba(245,158,11,0.2); border-radius: 10px; padding: 16px 20px; margin: 20px 0; }
  .legal-notice p { color: rgba(255,255,255,0.65); margin-bottom: 0; font-size: 14px; }
  .legal-link { color: #34d399; text-decoration: none; }
  .legal-link:hover { text-decoration: underline; }
`;

export default function TermsPage() {
  return (
    <div className="legal-page">
      <Head>
        <title>Terms of Service — VolunteerFlow</title>
        <meta name="description" content="VolunteerFlow Terms of Service — the rules and guidelines for using our platform." />
      </Head>
      <style dangerouslySetInnerHTML={{ __html: pageStyles }} />
      <PublicNav />

      <div className="legal-section">
        <h1>Terms of Service</h1>
        <p className="updated">Effective Date: April 2026 · Last Updated: April 2026 · Version 1.0</p>

        <p>
          These Terms of Service ("Terms") govern your access to and use of the VolunteerFlow platform and services (the "Service"), operated by PowerHouseTech LLC, a New York limited liability company doing business as VolunteerFlow ("VolunteerFlow," "we," "us," or "our"). By creating an account, uploading data, or performing any action on the platform, you affirmatively accept these Terms. All users must acknowledge these Terms through a mandatory checkbox at account creation.
        </p>

        <hr className="legal-divider" />

        <h2>1. Acceptance of Terms</h2>
        <p>
          By accessing and using VolunteerFlow, you agree to be bound by these Terms of Service. If you do not agree to these Terms, you may not use the Service. These Terms are effective as of the date indicated above. If you are using the Service on behalf of a nonprofit organization, you represent that you have the authority to bind that organization to these Terms.
        </p>

        <h2>2. Description of Service</h2>
        <p>
          VolunteerFlow is a cloud-based software-as-a-service (SaaS) platform designed to enable nonprofit organizations to manage their volunteer operations. The Service includes volunteer directory management, event scheduling, hours tracking, volunteer messaging, training management, waiver collection, background check integration, QR check-in, analytics, and administrative dashboards. Features available to you depend on your subscription plan.
        </p>

        <h2>3. Account Registration and Requirements</h2>
        <p>
          To use VolunteerFlow, your organization must create an account and provide accurate information. You are responsible for maintaining accuracy throughout your use. Email verification is required for all admin accounts. Your organization may maintain one primary account with multiple user roles as permitted by your subscription tier. You are solely responsible for password confidentiality and must immediately notify VolunteerFlow of any unauthorized access.
        </p>

        <h2>4. User Roles and Responsibilities</h2>
        <ul>
          <li><strong style={{ color: 'rgba(255,255,255,0.8)' }}>Organization Owner:</strong> The account creator with ultimate responsibility and authority over all account data, user roles, volunteers, and billing.</li>
          <li><strong style={{ color: 'rgba(255,255,255,0.8)' }}>Organization Administrators:</strong> Full access to organizational settings, user management, and all volunteer data, responsible for access control and data integrity.</li>
          <li><strong style={{ color: 'rgba(255,255,255,0.8)' }}>Managers:</strong> Access to volunteer directories, events, hours tracking, and reporting.</li>
          <li><strong style={{ color: 'rgba(255,255,255,0.8)' }}>Coordinators:</strong> Limited access focused on event coordination.</li>
          <li><strong style={{ color: 'rgba(255,255,255,0.8)' }}>Leaders:</strong> Read-only or limited access for event management and check-in.</li>
          <li><strong style={{ color: 'rgba(255,255,255,0.8)' }}>Volunteers:</strong> Self-service capabilities for profile updates and event tracking.</li>
        </ul>

        <h2>5. Multi-Tenant Architecture and Data Isolation</h2>
        <p>
          VolunteerFlow operates as a multi-tenant platform. Each organization is logically isolated through unique organization identifiers (org_id) enforced at the database and application layers. Your organization's data, volunteers, events, and communications are segregated from all other organizations. Cross-organization data access is strictly prohibited.
        </p>
        <p>
          You are solely responsible for managing user access and preventing unauthorized access. VolunteerFlow is not responsible for data breaches from misconfiguration, weak passwords, or insider threats within your control.
        </p>

        <h2>6. Subscription Plans and Billing</h2>
        <ul>
          <li><strong style={{ color: 'rgba(255,255,255,0.8)' }}>Discover Plan:</strong> Free tier with basic features, maximum 5 admin users, 2 active events.</li>
          <li><strong style={{ color: 'rgba(255,255,255,0.8)' }}>Grow Plan:</strong> Paid monthly or annually with advanced reporting, API access, messaging, maximum 15 admin users, 25 active events.</li>
          <li><strong style={{ color: 'rgba(255,255,255,0.8)' }}>Enterprise Plan:</strong> Custom pricing with unlimited users and events, SSO/SAML, AI features, dedicated support.</li>
        </ul>
        <p>
          Billing is handled by Stripe and PayPal. Your subscription automatically renews each billing cycle unless cancelled through your account settings or written request to <a href="mailto:support@volunteerflow.us" className="legal-link">support@volunteerflow.us</a>. You are responsible for all tax obligations. For full billing and refund details, see our <a href="/billing-policy" className="legal-link">Billing &amp; Refund Policy</a>.
        </p>

        <h2>7. Internal Employee Access and Support Impersonation</h2>
        <div className="legal-notice">
          <p><strong style={{ color: 'rgba(255,255,255,0.85)' }}>Critical Notice:</strong> By agreeing to these Terms, you explicitly consent to authorized VolunteerFlow staff accessing your organization's account under controlled conditions for legitimate support purposes.</p>
        </div>
        <p>
          Permitted purposes include: technical support and troubleshooting, onboarding assistance, investigation of system errors, billing dispute resolution, security incident response, and compliance audits. Staff may utilize "support impersonation mode," a specially-flagged access logged as distinct from normal user activity, visible in your account activity logs.
        </p>
        <p>
          All employee access is logged with timestamps, purpose codes, accessed data, and staff identification. These logs are available to administrators upon request. All VolunteerFlow staff are bound by confidentiality agreements. See our <a href="/staff/access-policy" className="legal-link">Employee Access &amp; Audit Policy</a> for full details.
        </p>

        <h2>8. Volunteer Data and Privacy</h2>
        <p>
          Your organization owns all volunteer data uploaded to VolunteerFlow, including contact information, personal details, hours, skills, background checks, communications, and training records. VolunteerFlow does not own the volunteer relationship.
        </p>
        <p>
          You are solely responsible for collecting proper legal consent before uploading volunteer personal information. You must have a lawful basis for processing volunteer data and are responsible for ensuring compliance with GDPR, CCPA, COPPA, FERPA, HIPAA, and all applicable privacy laws. VolunteerFlow acts as a data processor and provides Data Processing Agreements upon request. See our <a href="/dpa" className="legal-link">Data Processing Agreement</a>.
        </p>
        <p>
          VolunteerFlow does not implement age verification. You are responsible for ensuring volunteers meet age requirements and obtaining parental consent for minors.
        </p>

        <h2>9. Acceptable Use Policy</h2>
        <p>
          Your organization must comply with the <a href="/acceptable-use" className="legal-link">VolunteerFlow Acceptable Use Policy (AUP)</a>. You are prohibited from: using the platform outside of legitimate nonprofit volunteer management, uploading malware or harmful code, unauthorized access to accounts or data, harassment or threatening communications, discrimination or hate speech, spam, illegal activity, intellectual property infringement, unauthorized data collection, and interference with Service operations. Violation may result in account suspension or termination.
        </p>

        <h2>10. Background Checks and FCRA Compliance</h2>
        <p>
          VolunteerFlow integrates background check services from Checkr. Checkr is the processor and governed by its own terms. VolunteerFlow is not responsible for Checkr's conduct, result accuracy, or data handling.
        </p>
        <p>
          Background checks are regulated by the Fair Credit Reporting Act (FCRA). Your organization is solely responsible for FCRA compliance, including providing clear disclosure to volunteers, obtaining written authorization before ordering checks, providing adverse action notices if results deny volunteer opportunities, and allowing volunteers to dispute results. VolunteerFlow provides a tool only — consult legal counsel regarding proper use of background check information.
        </p>

        <h2>11. Intellectual Property Rights</h2>
        <p>
          VolunteerFlow owns all intellectual property in the Service, including software, design, code, algorithms, reports, dashboards, and features. No rights are granted except a limited, non-exclusive, non-transferable license for your nonprofit's internal volunteer management. You may not copy, modify, reproduce, distribute, or reverse-engineer the platform.
        </p>
        <p>
          Your organization retains ownership of volunteer data and content you upload. You grant VolunteerFlow a limited license to store, display, and process your content solely to provide the Service.
        </p>

        <h2>12. Data Security and Backup</h2>
        <p>
          VolunteerFlow implements industry-standard security including encryption in transit (TLS/SSL), encryption at rest, role-based access controls, audit logging, and regular security assessments. Data is hosted on Supabase cloud infrastructure with redundancy and monitoring.
        </p>
        <p>
          No security is 100% secure; VolunteerFlow makes no guarantee that data will never be breached. You should independently maintain backups of critical volunteer data. VolunteerFlow is not liable for data loss from backup failures. In the event of a confirmed data breach, VolunteerFlow will notify organizational administrators without unreasonable delay.
        </p>

        <h2>13. Third-Party Integrations and Services</h2>
        <p>
          VolunteerFlow integrates with third-party services: Stripe and PayPal (payment processing), Twilio (SMS), Checkr (background checks), Sentry (error tracking), Vercel (infrastructure), Socket.IO (communications). Each is governed by its own terms of service and privacy policy. VolunteerFlow is not liable for third-party performance, availability, security, or conduct.
        </p>

        <h2>14. Service Availability and Downtime</h2>
        <p>
          VolunteerFlow does not guarantee any specific uptime or availability level. The Service may be unavailable for maintenance, updates, repairs, or technical issues. VolunteerFlow is not liable for downtime caused by force majeure events (natural disasters, war, terrorism, pandemics, acts of government) or for any damages, lost revenue, business interruption, or consequential damages from downtime.
        </p>

        <h2>15. Termination of Service</h2>
        <p>
          Your organization may cancel your subscription at any time by submitting a cancellation request through your account settings or in writing to <a href="mailto:support@volunteerflow.us" className="legal-link">support@volunteerflow.us</a>. Cancellation is effective at the end of your current billing cycle with no refunds for the current period.
        </p>
        <p>
          VolunteerFlow may terminate or suspend your account if: (1) you breach these Terms; (2) you are involved in illegal activity; (3) you violate the Acceptable Use Policy; (4) you engage in harassment or abuse; (5) your account is dormant for 12+ months; (6) you fail to pay subscription fees; or (7) VolunteerFlow discontinues the Service.
        </p>
        <p>
          Upon termination, you have 30 days to export your organizational data. After 90 days, VolunteerFlow may permanently delete all account data.
        </p>

        <h2>16. Limitation of Liability</h2>
        <p className="legal-caps">
          Maximum Liability: VolunteerFlow's total liability for all claims arising from these Terms or the Service shall not exceed the fees you paid in the three months immediately preceding the claim. For Discover (free) plan organizations, liability is limited to $0.
        </p>
        <p className="legal-caps">
          In no event shall VolunteerFlow be liable for any indirect, incidental, consequential, special, or punitive damages, including lost profits, lost revenue, lost data, or reputational harm. VolunteerFlow is not liable for: any data you upload; damage or loss of your data; disputes between your organization and volunteers; privacy law violations by you; third-party service failures; or downtime or unavailability.
        </p>

        <h2>17. Indemnification</h2>
        <p>
          Your organization agrees to defend, indemnify, and hold harmless VolunteerFlow and its officers, employees, and agents from all claims, damages, losses, costs, and expenses (including attorney fees) arising from: (1) data your organization uploads to VolunteerFlow; (2) your organization's use of volunteer data; (3) your organization's collection and processing of background check information; (4) FCRA compliance violations; (5) disputes between your organization and volunteers; (6) your use of the Service in violation of these Terms; or (7) your violation of applicable law.
        </p>

        <h2>18. Disclaimers</h2>
        <p className="legal-caps">
          As-Is Service: VolunteerFlow is provided "as-is" and "as available" without any express or implied warranty. VolunteerFlow disclaims all warranties including implied warranties of merchantability, fitness for a particular purpose, and non-infringement.
        </p>
        <p>
          VolunteerFlow is a software tool only and does not provide legal advice, human resources advice, employment advice, or compliance guidance. Your organization is responsible for seeking legal counsel for GDPR, CCPA, FCRA, employment law, and volunteer law compliance. VolunteerFlow does not guarantee the accuracy of volunteer data, background check results, or hours records.
        </p>

        <h2>19. GDPR and International Data Protection</h2>
        <p>
          VolunteerFlow is based in the United States. If your organization or volunteers are in the EU, Canada, Australia, or other jurisdictions with data protection laws, you acknowledge that use may involve cross-border data transfer. For organizations subject to GDPR, VolunteerFlow acts as a data processor and a Data Processing Agreement (DPA) compliant with GDPR is available upon request. See our <a href="/dpa" className="legal-link">Data Processing Agreement</a> or contact <a href="mailto:support@volunteerflow.us" className="legal-link">support@volunteerflow.us</a>.
        </p>

        <h2>20. Governing Law and Dispute Resolution</h2>
        <p>
          These Terms are governed by the laws of the State of New York, United States, without regard to conflicts of law principles. Before initiating formal dispute resolution, the parties agree to attempt to resolve disputes informally through good-faith negotiation for at least 30 days.
        </p>
        <p>
          If informal resolution fails, any dispute shall be settled by final and binding arbitration administered by the American Arbitration Association (AAA) under its Commercial Arbitration Rules in New York County, New York. The arbitrator's decision is final and binding.
        </p>
        <p className="legal-caps">
          Both parties agree that disputes shall be resolved on an individual basis only. Class actions, class arbitrations, and representative actions are not permitted.
        </p>

        <h2>21. Changes to These Terms</h2>
        <p>
          VolunteerFlow reserves the right to modify these Terms at any time. Material changes will be communicated to organizational administrators at least 30 days in advance. Your continued use of the Service after the notice period constitutes acceptance of the modified Terms. If you do not accept material changes, you may terminate your account by cancelling your subscription.
        </p>

        <h2>22. Contact</h2>
        <p>
          For questions or inquiries regarding these Terms of Service, contact VolunteerFlow at:<br />
          Email: <a href="mailto:support@volunteerflow.us" className="legal-link">support@volunteerflow.us</a><br />
          Website: <a href="https://www.volunteerflow.us" className="legal-link">www.volunteerflow.us</a>
        </p>

        <hr className="legal-divider" />

        <h2>Acknowledgment</h2>
        <p>By creating an account and using VolunteerFlow, you acknowledge that:</p>
        <ul>
          <li>You have read and understand these Terms of Service</li>
          <li>You agree to be bound by these Terms</li>
          <li>You have authority to enter into these Terms on behalf of your nonprofit organization</li>
          <li>You understand the multi-tenant architecture and data isolation</li>
          <li>You acknowledge that VolunteerFlow staff may access your account for support</li>
          <li>You are responsible for all data uploaded to VolunteerFlow</li>
          <li>You understand that VolunteerFlow is a tool, not a legal or compliance advisor</li>
          <li>You accept all liability limitations and disclaimers in these Terms</li>
        </ul>

        <p style={{ marginTop: 40, fontSize: 13, color: 'rgba(255,255,255,0.25)' }}>
          End of Terms of Service. Last Updated: April 2026. Version 1.0
        </p>
      </div>

      <PublicFooter />
    </div>
  );
}
