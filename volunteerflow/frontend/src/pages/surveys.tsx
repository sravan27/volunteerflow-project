import { useState, useEffect, useCallback } from 'react';
import Head from 'next/head';
import Layout from '@/components/Layout';
import Card from '@/components/Card';
import Button from '@/components/Button';
import { api } from '@/lib/api';
import {
  Plus, Trash2, Edit, X, Save, ChevronUp, ChevronDown,
  BarChart2, ClipboardList, Users, CheckCircle, Circle,
  Star, AlignLeft, ToggleLeft, List, Eye, Send, Lock,
} from 'lucide-react';
import { usePlan } from '@/context/usePlan';

// ── Types ──────────────────────────────────────────────────────────────────────

type QuestionType = 'rating' | 'text' | 'yes_no' | 'choice';

interface Question {
  id: string;
  type: QuestionType;
  question: string;
  options?: string[];
  required: boolean;
}

interface Survey {
  id: string;
  title: string;
  description: string;
  eventId: string | null;
  status: 'draft' | 'active' | 'closed';
  questions: Question[];
  responseCount: number;
  createdAt: string;
}

interface Response {
  id: string;
  answers: Record<string, string>;
  submittedAt: string;
  volunteer: { name: string; email: string; avatar?: string };
}

// ── Helpers ────────────────────────────────────────────────────────────────────

