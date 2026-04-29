export type PlanId = 'launch' | 'flow' | 'impact';
export type BillingCycle = 'monthly' | 'yearly';
export type AddOnId =
  | 'custom_branding'
  | 'extra_admins';

export type FeatureKey =
  | 'admin_users'
  | 'volunteers'
  | 'events'
  | 'email_notifications'
  | 'sms_messaging'
  | 'sms_credits'
  | 'automated_reminders'
  | 'message_templates'
  | 'csv_export'
  | 'mobile_app'
  | 'event_notifications'
  | 'custom_branding'
  | 'group_registration'
  | 'applicant_vetting'
  | 'hours_tracking'
  | 'file_attachments'
  | 'file_library'
  | 'data_import'
  | 'role_permissions'
  | 'leader_user_type'
  | 'job_notifications'
  | 'shift_permissions'
  | 'credentials_badges'
  | 'api_access'
  | 'white_labeling'
  | 'sso_saml'
  | 'audit_logs'
  | 'priority_support'
  | 'custom_integrations'
  | 'sla_guarantee'
  | 'qr_codes'
  | 'surveys'
  | 'qr_analytics'
  | 'locations'
  | 'waivers'
  | 'shift_swapping'
  | 'programs'
  | 'incidents'
  | 'announcements'
  | 'integrations_flow'
  | 'background_checks_direct'
  | 'conflict_detection'
  | 'ai_matching'
  | 'ai_messaging'
  | 'ai_reports'
  | 'workflow_automation'
  | 'advanced_analytics'
  | 'ai_insights'
  // ── Phase 3: Compliance & Security ────────────────────────────────────────────
  | 'field_encryption'
  | 'ip_allowlist'
  | 'data_residency'
  | 'sso_enforcement'
  | 'forced_logouts'
  | 'device_tracking'
  // ── Phase 3: White-Label / Branding ──────────────────────────────────────────
  | 'custom_domain'
  // ── Phase 3: Permissioning & Approvals ───────────────────────────────────────
  | 'approval_workflows'
  | 'advanced_approvals'
  | 'field_permissions'
  | 'access_scoping'
  // ── Usage limits (numeric/unlimited) ─────────────────────────────────────────
  | 'workflow_limit'           // 2 | 25 | 'unlimited'
  | 'ai_scheduling_monthly'   // 0 | 50 | 'unlimited'
  // ── Certifications sub-features ──────────────────────────────────────────────
  | 'certifications_tracking'     // Grow+: types CRUD, expiration alerts, compliance dashboard
  | 'certifications_enforcement'; // Enterprise: block shifts when cert expired

export type FeatureValue = boolean | number | string;

export interface PlanFeatures {
  admin_users: number | 'unlimited';
  volunteers: number | 'unlimited';
  events: number | 'unlimited';
  email_notifications: boolean;
  sms_messaging: boolean;
  sms_credits: number | 'unlimited';
  automated_reminders: boolean;
  message_templates: boolean;
  csv_export: boolean;
  mobile_app: boolean;
  event_notifications: boolean;
  custom_branding: boolean;
  group_registration: boolean;
  applicant_vetting: boolean;
  hours_tracking: boolean;
  file_attachments: boolean;
  file_library: boolean;
  data_import: boolean;
  role_permissions: boolean;
  leader_user_type: boolean;
  job_notifications: boolean;
  shift_permissions: boolean;
  credentials_badges: boolean;
  api_access: boolean;
  white_labeling: boolean;
  sso_saml: boolean;
  audit_logs: boolean;
  priority_support: boolean;
  custom_integrations: boolean;
  sla_guarantee: boolean;
  qr_codes: boolean;
  qr_analytics: boolean;
  locations: boolean;
  waivers: boolean;
  surveys: boolean;
  shift_swapping: boolean;
  programs: boolean;
  incidents: boolean;
  announcements: boolean;
  integrations_flow: boolean;
  background_checks_direct: boolean;
  conflict_detection: boolean;
  ai_matching: boolean;
  ai_messaging: boolean;
  ai_reports: boolean;
  workflow_automation: boolean;
  advanced_analytics: boolean;
  ai_insights: boolean;
  // ── Phase 3: Compliance & Security ─────────────────────────────────────────
  field_encryption: boolean;
  ip_allowlist: boolean;
  data_residency: boolean;
  sso_enforcement: boolean;
  forced_logouts: boolean;
  device_tracking: boolean;
  // ── Phase 3: White-Label / Branding ────────────────────────────────────────
  custom_domain: boolean;
  // ── Phase 3: Permissioning & Approvals ─────────────────────────────────────
  approval_workflows: boolean;
  advanced_approvals: boolean;
  field_permissions: boolean;
  access_scoping: boolean;
  // ── Usage limits ─────────────────────────────────────────────────────────────
  workflow_limit: number | 'unlimited';
  ai_scheduling_monthly: number | 'unlimited';
  // ── Certifications sub-features ──────────────────────────────────────────────
  certifications_tracking: boolean;
  certifications_enforcement: boolean;
}

