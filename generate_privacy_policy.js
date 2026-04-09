const { Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, LevelFormat, Header, Footer, PageNumber, BorderStyle, PageBreak, UnorderedList, convertInchesToTwip } = require('docx');
const fs = require('fs');
const path = require('path');

// Helper function to create bullet points
function createBulletPoint(text) {
  return new Paragraph({
    text: text,
    bullet: { level: 0 },
    style: "List Bullet"
  });
}

// Helper function for body text
function createParagraph(text, spacing = { after: 200 }) {
  return new Paragraph({
    text: text,
    style: "Normal",
    spacing: spacing,
    alignment: AlignmentType.JUSTIFIED
  });
}

// Helper for heading 1
function createHeading1(text) {
  return new Paragraph({
    text: text,
    style: "Heading1",
    spacing: { before: 360, after: 120 }
  });
}

// Helper for heading 2
function createHeading2(text) {
  return new Paragraph({
    text: text,
    style: "Heading2",
    spacing: { before: 240, after: 80 }
  });
}

const doc = new Document({
  numbering: {
    config: [
      {
        reference: "bullets",
        levels: [
          {
            level: 0,
            format: LevelFormat.BULLET,
            text: "•",
            alignment: AlignmentType.LEFT,
            style: {
              paragraph: {
                indent: { left: 720, hanging: 360 }
              }
            }
          }
        ]
      }
    ]
  },
  styles: {
    default: {
      document: {
        run: { font: "Arial", size: 22 }
      }
    },
    paragraphStyles: [
      {
        id: "Heading1",
        name: "Heading 1",
        basedOn: "Normal",
        next: "Normal",
        quickFormat: true,
        run: { size: 28, bold: true, font: "Arial", color: "1F4E79" },
        paragraph: { spacing: { before: 360, after: 120 }, outlineLevel: 0 }
      },
      {
        id: "Heading2",
        name: "Heading 2",
        basedOn: "Normal",
        next: "Normal",
        quickFormat: true,
        run: { size: 24, bold: true, font: "Arial", color: "2E75B6" },
        paragraph: { spacing: { before: 240, after: 80 }, outlineLevel: 1 }
      },
      {
        id: "List Bullet",
        name: "List Bullet",
        basedOn: "Normal",
        next: "Normal",
        run: { font: "Arial", size: 22 },
        paragraph: { indent: { left: 720, hanging: 360 }, spacing: { after: 100 } }
      }
    ]
  },
  sections: [
    {
      properties: {
        page: {
          size: { width: 12240, height: 15840 },
          margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 }
        }
      },
      headers: {
        default: new Header({
          children: [
            new Paragraph({
              children: [
                new TextRun({
                  text: "VOLUNTEER FLOW — PRIVACY POLICY",
                  bold: true,
                  color: "1F4E79",
                  font: "Arial",
                  size: 18
                })
              ],
              alignment: AlignmentType.CENTER,
              spacing: { after: 100 }
            })
          ]
        })
      },
      footers: {
        default: new Footer({
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [
                new TextRun({ text: "Page ", size: 18 }),
                new TextRun({ children: [PageNumber.CURRENT], size: 18 }),
                new TextRun({ text: " of ", size: 18 }),
                new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 18 })
              ],
              spacing: { before: 100 }
            })
          ]
        })
      },
      children: [
        new Paragraph({
          text: "",
          spacing: { before: 600 }
        }),
        new Paragraph({
          text: "VOLUNTEER FLOW",
          alignment: AlignmentType.CENTER,
          spacing: { after: 100 },
          run: { font: "Arial", bold: true, size: 36, color: "1F4E79" }
        }),
        new Paragraph({
          text: "PRIVACY POLICY",
          alignment: AlignmentType.CENTER,
          spacing: { after: 400 },
          run: { font: "Arial", bold: true, size: 32, color: "1F4E79" }
        }),
        new Paragraph({
          text: "Effective Date: April 9, 2026",
          alignment: AlignmentType.CENTER,
          spacing: { after: 600 },
          run: { font: "Arial", size: 22 }
        }),
        new Paragraph({
          text: "Last Updated: April 9, 2026",
          alignment: AlignmentType.CENTER,
          spacing: { after: 800 },
          run: { font: "Arial", size: 22 }
        }),

        new Paragraph({
          children: [new PageBreak()]
        }),

        createHeading1("1. INTRODUCTION"),
        createParagraph("Volunteer Flow is a multi-tenant Software-as-a-Service (SaaS) platform designed to help nonprofits, educational institutions, and other organizations manage volunteer programs, track volunteer hours, schedule events, and coordinate volunteer activities. This Privacy Policy describes how Volunteer Flow (\"we,\" \"us,\" \"our,\" \"Company\") collects, uses, discloses, and otherwise processes personal information through our platform, website, and services (collectively, the \"Services\")."),
        createParagraph("This Privacy Policy is intended for:"),
        createBulletPoint("Organization representatives (owners, administrators, managers, coordinators, and leaders) who manage volunteer programs"),
        createBulletPoint("Volunteers who participate in volunteer activities coordinated through the platform"),
        createBulletPoint("Internal staff members and employees who use the platform for support, administrative, or operational purposes"),
        createParagraph("As a SaaS platform, Volunteer Flow operates on a multi-tenant architecture. Organizations (nonprofits and other eligible entities) are data controllers responsible for the volunteers in their programs, while Volunteer Flow acts as a data processor. This means that organizations determine what personal information is collected from volunteers, while Volunteer Flow provides the infrastructure and tools to manage that information."),
        createParagraph("Please read this Privacy Policy carefully. By accessing or using Volunteer Flow, you agree to the practices described in this policy. If you do not agree with our privacy practices, please do not use the Services."),

        createHeading1("2. INFORMATION WE COLLECT"),
        createHeading2("2.1 Volunteer Information"),
        createParagraph("When volunteers register for or use the platform, either directly or through their organization's instance, we may collect the following information:"),
        createBulletPoint("Name (first and last name)"),
        createBulletPoint("Email address"),
        createBulletPoint("Phone number"),
        createBulletPoint("Physical location or address"),
        createBulletPoint("Skills and volunteer interests"),
        createBulletPoint("Volunteer hours and activity logs"),
        createBulletPoint("Emergency contact information (name, phone number, relationship to volunteer)"),
        createBulletPoint("Profile avatar or photograph"),
        createBulletPoint("Custom tags or categories assigned by the organization"),
        createBulletPoint("Volunteer status (active, inactive, suspended, etc.)"),
        createBulletPoint("Share tokens for secure portal access"),
        createBulletPoint("Application and onboarding records"),
        createBulletPoint("Training completions and certifications"),
        createBulletPoint("Orientation attendance records"),
        createBulletPoint("Reference check information"),
        createBulletPoint("Waiver signatures and consent records"),
        createBulletPoint("Badge or achievement records"),

        createHeading2("2.2 Organization Information"),
        createParagraph("When organizations sign up for Volunteer Flow, we collect:"),
        createBulletPoint("Organization name"),
        createBulletPoint("Organization email address"),
        createBulletPoint("Phone number"),
        createBulletPoint("Physical address"),
        createBulletPoint("Website URL"),
        createBulletPoint("Tax ID or EIN"),
        createBulletPoint("Organization logo and branding colors"),
        createBulletPoint("Timezone preference"),
        createBulletPoint("Portal settings and customization preferences"),
        createBulletPoint("Checkr API key (for background check integration)"),
        createBulletPoint("Billing and subscription information"),

        createHeading2("2.3 Staff and Administrator Information"),
        createParagraph("For users who have staff or administrative roles within Volunteer Flow or within an organization using Volunteer Flow, we collect:"),
        createBulletPoint("Full name"),
        createBulletPoint("Email address"),
        createBulletPoint("Job title and department (if applicable)"),
        createBulletPoint("User role and permissions level"),
        createBulletPoint("Last login timestamp"),
        createBulletPoint("Login attempt records"),
        createBulletPoint("User creation date and creator ID"),

        createHeading2("2.4 Event and Activity Information"),
        createParagraph("Information related to volunteer events and activities includes:"),
        createBulletPoint("Event title and description"),
        createBulletPoint("Event location and dates/times"),
        createBulletPoint("Event contact information"),
        createBulletPoint("Event images and media"),
        createBulletPoint("Volunteer applications and registrations for events"),
        createBulletPoint("Hours logged and activity records"),
        createBulletPoint("Attendance records and check-ins"),

        createHeading2("2.5 Message and Communication Data"),
        createParagraph("When using our messaging features, we collect:"),
        createBulletPoint("Full message content and attachments"),
        createBulletPoint("Sender and recipient information"),
        createBulletPoint("Message timestamps"),
        createBulletPoint("Read/unread status"),

        createHeading2("2.6 Technical and Session Data"),
        createParagraph("We automatically collect certain technical information when you use our Services:"),
        createBulletPoint("IP address"),
        createBulletPoint("User agent and browser information"),
        createBulletPoint("Device type and operating system"),
        createBulletPoint("Session creation and termination timestamps"),
        createBulletPoint("Session duration"),
        createBulletPoint("Pages visited and features used"),
        createBulletPoint("Click and interaction data"),
        createBulletPoint("Referring URL"),
        createBulletPoint("Crash and error logs"),
        createBulletPoint("Performance metrics"),

        createHeading2("2.7 Billing and Payment Information"),
        createParagraph("For organizations on paid plans, we collect billing-related information:"),
        createBulletPoint("Stripe customer ID"),
        createBulletPoint("Stripe subscription ID"),
        createBulletPoint("PayPal subscription ID (if using PayPal)"),
        createBulletPoint("Current subscription plan and tier"),
        createBulletPoint("Billing cycle dates"),
        createBulletPoint("Invoice records (amount, currency, status, PDF URL)"),
        createParagraph("We do not directly collect credit card numbers, expiration dates, or CVV codes. These payment details are handled by Stripe and PayPal, and are encrypted by those third-party payment processors."),

        createHeading2("2.8 File Upload Information"),
        createParagraph("When files are uploaded to Volunteer Flow, we collect and store:"),
        createBulletPoint("File name"),
        createBulletPoint("File type and MIME type"),
        createBulletPoint("File size"),
        createBulletPoint("User who uploaded the file"),
        createBulletPoint("Upload timestamp"),
        createBulletPoint("Storage path or location"),

        createHeading2("2.9 Cookies and Tracking Technologies"),
        createParagraph("We use cookies and similar tracking technologies to enhance your experience. See Section 7 for detailed information."),

        createHeading1("3. HOW WE USE YOUR INFORMATION"),
        createHeading2("3.1 Providing and Improving Services"),
        createParagraph("We use personal information to:"),
        createBulletPoint("Create and manage user accounts"),
        createBulletPoint("Provide core platform functionality (volunteer management, event scheduling, hour tracking, reporting)"),
        createBulletPoint("Customize and personalize your experience"),
        createBulletPoint("Send transactional emails (password resets, account confirmations, session notifications)"),
        createBulletPoint("Diagnose technical issues and troubleshoot platform problems"),
        createBulletPoint("Develop, test, and improve our Services"),
        createBulletPoint("Analyze usage patterns and platform metrics"),

        createHeading2("3.2 Communication and Support"),
        createParagraph("We use your information to:"),
        createBulletPoint("Respond to your inquiries and support requests"),
        createBulletPoint("Send customer support updates and guidance"),
        createBulletPoint("Provide onboarding assistance for new organizations"),
        createBulletPoint("Send administrative announcements about platform updates or policy changes"),
        createBulletPoint("Facilitate communication between volunteers and organization coordinators"),

        createHeading2("3.3 Security and Fraud Prevention"),
        createParagraph("We use personal information to:"),
        createBulletPoint("Monitor for unauthorized access or suspicious activity"),
        createBulletPoint("Prevent fraud, abuse, and misuse of the platform"),
        createBulletPoint("Enforce our Terms of Service and other agreements"),
        createBulletPoint("Protect the rights and safety of Volunteer Flow, our users, and the public"),
        createBulletPoint("Comply with law enforcement requests and legal obligations"),

        createHeading2("3.4 Background Checks and Volunteer Screening"),
        createParagraph("When an organization integrates Volunteer Flow with Checkr for background checks, we use volunteer personal information (name, email, phone, address) to facilitate background check candidate creation. This enables organizations to perform criminal history checks and other screening activities as permitted by law. Organizations are responsible for obtaining proper consent from volunteers before initiating background checks."),

        createHeading2("3.5 Analytics and Business Intelligence"),
        createParagraph("We use aggregated and anonymized usage data to:"),
        createBulletPoint("Analyze trends and user behavior patterns"),
        createBulletPoint("Measure platform performance and reliability"),
        createBulletPoint("Identify popular features and areas for improvement"),
        createBulletPoint("Prepare internal business reports and analytics"),

        createHeading2("3.6 Billing and Account Management"),
        createParagraph("We use billing information to:"),
        createBulletPoint("Process subscription payments and renewals"),
        createBulletPoint("Track subscription status and plan details"),
        createBulletPoint("Generate invoices and billing statements"),
        createBulletPoint("Monitor payment failures and fraud"),
        createBulletPoint("Enforce billing and subscription terms"),

        createHeading2("3.7 Legal and Compliance"),
        createParagraph("We use personal information to:"),
        createBulletPoint("Comply with applicable laws, regulations, and legal processes"),
        createBulletPoint("Respond to government and law enforcement requests"),
        createBulletPoint("Establish, exercise, or defend legal claims"),
        createBulletPoint("Comply with data protection regulations (GDPR, CCPA, etc.)"),

        new Paragraph({ children: [new PageBreak()] }),

        createHeading1("4. MULTI-TENANT DATA STRUCTURE AND DATA ROLES"),
        createHeading2("4.1 Data Controller vs. Data Processor"),
        createParagraph("Volunteer Flow operates as a multi-tenant platform where each organization has its own isolated instance of the application. Under data protection laws (including GDPR and CCPA):"),
        createBulletPoint("Organizations using Volunteer Flow are data controllers. They determine the purposes and means by which volunteer personal information is collected and processed."),
        createBulletPoint("Volunteer Flow is a data processor. We process personal information on behalf of organizations, according to their instructions, and only for purposes necessary to provide the Services."),
        createParagraph("This means that while Volunteer Flow hosts and manages the data, the organization that manages the volunteer program is responsible for data collection, legal basis for processing, and compliance with data protection obligations to volunteers."),

        createHeading2("4.2 Data Isolation and Segregation"),
        createParagraph("Each organization's data is logically isolated within our multi-tenant architecture. Volunteers from one organization cannot access data from another organization. However, data from all organizations is stored in the same Supabase database infrastructure under Volunteer Flow's control."),
        createBulletPoint("Organization administrators can only access their own organization's volunteer data"),
        createBulletPoint("Volunteers can only view and manage their profile within their associated organization"),
        createBulletPoint("Each organization controls its own data retention, deletion, and access policies"),

        createHeading2("4.3 Volunteer Data Ownership"),
        createParagraph("Volunteers' personal information is managed by the organization that recruited them into the program. The organization determines:"),
        createBulletPoint("What personal information is collected from volunteers"),
        createBulletPoint("How that information is used within the scope of volunteer management"),
        createBulletPoint("Who within the organization has access to volunteer data"),
        createBulletPoint("How long volunteer data is retained"),
        createBulletPoint("Whether personal information is shared with background check providers or other third parties"),
        createParagraph("Volunteers should review the privacy policy of their specific organization for details on how their data is handled by that organization."),

        createHeading2("4.4 Data Processing Agreements"),
        createParagraph("Organizations that fall under GDPR (EU data subjects), CCPA (California residents), or other data protection regulations enter into Data Processing Agreements (DPAs) with Volunteer Flow. These agreements establish the legal framework for data processing, including:"),
        createBulletPoint("Purpose and scope of processing"),
        createBulletPoint("Data types and categories"),
        createBulletPoint("Duration of processing"),
        createBulletPoint("Processor obligations and security standards"),
        createBulletPoint("Sub-processor disclosures"),
        createBulletPoint("Data subject rights and how they are exercised"),
        createBulletPoint("Audit and compliance procedures"),

        createHeading1("5. INTERNAL EMPLOYEE ACCESS AND SUPPORT OPERATIONS"),
        createHeading2("5.1 Authorized Access by Volunteer Flow Staff"),
        createParagraph("Volunteer Flow employs internal staff in various roles, including support agents, onboarding specialists, administrators, and engineers. To provide customer support, troubleshoot technical issues, onboard new organizations, and maintain the platform, authorized Volunteer Flow employees may access organization data and volunteer personal information. These staff members have the following defined roles:"),
        createBulletPoint("Owner — Full access to all platform functionality and organization data"),
        createBulletPoint("Super Admin — Full administrative access across all organizations"),
        createBulletPoint("Admin — Administrative access and can manage staff permissions"),
        createBulletPoint("Manager — Can manage support tickets, organizations, and staff"),
        createBulletPoint("Senior Support — Can view organization data and perform advanced troubleshooting"),
        createBulletPoint("Support Agent — Can view organization data and answer customer questions"),
        createBulletPoint("Onboarding Specialist — Can access organization data to guide new customers through setup"),
        createBulletPoint("Billing Specialist — Can access billing and subscription information"),
        createBulletPoint("Read Only — Can view organization data without making modifications"),
        createParagraph("Access is limited to what is necessary for each employee's job responsibilities. Employees sign confidentiality agreements and are bound by internal policies governing data access."),

        createHeading2("5.2 Support and Troubleshooting Access"),
        createParagraph("When an organization contacts Volunteer Flow support, our support team may need to:"),
        createBulletPoint("View organization settings and configuration"),
        createBulletPoint("Review volunteer data to diagnose issues"),
        createBulletPoint("Check logs and system records for technical problems"),
        createBulletPoint("Test functionality to replicate and resolve issues"),
        createBulletPoint("Access volunteer contact information to coordinate testing or verification"),
        createParagraph("All support access is performed for the purpose of resolving technical issues and improving service delivery. Support staff do not access personal information for any other purpose."),

        createHeading2("5.3 Support Impersonation Mode"),
        createParagraph("Volunteer Flow provides a \"support impersonation mode\" feature that allows authorized support staff to view the platform as if they were an organization administrator. When this feature is used, support staff can:"),
        createBulletPoint("Access the organization's dashboard and volunteer data"),
        createBulletPoint("View volunteer profiles, hours, and event registrations"),
        createBulletPoint("Review organization settings and administrative controls"),
        createBulletPoint("In some cases, take actions on behalf of the organization administrator to resolve issues"),
        createParagraph("Support impersonation mode is strictly limited to authorized personnel and is used only for legitimate support, troubleshooting, and onboarding purposes. Organizations are notified in their support ticket when support impersonation mode is used. This feature is essential for providing effective customer support but means that volunteers' personal information may be viewed by Volunteer Flow support staff."),

        createHeading2("5.4 Comprehensive Audit Logging"),
        createParagraph("All access to organization data by Volunteer Flow staff is logged in the staff_audit_logs table. Every staff action generates an audit record containing:"),
        createBulletPoint("Volunteer Flow staff member ID and name"),
        createBulletPoint("Organization ID being accessed"),
        createBulletPoint("Action category (e.g., 'support', 'troubleshooting', 'onboarding')"),
        createBulletPoint("Specific action type (e.g., 'view volunteer data', 'modify settings')"),
        createBulletPoint("Resource type and ID that was accessed"),
        createBulletPoint("Field-level changes (before and after values for any data modifications)"),
        createBulletPoint("Reason for the access (support ticket reference, issue description, etc.)"),
        createBulletPoint("IP address from which the access occurred"),
        createBulletPoint("Session ID and authentication method"),
        createBulletPoint("Precise timestamp of the action"),
        createParagraph("These audit logs are maintained for compliance purposes and can be reviewed to verify that staff access was appropriate and authorized. Organizations can request audit logs of staff access to their data."),

        createHeading2("5.5 Data Security During Support Access"),
        createParagraph("When support staff access organization data:"),
        createBulletPoint("All access occurs over encrypted HTTPS connections"),
        createBulletPoint("Sessions are authenticated and require valid credentials"),
        createBulletPoint("Session activities are logged with IP addresses and session IDs"),
        createBulletPoint("Sensitive data (passwords, payment information) is masked and not displayed"),
        createBulletPoint("Support staff are trained on data handling and confidentiality"),
        createBulletPoint("Support access is rate-limited to prevent abuse"),
        createBulletPoint("Concurrent login attempts are monitored and flagged"),

        createHeading2("5.6 Limitations on Internal Access"),
        createParagraph("Despite having technical access to organization data, Volunteer Flow staff:"),
        createBulletPoint("Do not access personal information for marketing or promotional purposes"),
        createBulletPoint("Do not share personal information with unauthorized parties"),
        createBulletPoint("Do not use personal information for research or analytics unless anonymized"),
        createBulletPoint("Do not monitor or access data outside of their job responsibilities"),
        createBulletPoint("Are subject to disciplinary action for unauthorized access or misuse of data"),
        createParagraph("Volunteers and organizations should be aware that while Volunteer Flow implements strong access controls and audit logging, the multi-tenant architecture means that Volunteer Flow staff can technically access personal information when necessary to provide services. This is an inherent aspect of using a hosted SaaS platform."),

        createHeading1("6. SHARING WITH THIRD PARTIES"),
        createHeading2("6.1 Overview"),
        createParagraph("Volunteer Flow shares personal information with third-party service providers to operate the platform and deliver the Services. In all cases, we only share the minimum information necessary and require third parties to protect that information with appropriate safeguards."),

        createHeading2("6.2 Stripe Payment Processing"),
        createParagraph("We use Stripe to process subscription payments for organizations on paid plans."),
        createBulletPoint("Data shared: Organization name, email, billing address, invoice amounts, subscription plan details, and customer identifiers"),
        createBulletPoint("Purpose: Payment processing, billing, fraud prevention, and invoice generation"),
        createBulletPoint("Stripe's Privacy Policy: https://stripe.com/privacy"),
        createBulletPoint("We do not share volunteer personal information with Stripe unless an organization chooses to use Stripe for other purposes"),

        createHeading2("6.3 PayPal Payment Processing"),
        createParagraph("Organizations can optionally use PayPal as an alternative payment method."),
        createBulletPoint("Data shared: Organization name, email, billing address, invoice amounts, subscription plan details"),
        createBulletPoint("Purpose: Payment processing and billing"),
        createBulletPoint("PayPal's Privacy Policy: https://www.paypal.com/privacy"),

        createHeading2("6.4 Twilio SMS Messaging"),
        createParagraph("If an organization enables SMS messaging features, we integrate with Twilio to send and receive text messages."),
        createBulletPoint("Data shared: Volunteer phone numbers, message content, message timestamps"),
        createBulletPoint("Purpose: Facilitating SMS communications between organizations and volunteers"),
        createBulletPoint("Twilio's Privacy Policy: https://www.twilio.com/legal/privacy"),
        createBulletPoint("Organizations are responsible for obtaining volunteer consent before sending SMS messages"),

        createHeading2("6.5 Checkr Background Check Integration"),
        createParagraph("When an organization configures Volunteer Flow with Checkr API credentials, we facilitate background check submissions."),
        createBulletPoint("Data shared: Volunteer name, email address, phone number, and physical address"),
        createBulletPoint("Purpose: Creating background check candidates and generating reports to the organization"),
        createBulletPoint("Checkr's Privacy Policy: https://www.checkr.com/privacy"),
        createBulletPoint("Organizations must obtain explicit written consent from volunteers before submitting background checks. Volunteer Flow does not determine whether background checks are appropriate; that is the organization's responsibility."),

        createHeading2("6.6 Supabase Database and File Storage"),
        createParagraph("All data collected through Volunteer Flow is stored in Supabase, a cloud database and authentication platform."),
        createBulletPoint("Data shared: All volunteer data, organization data, event information, messages, files, and session logs"),
        createBulletPoint("Purpose: Database hosting, user authentication, file storage, and backup"),
        createBulletPoint("Supabase's Privacy Policy: https://supabase.com/privacy"),
        createBulletPoint("Supabase is a data processor and maintains strict data security standards. Data is encrypted in transit and at rest."),
        createBulletPoint("Supabase servers are located in the United States and other regions depending on customer configuration"),

        createHeading2("6.7 Sentry Error Tracking and Session Replay"),
        createParagraph("We use Sentry to monitor application errors, performance issues, and user sessions."),
        createBulletPoint("Data shared: Error logs, stack traces, user session data, IP addresses, user agent information, page URLs, and click events"),
        createBulletPoint("Sampling: Sentry captures 10% of normal sessions and 100% of sessions where errors occur"),
        createBulletPoint("PII Masking: Sentry has PII masking enabled, which redacts common patterns of sensitive data (emails, phone numbers, credit card numbers)"),
        createBulletPoint("Purpose: Debugging application issues, monitoring platform stability, and improving user experience"),
        createBulletPoint("Sentry's Privacy Policy: https://sentry.io/privacy/"),
        createBulletPoint("While Sentry does not intentionally capture personal information, session replay may include page context that could reveal information about volunteers or organizations"),

        createHeading2("6.8 Vercel Analytics and Speed Insights"),
        createParagraph("We use Vercel's analytics and performance monitoring tools to analyze user behavior and website performance."),
        createBulletPoint("Data shared: Page views, user interactions, performance metrics, device type, browser information, referring URL, and general location information"),
        createBulletPoint("Purpose: Understanding how users interact with the platform, measuring performance, and identifying improvement opportunities"),
        createBulletPoint("Vercel's Privacy Policy: https://vercel.com/privacy"),
        createBulletPoint("Vercel analytics data is anonymized and does not include personally identifiable volunteer information"),

        createHeading2("6.9 No Selling of Personal Information"),
        createParagraph("Volunteer Flow does not sell, rent, or trade personal information for money or other valuable consideration. We do not share personal information with data brokers or marketing networks. Sharing with the third parties listed above is strictly for operational purposes related to providing the Services."),

        createHeading2("6.10 Service Providers and Subcontractors"),
        createParagraph("We may disclose personal information to service providers and contractors who assist us with business operations, including:"),
        createBulletPoint("Cloud infrastructure providers"),
        createBulletPoint("Customer support platforms"),
        createBulletPoint("Payment processing companies"),
        createBulletPoint("Analytics providers"),
        createBulletPoint("Security and compliance consultants"),
        createParagraph("All service providers are contractually bound to use personal information only for the purposes described and to maintain appropriate safeguards."),

        createHeading2("6.11 Legal Requirements and Law Enforcement"),
        createParagraph("We may disclose personal information without further notice if:"),
        createBulletPoint("Required by law, legal process, or government request"),
        createBulletPoint("Necessary to enforce our Terms of Service and other agreements"),
        createBulletPoint("Necessary to protect the safety, rights, or property of Volunteer Flow, our users, or the public"),
        createBulletPoint("Necessary to detect, prevent, or address fraud, security issues, or technical problems"),
        createParagraph("In cases where we receive a legal request for personal information, we will provide notice to the affected individual unless prohibited by law."),

        createHeading2("6.12 Business Transfers"),
        createParagraph("If Volunteer Flow is involved in a merger, acquisition, bankruptcy, or sale of assets, personal information may be transferred as part of that transaction. We will provide notice of such change and any choices you may have regarding your personal information."),

        new Paragraph({ children: [new PageBreak()] }),

        createHeading1("7. COOKIES AND TRACKING TECHNOLOGIES"),
        createHeading2("7.1 Types of Cookies Used"),
        createHeading2("7.1.1 Authentication Cookies"),
        createParagraph("We use JWT (JSON Web Token) authentication cookies to maintain your login session."),
        createBulletPoint("Cookie Name: Typically 'auth', 'jwt', or similar"),
        createBulletPoint("Type: HTTP-only, Secure (in production)"),
        createBulletPoint("Expiration: 7 days from login"),
        createBulletPoint("Purpose: Authenticating users and maintaining session state"),
        createBulletPoint("Content: Encrypted user ID, role, organization ID, and session information"),
        createParagraph("These cookies are essential for the platform to function. Without them, you cannot remain logged in."),

        createHeading2("7.1.2 Analytics Cookies"),
        createParagraph("Vercel Analytics and Speed Insights place cookies to track user behavior and measure website performance."),
        createBulletPoint("Purpose: Analyzing how users interact with the platform, page load times, and feature usage"),
        createBulletPoint("Retention: Typically 30 days to 1 year depending on Vercel's retention policies"),
        createBulletPoint("Third Party: Managed by Vercel"),

        createHeading2("7.1.3 Session Replay Cookies"),
        createParagraph("Sentry may place cookies to enable session replay functionality."),
        createBulletPoint("Purpose: Recording user interactions to understand and debug technical issues"),
        createBulletPoint("Sampling: 10% of normal sessions, 100% of error sessions"),
        createBulletPoint("Retention: Session-based, typically deleted after 24-72 hours"),
        createBulletPoint("Third Party: Managed by Sentry"),

        createHeading2("7.2 Real-Time Communication Cookies"),
        createParagraph("Socket.IO real-time connections may use cookies to maintain persistent connections for notifications and live updates."),
        createBulletPoint("Purpose: Enabling real-time communication between the platform and your browser"),
        createBulletPoint("Expiration: Session-based (cleared when browser closes)"),

        createHeading2("7.3 Third-Party Cookies"),
        createParagraph("Our analytics and error tracking partners may place cookies on your device. These providers are:"),
        createBulletPoint("Vercel (analytics, speed insights)"),
        createBulletPoint("Sentry (error tracking and session replay)"),
        createParagraph("You can review their privacy policies to understand their cookie practices."),

        createHeading2("7.4 Managing Cookies"),
        createParagraph("You can control cookies through your browser settings:"),
        createBulletPoint("Most browsers allow you to refuse cookies or alert you when a cookie is being sent"),
        createBulletPoint("You can typically view and delete cookies from your browser settings"),
        createBulletPoint("Be aware that disabling cookies may limit your ability to use Volunteer Flow"),
        createParagraph("To opt out of Vercel Analytics, visit: https://vercel.com/docs/analytics/privacy"),
        createParagraph("To opt out of Sentry session replay: You can adjust Sentry settings in your browser's developer console or contact support."),

        createHeading2("7.5 Do Not Track Signals"),
        createParagraph("Some browsers include a \"Do Not Track\" (DNT) feature. We do not currently respond to DNT signals, but may choose to do so in the future. If you enable DNT in your browser, it will not prevent us from collecting analytics data through our current methods. You can still use cookie controls to limit tracking."),

        createHeading2("7.6 Pixel Tags and Web Beacons"),
        createParagraph("We may use pixel tags and web beacons (small images embedded in pages) to measure engagement and track conversions. These work similarly to cookies and can be controlled through your browser settings."),

        createHeading1("8. DATA RETENTION"),
        createHeading2("8.1 Default Data Retention"),
        createParagraph("By default, Volunteer Flow retains personal information for as long as your account is active or as long as needed to provide the Services."),

        createHeading2("8.2 Organization-Configurable Retention"),
        createParagraph("Organizations can configure custom data retention policies through their Volunteer Flow settings. These policies may include:"),
        createBulletPoint("Automatic deletion of inactive volunteer records after a specified period"),
        createBulletPoint("Retention periods for volunteer hours, event registrations, and training records"),
        createBulletPoint("Automatic purging of old audit logs and activity records"),
        createBulletPoint("Retention of deleted volunteer data in archives for a limited period before permanent deletion"),
        createParagraph("Organizations are responsible for setting appropriate retention policies and complying with their own data minimization obligations."),

        createHeading2("8.3 Specific Retention Periods"),
        createBulletPoint("Volunteer profiles: Retained while active; deleted upon volunteer removal or account closure (subject to organization's retention policy)"),
        createBulletPoint("Hours and activity logs: Retained according to organization settings (typically 1-7 years for compliance purposes)"),
        createBulletPoint("Event records: Retained indefinitely unless organization configures deletion"),
        createBulletPoint("Staff audit logs: Retained for minimum 1 year for security and compliance purposes"),
        createBulletPoint("Session logs and IP addresses: Retained for 30 days to 1 year"),
        createBulletPoint("Backup data: Retained according to our disaster recovery procedures (typically 30-90 days)"),
        createBulletPoint("Billing records and invoices: Retained for minimum 7 years for tax and accounting purposes"),
        createBulletPoint("Authentication cookies: 7 days from login (session-based)"),
        createBulletPoint("Analytics data: Retained according to Vercel and Sentry retention policies (typically 30 days to 1 year)"),

        createHeading2("8.4 Deletion of Account Data"),
        createParagraph("When an organization closes its account or deletes a volunteer record:"),
        createBulletPoint("Data is marked as deleted and removed from active user interfaces"),
        createBulletPoint("Data may be retained in backups for up to 90 days"),
        createBulletPoint("After the backup retention period, data is permanently deleted from live and backup systems"),
        createBulletPoint("Billing records may be retained longer for legal and tax purposes"),
        createParagraph("Organizations that are data controllers must comply with their own legal obligations regarding data deletion and retention."),

        createHeading2("8.5 Right to Request Deletion"),
        createParagraph("Volunteers and organization representatives can request deletion of personal information by contacting their organization or Volunteer Flow support. Deletion is subject to:"),
        createBulletPoint("Legal or regulatory requirements to retain data"),
        createBulletPoint("Ongoing legal or disputes"),
        createBulletPoint("Legitimate business purposes such as fraud prevention"),
        createBulletPoint("The organization's data retention policies"),

        createHeading2("8.6 Anonymization and Aggregation"),
        createParagraph("After data retention periods expire, we may retain anonymized or aggregated data for analytics, research, and business intelligence purposes. Anonymized data cannot be used to identify individuals and is not subject to personal data retention requirements."),

        createHeading1("9. SECURITY"),
        createHeading2("9.1 Security Measures"),
        createParagraph("Volunteer Flow implements comprehensive security measures to protect personal information from unauthorized access, alteration, and destruction:"),

        createHeading2("9.1.1 Encryption"),
        createBulletPoint("All data transmitted between your browser and our servers is encrypted using HTTPS (TLS/SSL)"),
        createBulletPoint("Passwords are hashed using bcrypt with salt before storage; we do not store plaintext passwords"),
        createBulletPoint("Sensitive data at rest (PII, payment info) is encrypted in our Supabase database"),
        createBulletPoint("API keys and tokens are encrypted and masked in logs"),

        createHeading2("9.1.2 Authentication and Access Control"),
        createBulletPoint("All users must authenticate with valid credentials (email/password or SSO)"),
        createBulletPoint("HTTP-only, Secure cookies prevent JavaScript access to authentication tokens"),
        createBulletPoint("Role-based access control (RBAC) limits what data each user can access"),
        createBulletPoint("Multi-factor authentication (2FA) is available and recommended for administrators"),
        createBulletPoint("IP allowlisting can be configured to restrict access by IP address"),

        createHeading2("9.1.3 Session Security"),
        createBulletPoint("Sessions are unique per login and tied to IP address and user agent"),
        createBulletPoint("Sessions timeout after 7 days of inactivity"),
        createBulletPoint("All session activity is logged with timestamps, IP addresses, and actions"),
        createBulletPoint("Concurrent login attempts are monitored and rate-limited"),

        createHeading2("9.1.4 Rate Limiting and Abuse Prevention"),
        createBulletPoint("Login attempts are rate-limited to prevent brute force attacks"),
        createBulletPoint("API endpoints are rate-limited to prevent abuse"),
        createBulletPoint("CAPTCHA or other verification may be triggered after failed login attempts"),
        createBulletPoint("Suspicious activity patterns trigger additional verification"),

        createHeading2("9.1.5 Audit Logging"),
        createBulletPoint("All access to personal information is logged (see Section 5.4 for staff access details)"),
        createBulletPoint("Audit logs include user ID, action type, resource accessed, timestamp, IP address, and session ID"),
        createBulletPoint("Audit logs are retained for compliance and security investigation purposes"),

        createHeading2("9.1.6 Infrastructure Security"),
        createBulletPoint("The platform runs on Supabase, a security-focused cloud platform"),
        createBulletPoint("Regular security patching and updates are applied"),
        createBulletPoint("Firewalls and network segmentation restrict unauthorized access"),
        createBulletPoint("Intrusion detection systems monitor for suspicious activity"),

        createHeading2("9.1.7 Data Backup and Disaster Recovery"),
        createBulletPoint("Regular automated backups are performed to protect against data loss"),
        createBulletPoint("Backups are encrypted and stored in secure locations"),
        createBulletPoint("Disaster recovery procedures are tested regularly"),

        createHeading2("9.1.8 Third-Party Security"),
        createBulletPoint("Third-party vendors (Stripe, PayPal, Twilio, Checkr, Sentry) implement their own security measures"),
        createBulletPoint("Service agreements require vendors to maintain appropriate security standards"),
        createBulletPoint("We periodically review third-party security practices"),

        createHeading2("9.2 Security Limitations"),
        createParagraph("While we implement strong security measures, no system is completely secure. We cannot guarantee absolute protection against:"),
        createBulletPoint("Sophisticated cyberattacks or zero-day exploits"),
        createBulletPoint("Insider threats from authorized personnel"),
        createBulletPoint("Physical theft of servers or infrastructure"),
        createBulletPoint("Compromised credentials or phishing attacks targeting users"),

        createHeading2("9.3 Data Breach Notification"),
        createParagraph("If we become aware of a security breach that affects personal information, we will:"),
        createBulletPoint("Notify affected users and organizations without unreasonable delay"),
        createBulletPoint("Provide information about the breach, data affected, and recommended actions"),
        createBulletPoint("Comply with notification requirements under applicable laws (GDPR, CCPA, state laws, etc.)"),
        createBulletPoint("Cooperate with regulatory authorities and law enforcement as needed"),
        createBulletPoint("Implement remedial measures to prevent recurrence"),

        createHeading2("9.4 Security Incident Response"),
        createParagraph("Volunteer Flow maintains a security incident response plan to address potential breaches or security incidents:"),
        createBulletPoint("Immediate containment to prevent further unauthorized access"),
        createBulletPoint("Forensic investigation to determine scope and impact"),
        createBulletPoint("Notification to affected parties as required by law"),
        createBulletPoint("Remediation and recovery procedures"),
        createBulletPoint("Post-incident review to identify improvements"),

        new Paragraph({ children: [new PageBreak()] }),

        createHeading1("10. CHILDREN'S PRIVACY"),
        createHeading2("10.1 No Intentional Collection from Children"),
        createParagraph("Volunteer Flow is not designed for or directed toward children under the age of 13 (\"Children\" under the U.S. Children's Online Privacy Protection Act, COPPA). We do not intentionally collect personal information from Children."),

        createHeading2("10.2 No Age Verification"),
        createParagraph("Important: Volunteer Flow does not currently implement age verification mechanisms. This means that:"),
        createBulletPoint("Volunteers under 13 years old could potentially create accounts or have data collected"),
        createBulletPoint("Organizations may not be aware that they are collecting data from minors"),
        createBulletPoint("Organizations are responsible for obtaining appropriate parental or guardian consent before collecting information from minors"),
        createParagraph("If your organization enrolls volunteers under 13 years old, you must obtain documented parental or legal guardian consent before collecting their personal information. This is the organization's legal responsibility."),

        createHeading2("10.3 Parental Consent Recommendations"),
        createParagraph("We recommend that organizations:"),
        createBulletPoint("Clearly disclose in their own privacy policies that they may collect information from volunteers under 13"),
        createBulletPoint("Obtain written parental consent from parents or legal guardians"),
        createBulletPoint("Use email or other verifiable consent mechanisms"),
        createBulletPoint("Provide parents with access to their child's information and ability to request deletion"),
        createBulletPoint("Limit collection to information reasonably necessary for volunteer activities"),
        createBulletPoint("Not use minors' information for marketing or analytics purposes"),

        createHeading2("10.4 If We Learn a Minor's Information Was Collected"),
        createParagraph("If Volunteer Flow becomes aware that a minor under 13 has created an account or had personal information collected without proper parental consent, we will:"),
        createBulletPoint("Notify the organization and the minor's parent or guardian"),
        createBulletPoint("Provide the parent/guardian the ability to access the minor's information"),
        createBulletPoint("Delete the minor's account and personal information upon request (absent legitimate business reasons)"),
        createBulletPoint("Take steps to prevent further collection from the minor"),

        createHeading2("10.5 Teens and Young Adults"),
        createParagraph("Volunteers aged 13-17 may use Volunteer Flow if:"),
        createBulletPoint("Their parent or guardian has consented to their participation"),
        createBulletPoint("The organization has obtained consent from the teen's parent or guardian"),
        createBulletPoint("The organization's own privacy practices comply with laws protecting minors"),
        createParagraph("Organizations must ensure they comply with any applicable state or local laws regarding minors and volunteer activities."),

        createHeading2("10.6 Volunteer Flow's Obligations"),
        createParagraph("Volunteer Flow commits to:"),
        createBulletPoint("Removing any personal information from Children when we learn about it (upon request by parent/guardian or organization)"),
        createBulletPoint("Not using Children's information for marketing or behavioral tracking"),
        createBulletPoint("Providing a mechanism for parents/guardians to request access to or deletion of their child's information"),
        createBulletPoint("Complying with COPPA, FERPA, and other applicable laws protecting minors"),

        createHeading1("11. YOUR PRIVACY RIGHTS"),
        createHeading2("11.1 General Rights"),
        createParagraph("Depending on your jurisdiction, you may have the following rights regarding your personal information:"),

        createHeading2("11.1.1 Right to Access"),
        createParagraph("You have the right to request a copy of the personal information we hold about you. You can access much of this information directly through your Volunteer Flow account or by contacting your organization administrator."),

        createHeading2("11.1.2 Right to Correction"),
        createParagraph("You have the right to correct or update personal information that is inaccurate or incomplete. You can update your profile information directly through Volunteer Flow. For information maintained by your organization, contact your administrator."),

        createHeading2("11.1.3 Right to Deletion"),
        createParagraph("You may request deletion of your personal information, subject to our obligations to retain data for legal, tax, or business purposes. Deletion is subject to your organization's data retention policies and any legal holds."),

        createHeading2("11.1.4 Right to Data Portability"),
        createParagraph("You may request that we provide your personal information in a portable, machine-readable format so you can transfer it to another service. Contact support for a data export."),

        createHeading2("11.1.5 Right to Objection"),
        createParagraph("You may object to:"),
        createBulletPoint("Processing of your data for marketing purposes"),
        createBulletPoint("Automated decision-making that affects you"),
        createBulletPoint("Processing based on legitimate interests (under GDPR)"),

        createHeading2("11.1.6 Right to Withdraw Consent"),
        createParagraph("If we are processing your data based on your consent, you may withdraw that consent at any time. Withdrawal does not affect the lawfulness of processing before withdrawal."),

        createHeading2("11.2 How to Exercise Your Rights"),
        createParagraph("To exercise any of these rights, contact:"),
        createParagraph("[CONTACT EMAIL]"),
        createParagraph("[COMPANY ADDRESS]"),
        createParagraph("Include your name, organization, and specific request. We will respond to your request within 30 days or as required by law. We may request additional information to verify your identity."),

        createHeading2("11.3 Right to Lodge a Complaint"),
        createParagraph("If you believe your privacy rights have been violated, you have the right to lodge a complaint with your supervisory authority or data protection regulator. Contact information for data protection authorities:"),
        createBulletPoint("EU: Contact your national data protection authority (https://ec.europa.eu/justice/article-29/structure/data-protection-authorities/index_en.htm)"),
        createBulletPoint("California: California Attorney General (https://oag.ca.gov/privacy)"),
        createBulletPoint("Other States: Contact your state's Attorney General or privacy regulator"),

        createHeading1("12. GDPR COMPLIANCE (EUROPEAN UNION)"),
        createHeading2("12.1 GDPR Applicability"),
        createParagraph("If you are located in the European Union or processing personal information of EU residents, the General Data Protection Regulation (GDPR) applies. This section describes how Volunteer Flow complies with GDPR."),

        createHeading2("12.2 Legal Basis for Processing"),
        createParagraph("Volunteer Flow processes personal information based on the following legal bases under GDPR:"),
        createBulletPoint("Contract Performance: Processing necessary to provide Volunteer Flow Services to the organization"),
        createBulletPoint("Legal Obligation: Processing required by applicable laws or regulations"),
        createBulletPoint("Legitimate Interests: Processing necessary for fraud prevention, security, and platform operation"),
        createBulletPoint("Consent: When volunteers explicitly consent to specific processing activities"),
        createParagraph("Organizations using Volunteer Flow (as data controllers) must determine and document their own legal basis for collecting volunteer personal information."),

        createHeading2("12.3 Data Processing Agreements (DPA)"),
        createParagraph("For organizations processing EU personal information, Volunteer Flow provides a Data Processing Agreement that includes:"),
        createBulletPoint("Details of personal data and processing scope"),
        createBulletPoint("Duration of processing"),
        createBulletPoint("Type and category of data subjects"),
        createBulletPoint("Processor obligations and security standards"),
        createBulletPoint("Sub-processor information and approval mechanisms"),
        createBulletPoint("Data subject rights (access, correction, deletion, portability, objection)"),
        createBulletPoint("Audit and inspection rights"),
        createBulletPoint("Assistance with compliance obligations"),
        createParagraph("Organizations can request the DPA by contacting [CONTACT EMAIL]."),

        createHeading2("12.4 Data Subject Rights Under GDPR"),
        createParagraph("EU residents have the following rights:"),
        createBulletPoint("Right to Access: Obtain a copy of personal data"),
        createBulletPoint("Right to Rectification: Correct inaccurate data"),
        createBulletPoint("Right to Erasure: Request deletion (\"right to be forgotten\")"),
        createBulletPoint("Right to Restrict Processing: Limit how data is used"),
        createBulletPoint("Right to Data Portability: Receive data in portable format"),
        createBulletPoint("Right to Object: Object to processing for direct marketing or legitimate interests"),
        createBulletPoint("Rights Related to Automated Decision-Making: Not be subject to automated decisions with legal effect without human review"),
        createParagraph("To exercise these rights, contact your organization administrator or Volunteer Flow support."),

        createHeading2("12.5 International Data Transfers"),
        createParagraph("Volunteer Flow is headquartered in the United States. When EU personal information is transferred outside the EU:"),
        createBulletPoint("Transfers are authorized under standard contractual clauses (SCCs)"),
        createBulletPoint("We maintain appropriate safeguards to protect data in transit and storage"),
        createBulletPoint("Sub-processors (Supabase, Stripe, Sentry, etc.) are subject to the same transfer agreements"),
        createBulletPoint("We assist organizations with transfer impact assessments if required"),

        createHeading2("12.6 Data Protection Officer (DPO)"),
        createParagraph("Volunteer Flow has appointed a Data Protection Officer to oversee GDPR compliance. For privacy concerns or GDPR-related inquiries, contact:"),
        createParagraph("[CONTACT EMAIL]"),

        createHeading2("12.7 Special Categories of Data"),
        createParagraph("Volunteer Flow does not intentionally collect special categories of personal data (racial or ethnic origin, political opinions, religious beliefs, trade union membership, genetic data, biometric data, health data, sex life data) unless:"),
        createBulletPoint("An organization explicitly collects this information for volunteer screening or role requirements"),
        createBulletPoint("Appropriate legal basis and consent are documented"),
        createBulletPoint("Processing is limited to necessary purposes"),
        createParagraph("Organizations must comply with GDPR Article 9 requirements when collecting special category data."),

        createHeading1("13. CALIFORNIA PRIVACY RIGHTS (CCPA/CPRA)"),
        createHeading2("13.1 Applicability"),
        createParagraph("The California Consumer Privacy Act (CCPA) and California Privacy Rights Act (CPRA) apply if you are a California resident or if your personal information is collected by Volunteer Flow while you are in California."),

        createHeading2("13.2 Categories of Personal Information Collected"),
        createParagraph("In the past 12 months, Volunteer Flow has collected the following categories of personal information:"),
        createBulletPoint("Identifiers: name, email, phone number, IP address, account ID"),
        createBulletPoint("Personal information: address, emergency contact information, volunteer skills"),
        createBulletPoint("Commercial information: billing address, subscription plan, payment history"),
        createBulletPoint("Biometric information: avatar/profile photograph (if applicable)"),
        createBulletPoint("Internet activity: pages visited, clicks, sessions, interaction data"),
        createBulletPoint("Geolocation data: location information based on IP or manually provided address"),
        createBulletPoint("Professional information: job title, department, role, volunteer hours"),
        createBulletPoint("Education information: training records, certifications, completions"),
        createBulletPoint("Inferences: preferences, volunteer history, skill assessments"),

        createHeading2("13.3 Use of Personal Information"),
        createParagraph("We use California residents' personal information for the purposes described in Section 3 of this policy, including:"),
        createBulletPoint("Providing and improving services"),
        createBulletPoint("Personalizing experience"),
        createBulletPoint("Communications and support"),
        createBulletPoint("Security and fraud prevention"),
        createBulletPoint("Analytics and business intelligence"),
        createBulletPoint("Compliance with legal obligations"),

        createHeading2("13.4 California Consumer Rights"),
        createParagraph("California residents have the following rights under CCPA/CPRA:"),

        createHeading2("13.4.1 Right to Know"),
        createParagraph("You have the right to request what personal information we have collected about you, the sources of that information, and how we use it."),

        createHeading2("13.4.2 Right to Delete"),
        createParagraph("You have the right to request deletion of personal information we have collected from you, subject to exceptions for legal obligations, fraud prevention, and other legitimate business purposes."),

        createHeading2("13.4.3 Right to Correct"),
        createParagraph("You have the right to correct inaccurate personal information."),

        createHeading2("13.4.4 Right to Opt-Out"),
        createParagraph("You have the right to opt out of:"),
        createBulletPoint("Sale or sharing of personal information (we do not currently sell or share personal information)"),
        createBulletPoint("Targeted advertising (we do not use personal information for targeted advertising)"),
        createBulletPoint("Automated decision-making with legal effect"),

        createHeading2("13.4.5 Right to Non-Discrimination"),
        createParagraph("We will not discriminate against you for exercising your privacy rights by denying goods or services, charging different prices or rates, providing different quality of service, or suggesting that such treatment would occur."),

        createHeading2("13.5 How to Exercise California Rights"),
        createParagraph("To submit a request to know, delete, or correct your personal information, contact:"),
        createParagraph("[CONTACT EMAIL]"),
        createParagraph("[COMPANY ADDRESS]"),
        createParagraph("We will verify your identity before processing your request and respond within 45 calendar days. You may authorize an agent to submit requests on your behalf with proper documentation."),

        createHeading2("13.6 Do Not Sell or Share My Personal Information"),
        createParagraph("Volunteer Flow does not sell or share personal information for cross-context behavioral advertising or in exchange for money. You have the right to request that we not sell or share your information, though we do not currently engage in these practices."),

        createHeading2("13.7 CPRA Sensitive Personal Information"),
        createParagraph("Under CPRA, certain categories of information are designated as sensitive. Volunteer Flow may process sensitive personal information including:"),
        createBulletPoint("Social security numbers (if provided for employment purposes)"),
        createBulletPoint("Payment information (processed by Stripe/PayPal)"),
        createBulletPoint("Account login credentials (passwords, hashed and encrypted)"),
        createBulletPoint("Precise geolocation data (from provided address)"),
        createBulletPoint("Health or genetic information (if voluntarily provided)"),
        createParagraph("We limit use of sensitive personal information to purposes necessary to provide services and comply with legal obligations."),

        new Paragraph({ children: [new PageBreak()] }),

        createHeading1("14. OTHER STATE PRIVACY LAWS"),
        createHeading2("14.1 Multi-State Compliance"),
        createParagraph("In addition to CCPA/CPRA, other U.S. states have enacted privacy laws. Volunteer Flow complies with privacy laws in:"),
        createBulletPoint("Colorado (Colorado Privacy Act)"),
        createBulletPoint("Connecticut (Connecticut Data Privacy Act)"),
        createBulletPoint("Delaware (Delaware Personal Data Privacy Act)"),
        createBulletPoint("Illinois (Illinois BIPA for biometric data)"),
        createBulletPoint("New York (New York SHIELD Act for data breaches)"),
        createBulletPoint("Utah (Utah Consumer Privacy Act)"),
        createBulletPoint("Virginia (Virginia Consumer Data Protection Act)"),
        createBulletPoint("And other states with similar requirements"),

        createHeading2("14.2 Resident Rights"),
        createParagraph("If you are a resident of a state with a privacy law, you generally have similar rights to California residents, including:"),
        createBulletPoint("Right to know what personal information is collected"),
        createBulletPoint("Right to access, delete, and correct personal information"),
        createBulletPoint("Right to opt-out of sales, sharing, or targeted advertising"),
        createBulletPoint("Right to non-discrimination for exercising privacy rights"),

        createHeading2("14.3 How to Exercise Rights"),
        createParagraph("To exercise privacy rights under state privacy laws, submit requests to:"),
        createParagraph("[CONTACT EMAIL]"),
        createParagraph("[COMPANY ADDRESS]"),
        createParagraph("We will respond within timeframes specified by your state's law, typically 30-45 days."),

        createHeading1("15. CONTACT INFORMATION"),
        createHeading2("15.1 Privacy Questions and Requests"),
        createParagraph("If you have questions about this Privacy Policy or want to exercise your privacy rights, contact:"),
        createParagraph("Email: [CONTACT EMAIL]"),
        createParagraph("Mailing Address: [COMPANY ADDRESS]"),
        createParagraph("We will respond to inquiries and requests within 30 days or as required by law."),

        createHeading2("15.2 Support and Troubleshooting"),
        createParagraph("For technical support or account-related issues, visit our support portal or contact your organization administrator."),

        createHeading2("15.3 Report a Data Breach"),
        createParagraph("If you believe your personal information has been compromised or accessed without authorization, contact [CONTACT EMAIL] immediately."),

        createHeading2("15.4 Data Protection Officer"),
        createParagraph("For GDPR-related inquiries and data protection compliance, contact our Data Protection Officer at:"),
        createParagraph("[CONTACT EMAIL]"),

        createHeading1("16. CHANGES TO THIS PRIVACY POLICY"),
        createHeading2("16.1 Policy Updates"),
        createParagraph("Volunteer Flow may update this Privacy Policy periodically to reflect changes in our practices, technology, legal requirements, or other factors. When we make material changes, we will:"),
        createBulletPoint("Update the \"Last Updated\" date at the top of this policy"),
        createBulletPoint("Notify users by email or through the platform dashboard"),
        createBulletPoint("Provide a notice period (typically 30 days) before changes take effect, unless required by law to change immediately"),
        createBulletPoint("Seek consent for any material changes that affect how we process personal information"),

        createHeading2("16.2 Your Acceptance"),
        createParagraph("By continuing to use Volunteer Flow after changes become effective, you accept the updated Privacy Policy. If you disagree with changes, you may discontinue use of the platform and request deletion of your account."),

        createHeading2("16.3 Version History"),
        createParagraph("Previous versions of this Privacy Policy are available upon request. Contact [CONTACT EMAIL] to view earlier versions."),

        createHeading1("17. ADDITIONAL NOTICES"),
        createHeading2("17.1 Third-Party Links"),
        createParagraph("Volunteer Flow may contain links to third-party websites, services, and applications. This Privacy Policy applies only to Volunteer Flow and not to third-party sites or services. We are not responsible for the privacy practices of third-party providers. Please review their privacy policies before providing personal information."),

        createHeading2("17.2 Data Ownership"),
        createParagraph("Organizations that use Volunteer Flow own the personal information they provide to the platform. Volunteer Flow does not claim ownership of this data. We act as a data processor on behalf of organizations that are data controllers."),

        createHeading2("17.3 Organizational Responsibility"),
        createParagraph("Organizations using Volunteer Flow remain responsible for:"),
        createBulletPoint("Collecting personal information lawfully and with appropriate consent"),
        createBulletPoint("Providing their own privacy notices to volunteers"),
        createBulletPoint("Complying with data protection laws and regulations"),
        createBulletPoint("Responding to volunteer requests for data access and deletion"),
        createBulletPoint("Ensuring appropriate consent for background checks and third-party sharing"),
        createBulletPoint("Training staff on data handling and privacy"),

        createHeading2("17.4 Volunteer Responsibility"),
        createParagraph("Volunteers using Volunteer Flow agree to:"),
        createBulletPoint("Provide accurate and complete information"),
        createBulletPoint("Keep password and authentication credentials confidential"),
        createBulletPoint("Report security incidents or unauthorized access immediately"),
        createBulletPoint("Comply with the organization's privacy and data handling policies"),

        createHeading2("17.5 No Guarantees"),
        createParagraph("While we take privacy seriously and implement strong security measures, we cannot guarantee that personal information will never be accessed, used, or disclosed in ways inconsistent with this Privacy Policy. By using Volunteer Flow, you acknowledge that you are accepting this risk."),

        createHeading2("17.6 Governing Law"),
        createParagraph("This Privacy Policy is governed by the laws of the State of New York, United States, without regard to its conflict of law provisions. However, privacy rights under GDPR, CCPA, and other state privacy laws will be applied according to their respective jurisdictions."),

        createHeading2("17.7 Entire Agreement"),
        createParagraph("This Privacy Policy, together with our Terms of Service and any Data Processing Agreement, constitutes the entire agreement regarding privacy and data protection. If any provision is found to be unenforceable, the remaining provisions will continue in effect."),

        new Paragraph({
          text: "",
          spacing: { before: 400 }
        }),
        new Paragraph({
          text: "END OF PRIVACY POLICY",
          alignment: AlignmentType.CENTER,
          spacing: { before: 200 },
          run: { bold: true, font: "Arial", size: 22 }
        }),
        new Paragraph({
          text: "Effective as of April 9, 2026",
          alignment: AlignmentType.CENTER,
          spacing: { after: 600 },
          run: { font: "Arial", size: 20 }
        })
      ]
    }
  ]
});

// Create directory if it doesn't exist
fs.mkdirSync('./legal', { recursive: true });

// Generate and save document
Packer.toBuffer(doc).then(buffer => {
  const outputPath = path.join('./legal', 'PrivacyPolicy.docx');
  fs.writeFileSync(outputPath, buffer);
  console.log('Privacy Policy generated successfully at: ' + outputPath);

  // Verify file exists
  const stats = fs.statSync(outputPath);
  console.log('File size: ' + (stats.size / 1024).toFixed(2) + ' KB');
  console.log('Document ready for legal review.');
}).catch(err => {
  console.error('Error generating Privacy Policy:', err);
});
