// src/components/events/CalendarView.tsx
import { useState } from 'react';
import Card from '@/components/Card';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { VolunteerEvent } from './types';

// ─── Constants ───────────────────────────────────────────────────────────────

const CAL_STATUS_CLS: Record<string, string> = {
  PUBLISHED: 'bg-success-100 dark:bg-success-900/30 text-success-700 dark:text-success-300 border-success-200 dark:border-success-800',
  DRAFT:     'bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-600',
  CANCELLED: 'bg-danger-100 dark:bg-danger-900/30 text-danger-600 dark:text-danger-400 border-danger-200 dark:border-danger-800',
  COMPLETED: 'bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300 border-primary-200 dark:border-primary-800',
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

const formatDate = (d: string) =>
  new Date(d).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });

// ─── Component ───────────────────────────────────────────────────────────────

export function CalendarView({
  events,
  calViewMode,
  onEdit,
}: {
  events: VolunteerEvent[];
  calViewMode: 'month' | 'week';
  onEdit: (ev: VolunteerEvent) => void;
}) {
  const [anchor, setAnchor] = useState<Date>(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  });

  const toDateStr = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  const eventsOnDay = (day: Date): VolunteerEvent[] => {
    const ds = toDateStr(day);
    return events.filter(ev => {
      const start = (ev.startDate ?? '').slice(0, 10);
      const end   = (ev.endDate   ?? start).slice(0, 10);
      return start <= ds && ds <= end;
    });
  };

  const today = toDateStr(new Date());

  // ── Month view ────────────────────────────────────────────────────────────
  if (calViewMode === 'month') {
    const year  = anchor.getFullYear();
    const month = anchor.getMonth();
    const firstDow    = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const monthLabel  = new Date(year, month, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

    const cells: (number | null)[] = [
      ...Array(firstDow).fill(null),
      ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
    ];
    while (cells.length % 7 !== 0) cells.push(null);

    return (
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3 border-b border-neutral-100 dark:border-neutral-800">
          <button
            onClick={() => setAnchor(new Date(year, month - 1, 1))}
            className="p-1.5 rounded hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-500 transition-colors"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <span className="text-base font-semibold text-neutral-900 dark:text-neutral-100">{monthLabel}</span>
          <button
            onClick={() => setAnchor(new Date(year, month + 1, 1))}
            className="p-1.5 rounded hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-500 transition-colors"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-7 border-b border-neutral-100 dark:border-neutral-800">
          {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d => (
            <div key={d} className="py-2 text-center text-xs font-semibold text-neutral-400 dark:text-neutral-500">{d}</div>
          ))}
        </div>

        <div className="grid grid-cols-7 divide-x divide-y divide-neutral-100 dark:divide-neutral-800">
          {cells.map((day, i) => {
            if (!day) return <div key={`blank-${i}`} className="min-h-[96px] bg-neutral-50/60 dark:bg-neutral-900/40" />;
            const cellDate = new Date(year, month, day);
            const ds = toDateStr(cellDate);
            const isToday = ds === today;
            const evs = eventsOnDay(cellDate);
            return (
              <div key={ds} className="min-h-[96px] p-1.5 bg-white dark:bg-neutral-800">
                <div className={`text-xs font-semibold mb-1 w-6 h-6 flex items-center justify-center rounded-full mx-auto ${
                  isToday ? 'bg-primary-600 text-white' : 'text-neutral-500 dark:text-neutral-400'
                }`}>
                  {day}
                </div>
                <div className="space-y-0.5">
                  {evs.slice(0, 3).map(ev => (
                    <button
                      key={ev.id}
                      onClick={() => onEdit(ev)}
                      title={ev.title}
                      className={`w-full text-left text-[10px] font-medium px-1.5 py-0.5 rounded border truncate leading-tight transition-opacity hover:opacity-75 ${CAL_STATUS_CLS[ev.status] ?? CAL_STATUS_CLS.DRAFT}`}
                    >
                      {ev.title}
                    </button>
                  ))}
                  {evs.length > 3 && (
                    <div className="text-[10px] text-neutral-400 dark:text-neutral-500 px-1">+{evs.length - 3} more</div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    );
  }

  // ── Week view ─────────────────────────────────────────────────────────────
  const weekStart = new Date(anchor);
  weekStart.setDate(anchor.getDate() - anchor.getDay()); // back to Sunday
  weekStart.setHours(0, 0, 0, 0);
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart);
    d.setDate(weekStart.getDate() + i);
    return d;
  });

  const weekLabel = `${weekDays[0].toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${weekDays[6].toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3 border-b border-neutral-100 dark:border-neutral-800">
        <button
          onClick={() => { const d = new Date(anchor); d.setDate(d.getDate() - 7); setAnchor(d); }}
          className="p-1.5 rounded hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-500 transition-colors"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <span className="text-base font-semibold text-neutral-900 dark:text-neutral-100">{weekLabel}</span>
        <button
          onClick={() => { const d = new Date(anchor); d.setDate(d.getDate() + 7); setAnchor(d); }}
          className="p-1.5 rounded hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-500 transition-colors"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      <div className="grid grid-cols-7 divide-x divide-neutral-100 dark:divide-neutral-800">
        {weekDays.map(day => {
          const ds = toDateStr(day);
          const isToday = ds === today;
          const evs = eventsOnDay(day);
          return (
            <div key={ds} className="flex flex-col">
              <div className={`text-center py-2.5 border-b border-neutral-100 dark:border-neutral-800 ${isToday ? 'bg-primary-50 dark:bg-primary-900/20' : ''}`}>
                <div className="text-[10px] font-semibold text-neutral-400 dark:text-neutral-500 uppercase tracking-wide">
                  {day.toLocaleDateString('en-US', { weekday: 'short' })}
                </div>
                <div className={`text-lg font-bold mt-0.5 leading-none ${isToday ? 'text-primary-600 dark:text-primary-400' : 'text-neutral-800 dark:text-neutral-200'}`}>
                  {day.getDate()}
                </div>
              </div>
              <div className="p-1 space-y-1 min-h-[140px]">
                {evs.map(ev => (
                  <button
                    key={ev.id}
                    onClick={() => onEdit(ev)}
                    title={ev.title}
                    className={`w-full text-left text-[10px] font-medium px-1.5 py-1 rounded border leading-snug transition-opacity hover:opacity-75 ${CAL_STATUS_CLS[ev.status] ?? CAL_STATUS_CLS.DRAFT}`}
                  >
                    <div className="truncate font-semibold">{ev.title}</div>
                    {ev.startDate && (
                      <div className="opacity-60 mt-0.5">{formatDate(ev.startDate)}</div>
                    )}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