export interface Plan {
  id: PlanId;
  name: string;
  tagline: string;
  description: string;
  monthlyPrice: number | null;
  yearlyPrice: number | null;
  /**
   * If true, the UI prepends "Starting at" to the displayed price (used for
   * the Impact tier — published floor with sales-led upsell via the staff
   * dashboard custom-pricing flow). Default false. See [DECISION-006] amendment.
   */
  startingAt?: boolean;
  highlighted: boolean;
  badge?: string;
  ctaLabel: string;
  ctaVariant: 'outline' | 'primary' | 'dark';
  features: PlanFeatures;
  limits: {
    adminUsers: number | 'unlimited';
    volunteers: number | 'unlimited';
    eventsPerMonth: number | 'unlimited';
    storageGb: number | 'unlimited';
  };
}

export interface AddOn {
  id: AddOnId;
  name: string;
  description: string;
  monthlyPrice: number;
  yearlyPrice: number;
  availableFor: PlanId[];
  lockedAbove?: PlanId;
  featureKey: FeatureKey;
  tooltip: string;
}

// ─── Feature display groups for the comparison table ──────────────────────────

export interface FeatureGroup {
  title: string;
  features: Array<{
    key: FeatureKey;
    label: string;
    tooltip: string;
    formatValue?: (v: FeatureValue) => string;
  }>;
}

