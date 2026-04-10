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
  .legal-link { color: #34d399; text-decoration: none; }
  .legal-link:hover { text-decoration: underline; }
  .legal-warning { background: rgba(239,68,68,0.07); border: 1px solid rgba(239,68,68,0.2); border-radius: 10px; padding: 16px 20px; margin: 20px 0; }
  .legal-warning p { color: rgba(255,255,255,0.65); margin-bottom: 0; font-size: 14px; }
`;

export default function AcceptableUsePage() {
  return (
    <div className="legal-page">
      <Head>
        <title>Acceptable Use Policy — VolunteerFlow</title>
        <meta name="description" content="VolunteerFlow Acceptable Use Policy — standards of conduct for all platform users." />
      </Head>
      <style dangerouslySetInnerHTML={{ __html: pageStyles }} />
      <PublicNav />

      <div className="legal-section">
        <h1>Acceptable Use Policy</h1>
        <p className="updated">Effective Date: April 2026</p>

        <p>
          This Acceptable Use Policy ("AUP") establishes the standards of conduct and guidelines for all users of the VolunteerFlow platform ("Platform"). The Platform is a SaaS solution designed for nonprofit organizations to manage volunteers, track volunteer hours, coordinate events, deliver training, manage waivers, and facilitate communication.
        </p>
        <p>This AUP applies to:</p>
        <ul>
          <li>Nonprofit organizations that use the Platform ("Organizations")</li>
          <li>Organization staff and administrators ("Organization Users")</li>
          <li>Volunteers registered within the Platform ("Volunteers")</li>
        </ul>
        <p>
          By accessing and using the Platform, all parties acknowledge and agree to comply with the terms set forth in this AUP.
        </p>

        <hr className="legal-divider" />

        <h2>1. Purpose and Scope</h2>
        <p>
          This AUP is incorporated into and made part of VolunteerFlow's <a href="/terms" className="legal-link">Terms of Service</a>. Violations of this AUP are violations of the Terms of Service and may result in account suspension or termination.
        </p>

        <h2>2. Permitted Uses</h2>
        <p>Organizations may use the Platform for the following lawful and legitimate nonprofit purposes:</p>
        <ul>
          <li>Managing a directory of volunteers and volunteer profiles</li>
          <li>Coordinating and scheduling volunteer events and activities</li>
          <li>Tracking volunteer hours, service time, and event attendance</li>
          <li>Delivering volunteer training, educational materials, and certifications</li>
          <li>Managing waiver documents and liability forms</li>
          <li>Communicating with volunteers via SMS and email</li>
          <li>Conducting background checks through the Checkr integration</li>
        </ul>

        <h2>3. Prohibited Conduct — Organizations</h2>
        <div className="legal-warning">
          <p>Violations of any prohibition below may result in immediate account suspension or termination without refund.</p>
        </div>
        <p>Organizations shall not use the Platform to:</p>
        <ul>
          <li>Conduct illegal activity of any kind or violate any applicable laws or regulations</li>
          <li>Upload false, misleading, or defamatory information about volunteers or other organizations</li>
          <li>Discriminate against volunteers on the basis of race, religion, gender, national origin, disability, age, or other protected characteristics</li>
          <li>Misuse volunteer data for purposes other than legitimate volunteer management</li>
          <li>Conduct unauthorized background checks or use Checkr without proper FCRA compliance</li>
          <li>Operate multiple organizations under a single account to circumvent subscription limits</li>
          <li>Attempt unauthorized access to other organizations' data, system infrastructure, or administrative features</li>
          <li>Circumvent subscription plan limits through technical manipulation</li>
          <li>Send unsolicited commercial communications (spam) to volunteers</li>
          <li>Store illegal content, including child sexual abuse material (CSAM) — violations result in immediate termination and law enforcement referral</li>
          <li>Use the API or export features to scrape data for non-operational purposes</li>
        </ul>

        <h2>4. Prohibited Conduct — Volunteers</h2>
        <p>Volunteers may not:</p>
        <ul>
          <li>Create false identities or misrepresent their identity or qualifications</li>
          <li>Harass, threaten, or abuse other users on the platform</li>
          <li>Attempt unauthorized access to system infrastructure or other users' accounts</li>
          <li>Upload malicious files, viruses, or harmful code</li>
        </ul>

        <h2>5. Volunteer Communication Standards</h2>
        <p>All SMS and email communications sent through VolunteerFlow must comply with the Telephone Consumer Protection Act (TCPA) and CAN-SPAM Act. Organizations must:</p>
        <ul>
          <li>Obtain written consent from volunteers before sending SMS messages</li>
          <li>Provide clear opt-out mechanisms in every message</li>
          <li>Respect volunteer communication preferences</li>
          <li>Not send messages that constitute spam or unsolicited commercial communications</li>
        </ul>

        <h2>6. Background Check Requirements</h2>
        <p>
          The Checkr integration may only be used for lawful volunteer screening purposes under the Fair Credit Reporting Act (FCRA). Organizations must comply with all FCRA requirements, including providing required disclosures to volunteers, obtaining written authorization, and following adverse action procedures. VolunteerFlow is not responsible for organizations' FCRA compliance.
        </p>

        <h2>7. AI Feature Usage</h2>
        <p>
          Enterprise AI features available within VolunteerFlow may only be used as advisory tools. AI-generated outputs must not be used as the sole basis for making final employment or volunteer management decisions without appropriate human review.
        </p>

        <h2>8. Data Accuracy</h2>
        <p>
          Organizations must maintain accurate and up-to-date volunteer records. Organizations must promptly update or delete volunteer information upon request from the volunteer. Storing materially inaccurate information that could harm volunteers is prohibited.
        </p>

        <h2>9. Content Standards</h2>
        <p>All content uploaded to VolunteerFlow must not:</p>
        <ul>
          <li>Contain malware, viruses, or harmful code of any kind</li>
          <li>Violate intellectual property rights (copyrights, trademarks, patents)</li>
          <li>Be illegal under any applicable jurisdiction</li>
          <li>Constitute child sexual abuse material (CSAM) — violations result in immediate termination and referral to law enforcement</li>
        </ul>

        <h2>10. Enforcement</h2>
        <p>VolunteerFlow reserves the right to:</p>
        <ul>
          <li>Issue warnings for minor or first-time violations</li>
          <li>Suspend accounts pending investigation of potential violations</li>
          <li>Permanently terminate accounts for serious or repeated violations</li>
          <li>Pursue legal remedies for violations that cause harm</li>
        </ul>
        <p>
          No refunds will be issued for accounts terminated due to AUP violations. Organizations may appeal enforcement actions within 30 days of notification by contacting <a href="mailto:legal@volunteerflow.us" className="legal-link">legal@volunteerflow.us</a>.
        </p>

        <h2>11. Reporting Violations</h2>
        <p>
          To report a suspected violation of this AUP, contact <a href="mailto:legal@volunteerflow.us" className="legal-link">legal@volunteerflow.us</a> with specific details including: the nature of the violation, the organization or user involved (if known), and any supporting evidence. VolunteerFlow treats all reports confidentially and investigates all credible reports.
        </p>

        <h2>12. Governing Law</h2>
        <p>
          This AUP is governed by the laws of the State of New York. Disputes subject to exclusive jurisdiction of New York County courts, consistent with VolunteerFlow's <a href="/terms" className="legal-link">Terms of Service</a>.
        </p>

        <p style={{ marginTop: 40, fontSize: 13, color: 'rgba(255,255,255,0.25)' }}>
          © 2026 VolunteerFlow. All rights reserved.
        </p>
      </div>

      <PublicFooter />
    </div>
  );
}
