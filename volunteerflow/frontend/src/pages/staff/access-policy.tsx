import Head from 'next/head';
import { StaffLayout } from '@/components/staff/StaffLayout';
import { PermissionGate } from '@/components/staff/PermissionGate';

const pageStyles = `
  .ap-page { max-width: 820px; margin: 0 auto; padding: 40px 24px 80px; }
  .ap-header { margin-bottom: 40px; }
  .ap-title { font-size: 28px; font-weight: 700; color: #111827; margin-bottom: 8px; }
  .ap-subtitle { font-size: 14px; color: #6b7280; }
  .ap-effective { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 600; color: #059669; background: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 6px; padding: 4px 10px; margin-top: 12px; }
  .ap-section { margin-bottom: 36px; }
  .ap-section h2 { font-size: 16px; font-weight: 700; color: #111827; margin-bottom: 12px; padding-bottom: 8px; border-bottom: 1px solid #f3f4f6; }
  .ap-section h3 { font-size: 14px; font-weight: 600; color: #374151; margin: 20px 0 8px; }
  .ap-section p { font-size: 14px; color: #4b5563; line-height: 1.75; margin-bottom: 12px; }
  .ap-section ul { padding-left: 20px; margin-bottom: 12px; }
  .ap-section ul li { font-size: 14px; color: #4b5563; line-height: 1.75; margin-bottom: 4px; }
  .ap-roles-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 12px; margin: 16px 0; }
  .ap-role-card { background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 10px; padding: 14px 16px; }
  .ap-role-name { font-size: 13px; font-weight: 700; color: #111827; margin-bottom: 4px; }
  .ap-role-desc { font-size: 12px; color: #6b7280; line-height: 1.5; }
  .ap-warning { background: #fef2f2; border: 1px solid #fecaca; border-radius: 10px; padding: 14px 18px; margin: 16px 0; }
  .ap-warning p { color: #991b1b; margin-bottom: 0; font-size: 13px; }
  .ap-notice { background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 10px; padding: 14px 18px; margin: 16px 0; }
  .ap-notice p { color: #1e40af; margin-bottom: 0; font-size: 13px; }
  .ap-divider { border: none; border-top: 1px solid #f3f4f6; margin: 32px 0; }
  .ap-contact-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 12px; margin: 16px 0; }
  .ap-contact-card { background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 10px; padding: 14px 16px; }
  .ap-contact-role { font-size: 11px; font-weight: 700; color: #6b7280; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 4px; }
  .ap-contact-email { font-size: 13px; color: #2563eb; text-decoration: none; }
  .ap-contact-email:hover { text-decoration: underline; }
`;

