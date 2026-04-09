const {
  Document,
  Packer,
  Paragraph,
  TextRun,
  AlignmentType,
  Footer,
  PageNumber
} = require('docx');
const fs = require('fs');

const doc = new Document({
  sections: [{
    margins: {
      top: 1440,
      right: 1440,
      bottom: 1440,
      left: 1440
    },
    footers: {
      default: new Footer({
        children: [
          new Paragraph({
            text: 'Page ',
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({
                text: 'Page ',
                size: 22
              }),
              new TextRun({
                children: [PageNumber.CURRENT],
                size: 22
              })
            ]
          })
        ]
      })
    },
    children: [
      new Paragraph({
        text: 'VOLUNTEER FLOW',
        alignment: AlignmentType.CENTER,
        spacing: { after: 0 },
        children: [
          new TextRun({
            text: 'VOLUNTEER FLOW',
            bold: true,
            size: 28,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: 'TERMS OF SERVICE',
        alignment: AlignmentType.CENTER,
        spacing: { after: 400 },
        children: [
          new TextRun({
            text: 'TERMS OF SERVICE',
            bold: true,
            size: 28,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: 'Effective Date: April 2026',
        alignment: AlignmentType.CENTER,
        spacing: { after: 600 },
        children: [
          new TextRun({
            text: 'Effective Date: April 2026',
            size: 22,
            font: 'Arial',
            italics: true
          })
        ]
      }),
      new Paragraph({
        text: '1. ACCEPTANCE OF TERMS',
        spacing: { before: 200, after: 200 },
        children: [
          new TextRun({
            text: '1. ACCEPTANCE OF TERMS',
            bold: true,
            size: 24,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: 'By accessing and using the Volunteer Flow platform and services (the "Service"), you agree to be bound by these Terms of Service ("Terms"). If you do not agree to these Terms, you may not use the Service. By creating an account, uploading data, or performing any action on the platform, you affirmatively accept these Terms. All users must acknowledge these Terms through a mandatory checkbox at account creation. These Terms are effective as of the date indicated above.',
        spacing: { after: 200 },
        alignment: AlignmentType.JUSTIFIED,
        children: [
          new TextRun({
            text: 'By accessing and using the Volunteer Flow platform and services (the "Service"), you agree to be bound by these Terms of Service ("Terms"). If you do not agree to these Terms, you may not use the Service. By creating an account, uploading data, or performing any action on the platform, you affirmatively accept these Terms. All users must acknowledge these Terms through a mandatory checkbox at account creation. These Terms are effective as of the date indicated above.',
            size: 22,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: '2. DESCRIPTION OF SERVICE',
        spacing: { before: 200, after: 200 },
        children: [
          new TextRun({
            text: '2. DESCRIPTION OF SERVICE',
            bold: true,
            size: 24,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: 'Volunteer Flow is a cloud-based software-as-a-service (SaaS) platform designed to enable nonprofit organizations to manage their volunteer operations. The Service includes volunteer directory management, event scheduling, hours tracking, volunteer messaging, training management, waiver collection, background check integration, QR check-in, analytics, and administrative dashboards.',
        spacing: { after: 200 },
        alignment: AlignmentType.JUSTIFIED,
        children: [
          new TextRun({
            text: 'Volunteer Flow is a cloud-based software-as-a-service (SaaS) platform designed to enable nonprofit organizations to manage their volunteer operations. The Service includes volunteer directory management, event scheduling, hours tracking, volunteer messaging, training management, waiver collection, background check integration, QR check-in, analytics, and administrative dashboards.',
            size: 22,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: '3. ACCOUNT REGISTRATION AND REQUIREMENTS',
        spacing: { before: 200, after: 200 },
        children: [
          new TextRun({
            text: '3. ACCOUNT REGISTRATION AND REQUIREMENTS',
            bold: true,
            size: 24,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: 'To use Volunteer Flow, your organization must create an account and provide accurate information. You are responsible for maintaining accuracy throughout your use. Email verification is required for all admin accounts. Your organization may maintain one primary account with multiple user roles as permitted by your subscription tier. You are solely responsible for password confidentiality and must immediately notify Volunteer Flow of any unauthorized access.',
        spacing: { after: 200 },
        alignment: AlignmentType.JUSTIFIED,
        children: [
          new TextRun({
            text: 'To use Volunteer Flow, your organization must create an account and provide accurate information. You are responsible for maintaining accuracy throughout your use. Email verification is required for all admin accounts. Your organization may maintain one primary account with multiple user roles as permitted by your subscription tier. You are solely responsible for password confidentiality and must immediately notify Volunteer Flow of any unauthorized access.',
            size: 22,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: '4. USER ROLES AND RESPONSIBILITIES',
        spacing: { before: 200, after: 200 },
        children: [
          new TextRun({
            text: '4. USER ROLES AND RESPONSIBILITIES',
            bold: true,
            size: 24,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: 'Organization Owner: The account creator with ultimate responsibility and authority over all account data, user roles, volunteers, and billing. Organization Administrators: Full access to organizational settings, user management, and all volunteer data, responsible for access control and data integrity. Managers: Access to volunteer directories, events, hours tracking, and reporting. Coordinators: Limited access focused on event coordination. Leaders: Read-only or limited access for event management and check-in. Volunteers: Self-service capabilities for profile updates and event tracking.',
        spacing: { after: 200 },
        alignment: AlignmentType.JUSTIFIED,
        children: [
          new TextRun({
            text: 'Organization Owner: The account creator with ultimate responsibility and authority over all account data, user roles, volunteers, and billing. Organization Administrators: Full access to organizational settings, user management, and all volunteer data, responsible for access control and data integrity. Managers: Access to volunteer directories, events, hours tracking, and reporting. Coordinators: Limited access focused on event coordination. Leaders: Read-only or limited access for event management and check-in. Volunteers: Self-service capabilities for profile updates and event tracking.',
            size: 22,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: '5. MULTI-TENANT ARCHITECTURE AND DATA ISOLATION',
        spacing: { before: 200, after: 200 },
        children: [
          new TextRun({
            text: '5. MULTI-TENANT ARCHITECTURE AND DATA ISOLATION',
            bold: true,
            size: 24,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: 'Volunteer Flow operates as a multi-tenant platform. Each organization is logically isolated through unique organization identifiers (org_id) enforced at the database and application layers. Your organization\'s data, volunteers, events, and communications are segregated from all other organizations. Cross-organization data access is strictly prohibited. You are solely responsible for managing user access and preventing unauthorized access. Volunteer Flow is not responsible for data breaches from misconfiguration, weak passwords, or insider threats within your control. In the unlikely event of platform error causing cross-organizational data access, Volunteer Flow will terminate the breach and notify affected organizations, but your organization assumes all risk.',
        spacing: { after: 200 },
        alignment: AlignmentType.JUSTIFIED,
        children: [
          new TextRun({
            text: 'Volunteer Flow operates as a multi-tenant platform. Each organization is logically isolated through unique organization identifiers (org_id) enforced at the database and application layers. Your organization\'s data, volunteers, events, and communications are segregated from all other organizations. Cross-organization data access is strictly prohibited. You are solely responsible for managing user access and preventing unauthorized access. Volunteer Flow is not responsible for data breaches from misconfiguration, weak passwords, or insider threats within your control. In the unlikely event of platform error causing cross-organizational data access, Volunteer Flow will terminate the breach and notify affected organizations, but your organization assumes all risk.',
            size: 22,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: '6. SUBSCRIPTION PLANS AND BILLING',
        spacing: { before: 200, after: 200 },
        children: [
          new TextRun({
            text: '6. SUBSCRIPTION PLANS AND BILLING',
            bold: true,
            size: 24,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: 'Discover Plan: Free tier with basic features, maximum 5 admin users, 2 active events. Grow Plan: Paid monthly or annually with advanced reporting, API access, messaging, maximum 15 admin users, 25 active events. Enterprise Plan: Custom pricing with unlimited users and events, SSO/SAML, AI features, dedicated support. Exceeding limits requires upgrade or acceptance of overage charges. Billing is handled by Stripe and PayPal. Your subscription automatically renews each billing cycle unless cancelled through your account settings or written request to support@volunteerflow.org. Invoices are maintained in your account dashboard. You are responsible for all tax obligations.',
        spacing: { after: 200 },
        alignment: AlignmentType.JUSTIFIED,
        children: [
          new TextRun({
            text: 'Discover Plan: Free tier with basic features, maximum 5 admin users, 2 active events. Grow Plan: Paid monthly or annually with advanced reporting, API access, messaging, maximum 15 admin users, 25 active events. Enterprise Plan: Custom pricing with unlimited users and events, SSO/SAML, AI features, dedicated support. Exceeding limits requires upgrade or acceptance of overage charges. Billing is handled by Stripe and PayPal. Your subscription automatically renews each billing cycle unless cancelled through your account settings or written request to support@volunteerflow.org. Invoices are maintained in your account dashboard. You are responsible for all tax obligations.',
            size: 22,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: '7. INTERNAL EMPLOYEE ACCESS AND SUPPORT IMPERSONATION',
        spacing: { before: 200, after: 200 },
        children: [
          new TextRun({
            text: '7. INTERNAL EMPLOYEE ACCESS AND SUPPORT IMPERSONATION',
            bold: true,
            size: 24,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: 'CRITICAL NOTICE: By agreeing to these Terms, you explicitly consent to authorized Volunteer Flow staff accessing your organization\'s account under controlled conditions. Permitted purposes include: technical support and troubleshooting, onboarding assistance, investigation of system errors, billing dispute resolution, security incident response, and compliance audits. Staff may utilize "support impersonation mode," a specially-flagged access logged as distinct from normal user activity, visible in your account activity logs. All employee access is logged with timestamps, purpose codes, accessed data, and staff identification. These logs are available to administrators upon request. All Volunteer Flow staff are bound by confidentiality agreements and are prohibited from disclosing volunteer data or organizational information.',
        spacing: { after: 200 },
        alignment: AlignmentType.JUSTIFIED,
        children: [
          new TextRun({
            text: 'CRITICAL NOTICE: By agreeing to these Terms, you explicitly consent to authorized Volunteer Flow staff accessing your organization\'s account under controlled conditions. Permitted purposes include: technical support and troubleshooting, onboarding assistance, investigation of system errors, billing dispute resolution, security incident response, and compliance audits. Staff may utilize "support impersonation mode," a specially-flagged access logged as distinct from normal user activity, visible in your account activity logs. All employee access is logged with timestamps, purpose codes, accessed data, and staff identification. These logs are available to administrators upon request. All Volunteer Flow staff are bound by confidentiality agreements and are prohibited from disclosing volunteer data or organizational information.',
            size: 22,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: '8. VOLUNTEER DATA AND PRIVACY',
        spacing: { before: 200, after: 200 },
        children: [
          new TextRun({
            text: '8. VOLUNTEER DATA AND PRIVACY',
            bold: true,
            size: 24,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: 'Your organization owns all volunteer data uploaded to Volunteer Flow, including contact information, personal details, hours, skills, background checks, communications, and training records. Volunteer Flow does not own the volunteer relationship. You are solely responsible for collecting proper legal consent before uploading volunteer personal information. You must have a lawful basis (application, agreement, or explicit consent) for processing volunteer data. You are responsible for ensuring compliance with GDPR, CCPA, COPPA, FERPA, HIPAA, and all applicable privacy laws. Volunteer Flow acts as a data processor and provides Data Protection Addenda upon request. Volunteer Flow does not sell volunteer data for marketing or commercial purposes. Volunteer Flow does not implement age verification; you are responsible for ensuring volunteers meet age requirements and obtaining parental consent for minors.',
        spacing: { after: 200 },
        alignment: AlignmentType.JUSTIFIED,
        children: [
          new TextRun({
            text: 'Your organization owns all volunteer data uploaded to Volunteer Flow, including contact information, personal details, hours, skills, background checks, communications, and training records. Volunteer Flow does not own the volunteer relationship. You are solely responsible for collecting proper legal consent before uploading volunteer personal information. You must have a lawful basis (application, agreement, or explicit consent) for processing volunteer data. You are responsible for ensuring compliance with GDPR, CCPA, COPPA, FERPA, HIPAA, and all applicable privacy laws. Volunteer Flow acts as a data processor and provides Data Protection Addenda upon request. Volunteer Flow does not sell volunteer data for marketing or commercial purposes. Volunteer Flow does not implement age verification; you are responsible for ensuring volunteers meet age requirements and obtaining parental consent for minors.',
            size: 22,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: '9. ACCEPTABLE USE POLICY',
        spacing: { before: 200, after: 200 },
        children: [
          new TextRun({
            text: '9. ACCEPTABLE USE POLICY',
            bold: true,
            size: 24,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: 'Your organization must comply with the Volunteer Flow Acceptable Use Policy (AUP) at www.volunteerflow.org/aup. You are prohibited from: using the platform outside of legitimate nonprofit volunteer management, uploading malware or harmful code, unauthorized access to accounts or data, harassment or threatening communications, discrimination or hate speech, spam, illegal activity, intellectual property infringement, unauthorized data collection, and interference with Service operations. Violation may result in account suspension or termination.',
        spacing: { after: 200 },
        alignment: AlignmentType.JUSTIFIED,
        children: [
          new TextRun({
            text: 'Your organization must comply with the Volunteer Flow Acceptable Use Policy (AUP) at www.volunteerflow.org/aup. You are prohibited from: using the platform outside of legitimate nonprofit volunteer management, uploading malware or harmful code, unauthorized access to accounts or data, harassment or threatening communications, discrimination or hate speech, spam, illegal activity, intellectual property infringement, unauthorized data collection, and interference with Service operations. Violation may result in account suspension or termination.',
            size: 22,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: '10. BACKGROUND CHECKS AND FCRA COMPLIANCE',
        spacing: { before: 200, after: 200 },
        children: [
          new TextRun({
            text: '10. BACKGROUND CHECKS AND FCRA COMPLIANCE',
            bold: true,
            size: 24,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: 'Volunteer Flow integrates background check services from Checkr. Checkr is the processor and governed by its own terms. Volunteer Flow is not responsible for Checkr\'s conduct, result accuracy, or data handling. Background checks are regulated by the Fair Credit Reporting Act (FCRA). Your organization is solely responsible for FCRA compliance including: providing clear disclosure to volunteers, obtaining written authorization before ordering checks, providing adverse action notices if results deny volunteer opportunities, and allowing volunteers to dispute results. Volunteer Flow provides a tool only; consult legal counsel regarding proper use of background check information.',
        spacing: { after: 200 },
        alignment: AlignmentType.JUSTIFIED,
        children: [
          new TextRun({
            text: 'Volunteer Flow integrates background check services from Checkr. Checkr is the processor and governed by its own terms. Volunteer Flow is not responsible for Checkr\'s conduct, result accuracy, or data handling. Background checks are regulated by the Fair Credit Reporting Act (FCRA). Your organization is solely responsible for FCRA compliance including: providing clear disclosure to volunteers, obtaining written authorization before ordering checks, providing adverse action notices if results deny volunteer opportunities, and allowing volunteers to dispute results. Volunteer Flow provides a tool only; consult legal counsel regarding proper use of background check information.',
            size: 22,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: '11. INTELLECTUAL PROPERTY RIGHTS',
        spacing: { before: 200, after: 200 },
        children: [
          new TextRun({
            text: '11. INTELLECTUAL PROPERTY RIGHTS',
            bold: true,
            size: 24,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: 'Volunteer Flow owns all intellectual property in the Service, including software, design, code, algorithms, reports, dashboards, and features. No rights are granted except a limited, non-exclusive, non-transferable license for your nonprofit\'s internal volunteer management. You may not copy, modify, reproduce, distribute, or reverse-engineer the platform. Your organization retains ownership of volunteer data and content you upload. You grant Volunteer Flow a limited license to store, display, and process your content solely to provide the Service. Feedback you provide may be used by Volunteer Flow without compensation or attribution.',
        spacing: { after: 200 },
        alignment: AlignmentType.JUSTIFIED,
        children: [
          new TextRun({
            text: 'Volunteer Flow owns all intellectual property in the Service, including software, design, code, algorithms, reports, dashboards, and features. No rights are granted except a limited, non-exclusive, non-transferable license for your nonprofit\'s internal volunteer management. You may not copy, modify, reproduce, distribute, or reverse-engineer the platform. Your organization retains ownership of volunteer data and content you upload. You grant Volunteer Flow a limited license to store, display, and process your content solely to provide the Service. Feedback you provide may be used by Volunteer Flow without compensation or attribution.',
            size: 22,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: '12. DATA SECURITY AND BACKUP',
        spacing: { before: 200, after: 200 },
        children: [
          new TextRun({
            text: '12. DATA SECURITY AND BACKUP',
            bold: true,
            size: 24,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: 'Volunteer Flow implements industry-standard security including encryption in transit (TLS/SSL), encryption at rest, role-based access controls, audit logging, and regular security assessments. Data is hosted on Supabase cloud infrastructure with redundancy and monitoring. However, no security is 100% secure; Volunteer Flow makes no guarantee that data will never be breached or compromised. Volunteer Flow maintains automated database backups, but backup retention periods and restore capabilities are not guaranteed. You should independently maintain backups of critical volunteer data. Volunteer Flow is not liable for data loss from backup failures. In the event of confirmed data breach, Volunteer Flow will notify organizational administrators without unreasonable delay, though notification timing may be delayed if required by law enforcement.',
        spacing: { after: 200 },
        alignment: AlignmentType.JUSTIFIED,
        children: [
          new TextRun({
            text: 'Volunteer Flow implements industry-standard security including encryption in transit (TLS/SSL), encryption at rest, role-based access controls, audit logging, and regular security assessments. Data is hosted on Supabase cloud infrastructure with redundancy and monitoring. However, no security is 100% secure; Volunteer Flow makes no guarantee that data will never be breached or compromised. Volunteer Flow maintains automated database backups, but backup retention periods and restore capabilities are not guaranteed. You should independently maintain backups of critical volunteer data. Volunteer Flow is not liable for data loss from backup failures. In the event of confirmed data breach, Volunteer Flow will notify organizational administrators without unreasonable delay, though notification timing may be delayed if required by law enforcement.',
            size: 22,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: '13. THIRD-PARTY INTEGRATIONS AND SERVICES',
        spacing: { before: 200, after: 200 },
        children: [
          new TextRun({
            text: '13. THIRD-PARTY INTEGRATIONS AND SERVICES',
            bold: true,
            size: 24,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: 'Volunteer Flow integrates with third-party services: Stripe and PayPal (payment processing), Twilio (SMS), Checkr (background checks), Sentry (error tracking), Vercel (infrastructure), Socket.IO (communications). Each is governed by its own terms of service and privacy policy. Volunteer Flow is not liable for third-party performance, availability, security, or conduct. If payment processors are unavailable, subscriptions cannot be processed. If Twilio is down, SMS will not work. If background check services are compromised, Volunteer Flow is not responsible. You release Volunteer Flow from any liability from third-party failures.',
        spacing: { after: 200 },
        alignment: AlignmentType.JUSTIFIED,
        children: [
          new TextRun({
            text: 'Volunteer Flow integrates with third-party services: Stripe and PayPal (payment processing), Twilio (SMS), Checkr (background checks), Sentry (error tracking), Vercel (infrastructure), Socket.IO (communications). Each is governed by its own terms of service and privacy policy. Volunteer Flow is not liable for third-party performance, availability, security, or conduct. If payment processors are unavailable, subscriptions cannot be processed. If Twilio is down, SMS will not work. If background check services are compromised, Volunteer Flow is not responsible. You release Volunteer Flow from any liability from third-party failures.',
            size: 22,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: '14. SERVICE AVAILABILITY AND DOWNTIME',
        spacing: { before: 200, after: 200 },
        children: [
          new TextRun({
            text: '14. SERVICE AVAILABILITY AND DOWNTIME',
            bold: true,
            size: 24,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: 'Volunteer Flow does not guarantee any specific uptime or availability level. The Service may be unavailable for maintenance, updates, repairs, or technical issues. You acknowledge that downtime occurs and should not rely on Volunteer Flow for mission-critical operations without alternative systems. Volunteer Flow may perform scheduled maintenance at any time with or without notice. Volunteer Flow is not liable for downtime caused by force majeure events (natural disasters, war, terrorism, pandemics, acts of government). Volunteer Flow is not liable for any damages, lost revenue, business interruption, or consequential damages from downtime or unavailability.',
        spacing: { after: 200 },
        alignment: AlignmentType.JUSTIFIED,
        children: [
          new TextRun({
            text: 'Volunteer Flow does not guarantee any specific uptime or availability level. The Service may be unavailable for maintenance, updates, repairs, or technical issues. You acknowledge that downtime occurs and should not rely on Volunteer Flow for mission-critical operations without alternative systems. Volunteer Flow may perform scheduled maintenance at any time with or without notice. Volunteer Flow is not liable for downtime caused by force majeure events (natural disasters, war, terrorism, pandemics, acts of government). Volunteer Flow is not liable for any damages, lost revenue, business interruption, or consequential damages from downtime or unavailability.',
            size: 22,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: '15. TERMINATION OF SERVICE',
        spacing: { before: 200, after: 200 },
        children: [
          new TextRun({
            text: '15. TERMINATION OF SERVICE',
            bold: true,
            size: 24,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: 'Your organization may cancel your subscription at any time by submitting a cancellation request through your account settings or in writing to support@volunteerflow.org. Cancellation is effective at the end of your current billing cycle with no refunds for the current period. Volunteer Flow may terminate or suspend your account if: (1) you breach these Terms; (2) you are involved in illegal activity; (3) you violate the Acceptable Use Policy; (4) you engage in harassment or abuse; (5) your account is dormant for 12+ months; (6) you fail to pay subscription fees; (7) Volunteer Flow discontinues the Service. Upon termination, you have 30 days to export your organizational data. After 30 days, Volunteer Flow has no obligation to maintain data or provide export. After 90 days, Volunteer Flow may permanently delete all account data.',
        spacing: { after: 200 },
        alignment: AlignmentType.JUSTIFIED,
        children: [
          new TextRun({
            text: 'Your organization may cancel your subscription at any time by submitting a cancellation request through your account settings or in writing to support@volunteerflow.org. Cancellation is effective at the end of your current billing cycle with no refunds for the current period. Volunteer Flow may terminate or suspend your account if: (1) you breach these Terms; (2) you are involved in illegal activity; (3) you violate the Acceptable Use Policy; (4) you engage in harassment or abuse; (5) your account is dormant for 12+ months; (6) you fail to pay subscription fees; (7) Volunteer Flow discontinues the Service. Upon termination, you have 30 days to export your organizational data. After 30 days, Volunteer Flow has no obligation to maintain data or provide export. After 90 days, Volunteer Flow may permanently delete all account data.',
            size: 22,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: '16. LIMITATION OF LIABILITY',
        spacing: { before: 200, after: 200 },
        children: [
          new TextRun({
            text: '16. LIMITATION OF LIABILITY',
            bold: true,
            size: 24,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: 'MAXIMUM LIABILITY: Volunteer Flow\'s total liability for all claims arising from these Terms or the Service shall not exceed the fees you paid in the three months immediately preceding the claim. For Discover (free) plan organizations, liability is limited to $0. IN NO EVENT SHALL VOLUNTEER FLOW BE LIABLE FOR ANY INDIRECT, INCIDENTAL, CONSEQUENTIAL, SPECIAL, OR PUNITIVE DAMAGES, INCLUDING LOST PROFITS, LOST REVENUE, LOST DATA, OR REPUTATIONAL HARM. Volunteer Flow is not liable for: any data you upload; damage or loss of your data; disputes between your organization and volunteers; privacy law violations by you; misuse of volunteer data by you; decisions made based on Volunteer Flow information; third-party service failures; downtime or unavailability; bugs or security vulnerabilities.',
        spacing: { after: 200 },
        alignment: AlignmentType.JUSTIFIED,
        children: [
          new TextRun({
            text: 'MAXIMUM LIABILITY: ',
            size: 22,
            font: 'Arial',
            bold: true
          }),
          new TextRun({
            text: 'Volunteer Flow\'s total liability for all claims arising from these Terms or the Service shall not exceed the fees you paid in the three months immediately preceding the claim. For Discover (free) plan organizations, liability is limited to $0. IN NO EVENT SHALL VOLUNTEER FLOW BE LIABLE FOR ANY INDIRECT, INCIDENTAL, CONSEQUENTIAL, SPECIAL, OR PUNITIVE DAMAGES, INCLUDING LOST PROFITS, LOST REVENUE, LOST DATA, OR REPUTATIONAL HARM. Volunteer Flow is not liable for: any data you upload; damage or loss of your data; disputes between your organization and volunteers; privacy law violations by you; misuse of volunteer data by you; decisions made based on Volunteer Flow information; third-party service failures; downtime or unavailability; bugs or security vulnerabilities.',
            size: 22,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: '17. INDEMNIFICATION',
        spacing: { before: 200, after: 200 },
        children: [
          new TextRun({
            text: '17. INDEMNIFICATION',
            bold: true,
            size: 24,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: 'Your organization agrees to defend, indemnify, and hold harmless Volunteer Flow and its officers, employees, and agents from all claims, damages, losses, costs, and expenses (including attorney fees) arising from: (1) data your organization uploads to Volunteer Flow; (2) your organization\'s use of volunteer data; (3) your organization\'s collection and processing of background check information; (4) FCRA compliance violations; (5) disputes between your organization and volunteers; (6) your organization\'s use of the Service in violation of these Terms; (7) your organization\'s violation of applicable law.',
        spacing: { after: 200 },
        alignment: AlignmentType.JUSTIFIED,
        children: [
          new TextRun({
            text: 'Your organization agrees to defend, indemnify, and hold harmless Volunteer Flow and its officers, employees, and agents from all claims, damages, losses, costs, and expenses (including attorney fees) arising from: (1) data your organization uploads to Volunteer Flow; (2) your organization\'s use of volunteer data; (3) your organization\'s collection and processing of background check information; (4) FCRA compliance violations; (5) disputes between your organization and volunteers; (6) your organization\'s use of the Service in violation of these Terms; (7) your organization\'s violation of applicable law.',
            size: 22,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: '18. DISCLAIMERS',
        spacing: { before: 200, after: 200 },
        children: [
          new TextRun({
            text: '18. DISCLAIMERS',
            bold: true,
            size: 24,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: 'AS-IS SERVICE: Volunteer Flow is provided "as-is" and "as available" without any express or implied warranty. Volunteer Flow disclaims all warranties including implied warranties of merchantability, fitness for a particular purpose, and non-infringement. Volunteer Flow is a software tool only and does not provide legal advice, human resources advice, employment advice, or compliance guidance. Your organization is responsible for seeking legal counsel for GDPR, CCPA, FCRA, employment law, and volunteer law compliance. Volunteer Flow does not manage your volunteers, make decisions about volunteers, or perform volunteer management functions. Your organization makes all decisions about volunteer selection, assignment, training, hours recording, and eligibility. Volunteer Flow does not guarantee the accuracy of volunteer data, background check results, or hours records.',
        spacing: { after: 200 },
        alignment: AlignmentType.JUSTIFIED,
        children: [
          new TextRun({
            text: 'AS-IS SERVICE: ',
            size: 22,
            font: 'Arial',
            bold: true
          }),
          new TextRun({
            text: 'Volunteer Flow is provided "as-is" and "as available" without any express or implied warranty. Volunteer Flow disclaims all warranties including implied warranties of merchantability, fitness for a particular purpose, and non-infringement. Volunteer Flow is a software tool only and does not provide legal advice, human resources advice, employment advice, or compliance guidance. Your organization is responsible for seeking legal counsel for GDPR, CCPA, FCRA, employment law, and volunteer law compliance. Volunteer Flow does not manage your volunteers, make decisions about volunteers, or perform volunteer management functions. Your organization makes all decisions about volunteer selection, assignment, training, hours recording, and eligibility. Volunteer Flow does not guarantee the accuracy of volunteer data, background check results, or hours records.',
            size: 22,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: '19. GDPR AND INTERNATIONAL DATA PROTECTION',
        spacing: { before: 200, after: 200 },
        children: [
          new TextRun({
            text: '19. GDPR AND INTERNATIONAL DATA PROTECTION',
            bold: true,
            size: 24,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: 'Volunteer Flow is based in the United States. If your organization or volunteers are in the European Union, Canada, Australia, or other jurisdictions with data protection laws, you acknowledge that use may involve cross-border data transfer. For organizations subject to GDPR, Volunteer Flow acts as a data processor. A Data Processing Addendum (DPA) compliant with GDPR is available upon request. Your organization is responsible for GDPR compliance including lawful basis determination, volunteer consent, and data subject rights fulfillment. To execute a DPA or discuss international data transfer mechanisms, contact support@volunteerflow.org.',
        spacing: { after: 200 },
        alignment: AlignmentType.JUSTIFIED,
        children: [
          new TextRun({
            text: 'Volunteer Flow is based in the United States. If your organization or volunteers are in the European Union, Canada, Australia, or other jurisdictions with data protection laws, you acknowledge that use may involve cross-border data transfer. For organizations subject to GDPR, Volunteer Flow acts as a data processor. A Data Processing Addendum (DPA) compliant with GDPR is available upon request. Your organization is responsible for GDPR compliance including lawful basis determination, volunteer consent, and data subject rights fulfillment. To execute a DPA or discuss international data transfer mechanisms, contact support@volunteerflow.org.',
            size: 22,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: '20. GOVERNING LAW AND DISPUTE RESOLUTION',
        spacing: { before: 200, after: 200 },
        children: [
          new TextRun({
            text: '20. GOVERNING LAW AND DISPUTE RESOLUTION',
            bold: true,
            size: 24,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: 'These Terms are governed by the laws of the State of New York, United States, without regard to conflicts of law principles. Before initiating formal dispute resolution, the parties agree to attempt to resolve disputes informally through good-faith negotiation for at least 30 days. If informal resolution fails, any dispute shall be settled by final and binding arbitration administered by the American Arbitration Association (AAA) under its Commercial Arbitration Rules in New York County, New York. The arbitrator\'s decision is final and binding. BOTH PARTIES AGREE THAT DISPUTES SHALL BE RESOLVED ON AN INDIVIDUAL BASIS ONLY. CLASS ACTIONS, CLASS ARBITRATIONS, AND REPRESENTATIVE ACTIONS ARE NOT PERMITTED. Notwithstanding the arbitration agreement, either party may pursue claims in small claims court if eligible, or seek injunctive relief in court to prevent irreparable harm.',
        spacing: { after: 200 },
        alignment: AlignmentType.JUSTIFIED,
        children: [
          new TextRun({
            text: 'These Terms are governed by the laws of the State of New York, United States, without regard to conflicts of law principles. Before initiating formal dispute resolution, the parties agree to attempt to resolve disputes informally through good-faith negotiation for at least 30 days. If informal resolution fails, any dispute shall be settled by final and binding arbitration administered by the American Arbitration Association (AAA) under its Commercial Arbitration Rules in New York County, New York. The arbitrator\'s decision is final and binding. BOTH PARTIES AGREE THAT DISPUTES SHALL BE RESOLVED ON AN INDIVIDUAL BASIS ONLY. CLASS ACTIONS, CLASS ARBITRATIONS, AND REPRESENTATIVE ACTIONS ARE NOT PERMITTED. Notwithstanding the arbitration agreement, either party may pursue claims in small claims court if eligible, or seek injunctive relief in court to prevent irreparable harm.',
            size: 22,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: '21. CHANGES TO TERMS OF SERVICE',
        spacing: { before: 200, after: 200 },
        children: [
          new TextRun({
            text: '21. CHANGES TO TERMS OF SERVICE',
            bold: true,
            size: 24,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: 'Volunteer Flow reserves the right to modify these Terms at any time. Material changes will be communicated to organizational administrators at least 30 days in advance. Your continued use of the Service after the notice period constitutes acceptance of the modified Terms. If you do not accept material changes, you may terminate your account by cancelling your subscription.',
        spacing: { after: 200 },
        alignment: AlignmentType.JUSTIFIED,
        children: [
          new TextRun({
            text: 'Volunteer Flow reserves the right to modify these Terms at any time. Material changes will be communicated to organizational administrators at least 30 days in advance. Your continued use of the Service after the notice period constitutes acceptance of the modified Terms. If you do not accept material changes, you may terminate your account by cancelling your subscription.',
            size: 22,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: '22. CONTACT INFORMATION',
        spacing: { before: 200, after: 200 },
        children: [
          new TextRun({
            text: '22. CONTACT INFORMATION',
            bold: true,
            size: 24,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: 'For questions or inquiries regarding these Terms of Service, contact Volunteer Flow:',
        spacing: { after: 160 },
        alignment: AlignmentType.JUSTIFIED,
        children: [
          new TextRun({
            text: 'For questions or inquiries regarding these Terms of Service, contact Volunteer Flow:',
            size: 22,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: 'Email: support@volunteerflow.org',
        spacing: { after: 160 },
        alignment: AlignmentType.LEFT,
        children: [
          new TextRun({
            text: 'Email: support@volunteerflow.org',
            size: 22,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: 'Website: www.volunteerflow.org',
        spacing: { after: 400 },
        alignment: AlignmentType.LEFT,
        children: [
          new TextRun({
            text: 'Website: www.volunteerflow.org',
            size: 22,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: 'ACKNOWLEDGMENT',
        spacing: { before: 200, after: 200 },
        children: [
          new TextRun({
            text: 'ACKNOWLEDGMENT',
            bold: true,
            size: 24,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: 'By creating an account and using Volunteer Flow, you acknowledge that: (1) you have read and understand these Terms of Service; (2) you agree to be bound by these Terms; (3) you have authority to enter into these Terms on behalf of your nonprofit organization; (4) you understand the multi-tenant architecture and data isolation; (5) you acknowledge that Volunteer Flow staff may access your account for support; (6) you are responsible for all data uploaded to Volunteer Flow; (7) you understand that Volunteer Flow is a tool, not a legal or compliance advisor; (8) you accept all liability limitations and disclaimers in these Terms.',
        spacing: { after: 400 },
        alignment: AlignmentType.JUSTIFIED,
        children: [
          new TextRun({
            text: 'By creating an account and using Volunteer Flow, you acknowledge that: (1) you have read and understand these Terms of Service; (2) you agree to be bound by these Terms; (3) you have authority to enter into these Terms on behalf of your nonprofit organization; (4) you understand the multi-tenant architecture and data isolation; (5) you acknowledge that Volunteer Flow staff may access your account for support; (6) you are responsible for all data uploaded to Volunteer Flow; (7) you understand that Volunteer Flow is a tool, not a legal or compliance advisor; (8) you accept all liability limitations and disclaimers in these Terms.',
            size: 22,
            font: 'Arial'
          })
        ]
      }),
      new Paragraph({
        text: 'End of Terms of Service. Last Updated: April 2026. Version 1.0',
        spacing: { before: 400, after: 200 },
        alignment: AlignmentType.CENTER,
        children: [
          new TextRun({
            text: 'End of Terms of Service. Last Updated: April 2026. Version 1.0',
            size: 22,
            font: 'Arial',
            italics: true
          })
        ]
      })
    ]
  }]
});

Packer.toBuffer(doc).then((buffer) => {
  const outputPath = '/sessions/gifted-wizardly-mendel/mnt/volunteerflow-project/legal/TermsOfService.docx';
  const outputDir = '/sessions/gifted-wizardly-mendel/mnt/volunteerflow-project/legal';

  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  fs.writeFileSync(outputPath, buffer);
  console.log('Terms of Service generated successfully at: ' + outputPath);
});
