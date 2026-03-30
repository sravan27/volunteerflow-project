// Shared signup form config — read by /signup page and mutated by SignupFormBuilder

export type FieldType = 'text' | 'email' | 'tel' | 'textarea' | 'select' | 'checkbox' | 'date' | 'image' | 'password';

export interface FormFieldOption {
  value: string;
  label: string;
}

export interface FormField {
  id: string;
  type: FieldType;
  label: string;
  placeholder?: string;
  required: boolean;
  enabled: boolean;
  options?: FormFieldOption[]; // for select fields
  halfWidth?: boolean; // render in 2-col grid alongside another half-width field
}

export interface SignupFormConfig {
  type: string;
  title: string;
  description: string;
  submitLabel: string;
  fields: FormField[];
}

const VOLUNTEER_FIELDS: FormField[] = [
  { id: 'name',              type: 'text',     label: 'Full Name',                    placeholder: 'Your full name',             required: true,  enabled: true,  halfWidth: true },
  { id: 'email',             type: 'email',    label: 'Email Address',                placeholder: 'you@example.com',            required: true,  enabled: true,  halfWidth: true },
  { id: 'phone',             type: 'tel',      label: 'Phone Number',                 placeholder: '+1 555-0000',                required: false, enabled: true,  halfWidth: true },
  { id: 'location',          type: 'text',     label: 'Location',                     placeholder: 'City, State',                required: false, enabled: true,  halfWidth: true },
  { id: 'availability',      type: 'select',   label: 'Availability',                 placeholder: undefined,                    required: false, enabled: true,  halfWidth: true,
    options: [
      { value: 'weekends',  label: 'Weekends' },
      { value: 'weekdays',  label: 'Weekdays' },
      { value: 'evenings',  label: 'Evenings' },
      { value: 'flexible',  label: 'Flexible' },
    ],
  },
  { id: 'skills',            type: 'textarea', label: 'Skills & Experience',          placeholder: 'List any relevant skills or experience…', required: false, enabled: true },
  { id: 'motivation',        type: 'textarea', label: 'Why do you want to volunteer?',placeholder: 'Tell us what motivates you…',             required: false, enabled: true },
  { id: 'emergency_contact_name',         type: 'text', label: 'Emergency Contact Name',         placeholder: 'Full name',            required: false, enabled: true },
  { id: 'emergency_contact_phone',        type: 'tel',  label: 'Emergency Contact Phone',        placeholder: '+1 555-0000',          required: false, enabled: true },
  { id: 'emergency_contact_relationship', type: 'text', label: 'Emergency Contact Relationship', placeholder: 'e.g. Spouse, Parent',  required: false, enabled: true },
  { id: 'terms',             type: 'checkbox', label: 'I agree to the terms and conditions', placeholder: undefined,              required: true,  enabled: true },
  { id: 'password',          type: 'password', label: 'Create a Password',                  placeholder: 'At least 8 characters',     required: true,  enabled: true },
];

const MEMBER_FIELDS: FormField[] = [
  { id: 'name',            type: 'text',     label: 'Full Name',                  placeholder: 'Your full name',  required: true,  enabled: true, halfWidth: true },
  { id: 'email',           type: 'email',    label: 'Email Address',              placeholder: 'you@example.com', required: true,  enabled: true, halfWidth: true },
  { id: 'phone',           type: 'tel',      label: 'Phone Number',               placeholder: '+1 555-0000',     required: false, enabled: true, halfWidth: true },
  { id: 'location',        type: 'text',     label: 'Location',                   placeholder: 'City, State',     required: false, enabled: true, halfWidth: true },
  { id: 'membership_type', type: 'select',   label: 'Membership Type',            placeholder: undefined,         required: true,  enabled: true, halfWidth: true,
    options: [
      { value: 'standard',  label: 'Standard'  },
      { value: 'premium',   label: 'Premium'   },
      { value: 'corporate', label: 'Corporate' },
    ],
  },
  { id: 'referral',        type: 'select',   label: 'How did you hear about us?', placeholder: undefined,         required: false, enabled: true, halfWidth: true,
    options: [
      { value: 'friend', label: 'Friend or family'  },
      { value: 'social', label: 'Social media'      },
      { value: 'search', label: 'Search engine'     },
      { value: 'event',  label: 'Community event'   },
      { value: 'other',  label: 'Other'             },
    ],
  },
  { id: 'motivation', type: 'textarea', label: 'Why do you want to join?', placeholder: 'Tell us about yourself…', required: false, enabled: true },
  { id: 'terms',      type: 'checkbox', label: 'I agree to the membership terms and conditions', placeholder: undefined, required: true, enabled: true },
];