export const FEATURE_GROUPS: FeatureGroup[] = [
  {
    title: 'Platform Limits',
    features: [
      {
        key: 'admin_users',
        label: 'Admin seats',
        tooltip: 'Number of team members who can access the management dashboard',
        formatValue: (v) => (v === 'unlimited' ? 'Unlimited' : `Up to ${v}`),
      },
      {
        key: 'volunteers',
        label: 'Active volunteers',
        tooltip: 'Total number of volunteer profiles you can manage',
        formatValue: (v) => (v === 'unlimited' ? 'Unlimited' : `${v}`),
      },
      {
        key: 'events',
        label: 'Events',
        tooltip: 'Number of active events you can run',
        formatValue: (v) => (v === 'unlimited' ? 'Unlimited' : `${v} events`),
      },
      {
        key: 'sms_credits',
        label: 'SMS credits / year',
        tooltip: 'Annual pool of SMS messages for reminders and notifications',
        formatValue: (v) =>
          v === 'unlimited' ? 'Unlimited' : `${Number(v).toLocaleString()} SMS`,
      },
    ],
  },
  {
    title: 'Core Features',
    features: [
      { key: 'email_notifications', label: 'Email notifications', tooltip: 'Send automated and manual emails to volunteers' },
      { key: 'sms_messaging', label: 'SMS messaging', tooltip: 'Send SMS messages and reminders to volunteers' },
      { key: 'automated_reminders', label: 'Automated reminders', tooltip: 'Scheduled reminders for upcoming events and tasks' },
      { key: 'message_templates', label: 'Message templates', tooltip: 'Reusable email and SMS templates for your communications' },
      { key: 'csv_export', label: 'CSV data export', tooltip: 'Export volunteer and event data to spreadsheets' },
      { key: 'mobile_app', label: 'Mobile-friendly', tooltip: 'Works on any phone or tablet — no app download needed' },
      { key: 'event_notifications', label: 'Event notifications', tooltip: 'Automatic alerts when events are created or updated' },
      { key: 'qr_codes', label: 'QR codes', tooltip: 'Generate QR codes for events and volunteer sign-up links' },
    ],
  },
  {
    title: 'Flow Features',
    features: [
      { key: 'custom_branding', label: 'Custom design & branding', tooltip: 'Apply your logo, brand colors, and custom domain to the volunteer portal' },
      { key: 'group_registration', label: 'Group registration', tooltip: 'Allow volunteers to sign up as a group for events' },
      { key: 'applicant_vetting', label: 'Applicant vetting', tooltip: 'Multi-step screening and approval workflows for new volunteers' },
      { key: 'hours_tracking', label: 'Hours & attendance tracking', tooltip: 'Track and report volunteer hours and event attendance automatically' },
      { key: 'file_attachments', label: 'Email attachments', tooltip: 'Attach files and documents to emails sent to volunteers' },
      { key: 'file_library', label: 'File library', tooltip: 'Central repository for documents, waivers, and training materials' },
      { key: 'data_import', label: 'Import data', tooltip: 'Bulk import volunteers, past events, and hours from CSV or Excel' },
      { key: 'role_permissions', label: 'Job permissions', tooltip: 'Assign granular role-based access to coordinators and staff' },
      { key: 'qr_analytics', label: 'QR code tracking & analytics', tooltip: 'See scan counts, check-in rates, and attendance trends per event' },
      { key: 'waivers', label: 'Digital waivers & e-sign', tooltip: 'Create liability waivers and collect digital signatures from volunteers with a full audit trail' },
      { key: 'surveys', label: 'Volunteer surveys & feedback forms', tooltip: 'Send surveys to volunteers and collect post-event feedback' },
      { key: 'credentials_badges', label: 'Badges & achievements', tooltip: 'Issue digital badges and achievement milestones to volunteers' },
      { key: 'job_notifications', label: 'Job notifications', tooltip: 'Notify staff when specific roles are filled or vacated' },
      { key: 'shift_swapping', label: 'Shift swapping', tooltip: 'Let volunteers request and approve shift swaps between each other' },
      { key: 'programs', label: 'Programs & departments', tooltip: 'Organize events and hours under named programs or departments' },
      { key: 'incidents', label: 'Incident & injury reporting', tooltip: 'Log and track volunteer incidents, injuries, and safety events' },
      { key: 'announcements', label: 'Announcement board', tooltip: 'Post news and updates visible to volunteers inside the portal' },
      { key: 'integrations_flow', label: 'Slack, Teams & marketing integrations', tooltip: 'Connect Slack, Microsoft Teams, Mailchimp, Zapier, and Make.com' },
      { key: 'conflict_detection', label: 'Shift conflict detection', tooltip: 'Automatically flag volunteers double-booked across overlapping shifts' },
    ],
  },
  {
    title: 'Impact Features',
    features: [
      { key: 'locations', label: 'Multi-location management', tooltip: 'Separate your volunteers, events, and staff across multiple locations or sites' },
      { key: 'leader_user_type', label: 'Leader / captain user type', tooltip: 'Designate volunteer leaders and captains with elevated permissions' },
      { key: 'shift_permissions', label: 'Shift permissions', tooltip: 'Fine-grained controls over who can create, edit, or close shifts' },
      { key: 'background_checks_direct', label: 'Background check integrations', tooltip: 'Direct API integration with Checkr and Sterling for automated background checks' },
      { key: 'api_access', label: 'Full REST API access', tooltip: 'Programmatic access to all data with OAuth2 and webhook support' },
      { key: 'white_labeling', label: 'White-label experience', tooltip: 'Remove all VolunteerFlow branding — fully co-branded as your product' },
      { key: 'sso_saml', label: 'SSO / SAML integration', tooltip: 'Single sign-on via Okta, Azure AD, Google Workspace, or custom SAML IdP' },
      { key: 'audit_logs', label: 'Audit logs & compliance', tooltip: 'Immutable activity log for every action — required for HIPAA / SOC 2' },
      { key: 'custom_integrations', label: 'Custom integrations', tooltip: 'Dedicated engineering support to connect your CRM, HRIS, or database' },
      { key: 'sla_guarantee', label: '99.9% uptime SLA', tooltip: 'Contractual uptime guarantee with incident credit and dedicated response' },
      { key: 'priority_support', label: 'Priority support + CSM', tooltip: 'Dedicated Customer Success Manager plus < 2hr response SLA' },
    ],
  },
  {
    title: 'Analytics & Insights',
    features: [
      { key: 'advanced_analytics', label: 'Advanced analytics dashboard', tooltip: 'Retention cohorts, volunteer funnel, program performance, and burnout risk scoring' },
      { key: 'ai_insights', label: 'AI-powered insights', tooltip: 'Claude-powered analysis of your metrics with actionable recommendations' },
    ],
  },
  {
    title: 'AI & Automation',
    features: [
      { key: 'ai_matching',        label: 'AI volunteer matching',       tooltip: 'Automatically rank and suggest the best volunteers for any event using AI' },
      { key: 'ai_messaging',       label: 'AI messaging assistant',      tooltip: 'Generate personalized emails and SMS drafts for reminders, thank-yous, and announcements' },
      { key: 'ai_reports',         label: 'AI report generator',         tooltip: 'Generate grant-ready impact reports and insights from your volunteer data' },
      {
        key: 'workflow_automation', label: 'Workflow automation engine',
        tooltip: 'Build trigger-based automations: assign badges, send messages, and update records automatically',
      },
      {
        key: 'workflow_limit', label: 'Active workflows',
        tooltip: 'Maximum number of active automation workflows',
        formatValue: (v) => (v === 'unlimited' ? 'Unlimited' : `Up to ${v}`),
      },
      {
        key: 'ai_scheduling_monthly', label: 'AI scheduling suggestions / month',
        tooltip: 'Monthly quota of AI-powered volunteer-to-shift assignments',
        formatValue: (v) => (v === 'unlimited' ? 'Unlimited' : v === 0 ? 'None' : `${v} / month`),
      },
    ],
  },
  {
    title: 'Certification & Compliance',
    features: [
      {
        key: 'certifications_tracking', label: 'Certification tracking & alerts',
        tooltip: 'Track volunteer certifications, set expiration alerts, and view compliance dashboards',
      },
      {
        key: 'certifications_enforcement', label: 'Certification enforcement',
        tooltip: 'Automatically block volunteers from signing up for shifts when required certifications are expired',
      },
    ],
  },
  {
    title: 'Approval Workflows',
    features: [
      { key: 'approval_workflows',  label: 'Multi-step approval workflows',     tooltip: 'Build custom approval chains for volunteer applications, waivers, and hour submissions — up to 5 steps with role-based approvers' },
      { key: 'advanced_approvals',  label: 'Advanced approvals with SLA',       tooltip: 'Unlimited steps, conditional branching, SLA timers with auto-escalation, and full decision audit trail' },
      { key: 'field_permissions',   label: 'Field-level permissions',           tooltip: 'Control which roles can view or edit individual fields on volunteer profiles and event records' },
      { key: 'access_scoping',      label: 'Program & location access scoping', tooltip: 'Restrict admin users to specific programs or locations — they only see data they are authorized for' },
    ],
  },
  {
    title: 'Enterprise Security & Compliance',
    features: [
      { key: 'field_encryption',  label: 'Field-level encryption (PII/PHI)',  tooltip: 'AES-256-GCM encryption for sensitive fields (SSN, health data, DOB) at rest — required for HIPAA workloads' },
      { key: 'ip_allowlist',      label: 'IP allowlist',                       tooltip: 'Restrict admin dashboard access to approved IP ranges or office subnets' },
      { key: 'sso_enforcement',   label: 'Enforce SSO for all users',          tooltip: 'Require all team members to authenticate via your SAML IdP — password login is blocked org-wide' },
      { key: 'custom_domain',     label: 'Custom domain for volunteer portal', tooltip: 'Host the volunteer-facing portal on your own domain (e.g. volunteers.yourorg.com) with automatic SSL provisioning' },
      { key: 'data_residency',    label: 'Data residency choice',              tooltip: 'Choose which region (US, EU, AU) your data is stored and processed in — required for GDPR and data sovereignty compliance' },
      { key: 'forced_logouts',    label: 'Instant session revocation',         tooltip: 'Force-log-out any user or all sessions org-wide immediately — useful when offboarding staff or responding to a security incident' },
      { key: 'device_tracking',   label: 'Trusted device registry',            tooltip: 'Track and manage devices that have accessed the admin dashboard; revoke untrusted devices remotely' },
    ],
  },
];

