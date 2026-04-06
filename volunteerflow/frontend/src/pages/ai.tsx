import { useState, useEffect, useCallback, useRef } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { format, parseISO, isValid } from 'date-fns';
import Layout from '@/components/Layout';
import Card from '@/components/Card';
import Button from '@/components/Button';
import { api, ApiError } from '@/lib/api';
import { PlanGate } from '@/components/PlanGate';
import { usePlan } from '@/context/usePlan';
import { useSchedulingStats, type EventSchedulingStats } from '@/hooks/useScheduling';
import {
  useWorkflows, useAutomationStats, useTemplates,
  useToggleWorkflow, useDeleteWorkflow, useUseTemplate,
  type Workflow,
} from '@/hooks/useAutomations';
import WorkflowCard from '@/components/automation/WorkflowCard';
import TemplateGallery from '@/components/automation/TemplateGallery';
import {
  Sparkles, RefreshCw, Search, Send, Tag, Clock, ChevronDown, CheckCircle,
  AlertCircle, UserCheck, Activity, Star, Zap, Target, TrendingUp,
  Copy, Check, ChevronRight, Mail, MessageSquare, Shield, ShieldCheck, ShieldX,
  FileText, Trash2, History, Filter, BarChart2, Users, Calendar, CalendarDays,
  UserPlus, Lightbulb, ArrowRight, Clipboard, Printer, Loader2, CheckCircle2,
  AlertTriangle, LineChart, Plus, XCircle, SkipForward, Lock,
} from 'lucide-react';

// ─── Tab config ───────────────────────────────────────────────────────────────

const TABS = [
  { id: 'matching',    label: 'Matching',    icon: UserCheck },
  { id: 'messaging',   label: 'Messaging',   icon: Mail },
  { id: 'reports',     label: 'Reports',     icon: LineChart },
  { id: 'scheduling',  label: 'AI Scheduling', icon: Sparkles },
  { id: 'automations', label: 'Automations', icon: Zap },
] as const;
type TabId = typeof TABS[number]['id'];

// ═══════════════════════════════════════════════════════════════════════════════
// MATCHING — types + helpers
// ═══════════════════════════════════════════════════════════════════════════════

interface EventOption { id: string; name: string; }
interface ScoreBreakdown { skill_match: number; reliability: number; experience: number; recency: number; }
interface MatchedVolunteer {
  volunteer_id: string; name: string; email: string; score: number;
  score_breakdown: ScoreBreakdown; tags: string[]; total_hours: number; last_active: string | null;
}
interface MatchResponse { matches: MatchedVolunteer[]; }
interface EventsResponse { data: EventOption[]; }

function scoreColor(score: number) {
  if (score >= 0.75) return 'bg-emerald-500';
  if (score >= 0.5)  return 'bg-amber-400';
  return 'bg-rose-400';
}
function scoreTextColor(score: number) {
  if (score >= 0.75) return 'text-emerald-700 dark:text-emerald-400';
  if (score >= 0.5)  return 'text-amber-700 dark:text-amber-400';
  return 'text-rose-700 dark:text-rose-400';
}

function BreakdownPill({ label, value, icon }: { label: string; value: number; icon: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-600">
      {icon}{label}: {Math.round(value * 100)}%
    </span>
  );
}

function MatchSkeletonRow() {
  return (
    <tr className="animate-pulse">
      <td className="px-4 py-3"><div className="h-4 bg-neutral-200 dark:bg-neutral-700 rounded w-32" /></td>
      <td className="px-4 py-3"><div className="flex flex-col gap-1.5"><div className="h-2 bg-neutral-200 dark:bg-neutral-700 rounded-full w-full" /><div className="h-3 bg-neutral-200 dark:bg-neutral-700 rounded w-10" /></div></td>
      <td className="px-4 py-3 hidden md:table-cell"><div className="flex gap-1">{[1,2,3,4].map(i=><div key={i} className="h-5 bg-neutral-200 dark:bg-neutral-700 rounded-full w-16" />)}</div></td>
      <td className="px-4 py-3 hidden sm:table-cell"><div className="h-4 bg-neutral-200 dark:bg-neutral-700 rounded w-16" /></td>
      <td className="px-4 py-3 hidden lg:table-cell"><div className="h-4 bg-neutral-200 dark:bg-neutral-700 rounded w-20" /></td>
      <td className="px-4 py-3"><div className="h-8 bg-neutral-200 dark:bg-neutral-700 rounded-lg w-16" /></td>
    </tr>
  );
}

function MatchStatRow({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400">{icon}{label}</div>
      <span className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">{value}</span>
    </div>
  );
}