const qid = () => `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

const STATUS_STYLES: Record<string, string> = {
  draft:  'bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300',
  active: 'bg-success-100 dark:bg-success-900/30 text-success-700 dark:text-success-400',
  closed: 'bg-neutral-200 dark:bg-neutral-600 text-neutral-500 dark:text-neutral-400',
};

const Q_TYPE_LABELS: Record<QuestionType, string> = {
  rating:  'Star rating (1–5)',
  text:    'Text answer',
  yes_no:  'Yes / No',
  choice:  'Multiple choice',
};

const Q_TYPE_ICONS: Record<QuestionType, typeof Star> = {
  rating: Star, text: AlignLeft, yes_no: ToggleLeft, choice: List,
};

const inputCls = 'w-full px-3 py-2 text-sm border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none placeholder-neutral-400 dark:placeholder-neutral-500';

// ── Question Builder ───────────────────────────────────────────────────────────

function QuestionEditor({ q, onChange, onDelete, onMove, isFirst, isLast }: {
  q: Question;
  onChange: (q: Question) => void;
  onDelete: () => void;
  onMove: (dir: 'up' | 'down') => void;
  isFirst: boolean;
  isLast: boolean;
}) {
  const [newOption, setNewOption] = useState('');
  const Icon = Q_TYPE_ICONS[q.type];

  const addOption = () => {
    if (!newOption.trim()) return;
    onChange({ ...q, options: [...(q.options ?? []), newOption.trim()] });
    setNewOption('');
  };

  const removeOption = (i: number) =>
    onChange({ ...q, options: (q.options ?? []).filter((_, idx) => idx !== i) });

  return (
    <div className="border border-neutral-200 dark:border-neutral-700 rounded-xl p-4 bg-white dark:bg-neutral-800/50">
      <div className="flex items-start gap-3">
        <div className="flex flex-col gap-1 pt-1">
          <button onClick={() => onMove('up')} disabled={isFirst} className="p-0.5 rounded hover:bg-neutral-100 dark:hover:bg-neutral-700 disabled:opacity-30"><ChevronUp className="w-3.5 h-3.5" /></button>
          <button onClick={() => onMove('down')} disabled={isLast} className="p-0.5 rounded hover:bg-neutral-100 dark:hover:bg-neutral-700 disabled:opacity-30"><ChevronDown className="w-3.5 h-3.5" /></button>
        </div>
        <div className="flex-1 space-y-3">
          {/* Type selector */}
          <div className="flex flex-wrap gap-2">
            {(Object.keys(Q_TYPE_LABELS) as QuestionType[]).map(t => (
              <button
                key={t}
                onClick={() => onChange({ ...q, type: t, options: t === 'choice' ? (q.options ?? ['Option 1']) : undefined })}
                className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors ${q.type === t ? 'bg-primary-600 border-primary-600 text-white' : 'bg-white dark:bg-neutral-700 border-neutral-200 dark:border-neutral-600 text-neutral-600 dark:text-neutral-300 hover:border-primary-400'}`}
              >
                <Icon className="w-3 h-3" />
                {Q_TYPE_LABELS[t]}
              </button>
            ))}
          </div>
          {/* Question text */}
          <input
            className={inputCls}
            value={q.question}
            onChange={e => onChange({ ...q, question: e.target.value })}
            placeholder="Question text…"
          />
          {/* Multiple choice options */}
          {q.type === 'choice' && (
            <div className="space-y-2 pl-2 border-l-2 border-primary-200 dark:border-primary-800">
              {(q.options ?? []).map((opt, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input className={`${inputCls} flex-1`} value={opt} onChange={e => { const opts = [...(q.options ?? [])]; opts[i] = e.target.value; onChange({ ...q, options: opts }); }} />
                  <button onClick={() => removeOption(i)} className="p-1.5 text-danger-500 hover:bg-danger-50 dark:hover:bg-danger-900/20 rounded-lg"><X className="w-3.5 h-3.5" /></button>
                </div>
              ))}
              <div className="flex gap-2">
                <input className={`${inputCls} flex-1`} value={newOption} onChange={e => setNewOption(e.target.value)} onKeyDown={e => e.key === 'Enter' && addOption()} placeholder="Add option…" />
                <Button size="sm" variant="outline" onClick={addOption}><Plus className="w-3.5 h-3.5" /></Button>
              </div>
            </div>
          )}
          {/* Required toggle */}
          <label className="flex items-center gap-2 cursor-pointer w-fit">
            <button
              onClick={() => onChange({ ...q, required: !q.required })}
              className={`relative inline-flex h-5 w-9 rounded-full border-2 border-transparent transition-colors ${q.required ? 'bg-primary-600' : 'bg-neutral-300 dark:bg-neutral-600'}`}
            >
              <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${q.required ? 'translate-x-4' : 'translate-x-0'}`} />
            </button>
            <span className="text-xs text-neutral-500 dark:text-neutral-400">Required</span>
          </label>
        </div>
        <button onClick={onDelete} className="p-1.5 text-danger-500 hover:bg-danger-50 dark:hover:bg-danger-900/20 rounded-lg shrink-0"><Trash2 className="w-4 h-4" /></button>
      </div>
    </div>
  );
}

// ── Results View ───────────────────────────────────────────────────────────────

function ResultsView({ surveyId, onBack }: { surveyId: string; onBack: () => void }) {
  const [data, setData] = useState<{ survey: { title: string; questions: Question[] }; responses: Response[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [resultsTab, setResultsTab] = useState<'summary' | 'individual'>('summary');
  const [expandedResponse, setExpandedResponse] = useState<string | null>(null);

  useEffect(() => {
    api.get<{ survey: { title: string; questions: Question[] }; responses: Response[] }>(`/surveys/${surveyId}/responses`)
      .then(d => setData(d as any))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [surveyId]);

  if (loading) return <div className="flex justify-center py-16 text-neutral-400">Loading responses…</div>;
  if (!data) return null;

  const { survey, responses } = data;

  const aggregate = (q: Question) => {
    const vals = responses.map(r => r.answers[q.id]).filter(Boolean);
    if (q.type === 'rating') {
      const nums = vals.map(Number).filter(n => !isNaN(n));
      const avg = nums.length ? (nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(1) : '—';
      const dist = [1, 2, 3, 4, 5].map(n => ({ n, count: nums.filter(v => v === n).length }));
      return { avg, dist, count: nums.length };
    }
    if (q.type === 'yes_no') {
      const yes = vals.filter(v => v === 'yes').length;
      return { yes, no: vals.length - yes, total: vals.length };
    }
    if (q.type === 'choice') {
      const counts: Record<string, number> = {};
      vals.forEach(v => { counts[v] = (counts[v] ?? 0) + 1; });
      return { counts, total: vals.length };
    }
    return { texts: vals };
  };

  const formatAnswer = (q: Question, answer: string | undefined): string => {
    if (!answer) return '—';
    if (q.type === 'rating') return `${'★'.repeat(Number(answer))}${'☆'.repeat(5 - Number(answer))} (${answer}/5)`;
    if (q.type === 'yes_no') return answer === 'yes' ? 'Yes' : 'No';
    return answer;
  };

  return (
    <div>
      <div className="flex items-center gap-3 mb-5">
        <Button variant="outline" size="sm" onClick={onBack}><X className="w-4 h-4 mr-1" />Close</Button>
        <div>
          <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">{survey.title}</h2>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">{responses.length} response{responses.length !== 1 ? 's' : ''}</p>
        </div>
      </div>

      {/* Tab switcher */}
      <div className="flex gap-1 bg-neutral-100 dark:bg-neutral-800 rounded-xl p-1 w-fit mb-5">
        <button
          onClick={() => setResultsTab('summary')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${resultsTab === 'summary' ? 'bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 shadow-sm' : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200'}`}
        >
          <BarChart2 className="w-4 h-4" />
          Summary
        </button>
        <button
          onClick={() => setResultsTab('individual')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${resultsTab === 'individual' ? 'bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 shadow-sm' : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200'}`}
        >
          <Users className="w-4 h-4" />
          Individual
          {responses.length > 0 && (
            <span className="ml-1 text-xs font-semibold px-1.5 py-0.5 rounded-full bg-primary-100 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300">
              {responses.length}
            </span>
          )}
        </button>
      </div>

      {responses.length === 0 ? (
        <Card className="p-12 text-center">
          <Users className="w-10 h-10 text-neutral-300 dark:text-neutral-600 mx-auto mb-3" />
          <p className="text-neutral-500 dark:text-neutral-400">No responses yet.</p>
        </Card>
      ) : resultsTab === 'summary' ? (
        <div className="space-y-4">
          {survey.questions.map(q => {
            const agg = aggregate(q);
            const answered = responses.filter(r => r.answers[q.id]).length;
            return (
              <Card key={q.id} className="p-5">
                <div className="flex items-start justify-between mb-3">
                  <div>
                    <p className="font-semibold text-neutral-900 dark:text-neutral-100">{q.question}</p>
                    <span className="text-xs text-neutral-400 dark:text-neutral-500">{Q_TYPE_LABELS[q.type]} · {answered}/{responses.length} answered</span>
                  </div>
                </div>
                {q.type === 'rating' && (
                  <div>
                    <p className="text-2xl font-bold text-primary-600 dark:text-primary-400 mb-3">{(agg as any).avg} <span className="text-sm text-neutral-400">avg</span></p>
                    <div className="space-y-1.5">
                      {[5, 4, 3, 2, 1].map(n => {
                        const cnt = (agg as any).dist.find((d: any) => d.n === n)?.count ?? 0;
                        const pct = (agg as any).count > 0 ? Math.round((cnt / (agg as any).count) * 100) : 0;
                        return (
                          <div key={n} className="flex items-center gap-2 text-sm">
                            <span className="w-4 text-neutral-500 text-right">{n}</span>
                            <Star className="w-3.5 h-3.5 text-amber-400" />
                            <div className="flex-1 h-2 bg-neutral-100 dark:bg-neutral-700 rounded-full overflow-hidden">
                              <div className="h-full bg-amber-400 rounded-full transition-all" style={{ width: `${pct}%` }} />
                            </div>
                            <span className="w-8 text-xs text-neutral-400 text-right">{cnt}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
                {q.type === 'yes_no' && (
                  <div className="flex gap-4">
                    {[['Yes', (agg as any).yes, 'bg-success-500'], ['No', (agg as any).no, 'bg-danger-400']].map(([label, count, color]) => (
                      <div key={label as string} className="flex-1 text-center p-3 bg-neutral-50 dark:bg-neutral-800 rounded-xl">
                        <p className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">{count}</p>
                        <div className={`mx-auto mt-1 h-1 w-12 rounded-full ${color}`} />
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">{label}</p>
                      </div>
                    ))}
                  </div>
                )}
                {q.type === 'choice' && (
                  <div className="space-y-2">
                    {Object.entries((agg as any).counts ?? {}).sort((a: any, b: any) => b[1] - a[1]).map(([opt, cnt]) => {
                      const pct = (agg as any).total > 0 ? Math.round((cnt as number / (agg as any).total) * 100) : 0;
                      return (
                        <div key={opt} className="flex items-center gap-3 text-sm">
                          <span className="flex-1 text-neutral-700 dark:text-neutral-300 truncate">{opt}</span>
                          <div className="w-32 h-2 bg-neutral-100 dark:bg-neutral-700 rounded-full overflow-hidden">
                            <div className="h-full bg-primary-500 rounded-full" style={{ width: `${pct}%` }} />
                          </div>
                          <span className="w-8 text-xs text-neutral-400 text-right">{cnt as number}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
                {q.type === 'text' && (
                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {((agg as any).texts ?? []).map((t: string, i: number) => (
                      <p key={i} className="text-sm text-neutral-700 dark:text-neutral-300 p-3 bg-neutral-50 dark:bg-neutral-800 rounded-lg">{t}</p>
                    ))}
                    {((agg as any).texts ?? []).length === 0 && <p className="text-sm text-neutral-400 italic">No text responses yet.</p>}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      ) : (
        /* Individual responses */
        <div className="space-y-3">
          {responses.map(r => {
            const isExpanded = expandedResponse === r.id;
            const answeredCount = survey.questions.filter(q => r.answers[q.id]).length;
            return (
              <Card key={r.id} className="overflow-hidden">
                <button
                  className="w-full flex items-center gap-4 p-4 text-left hover:bg-neutral-50 dark:hover:bg-neutral-750 transition-colors"
                  onClick={() => setExpandedResponse(isExpanded ? null : r.id)}
                >
                  {/* Avatar */}
                  <div className="w-9 h-9 rounded-full bg-primary-100 dark:bg-primary-900/40 flex items-center justify-center shrink-0 text-sm font-bold text-primary-700 dark:text-primary-300">
                    {r.volunteer.name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}
                  </div>
                  {/* Name + email */}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{r.volunteer.name || 'Anonymous'}</p>
                    {r.volunteer.email && (
                      <p className="text-xs text-neutral-400 dark:text-neutral-500 truncate">{r.volunteer.email}</p>
                    )}
                  </div>
                  {/* Meta */}
                  <div className="text-right shrink-0">
                    <p className="text-xs text-neutral-400 dark:text-neutral-500">
                      {new Date(r.submittedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                    </p>
                    <p className="text-xs text-neutral-300 dark:text-neutral-600 mt-0.5">{answeredCount}/{survey.questions.length} answered</p>
                  </div>
                  <Eye className={`w-4 h-4 shrink-0 transition-colors ${isExpanded ? 'text-primary-500' : 'text-neutral-300 dark:text-neutral-600'}`} />
                </button>

                {isExpanded && (
                  <div className="border-t border-neutral-100 dark:border-neutral-700 divide-y divide-neutral-100 dark:divide-neutral-700">
                    {survey.questions.map((q, i) => (
                      <div key={q.id} className="px-4 py-3 flex gap-3">
                        <span className="text-xs font-bold text-neutral-400 dark:text-neutral-500 mt-0.5 w-5 shrink-0">Q{i + 1}</span>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-1">{q.question}</p>
                          <p className={`text-sm font-medium ${r.answers[q.id] ? 'text-neutral-900 dark:text-neutral-100' : 'text-neutral-300 dark:text-neutral-600 italic'}`}>
                            {formatAnswer(q, r.answers[q.id])}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Survey Editor ──────────────────────────────────────────────────────────────

function SurveyEditor({ survey, onSave, onClose, showToast }: {
  survey: Survey;
  onSave: (updated: Survey) => void;
  onClose: () => void;
  showToast: (msg: string, ok?: boolean) => void;
}) {
  const [title, setTitle] = useState(survey.title);
  const [description, setDescription] = useState(survey.description);
  const [questions, setQuestions] = useState<Question[]>(survey.questions);
  const [saving, setSaving] = useState(false);

  const addQuestion = (type: QuestionType) => {
    setQuestions(qs => [...qs, {
      id: qid(), type, question: '',
      options: type === 'choice' ? ['Option 1', 'Option 2'] : undefined,
      required: false,
    }]);
  };

  const updateQuestion = (id: string, updated: Question) =>
    setQuestions(qs => qs.map(q => q.id === id ? updated : q));

  const deleteQuestion = (id: string) =>
    setQuestions(qs => qs.filter(q => q.id !== id));

  const moveQuestion = (idx: number, dir: 'up' | 'down') =>
    setQuestions(qs => {
      const next = [...qs];
      const swap = dir === 'up' ? idx - 1 : idx + 1;
      [next[idx], next[swap]] = [next[swap], next[idx]];
      return next;
    });

  const save = async () => {
    if (!title.trim()) { showToast('Title is required', false); return; }
    setSaving(true);
    try {
      await api.put(`/surveys/${survey.id}`, { title: title.trim(), description: description.trim(), questions });
      onSave({ ...survey, title: title.trim(), description: description.trim(), questions });
      showToast('Survey saved!');
      onClose();
    } catch {
      showToast('Failed to save survey', false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">Edit Survey</h2>
        <div className="flex gap-2">
          <Button variant="outline" onClick={onClose}><X className="w-4 h-4 mr-1.5" />Cancel</Button>
          <Button onClick={save} disabled={saving}><Save className="w-4 h-4 mr-1.5" />{saving ? 'Saving…' : 'Save'}</Button>
        </div>
      </div>

      <Card className="p-5 mb-4">
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-neutral-500 dark:text-neutral-400 mb-1.5 uppercase tracking-wider">Title</label>
            <input className={inputCls} value={title} onChange={e => setTitle(e.target.value)} placeholder="Survey title…" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-neutral-500 dark:text-neutral-400 mb-1.5 uppercase tracking-wider">Description (optional)</label>
            <textarea className={`${inputCls} resize-none`} rows={2} value={description} onChange={e => setDescription(e.target.value)} placeholder="Brief description for volunteers…" />
          </div>
        </div>
      </Card>

      <div className="space-y-3 mb-4">
        {questions.map((q, i) => (
          <QuestionEditor
            key={q.id}
            q={q}
            onChange={updated => updateQuestion(q.id, updated)}
            onDelete={() => deleteQuestion(q.id)}
            onMove={dir => moveQuestion(i, dir)}
            isFirst={i === 0}
            isLast={i === questions.length - 1}
          />
        ))}
      </div>

      {/* Add question buttons */}
      <Card className="p-4">
        <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 mb-3 uppercase tracking-wider">Add Question</p>
        <div className="flex flex-wrap gap-2">
          {(Object.entries(Q_TYPE_LABELS) as [QuestionType, string][]).map(([type, label]) => {
            const Icon = Q_TYPE_ICONS[type];
            return (
              <button
                key={type}
                onClick={() => addQuestion(type)}
                className="flex items-center gap-2 px-3 py-2 text-sm font-medium border border-dashed border-neutral-300 dark:border-neutral-600 text-neutral-600 dark:text-neutral-400 rounded-lg hover:border-primary-400 hover:text-primary-600 dark:hover:text-primary-400 transition-colors"
              >
                <Icon className="w-4 h-4" />
                {label}
              </button>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

// ── Main Page ──────────────────────────────────────────────────────────────────

export default function SurveysPage() {
  const [surveys, setSurveys] = useState<Survey[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<'list' | 'editor' | 'results'>('list');
  const [activeSurvey, setActiveSurvey] = useState<Survey | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [createTitle, setCreateTitle] = useState('');
  const [createDesc, setCreateDesc] = useState('');
  const [creating, setCreating] = useState(false);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const { can } = usePlan();

  const showToast = useCallback((msg: string, ok = true) => {
    setToast({ msg, ok });
    setTimeout(() => setToast(null), 4000);
  }, []);

  const load = useCallback(() => {
    setLoading(true);
    api.get<Survey[]>('/surveys')
      .then(data => setSurveys(Array.isArray(data) ? data : []))
      .catch(() => showToast('Failed to load surveys', false))
      .finally(() => setLoading(false));
  }, [showToast]);

  useEffect(() => { load(); }, [load]);

  const createSurvey = async () => {
    if (!createTitle.trim()) { showToast('Title is required', false); return; }
    setCreating(true);
    try {
      const created = await api.post<Survey>('/surveys', { title: createTitle.trim(), description: createDesc.trim() });
      setSurveys(s => [created as any, ...s]);
      setShowCreate(false);
      setCreateTitle(''); setCreateDesc('');
      setActiveSurvey(created as any);
      setView('editor');
      showToast('Survey created!');
    } catch {
      showToast('Failed to create survey', false);
    } finally {
      setCreating(false);
    }
  };

  const deleteSurvey = async (id: string) => {
    if (!confirm('Delete this survey and all its responses?')) return;
    try {
      await api.delete(`/surveys/${id}`);
      setSurveys(s => s.filter(sv => sv.id !== id));
      showToast('Survey deleted.');
    } catch {
      showToast('Failed to delete', false);
    }
  };

  const setStatus = async (survey: Survey, status: Survey['status']) => {
    try {
      await api.put(`/surveys/${survey.id}`, { status });
      setSurveys(s => s.map(sv => sv.id === survey.id ? { ...sv, status } : sv));
      showToast(status === 'active' ? 'Survey published — volunteers can now respond.' : 'Survey closed.');
    } catch {
      showToast('Failed to update status', false);
    }
  };

  const openEditor = (survey: Survey) => { setActiveSurvey(survey); setView('editor'); };
  const openResults = (survey: Survey) => { setActiveSurvey(survey); setView('results'); };

  if (!can('surveys')) {
    return (
      <Layout>
        <Head><title>Surveys – VolunteerFlow</title></Head>
        <div className="max-w-md mx-auto mt-20 text-center">
          <Lock className="w-12 h-12 text-neutral-300 dark:text-neutral-600 mx-auto mb-4" />
          <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100 mb-2">Surveys</h2>
          <p className="text-neutral-500 dark:text-neutral-400">Upgrade your plan to create and send surveys to volunteers.</p>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <Head><title>Surveys – VolunteerFlow</title></Head>

      {/* Toast */}
      {toast && (
        <div className={`fixed bottom-6 right-6 z-50 px-4 py-3 rounded-xl shadow-lg text-sm font-medium text-white transition-all ${toast.ok ? 'bg-success-600' : 'bg-danger-600'}`}>
          {toast.msg}
        </div>
      )}

      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
        {/* Header */}
        {view === 'list' && (
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-3">
              <ClipboardList className="w-7 h-7 text-primary-600 dark:text-primary-400" />
              <div>
                <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">Surveys</h1>
                <p className="text-sm text-neutral-500 dark:text-neutral-400">Collect feedback from your volunteers</p>
              </div>
            </div>
            <Button onClick={() => setShowCreate(true)}><Plus className="w-4 h-4 mr-2" />New Survey</Button>
          </div>
        )}

        {/* Create modal */}
        {showCreate && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <Card className="w-full max-w-md p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-bold text-neutral-900 dark:text-neutral-100">New Survey</h3>
                <button onClick={() => setShowCreate(false)} className="p-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-lg"><X className="w-4 h-4" /></button>
              </div>
              <div className="space-y-3 mb-5">
                <div>
                  <label className="block text-xs font-semibold text-neutral-500 dark:text-neutral-400 mb-1.5">Title</label>
                  <input className={inputCls} value={createTitle} onChange={e => setCreateTitle(e.target.value)} onKeyDown={e => e.key === 'Enter' && createSurvey()} placeholder="e.g. Post-event feedback" autoFocus />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-500 dark:text-neutral-400 mb-1.5">Description (optional)</label>
                  <textarea className={`${inputCls} resize-none`} rows={2} value={createDesc} onChange={e => setCreateDesc(e.target.value)} placeholder="Brief description for volunteers…" />
                </div>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" className="flex-1" onClick={() => setShowCreate(false)}>Cancel</Button>
                <Button className="flex-1" onClick={createSurvey} disabled={creating}>{creating ? 'Creating…' : 'Create & Edit'}</Button>
              </div>
            </Card>
          </div>
        )}

        {/* Views */}
        {view === 'list' && (
          <>
            {loading ? (
              <div className="flex justify-center py-16 text-neutral-400">Loading…</div>
            ) : surveys.length === 0 ? (
              <Card className="p-12 text-center">
                <ClipboardList className="w-12 h-12 text-neutral-300 dark:text-neutral-600 mx-auto mb-4" />
                <p className="text-lg font-semibold text-neutral-900 dark:text-neutral-100 mb-1">No surveys yet</p>
                <p className="text-neutral-500 dark:text-neutral-400 mb-4 text-sm">Create a survey to collect feedback from your volunteers.</p>
                <Button onClick={() => setShowCreate(true)}><Plus className="w-4 h-4 mr-2" />New Survey</Button>
              </Card>
            ) : (
              <div className="space-y-3">
                {surveys.map(sv => (
                  <Card key={sv.id} className="p-5">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <h3 className="font-semibold text-neutral-900 dark:text-neutral-100 truncate">{sv.title}</h3>
                          <span className={`shrink-0 px-2 py-0.5 text-xs font-semibold rounded-full capitalize ${STATUS_STYLES[sv.status]}`}>{sv.status}</span>
                        </div>
                        {sv.description && <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-2 truncate">{sv.description}</p>}
                        <div className="flex items-center gap-4 text-xs text-neutral-400 dark:text-neutral-500">
                          <span>{sv.questions.length} question{sv.questions.length !== 1 ? 's' : ''}</span>
                          <span className="flex items-center gap-1"><Users className="w-3 h-3" />{sv.responseCount} response{sv.responseCount !== 1 ? 's' : ''}</span>
                          <span>{new Date(sv.createdAt).toLocaleDateString()}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {sv.responseCount > 0 && (
                          <Button size="sm" variant="outline" onClick={() => openResults(sv)}><BarChart2 className="w-3.5 h-3.5 mr-1.5" />Results</Button>
                        )}
                        {sv.status === 'draft' && (
                          <Button size="sm" variant="outline" onClick={() => openEditor(sv)}><Edit className="w-3.5 h-3.5 mr-1.5" />Edit</Button>
                        )}
                        {sv.status !== 'active' && sv.status !== 'closed' && (
                          <Button size="sm" onClick={() => setStatus(sv, 'active')}><Send className="w-3.5 h-3.5 mr-1.5" />Publish</Button>
                        )}
                        {sv.status === 'active' && (
                          <Button size="sm" variant="outline" onClick={() => setStatus(sv, 'closed')}><CheckCircle className="w-3.5 h-3.5 mr-1.5" />Close</Button>
                        )}
                        {sv.status === 'closed' && (
                          <Button size="sm" variant="outline" onClick={() => setStatus(sv, 'active')}><Circle className="w-3.5 h-3.5 mr-1.5" />Reopen</Button>
                        )}
                        <button onClick={() => deleteSurvey(sv.id)} className="p-1.5 text-danger-500 hover:bg-danger-50 dark:hover:bg-danger-900/20 rounded-lg transition-colors"><Trash2 className="w-4 h-4" /></button>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </>
        )}

        {view === 'editor' && activeSurvey && (
          <SurveyEditor
            survey={activeSurvey}
            onSave={updated => setSurveys(s => s.map(sv => sv.id === updated.id ? updated : sv))}
            onClose={() => { setView('list'); setActiveSurvey(null); }}
            showToast={showToast}
          />
        )}

        {view === 'results' && activeSurvey && (
          <ResultsView
            surveyId={activeSurvey.id}
            onBack={() => { setView('list'); setActiveSurvey(null); }}
          />
        )}
      </div>
    </Layout>
  );
}
