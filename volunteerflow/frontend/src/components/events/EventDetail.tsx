// src/components/events/EventDetail.tsx
import { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import Card from '@/components/Card';
import Button from '@/components/Button';
import { PlanGate } from '@/components/PlanGate';
import {
  ArrowLeft,
  Edit3,
  QrCode,
  Globe,
  Lock,
  CalendarDays,
  Clock,
  Briefcase,
  ChevronDown,
  ChevronRight,
  AlertCircle,
  FileText,
  Shield,
  Users,
  UserCheck,
  Zap,
  ExternalLink,
  MessageCircle,
} from 'lucide-react';

const ChatWindow = dynamic(() => import('@/components/chat/ChatWindow'), { ssr: false });
import {
  VolunteerEvent,
  ShiftSignupEntry,
  EVENT_STATUS_CONFIG,
  VOLUNTEER_STATUS_CONFIG,
  CATEGORIES,
  APPLICATION_TEMPLATES,
  formatDate,
  formatTime,
} from './types';

// ─── Conflict detection ───────────────────────────────────────────────────────

import { Shift } from './types';
import { GuidedEventLaunchCard } from './GuidedEventLaunchCard';

function shiftToMinutes(date: string, time: string): number {
  const [y, m, d] = date.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  return Date.UTC(y, m - 1, d) / 60000 + h * 60 + min;
}

function shiftsOverlap(a: Shift, b: Shift): boolean {
  const aStart = shiftToMinutes(a.date, a.startTime);
  const aEnd   = shiftToMinutes(a.date, a.endTime);
  const bStart = shiftToMinutes(b.date, b.startTime);
  const bEnd   = shiftToMinutes(b.date, b.endTime);
  return aStart < bEnd && bStart < aEnd;
}

function detectConflicts(
  shifts: Shift[],
  signups: Record<string, { loading: boolean; data: ShiftSignupEntry[] }>,
): Set<string> {
  const conflicted = new Set<string>();
  for (let i = 0; i < shifts.length; i++) {
    for (let j = i + 1; j < shifts.length; j++) {
      if (!shiftsOverlap(shifts[i], shifts[j])) continue;
      const aIds = new Set((signups[shifts[i].id]?.data ?? []).map((e) => e.volunteer.id));
      for (const entry of signups[shifts[j].id]?.data ?? []) {
        if (aIds.has(entry.volunteer.id)) conflicted.add(entry.volunteer.id);
      }
    }
  }
  return conflicted;
}

// ─── Small Badge ─────────────────────────────────────────────────────────────

function Badge({ color, bg, label }: { color: string; bg: string; label: string }) {
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${bg} ${color}`}>
      {label}
    </span>
  );
}

// ─── Suggested volunteer type ─────────────────────────────────────────────────

interface SuggestedVolunteer {
  id: string; firstName: string; lastName: string; email: string;
  avatar: string; skills: string[]; tags: string[];
  hoursContributed: number; status: string; score: number; matchedOn: string[];
}

// ─── Component ───────────────────────────────────────────────────────────────

export interface EventDetailProps {
  activeEvent: VolunteerEvent;
  openShiftId: string | null;
  shiftSignups: Record<string, { loading: boolean; data: ShiftSignupEntry[] }>;
  skillsMatchingEnabled: boolean;
  suggestedVolunteers: SuggestedVolunteer[];
  loadingSuggestions: boolean;
  locationMap: Record<string, { name: string; color: string }>;
  onBack: () => void;
  onEdit: (ev: VolunteerEvent) => void;
  onCheckin: (ev: { id: string; title: string }) => void;
  onToggleShift: (eventId: string, shiftId: string) => void;
  userRole?: string;
}

import { apiBase as API_BASE } from '@/lib/apiBase';

export function EventDetail({
  activeEvent,
  openShiftId,
  shiftSignups,
  skillsMatchingEnabled,
  suggestedVolunteers,
  loadingSuggestions,
  locationMap,
  onBack,
  onEdit,
  onCheckin,
  onToggleShift,
  userRole = '',
}: EventDetailProps) {
  const statusBadge = EVENT_STATUS_CONFIG[activeEvent.status];
  const catMeta = CATEGORIES.find((c) => c.value === activeEvent.category);

  // ── Event chat ──────────────────────────────────────────────────────────────
  const [chatRoomId,  setChatRoomId]  = useState<string | undefined>();
  const [chatToken,   setChatToken]   = useState<string | null>(null);
  const [chatArchived, setChatArchived] = useState(false);

  useEffect(() => {
    if (!activeEvent.chatEnabled) return;
    let cancelled = false;
    Promise.all([
      fetch(`${API_BASE}/chat/event/${activeEvent.id}`, { credentials: 'include' }),
      fetch(`${API_BASE}/chat/token`,                   { credentials: 'include' }),
    ]).then(async ([roomRes, tokenRes]) => {
      if (cancelled) return;
      if (roomRes.ok)  { const j = await roomRes.json();  setChatRoomId(j?.data?.room?.id); setChatArchived(j?.data?.room?.is_active === false); }
      if (tokenRes.ok) { const j = await tokenRes.json(); setChatToken(j?.data?.token ?? null); }
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [activeEvent.id, activeEvent.chatEnabled]);
  const vol = activeEvent.shifts.reduce((sum, s) => sum + s.signedUp, 0);
  const cap = activeEvent.shifts.reduce((sum, s) => sum + s.capacity, 0);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">{activeEvent.title}</h1>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={onBack}>
            <ArrowLeft className="w-4 h-4 mr-2" />
            Back
          </Button>
          <Button variant="outline" onClick={() => onCheckin({ id: activeEvent.id, title: activeEvent.title })}>
            <QrCode className="w-4 h-4 mr-2" />
            Check-in
          </Button>
          <Button onClick={() => onEdit(activeEvent)}>
            <Edit3 className="w-4 h-4 mr-2" />
            Edit Event
          </Button>
        </div>
      </div>

      {/* Cover image */}
      {activeEvent.coverImage && (
        <div className="rounded-xl overflow-hidden h-56 bg-neutral-200 dark:bg-neutral-700">
          <img src={activeEvent.coverImage} alt="" className="w-full h-full object-cover" />
        </div>
      )}

      {/* Status & meta */}
      <Card className="p-5">
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <Badge {...statusBadge} />
          {catMeta && (
            <span className="text-xs font-medium text-primary-600 dark:text-primary-400 bg-primary-50 dark:bg-primary-900/30 px-2 py-0.5 rounded">
              {catMeta.label}
            </span>
          )}
          <span className="text-xs text-neutral-500 dark:text-neutral-400 flex items-center gap-1">
            {activeEvent.visibility === 'public' ? <Globe className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
            {activeEvent.visibility === 'public' ? 'Public' : 'Private'}
          </span>
          {activeEvent.tags.map((t) => (
            <span key={t} className="px-2 py-0.5 bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-400 text-[10px] rounded-full font-medium">#{t}</span>
          ))}
        </div>

        <p className="text-sm text-neutral-700 dark:text-neutral-300 whitespace-pre-wrap mb-4">{activeEvent.description}</p>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
          <div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-0.5">Date</p>
            <p className="font-medium text-neutral-900 dark:text-neutral-100">
              {formatDate(activeEvent.startDate)}{activeEvent.endDate !== activeEvent.startDate ? ` – ${formatDate(activeEvent.endDate)}` : ''}
            </p>
          </div>
          <div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-0.5">Location</p>
            <p className="font-medium text-neutral-900 dark:text-neutral-100">{activeEvent.location}</p>
            {activeEvent.address && <p className="text-xs text-neutral-400 dark:text-neutral-500">{activeEvent.address}</p>}
          </div>
          <div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-0.5">Volunteers</p>
            <p className="font-medium text-neutral-900 dark:text-neutral-100">{vol} / {cap}</p>
          </div>
          {activeEvent.registrationDeadline && (
            <div>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-0.5">Registration Deadline</p>
              <p className="font-medium text-neutral-900 dark:text-neutral-100">{formatDate(activeEvent.registrationDeadline)}</p>
            </div>
          )}
        </div>

        {/* Lead */}
        {(activeEvent.needLead || activeEvent.contactName || activeEvent.contactEmail) && (
          <div className="mt-4 pt-4 border-t border-neutral-100 dark:border-neutral-700">
            <div className="flex items-center gap-2 mb-1.5">
              <UserCheck className="w-3.5 h-3.5 text-primary-500" />
              <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide">Event Lead</p>
              {activeEvent.needLead && !activeEvent.contactName && (
                <span className="ml-1 px-2 py-0.5 text-[10px] font-bold rounded-full bg-warning-100 dark:bg-warning-900/40 text-warning-700 dark:text-warning-400">
                  Lead Needed
                </span>
              )}
            </div>
            {activeEvent.needLead && !activeEvent.contactName ? (
              <p className="text-sm text-neutral-500 dark:text-neutral-400">
                Open to volunteers
                {activeEvent.leadTag ? (
                  <> with tag <span className="font-semibold text-violet-600 dark:text-violet-400">{activeEvent.leadTag}</span></>
                ) : null}
              </p>
            ) : (
              <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                {activeEvent.contactName}
                {activeEvent.contactEmail ? ` · ${activeEvent.contactEmail}` : ''}
                {activeEvent.contactPhone ? ` · ${activeEvent.contactPhone}` : ''}
              </p>
            )}
          </div>
        )}
      </Card>

      {/* Location badge */}
      {activeEvent.locationId && locationMap[activeEvent.locationId] && (
        <div>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400">
            <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: locationMap[activeEvent.locationId].color }} />
            {locationMap[activeEvent.locationId].name}
          </span>
        </div>
      )}

      {/* Shifts */}
      <div>
        <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100 mb-3">
          Shifts ({activeEvent.shifts.length})
        </h2>
        <PlanGate feature="conflict_detection" mode="hide">
          {(() => {
            const conflicts = detectConflicts(activeEvent.shifts, shiftSignups);
            if (conflicts.size > 0) {
              return (
                <div className="flex items-start gap-2 mb-3 px-3 py-2.5 rounded-lg bg-warning-50 dark:bg-warning-900/20 border border-warning-200 dark:border-warning-800 text-warning-700 dark:text-warning-400 text-sm">
                  <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  <span><strong>{conflicts.size} volunteer{conflicts.size !== 1 ? 's' : ''}</strong> {conflicts.size !== 1 ? 'are' : 'is'} double-booked across overlapping shifts.</span>
                </div>
              );
            }
            return null;
          })()}
        </PlanGate>
        <div className="space-y-3">
          {activeEvent.shifts.map((s) => {
            const isOpen = openShiftId === s.id;
            const rosterEntry = shiftSignups[s.id];
            const conflicts = detectConflicts(activeEvent.shifts, shiftSignups);
            return (
              <Card key={s.id} className="overflow-hidden">
                <button
                  type="button"
                  className="w-full text-left p-4 hover:bg-neutral-50 dark:hover:bg-neutral-700/50 transition-colors"
                  onClick={() => onToggleShift(activeEvent.id, s.id)}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        {isOpen
                          ? <ChevronDown className="w-4 h-4 text-neutral-400 flex-shrink-0" />
                          : <ChevronRight className="w-4 h-4 text-neutral-400 flex-shrink-0" />}
                        <h4 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{s.name}</h4>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-neutral-500 dark:text-neutral-400 mt-1 ml-6">
                        <span className="flex items-center gap-1"><CalendarDays className="w-3.5 h-3.5" />{formatDate(s.date)}</span>
                        <span className="flex items-center gap-1"><Clock className="w-3.5 h-3.5" />{formatTime(s.startTime)} – {formatTime(s.endTime)}</span>
                        <span className="flex items-center gap-1"><Briefcase className="w-3.5 h-3.5" />{s.role}</span>
                      </div>
                      {s.description && <p className="text-xs text-neutral-400 dark:text-neutral-500 mt-1 ml-6">{s.description}</p>}
                    </div>
                    <div className="flex items-center gap-3 flex-shrink-0">
                      <div className="text-right">
                        <p className="text-sm font-bold text-neutral-900 dark:text-neutral-100">{s.signedUp} / {s.capacity}</p>
                        <p className="text-[10px] text-neutral-500 dark:text-neutral-400">volunteers</p>
                      </div>
                      <div className="w-20 h-2 bg-neutral-100 dark:bg-neutral-700 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${s.signedUp / s.capacity >= 0.9 ? 'bg-danger-500' : s.signedUp / s.capacity >= 0.6 ? 'bg-warning-500' : 'bg-success-500'}`}
                          style={{ width: `${Math.min(100, (s.signedUp / s.capacity) * 100)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </button>

                {isOpen && (
                  <div className="border-t border-neutral-100 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/50 px-4 py-3">
                    {rosterEntry?.loading ? (
                      <div className="flex items-center gap-2 text-sm text-neutral-400 py-2">
                        <div className="w-4 h-4 border-2 border-neutral-300 border-t-primary-500 rounded-full animate-spin" />
                        Loading…
                      </div>
                    ) : !rosterEntry?.data.length ? (
                      <p className="text-sm text-neutral-400 dark:text-neutral-500 py-2">No one signed up yet.</p>
                    ) : (
                      <ul className="divide-y divide-neutral-100 dark:divide-neutral-700">
                        {rosterEntry.data.map((entry) => (
                          <li key={entry.id} className="flex items-center gap-3 py-2">
                            {entry.volunteer.avatar
                              ? <img src={entry.volunteer.avatar} alt="" className="w-7 h-7 rounded-full object-cover flex-shrink-0" />
                              : <div className="w-7 h-7 rounded-full bg-primary-100 dark:bg-primary-900/40 flex items-center justify-center text-xs font-bold text-primary-600 dark:text-primary-400 flex-shrink-0">
                                  {entry.volunteer.firstName[0]}{entry.volunteer.lastName[0]}
                                </div>
                            }
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100 truncate">
                                {entry.volunteer.firstName} {entry.volunteer.lastName}
                              </p>
                              <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">{entry.volunteer.email}</p>
                            </div>
                            <PlanGate feature="conflict_detection" mode="hide">
                              {conflicts.has(entry.volunteer.id) && (
                                <span title="Double-booked: this volunteer is signed up for an overlapping shift" className="flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full flex-shrink-0 bg-warning-100 dark:bg-warning-900/30 text-warning-700 dark:text-warning-400">
                                  <AlertCircle className="w-3 h-3" /> Conflict
                                </span>
                              )}
                            </PlanGate>
                            <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full flex-shrink-0 ${
                              entry.status === 'APPROVED'
                                ? 'bg-success-100 dark:bg-success-900/30 text-success-700 dark:text-success-400'
                                : entry.status === 'PENDING'
                                ? 'bg-warning-100 dark:bg-warning-900/30 text-warning-700 dark:text-warning-400'
                                : 'bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-400'
                            }`}>
                              {entry.status}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      </div>

      {/* Eligibility summary */}
      <div>
        <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100 mb-3">Eligibility</h2>
        <Card className="p-5 space-y-3">
          <div>
            <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide mb-2">Allowed Statuses</p>
            <div className="flex flex-wrap gap-2">
              {activeEvent.eligibility.allowedStatuses.map((s) => {
                const cfg = VOLUNTEER_STATUS_CONFIG[s];
                const SIcon = cfg.icon;
                return (
                  <span key={s} className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${cfg.color} bg-neutral-50 dark:bg-neutral-700/50`}>
                    <SIcon className="w-3.5 h-3.5" />
                    {cfg.label}
                  </span>
                );
              })}
            </div>
          </div>

          {activeEvent.eligibility.requireApplication && (
            <p className="text-sm text-neutral-700 dark:text-neutral-300 flex items-center gap-2">
              <FileText className="w-4 h-4 text-primary-500" />
              Application form required{activeEvent.eligibility.applicationTemplateId ? ` — ${APPLICATION_TEMPLATES.find((t) => t.id === activeEvent.eligibility.applicationTemplateId)?.name ?? activeEvent.eligibility.applicationTemplateId}` : ''}
            </p>
          )}
          {activeEvent.eligibility.requireBackgroundCheck && (
            <p className="text-sm text-neutral-700 dark:text-neutral-300 flex items-center gap-2">
              <Shield className="w-4 h-4 text-warning-500" />
              Background check required
            </p>
          )}
          {activeEvent.eligibility.minimumAge && (
            <p className="text-sm text-neutral-700 dark:text-neutral-300 flex items-center gap-2">
              <Users className="w-4 h-4 text-neutral-500" />
              Minimum age: {activeEvent.eligibility.minimumAge}
            </p>
          )}
          {activeEvent.eligibility.customRequirements.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide mb-1.5">Additional Requirements</p>
              <ul className="space-y-1">
                {activeEvent.eligibility.customRequirements.map((req, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm text-neutral-700 dark:text-neutral-300">
                    <AlertCircle className="w-4 h-4 text-warning-500 mt-0.5 flex-shrink-0" />
                    {req}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      </div>

      {/* Guided Event Launch add-on */}
      <GuidedEventLaunchCard
        eventId={activeEvent.id}
        userCanManage={userRole === 'admin' || userRole === 'manage_events'}
      />

      {/* Suggested volunteers */}
      {skillsMatchingEnabled && (
        <div>
          <div className="flex items-center gap-2 mb-3">
            <Zap className="w-4 h-4 text-primary-500" />
            <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">Suggested Volunteers</h2>
            {!loadingSuggestions && (
              <span className="text-xs text-neutral-400 dark:text-neutral-500">
                {suggestedVolunteers.length === 0
                  ? activeEvent.tags.length === 0 ? '— add tags to the event to match' : '— no matches'
                  : `${suggestedVolunteers.length} match${suggestedVolunteers.length !== 1 ? 'es' : ''}`}
              </span>
            )}
          </div>
          <Card className="p-4">
            {loadingSuggestions ? (
              <div className="flex items-center gap-2 py-4 justify-center">
                <div className="w-4 h-4 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
                <span className="text-sm text-neutral-500 dark:text-neutral-400">Finding matches…</span>
              </div>
            ) : suggestedVolunteers.length === 0 ? (
              <p className="text-sm text-neutral-500 dark:text-neutral-400 text-center py-4">
                {activeEvent.tags.length === 0
                  ? 'Add tags to this event to automatically match volunteers with relevant skills.'
                  : 'No volunteers with matching skills or tags found.'}
              </p>
            ) : (
              <div className="divide-y divide-neutral-100 dark:divide-neutral-700">
                {suggestedVolunteers.map((v) => (
                  <div key={v.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                    {v.avatar ? (
                      <img src={v.avatar} alt="" className="w-8 h-8 rounded-full object-cover flex-shrink-0" />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-primary-100 dark:bg-primary-900/40 flex items-center justify-center flex-shrink-0 text-xs font-semibold text-primary-600 dark:text-primary-400">
                        {v.firstName[0]}{v.lastName[0]}
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100 truncate">
                        {v.firstName} {v.lastName}
                      </p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">{v.email}</p>
                      {v.matchedOn.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {v.matchedOn.map((t) => (
                            <span key={t} className="px-1.5 py-0.5 bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-400 text-[10px] rounded font-medium">
                              {t}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      {v.score > 0 && (
                        <span className="text-xs font-semibold text-primary-600 dark:text-primary-400 bg-primary-50 dark:bg-primary-900/30 px-2 py-0.5 rounded-full">
                          {v.score} match{v.score !== 1 ? 'es' : ''}
                        </span>
                      )}
                      <a
                        href={`/volunteers/${v.id}`}
                        className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"
                        title="View volunteer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Event chat */}
      {activeEvent.chatEnabled && (
        <div>
          <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100 mb-3 flex items-center gap-2">
            <MessageCircle className="w-5 h-5 text-primary-500" />
            Event Chat
          </h2>
          <ChatWindow
            roomId={chatRoomId}
            token={chatToken}
            roomName={activeEvent.title}
            isArchived={chatArchived}
            isAdmin
          />
        </div>
      )}

      {/* Internal notes */}
      {activeEvent.notes && (
        <div>
          <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100 mb-3">Internal Notes</h2>
          <Card className="p-5">
            <p className="text-sm text-neutral-700 dark:text-neutral-300 whitespace-pre-wrap">{activeEvent.notes}</p>
          </Card>
        </div>
      )}
    </div>
  );
}
