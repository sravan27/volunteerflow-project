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
  .dpa-highlight { background: rgba(16,185,129,0.07); border: 1px solid rgba(16,185,129,0.15); border-radius: 12px; padding: 20px 24px; margin-bottom: 32px; }
  .dpa-highlight p { color: rgba(255,255,255,0.7); margin-bottom: 0; }
  .dpa-table { width: 100%; border-collapse: collapse; margin-bottom: 24px; }
  .dpa-table th { font-size: 12px; font-weight: 700; color: rgba(255,255,255,0.3); text-transform: uppercase; letter-spacing: 0.6px; text-align: left; padding: 8px 12px; border-bottom: 1px solid rgba(255,255,255,0.08); }
  .dpa-table td { font-size: 14px; color: rgba(255,255,255,0.5); padding: 10px 12px; border-bottom: 1px solid rgba(255,255,255,0.05); vertical-align: top; line-height: 1.6; }
  .dpa-table tr:last-child td { border-bottom: none; }
`;

export default function DpaPage() {
  return (
    <div className="legal-page">
      <Head>
        <title>Data Processing Agreement — VolunteerFlow</title>
        <meta name="description" content="VolunteerFlow Data Processing Agreement — GDPR and CCPA data processing terms for organizations." />
      </Head>
      <style dangerouslySetInnerHTML={{ __html: pageStyles }} />
      <PublicNav />

      <div className="legal-section">
        <h1>Data Processing Agreement</h1>
        <p className="updated">Effective Date: April 9, 2026</p>

        <div className="dpa-highlight">
          <p>
            <strong style={{ color: '#34d399' }}>Who this is for:</strong> This Data Processing Agreement (DPA) governs the processing of personal data by VolunteerFlow on behalf of organizations subject to GDPR, CCPA, or similar data protection regulations. It is entered into pursuant to GDPR Article 28.
          </p>
        </div>

        <p>
          This Data Processing Agreement ("DPA") is entered into between the nonprofit organization using VolunteerFlow (the "Controller") and PowerHouseTech LLC, a New York limited liability company doing business as VolunteerFlow (the "Processor"), and is incorporated into and governed by the VolunteerFlow <a href="/terms" className="legal-link">Terms of Service</a>.
        </p>

        <hr className="legal-divider" />

        <h2>1. Definitions</h2>
        <ul>
          <li><strong style={{ color: 'rgba(255,255,255,0.8)' }}>Controller:</strong> The nonprofit organization determining the purposes and means of processing volunteer Personal Data.</li>
          <li><strong style={{ color: 'rgba(255,255,255,0.8)' }}>Processor:</strong> VolunteerFlow, processing Personal Data on behalf of the Controller in accordance with instructions.</li>
          <li><strong style={{ color: 'rgba(255,255,255,0.8)' }}>Data Subject:</strong> Any individual to whom Personal Data relates, including volunteers, staff, and administrative contacts.</li>
          <li><strong style={{ color: 'rgba(255,255,255,0.8)' }}>Personal Data:</strong> Information relating to identified or identifiable individuals, including names, emails, phones, dates of birth, emergency contacts, volunteer hours, background check results, training certifications, waivers, messages, and files.</li>
          <li><strong style={{ color: 'rgba(255,255,255,0.8)' }}>Processing:</strong> Any operation on Personal Data such as collection, recording, organization, storage, adaptation, retrieval, use, disclosure, or erasure.</li>
          <li><strong style={{ color: 'rgba(255,255,255,0.8)' }}>Sub-Processor:</strong> Any entity processing Personal Data on behalf of the Controller under a contract with substantially equivalent data protection obligations.</li>
          <li><strong style={{ color: 'rgba(255,255,255,0.8)' }}>GDPR:</strong> The European Union General Data Protection Regulation (EU 2016/679).</li>
          <li><strong style={{ color: 'rgba(255,255,255,0.8)' }}>CCPA:</strong> The California Consumer Privacy Act (Cal. Civ. Code § 1798.100 et seq.).</li>
        </ul>

        <h2>2. Scope and Purpose</h2>
        <p>
          VolunteerFlow processes Personal Data solely for providing the VolunteerFlow SaaS platform and related services as described in the Terms of Service. VolunteerFlow shall not use Personal Data for any other purpose without prior written consent of Controller.
        </p>
        <p>
          Controller warrants that it has a lawful basis under applicable privacy laws to collect and process the Personal Data, and that all required notices have been provided to Data Subjects. VolunteerFlow shall process Personal Data only in accordance with: (a) documented instructions in the Terms of Service; (b) written organization-specific instructions; and (c) applicable laws.
        </p>

        <h2>3. Types of Personal Data Processed</h2>
        <p>VolunteerFlow processes the following categories of Personal Data on behalf of Controller:</p>
        <ul>
          <li>Volunteer identity information (names, emails, phones, addresses, dates of birth)</li>
          <li>Emergency contact information</li>
          <li>Volunteer activity and hours records</li>
          <li>Applications and submissions</li>
          <li>Training and certification records</li>
          <li>Background check results</li>
          <li>Waiver and consent records</li>
          <li>Communication records (messages, SMS)</li>
          <li>File uploads and attachments</li>
        </ul>
        <p>
          Data Subjects include: volunteers, organization staff and administrators, and administrative contacts.
        </p>

        <h2>4. Sub-Processors</h2>
        <p>
          Controller consents to the following sub-processors. Each is bound by a written agreement imposing substantially equivalent data protection obligations. VolunteerFlow shall provide Controller with at least 30 days' prior written notice before engaging any new sub-processor.
        </p>
        <table className="dpa-table">
          <thead>
            <tr>
              <th>Sub-Processor</th>
              <th>Purpose</th>
            </tr>
          </thead>
          <tbody>
            <tr><td>Supabase</td><td>Cloud database hosting, storage, and API services</td></tr>
            <tr><td>Stripe</td><td>Payment processing and billing management</td></tr>
            <tr><td>PayPal</td><td>Payment processing and billing management</td></tr>
            <tr><td>Twilio</td><td>SMS messaging and telephone communications</td></tr>
            <tr><td>Checkr</td><td>Background check processing and verification</td></tr>
            <tr><td>Sentry</td><td>Error tracking, performance monitoring, and session replay</td></tr>
            <tr><td>Vercel</td><td>Application hosting, deployment, and analytics</td></tr>
          </tbody>
        </table>

        <h2>5. Controller Obligations</h2>
        <p>Controller is responsible for:</p>
        <ul>
          <li>Ensuring a lawful basis under GDPR, CCPA, and applicable laws for collecting and processing Personal Data</li>
          <li>Providing required notices to Data Subjects regarding collection, processing, and sharing of Personal Data, including notice of VolunteerFlow's role as Processor</li>
          <li>Obtaining all necessary consents from Data Subjects and maintaining documentation</li>
          <li>Compliance with all statutory notice requirements</li>
        </ul>

        <h2>6. Processor Obligations</h2>
        <p>VolunteerFlow shall:</p>
        <ul>
          <li>Ensure all persons authorized to access Personal Data are subject to binding confidentiality obligations</li>
          <li>Process Personal Data only in accordance with documented instructions of Controller</li>
          <li>Upon receipt of Data Subject rights requests, promptly notify Controller and provide reasonable assistance</li>
          <li>Not use Personal Data for any purpose other than providing the Services</li>
          <li>Manage sub-processors in accordance with this DPA</li>
        </ul>

        <h2>7. Security Measures</h2>
        <p>VolunteerFlow implements appropriate technical and organizational security measures to protect Personal Data, including:</p>
        <ul>
          <li>bcrypt password hashing; httpOnly JWT cookies</li>
          <li>IP allowlisting; rate limiting; multi-factor authentication availability</li>
          <li>HTTPS transport encryption; database encryption at rest</li>
          <li>Comprehensive access logging and audit trails</li>
          <li>Supabase enterprise-grade security including compliance certifications and penetration testing</li>
        </ul>
        <p>
          VolunteerFlow maintains incident response procedures and shall notify Controller promptly of any known or suspected security incidents affecting Personal Data.
        </p>

        <h2>8. VolunteerFlow Staff Access</h2>
        <p>
          Controller acknowledges and consents to VolunteerFlow support staff accessing organization data for technical support and issue resolution. All staff access is logged and monitored. Staff with data access are subject to binding confidentiality agreements. Support impersonation may be used to diagnose and resolve technical issues, with all activity logged with supporting ticket information.
        </p>
        <p>
          Controller may request an audit log report showing all staff access to Controller's data. VolunteerFlow shall provide such audit logs within 30 business days.
        </p>

        <h2>9. Data Breach Notification</h2>
        <p>
          VolunteerFlow shall notify Controller without undue delay and no later than <strong style={{ color: 'rgba(255,255,255,0.8)' }}>72 hours</strong> after discovering a Personal Data breach affecting Controller's data. Notification shall include: description of the breach and affected data, likely consequences, measures taken or proposed, and contact information for the responsible official.
        </p>
        <p>
          VolunteerFlow shall provide information necessary for Controller to determine whether Data Subject or regulatory authority notification is required.
        </p>

        <h2>10. Data Retention and Deletion</h2>
        <p>
          VolunteerFlow shall retain Personal Data for the duration of the service agreement and any legally required retention period thereafter, unless Controller directs otherwise in writing.
        </p>
        <p>Upon termination or expiration of the service agreement, VolunteerFlow shall, at Controller's election:</p>
        <ul>
          <li>Within 30 days: provide access to export all Personal Data in a standard portable format; or</li>
          <li>Within 90 days: permanently delete all Personal Data from active systems using secure deletion methods</li>
        </ul>
        <p>
          Personal Data shall be deleted from backup systems within 180 calendar days of termination. Upon completion, VolunteerFlow shall provide written certification of deletion.
        </p>

        <h2>11. Data Subject Rights Assistance</h2>
        <p>
          Upon receipt of Data Subject access, deletion, portability, or correction requests, VolunteerFlow shall promptly notify Controller and provide reasonable assistance to enable Controller to fulfill the request within applicable legal timeframes (typically 30 days under GDPR). Assistance is provided at no additional charge except for requests requiring substantial development costs.
        </p>

        <h2>12. International Data Transfers</h2>
        <p>
          Controller acknowledges that VolunteerFlow uses Supabase as its primary hosting provider. Personal Data may be stored on servers located in the United States. For controllers subject to GDPR, VolunteerFlow relies on Standard Contractual Clauses (SCCs) for international data transfers. VolunteerFlow shall execute Data Processing Addenda incorporating SCCs as necessary.
        </p>

        <h2>13. GDPR Article 28 Compliance</h2>
        <p>
          This DPA is entered into pursuant to GDPR Article 28 and incorporates the mandatory clauses required by that Article. To the extent the Services involve processing of Personal Data of individuals located in the European Union, VolunteerFlow acts as a Processor under GDPR Article 28, and this DPA shall govern that processing relationship.
        </p>

        <h2>14. CCPA and Service Provider Compliance</h2>
        <p>
          To the extent the Services involve processing of Personal Data of California residents, VolunteerFlow is a Service Provider under CCPA Section 1798.100(d). As a Service Provider, VolunteerFlow shall not retain, use, or disclose Personal Data except as necessary to perform the Services; shall not sell Personal Data; and shall not combine Personal Data received from Controller with Personal Data from other sources.
        </p>

        <h2>15. Audit Rights</h2>
        <p>
          Controller may request audit information regarding VolunteerFlow's compliance with data protection obligations. VolunteerFlow shall provide audit information within 30 business days of request. VolunteerFlow may satisfy audit requests by providing a current, comprehensive third-party audit report (such as SOC 2 Type II) conducted by an independent auditor.
        </p>

        <h2>16. Term and Termination</h2>
        <p>
          This DPA is effective as of the date it is accepted by Controller and shall remain in effect for the duration of the service agreement. Upon termination, VolunteerFlow shall cease processing Personal Data and shall return or delete all Personal Data as directed by Controller in accordance with Section 10.
        </p>

        <h2>17. Governing Law</h2>
        <p>
          This DPA shall be governed by and construed in accordance with the laws of the State of New York, without regard to its conflict of law provisions.
        </p>

        <h2>18. Contact</h2>
        <p>
          For questions regarding this DPA, data protection practices, or privacy concerns, contact:<br />
          Email: <a href="mailto:legal@volunteerflow.us" className="legal-link">legal@volunteerflow.us</a>
        </p>
        <p>
          This DPA should be read together with our <a href="/privacy" className="legal-link">Privacy Policy</a> and <a href="/terms" className="legal-link">Terms of Service</a>.
        </p>

        <p style={{ marginTop: 40, fontSize: 13, color: 'rgba(255,255,255,0.25)' }}>
          Effective as of April 9, 2026.
        </p>
      </div>

      <PublicFooter />
    </div>
  );
}
