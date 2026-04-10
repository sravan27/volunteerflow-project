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
  .privacy-highlight { background: rgba(16,185,129,0.07); border: 1px solid rgba(16,185,129,0.15); border-radius: 12px; padding: 20px 24px; margin-bottom: 32px; }
  .privacy-highlight p { color: rgba(255,255,255,0.7); margin-bottom: 0; }
  .privacy-toc { background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.08); border-radius: 12px; padding: 24px 28px; margin-bottom: 48px; }
  .privacy-toc p { font-size: 12px; font-weight: 700; color: rgba(255,255,255,0.3); text-transform: uppercase; letter-spacing: 0.8px; margin-bottom: 14px; }
  .privacy-toc a { display: block; font-size: 14px; color: rgba(255,255,255,0.45); text-decoration: none; padding: 4px 0; transition: color 0.15s; }
  .privacy-toc a:hover { color: #34d399; }
  .legal-link { color: #34d399; text-decoration: none; }
  .legal-link:hover { text-decoration: underline; }
  .legal-notice { background: rgba(245,158,11,0.07); border: 1px solid rgba(245,158,11,0.2); border-radius: 10px; padding: 16px 20px; margin: 20px 0; }
  .legal-notice p { color: rgba(255,255,255,0.65); margin-bottom: 0; font-size: 14px; }
`;

export default function PrivacyPage() {
  return (
    <div className="legal-page">
      <Head>
        <title>Privacy Policy — VolunteerFlow</title>
        <meta name="description" content="VolunteerFlow Privacy Policy — how we collect, use, and protect your information." />
      </Head>
      <style dangerouslySetInnerHTML={{ __html: pageStyles }} />
      <PublicNav />

      <div className="legal-section">
        <h1>Privacy Policy</h1>
        <p className="updated">Effective Date: April 9, 2026 · Last Updated: April 9, 2026</p>

        <div className="privacy-highlight">
          <p>
            <strong style={{ color: '#34d399' }}>The short version:</strong> We collect only what we need to run VolunteerFlow. We don't sell your data. You can export or delete your data at any time. VolunteerFlow acts as a data processor on behalf of your organization, which is the data controller.
          </p>
        </div>

        <div className="privacy-toc">
          <p>Contents</p>
          <a href="#section-1">1. Introduction</a>
          <a href="#section-2">2. Information We Collect</a>
          <a href="#section-3">3. How We Use Your Information</a>
          <a href="#section-4">4. Multi-Tenant Data Structure</a>
          <a href="#section-5">5. Internal Employee Access</a>
          <a href="#section-6">6. Sharing with Third Parties</a>
          <a href="#section-7">7. Cookies &amp; Tracking</a>
          <a href="#section-8">8. Data Retention</a>
          <a href="#section-9">9. Security</a>
          <a href="#section-10">10. Children's Privacy</a>
          <a href="#section-11">11. Your Privacy Rights</a>
          <a href="#section-12">12. GDPR Compliance</a>
          <a href="#section-13">13. California Rights (CCPA/CPRA)</a>
          <a href="#section-14">14. Other State Privacy Laws</a>
          <a href="#section-15">15. Contact Information</a>
          <a href="#section-16">16. Changes to This Policy</a>
          <a href="#section-17">17. Additional Notices</a>
        </div>

        <hr className="legal-divider" />

        <h2 id="section-1">1. Introduction</h2>
        <p>
          VolunteerFlow is a multi-tenant Software-as-a-Service (SaaS) platform designed to help nonprofits, educational institutions, and other organizations manage volunteer programs, track volunteer hours, schedule events, and coordinate volunteer activities.
        </p>
        <p>
          This Privacy Policy describes how VolunteerFlow ("we," "us," "our," "Company") collects, uses, discloses, and otherwise processes personal information through our platform, website, and services (collectively, the "Services"). This Privacy Policy is intended for:
        </p>
        <ul>
          <li>Organization representatives (owners, administrators, managers, coordinators, and leaders) who manage volunteer programs</li>
          <li>Volunteers who participate in volunteer activities coordinated through the platform</li>
          <li>Internal staff members and employees who use the platform for support, administrative, or operational purposes</li>
        </ul>
        <p>
          As a SaaS platform, VolunteerFlow operates on a multi-tenant architecture. Organizations (nonprofits and other eligible entities) are data controllers responsible for the volunteers in their programs, while VolunteerFlow acts as a data processor. This means that organizations determine what personal information is collected from volunteers, while VolunteerFlow provides the infrastructure and tools to manage that information.
        </p>
        <p>
          Please read this Privacy Policy carefully. By accessing or using VolunteerFlow, you agree to the practices described in this policy. If you do not agree with our privacy practices, please do not use the Services.
        </p>

        <h2 id="section-2">2. Information We Collect</h2>

        <h3>2.1 Volunteer Information</h3>
        <p>When volunteers register for or use the platform, either directly or through their organization's instance, we may collect:</p>
        <ul>
          <li>Name (first and last name), email address, phone number, physical location or address</li>
          <li>Skills and volunteer interests; volunteer hours and activity logs</li>
          <li>Emergency contact information (name, phone number, relationship)</li>
          <li>Profile avatar or photograph; custom tags or categories assigned by the organization</li>
          <li>Volunteer status (active, inactive, suspended, etc.); share tokens for secure portal access</li>
          <li>Application and onboarding records; training completions and certifications; orientation attendance</li>
          <li>Reference check information; waiver signatures and consent records; badge or achievement records</li>
        </ul>

        <h3>2.2 Organization Information</h3>
        <p>When organizations sign up for VolunteerFlow, we collect:</p>
        <ul>
          <li>Organization name, email address, phone number, physical address, website URL, Tax ID or EIN</li>
          <li>Organization logo and branding colors; timezone preference; portal settings and customization preferences</li>
          <li>Checkr API key (for background check integration); billing and subscription information</li>
        </ul>

        <h3>2.3 Staff and Administrator Information</h3>
        <p>For users with staff or administrative roles, we collect: full name, email address, job title and department, user role and permissions level, last login timestamp, login attempt records, user creation date and creator ID.</p>

        <h3>2.4 Event and Activity Information</h3>
        <p>Information related to volunteer events includes: event title, description, location, dates/times, contact information, images and media, volunteer applications and registrations, hours logged, attendance records and check-ins.</p>

        <h3>2.5 Message and Communication Data</h3>
        <p>When using our messaging features, we collect: full message content and attachments, sender and recipient information, message timestamps, read/unread status.</p>

        <h3>2.6 Technical and Session Data</h3>
        <p>We automatically collect: IP address, user agent and browser information, device type and operating system, session timestamps, session duration, pages visited and features used, click and interaction data, referring URL, crash and error logs, performance metrics.</p>

        <h3>2.7 Billing and Payment Information</h3>
        <p>
          For organizations on paid plans, we collect Stripe customer ID, Stripe subscription ID, PayPal subscription ID (if applicable), current subscription plan and tier, billing cycle dates, and invoice records. We do not directly collect credit card numbers, expiration dates, or CVV codes — these are handled exclusively by Stripe and PayPal.
        </p>

        <h3>2.8 File Upload Information</h3>
        <p>When files are uploaded, we collect: file name, file type and MIME type, file size, uploading user, upload timestamp, and storage path.</p>

        <h3>2.9 Cookies and Tracking Technologies</h3>
        <p>We use cookies and similar tracking technologies to enhance your experience. See <a href="#section-7" className="legal-link">Section 7</a> and our <a href="/cookies" className="legal-link">Cookie Policy</a> for detailed information.</p>

        <h2 id="section-3">3. How We Use Your Information</h2>

        <h3>3.1 Providing and Improving Services</h3>
        <p>We use personal information to create and manage user accounts, provide core platform functionality, customize your experience, send transactional emails, diagnose technical issues, and develop and improve our Services.</p>

        <h3>3.2 Communication and Support</h3>
        <p>We use your information to respond to inquiries and support requests, send customer support updates, provide onboarding assistance, send administrative announcements, and facilitate communication between volunteers and organization coordinators.</p>

        <h3>3.3 Security and Fraud Prevention</h3>
        <p>We use personal information to monitor for unauthorized access, prevent fraud and abuse, enforce our Terms of Service, protect the safety of VolunteerFlow and our users, and comply with law enforcement requests and legal obligations.</p>

        <h3>3.4 Background Checks and Volunteer Screening</h3>
        <p>When an organization integrates VolunteerFlow with Checkr, we use volunteer personal information (name, email, phone, address) to facilitate background check candidate creation. Organizations are responsible for obtaining proper consent from volunteers before initiating background checks.</p>

        <h3>3.5 Analytics and Business Intelligence</h3>
        <p>We use aggregated and anonymized usage data to analyze trends, measure platform performance, identify popular features, and prepare internal business reports.</p>

        <h3>3.6 Billing and Account Management</h3>
        <p>We use billing information to process subscription payments and renewals, track subscription status, generate invoices and billing statements, monitor payment failures, and enforce billing terms.</p>

        <h3>3.7 Legal and Compliance</h3>
        <p>We use personal information to comply with applicable laws and regulations, respond to government and law enforcement requests, establish or defend legal claims, and comply with data protection regulations (GDPR, CCPA, etc.).</p>

        <h2 id="section-4">4. Multi-Tenant Data Structure and Data Roles</h2>

        <h3>4.1 Data Controller vs. Data Processor</h3>
        <p>
          VolunteerFlow operates as a multi-tenant platform where each organization has its own isolated instance. Under data protection laws (including GDPR and CCPA): <strong style={{ color: 'rgba(255,255,255,0.8)' }}>Organizations using VolunteerFlow are data controllers</strong> — they determine the purposes and means by which volunteer personal information is collected and processed. <strong style={{ color: 'rgba(255,255,255,0.8)' }}>VolunteerFlow is a data processor</strong> — we process personal information on behalf of organizations, according to their instructions, and only for purposes necessary to provide the Services.
        </p>

        <h3>4.2 Data Isolation and Segregation</h3>
        <p>
          Each organization's data is logically isolated within our multi-tenant architecture. Organization administrators can only access their own organization's volunteer data. Volunteers can only view and manage their profile within their associated organization.
        </p>

        <h3>4.3 Volunteer Data Ownership</h3>
        <p>Volunteers' personal information is managed by the organization that recruited them. The organization determines what information is collected, how it is used, who has access, how long it is retained, and whether information is shared with background check providers. Volunteers should review the privacy policy of their specific organization.</p>

        <h3>4.4 Data Processing Agreements</h3>
        <p>
          Organizations that fall under GDPR, CCPA, or other data protection regulations enter into Data Processing Agreements (DPAs) with VolunteerFlow. See our <a href="/dpa" className="legal-link">Data Processing Agreement</a> for full details.
        </p>

        <h2 id="section-5">5. Internal Employee Access and Support Operations</h2>

        <div className="legal-notice">
          <p><strong style={{ color: 'rgba(255,255,255,0.85)' }}>Important Disclosure:</strong> Authorized VolunteerFlow staff may access your organization's data for support, troubleshooting, onboarding, and compliance purposes. All access is logged, and organizations may request audit logs of staff access to their data.</p>
        </div>

        <h3>5.1 Authorized Access by VolunteerFlow Staff</h3>
        <p>To provide customer support, troubleshoot technical issues, onboard new organizations, and maintain the platform, authorized VolunteerFlow employees may access organization data. Staff roles include: Owner, Super Admin, Admin, Manager, Senior Support, Support Agent, Onboarding Specialist, Billing Specialist, and Read Only. Access is limited to what is necessary for each employee's job responsibilities.</p>

        <h3>5.2 Support and Troubleshooting Access</h3>
        <p>When an organization contacts support, our team may need to view organization settings and configuration, review volunteer data to diagnose issues, check logs and system records, and test functionality to replicate and resolve issues. Support staff do not access personal information for any other purpose.</p>

        <h3>5.3 Support Impersonation Mode</h3>
        <p>VolunteerFlow provides a "support impersonation mode" that allows authorized support staff to view the platform as if they were an organization administrator, for legitimate support and troubleshooting purposes. This feature is strictly limited to authorized personnel. Organizations are notified in their support ticket when support impersonation mode is used.</p>

        <h3>5.4 Comprehensive Audit Logging</h3>
        <p>All access to organization data by VolunteerFlow staff is logged in our audit system. Every staff action generates a record containing: staff member ID and name, organization ID, action category and type, resource type and ID, field-level changes (before and after values), reason for access, IP address, session ID, and precise timestamp. Organizations can request audit logs of staff access to their data.</p>

        <h3>5.5 Data Security During Support Access</h3>
        <p>All access occurs over encrypted HTTPS connections. Sessions are authenticated and session activities are logged. Sensitive data (passwords, payment information) is masked and not displayed. Support access is rate-limited to prevent abuse.</p>

        <h3>5.6 Limitations on Internal Access</h3>
        <p>VolunteerFlow staff do not access personal information for marketing purposes, do not share personal information with unauthorized parties, do not use personal information for research unless anonymized, and are subject to disciplinary action for unauthorized access. See our <a href="/staff/access-policy" className="legal-link">Employee Access &amp; Audit Policy</a> for full details.</p>

        <h2 id="section-6">6. Sharing with Third Parties</h2>
        <p>VolunteerFlow shares personal information with third-party service providers to operate the platform. We only share the minimum information necessary and require third parties to protect that information.</p>

        <h3>6.1 Stripe — Payment Processing</h3>
        <p>We use Stripe to process subscription payments. Data shared: organization name, email, billing address, invoice amounts, subscription details. We do not share volunteer personal information with Stripe.</p>

        <h3>6.2 PayPal — Payment Processing</h3>
        <p>Organizations can optionally use PayPal as an alternative payment method. Data shared: organization name, email, billing address, invoice amounts.</p>

        <h3>6.3 Twilio — SMS Messaging</h3>
        <p>If an organization enables SMS messaging features, we integrate with Twilio. Data shared: volunteer phone numbers, message content, message timestamps. Organizations are responsible for obtaining volunteer consent before sending SMS messages.</p>

        <h3>6.4 Checkr — Background Check Integration</h3>
        <p>When an organization configures VolunteerFlow with Checkr API credentials, we facilitate background check submissions. Data shared: volunteer name, email address, phone number, and physical address. Organizations must obtain explicit written consent from volunteers before submitting background checks.</p>

        <h3>6.5 Supabase — Database and File Storage</h3>
        <p>All data collected through VolunteerFlow is stored in Supabase, a cloud database and authentication platform. Supabase is a data processor and maintains strict data security standards. Data is encrypted in transit and at rest.</p>

        <h3>6.6 Sentry — Error Tracking and Session Replay</h3>
        <p>We use Sentry to monitor application errors, performance issues, and user sessions. Data shared: error logs, stack traces, user session data, IP addresses, user agent information, page URLs, and click events. Sentry captures 10% of normal sessions and 100% of sessions where errors occur. PII masking is enabled, which redacts common patterns of sensitive data.</p>

        <h3>6.7 Vercel — Analytics and Hosting</h3>
        <p>We use Vercel for application hosting, deployment, and analytics. Data shared: page views, user interactions, performance metrics, device type, browser information, referring URL, and general location information. Vercel analytics data is anonymized.</p>

        <h3>6.8 No Selling of Personal Information</h3>
        <p>VolunteerFlow does not sell, rent, or trade personal information for money or other valuable consideration. We do not share personal information with data brokers or marketing networks.</p>

        <h3>6.9 Legal Requirements and Law Enforcement</h3>
        <p>We may disclose personal information without further notice if required by law or legal process, necessary to enforce our Terms of Service, or necessary to protect the safety, rights, or property of VolunteerFlow, our users, or the public.</p>

        <h3>6.10 Business Transfers</h3>
        <p>If VolunteerFlow is involved in a merger, acquisition, or sale of assets, personal information may be transferred as part of that transaction. We will provide notice of such change and any choices you may have.</p>

        <h2 id="section-7">7. Cookies and Tracking Technologies</h2>
        <p>
          For full details on cookies and tracking technologies we use, please see our dedicated <a href="/cookies" className="legal-link">Cookie and Tracking Policy</a>.
        </p>

        <h3>7.1 Authentication Cookies</h3>
        <p>We use JWT authentication cookies (HTTP-only, Secure) to maintain your login session. These cookies are essential for the platform to function and expire 7 days from login.</p>

        <h3>7.2 Analytics Cookies</h3>
        <p>Vercel Analytics and Speed Insights place cookies to track user behavior and measure website performance. These do not include personally identifiable volunteer information.</p>

        <h3>7.3 Error Tracking (Sentry)</h3>
        <p>Sentry may place cookies to enable session replay functionality — capturing 10% of normal sessions and 100% of error sessions. PII masking is enabled (maskAllText: true). Session replays are retained for 90 days.</p>

        <h3>7.4 Managing Cookies</h3>
        <p>You can control cookies through your browser settings. Authentication cookies cannot be disabled without preventing login. To opt out of Vercel Analytics, visit Vercel's opt-out page. To opt out of Sentry session replay, contact <a href="mailto:legal@volunteerflow.io" className="legal-link">legal@volunteerflow.io</a>.</p>

        <h3>7.5 Do Not Track</h3>
        <p>We do not currently respond to Do Not Track (DNT) signals, but you can use cookie controls in your browser to limit tracking.</p>

        <h2 id="section-8">8. Data Retention</h2>

        <h3>8.1 Default Data Retention</h3>
        <p>By default, VolunteerFlow retains personal information for as long as your account is active or as long as needed to provide the Services.</p>

        <h3>8.2 Organization-Configurable Retention</h3>
        <p>Organizations can configure custom data retention policies through their VolunteerFlow settings, including automatic deletion of inactive volunteer records and purging of old audit logs.</p>

        <h3>8.3 Specific Retention Periods</h3>
        <ul>
          <li>Volunteer profiles: Retained while active; deleted upon removal or account closure</li>
          <li>Hours and activity logs: Typically 1–7 years per organization settings</li>
          <li>Staff audit logs: Minimum 1 year for security and compliance</li>
          <li>Session logs and IP addresses: 30 days to 1 year</li>
          <li>Backup data: 30–90 days (disaster recovery)</li>
          <li>Billing records and invoices: Minimum 7 years for tax and accounting</li>
          <li>Authentication cookies: 7 days from login</li>
        </ul>

        <h3>8.4 Deletion of Account Data</h3>
        <p>When an organization closes its account, data is removed from active interfaces and may be retained in backups for up to 90 days before permanent deletion. Billing records may be retained longer for legal purposes.</p>

        <h3>8.5 Right to Request Deletion</h3>
        <p>Volunteers and organization representatives can request deletion of personal information. Deletion is subject to legal retention requirements, ongoing legal disputes, and the organization's data retention policies.</p>

        <h2 id="section-9">9. Security</h2>

        <h3>9.1 Security Measures</h3>
        <ul>
          <li><strong style={{ color: 'rgba(255,255,255,0.75)' }}>Encryption:</strong> HTTPS (TLS/SSL) for all data in transit; passwords hashed with bcrypt; sensitive data encrypted at rest in Supabase</li>
          <li><strong style={{ color: 'rgba(255,255,255,0.75)' }}>Authentication:</strong> HTTP-only Secure cookies; role-based access control (RBAC); MFA available for administrators; IP allowlisting</li>
          <li><strong style={{ color: 'rgba(255,255,255,0.75)' }}>Session Security:</strong> Sessions tied to IP address and user agent; timeout after 7 days of inactivity; all session activity logged</li>
          <li><strong style={{ color: 'rgba(255,255,255,0.75)' }}>Rate Limiting:</strong> Login attempts rate-limited; API endpoints rate-limited; brute force protection</li>
          <li><strong style={{ color: 'rgba(255,255,255,0.75)' }}>Audit Logging:</strong> All access to personal information logged with user ID, action type, resource, timestamp, and IP address</li>
        </ul>

        <h3>9.2 Security Limitations</h3>
        <p>While we implement strong security measures, no system is completely secure. We cannot guarantee absolute protection against sophisticated cyberattacks, insider threats, or compromised credentials.</p>

        <h3>9.3 Data Breach Notification</h3>
        <p>If we become aware of a security breach affecting personal information, we will notify affected users and organizations without unreasonable delay, provide information about the breach and recommended actions, and comply with notification requirements under applicable laws (GDPR, CCPA, state laws).</p>

        <h2 id="section-10">10. Children's Privacy</h2>

        <h3>10.1 No Intentional Collection from Children</h3>
        <p>VolunteerFlow is not designed for children under the age of 13 and we do not intentionally collect personal information from children.</p>

        <h3>10.2 No Age Verification</h3>
        <div className="legal-notice">
          <p><strong style={{ color: 'rgba(255,255,255,0.85)' }}>Important:</strong> VolunteerFlow does not currently implement age verification mechanisms. Organizations are responsible for obtaining appropriate parental or guardian consent before collecting information from volunteers under 13 years old.</p>
        </div>

        <h3>10.3 Teens and Young Adults</h3>
        <p>Volunteers aged 13–17 may use VolunteerFlow if their parent or guardian has consented to their participation and the organization complies with applicable laws protecting minors.</p>

        <h3>10.4 If We Learn a Minor's Information Was Collected</h3>
        <p>If VolunteerFlow becomes aware that a minor under 13 has created an account without proper parental consent, we will notify the parent or guardian, provide ability to access and review the minor's information, and delete the account and personal information upon request.</p>

        <h2 id="section-11">11. Your Privacy Rights</h2>

        <h3>11.1 General Rights</h3>
        <ul>
          <li><strong style={{ color: 'rgba(255,255,255,0.75)' }}>Right to Access:</strong> Request a copy of the personal information we hold about you</li>
          <li><strong style={{ color: 'rgba(255,255,255,0.75)' }}>Right to Correction:</strong> Correct or update inaccurate or incomplete information</li>
          <li><strong style={{ color: 'rgba(255,255,255,0.75)' }}>Right to Deletion:</strong> Request deletion of your personal information (subject to legal retention requirements)</li>
          <li><strong style={{ color: 'rgba(255,255,255,0.75)' }}>Right to Data Portability:</strong> Receive your personal information in a portable, machine-readable format</li>
          <li><strong style={{ color: 'rgba(255,255,255,0.75)' }}>Right to Object:</strong> Object to processing for marketing purposes or automated decision-making</li>
          <li><strong style={{ color: 'rgba(255,255,255,0.75)' }}>Right to Withdraw Consent:</strong> Withdraw consent at any time where processing is based on consent</li>
        </ul>

        <h3>11.2 How to Exercise Your Rights</h3>
        <p>
          To exercise any of these rights, contact us at <a href="mailto:privacy@volunteerflow.com" className="legal-link">privacy@volunteerflow.com</a>. Include your name, organization, and specific request. We will respond within 30 days or as required by law.
        </p>

        <h3>11.3 Right to Lodge a Complaint</h3>
        <p>If you believe your privacy rights have been violated, you have the right to lodge a complaint with your supervisory authority or data protection regulator (EU: your national data protection authority; California: California Attorney General).</p>

        <h2 id="section-12">12. GDPR Compliance (European Union)</h2>

        <h3>12.1 Legal Basis for Processing</h3>
        <p>VolunteerFlow processes personal information based on the following legal bases under GDPR: contract performance (to provide Services), legal obligation (required by law), legitimate interests (fraud prevention, security), and consent where required.</p>

        <h3>12.2 Data Processing Agreements</h3>
        <p>For organizations processing EU personal information, VolunteerFlow provides a Data Processing Agreement (DPA) including sub-processor disclosures, data subject rights mechanisms, and audit rights. See our <a href="/dpa" className="legal-link">Data Processing Agreement</a> or contact <a href="mailto:privacy@volunteerflow.com" className="legal-link">privacy@volunteerflow.com</a>.</p>

        <h3>12.3 Data Subject Rights Under GDPR</h3>
        <p>EU residents have the right to access, rectify, erase, restrict processing, data portability, and object to processing. To exercise these rights, contact your organization administrator or VolunteerFlow support.</p>

        <h3>12.4 International Data Transfers</h3>
        <p>VolunteerFlow is headquartered in the United States. For EU personal information transferred outside the EU, transfers are authorized under Standard Contractual Clauses (SCCs) approved by the European Commission.</p>

        <h3>12.5 Special Categories of Data</h3>
        <p>VolunteerFlow does not intentionally collect special categories of personal data (health data, biometrics, racial origin, etc.) unless an organization explicitly requires it with appropriate legal basis and consent.</p>

        <h2 id="section-13">13. California Privacy Rights (CCPA/CPRA)</h2>

        <h3>13.1 Categories of Personal Information Collected</h3>
        <p>In the past 12 months, VolunteerFlow has collected: identifiers (name, email, phone, IP), personal information (address, emergency contacts), commercial information (billing, subscription), internet activity (pages visited, sessions), geolocation data, professional information (role, hours), education information (training records), and inferences (volunteer history, preferences).</p>

        <h3>13.2 California Consumer Rights</h3>
        <ul>
          <li><strong style={{ color: 'rgba(255,255,255,0.75)' }}>Right to Know:</strong> What personal information we collect, sources, and how we use it</li>
          <li><strong style={{ color: 'rgba(255,255,255,0.75)' }}>Right to Delete:</strong> Request deletion of personal information we have collected</li>
          <li><strong style={{ color: 'rgba(255,255,255,0.75)' }}>Right to Correct:</strong> Correct inaccurate personal information</li>
          <li><strong style={{ color: 'rgba(255,255,255,0.75)' }}>Right to Opt-Out:</strong> Opt out of sale or sharing of personal information (we do not sell or share personal information)</li>
          <li><strong style={{ color: 'rgba(255,255,255,0.75)' }}>Right to Non-Discrimination:</strong> We will not discriminate against you for exercising your privacy rights</li>
        </ul>

        <h3>13.3 Do Not Sell or Share My Personal Information</h3>
        <p>VolunteerFlow does not sell or share personal information for cross-context behavioral advertising or in exchange for money. To submit a request, contact <a href="mailto:privacy@volunteerflow.com" className="legal-link">privacy@volunteerflow.com</a>. We will respond within 45 calendar days.</p>

        <h2 id="section-14">14. Other State Privacy Laws</h2>
        <p>
          In addition to CCPA/CPRA, VolunteerFlow complies with privacy laws in Colorado, Connecticut, Delaware, Illinois (BIPA), New York (SHIELD Act), Utah, Virginia, and other states with similar requirements. If you are a resident of a state with a privacy law, you generally have the right to know what personal information is collected, to access, delete, and correct it, and to opt out of sales or targeted advertising.
        </p>
        <p>To exercise rights under state privacy laws, contact <a href="mailto:privacy@volunteerflow.com" className="legal-link">privacy@volunteerflow.com</a>. We will respond within timeframes specified by your state's law, typically 30–45 days.</p>

        <h2 id="section-15">15. Contact Information</h2>

        <h3>15.1 Privacy Questions and Requests</h3>
        <p>
          If you have questions about this Privacy Policy or want to exercise your privacy rights, contact:<br />
          Email: <a href="mailto:privacy@volunteerflow.com" className="legal-link">privacy@volunteerflow.com</a>
        </p>

        <h3>15.2 Support and Troubleshooting</h3>
        <p>For technical support or account-related issues, visit our <a href="/support" className="legal-link">support portal</a> or contact your organization administrator.</p>

        <h3>15.3 Report a Data Breach</h3>
        <p>If you believe your personal information has been compromised or accessed without authorization, contact <a href="mailto:privacy@volunteerflow.com" className="legal-link">privacy@volunteerflow.com</a> immediately.</p>

        <h2 id="section-16">16. Changes to This Policy</h2>
        <p>
          We may update this Privacy Policy periodically to reflect changes in our practices, technology, or legal requirements. When we make material changes, we will update the "Last Updated" date, notify users by email or through the platform dashboard, and provide a notice period (typically 30 days) before changes take effect. By continuing to use VolunteerFlow after changes become effective, you accept the updated Privacy Policy.
        </p>
        <p>Previous versions of this Privacy Policy are available upon request at <a href="mailto:privacy@volunteerflow.com" className="legal-link">privacy@volunteerflow.com</a>.</p>

        <h2 id="section-17">17. Additional Notices</h2>

        <h3>17.1 Third-Party Links</h3>
        <p>VolunteerFlow may contain links to third-party websites or services. This Privacy Policy applies only to VolunteerFlow. We are not responsible for the privacy practices of third-party providers.</p>

        <h3>17.2 Data Ownership</h3>
        <p>Organizations that use VolunteerFlow own the personal information they provide to the platform. VolunteerFlow does not claim ownership of this data and acts as a data processor on behalf of organizations.</p>

        <h3>17.3 Organizational Responsibility</h3>
        <p>Organizations using VolunteerFlow remain responsible for collecting personal information lawfully, providing their own privacy notices to volunteers, complying with data protection laws, responding to volunteer data requests, and ensuring appropriate consent for background checks.</p>

        <h3>17.4 Governing Law</h3>
        <p>This Privacy Policy is governed by the laws of the State of New York, United States, without regard to conflict of law provisions. Privacy rights under GDPR, CCPA, and other state privacy laws will be applied according to their respective jurisdictions.</p>

        <h3>17.5 Entire Agreement</h3>
        <p>
          This Privacy Policy, together with our <a href="/terms" className="legal-link">Terms of Service</a> and any <a href="/dpa" className="legal-link">Data Processing Agreement</a>, constitutes the entire agreement regarding privacy and data protection. If any provision is found to be unenforceable, the remaining provisions will continue in effect.
        </p>
      </div>

      <PublicFooter />
    </div>
  );
}
