/**
 * Prompt templates for AI Messaging and AI Reports.
 */

const MESSAGE_SYSTEM_PROMPT = `You are a professional communications assistant for a nonprofit volunteer management platform.
Generate concise, warm, and actionable messages. Output exactly this format:
SUBJECT: <subject line for email, or leave blank for SMS>
BODY:
<message body>
Never include unfilled placeholders like [INSERT NAME]. Use only the variables provided.
Keep SMS bodies under 160 characters. Keep email bodies under 200 words.`;

const MESSAGE_TYPES = ['reminder', 'thankyou', 'urgent_fill', 'announcement'];
const TONES = ['friendly', 'professional', 'urgent'];
const CHANNELS = ['email', 'sms'];

const TONE_GUIDE = {
  friendly:     'warm, conversational, use the volunteer\'s first name, add a light personal touch',
  professional: 'courteous, clear, formal but approachable',
  urgent:       'direct, concise, emphasize time-sensitivity without causing panic',
};

function buildMessagePrompt({ type, tone, channel, variables }) {
  const toneDesc = TONE_GUIDE[tone] || TONE_GUIDE.professional;
  const v = variables || {};

  const base = `Tone style: ${toneDesc}\nChannel: ${channel}\nVolunteer name: ${v.volunteer_name || 'Volunteer'}\nOrganization: ${v.org_name || 'Our Organization'}`;

  const templates = {
    reminder: `${base}
Event: ${v.event_name} on ${v.event_date || 'the upcoming date'} at ${v.event_time || 'the scheduled time'}
Write a shift reminder. Include the shift details and a polite note about how to cancel if needed.`,

    thankyou: `${base}
Event they completed: ${v.event_name || 'the recent event'}
Total hours with org: ${v.hours_logged || 0}
Write a genuine thank-you. Mention their cumulative hours to make them feel valued.`,

    urgent_fill: `${base}
Event: ${v.event_name} on ${v.event_date || 'soon'}
Open slots remaining: ${v.shift_slots_remaining || 'a few'}
Write an urgent volunteer request. Be honest about the need and include a clear call to action.`,

    announcement: `${base}
Announcement content: ${v.announcement_text || ''}
Format this as a ${channel} announcement. Be clear and engaging.`,
  };

  return templates[type] || templates.announcement;
}

const REPORT_SYSTEM_PROMPT = `You are a grant writer and impact analyst for a nonprofit organization.
Generate professional, data-driven report content. Be specific — cite the actual numbers provided.
Do not fabricate statistics. Write in third person. Keep insights actionable and relevant to nonprofit funders.
Output valid JSON only, no markdown fences.`;

function buildReportPrompt({ metrics, period, programName }) {
  return `Generate a volunteer impact report for the following data.

Period: ${period}
Program: ${programName || 'All Programs'}
Metrics:
- Active volunteers: ${metrics.total_volunteers}
- Total volunteer hours: ${metrics.total_hours}
- Total events run: ${metrics.total_events}
- New volunteers recruited: ${metrics.new_volunteers}
- Volunteer retention rate: ${Math.round((metrics.retention_rate || 0) * 100)}%
- Average hours per volunteer: ${metrics.avg_hours_per_volunteer}
- Top program: ${metrics.top_program || 'N/A'}
- Peak day: ${metrics.peak_day || 'N/A'}

Return a JSON object with this exact structure:
{
  "summary": "<2-3 paragraph narrative suitable for a grant report>",
  "insights": ["<insight 1>", "<insight 2>", "<insight 3>"],
  "recommendations": ["<rec 1>", "<rec 2>"]
}`;
}

module.exports = {
  MESSAGE_SYSTEM_PROMPT,
  buildMessagePrompt,
  REPORT_SYSTEM_PROMPT,
  buildReportPrompt,
  MESSAGE_TYPES,
  TONES,
  CHANNELS,
};
