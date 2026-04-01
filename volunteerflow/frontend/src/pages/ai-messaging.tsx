import { useState, useEffect, useRef } from 'react';
import Head from 'next/head';
import Layout from '@/components/Layout';
import Card from '@/components/Card';
import Button from '@/components/Button';
import { api, ApiError } from '@/lib/api';
import { PlanGate } from '@/components/PlanGate';
import {
  Sparkles,
  Copy,
  Check,
  ChevronDown,
  ChevronRight,
  Mail,
  MessageSquare,
  Shield,
  ShieldCheck,
  ShieldX,
  Clock,
  FileText,
  Trash2,
  AlertCircle,
  Send,
  History,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type MessageType = 'reminder' | 'thankyou' | 'urgent_fill' | 'announcement';
type Tone = 'friendly' | 'professional' | 'urgent';
type Channel = 'email' | 'sms';

interface GeneratePayload {
  message_type: MessageType;
  tone: Tone;
  channel: Channel;
  save_draft: boolean;
  variables: Record<string, string>;
}

interface GeneratedMessage {
  subject: string;
  body: string;
  moderation: {
    passed: boolean;
    reason?: string;
  };
}

interface MessageDraft {
  id: string;
  message_type: MessageType;
  tone: Tone;
  channel: Channel;
  subject: string;
  body: string;
  created_at: string;
}

// ─── Variable field definitions per message type ──────────────────────────────

const COMMON_VARS: Array<{ key: string; label: string; placeholder: string }> = [
  { key: 'volunteer_name', label: 'Volunteer name', placeholder: 'e.g. Sarah' },
  { key: 'org_name', label: 'Organization name', placeholder: 'e.g. City Rescue Mission' },
  { key: 'event_name', label: 'Event name', placeholder: 'e.g. Saturday Food Drive' },
];

const TYPE_EXTRA_VARS: Record<MessageType, Array<{ key: string; label: string; placeholder: string }>> = {
  reminder: [
    { key: 'event_date', label: 'Event date', placeholder: 'e.g. April 5, 2026' },
    { key: 'event_time', label: 'Event time', placeholder: 'e.g. 9:00 AM – 12:00 PM' },
  ],
  thankyou: [
    { key: 'hours_logged', label: 'Hours logged', placeholder: 'e.g. 4' },
  ],
  urgent_fill: [
    { key: 'event_date', label: 'Event date', placeholder: 'e.g. April 5, 2026' },
    { key: 'event_time', label: 'Event time', placeholder: 'e.g. 9:00 AM – 12:00 PM' },
    { key: 'shift_slots_remaining', label: 'Slots remaining', placeholder: 'e.g. 3' },
  ],
  announcement: [
    { key: 'announcement_text', label: 'Announcement text', placeholder: 'Enter the announcement body…' },
  ],
};

const TYPE_LABELS: Record<MessageType, string> = {
  reminder: 'Shift Reminder',
  thankyou: 'Thank You',
  urgent_fill: 'Urgent Fill',
  announcement: 'Announcement',
};

const TONE_LABELS: Record<Tone, string> = {
  friendly: 'Friendly',
  professional: 'Professional',
  urgent: 'Urgent',
};

const CHANNEL_LABELS: Record<Channel, string> = {
  email: 'Email',
  sms: 'SMS',
};

const SMS_LIMIT = 160;

// ─── Select component ─────────────────────────────────────────────────────────

interface SelectFieldProps<T extends string> {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (v: T) => void;
}

function SelectField<T extends string>({ label, value, options, onChange }: SelectFieldProps<T>) {
  return (
    <div className="space-y-1.5">
      <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">{label}</label>
      <div className="relative">
        <select
          value={value}
          onChange={(e) => onChange(e.target.value as T)}
          className="w-full appearance-none rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-800 text-sm text-neutral-900 dark:text-neutral-100 px-3 py-2 pr-8 focus:outline-none focus:ring-2 focus:ring-primary-500"
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
      </div>
    </div>
  );
}

// ─── Draft history item ───────────────────────────────────────────────────────

interface DraftItemProps {
  draft: MessageDraft;
  onLoad: (draft: MessageDraft) => void;
}

function DraftItem({ draft, onLoad }: DraftItemProps) {
  const [expanded, setExpanded] = useState(false);

  const formatDate = (dateStr: string) => {
    const d = new Date(dateStr);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  };

  return (
    <div className="border border-neutral-200 dark:border-neutral-700 rounded-lg overflow-hidden">
      <button
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center justify-between px-3 py-2.5 text-left hover:bg-neutral-50 dark:hover:bg-neutral-800/60 transition-colors"
      >
        <div className="flex items-center gap-2 min-w-0">
          {draft.channel === 'email' ? (
            <Mail className="w-3.5 h-3.5 text-neutral-400 flex-shrink-0" />
          ) : (
            <MessageSquare className="w-3.5 h-3.5 text-neutral-400 flex-shrink-0" />
          )}
          <span className="text-xs font-medium text-neutral-700 dark:text-neutral-300 truncate">
            {draft.subject || TYPE_LABELS[draft.message_type]}
          </span>
          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-700 text-neutral-500 dark:text-neutral-400 flex-shrink-0">
            {TYPE_LABELS[draft.message_type]}
          </span>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0 ml-2">
          <span className="text-[10px] text-neutral-400">{formatDate(draft.created_at)}</span>
          <ChevronRight
            className={`w-3.5 h-3.5 text-neutral-400 transition-transform ${expanded ? 'rotate-90' : ''}`}
          />
        </div>
      </button>

      {expanded && (
        <div className="border-t border-neutral-200 dark:border-neutral-700 px-3 py-2.5 bg-neutral-50 dark:bg-neutral-800/40 space-y-2">
          <p className="text-xs text-neutral-600 dark:text-neutral-400 whitespace-pre-wrap line-clamp-4">
            {draft.body}
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onLoad(draft)}
            className="gap-1.5 text-xs"
          >
            <FileText className="w-3 h-3" />
            Load into editor
          </Button>
        </div>
      )}
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function AIMessagingPage() {
  // Form state
  const [messageType, setMessageType] = useState<MessageType>('reminder');
  const [tone, setTone] = useState<Tone>('friendly');
  const [channel, setChannel] = useState<Channel>('email');
  const [saveDraft, setSaveDraft] = useState(false);
  const [variables, setVariables] = useState<Record<string, string>>({});

  // Result state
  const [result, setResult] = useState<GeneratedMessage | null>(null);
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Draft history
  const [drafts, setDrafts] = useState<MessageDraft[]>([]);
  const [draftsOpen, setDraftsOpen] = useState(false);
  const [loadingDrafts, setLoadingDrafts] = useState(false);

  const previewRef = useRef<HTMLDivElement>(null);

  // Merge variable fields: common + type-specific
  const allVarFields = [...COMMON_VARS, ...(TYPE_EXTRA_VARS[messageType] ?? [])];

  // Clear result when type/tone/channel changes
  useEffect(() => {
    setResult(null);
    setGenError(null);
  }, [messageType, tone, channel]);

  // Fetch drafts when section opens
  useEffect(() => {
    if (!draftsOpen) return;
    setLoadingDrafts(true);
    api
      .get<MessageDraft[] | { data: MessageDraft[] }>('/ai/message-drafts')
      .then((res) => {
        const list = Array.isArray(res) ? (res as MessageDraft[]) : (res as { data: MessageDraft[] }).data ?? [];
        setDrafts(list);
      })
      .catch(() => setDrafts([]))
      .finally(() => setLoadingDrafts(false));
  }, [draftsOpen]);

  const setVar = (key: string, value: string) =>
    setVariables((prev) => ({ ...prev, [key]: value }));

  const handleGenerate = async () => {
    setGenerating(true);
    setGenError(null);
    setResult(null);
    try {
      const payload: GeneratePayload = {
        message_type: messageType,
        tone,
        channel,
        save_draft: saveDraft,
        variables,
      };
      const res = await api.post<GeneratedMessage>('/ai/generate-message', payload);
      setResult(res);
      // Scroll preview into view on mobile
      setTimeout(() => previewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
    } catch (err) {
      setGenError(err instanceof ApiError ? err.message : 'Failed to generate message. Please try again.');
    } finally {
      setGenerating(false);
    }
  };

  const handleCopy = () => {
    if (!result) return;
    const text = channel === 'email' && result.subject
      ? `Subject: ${result.subject}\n\n${result.body}`
      : result.body;
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const handleLoadDraft = (draft: MessageDraft) => {
    setMessageType(draft.message_type);
    setTone(draft.tone);
    setChannel(draft.channel);
    setResult({ subject: draft.subject, body: draft.body, moderation: { passed: true } });
    setDraftsOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const charCount = result?.body?.length ?? 0;
  const smsOverLimit = channel === 'sms' && charCount > SMS_LIMIT;
  const smsSegments = channel === 'sms' ? Math.ceil(charCount / SMS_LIMIT) : null;

  return (
    <Layout>
      <Head>
        <title>AI Messaging | VolunteerFlow</title>
      </Head>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* ── Header ── */}
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-violet-100 dark:bg-violet-900/40 flex items-center justify-center flex-shrink-0">
            <Sparkles className="w-5 h-5 text-violet-600 dark:text-violet-400" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">
              AI Messaging Assistant
            </h1>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              Generate personalized volunteer messages in seconds
            </p>
          </div>
        </div>

        <PlanGate feature="ai_messaging" mode="blur">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* ── Left: Form ── */}
            <div className="space-y-4">
              <Card className="p-5 space-y-4">
                <h2 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">
                  Message settings
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <SelectField<MessageType>
                    label="Message type"
                    value={messageType}
                    onChange={setMessageType}
                    options={(Object.keys(TYPE_LABELS) as MessageType[]).map((k) => ({
                      value: k,
                      label: TYPE_LABELS[k],
                    }))}
                  />
                  <SelectField<Tone>
                    label="Tone"
                    value={tone}
                    onChange={setTone}
                    options={(Object.keys(TONE_LABELS) as Tone[]).map((k) => ({
                      value: k,
                      label: TONE_LABELS[k],
                    }))}
                  />
                  <SelectField<Channel>
                    label="Channel"
                    value={channel}
                    onChange={setChannel}
                    options={(Object.keys(CHANNEL_LABELS) as Channel[]).map((k) => ({
                      value: k,
                      label: CHANNEL_LABELS[k],
                    }))}
                  />
                </div>

                {/* Channel badge */}
                <div className="flex items-center gap-2 p-2.5 rounded-lg bg-neutral-50 dark:bg-neutral-800/60 border border-neutral-200 dark:border-neutral-700">
                  {channel === 'email' ? (
                    <Mail className="w-3.5 h-3.5 text-primary-500" />
                  ) : (
                    <MessageSquare className="w-3.5 h-3.5 text-emerald-500" />
                  )}
                  <span className="text-xs text-neutral-600 dark:text-neutral-400">
                    {channel === 'email'
                      ? 'Generating an email — subject line and body will be included.'
                      : `Generating an SMS — keep it under ${SMS_LIMIT} characters for a single segment.`}
                  </span>
                </div>
              </Card>

              {/* ── Variable inputs ── */}
              <Card className="p-5 space-y-4">
                <h2 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">
                  Message variables
                </h2>
                <div className="space-y-3">
                  {allVarFields.map((field) => (
                    <div key={field.key} className="space-y-1.5">
                      <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">
                        {field.label}
                      </label>
                      {field.key === 'announcement_text' ? (
                        <textarea
                          rows={3}
                          value={variables[field.key] ?? ''}
                          onChange={(e) => setVar(field.key, e.target.value)}
                          placeholder={field.placeholder}
                          className="w-full rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-800 text-sm text-neutral-900 dark:text-neutral-100 px-3 py-2 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none"
                        />
                      ) : (
                        <input
                          type="text"
                          value={variables[field.key] ?? ''}
                          onChange={(e) => setVar(field.key, e.target.value)}
                          placeholder={field.placeholder}
                          className="w-full rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-800 text-sm text-neutral-900 dark:text-neutral-100 px-3 py-2 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500"
                        />
                      )}
                    </div>
                  ))}
                </div>
              </Card>

              {/* ── Generate button + save draft ── */}
              <div className="flex items-center justify-between gap-3">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={saveDraft}
                    onChange={(e) => setSaveDraft(e.target.checked)}
                    className="w-4 h-4 rounded border-neutral-300 dark:border-neutral-600 text-primary-600 focus:ring-primary-500"
                  />
                  <span className="text-sm text-neutral-600 dark:text-neutral-400">Save draft</span>
                </label>
                <Button
                  variant="primary"
                  size="md"
                  onClick={handleGenerate}
                  disabled={generating}
                  className="gap-2"
                >
                  <Send className="w-4 h-4" />
                  {generating ? 'Generating…' : 'Generate'}
                </Button>
              </div>

              {genError && (
                <div className="flex items-start gap-2.5 p-3 rounded-lg bg-danger-50 dark:bg-danger-900/20 border border-danger-200 dark:border-danger-800">
                  <AlertCircle className="w-4 h-4 text-danger-500 flex-shrink-0 mt-0.5" />
                  <p className="text-sm text-danger-700 dark:text-danger-400">{genError}</p>
                </div>
              )}
            </div>

            {/* ── Right: Preview ── */}
            <div ref={previewRef} className="space-y-4">
              {!result && !generating && (
                <Card className="p-12 flex flex-col items-center justify-center text-center min-h-[320px]">
                  <div className="w-14 h-14 rounded-2xl bg-violet-50 dark:bg-violet-900/30 flex items-center justify-center mb-4">
                    <Sparkles className="w-7 h-7 text-violet-300 dark:text-violet-600" />
                  </div>
                  <h3 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Your message preview will appear here
                  </h3>
                  <p className="text-xs text-neutral-400 dark:text-neutral-500 max-w-xs">
                    Fill in the settings and variables on the left, then click Generate.
                  </p>
                </Card>
              )}

              {generating && (
                <Card className="p-8 flex flex-col items-center justify-center text-center min-h-[320px] gap-4">
                  <div className="relative w-10 h-10">
                    <div className="absolute inset-0 rounded-full border-2 border-violet-200 dark:border-violet-800" />
                    <div className="absolute inset-0 rounded-full border-2 border-violet-600 border-t-transparent animate-spin" />
                  </div>
                  <p className="text-sm text-neutral-500 dark:text-neutral-400">
                    Generating your message…
                  </p>
                </Card>
              )}

              {result && !generating && (
                <Card className="overflow-hidden">
                  {/* Preview header */}
                  <div className="flex items-center justify-between px-4 py-3 border-b border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/60">
                    <div className="flex items-center gap-2">
                      {channel === 'email' ? (
                        <Mail className="w-4 h-4 text-primary-500" />
                      ) : (
                        <MessageSquare className="w-4 h-4 text-emerald-500" />
                      )}
                      <span className="text-xs font-semibold text-neutral-600 dark:text-neutral-400 uppercase tracking-wide">
                        {CHANNEL_LABELS[channel]} Preview
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {/* Moderation badge */}
                      {result.moderation.passed ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
                          <ShieldCheck className="w-3 h-3" />
                          Passed
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-danger-50 dark:bg-danger-900/30 text-danger-700 dark:text-danger-400 border border-danger-200 dark:border-danger-800">
                          <ShieldX className="w-3 h-3" />
                          Failed
                        </span>
                      )}
                      {/* Copy button */}
                      <button
                        onClick={handleCopy}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-colors"
                      >
                        {copied ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-500" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            Copy
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Moderation failure notice */}
                  {!result.moderation.passed && result.moderation.reason && (
                    <div className="flex items-start gap-2.5 px-4 py-3 bg-danger-50 dark:bg-danger-900/20 border-b border-danger-200 dark:border-danger-800">
                      <Shield className="w-4 h-4 text-danger-500 flex-shrink-0 mt-0.5" />
                      <p className="text-xs text-danger-700 dark:text-danger-400">
                        {result.moderation.reason}
                      </p>
                    </div>
                  )}

                  {/* Subject line (email only) */}
                  {channel === 'email' && result.subject && (
                    <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-700">
                      <span className="text-xs font-semibold text-neutral-400 uppercase tracking-wide mr-2">
                        Subject
                      </span>
                      <span className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                        {result.subject}
                      </span>
                    </div>
                  )}

                  {/* Body */}
                  <div className="px-4 py-4">
                    <pre className="whitespace-pre-wrap text-sm text-neutral-800 dark:text-neutral-200 font-sans leading-relaxed">
                      {result.body}
                    </pre>
                  </div>

                  {/* SMS character count */}
                  {channel === 'sms' && (
                    <div className="px-4 pb-4 pt-0 flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-neutral-400" />
                        <span
                          className={`text-xs font-medium tabular-nums ${
                            smsOverLimit
                              ? 'text-danger-600 dark:text-danger-400'
                              : 'text-neutral-500 dark:text-neutral-400'
                          }`}
                        >
                          {charCount} / {SMS_LIMIT} characters
                        </span>
                      </div>
                      {smsSegments && smsSegments > 1 && (
                        <span className="text-xs text-amber-600 dark:text-amber-400 font-medium">
                          {smsSegments} SMS segments
                        </span>
                      )}
                    </div>
                  )}
                </Card>
              )}

              {/* Tone + type summary chip row */}
              {result && !generating && (
                <div className="flex flex-wrap gap-2">
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-violet-50 dark:bg-violet-900/30 text-violet-700 dark:text-violet-400 border border-violet-200 dark:border-violet-800">
                    {TYPE_LABELS[messageType]}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-600">
                    {TONE_LABELS[tone]}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-600">
                    {channel === 'email' ? (
                      <Mail className="w-3 h-3" />
                    ) : (
                      <MessageSquare className="w-3 h-3" />
                    )}
                    {CHANNEL_LABELS[channel]}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* ── Draft history ── */}
          <div className="border border-neutral-200 dark:border-neutral-700 rounded-xl overflow-hidden">
            <button
              onClick={() => setDraftsOpen((v) => !v)}
              className="w-full flex items-center justify-between px-4 py-3.5 bg-white dark:bg-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800/70 transition-colors"
            >
              <div className="flex items-center gap-2.5">
                <History className="w-4 h-4 text-neutral-500" />
                <span className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">
                  Draft history
                </span>
                {drafts.length > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-neutral-200 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-400">
                    {drafts.length}
                  </span>
                )}
              </div>
              <ChevronRight
                className={`w-4 h-4 text-neutral-400 transition-transform ${draftsOpen ? 'rotate-90' : ''}`}
              />
            </button>

            {draftsOpen && (
              <div className="border-t border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/40 p-4 space-y-3">
                {loadingDrafts && (
                  <div className="space-y-2">
                    {[1, 2, 3].map((i) => (
                      <div
                        key={i}
                        className="h-10 rounded-lg bg-neutral-200 dark:bg-neutral-700 animate-pulse"
                      />
                    ))}
                  </div>
                )}

                {!loadingDrafts && drafts.length === 0 && (
                  <div className="flex flex-col items-center justify-center py-8 text-center">
                    <FileText className="w-8 h-8 text-neutral-300 dark:text-neutral-600 mb-2" />
                    <p className="text-sm text-neutral-400 dark:text-neutral-500">
                      No saved drafts yet.
                    </p>
                    <p className="text-xs text-neutral-400 dark:text-neutral-500 mt-0.5">
                      Check "Save draft" before generating to keep a copy here.
                    </p>
                  </div>
                )}

                {!loadingDrafts && drafts.length > 0 && (
                  <div className="space-y-2">
                    {drafts.map((draft) => (
                      <DraftItem key={draft.id} draft={draft} onLoad={handleLoadDraft} />
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </PlanGate>
      </div>
    </Layout>
  );
}
