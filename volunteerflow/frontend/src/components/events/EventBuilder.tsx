// src/components/events/EventBuilder.tsx
import { useState, useRef } from 'react';
import Card from '@/components/Card';
import Button from '@/components/Button';
import { PlanGate } from '@/components/PlanGate';
import {
  ArrowLeft,
  CheckCircle,
  FileText,
  Image as ImageIcon,
  CalendarDays,
  RefreshCw,
  Clock,
  Shield,
  Briefcase,
  ChevronDown,
  ChevronRight,
  Plus,
  X,
  Trash2,
  Globe,
  Lock,
  Upload,
  AlertCircle,
  MessageCircle,
} from 'lucide-react';
import {
  VolunteerEvent,
  EventCategory,
  EventStatus,
  EligibilitySettings,
  Shift,
  VolunteerStatus,
  ShiftPermissions,
  CATEGORIES,
  VOLUNTEER_STATUS_CONFIG,
  APPLICATION_TEMPLATES,
  defaultShiftPermissions,
  generateId,
} from './types';

// ─── Shared style constants ───────────────────────────────────────────────────

const inputClass =
  'w-full px-3 py-2.5 text-sm border border-neutral-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none placeholder-neutral-400 dark:placeholder-neutral-500';

const selectClass =
  'px-3 py-2.5 text-sm border border-neutral-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none';

// ─── Small sub-components used only by the builder ───────────────────────────

function SectionHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between flex-wrap gap-3">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">{title}</h1>
        {subtitle && <p className="text-neutral-600 dark:text-neutral-400 mt-1">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

function BuilderSection({
  title, subtitle, icon: Icon, defaultOpen = false, children,
}: {
  title: string; subtitle?: string; icon: typeof CalendarDays; defaultOpen?: boolean; children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Card className="overflow-hidden">
      <button
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center gap-3 px-5 py-4 text-left hover:bg-neutral-50 dark:hover:bg-neutral-700/50 transition-colors"
      >
        <div className="w-9 h-9 rounded-lg bg-primary-50 dark:bg-primary-900/30 flex items-center justify-center flex-shrink-0">
          <Icon className="w-5 h-5 text-primary-600 dark:text-primary-400" />
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{title}</h3>
          {subtitle && <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">{subtitle}</p>}
        </div>
        {open ? (
          <ChevronDown className="w-5 h-5 text-neutral-400 flex-shrink-0" />
        ) : (
          <ChevronRight className="w-5 h-5 text-neutral-400 flex-shrink-0" />
        )}
      </button>
      {open && (
        <div className="px-5 pb-5 pt-2 border-t border-neutral-100 dark:border-neutral-700 space-y-4">
          {children}
        </div>
      )}
    </Card>
  );
}

function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
        {label}
        {required && <span className="text-danger-500 ml-0.5">*</span>}
      </label>
      {children}
    </div>
  );
}