export default function StaffAccessPolicyPage() {
  return (
    <StaffLayout title="Employee Access & Audit Policy">
      <Head>
        <title>Employee Access &amp; Audit Policy — VolunteerFlow Staff</title>
      </Head>
      <style dangerouslySetInnerHTML={{ __html: pageStyles }} />

      <PermissionGate roles={['owner', 'super_admin', 'admin', 'manager', 'senior_support', 'support_agent', 'onboarding', 'billing', 'read_only']}>
        <div className="ap-page">
          <div className="ap-header">
            <div className="ap-title">Employee Access &amp; Audit Policy</div>
            <div className="ap-subtitle">VolunteerFlow SaaS Platform — Internal Policy Document</div>
            <div className="ap-effective">Effective Date: April 9, 2026</div>
          </div>

          <div className="ap-section">
            <h2>1. Purpose and Scope</h2>
            <p>
              This Employee Access &amp; Audit Policy establishes guidelines governing how VolunteerFlow employees and authorized contractors may access customer organization data. This Policy protects customer data confidentiality, prevents unauthorized access, ensures compliance with data protection laws, and maintains detailed audit trails of all employee access to sensitive information.
            </p>
            <p>
              This Policy applies to all VolunteerFlow employees, contractors, consultants, and other personnel ("Staff") who have access to or may come into contact with customer organization data, including volunteer information, organization settings, billing data, and activity logs.
            </p>
          </div>

          <div className="ap-section">
            <h2>2. Staff Roles and Access Tiers</h2>
            <p>VolunteerFlow implements role-based access control (RBAC) to restrict access based on job function:</p>
            <div className="ap-roles-grid">
              <div className="ap-role-card">
                <div className="ap-role-name">Owner</div>
                <div className="ap-role-desc">Full platform access including all customer data, employee management, role administration, and system configuration.</div>
              </div>
              <div className="ap-role-card">
                <div className="ap-role-name">Super Admin</div>
                <div className="ap-role-desc">Full access to all platform features and customer data, except employee and role management.</div>
              </div>
              <div className="ap-role-card">
                <div className="ap-role-name">Admin</div>
                <div className="ap-role-desc">Organization management, audit log review, customer data viewing, support ticket handling. May use support impersonation feature.</div>
              </div>
              <div className="ap-role-card">
                <div className="ap-role-name">Manager</div>
                <div className="ap-role-desc">Access to assigned customer organizations for oversight; may view management metrics and handle escalated support.</div>
              </div>
              <div className="ap-role-card">
                <div className="ap-role-name">Senior Support</div>
                <div className="ap-role-desc">Full support access including ability to view and troubleshoot customer data and access sensitive information.</div>
              </div>
              <div className="ap-role-card">
                <div className="ap-role-name">Support Agent</div>
                <div className="ap-role-desc">Basic support access to view customer organizations. Cannot access sensitive personal or financial data.</div>
              </div>
              <div className="ap-role-card">
                <div className="ap-role-name">Onboarding Specialist</div>
                <div className="ap-role-desc">Limited access to organizations for onboarding assistance. Access revoked after completion.</div>
              </div>
              <div className="ap-role-card">
                <div className="ap-role-name">Billing Specialist</div>
                <div className="ap-role-desc">Access to billing data, payment information, and subscription management across assigned customer accounts.</div>
              </div>
              <div className="ap-role-card">
                <div className="ap-role-name">Read Only</div>
                <div className="ap-role-desc">View-only access to organizations and audit logs for compliance monitoring. Cannot modify any data.</div>
              </div>
            </div>
          </div>

          <div className="ap-section">
            <h2>3. Permitted Reasons for Data Access</h2>
            <p>Staff may access customer organization data only for the following business-justified reasons:</p>
            <ul>
              <li><strong>Support Ticket Resolution:</strong> Investigating and resolving support tickets, technical issues, and customer inquiries</li>
              <li><strong>Technical Troubleshooting:</strong> Diagnosing and resolving technical problems, performance issues, system errors, or bugs</li>
              <li><strong>Onboarding Assistance:</strong> Helping new customers set up accounts, configure settings, and train staff when requested</li>
              <li><strong>Terms of Service Violation Investigation:</strong> Investigating potential violations of VolunteerFlow Terms of Service</li>
              <li><strong>Legal Compliance:</strong> Responding to subpoenas, legal orders, warrants, or lawful government requests</li>
              <li><strong>Billing Dispute Resolution:</strong> Investigating and resolving billing disputes, payment issues, and subscription questions</li>
            </ul>
          </div>

          <div className="ap-section">
            <h2>4. Prohibited Actions</h2>
            <div className="ap-warning">
              <p><strong>Violations of these prohibitions are serious breaches of trust and may result in immediate termination of employment and potential legal action.</strong></p>
            </div>
            <p>VolunteerFlow staff are strictly prohibited from:</p>
            <ul>
              <li><strong>Sharing or Disclosing Data:</strong> Sharing customer data to unauthorized third parties without documented written authorization</li>
              <li><strong>Personal Benefit Use:</strong> Using customer data for personal advantage, financial gain, or commercial purposes unrelated to support</li>
              <li><strong>Unauthorized Access:</strong> Accessing customer data without documented business justification or support ticket context</li>
              <li><strong>Data Modification:</strong> Modifying, updating, deleting, or altering customer data without explicit written authorization</li>
              <li><strong>Bulk Export:</strong> Exporting volunteer personal information in bulk for non-support purposes</li>
              <li><strong>Public Disclosure:</strong> Discussing or disclosing customer information in any public forum</li>
            </ul>
          </div>

          <div className="ap-section">
            <h2>5. Support Impersonation Mode</h2>
            <p>
              Support impersonation allows authorized staff (Admin level and above) to temporarily view customer data or act with organization administrator permissions for investigating and resolving technical issues.
            </p>
            <p>Impersonation may only be used:</p>
            <ul>
              <li>In context of an active support ticket</li>
              <li>To diagnose and resolve the specific technical issue</li>
              <li>With documented business justification</li>
            </ul>
            <div className="ap-notice">
              <p>All use of impersonation is logged with complete details including staff identity, timestamp, target organization, actions performed, and support ticket reference. These logs are immutable and retained for audit purposes.</p>
            </div>
          </div>

          <div className="ap-section">
            <h2>6. Audit Logging Requirements</h2>
            <p>
              All employee access to customer organization data is automatically logged. Each audit log entry includes:
            </p>
            <ul>
              <li>Staff user ID, name, and role</li>
              <li>Target organization ID and name</li>
              <li>Action category and type</li>
              <li>Resource type and ID accessed</li>
              <li>Field-level details for any edits (before and after values)</li>
              <li>Reason / justification for access</li>
              <li>IP address, user agent, and session ID</li>
              <li>Precise timestamp</li>
              <li>Outcome (success, denied, or error)</li>
            </ul>
            <p>
              Audit logs are <strong>immutable</strong> — once written, they cannot be modified, deleted, or tampered with. Logs are retained for a minimum of 12 months. Access the audit log at <a href="/staff/audit" style={{ color: '#2563eb' }}>Staff Audit Log</a>.
            </p>
          </div>

          <div className="ap-section">
            <h2>7. Log Review Process</h2>
            <p>The compliance and security team reviews audit logs to identify unauthorized access, policy violations, or suspicious activity:</p>
            <ul>
              <li><strong>Daily:</strong> Automated alerts for flagged activities</li>
              <li><strong>Weekly:</strong> Manual review of high-access staff</li>
              <li><strong>Monthly:</strong> Comprehensive audit report</li>
            </ul>
            <p>If review identifies potential violations, an investigation is initiated immediately.</p>
          </div>

          <div className="ap-section">
            <h2>8. Data Minimization</h2>
            <p>
              Staff shall access only the minimum amount of customer data necessary to accomplish their assigned job function. Staff shall not access entire volunteer databases when only specific information is needed. Bulk exports of volunteer lists require documented written authorization.
            </p>
            <p>
              Staff with lower access tiers (Support Agents, Onboarding Specialists) shall not access sensitive personal information including background check results, emergency contacts, and social security numbers unless absolutely necessary and authorized.
            </p>
          </div>

          <div className="ap-section">
            <h2>9. Confidentiality Requirements</h2>
            <p>
              All VolunteerFlow staff members sign binding confidentiality and non-disclosure agreements as a condition of employment. Confidentiality obligations continue indefinitely and survive employment termination.
            </p>
            <p>
              Discussions involving customer data must occur through secure, authenticated VolunteerFlow systems (Slack, email, internal ticketing systems) and not through personal email, social media, or public channels. Staff may disclose customer data when legally required by court order or subpoena, but only in accordance with legal counsel advice.
            </p>
          </div>

          <div className="ap-section">
            <h2>10. Breach Reporting</h2>
            <div className="ap-warning">
              <p><strong>Any staff member who discovers or suspects a data breach must immediately report it within 24 hours of discovery. Failure to report is itself a policy violation.</strong></p>
            </div>
            <p>A data breach occurs when there is unauthorized access to, use of, or disclosure of customer data by VolunteerFlow staff. Breach reports must include:</p>
            <ul>
              <li>Description of what happened and discovery time</li>
              <li>Affected customer and individuals</li>
              <li>Types of data exposed</li>
              <li>Immediate containment steps taken</li>
            </ul>
            <p>VolunteerFlow strictly prohibits retaliation against staff who report suspected breaches in good faith.</p>
          </div>

          <div className="ap-section">
            <h2>11. Training Requirements</h2>
            <p>
              All VolunteerFlow staff with access to customer data are required to complete privacy and data protection training before initial access is granted and annually thereafter. Training covers: GDPR, CCPA, and applicable state/federal laws; VolunteerFlow's data protection commitments; this Employee Access &amp; Audit Policy; confidentiality obligations; and data breach notification procedures.
            </p>
            <p>
              Staff must complete training and pass a certification exam. When this Policy is updated or privacy laws change, staff are provided updated training within 30 days.
            </p>
          </div>

          <div className="ap-section">
            <h2>12. Consequences of Policy Violation</h2>
            <ul>
              <li><strong>Minor violations</strong> (unauthorized view of non-sensitive data): Verbal warning and retraining</li>
              <li><strong>Moderate violations</strong> (repeated unauthorized access): Suspension or termination</li>
              <li><strong>Serious violations</strong> (data theft, disclosure to external parties, intentional unauthorized access): Immediate termination and potential criminal prosecution under the Computer Fraud and Abuse Act</li>
            </ul>
          </div>

          <div className="ap-section">
            <h2>13. Customer Notification and Audit Access</h2>
            <p>
              Customers are informed (via the Terms of Service and Privacy Policy) that staff may access their data for support purposes and that all access is logged. Customers may request a detailed audit report showing all VolunteerFlow staff access to their organization data by contacting <a href="mailto:privacy@volunteerflow.com" style={{ color: '#2563eb' }}>privacy@volunteerflow.com</a>. Reports are provided within 30 business days.
            </p>
          </div>

          <div className="ap-section">
            <h2>14. Policy Review and Updates</h2>
            <p>
              This Policy is reviewed at least annually. When updated, all affected staff are notified within 5 business days. Policy updates become effective 10 days after staff notification. VolunteerFlow maintains version history of all Policy versions.
            </p>
          </div>

          <hr className="ap-divider" />

          <div className="ap-section">
            <h2>15. Contact Information</h2>
            <div className="ap-contact-grid">
              <div className="ap-contact-card">
                <div className="ap-contact-role">Compliance Team</div>
                <a href="mailto:compliance@volunteerflow.com" className="ap-contact-email">compliance@volunteerflow.com</a>
              </div>
              <div className="ap-contact-card">
                <div className="ap-contact-role">Security Team (Breach Reporting)</div>
                <a href="mailto:security@volunteerflow.com" className="ap-contact-email">security@volunteerflow.com</a>
              </div>
              <div className="ap-contact-card">
                <div className="ap-contact-role">Privacy Team (Customer Audit Requests)</div>
                <a href="mailto:privacy@volunteerflow.com" className="ap-contact-email">privacy@volunteerflow.com</a>
              </div>
            </div>
          </div>

          <p style={{ fontSize: 12, color: '#9ca3af', marginTop: 16 }}>
            Employee Access &amp; Audit Policy · Effective April 9, 2026 · VolunteerFlow Internal Use Only
          </p>
        </div>
      </PermissionGate>
    </StaffLayout>
  );
}