function MatchingSection() {
  const [events, setEvents] = useState<EventOption[]>([]);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [tagFilter, setTagFilter] = useState('');
  const [matches, setMatches] = useState<MatchedVolunteer[]>([]);
  const [loading, setLoading] = useState(false);
  const [rebuilding, setRebuilding] = useState(false);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [invitedIds, setInvitedIds] = useState<Set<string>>(new Set());
  const [invitingId, setInvitingId] = useState<string | null>(null);
  const [rebuildSuccess, setRebuildSuccess] = useState(false);

  useEffect(() => {
    setLoadingEvents(true);
    api.get<EventsResponse>('/events?fields=id,name&limit=200')
      .then(res => { const list = Array.isArray(res) ? (res as unknown as EventOption[]) : res?.data ?? []; setEvents(list); })
      .catch(() => setEvents([]))
      .finally(() => setLoadingEvents(false));
  }, []);

  const handleFindMatches = useCallback(async () => {
    if (!selectedEventId) return;
    setLoading(true); setError(null); setMatches([]);
    try {
      const res = await api.post<MatchResponse>('/ai/match-volunteers', { event_id: selectedEventId, top_n: 20 });
      setMatches(res?.matches ?? []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to fetch matches. Please try again.');
    } finally { setLoading(false); }
  }, [selectedEventId]);

  const handleRebuildEmbeddings = async () => {
    setRebuilding(true); setRebuildSuccess(false);
    try { await api.post('/ai/rebuild-embeddings', {}); setRebuildSuccess(true); setTimeout(() => setRebuildSuccess(false), 4000); }
    catch { /* background job may still have started */ }
    finally { setRebuilding(false); }
  };

  const handleInvite = async (volunteer: MatchedVolunteer) => {
    setInvitingId(volunteer.volunteer_id);
    try {
      await api.post('/messages/send', { to: volunteer.email, volunteer_id: volunteer.volunteer_id, event_id: selectedEventId, type: 'invite' });
      setInvitedIds(prev => new Set(prev).add(volunteer.volunteer_id));
    } catch { /* ignore */ } finally { setInvitingId(null); }
  };

  const filteredMatches = tagFilter.trim()
    ? matches.filter(m => m.tags.some(t => t.toLowerCase().includes(tagFilter.toLowerCase())))
    : matches;

  const formatLastActive = (dateStr: string | null) => {
    if (!dateStr) return '—';
    const diff = Math.floor((Date.now() - new Date(dateStr).getTime()) / 86400000);
    if (diff === 0) return 'Today'; if (diff === 1) return 'Yesterday';
    if (diff < 30) return `${diff}d ago`; if (diff < 365) return `${Math.floor(diff/30)}mo ago`;
    return `${Math.floor(diff/365)}y ago`;
  };

  return (
    <PlanGate feature="ai_matching" mode="blur">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
        <p className="text-sm text-neutral-500 dark:text-neutral-400">Find the best volunteers for any event using AI-powered matching.</p>
        <div className="flex items-center gap-2">
          {rebuildSuccess && <span className="flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400"><CheckCircle className="w-3.5 h-3.5" />Rebuild queued</span>}
          <Button variant="outline" size="sm" onClick={handleRebuildEmbeddings} disabled={rebuilding} className="gap-2">
            <RefreshCw className={`w-3.5 h-3.5 ${rebuilding ? 'animate-spin' : ''}`} />
            {rebuilding ? 'Rebuilding…' : 'Rebuild Embeddings'}
          </Button>
        </div>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        <div className="lg:col-span-1 space-y-4">
          <Card className="p-4 space-y-4">
            <h2 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Find Matches</h2>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Event</label>
              <div className="relative">
                <select value={selectedEventId} onChange={e => setSelectedEventId(e.target.value)} disabled={loadingEvents}
                  className="w-full appearance-none rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-800 text-sm text-neutral-900 dark:text-neutral-100 px-3 py-2 pr-8 focus:outline-none focus:ring-2 focus:ring-primary-500 disabled:opacity-50">
                  <option value="">{loadingEvents ? 'Loading events…' : '— Select an event —'}</option>
                  {events.map(ev => <option key={ev.id} value={ev.id}>{ev.name}</option>)}
                </select>
                <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Filter by tag (optional)</label>
              <div className="relative">
                <Tag className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-neutral-400" />
                <input type="text" placeholder="e.g. medical, bilingual" value={tagFilter} onChange={e => setTagFilter(e.target.value)}
                  className="w-full pl-8 pr-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-800 text-sm text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500" />
              </div>
            </div>
            <Button variant="primary" size="sm" className="w-full gap-2" onClick={handleFindMatches} disabled={!selectedEventId || loading}>
              <Search className="w-3.5 h-3.5" />{loading ? 'Finding matches…' : 'Find Matches'}
            </Button>
            {matches.length > 0 && (
              <p className="text-xs text-neutral-400 dark:text-neutral-500 text-center">
                {filteredMatches.length} of {matches.length} result{matches.length !== 1 ? 's' : ''}{tagFilter ? ' match filter' : ''}
              </p>
            )}
          </Card>
          {matches.length > 0 && (
            <Card className="p-4 space-y-3">
              <h3 className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide">Match Summary</h3>
              <div className="space-y-2">
                <MatchStatRow icon={<Star className="w-3.5 h-3.5 text-amber-500" />} label="Avg score" value={`${Math.round((matches.reduce((s,m)=>s+m.score,0)/matches.length)*100)}%`} />
                <MatchStatRow icon={<UserCheck className="w-3.5 h-3.5 text-emerald-500" />} label="Strong fits (≥75%)" value={String(matches.filter(m=>m.score>=0.75).length)} />
                <MatchStatRow icon={<Activity className="w-3.5 h-3.5 text-primary-500" />} label="Active last 30d" value={String(matches.filter(m=>m.last_active&&Date.now()-new Date(m.last_active).getTime()<30*86400000).length)} />
              </div>
            </Card>
          )}
        </div>
        <div className="lg:col-span-3">
          {!selectedEventId && !loading && matches.length === 0 && (
            <Card className="p-12 flex flex-col items-center justify-center text-center">
              <div className="w-14 h-14 rounded-2xl bg-violet-50 dark:bg-violet-900/30 flex items-center justify-center mb-4"><Target className="w-7 h-7 text-violet-400" /></div>
              <h3 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300 mb-1">Select an event to get started</h3>
              <p className="text-xs text-neutral-400 dark:text-neutral-500 max-w-xs">Choose an event from the panel on the left, then click "Find Matches" to see AI-ranked volunteers.</p>
            </Card>
          )}
          {selectedEventId && !loading && matches.length === 0 && (
            <Card className="p-12 flex flex-col items-center justify-center text-center">
              <div className="w-14 h-14 rounded-2xl bg-neutral-100 dark:bg-neutral-700/50 flex items-center justify-center mb-4"><Search className="w-7 h-7 text-neutral-400" /></div>
              <h3 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300 mb-1">No matches yet</h3>
              <p className="text-xs text-neutral-400 dark:text-neutral-500 max-w-xs">Click "Find Matches" to run the AI matching engine against this event.</p>
            </Card>
          )}
          {error && (
            <Card className="p-4 mb-4 flex items-center gap-3 border-danger-200 dark:border-danger-800 bg-danger-50 dark:bg-danger-900/20">
              <AlertCircle className="w-4 h-4 text-danger-500 flex-shrink-0" />
              <p className="text-sm text-danger-700 dark:text-danger-400">{error}</p>
            </Card>
          )}
          {(loading || filteredMatches.length > 0) && (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/60">
                      {['Volunteer','Score','Breakdown','Hours','Last Active','Action'].map((h,i) => (
                        <th key={h} className={`px-4 py-3 text-left text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide${i===2?' hidden md:table-cell':i===3?' hidden sm:table-cell':i===4?' hidden lg:table-cell':i===5?' text-right':''}`}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700/60">
                    {loading
                      ? Array.from({length:6}).map((_,i)=><MatchSkeletonRow key={i} />)
                      : filteredMatches.map(match => (
                        <tr key={match.volunteer_id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors">
                          <td className="px-4 py-3">
                            <div className="font-medium text-neutral-900 dark:text-neutral-100">{match.name}</div>
                            {match.tags.length > 0 && (
                              <div className="flex flex-wrap gap-1 mt-1">
                                {match.tags.slice(0,3).map(tag=><span key={tag} className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-400">{tag}</span>)}
                                {match.tags.length>3&&<span className="text-[10px] text-neutral-400">+{match.tags.length-3}</span>}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 min-w-[110px]">
                            <div className="flex items-center gap-2">
                              <div className="flex-1 h-2 rounded-full bg-neutral-200 dark:bg-neutral-700 overflow-hidden">
                                <div className={`h-full rounded-full transition-all ${scoreColor(match.score)}`} style={{width:`${Math.round(match.score*100)}%`}} />
                              </div>
                              <span className={`text-xs font-semibold tabular-nums w-9 text-right ${scoreTextColor(match.score)}`}>{Math.round(match.score*100)}%</span>
                            </div>
                          </td>
                          <td className="px-4 py-3 hidden md:table-cell">
                            <div className="flex flex-wrap gap-1">
                              <BreakdownPill label="Skill" value={match.score_breakdown.skill_match} icon={<Zap className="w-2.5 h-2.5" />} />
                              <BreakdownPill label="Reliability" value={match.score_breakdown.reliability} icon={<CheckCircle className="w-2.5 h-2.5" />} />
                              <BreakdownPill label="Exp" value={match.score_breakdown.experience} icon={<Star className="w-2.5 h-2.5" />} />
                              <BreakdownPill label="Recency" value={match.score_breakdown.recency} icon={<TrendingUp className="w-2.5 h-2.5" />} />
                            </div>
                          </td>
                          <td className="px-4 py-3 hidden sm:table-cell">
                            <div className="flex items-center gap-1.5 text-neutral-700 dark:text-neutral-300">
                              <Clock className="w-3.5 h-3.5 text-neutral-400" />
                              <span className="font-medium tabular-nums">{match.total_hours.toLocaleString()}</span>
                              <span className="text-xs text-neutral-400">hrs</span>
                            </div>
                          </td>
                          <td className="px-4 py-3 hidden lg:table-cell text-xs text-neutral-500 dark:text-neutral-400">{formatLastActive(match.last_active)}</td>
                          <td className="px-4 py-3 text-right">
                            {invitedIds.has(match.volunteer_id)
                              ? <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400"><CheckCircle className="w-3.5 h-3.5" />Invited</span>
                              : <Button variant="outline" size="sm" onClick={()=>handleInvite(match)} disabled={invitingId===match.volunteer_id} className="gap-1.5">
                                  <Send className="w-3 h-3" />{invitingId===match.volunteer_id?'Sending…':'Invite'}
                                </Button>
                            }
                          </td>
                        </tr>
                      ))
                    }
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      </div>
    </PlanGate>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// MESSAGING — types + helpers
// ═══════════════════════════════════════════════════════════════════════════════

type MessageType = 'reminder' | 'thankyou' | 'urgent_fill' | 'announcement';
type Tone = 'friendly' | 'professional' | 'urgent';
type Channel = 'email' | 'sms';

interface GeneratePayload { message_type: MessageType; tone: Tone; channel: Channel; save_draft: boolean; variables: Record<string, string>; }
interface GeneratedMessage { subject: string; body: string; moderation: { passed: boolean; reason?: string }; }
interface MessageDraft { id: string; message_type: MessageType; tone: Tone; channel: Channel; subject: string; body: string; created_at: string; }

const COMMON_VARS = [
  { key: 'volunteer_name', label: 'Volunteer name', placeholder: 'e.g. Sarah' },
  { key: 'org_name',       label: 'Organization name', placeholder: 'e.g. City Rescue Mission' },
  { key: 'event_name',     label: 'Event name', placeholder: 'e.g. Saturday Food Drive' },
];
const TYPE_EXTRA_VARS: Record<MessageType, Array<{key:string;label:string;placeholder:string}>> = {
  reminder:     [{ key:'event_date',label:'Event date',placeholder:'e.g. April 5, 2026' },{ key:'event_time',label:'Event time',placeholder:'e.g. 9:00 AM – 12:00 PM' }],
  thankyou:     [{ key:'hours_logged',label:'Hours logged',placeholder:'e.g. 4' }],
  urgent_fill:  [{ key:'event_date',label:'Event date',placeholder:'e.g. April 5, 2026' },{ key:'event_time',label:'Event time',placeholder:'e.g. 9:00 AM – 12:00 PM' },{ key:'shift_slots_remaining',label:'Slots remaining',placeholder:'e.g. 3' }],
  announcement: [{ key:'announcement_text',label:'Announcement text',placeholder:'Enter the announcement body…' }],
};
const TYPE_LABELS: Record<MessageType,string> = { reminder:'Shift Reminder',thankyou:'Thank You',urgent_fill:'Urgent Fill',announcement:'Announcement' };
const TONE_LABELS: Record<Tone,string> = { friendly:'Friendly',professional:'Professional',urgent:'Urgent' };
const CHANNEL_LABELS: Record<Channel,string> = { email:'Email',sms:'SMS' };
const SMS_LIMIT = 160;

function MsgSelectField<T extends string>({ label, value, options, onChange }: { label:string; value:T; options:Array<{value:T;label:string}>; onChange:(v:T)=>void }) {
  return (
    <div className="space-y-1.5">
      <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">{label}</label>
      <div className="relative">
        <select value={value} onChange={e=>onChange(e.target.value as T)}
          className="w-full appearance-none rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-800 text-sm text-neutral-900 dark:text-neutral-100 px-3 py-2 pr-8 focus:outline-none focus:ring-2 focus:ring-primary-500">
          {options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
      </div>
    </div>
  );
}

function DraftItem({ draft, onLoad }: { draft:MessageDraft; onLoad:(d:MessageDraft)=>void }) {
  const [expanded, setExpanded] = useState(false);
  const fmt = (s:string) => new Date(s).toLocaleDateString('en-US',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
  return (
    <div className="border border-neutral-200 dark:border-neutral-700 rounded-lg overflow-hidden">
      <button onClick={()=>setExpanded(v=>!v)} className="w-full flex items-center justify-between px-3 py-2.5 text-left hover:bg-neutral-50 dark:hover:bg-neutral-800/60 transition-colors">
        <div className="flex items-center gap-2 min-w-0">
          {draft.channel==='email'?<Mail className="w-3.5 h-3.5 text-neutral-400 flex-shrink-0"/>:<MessageSquare className="w-3.5 h-3.5 text-neutral-400 flex-shrink-0"/>}
          <span className="text-xs font-medium text-neutral-700 dark:text-neutral-300 truncate">{draft.subject||TYPE_LABELS[draft.message_type]}</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-700 text-neutral-500 dark:text-neutral-400 flex-shrink-0">{TYPE_LABELS[draft.message_type]}</span>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0 ml-2">
          <span className="text-[10px] text-neutral-400">{fmt(draft.created_at)}</span>
          <ChevronRight className={`w-3.5 h-3.5 text-neutral-400 transition-transform ${expanded?'rotate-90':''}`} />
        </div>
      </button>
      {expanded && (
        <div className="border-t border-neutral-200 dark:border-neutral-700 px-3 py-2.5 bg-neutral-50 dark:bg-neutral-800/40 space-y-2">
          <p className="text-xs text-neutral-600 dark:text-neutral-400 whitespace-pre-wrap line-clamp-4">{draft.body}</p>
          <Button variant="outline" size="sm" onClick={()=>onLoad(draft)} className="gap-1.5 text-xs"><FileText className="w-3 h-3" />Load into editor</Button>
        </div>
      )}
    </div>
  );
}

function MessagingSection() {
  const [messageType, setMessageType] = useState<MessageType>('reminder');
  const [tone, setTone] = useState<Tone>('friendly');
  const [channel, setChannel] = useState<Channel>('email');
  const [saveDraft, setSaveDraft] = useState(false);
  const [variables, setVariables] = useState<Record<string,string>>({});
  const [result, setResult] = useState<GeneratedMessage|null>(null);
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string|null>(null);
  const [copied, setCopied] = useState(false);
  const [drafts, setDrafts] = useState<MessageDraft[]>([]);
  const [draftsOpen, setDraftsOpen] = useState(false);
  const [loadingDrafts, setLoadingDrafts] = useState(false);

  const allVarFields = [...COMMON_VARS, ...(TYPE_EXTRA_VARS[messageType]??[])];
  useEffect(()=>{ setResult(null); setGenError(null); },[messageType,tone,channel]);
  useEffect(()=>{
    if (!draftsOpen) return;
    setLoadingDrafts(true);
    api.get<MessageDraft[]|{data:MessageDraft[]}>('/ai/message-drafts')
      .then(res=>{ const list=Array.isArray(res)?(res as MessageDraft[]):(res as {data:MessageDraft[]}).data??[]; setDrafts(list); })
      .catch(()=>setDrafts([]))
      .finally(()=>setLoadingDrafts(false));
  },[draftsOpen]);

  const setVar = (key:string,value:string) => setVariables(prev=>({...prev,[key]:value}));

  const handleGenerate = async () => {
    setGenerating(true); setGenError(null); setResult(null);
    try {
      const payload: GeneratePayload = { message_type:messageType, tone, channel, save_draft:saveDraft, variables };
      setResult(await api.post<GeneratedMessage>('/ai/generate-message', payload));
    } catch(err) { setGenError(err instanceof ApiError?err.message:'Failed to generate message. Please try again.'); }
    finally { setGenerating(false); }
  };

  const handleCopy = () => {
    if (!result) return;
    const text = channel==='email'&&result.subject?`Subject: ${result.subject}\n\n${result.body}`:result.body;
    navigator.clipboard.writeText(text).then(()=>{ setCopied(true); setTimeout(()=>setCopied(false),2000); });
  };

  const handleLoadDraft = (draft:MessageDraft) => {
    setMessageType(draft.message_type); setTone(draft.tone); setChannel(draft.channel);
    setResult({ subject:draft.subject, body:draft.body, moderation:{passed:true} });
    setDraftsOpen(false);
  };

  const charCount = result?.body?.length??0;
  const smsOverLimit = channel==='sms'&&charCount>SMS_LIMIT;
  const smsSegments = channel==='sms'?Math.ceil(charCount/SMS_LIMIT):null;

  return (
    <PlanGate feature="ai_messaging" mode="blur">
      <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-4">Generate personalized volunteer messages in seconds.</p>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="space-y-4">
          <Card className="p-5 space-y-4">
            <h2 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Message settings</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <MsgSelectField<MessageType> label="Message type" value={messageType} onChange={setMessageType} options={(Object.keys(TYPE_LABELS) as MessageType[]).map(k=>({value:k,label:TYPE_LABELS[k]}))} />
              <MsgSelectField<Tone> label="Tone" value={tone} onChange={setTone} options={(Object.keys(TONE_LABELS) as Tone[]).map(k=>({value:k,label:TONE_LABELS[k]}))} />
              <MsgSelectField<Channel> label="Channel" value={channel} onChange={setChannel} options={(Object.keys(CHANNEL_LABELS) as Channel[]).map(k=>({value:k,label:CHANNEL_LABELS[k]}))} />
            </div>
            <div className="flex items-center gap-2 p-2.5 rounded-lg bg-neutral-50 dark:bg-neutral-800/60 border border-neutral-200 dark:border-neutral-700">
              {channel==='email'?<Mail className="w-3.5 h-3.5 text-primary-500"/>:<MessageSquare className="w-3.5 h-3.5 text-emerald-500"/>}
              <span className="text-xs text-neutral-600 dark:text-neutral-400">
                {channel==='email'?'Generating an email — subject line and body will be included.':`Generating an SMS — keep it under ${SMS_LIMIT} characters for a single segment.`}
              </span>
            </div>
          </Card>
          <Card className="p-5 space-y-4">
            <h2 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Message variables</h2>
            <div className="space-y-3">
              {allVarFields.map(field=>(
                <div key={field.key} className="space-y-1.5">
                  <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">{field.label}</label>
                  {field.key==='announcement_text'
                    ? <textarea rows={3} value={variables[field.key]??''} onChange={e=>setVar(field.key,e.target.value)} placeholder={field.placeholder} className="w-full rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-800 text-sm text-neutral-900 dark:text-neutral-100 px-3 py-2 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none" />
                    : <input type="text" value={variables[field.key]??''} onChange={e=>setVar(field.key,e.target.value)} placeholder={field.placeholder} className="w-full rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-800 text-sm text-neutral-900 dark:text-neutral-100 px-3 py-2 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500" />
                  }
                </div>
              ))}
            </div>
          </Card>
          <div className="flex items-center justify-between gap-3">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input type="checkbox" checked={saveDraft} onChange={e=>setSaveDraft(e.target.checked)} className="w-4 h-4 rounded border-neutral-300 dark:border-neutral-600 text-primary-600 focus:ring-primary-500" />
              <span className="text-sm text-neutral-600 dark:text-neutral-400">Save draft</span>
            </label>
            <Button variant="primary" size="md" onClick={handleGenerate} disabled={generating} className="gap-2">
              <Send className="w-4 h-4" />{generating?'Generating…':'Generate'}
            </Button>
          </div>
          {genError && (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-danger-50 dark:bg-danger-900/20 border border-danger-200 dark:border-danger-800">
              <AlertCircle className="w-4 h-4 text-danger-500 flex-shrink-0 mt-0.5" />
              <p className="text-sm text-danger-700 dark:text-danger-400">{genError}</p>
            </div>
          )}
        </div>
        <div className="space-y-4">
          {!result&&!generating&&(
            <Card className="p-12 flex flex-col items-center justify-center text-center min-h-[320px]">
              <div className="w-14 h-14 rounded-2xl bg-violet-50 dark:bg-violet-900/30 flex items-center justify-center mb-4"><Sparkles className="w-7 h-7 text-violet-300 dark:text-violet-600"/></div>
              <h3 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300 mb-1">Your message preview will appear here</h3>
              <p className="text-xs text-neutral-400 dark:text-neutral-500 max-w-xs">Fill in the settings and variables on the left, then click Generate.</p>
            </Card>
          )}
          {generating&&(
            <Card className="p-8 flex flex-col items-center justify-center text-center min-h-[320px] gap-4">
              <div className="relative w-10 h-10">
                <div className="absolute inset-0 rounded-full border-2 border-violet-200 dark:border-violet-800"/>
                <div className="absolute inset-0 rounded-full border-2 border-violet-600 border-t-transparent animate-spin"/>
              </div>
              <p className="text-sm text-neutral-500 dark:text-neutral-400">Generating your message…</p>
            </Card>
          )}
          {result&&!generating&&(
            <Card className="overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 border-b border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/60">
                <div className="flex items-center gap-2">
                  {channel==='email'?<Mail className="w-4 h-4 text-primary-500"/>:<MessageSquare className="w-4 h-4 text-emerald-500"/>}
                  <span className="text-xs font-semibold text-neutral-600 dark:text-neutral-400 uppercase tracking-wide">{CHANNEL_LABELS[channel]} Preview</span>
                </div>
                <div className="flex items-center gap-2">
                  {result.moderation.passed
                    ? <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800"><ShieldCheck className="w-3 h-3"/>Passed</span>
                    : <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-danger-50 dark:bg-danger-900/30 text-danger-700 dark:text-danger-400 border border-danger-200 dark:border-danger-800"><ShieldX className="w-3 h-3"/>Failed</span>
                  }
                  <button onClick={handleCopy} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-colors">
                    {copied?<><Check className="w-3.5 h-3.5 text-emerald-500"/>Copied</>:<><Copy className="w-3.5 h-3.5"/>Copy</>}
                  </button>
                </div>
              </div>
              {!result.moderation.passed&&result.moderation.reason&&(
                <div className="flex items-start gap-2.5 px-4 py-3 bg-danger-50 dark:bg-danger-900/20 border-b border-danger-200 dark:border-danger-800">
                  <Shield className="w-4 h-4 text-danger-500 flex-shrink-0 mt-0.5"/><p className="text-xs text-danger-700 dark:text-danger-400">{result.moderation.reason}</p>
                </div>
              )}
              {channel==='email'&&result.subject&&(
                <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-700">
                  <span className="text-xs font-semibold text-neutral-400 uppercase tracking-wide mr-2">Subject</span>
                  <span className="text-sm font-medium text-neutral-900 dark:text-neutral-100">{result.subject}</span>
                </div>
              )}
              <div className="px-4 py-4"><pre className="whitespace-pre-wrap text-sm text-neutral-800 dark:text-neutral-200 font-sans leading-relaxed">{result.body}</pre></div>
              {channel==='sms'&&(
                <div className="px-4 pb-4 pt-0 flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-neutral-400"/>
                    <span className={`text-xs font-medium tabular-nums ${smsOverLimit?'text-danger-600 dark:text-danger-400':'text-neutral-500 dark:text-neutral-400'}`}>{charCount}/{SMS_LIMIT} characters</span>
                  </div>
                  {smsSegments&&smsSegments>1&&<span className="text-xs text-amber-600 dark:text-amber-400 font-medium">{smsSegments} SMS segments</span>}
                </div>
              )}
            </Card>
          )}
          {result&&!generating&&(
            <div className="flex flex-wrap gap-2">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-violet-50 dark:bg-violet-900/30 text-violet-700 dark:text-violet-400 border border-violet-200 dark:border-violet-800">{TYPE_LABELS[messageType]}</span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-600">{TONE_LABELS[tone]}</span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-600">
                {channel==='email'?<Mail className="w-3 h-3"/>:<MessageSquare className="w-3 h-3"/>}{CHANNEL_LABELS[channel]}
              </span>
            </div>
          )}
        </div>
      </div>
      <div className="border border-neutral-200 dark:border-neutral-700 rounded-xl overflow-hidden mt-6">
        <button onClick={()=>setDraftsOpen(v=>!v)} className="w-full flex items-center justify-between px-4 py-3.5 bg-white dark:bg-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800/70 transition-colors">
          <div className="flex items-center gap-2.5">
            <History className="w-4 h-4 text-neutral-500"/>
            <span className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Draft history</span>
            {drafts.length>0&&<span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-neutral-200 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-400">{drafts.length}</span>}
          </div>
          <ChevronRight className={`w-4 h-4 text-neutral-400 transition-transform ${draftsOpen?'rotate-90':''}`}/>
        </button>
        {draftsOpen&&(
          <div className="border-t border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/40 p-4 space-y-3">
            {loadingDrafts&&<div className="space-y-2">{[1,2,3].map(i=><div key={i} className="h-10 rounded-lg bg-neutral-200 dark:bg-neutral-700 animate-pulse"/>)}</div>}
            {!loadingDrafts&&drafts.length===0&&(
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <FileText className="w-8 h-8 text-neutral-300 dark:text-neutral-600 mb-2"/>
                <p className="text-sm text-neutral-400 dark:text-neutral-500">No saved drafts yet.</p>
                <p className="text-xs text-neutral-400 dark:text-neutral-500 mt-0.5">Check "Save draft" before generating to keep a copy here.</p>
              </div>
            )}
            {!loadingDrafts&&drafts.length>0&&<div className="space-y-2">{drafts.map(d=><DraftItem key={d.id} draft={d} onLoad={handleLoadDraft}/>)}</div>}
          </div>
        )}
      </div>
    </PlanGate>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// REPORTS — types + helpers
// ═══════════════════════════════════════════════════════════════════════════════

interface Program { id: string; name: string; }
interface ReportMetrics { total_volunteers:number; total_hours:number; total_events:number; new_volunteers:number; retention_rate:number; avg_hours_per_volunteer:number; }
interface AiReport { title:string; period:string; metrics:ReportMetrics; summary:string; insights:string[]; recommendations:string[]; }
interface ReportForm { date_from:string; date_to:string; program_id:string; }

function ReportMetricCard({ icon, label, value, color }: { icon:React.ReactNode; label:string; value:string|number; color:string }) {
  return (
    <div className={`flex flex-col gap-2 p-4 rounded-xl border ${color}`}>
      <div className="flex items-center gap-2 text-sm font-medium opacity-75">{icon}<span>{label}</span></div>
      <p className="text-3xl font-extrabold tracking-tight">{value}</p>
    </div>
  );
}

function ReportsSection() {
  const [programs, setPrograms] = useState<Program[]>([]);
  const [form, setForm] = useState<ReportForm>({ date_from:'', date_to:'', program_id:'' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string|null>(null);
  const [report, setReport] = useState<AiReport|null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(()=>{ api.get<{data:Program[]}>('/programs').then(res=>setPrograms(res.data??[])).catch(()=>setPrograms([])); },[]);

  const set = (k:keyof ReportForm)=>(v:string)=>setForm(f=>({...f,[k]:v}));

  const handleGenerate = async () => {
    if (!form.date_from||!form.date_to) { setError('Please select a date range.'); return; }
    setError(null); setLoading(true);
    try {
      const payload: Record<string,string> = { date_from:form.date_from, date_to:form.date_to };
      if (form.program_id) payload.program_id = form.program_id;
      setReport(await api.post<AiReport>('/ai/generate-report', payload));
    } catch(err) { setError(err instanceof Error?err.message:'Failed to generate report. Please try again.'); }
    finally { setLoading(false); }
  };

  const buildReportText = (r:AiReport) => [
    r.title, `Period: ${r.period}`, '', '── METRICS ──',
    `Total Volunteers: ${r.metrics.total_volunteers}`,`Total Hours: ${r.metrics.total_hours.toLocaleString()}`,
    `Total Events: ${r.metrics.total_events}`,`New Volunteers: ${r.metrics.new_volunteers}`,
    `Retention Rate: ${r.metrics.retention_rate}%`,`Avg Hours / Volunteer: ${r.metrics.avg_hours_per_volunteer}`,
    '', '── SUMMARY ──', r.summary, '', '── INSIGHTS ──', ...r.insights.map(i=>`• ${i}`),
    '', '── RECOMMENDATIONS ──', ...r.recommendations.map(rec=>`→ ${rec}`),
  ].join('\n');

  const handleCopy = async () => {
    if (!report) return;
    try { await navigator.clipboard.writeText(buildReportText(report)); setCopied(true); setTimeout(()=>setCopied(false),2500); } catch { /* ignore */ }
  };

  return (
    <PlanGate feature="ai_reports" mode="blur">
      <div className="max-w-4xl space-y-6">
        <p className="text-sm text-neutral-500 dark:text-neutral-400">Generate grant-ready impact reports and insights from your volunteer data.</p>
        <Card className="p-6">
          <h2 className="text-sm font-bold text-neutral-700 dark:text-neutral-300 mb-4 uppercase tracking-wide flex items-center gap-2"><Filter className="w-4 h-4"/>Report Parameters</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1"><span className="flex items-center gap-1"><Calendar className="w-3.5 h-3.5"/>Start Date<span className="text-red-500 ml-0.5">*</span></span></label>
              <input type="date" value={form.date_from} onChange={e=>set('date_from')(e.target.value)} className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"/>
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1"><span className="flex items-center gap-1"><Calendar className="w-3.5 h-3.5"/>End Date<span className="text-red-500 ml-0.5">*</span></span></label>
              <input type="date" value={form.date_to} onChange={e=>set('date_to')(e.target.value)} className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"/>
            </div>
          </div>
          <div className="mb-5">
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">Program (optional)</label>
            <select value={form.program_id} onChange={e=>set('program_id')(e.target.value)} className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500">
              <option value="">— All programs —</option>
              {programs.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          {error&&<div className="flex items-center gap-2 mb-4 p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg text-sm text-red-700 dark:text-red-400"><AlertCircle className="w-4 h-4 flex-shrink-0"/>{error}</div>}
          <Button onClick={handleGenerate} disabled={loading||!form.date_from||!form.date_to} className="gap-2">
            {loading?<><Loader2 className="w-4 h-4 animate-spin"/>Generating…</>:<><Sparkles className="w-4 h-4"/>Generate Report</>}
          </Button>
        </Card>
        {loading&&(
          <Card className="p-10 flex flex-col items-center justify-center gap-3 text-center">
            <Loader2 className="w-10 h-10 text-violet-500 animate-spin"/>
            <p className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Analyzing your volunteer data…</p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">This may take a few seconds.</p>
          </Card>
        )}
        {!loading&&report&&(
          <div className="space-y-5" id="report-print-area">
            <Card className="p-6">
              <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">{report.title}</h2>
                  <span className="inline-flex items-center gap-1.5 mt-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-violet-100 dark:bg-violet-900/40 text-violet-700 dark:text-violet-300"><CalendarDays className="w-3 h-3"/>{report.period}</span>
                </div>
                <div className="flex gap-2 print:hidden">
                  <Button variant="secondary" size="sm" onClick={handleCopy} className="gap-1.5">
                    {copied?<><CheckCircle className="w-3.5 h-3.5 text-green-500"/>Copied!</>:<><Clipboard className="w-3.5 h-3.5"/>Copy Report</>}
                  </Button>
                  <Button variant="outline" size="sm" onClick={()=>window.print()} className="gap-1.5"><Printer className="w-3.5 h-3.5"/>Print / Save PDF</Button>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <ReportMetricCard icon={<Users className="w-4 h-4"/>} label="Total Volunteers" value={report.metrics.total_volunteers.toLocaleString()} color="border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-900/20 text-blue-900 dark:text-blue-100"/>
                <ReportMetricCard icon={<Clock className="w-4 h-4"/>} label="Total Hours" value={report.metrics.total_hours.toLocaleString()} color="border-green-200 dark:border-green-800 bg-green-50 dark:bg-green-900/20 text-green-900 dark:text-green-100"/>
                <ReportMetricCard icon={<CalendarDays className="w-4 h-4"/>} label="Total Events" value={report.metrics.total_events.toLocaleString()} color="border-orange-200 dark:border-orange-800 bg-orange-50 dark:bg-orange-900/20 text-orange-900 dark:text-orange-100"/>
                <ReportMetricCard icon={<UserPlus className="w-4 h-4"/>} label="New Volunteers" value={report.metrics.new_volunteers.toLocaleString()} color="border-purple-200 dark:border-purple-800 bg-purple-50 dark:bg-purple-900/20 text-purple-900 dark:text-purple-100"/>
                <ReportMetricCard icon={<TrendingUp className="w-4 h-4"/>} label="Retention Rate" value={`${report.metrics.retention_rate}%`} color="border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-900/20 text-teal-900 dark:text-teal-100"/>
                <ReportMetricCard icon={<Activity className="w-4 h-4"/>} label="Avg Hrs / Volunteer" value={report.metrics.avg_hours_per_volunteer} color="border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-900/20 text-rose-900 dark:text-rose-100"/>
              </div>
            </Card>
            <Card className="p-6">
              <h3 className="text-sm font-bold text-neutral-700 dark:text-neutral-300 uppercase tracking-wide mb-3 flex items-center gap-2"><BarChart2 className="w-4 h-4"/>Summary</h3>
              <p className="text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed whitespace-pre-wrap">{report.summary}</p>
            </Card>
            {report.insights.length>0&&(
              <Card className="p-6">
                <h3 className="text-sm font-bold text-neutral-700 dark:text-neutral-300 uppercase tracking-wide mb-3 flex items-center gap-2"><Lightbulb className="w-4 h-4 text-yellow-500"/>Key Insights</h3>
                <ul className="space-y-2.5">{report.insights.map((insight,i)=><li key={i} className="flex items-start gap-2.5 text-sm text-neutral-700 dark:text-neutral-300"><Lightbulb className="w-4 h-4 text-yellow-400 flex-shrink-0 mt-0.5"/><span>{insight}</span></li>)}</ul>
              </Card>
            )}
            {report.recommendations.length>0&&(
              <Card className="p-6">
                <h3 className="text-sm font-bold text-neutral-700 dark:text-neutral-300 uppercase tracking-wide mb-3 flex items-center gap-2"><ArrowRight className="w-4 h-4 text-green-500"/>Recommendations</h3>
                <ul className="space-y-2.5">{report.recommendations.map((rec,i)=><li key={i} className="flex items-start gap-2.5 text-sm text-neutral-700 dark:text-neutral-300"><ArrowRight className="w-4 h-4 text-green-500 flex-shrink-0 mt-0.5"/><span>{rec}</span></li>)}</ul>
              </Card>
            )}
          </div>
        )}
      </div>
    </PlanGate>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// SCHEDULING — helpers
// ═══════════════════════════════════════════════════════════════════════════════

function FillPill({ pct }: { pct: number }) {
  const color = pct>=80
    ? 'bg-success-100 dark:bg-success-900/40 text-success-700 dark:text-success-400'
    : pct>=40
    ? 'bg-warning-100 dark:bg-warning-900/40 text-warning-700 dark:text-warning-400'
    : 'bg-danger-100 dark:bg-danger-900/40 text-danger-700 dark:text-danger-400';
  return <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${color}`}>{pct}% filled</span>;
}

function FillBar({ assigned, capacity, pct }: { assigned:number; capacity:number; pct:number }) {
  const barColor = pct>=80?'bg-success-500':pct>=40?'bg-warning-400':'bg-danger-400';
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 bg-neutral-200 dark:bg-neutral-600 rounded-full h-2 overflow-hidden">
        <div className={`h-2 rounded-full transition-all ${barColor}`} style={{width:`${pct}%`}}/>
      </div>
      <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400 tabular-nums w-14 text-right shrink-0">{assigned}/{capacity}</span>
    </div>
  );
}

type FilterMode = 'all' | 'understaffed' | 'full';

function SchedulingSection() {
  const router = useRouter();
  const { data: stats, isLoading } = useSchedulingStats();
  const [filter, setFilter] = useState<FilterMode>('all');

  const filtered: EventSchedulingStats[] = stats.filter(e => {
    if (filter==='understaffed') return e.fillRate<80;
    if (filter==='full')         return e.fillRate>=80;
    return true;
  });

  const totalEvents=stats.length, totalAssigned=stats.reduce((s,e)=>s+e.assigned,0), totalCapacity=stats.reduce((s,e)=>s+e.totalCapacity,0);
  const overallFill=totalCapacity>0?Math.round((totalAssigned/totalCapacity)*100):0;
  const pendingAI=stats.reduce((s,e)=>s+e.pendingSuggestions,0);
  const understaffed=stats.filter(e=>e.fillRate<50).length;

  const FILTERS: {value:FilterMode;label:string;icon:React.ReactNode}[] = [
    {value:'all',        label:'All events',   icon:<CalendarDays className="w-3.5 h-3.5"/>},
    {value:'understaffed',label:'Understaffed', icon:<AlertTriangle className="w-3.5 h-3.5"/>},
    {value:'full',       label:'Well staffed',  icon:<CheckCircle2 className="w-3.5 h-3.5"/>},
  ];

  return (
    <PlanGate feature="workflow_automation">
      {/* ── Header ── */}
      <div className="flex items-start justify-between gap-4 mb-6">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Sparkles className="w-5 h-5 text-primary-600 dark:text-primary-400" />
            <h2 className="text-lg font-bold text-neutral-900 dark:text-neutral-100">AI Scheduling</h2>
          </div>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            Automatically match volunteers to shifts using AI-powered recommendations.
          </p>
        </div>
        {/* Overall fill rate widget */}
        {!isLoading && totalEvents > 0 && (
          <div className="flex-shrink-0 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl px-4 py-3 text-right min-w-[148px]">
            <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 mb-1">Overall fill</p>
            <p className="text-lg font-bold text-neutral-900 dark:text-neutral-100">
              {overallFill}%
              <span className="ml-1 text-xs font-normal text-neutral-400">{totalAssigned}/{totalCapacity}</span>
            </p>
            <div className="mt-1.5 h-1.5 bg-neutral-100 dark:bg-neutral-700 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full ${overallFill>=80?'bg-success-500':overallFill>=40?'bg-warning-400':'bg-danger-400'}`}
                style={{width:`${overallFill}%`}}
              />
            </div>
          </div>
        )}
      </div>

      {/* ── Stat cards ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {[
          { label:'Events', value:totalEvents, icon:<CalendarDays className="w-5 h-5 text-primary-600 dark:text-primary-400"/>, bg:'bg-primary-100 dark:bg-primary-900/40' },
          { label:'Pending AI', value:pendingAI, icon:<Sparkles className="w-5 h-5 text-primary-600 dark:text-primary-400"/>, bg:'bg-primary-100 dark:bg-primary-900/40', sub:'Ready to review' },
          { label:'Understaffed', value:understaffed, icon:<AlertTriangle className="w-5 h-5 text-warning-600 dark:text-warning-400"/>, bg:'bg-warning-100 dark:bg-warning-900/40', sub:'Below 50% fill' },
          { label:'Fully staffed', value:stats.filter(e=>e.fillRate>=100).length, icon:<CheckCircle2 className="w-5 h-5 text-success-600 dark:text-success-400"/>, bg:'bg-success-100 dark:bg-success-900/40' },
        ].map(({label,value,icon,bg,sub})=>(
          <div key={label} className="bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 p-4 flex items-center gap-3">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${bg}`}>{icon}</div>
            <div className="min-w-0">
              <p className="text-xl font-bold text-neutral-900 dark:text-neutral-100 leading-none">{value}</p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">{label}</p>
              {sub&&<p className="text-[10px] text-neutral-400 dark:text-neutral-500">{sub}</p>}
            </div>
          </div>
        ))}
      </div>

      {/* ── Event list card ── */}
      <Card>
        {/* Card header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <h3 className="text-base font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
            Upcoming events
            {!isLoading&&(
              <span className="text-[10px] font-bold bg-neutral-100 dark:bg-neutral-700 text-neutral-500 dark:text-neutral-400 px-1.5 py-0.5 rounded-full">{filtered.length}</span>
            )}
          </h3>
          {/* Pill-style filter tabs — matches messages page tab style */}
          <div role="tablist" className="flex gap-1 bg-neutral-100 dark:bg-neutral-800 p-1 rounded-xl w-fit">
            {FILTERS.map(f=>(
              <button
                key={f.value}
                role="tab"
                aria-selected={filter===f.value}
                onClick={()=>setFilter(f.value)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-semibold transition-all whitespace-nowrap ${
                  filter===f.value
                    ? 'bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 shadow-sm'
                    : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200'
                }`}
              >
                {f.icon}{f.label}
              </button>
            ))}
          </div>
        </div>

        {/* List */}
        {isLoading ? (
          <div className="space-y-3">
            {[...Array(4)].map((_,i)=>(
              <div key={i} className="flex items-center gap-4 p-4 rounded-xl border border-neutral-200 dark:border-neutral-700 animate-pulse">
                <div className="w-10 h-10 rounded-xl bg-neutral-200 dark:bg-neutral-700 shrink-0"/>
                <div className="flex-1 space-y-2">
                  <div className="h-4 bg-neutral-200 dark:bg-neutral-700 rounded w-48"/>
                  <div className="h-2 bg-neutral-200 dark:bg-neutral-700 rounded w-full"/>
                </div>
              </div>
            ))}
          </div>
        ) : filtered.length===0 ? (
          <div className="text-center py-16 text-neutral-400 dark:text-neutral-500">
            <CalendarDays className="w-10 h-10 mx-auto mb-3 opacity-30"/>
            <p className="text-sm font-medium text-neutral-500 dark:text-neutral-400">No events found</p>
            <p className="text-xs mt-1">{filter!=='all'?'Try switching to "All events"':'Create events with shifts to start scheduling'}</p>
          </div>
        ) : (
          <div className="space-y-2">
            {filtered.map(event=>{
              const dateLabel=event.startDate&&isValid(parseISO(event.startDate))?format(parseISO(event.startDate),'EEE, MMM d'):event.startDate||'—';
              const iconBg = event.fillRate>=100
                ? 'bg-success-100 dark:bg-success-900/40'
                : event.fillRate>=50
                ? 'bg-primary-100 dark:bg-primary-900/40'
                : 'bg-warning-100 dark:bg-warning-900/40';
              const iconEl = event.fillRate>=100
                ? <CheckCircle2 className="w-5 h-5 text-success-600 dark:text-success-400"/>
                : event.pendingSuggestions>0
                ? <Sparkles className="w-5 h-5 text-primary-600 dark:text-primary-400"/>
                : <CalendarDays className="w-5 h-5 text-warning-600 dark:text-warning-400"/>;
              return (
                <div
                  key={event.eventId}
                  onClick={()=>router.push(`/scheduling/${event.eventId}`)}
                  className="p-4 flex items-center gap-4 cursor-pointer bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 hover:border-primary-300 dark:hover:border-primary-600 shadow-sm transition-all group"
                >
                  {/* Icon box — matches messages history row style */}
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${iconBg}`}>
                    {iconEl}
                  </div>

                  <div className="flex-1 min-w-0">
                    {/* Title + badges */}
                    <div className="flex items-center gap-2 flex-wrap mb-0.5">
                      <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{event.title}</p>
                      <FillPill pct={event.fillRate}/>
                      {event.pendingSuggestions>0&&(
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-primary-100 dark:bg-primary-900/40 text-primary-700 dark:text-primary-400">
                          <Sparkles className="w-3 h-3 inline mr-0.5"/>{event.pendingSuggestions} AI
                        </span>
                      )}
                    </div>
                    {/* Meta row */}
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-2">
                      <Calendar className="w-3 h-3 inline mr-1"/>{dateLabel}
                      <span className="mx-1.5">·</span>
                      <Users className="w-3 h-3 inline mr-1"/>{event.shiftCount} shift{event.shiftCount!==1?'s':''}
                    </p>
                    <FillBar assigned={event.assigned} capacity={event.totalCapacity} pct={event.fillRate}/>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {event.fillRate<100&&(
                      <Button
                        onClick={(e:React.MouseEvent)=>{e.stopPropagation();router.push(`/scheduling/${event.eventId}`);}}
                        className="text-xs py-1.5 px-3"
                      >
                        <Sparkles className="h-3.5 w-3.5 mr-1"/>Schedule
                      </Button>
                    )}
                    {event.fillRate>=100&&<CheckCircle2 className="h-5 w-5 text-success-500"/>}
                    <ChevronRight className="h-4 w-4 text-neutral-300 group-hover:text-primary-500 transition"/>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* ── How it works — compact footer strip ── */}
      <div className="mt-4 grid sm:grid-cols-3 gap-3">
        {[
          {icon:<BarChart2 className="w-4 h-4 text-primary-500"/>,title:'Scores volunteers',desc:'Skills, history, availability, certifications, and fairness weighting.'},
          {icon:<Sparkles className="w-4 h-4 text-violet-500"/>,title:'AI explains picks',desc:'Top suggestion per shift gets a plain-English reasoning note.'},
          {icon:<CheckCircle2 className="w-4 h-4 text-success-500"/>,title:'You confirm',desc:'Accept to assign and notify, or reject with feedback.'},
        ].map(({icon,title,desc})=>(
          <div key={title} className="flex items-start gap-3 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl p-3">
            <div className="w-7 h-7 rounded-lg bg-neutral-100 dark:bg-neutral-700 flex items-center justify-center shrink-0">{icon}</div>
            <div>
              <p className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">{title}</p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 leading-relaxed">{desc}</p>
            </div>
          </div>
        ))}
      </div>
    </PlanGate>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// AUTOMATIONS
// ═══════════════════════════════════════════════════════════════════════════════

function AutoStatCard({ label, value, icon, color }: { label: string; value: string | number; icon: React.ReactNode; color: string }) {
  return (
    <div className="bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 p-4 flex items-center gap-4">
      <div className={`p-2.5 rounded-lg ${color}`}>{icon}</div>
      <div>
        <p className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">{value}</p>
        <p className="text-xs text-neutral-500 dark:text-neutral-400">{label}</p>
      </div>
    </div>
  );
}

function AutomationsSection() {
  const router = useRouter();
  const [showTemplates, setShowTemplates] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);

  const { limit } = usePlan();
  const workflowLimit = limit('workflow_limit');
  const isNumericLimit = typeof workflowLimit === 'number';

  const { data: workflowsData, isLoading: loadingWorkflows } = useWorkflows();
  const workflows: Workflow[] = workflowsData ?? [];
  const atLimit = isNumericLimit && workflows.length >= (workflowLimit as number);
  const { data: stats } = useAutomationStats();
  const { data: templates = [], isLoading: loadingTemplates } = useTemplates();

  const { mutate: toggle } = useToggleWorkflow();
  const { mutate: deleteWorkflow, isPending: deleting } = useDeleteWorkflow();
  const { mutate: useTemplate, isPending: usingTemplate, variables: usingTemplateId } = useUseTemplate();

  function handleDelete(id: string) {
    if (deleteConfirm !== id) { setDeleteConfirm(id); return; }
    deleteWorkflow(id, { onSuccess: () => setDeleteConfirm(null) });
  }

  function handleUseTemplate(templateId: string) {
    useTemplate(templateId, {
      onSuccess: (wf: Workflow) => router.push(`/automations/${wf.id}`),
    });
  }

  const s = stats;
  const activeCount  = s ? Number(s.workflows.active_count)    : 0;
  const totalRuns    = s ? Number(s.workflows.total_executions) : 0;
  const successCount = s ? Number(s.last30Days.success_count)  : 0;
  const failedCount  = s ? Number(s.last30Days.failed_count)   : 0;

  return (
    <PlanGate feature="workflow_automation">
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            Trigger emails, SMS, and actions automatically based on volunteer activity.
          </p>
          <div className="flex items-center gap-3">
            <button
              onClick={() => setShowTemplates(v => !v)}
              className="px-3 py-2 text-sm font-medium text-neutral-600 dark:text-neutral-300 border border-neutral-300 dark:border-neutral-600 rounded-lg hover:bg-neutral-50 dark:hover:bg-neutral-800 transition"
            >
              {showTemplates ? 'Hide templates' : 'Browse templates'}
            </button>
            {atLimit ? (
              <button
                onClick={() => router.push('/pricing')}
                className="flex items-center gap-1.5 px-3 py-2 text-sm font-semibold text-amber-700 bg-amber-50 border border-amber-300 rounded-lg hover:bg-amber-100 transition"
              >
                <Lock className="h-4 w-4" /> Upgrade to add more
              </button>
            ) : (
              <Button onClick={() => router.push('/automations/new')}>
                <Plus className="h-4 w-4 mr-1.5" /> New workflow
              </Button>
            )}
          </div>
        </div>

        {/* Workflow limit bar */}
        {isNumericLimit && !loadingWorkflows && (
          <div className="bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Workflow usage</span>
              <span className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                {workflows.length} <span className="font-normal text-neutral-400">/ {workflowLimit as number}</span>
              </span>
            </div>
            <div className="w-full bg-neutral-100 dark:bg-neutral-700 rounded-full h-2 overflow-hidden">
              <div
                className={`h-2 rounded-full transition-all ${atLimit ? 'bg-red-500' : workflows.length / (workflowLimit as number) >= 0.8 ? 'bg-amber-400' : 'bg-blue-500'}`}
                style={{ width: `${Math.min(100, Math.round((workflows.length / (workflowLimit as number)) * 100))}%` }}
              />
            </div>
            {atLimit && (
              <p className="mt-2 text-xs text-red-600 dark:text-red-400">
                You&apos;ve reached your {workflowLimit as number}-workflow limit.{' '}
                <button onClick={() => router.push('/pricing')} className="font-semibold underline">Upgrade to Grow</button>{' '}
                for up to 25 workflows.
              </p>
            )}
          </div>
        )}

        {/* Stats */}
        {s && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <AutoStatCard label="Active workflows" value={activeCount} icon={<Zap className="h-5 w-5 text-blue-600" />} color="bg-blue-50 dark:bg-blue-900/30" />
            <AutoStatCard label="Total runs" value={totalRuns.toLocaleString()} icon={<BarChart2 className="h-5 w-5 text-indigo-600" />} color="bg-indigo-50 dark:bg-indigo-900/30" />
            <AutoStatCard label="Success (30d)" value={successCount.toLocaleString()} icon={<CheckCircle2 className="h-5 w-5 text-green-600" />} color="bg-green-50 dark:bg-green-900/30" />
            <AutoStatCard label="Failed (30d)" value={failedCount.toLocaleString()} icon={<XCircle className="h-5 w-5 text-red-500" />} color="bg-red-50 dark:bg-red-900/30" />
          </div>
        )}

        {/* Template gallery */}
        {showTemplates && (
          <Card>
            <div className="flex items-center justify-between mb-5">
              <div>
                <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">Start from a template</h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">Pre-built workflows you can customise after creating</p>
              </div>
            </div>
            <TemplateGallery
              templates={templates}
              onUse={handleUseTemplate}
              loading={loadingTemplates}
              usingId={usingTemplate ? String(usingTemplateId) : null}
            />
          </Card>
        )}

        {/* Workflow list */}
        <Card>
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
              Your workflows
              {workflows.length > 0 && (
                <span className="ml-2 text-xs font-medium text-neutral-400 bg-neutral-100 dark:bg-neutral-700 px-2 py-0.5 rounded-full">
                  {workflows.length}
                </span>
              )}
            </h2>
            <button
              onClick={() => router.push('/automations/logs')}
              className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
            >
              View all execution logs →
            </button>
          </div>

          {loadingWorkflows ? (
            <div className="space-y-3">
              {[...Array(3)].map((_, i) => <div key={i} className="h-20 bg-neutral-100 dark:bg-neutral-700 rounded-xl animate-pulse" />)}
            </div>
          ) : workflows.length === 0 ? (
            <div className="text-center py-16 text-neutral-400 dark:text-neutral-500">
              <Zap className="h-12 w-12 mx-auto mb-3 opacity-30" />
              <p className="font-medium text-neutral-500 dark:text-neutral-400">No workflows yet</p>
              <p className="text-sm mt-1">Create one from scratch or start from a template above.</p>
              <div className="mt-5 flex items-center justify-center gap-3">
                {!atLimit && (
                  <Button onClick={() => router.push('/automations/new')}>
                    <Plus className="h-4 w-4 mr-1" /> New workflow
                  </Button>
                )}
                <button onClick={() => setShowTemplates(true)} className="text-sm text-blue-600 dark:text-blue-400 hover:underline">
                  Browse templates
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {workflows.map((wf) => (
                <div key={wf.id}>
                  <WorkflowCard
                    workflow={wf}
                    onToggle={() => toggle(wf.id)}
                    onEdit={() => router.push(`/automations/${wf.id}`)}
                    onViewLogs={() => router.push(`/automations/${wf.id}?tab=logs`)}
                    onDelete={() => handleDelete(wf.id)}
                  />
                  {deleteConfirm === wf.id && (
                    <div className="mx-1 mt-1 p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-b-xl text-sm flex items-center justify-between">
                      <span className="text-red-700 dark:text-red-400 font-medium">Delete &quot;{wf.name}&quot;? This cannot be undone.</span>
                      <div className="flex gap-2">
                        <button onClick={() => setDeleteConfirm(null)} className="px-3 py-1 text-xs border border-neutral-300 dark:border-neutral-600 rounded-lg hover:bg-white dark:hover:bg-neutral-800 transition">
                          Cancel
                        </button>
                        <button onClick={() => handleDelete(wf.id)} disabled={deleting} className="px-3 py-1 text-xs bg-red-600 text-white rounded-lg hover:bg-red-700 transition disabled:opacity-50">
                          {deleting ? 'Deleting…' : 'Delete'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* 30-day stats footer */}
        {s && (
          <div className="flex flex-wrap gap-4 text-xs text-neutral-500 dark:text-neutral-400">
            <span className="flex items-center gap-1.5"><Clock className="h-3.5 w-3.5" /> Avg duration (30d): <strong>{s.last30Days.avg_duration_ms ? `${Math.round(s.last30Days.avg_duration_ms)}ms` : '—'}</strong></span>
            <span className="flex items-center gap-1.5"><SkipForward className="h-3.5 w-3.5" /> Skipped (30d): <strong>{Number(s.last30Days.skipped_count).toLocaleString()}</strong></span>
            <span className="flex items-center gap-1.5"><BarChart2 className="h-3.5 w-3.5" /> Total runs (30d): <strong>{Number(s.last30Days.total_logs).toLocaleString()}</strong></span>
          </div>
        )}
      </div>
    </PlanGate>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// MAIN PAGE
// ═══════════════════════════════════════════════════════════════════════════════

export default function AIHubPage() {
  const router = useRouter();
  const rawTab = router.query.tab as string | undefined;
  const activeTab: TabId = (TABS.some(t => t.id === rawTab) ? rawTab : 'matching') as TabId;

  const setTab = (id: TabId) => {
    router.replace({ pathname: '/ai', query: { tab: id } }, undefined, { shallow: true });
  };

  return (
    <Layout>
      <Head><title>AI Hub · VolunteerFlow</title></Head>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* ── Page header ── */}
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-violet-100 dark:bg-violet-900/40 flex items-center justify-center flex-shrink-0">
            <Sparkles className="w-5 h-5 text-violet-600 dark:text-violet-400" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">AI Hub</h1>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">All AI-powered features in one place</p>
          </div>
        </div>

        {/* ── Tab bar ── */}
        <div className="flex border-b border-neutral-200 dark:border-neutral-700 gap-1 overflow-x-auto">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium whitespace-nowrap border-b-2 transition-colors -mb-px ${
                activeTab === id
                  ? 'border-violet-600 text-violet-700 dark:text-violet-400'
                  : 'border-transparent text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-300 hover:border-neutral-300 dark:hover:border-neutral-600'
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </div>

        {/* ── Tab content ── */}
        {activeTab === 'matching'    && <MatchingSection />}
        {activeTab === 'messaging'   && <MessagingSection />}
        {activeTab === 'reports'     && <ReportsSection />}
        {activeTab === 'scheduling'  && <SchedulingSection />}
        {activeTab === 'automations' && <AutomationsSection />}
      </div>

      <style jsx global>{`
        @media print {
          body * { visibility: hidden; }
          #report-print-area, #report-print-area * { visibility: visible; }
          #report-print-area { position: absolute; left: 0; top: 0; width: 100%; }
          .print\\:hidden { display: none !important; }
        }
      `}</style>
    </Layout>
  );
}