function ShiftRow({
  shift, onUpdate, onDelete,
}: {
  shift: Shift; onUpdate: (s: Shift) => void; onDelete: () => void;
}) {
  const [showPerms, setShowPerms] = useState(false);

  const updatePerm = (key: keyof ShiftPermissions, value: boolean) =>
    onUpdate({ ...shift, permissions: { ...shift.permissions, [key]: value } });

  return (
    <div className="group border border-neutral-200 dark:border-neutral-700 rounded-lg p-4 bg-white dark:bg-neutral-800 space-y-3 hover:shadow-sm transition-shadow">
      <div className="flex items-center justify-between">
        <input
          type="text"
          value={shift.name}
          onChange={(e) => onUpdate({ ...shift, name: e.target.value })}
          placeholder="Shift name (e.g. Morning Shift)"
          className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 bg-transparent border-b border-transparent hover:border-neutral-300 dark:hover:border-neutral-600 focus:border-primary-500 outline-none pb-0.5 flex-1 mr-3 placeholder-neutral-400 dark:placeholder-neutral-500"
        />
        <button
          onClick={onDelete}
          className="p-1 rounded text-neutral-400 hover:text-danger-500 hover:bg-danger-50 dark:hover:bg-danger-900/30 transition-colors opacity-0 group-hover:opacity-100"
          title="Remove shift"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div>
          <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">Date</label>
          <input type="date" value={shift.date} onChange={(e) => onUpdate({ ...shift, date: e.target.value })} className={inputClass + ' !py-2 !text-xs'} />
        </div>
        <div>
          <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">Start Time</label>
          <input type="time" value={shift.startTime} onChange={(e) => onUpdate({ ...shift, startTime: e.target.value })} className={inputClass + ' !py-2 !text-xs'} />
        </div>
        <div>
          <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">End Time</label>
          <input type="time" value={shift.endTime} onChange={(e) => onUpdate({ ...shift, endTime: e.target.value })} className={inputClass + ' !py-2 !text-xs'} />
        </div>
        <div>
          <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">Capacity</label>
          <input type="number" min={1} value={shift.capacity} onChange={(e) => onUpdate({ ...shift, capacity: parseInt(e.target.value) || 1 })} className={inputClass + ' !py-2 !text-xs'} />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">Role / Position</label>
          <input type="text" value={shift.role} onChange={(e) => onUpdate({ ...shift, role: e.target.value })} placeholder="e.g. Team Lead, General Volunteer" className={inputClass + ' !py-2 !text-xs'} />
        </div>
        <div>
          <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">Description (optional)</label>
          <input type="text" value={shift.description ?? ''} onChange={(e) => onUpdate({ ...shift, description: e.target.value || undefined })} placeholder="Brief description of duties..." className={inputClass + ' !py-2 !text-xs'} />
        </div>
      </div>

      {/* Shift Permissions toggle */}
      <div>
        <button
          type="button"
          onClick={() => setShowPerms(v => !v)}
          className="flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400 hover:text-primary-600 dark:hover:text-primary-400 transition-colors"
        >
          <Lock className="w-3.5 h-3.5" />
          Shift permissions
          {showPerms ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
        </button>

        {showPerms && (
          <PlanGate feature="shift_permissions" mode="blur">
            <div className="mt-2 p-3 bg-neutral-50 dark:bg-neutral-700/40 rounded-lg space-y-2 border border-neutral-200 dark:border-neutral-700">
              {([
                { key: 'allowSelfSignup', label: 'Allow volunteers to self-signup' },
                { key: 'requireLeaderApproval', label: 'Require leader approval before confirming' },
                { key: 'visibleToPublic', label: 'Visible on public volunteer portal' },
                { key: 'allowWaitlist', label: 'Allow waitlist when at capacity' },
              ] as { key: keyof ShiftPermissions; label: string }[]).map(({ key, label }) => (
                <label key={key} className="flex items-center justify-between cursor-pointer">
                  <span className="text-xs text-neutral-700 dark:text-neutral-300">{label}</span>
                  <button
                    type="button"
                    onClick={() => updatePerm(key, !(shift.permissions[key] as boolean))}
                    className={`relative w-8 h-4 rounded-full transition-colors flex-shrink-0 ${
                      (shift.permissions[key] as boolean) ? 'bg-primary-500' : 'bg-neutral-300 dark:bg-neutral-600'
                    }`}
                  >
                    <span className={`absolute top-0.5 left-0.5 w-3 h-3 bg-white rounded-full shadow transition-transform ${
                      (shift.permissions[key] as boolean) ? 'translate-x-4' : ''
                    }`} />
                  </button>
                </label>
              ))}
            </div>
          </PlanGate>
        )}
      </div>
    </div>
  );
}

// ─── Main EventBuilder component ─────────────────────────────────────────────

export interface EventBuilderProps {
  editingEvent: VolunteerEvent;
  programs: { id: string; name: string; color: string; icon: string }[];
  orgVolunteerTags: string[];
  onCancel: () => void;
  onSave: () => void;
  onUpdate: (event: VolunteerEvent) => void;
}

export function EventBuilder({
  editingEvent,
  programs,
  orgVolunteerTags,
  onCancel,
  onSave,
  onUpdate,
}: EventBuilderProps) {
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [tagInput, setTagInput] = useState('');
  const [requirementInput, setRequirementInput] = useState('');
  const [leadTagInput, setLeadTagInput] = useState('');
  const [showLeadTagDropdown, setShowLeadTagDropdown] = useState(false);
  const coverFileRef = useRef<HTMLInputElement>(null);
  const galleryFileRef = useRef<HTMLInputElement>(null);

  const updateField = <K extends keyof VolunteerEvent>(key: K, value: VolunteerEvent[K]) => {
    onUpdate({ ...editingEvent, [key]: value });
  };

  const updateEligibility = <K extends keyof EligibilitySettings>(key: K, value: EligibilitySettings[K]) => {
    onUpdate({ ...editingEvent, eligibility: { ...editingEvent.eligibility, [key]: value } });
  };

  const addShift = () => {
    const newShift: Shift = {
      id: generateId(),
      name: `Shift ${editingEvent.shifts.length + 1}`,
      date: editingEvent.startDate || '',
      startTime: '09:00',
      endTime: '12:00',
      capacity: 10,
      signedUp: 0,
      role: 'Volunteer',
      permissions: defaultShiftPermissions(),
    };
    onUpdate({ ...editingEvent, shifts: [...editingEvent.shifts, newShift] });
  };

  const updateShift = (shiftId: string, updated: Shift) => {
    onUpdate({ ...editingEvent, shifts: editingEvent.shifts.map((s) => (s.id === shiftId ? updated : s)) });
  };

  const deleteShift = (shiftId: string) => {
    onUpdate({ ...editingEvent, shifts: editingEvent.shifts.filter((s) => s.id !== shiftId) });
  };

  const addImage = () => {
    if (!imageUrlInput.trim()) return;
    onUpdate({ ...editingEvent, images: [...editingEvent.images, imageUrlInput.trim()] });
    setImageUrlInput('');
  };

  const removeImage = (idx: number) => {
    onUpdate({ ...editingEvent, images: editingEvent.images.filter((_, i) => i !== idx) });
  };

  const fileToDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

  const handleCoverFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataUrl = await fileToDataUrl(file);
    updateField('coverImage', dataUrl);
    if (coverFileRef.current) coverFileRef.current.value = '';
  };

  const handleGalleryFilesChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const urls = await Promise.all(Array.from(files).map(fileToDataUrl));
    onUpdate({ ...editingEvent, images: [...editingEvent.images, ...urls] });
    if (galleryFileRef.current) galleryFileRef.current.value = '';
  };

  const addTag = () => {
    if (!tagInput.trim()) return;
    if (editingEvent.tags.includes(tagInput.trim().toLowerCase())) { setTagInput(''); return; }
    onUpdate({ ...editingEvent, tags: [...editingEvent.tags, tagInput.trim().toLowerCase()] });
    setTagInput('');
  };

  const removeTag = (t: string) => {
    onUpdate({ ...editingEvent, tags: editingEvent.tags.filter((tag) => tag !== t) });
  };

  const addRequirement = () => {
    if (!requirementInput.trim()) return;
    updateEligibility('customRequirements', [
      ...(editingEvent.eligibility.customRequirements ?? []),
      requirementInput.trim(),
    ]);
    setRequirementInput('');
  };

  const removeRequirement = (idx: number) => {
    onUpdate({
      ...editingEvent,
      eligibility: {
        ...editingEvent.eligibility,
        customRequirements: editingEvent.eligibility.customRequirements.filter((_, i) => i !== idx),
      },
    });
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title={editingEvent.title || 'New Event'}
        subtitle="Configure every detail of your event"
        action={
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={onCancel}>
              <ArrowLeft className="w-4 h-4 mr-2" />
              Cancel
            </Button>
            <Button onClick={onSave}>
              <CheckCircle className="w-4 h-4 mr-2" />
              Save Event
            </Button>
          </div>
        }
      />

      {/* ── Section 1: Basic Info ─────────────────────────────────────────── */}
      <BuilderSection title="Basic Information" subtitle="Name, description, and category" icon={FileText} defaultOpen>
        <Field label="Event Title" required>
          <input
            type="text"
            value={editingEvent.title}
            onChange={(e) => updateField('title', e.target.value)}
            placeholder="e.g. Community Clean-up Drive"
            className={inputClass}
          />
        </Field>

        <Field label="Description" required>
          <textarea
            value={editingEvent.description}
            onChange={(e) => updateField('description', e.target.value)}
            placeholder="Describe the event, expectations, and what volunteers can look forward to..."
            rows={4}
            className={inputClass + ' resize-none'}
          />
        </Field>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Category">
            <select
              value={editingEvent.category}
              onChange={(e) => updateField('category', e.target.value as EventCategory)}
              className={selectClass + ' w-full'}
            >
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
          </Field>
          <Field label="Status">
            <select
              value={editingEvent.status}
              onChange={(e) => updateField('status', e.target.value as EventStatus)}
              className={selectClass + ' w-full'}
            >
              <option value="draft">Draft</option>
              <option value="published">Published</option>
              <option value="cancelled">Cancelled</option>
              <option value="completed">Completed</option>
            </select>
          </Field>
        </div>

        {programs.length > 0 && (
          <Field label="Program">
            <select
              value={editingEvent.programId ?? ''}
              onChange={(e) => updateField('programId', e.target.value || null)}
              className={selectClass + ' w-full'}
            >
              <option value="">— No program —</option>
              {programs.map((p) => (
                <option key={p.id} value={p.id}>{p.icon} {p.name}</option>
              ))}
            </select>
          </Field>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Visibility">
            <div className="flex gap-3">
              {[
                { value: 'public' as const, icon: Globe, label: 'Public' },
                { value: 'private' as const, icon: Lock, label: 'Private' },
              ].map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => updateField('visibility', opt.value)}
                  className={`flex-1 flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border-2 text-sm font-medium transition-colors ${
                    editingEvent.visibility === opt.value
                      ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300'
                      : 'border-neutral-200 dark:border-neutral-600 text-neutral-600 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-neutral-500'
                  }`}
                >
                  <opt.icon className="w-4 h-4" />
                  {opt.label}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Max Volunteers (overall)">
            <input
              type="number"
              min={0}
              value={editingEvent.maxVolunteers ?? ''}
              onChange={(e) => updateField('maxVolunteers', e.target.value ? parseInt(e.target.value) : undefined)}
              placeholder="Leave blank for no limit"
              className={inputClass}
            />
          </Field>
        </div>

        {/* Tags */}
        <Field label="Tags">
          <div className="flex flex-wrap gap-1.5 mb-2">
            {editingEvent.tags.map((t) => (
              <span key={t} className="inline-flex items-center gap-1 px-2 py-0.5 bg-neutral-100 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-300 text-xs rounded-full font-medium">
                #{t}
                <button onClick={() => removeTag(t)} className="text-neutral-400 hover:text-danger-500">
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addTag())}
              placeholder="Add a tag..."
              className={inputClass + ' flex-1'}
            />
            <Button size="sm" variant="outline" onClick={addTag}>
              <Plus className="w-4 h-4" />
            </Button>
          </div>
        </Field>

        {/* Lead */}
        <PlanGate feature="leader_user_type" mode="blur">
          <div className="border-t border-neutral-100 dark:border-neutral-700 pt-4">
            <div className="flex items-center justify-between mb-3">
              <div>
                <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">Event Lead</p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  {editingEvent.needLead
                    ? 'Volunteers with the required role can claim this lead in the portal'
                    : 'Toggle on if this event requires a designated lead'}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={editingEvent.needLead ?? false}
                onClick={() => updateField('needLead', !(editingEvent.needLead ?? false))}
                className={`relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors focus:outline-none ${
                  editingEvent.needLead ? 'bg-primary-500' : 'bg-neutral-200 dark:bg-neutral-600'
                }`}
              >
                <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${editingEvent.needLead ? 'translate-x-6' : 'translate-x-1'}`} />
              </button>
            </div>

            {editingEvent.needLead && (
              <div className="space-y-3">
                <Field label="Required Tag to Lead">
                  <div className="relative">
                    <input
                      type="text"
                      value={leadTagInput !== '' ? leadTagInput : (editingEvent.leadTag ?? '')}
                      onChange={(e) => {
                        setLeadTagInput(e.target.value);
                        setShowLeadTagDropdown(true);
                        if (!e.target.value) updateField('leadTag', undefined);
                      }}
                      onFocus={() => setShowLeadTagDropdown(true)}
                      onBlur={() => setTimeout(() => setShowLeadTagDropdown(false), 150)}
                      placeholder="Search or type a tag…"
                      className={inputClass}
                    />
                    {showLeadTagDropdown && (
                      <div className="absolute z-50 w-full mt-1 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                        {orgVolunteerTags
                          .filter(t => !leadTagInput || t.toLowerCase().includes(leadTagInput.toLowerCase()))
                          .map(tag => (
                            <button
                              key={tag}
                              type="button"
                              onMouseDown={() => {
                                updateField('leadTag', tag);
                                setLeadTagInput('');
                                setShowLeadTagDropdown(false);
                              }}
                              className={`w-full text-left px-3 py-2 text-sm hover:bg-neutral-50 dark:hover:bg-neutral-700 ${editingEvent.leadTag === tag ? 'text-primary-600 dark:text-primary-400 font-medium' : 'text-neutral-700 dark:text-neutral-300'}`}
                            >
                              {tag}
                            </button>
                          ))}
                        {leadTagInput.trim() && !orgVolunteerTags.some(t => t.toLowerCase() === leadTagInput.toLowerCase()) && (
                          <button
                            type="button"
                            onMouseDown={() => {
                              updateField('leadTag', leadTagInput.trim());
                              setLeadTagInput('');
                              setShowLeadTagDropdown(false);
                            }}
                            className="w-full text-left px-3 py-2 text-sm text-primary-600 dark:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-900/20"
                          >
                            Use &ldquo;{leadTagInput.trim()}&rdquo;
                          </button>
                        )}
                        {orgVolunteerTags.length === 0 && !leadTagInput && (
                          <p className="px-3 py-2 text-xs text-neutral-400">No volunteer tags yet — type to set one</p>
                        )}
                      </div>
                    )}
                  </div>
                  {editingEvent.leadTag && (
                    <div className="flex items-center gap-2 mt-1.5">
                      <span className="flex items-center gap-1.5 px-2.5 py-1 bg-violet-100 dark:bg-violet-900/30 text-violet-700 dark:text-violet-300 text-xs font-medium rounded-md border border-violet-200 dark:border-violet-800">
                        {editingEvent.leadTag}
                        <button type="button" onClick={() => { updateField('leadTag', undefined); setLeadTagInput(''); }} className="hover:text-red-500">
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    </div>
                  )}
                </Field>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-3">
              <Field label="Lead Name">
                <input type="text" value={editingEvent.contactName ?? ''} onChange={(e) => updateField('contactName', e.target.value || undefined)} placeholder="Jane Doe" className={inputClass} />
              </Field>
              <Field label="Lead Email">
                <input type="email" value={editingEvent.contactEmail ?? ''} onChange={(e) => updateField('contactEmail', e.target.value || undefined)} placeholder="jane@example.com" className={inputClass} />
              </Field>
              <Field label="Lead Phone">
                <input type="tel" value={editingEvent.contactPhone ?? ''} onChange={(e) => updateField('contactPhone', e.target.value || undefined)} placeholder="(555) 123-4567" className={inputClass} />
              </Field>
            </div>
          </div>
        </PlanGate>
      </BuilderSection>

      {/* ── Section 2: Images ─────────────────────────────────────────────── */}
      <BuilderSection title="Images" subtitle="Cover photo and gallery" icon={ImageIcon}>
        {/* Cover image */}
        <Field label="Cover Image">
          {editingEvent.coverImage ? (
            <div className="relative rounded-lg overflow-hidden h-44 bg-neutral-100 dark:bg-neutral-700 mb-2">
              <img src={editingEvent.coverImage} alt="Cover preview" className="w-full h-full object-cover" />
              <button
                onClick={() => updateField('coverImage', undefined)}
                className="absolute top-2 right-2 p-1.5 bg-black/60 rounded-full text-white hover:bg-black/80 transition-colors"
                title="Remove cover image"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div
              onClick={() => coverFileRef.current?.click()}
              className="flex flex-col items-center justify-center h-36 border-2 border-dashed border-neutral-300 dark:border-neutral-600 rounded-lg cursor-pointer hover:border-primary-400 dark:hover:border-primary-500 transition-colors mb-2"
            >
              <Upload className="w-8 h-8 text-neutral-400 dark:text-neutral-500 mb-2" />
              <p className="text-sm text-neutral-500 dark:text-neutral-400">Click to upload a cover image</p>
              <p className="text-xs text-neutral-400 dark:text-neutral-500 mt-0.5">or paste a URL below</p>
            </div>
          )}
          <input ref={coverFileRef} type="file" accept="image/*" onChange={handleCoverFileChange} className="hidden" />
          <div className="flex gap-2">
            <input
              type="url"
              value={editingEvent.coverImage?.startsWith('data:') ? '' : editingEvent.coverImage ?? ''}
              onChange={(e) => updateField('coverImage', e.target.value || undefined)}
              placeholder="Or paste an image URL..."
              className={inputClass + ' flex-1'}
            />
            <Button size="sm" variant="outline" onClick={() => coverFileRef.current?.click()}>
              <Upload className="w-4 h-4 mr-1.5" />
              Upload
            </Button>
          </div>
        </Field>

        {/* Additional images */}
        <Field label="Additional Images">
          <div className="flex gap-2 mb-3">
            <input
              type="url"
              value={imageUrlInput}
              onChange={(e) => setImageUrlInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addImage())}
              placeholder="Paste image URL..."
              className={inputClass + ' flex-1'}
            />
            <Button size="sm" variant="outline" onClick={addImage}>
              <Plus className="w-4 h-4 mr-1.5" />
              URL
            </Button>
            <Button size="sm" variant="outline" onClick={() => galleryFileRef.current?.click()}>
              <Upload className="w-4 h-4 mr-1.5" />
              Upload
            </Button>
            <input ref={galleryFileRef} type="file" accept="image/*" multiple onChange={handleGalleryFilesChange} className="hidden" />
          </div>

          {editingEvent.images.length > 0 ? (
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
              {editingEvent.images.map((img, idx) => (
                <div key={idx} className="relative group rounded-lg overflow-hidden h-24 bg-neutral-100 dark:bg-neutral-700">
                  <img src={img} alt="" className="w-full h-full object-cover" />
                  <button
                    onClick={() => removeImage(idx)}
                    className="absolute top-1 right-1 p-1 bg-black/60 rounded-full text-white opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
              {/* Add more tile */}
              <button
                onClick={() => galleryFileRef.current?.click()}
                className="h-24 border-2 border-dashed border-neutral-300 dark:border-neutral-600 rounded-lg flex flex-col items-center justify-center hover:border-primary-400 dark:hover:border-primary-500 transition-colors"
              >
                <Plus className="w-5 h-5 text-neutral-400 dark:text-neutral-500" />
                <span className="text-[10px] text-neutral-400 dark:text-neutral-500 mt-0.5">Add more</span>
              </button>
            </div>
          ) : (
            <div
              onClick={() => galleryFileRef.current?.click()}
              className="flex flex-col items-center justify-center py-8 border-2 border-dashed border-neutral-300 dark:border-neutral-600 rounded-lg cursor-pointer hover:border-primary-400 dark:hover:border-primary-500 transition-colors"
            >
              <ImageIcon className="w-8 h-8 text-neutral-300 dark:text-neutral-600 mb-2" />
              <p className="text-sm text-neutral-500 dark:text-neutral-400">Drop images here or click to upload</p>
              <p className="text-xs text-neutral-400 dark:text-neutral-500 mt-0.5">You can also paste URLs above</p>
            </div>
          )}
        </Field>
      </BuilderSection>

      {/* ── Section 3: Location & Dates ───────────────────────────────────── */}
      <BuilderSection title="Location & Schedule" subtitle="Where and when the event takes place" icon={CalendarDays}>
        <Field label="Location Name" required>
          <input type="text" value={editingEvent.location} onChange={(e) => updateField('location', e.target.value)} placeholder="e.g. Central Park — West Entrance" className={inputClass} />
        </Field>
        <Field label="Full Address">
          <input type="text" value={editingEvent.address ?? ''} onChange={(e) => updateField('address', e.target.value || undefined)} placeholder="123 Park Ave, New York, NY 10001" className={inputClass} />
        </Field>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Field label="Start Date" required>
            <input type="date" value={editingEvent.startDate} onChange={(e) => updateField('startDate', e.target.value)} className={inputClass} />
          </Field>
          <Field label="End Date" required>
            <input type="date" value={editingEvent.endDate} onChange={(e) => updateField('endDate', e.target.value)} className={inputClass} />
          </Field>
          <Field label="Registration Deadline">
            <input type="date" value={editingEvent.registrationDeadline ?? ''} onChange={(e) => updateField('registrationDeadline', e.target.value || undefined)} className={inputClass} />
          </Field>
        </div>
      </BuilderSection>

      {/* ── Section 3b: Recurrence ─────────────────────────────────────────── */}
      <BuilderSection title="Recurrence" subtitle="Make this event repeat on a schedule" icon={RefreshCw}>
        <Field label="Repeat">
          <select
            value={editingEvent.recurrenceType ?? ''}
            onChange={(e) => updateField('recurrenceType', (e.target.value || null) as VolunteerEvent['recurrenceType'])}
            className={inputClass}
          >
            <option value="">Does not repeat</option>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
            <option value="yearly">Yearly</option>
          </select>
        </Field>

        {editingEvent.recurrenceType && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Repeat every">
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={editingEvent.recurrenceInterval ?? 1}
                    onChange={(e) => updateField('recurrenceInterval', Math.max(1, parseInt(e.target.value) || 1))}
                    className={inputClass + ' w-20'}
                  />
                  <span className="text-sm text-neutral-500">
                    {editingEvent.recurrenceType === 'daily' ? 'day(s)' :
                     editingEvent.recurrenceType === 'weekly' ? 'week(s)' :
                     editingEvent.recurrenceType === 'monthly' ? 'month(s)' : 'year(s)'}
                  </span>
                </div>
              </Field>
              <Field label="End date">
                <input
                  type="date"
                  value={editingEvent.recurrenceEndDate ?? ''}
                  onChange={(e) => updateField('recurrenceEndDate', e.target.value || null)}
                  className={inputClass}
                />
              </Field>
            </div>

            {editingEvent.recurrenceType === 'weekly' && (
              <Field label="Repeat on">
                <div className="flex flex-wrap gap-2">
                  {(['sun','mon','tue','wed','thu','fri','sat'] as const).map((d) => {
                    const labels = { sun: 'Su', mon: 'Mo', tue: 'Tu', wed: 'We', thu: 'Th', fri: 'Fr', sat: 'Sa' };
                    const selected = (editingEvent.recurrenceDays ?? []).includes(d);
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() => {
                          const days = editingEvent.recurrenceDays ?? [];
                          updateField('recurrenceDays', selected ? days.filter((x) => x !== d) : [...days, d]);
                        }}
                        className={`w-9 h-9 rounded-full text-xs font-semibold transition-colors ${
                          selected
                            ? 'bg-primary-600 text-white'
                            : 'bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-600'
                        }`}
                      >
                        {labels[d]}
                      </button>
                    );
                  })}
                </div>
              </Field>
            )}

            {!editingEvent.recurrenceEndDate && (
              <Field label="Or after">
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={editingEvent.recurrenceCount ?? ''}
                    onChange={(e) => updateField('recurrenceCount', e.target.value ? parseInt(e.target.value) : undefined)}
                    placeholder="e.g. 12"
                    className={inputClass + ' w-24'}
                  />
                  <span className="text-sm text-neutral-500">occurrences</span>
                </div>
              </Field>
            )}

            <p className="text-xs text-neutral-400 bg-neutral-50 dark:bg-neutral-800 rounded-lg px-3 py-2">
              Saving will create multiple event instances — one for each occurrence. Each can be edited or deleted individually.
            </p>
          </>
        )}
      </BuilderSection>

      {/* ── Section 4: Shifts ──────────────────────────────────────────────── */}
      <BuilderSection title="Shifts" subtitle={`${editingEvent.shifts.length} shift${editingEvent.shifts.length !== 1 ? 's' : ''} configured`} icon={Clock}>
        {editingEvent.shifts.length === 0 ? (
          <div className="text-center py-6 border-2 border-dashed border-neutral-300 dark:border-neutral-600 rounded-lg">
            <Clock className="w-8 h-8 text-neutral-300 dark:text-neutral-600 mx-auto mb-2" />
            <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-3">No shifts added yet</p>
            <Button size="sm" onClick={addShift}>
              <Plus className="w-4 h-4 mr-1.5" />
              Add Shift
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            {editingEvent.shifts.map((s) => (
              <ShiftRow
                key={s.id}
                shift={s}
                onUpdate={(updated) => updateShift(s.id, updated)}
                onDelete={() => deleteShift(s.id)}
              />
            ))}
            <button
              onClick={addShift}
              className="w-full flex items-center justify-center gap-2 py-2.5 border-2 border-dashed border-neutral-300 dark:border-neutral-600 rounded-lg text-sm font-medium text-neutral-600 dark:text-neutral-400 hover:border-primary-400 hover:text-primary-600 dark:hover:text-primary-400 transition-colors"
            >
              <Plus className="w-4 h-4" />
              Add Another Shift
            </button>
          </div>
        )}
      </BuilderSection>

      {/* ── Section 5: Eligibility ─────────────────────────────────────────── */}
      <BuilderSection title="Eligibility & Requirements" subtitle="Control who can sign up" icon={Shield}>
        {/* Allowed volunteer statuses */}
        <Field label="Allowed Volunteer Statuses" required>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-2">Select which volunteer statuses are permitted to register for this event.</p>
          <div className="space-y-2">
            {(['approved', 'pending', 'rejected'] as VolunteerStatus[]).map((status) => {
              const cfg = VOLUNTEER_STATUS_CONFIG[status];
              const StatusIcon = cfg.icon;
              const checked = editingEvent.eligibility.allowedStatuses.includes(status);
              return (
                <label
                  key={status}
                  className={`flex items-center gap-3 p-3 rounded-lg border-2 cursor-pointer transition-colors ${
                    checked
                      ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20'
                      : 'border-neutral-200 dark:border-neutral-700 hover:border-neutral-300 dark:hover:border-neutral-600'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => {
                      const current = editingEvent.eligibility.allowedStatuses;
                      const next = checked ? current.filter((s) => s !== status) : [...current, status];
                      updateEligibility('allowedStatuses', next);
                    }}
                    className="rounded border-neutral-300 dark:border-neutral-600 text-primary-600 focus:ring-primary-500"
                  />
                  <StatusIcon className={`w-5 h-5 ${cfg.color}`} />
                  <div className="flex-1">
                    <span className="text-sm font-medium text-neutral-900 dark:text-neutral-100">{cfg.label}</span>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      {status === 'approved' && 'Volunteers whose application has been approved'}
                      {status === 'pending' && 'Volunteers with pending applications — not yet reviewed'}
                      {status === 'rejected' && 'Volunteers whose application was denied'}
                    </p>
                  </div>
                </label>
              );
            })}
          </div>
        </Field>

        {/* Require application */}
        <div className="flex items-center justify-between p-4 rounded-lg bg-neutral-50 dark:bg-neutral-700/30 border border-neutral-200 dark:border-neutral-700">
          <div className="flex items-center gap-3">
            <FileText className="w-5 h-5 text-primary-600 dark:text-primary-400" />
            <div>
              <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">Require Application Form</p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">Volunteers must complete a specific application before registering</p>
            </div>
          </div>
          <button
            onClick={() => updateEligibility('requireApplication', !editingEvent.eligibility.requireApplication)}
            className={`relative w-11 h-6 rounded-full transition-colors flex-shrink-0 ${
              editingEvent.eligibility.requireApplication ? 'bg-primary-600' : 'bg-neutral-300 dark:bg-neutral-600'
            }`}
          >
            <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${
              editingEvent.eligibility.requireApplication ? 'translate-x-5' : ''
            }`} />
          </button>
        </div>

        {editingEvent.eligibility.requireApplication && (
          <Field label="Application Form">
            <select
              value={editingEvent.eligibility.applicationTemplateId ?? ''}
              onChange={(e) => updateEligibility('applicationTemplateId', e.target.value || undefined)}
              className={selectClass + ' w-full'}
            >
              <option value="">Select an application form...</option>
              {APPLICATION_TEMPLATES.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </Field>
        )}

        {/* Background check */}
        <div className="flex items-center justify-between p-4 rounded-lg bg-neutral-50 dark:bg-neutral-700/30 border border-neutral-200 dark:border-neutral-700">
          <div className="flex items-center gap-3">
            <Shield className="w-5 h-5 text-warning-600 dark:text-warning-400" />
            <div>
              <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">Require Background Check</p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">Only volunteers with a completed background check can sign up</p>
            </div>
          </div>
          <button
            onClick={() => updateEligibility('requireBackgroundCheck', !editingEvent.eligibility.requireBackgroundCheck)}
            className={`relative w-11 h-6 rounded-full transition-colors flex-shrink-0 ${
              editingEvent.eligibility.requireBackgroundCheck ? 'bg-primary-600' : 'bg-neutral-300 dark:bg-neutral-600'
            }`}
          >
            <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${
              editingEvent.eligibility.requireBackgroundCheck ? 'translate-x-5' : ''
            }`} />
          </button>
        </div>

        {/* Minimum age */}
        <Field label="Minimum Age">
          <input
            type="number"
            min={0}
            value={editingEvent.eligibility.minimumAge ?? ''}
            onChange={(e) => updateEligibility('minimumAge', e.target.value ? parseInt(e.target.value) : undefined)}
            placeholder="Leave blank for no age requirement"
            className={inputClass}
          />
        </Field>

        {/* Custom requirements */}
        <Field label="Custom Requirements">
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-2">Add any additional requirements volunteers must meet.</p>
          {editingEvent.eligibility.customRequirements.length > 0 && (
            <div className="space-y-1.5 mb-3">
              {editingEvent.eligibility.customRequirements.map((req, idx) => (
                <div key={idx} className="flex items-center gap-2 p-2.5 bg-neutral-50 dark:bg-neutral-700/30 rounded-lg">
                  <AlertCircle className="w-4 h-4 text-warning-500 flex-shrink-0" />
                  <span className="flex-1 text-sm text-neutral-700 dark:text-neutral-300">{req}</span>
                  <button onClick={() => removeRequirement(idx)} className="p-0.5 rounded text-neutral-400 hover:text-danger-500 transition-colors">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="flex gap-2">
            <input
              type="text"
              value={requirementInput}
              onChange={(e) => setRequirementInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addRequirement())}
              placeholder="e.g. Must wear closed-toe shoes"
              className={inputClass + ' flex-1'}
            />
            <Button size="sm" variant="outline" onClick={addRequirement}>
              <Plus className="w-4 h-4 mr-1" />
              Add
            </Button>
          </div>
        </Field>
      </BuilderSection>

      {/* ── Section 6: Notes ───────────────────────────────────────────────── */}
      <BuilderSection title="Event Chat" subtitle="Real-time chat for registered volunteers" icon={MessageCircle}>
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-neutral-800 dark:text-neutral-200">Enable event chat</p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              Let registered volunteers chat in real time during this event.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={editingEvent.chatEnabled ?? false}
            onClick={() => updateField('chatEnabled', !(editingEvent.chatEnabled ?? false))}
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2 ${
              editingEvent.chatEnabled ? 'bg-primary-500' : 'bg-neutral-200 dark:bg-neutral-600'
            }`}
          >
            <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${editingEvent.chatEnabled ? 'translate-x-6' : 'translate-x-1'}`} />
          </button>
        </div>
        {editingEvent.chatEnabled && (
          <Field label="Auto-archive chat after event ends (hours)">
            <input
              type="number"
              min={1}
              max={720}
              value={editingEvent.chatArchiveHours ?? 24}
              onChange={(e) => updateField('chatArchiveHours', Math.max(1, parseInt(e.target.value) || 24))}
              className={inputClass}
            />
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
              Chat becomes read-only this many hours after the event ends.
            </p>
          </Field>
        )}
      </BuilderSection>

      <BuilderSection title="Internal Notes" subtitle="Private notes for organizers only" icon={Briefcase}>
        <Field label="Organizer Notes">
          <textarea
            value={editingEvent.notes ?? ''}
            onChange={(e) => updateField('notes', e.target.value || undefined)}
            placeholder="Internal notes, reminders, or special instructions for the organizing team..."
            rows={4}
            className={inputClass + ' resize-none'}
          />
        </Field>
      </BuilderSection>
    </div>
  );
}