// ─── Plan Definitions ──────────────────────────────────────────────────────────

export const PLANS: Record<PlanId, Plan> = {
  launch: {
    id: 'launch',
    name: 'Launch',
    tagline: '$990 / year',
    description: 'The fastest way to get your volunteer program off the ground — manage signups, send reminders, and track attendance from day one.',
    monthlyPrice: 99,
    yearlyPrice: 990,
    highlighted: false,
    ctaLabel: 'Start free trial',
    ctaVariant: 'outline',
    limits: {
      adminUsers: 5,
      volunteers: 'unlimited',
      eventsPerMonth: 'unlimited',
      storageGb: 5,
    },
    features: {
      admin_users: 5,
      volunteers: 'unlimited',
      events: 'unlimited',
      email_notifications: true,
      sms_messaging: true,
      sms_credits: 10000,
      automated_reminders: true,
      message_templates: true,
      csv_export: true,
      mobile_app: true,
      event_notifications: true,
      custom_branding: false,
      group_registration: false,
      applicant_vetting: false,
      hours_tracking: false,
      file_attachments: false,
      file_library: false,
      data_import: false,
      role_permissions: false,
      leader_user_type: false,
      job_notifications: false,
      shift_permissions: false,
      credentials_badges: false,
      api_access: false,
      white_labeling: false,
      sso_saml: false,
      audit_logs: false,
      priority_support: false,
      custom_integrations: false,
      sla_guarantee: false,
      qr_codes: true,
      qr_analytics: false,
      locations: false,
      waivers: false,
      surveys: false,
      shift_swapping: false,
      programs: false,
      incidents: false,
      announcements: false,
      integrations_flow: false,
      background_checks_direct: false,
      conflict_detection: false,
      ai_matching: false,
      ai_messaging: false,
      ai_reports: false,
      workflow_automation: true,
      advanced_analytics: false,
      ai_insights: false,
      field_encryption: false,
      ip_allowlist: false,
      data_residency: false,
      sso_enforcement: false,
      forced_logouts: false,
      device_tracking: false,
      custom_domain: false,
      approval_workflows: false,
      advanced_approvals: false,
      field_permissions: false,
      access_scoping: false,
      workflow_limit: 2,
      ai_scheduling_monthly: 0,
      certifications_tracking: false,
      certifications_enforcement: false,
    },
  },

  flow: {
    id: 'flow',
    name: 'Flow',
    tagline: '$2,490 / year',
    description: 'Run a professional volunteer operation. Automate admin work, track hours and certifications, and keep your whole team coordinated.',
    monthlyPrice: 249,
    yearlyPrice: 2490,
    highlighted: true,
    badge: 'Most Popular',
    ctaLabel: 'Start free trial',
    ctaVariant: 'primary',
    limits: {
      adminUsers: 15,
      volunteers: 'unlimited',
      eventsPerMonth: 'unlimited',
      storageGb: 50,
    },
    features: {
      admin_users: 15,
      volunteers: 'unlimited',
      events: 'unlimited',
      email_notifications: true,
      sms_messaging: true,
      sms_credits: 50000,
      automated_reminders: true,
      message_templates: true,
      csv_export: true,
      mobile_app: true,
      event_notifications: true,
      custom_branding: true,
      group_registration: true,
      applicant_vetting: true,
      hours_tracking: true,
      file_attachments: true,
      file_library: true,
      data_import: true,
      role_permissions: true,
      leader_user_type: false,
      job_notifications: true,
      shift_permissions: false,
      credentials_badges: true,
      api_access: false,
      white_labeling: false,
      sso_saml: false,
      audit_logs: false,
      priority_support: false,
      custom_integrations: false,
      sla_guarantee: false,
      qr_codes: true,
      qr_analytics: true,
      locations: false,
      waivers: true,
      surveys: true,
      shift_swapping: true,
      programs: true,
      incidents: true,
      announcements: true,
      integrations_flow: true,
      background_checks_direct: false,
      conflict_detection: true,
      ai_matching: false,
      ai_messaging: false,
      ai_reports: false,
      workflow_automation: true,
      advanced_analytics: true,
      ai_insights: false,
      field_encryption: false,
      ip_allowlist: false,
      data_residency: false,
      sso_enforcement: false,
      forced_logouts: false,
      device_tracking: false,
      custom_domain: false,
      approval_workflows: true,
      advanced_approvals: false,
      field_permissions: true,
      access_scoping: true,
      workflow_limit: 25,
      ai_scheduling_monthly: 50,
      certifications_tracking: true,
      certifications_enforcement: false,
    },
  },

  impact: {
    id: 'impact',
    name: 'Impact',
    tagline: 'Starting at $999 / month',
    description: 'Enterprise-grade infrastructure for multi-location, compliance-driven organizations running volunteer programs at scale.',
    monthlyPrice: 999,
    yearlyPrice: 9990,
    startingAt: true,
    highlighted: false,
    ctaLabel: 'Schedule a demo',
    ctaVariant: 'dark',
    limits: {
      adminUsers: 50,
      volunteers: 'unlimited',
      eventsPerMonth: 'unlimited',
      storageGb: 'unlimited',
    },
    features: {
      admin_users: 50,
      volunteers: 'unlimited',
      events: 'unlimited',
      email_notifications: true,
      sms_messaging: true,
      sms_credits: 100000,
      automated_reminders: true,
      message_templates: true,
      csv_export: true,
      mobile_app: true,
      event_notifications: true,
      custom_branding: true,
      group_registration: true,
      applicant_vetting: true,
      hours_tracking: true,
      file_attachments: true,
      file_library: true,
      data_import: true,
      role_permissions: true,
      leader_user_type: true,
      job_notifications: true,
      shift_permissions: true,
      credentials_badges: true,
      api_access: true,
      white_labeling: true,
      sso_saml: true,
      audit_logs: true,
      priority_support: true,
      custom_integrations: true,
      sla_guarantee: true,
      qr_codes: true,
      qr_analytics: true,
      locations: true,
      waivers: true,
      surveys: true,
      shift_swapping: true,
      programs: true,
      incidents: true,
      announcements: true,
      integrations_flow: true,
      background_checks_direct: true,
      conflict_detection: true,
      ai_matching: true,
      ai_messaging: true,
      ai_reports: true,
      workflow_automation: true,
      advanced_analytics: true,
      ai_insights: true,
      field_encryption: true,
      ip_allowlist: true,
      data_residency: true,
      sso_enforcement: true,
      forced_logouts: true,
      device_tracking: true,
      custom_domain: true,
      approval_workflows: true,
      advanced_approvals: true,
      field_permissions: true,
      access_scoping: true,
      workflow_limit: 'unlimited',
      ai_scheduling_monthly: 'unlimited',
      certifications_tracking: true,
      certifications_enforcement: true,
    },
  },
};