const EMPLOYEE_FIELDS: FormField[] = [
  { id: 'name',            type: 'text',     label: 'Full Name',                    placeholder: 'Your full name',        required: true,  enabled: true, halfWidth: true },
  { id: 'email',           type: 'email',    label: 'Email Address',                placeholder: 'you@example.com',       required: true,  enabled: true, halfWidth: true },
  { id: 'phone',           type: 'tel',      label: 'Phone Number',                 placeholder: '+1 555-0000',           required: false, enabled: true, halfWidth: true },
  { id: 'location',        type: 'text',     label: 'Location',                     placeholder: 'City, State',           required: false, enabled: true, halfWidth: true },
  { id: 'department',      type: 'text',     label: 'Department',                   placeholder: 'e.g. Operations',       required: false, enabled: true, halfWidth: true },
  { id: 'position',        type: 'text',     label: 'Position Applied For',         placeholder: 'Job title',             required: false, enabled: true, halfWidth: true },
  { id: 'employment_type', type: 'select',   label: 'Employment Type',              placeholder: undefined,               required: false, enabled: true, halfWidth: true,
    options: [
      { value: 'full-time',   label: 'Full-time'  },
      { value: 'part-time',   label: 'Part-time'  },
      { value: 'contractor',  label: 'Contractor' },
    ],
  },
  { id: 'start_date',      type: 'date',     label: 'Desired Start Date',           placeholder: undefined,               required: false, enabled: true, halfWidth: true },
  { id: 'about',           type: 'textarea', label: 'About Yourself',               placeholder: 'Tell us about your background and experience…', required: false, enabled: true },
  { id: 'certifications',  type: 'textarea', label: 'Certifications & Qualifications', placeholder: 'List any relevant certifications…', required: false, enabled: true },
  { id: 'referral',        type: 'select',   label: 'How did you hear about us?',   placeholder: undefined,               required: false, enabled: true,
    options: [
      { value: 'job_board', label: 'Job board'        },
      { value: 'referral',  label: 'Employee referral'},
      { value: 'social',    label: 'Social media'     },
      { value: 'website',   label: 'Our website'      },
      { value: 'other',     label: 'Other'            },
    ],
  },
  { id: 'consent', type: 'checkbox', label: 'I confirm the information provided is accurate and I consent to background checks if required', placeholder: undefined, required: true, enabled: true },
];

// Default fields for group signup forms
export const DEFAULT_GROUP_FIELDS: FormField[] = [
  { id: 'name',    type: 'text',     label: 'Full Name',    placeholder: 'Your full name',  required: true,  enabled: true, halfWidth: true },
  { id: 'email',   type: 'email',    label: 'Email Address',placeholder: 'you@example.com', required: true,  enabled: true, halfWidth: true },
  { id: 'phone',   type: 'tel',      label: 'Phone Number', placeholder: '+1 555-0000',     required: false, enabled: true, halfWidth: true },
  { id: 'message', type: 'textarea', label: 'Why do you want to join?', placeholder: 'Tell us a bit about yourself…', required: false, enabled: true },
  { id: 'terms',   type: 'checkbox', label: 'I agree to the terms and conditions', placeholder: undefined, required: true, enabled: true },
];

// Returns the stored or default config. All forms fall back to the master config.
export function getFormConfig(key: string, fallbackTitle?: string): SignupFormConfig {
  try {
    const stored = JSON.parse(localStorage.getItem('vf_signup_form_configs') ?? '{}') as Record<string, SignupFormConfig>;
    if (stored[key]) return stored[key];
    // All form types fall back to master config
    if (stored['master']) return { ...stored['master'], type: key, title: fallbackTitle ?? stored['master'].title };
  } catch { /* ignore */ }
  if (key === 'master' || !signupFormConfigs['master']) {
    return signupFormConfigs['master'] ?? {
      type: key,
      title: fallbackTitle ?? 'Volunteer Application',
      description: 'Join our team of dedicated volunteers and make a difference in your community.',
      submitLabel: 'Submit Application',
      fields: VOLUNTEER_FIELDS.map((f) => ({ ...f })),
    };
  }
  return { ...signupFormConfigs['master'], type: key, title: fallbackTitle ?? signupFormConfigs['master'].title };
}

// Mutable module-level configs — admin builder writes here, /signup page reads here
export const signupFormConfigs: Record<string, SignupFormConfig> = {
  master: {
    type: 'master',
    title: 'Volunteer Application',
    description: 'Join our team of dedicated volunteers and make a difference in your community.',
    submitLabel: 'Submit Application',
    fields: VOLUNTEER_FIELDS,
  },
};
