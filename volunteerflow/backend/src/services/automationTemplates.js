/**
 * Pre-built workflow templates for VolunteerFlow Automation System.
 *
 * These are template definitions — they get copied into automation_workflows
 * when an admin chooses to use them. They are never executed directly from
 * this file.
 */

'use strict';

const TEMPLATES = [
  // ── 1. Welcome new volunteer ──────────────────────────────────────────────
  {
    id: 'tpl_welcome_new_volunteer',
    name: 'Welcome New Volunteer',
    description:
      'Automatically sends a welcome email when a volunteer signs up for their first shift.',
    category: 'Onboarding',
    icon: '👋',
    triggerType: 'volunteer_signup',
    triggerConfig: {},
    conditions: [
      {
        id: 'c1',
        type: 'signup_status',
        operator: 'equals',
        value: 'APPROVED',
        label: 'Signup is approved (not waitlisted)',
      },
    ],
    actions: [
      {
        id: 'a1',
        order: 1,
        type: 'send_email',
        label: 'Send welcome email to volunteer',
        config: {
          to: 'volunteer',
          subject: 'Welcome to {{org_name}}! 🎉',
          body: `Hi {{volunteer_name}},

We're so excited to have you join us as a volunteer! You've been signed up for {{event_title}} on {{event_date}}.

Event location: {{event_location}}
Shift time: {{shift_time}}

If you have any questions, please don't hesitate to reach out. We look forward to seeing you!

With gratitude,
The {{org_name}} Team`,
        },
      },
    ],
  },

  // ── 2. No-show alert ──────────────────────────────────────────────────────
  {
    id: 'tpl_no_show_alert',
    name: 'No-Show Alert',
    description:
      'Notifies admins when a volunteer misses a shift without checking in.',
    category: 'Operations',
    icon: '🚨',
    triggerType: 'volunteer_no_show',
    triggerConfig: {},
    conditions: [],
    actions: [
      {
        id: 'a1',
        order: 1,
        type: 'notify_admin',
        label: 'Alert admin team',
        config: {
          subject: '⚠️ No-Show: {{volunteer_name}} missed {{event_title}}',
          message: `A volunteer did not check in for their assigned shift.

Volunteer: {{volunteer_name}} ({{volunteer_email}})
Event: {{event_title}}
Date: {{event_date}}
Location: {{event_location}}

Please follow up with the volunteer and reassign the shift if needed.`,
          channels: ['email'],
        },
      },
    ],
  },

  // ── 3. Shift reminder 24h before ─────────────────────────────────────────
  {
    id: 'tpl_shift_checkin_confirmed',
    name: 'Check-In Confirmation',
    description:
      'Sends a confirmation message to a volunteer when they check into a shift.',
    category: 'Engagement',
    icon: '✅',
    triggerType: 'shift_checkin',
    triggerConfig: {},
    conditions: [],
    actions: [
      {
        id: 'a1',
        order: 1,
        type: 'send_email',
        label: 'Send check-in confirmation email',
        config: {
          to: 'volunteer',
          subject: 'Check-in confirmed — {{event_title}}',
          body: `Hi {{volunteer_name}},

You're all checked in for {{event_title}}! Thanks for showing up and making a difference.

See you out there!
— The {{org_name}} Team`,
        },
      },
    ],
  },

  // ── 4. Cancellation follow-up ─────────────────────────────────────────────
  {
    id: 'tpl_cancellation_followup',
    name: 'Cancellation Follow-Up',
    description:
      'Notifies admins when a volunteer cancels a shift so they can arrange coverage.',
    category: 'Operations',
    icon: '📋',
    triggerType: 'volunteer_cancel',
    triggerConfig: {},
    conditions: [],
    actions: [
      {
        id: 'a1',
        order: 1,
        type: 'notify_admin',
        label: 'Notify admin of cancellation',
        config: {
          subject: 'Shift cancellation — {{event_title}}',
          message: `{{volunteer_name}} ({{volunteer_email}}) has cancelled their signup for {{event_title}} on {{event_date}}.

Please review the shift coverage and reassign if necessary.`,
          channels: ['email'],
        },
      },
    ],
  },

  // ── 5. Event created → notify relevant volunteers ─────────────────────────
  {
    id: 'tpl_event_created_notify',
    name: 'New Event Notification',
    description:
      'Sends an admin notification whenever a new event is published so the team can promote it.',
    category: 'Engagement',
    icon: '📢',
    triggerType: 'event_created',
    triggerConfig: {},
    conditions: [],
    actions: [
      {
        id: 'a1',
        order: 1,
        type: 'notify_admin',
        label: 'Notify admin team about new event',
        config: {
          subject: '🗓️ New event created: {{event_title}}',
          message: `A new event has been created and is ready for volunteers.

Event: {{event_title}}
Date: {{event_date}}
Location: {{event_location}}
Category: {{event_category}}

Log in to the admin dashboard to review and publish the event.`,
          channels: ['email'],
        },
      },
    ],
  },

  // ── 6. Milestone: 100 hours ───────────────────────────────────────────────
  {
    id: 'tpl_hours_milestone_100',
    name: '100-Hour Milestone Recognition',
    description:
      'Celebrates volunteers who reach 100 hours of service with a personal email.',
    category: 'Recognition',
    icon: '🏆',
    triggerType: 'hours_threshold',
    triggerConfig: { threshold: 100 },
    conditions: [
      {
        id: 'c1',
        type: 'hours_gte',
        operator: 'gte',
        value: '100',
        label: 'Volunteer has ≥ 100 hours',
      },
    ],
    actions: [
      {
        id: 'a1',
        order: 1,
        type: 'send_email',
        label: 'Send milestone congratulations email',
        config: {
          to: 'volunteer',
          subject: '🏆 Congratulations on 100 hours of service!',
          body: `Dear {{volunteer_name}},

We are thrilled to celebrate a remarkable milestone — you have contributed over 100 hours of service to {{org_name}}!

Your dedication and commitment make an incredible difference in our community. Thank you for everything you do.

Total hours contributed: {{hours_total}}

With heartfelt gratitude,
The {{org_name}} Team`,
        },
      },
      {
        id: 'a2',
        order: 2,
        type: 'update_volunteer_tags',
        label: 'Add "milestone-100h" tag',
        config: {
          add: ['milestone-100h'],
          remove: [],
        },
      },
    ],
  },

  // ── 7. SMS check-in reminder ──────────────────────────────────────────────
  {
    id: 'tpl_sms_signup_reminder',
    name: 'SMS Signup Confirmation',
    description:
      'Sends an SMS confirmation to a volunteer when their signup is approved.',
    category: 'Onboarding',
    icon: '📱',
    triggerType: 'volunteer_signup',
    triggerConfig: {},
    conditions: [
      {
        id: 'c1',
        type: 'signup_status',
        operator: 'equals',
        value: 'APPROVED',
        label: 'Signup is approved',
      },
    ],
    actions: [
      {
        id: 'a1',
        order: 1,
        type: 'send_sms',
        label: 'Send SMS confirmation',
        config: {
          to: 'volunteer',
          body: '{{org_name}}: You\'re signed up for {{event_title}} on {{event_date}}! Reply STOP to unsubscribe.',
        },
      },
    ],
  },

  // ── 8. Event updated → notify signed-up volunteers ───────────────────────
  {
    id: 'tpl_event_updated_notify',
    name: 'Event Update Alert',
    description:
      'Alerts admins when an event is updated so they can communicate changes to volunteers.',
    category: 'Operations',
    icon: '🔔',
    triggerType: 'event_updated',
    triggerConfig: {},
    conditions: [],
    actions: [
      {
        id: 'a1',
        order: 1,
        type: 'notify_admin',
        label: 'Notify admin of event change',
        config: {
          subject: 'Event updated: {{event_title}}',
          message: `The event "{{event_title}}" has been updated.

Date: {{event_date}}
Location: {{event_location}}

Please review the changes and notify signed-up volunteers if needed.`,
          channels: ['email'],
        },
      },
    ],
  },
];

/**
 * Returns all pre-built templates (read-only).
 * @returns {object[]}
 */
function getTemplates() {
  return TEMPLATES;
}

/**
 * Returns a single template by id, or null.
 * @param {string} id
 * @returns {object|null}
 */
function getTemplate(id) {
  return TEMPLATES.find((t) => t.id === id) || null;
}

/**
 * Converts a template into a workflow definition ready for insertion.
 * Strips the template-only fields (id, category, icon).
 *
 * @param {object} template
 * @param {string} orgId
 * @param {string} createdBy
 * @returns {object}
 */
function templateToWorkflow(template, orgId, createdBy) {
  return {
    orgId,
    name:          template.name,
    description:   template.description,
    triggerType:   template.triggerType,
    triggerConfig: template.triggerConfig || {},
    conditions:    template.conditions    || [],
    actions:       template.actions       || [],
    isActive:      true,
    createdBy,
  };
}

module.exports = { getTemplates, getTemplate, templateToWorkflow };