// ─── Add-Ons ──────────────────────────────────────────────────────────────────

export const ADD_ONS: Record<AddOnId, AddOn> = {
  custom_branding: {
    id: 'custom_branding',
    name: 'Custom Branding',
    description: 'Add your logo, brand colors, and custom domain to the volunteer portal.',
    monthlyPrice: 19,
    yearlyPrice: 14,
    availableFor: ['launch'],
    lockedAbove: 'flow',
    featureKey: 'custom_branding',
    tooltip: 'Included in Flow and Impact plans',
  },
  extra_admins: {
    id: 'extra_admins',
    name: 'Extra Admin Seats',
    description: 'Add 5 additional admin seats beyond your plan limit.',
    monthlyPrice: 15,
    yearlyPrice: 12,
    availableFor: ['launch', 'flow'],
    featureKey: 'admin_users',
    tooltip: 'Each pack adds 5 admin seats. Impact includes 50 seats by default.',
  },
};

// ─── Feature Gate Logic ────────────────────────────────────────────────────────

export function getPlanFeatures(planId: PlanId): PlanFeatures {
  return (PLANS[planId] ?? PLANS.launch).features;
}

export function hasFeature(planId: PlanId, feature: FeatureKey): boolean {
  const features = getPlanFeatures(planId);
  const value = features[feature as keyof PlanFeatures];
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value > 0;
  if (value === 'unlimited') return true;
  return false;
}

export function getFeatureLimit(planId: PlanId, feature: FeatureKey): FeatureValue {
  return getPlanFeatures(planId)[feature as keyof PlanFeatures];
}

export function getUpgradePath(currentPlan: PlanId, requiredFeature: FeatureKey): PlanId | null {
  const order: PlanId[] = ['launch', 'flow', 'impact'];
  const currentIndex = order.indexOf(currentPlan);
  for (let i = currentIndex + 1; i < order.length; i++) {
    if (hasFeature(order[i], requiredFeature)) return order[i];
  }
  return null;
}

export function canPurchaseAddOn(planId: PlanId, addOnId: AddOnId): boolean {
  const addOn = ADD_ONS[addOnId];
  return addOn.availableFor.includes(planId);
}

export function getYearlySavings(plan: Plan): number {
  if (!plan.monthlyPrice || !plan.yearlyPrice) return 0;
  // Annual price vs paying monthly for 12 months
  const monthlyAnnual = plan.monthlyPrice * 12;
  return Math.round((1 - plan.yearlyPrice / monthlyAnnual) * 100);
}
