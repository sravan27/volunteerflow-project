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
  .legal-section ol { padding-left: 20px; margin-bottom: 16px; }
  .legal-section ol li { font-size: 15px; color: rgba(255,255,255,0.7); line-height: 1.8; margin-bottom: 10px; }
  .legal-divider { border: none; border-top: 1px solid rgba(255,255,255,0.07); margin: 8px 0; }
  .privacy-highlight { background: rgba(16,185,129,0.07); border: 1px solid rgba(16,185,129,0.15); border-radius: 12px; padding: 20px 24px; margin-bottom: 32px; }
  .privacy-highlight p { color: rgba(255,255,255,0.7); margin-bottom: 0; }
  .legal-link { color: #34d399; text-decoration: none; }
  .legal-link:hover { text-decoration: underline; }
  .legal-notice { background: rgba(245,158,11,0.07); border: 1px solid rgba(245,158,11,0.2); border-radius: 10px; padding: 16px 20px; margin: 20px 0; }
  .legal-notice p { color: rgba(255,255,255,0.65); margin-bottom: 0; font-size: 14px; }
  .delete-table { width: 100%; border-collapse: collapse; margin: 16px 0 24px; font-size: 14px; }
  .delete-table th, .delete-table td { padding: 12px 14px; border-bottom: 1px solid rgba(255,255,255,0.07); text-align: left; vertical-align: top; color: rgba(255,255,255,0.65); line-height: 1.6; }
  .delete-table th { color: rgba(255,255,255,0.85); font-weight: 700; font-size: 13px; text-transform: uppercase; letter-spacing: 0.6px; }
  .delete-table .col-keep { color: rgba(245,158,11,0.95); }
  .delete-table .col-delete { color: rgba(52,211,153,0.95); }
`;

export default function DeleteAccountPage() {
  return (
    <div className="legal-page">
      <Head>
        <title>Delete Your Account — VolunteerFlow</title>
        <meta name="description" content="How to request deletion of your VolunteerFlow account and associated personal data." />
      </Head>
      <style dangerouslySetInnerHTML={{ __html: pageStyles }} />
      <PublicNav />

      <div className="legal-section">
        <h1>Delete Your Account</h1>
        <p className="updated">Last Updated: May 5, 2026</p>

        <div className="privacy-highlight">
          <p>
            <strong style={{ color: '#34d399' }}>The short version:</strong> Volunteers can permanently delete their VolunteerFlow account from inside the mobile app or the web portal in under a minute. Deletion is immediate, irreversible, and removes your profile, hours, training records, badges, surveys, waivers, messages, and avatar. A small set of records is retained for legal and financial compliance — see the table below.
          </p>
        </div>

        <p>
          VolunteerFlow is a volunteer management platform operated by <strong style={{ color: 'rgba(255,255,255,0.75)' }}>PowerHouseTech LLC dba VolunteerFlow</strong> ("we," "us," "the platform"). This page explains how you, as a volunteer using the VolunteerFlow mobile or web application, can permanently delete your account and the personal data associated with it.
        </p>

        <hr className="legal-divider" />

        <h2 id="self-service">Option 1 — Delete from inside the app (recommended)</h2>
        <p>
          The fastest way to delete your account is from your own profile screen. Deletion is processed immediately by our servers; no email or human review is involved.
        </p>

        <h3>From the VolunteerFlow mobile app (iOS / Android)</h3>
        <ol>
          <li>Sign in to the VolunteerFlow app with your email and password.</li>
          <li>Tap the <strong style={{ color: 'rgba(255,255,255,0.75)' }}>Profile</strong> tab in the bottom navigation.</li>
          <li>Scroll to the bottom of the Profile screen.</li>
          <li>Tap <strong style={{ color: 'rgba(255,255,255,0.75)' }}>Delete account</strong>.</li>
          <li>Confirm twice — once on the warning dialog, then again on the final "Delete forever" prompt.</li>
          <li>Your account, profile data, and the records listed below are deleted from our active systems within seconds. You will be signed out immediately.</li>
        </ol>

        <h3>From the VolunteerFlow web portal</h3>
        <ol>
          <li>Sign in at <a className="legal-link" href="https://www.volunteerflow.us">https://www.volunteerflow.us</a> with your volunteer credentials.</li>
          <li>Open <strong style={{ color: 'rgba(255,255,255,0.75)' }}>Profile</strong> from the navigation menu.</li>
          <li>Click <strong style={{ color: 'rgba(255,255,255,0.75)' }}>Delete account</strong> at the bottom of your profile.</li>
          <li>Type-confirm and submit. Deletion is processed immediately.</li>
        </ol>

        <h2 id="email-request">Option 2 — Email a deletion request</h2>
        <p>
          If you cannot sign in (lost password, lost device, account locked, etc.), email <a className="legal-link" href="mailto:privacy@volunteerflow.us">privacy@volunteerflow.us</a> from the email address on your account with the subject line <em>"Delete my VolunteerFlow account."</em> Include:
        </p>
        <ul>
          <li>The email address registered on your account</li>
          <li>The name of the organization (nonprofit, school, etc.) whose volunteer program you joined</li>
          <li>Optionally, your full name as it appears on your profile</li>
        </ul>
        <p>
          We process email-based deletion requests within <strong style={{ color: 'rgba(255,255,255,0.75)' }}>10 business days</strong>. We may ask you to confirm your identity (e.g., by replying from the email address on file) before completing the deletion.
        </p>

        <hr className="legal-divider" />

        <h2 id="what-is-deleted">What gets deleted</h2>
        <p>
          When you delete your account, we permanently remove the following records associated with you from our active production database and storage. This action <strong style={{ color: 'rgba(255,255,255,0.75)' }}>cannot be undone</strong>.
        </p>

        <table className="delete-table" role="table" aria-label="Data deleted versus retained">
          <thead>
            <tr>
              <th className="col-delete">Deleted immediately</th>
              <th className="col-keep">Retained (and why)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <ul style={{ paddingLeft: '16px', margin: 0 }}>
                  <li>Volunteer profile (name, email, phone, address, emergency contacts, custom fields)</li>
                  <li>Profile photo / avatar</li>
                  <li>Logged volunteer hours and shift signups</li>
                  <li>Training course completions, attempts, and quiz responses</li>
                  <li>Badges issued to you</li>
                  <li>Waiver signatures and waiver records</li>
                  <li>Survey responses</li>
                  <li>Background check records and reports</li>
                  <li>Health certifications and insurance certificates</li>
                  <li>Incident reports involving you</li>
                  <li>Earned milestones</li>
                  <li>Direct and group messages tied to your volunteer record</li>
                  <li>Active sign-in sessions and push-notification subscriptions</li>
                  <li>Event applications and references you submitted</li>
                </ul>
              </td>
              <td>
                <ul style={{ paddingLeft: '16px', margin: 0 }}>
                  <li><strong>Audit log entries</strong> referencing you (e.g., "Volunteer X checked in at Event Y on date Z") are retained as required for the operating organization's legal and compliance recordkeeping. These entries do not include your contact information after deletion — only the action and a redacted reference.</li>
                  <li><strong>Event check-in records</strong> are kept on the organization's event roster with your volunteer ID set to null, so historical headcounts and aggregated reports remain accurate. Your name, contact info, and profile data are removed from these records.</li>
                  <li><strong>Encrypted database backups</strong> may retain copies of your data for up to <strong>90 days</strong> after deletion, after which they are permanently overwritten. We do not restore deleted accounts from backups except in rare disaster-recovery scenarios.</li>
                  <li><strong>Billing and tax records</strong> (only applicable if you were a paying customer, which volunteers are not) are retained for as long as required by U.S. and New York State tax law (typically 7 years).</li>
                </ul>
              </td>
            </tr>
          </tbody>
        </table>

        <div className="legal-notice">
          <p>
            <strong style={{ color: 'rgba(255,255,255,0.85)' }}>If your organization stops using VolunteerFlow:</strong> when an organization closes its VolunteerFlow account, the same retention rules apply at the organization scope — active records are removed, audit logs and aggregate event records are retained, and backups are purged within 90 days.
          </p>
        </div>

        <hr className="legal-divider" />

        <h2 id="org-admins">For organization administrators</h2>
        <p>
          If you are an organization owner, administrator, or staff member (not a volunteer), use the <a className="legal-link" href="https://www.volunteerflow.us/billing-policy">billing-policy</a> page or contact <a className="legal-link" href="mailto:support@volunteerflow.us">support@volunteerflow.us</a> to close your organization's account. Closing the organization deletes ALL volunteer records, ALL events, and the organization's settings — and cannot be undone outside of the 90-day backup window.
        </p>

        <h2 id="children">For accounts of minors</h2>
        <p>
          If you are a parent or guardian who needs an account belonging to a minor under 13 deleted, email <a className="legal-link" href="mailto:privacy@volunteerflow.us">privacy@volunteerflow.us</a> with the subject <em>"COPPA deletion request"</em> and include the child's name, the registered email, and the operating organization. We process these requests with priority and within 5 business days.
        </p>

        <hr className="legal-divider" />

        <h2 id="contact">Questions or problems</h2>
        <p>If you tried to delete your account and something didn't work, or you have other questions about this process:</p>
        <ul>
          <li>Email <a className="legal-link" href="mailto:privacy@volunteerflow.us">privacy@volunteerflow.us</a></li>
          <li>Or contact our general support team at <a className="legal-link" href="mailto:support@volunteerflow.us">support@volunteerflow.us</a></li>
          <li>Mailing address: PowerHouseTech LLC, 41 State Street, Suite 112, Albany, NY 12207</li>
        </ul>

        <p>
          For more information about how we handle your data, see our <a className="legal-link" href="/privacy">Privacy Policy</a>.
        </p>
      </div>

      <PublicFooter />
    </div>
  );
}
