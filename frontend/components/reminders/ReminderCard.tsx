'use client';

import { BellRing, CheckCircle2, Clock3, PauseCircle, Trash2 } from 'lucide-react';
import type { Reminder } from '@/hooks/useReminders';

type ReminderCardProps = {
  reminder: Reminder;
  onToggleStatus: (id: string) => void;
  onDelete: (id: string) => void;
  onSnooze: (id: string, minutes?: number) => void;
};

function formatDueAt(value: string) {
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) {
    return 'Invalid date';
  }

  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(parsed);
}

function priorityClass(priority: Reminder['priority']) {
  if (priority === 'high') {
    return 'border-red-300/35 bg-red-400/10 text-red-100';
  }

  if (priority === 'low') {
    return 'border-emerald-300/35 bg-emerald-400/10 text-emerald-100';
  }

  return 'border-amber-300/35 bg-amber-400/10 text-amber-100';
}

export function ReminderCard({ reminder, onToggleStatus, onDelete, onSnooze }: ReminderCardProps) {
  const isCompleted = reminder.status === 'completed';

  return (
    <article
      className={[
        'rounded-2xl border p-4 transition',
        isCompleted ? 'border-white/8 bg-[#111620] opacity-75' : 'border-white/10 bg-[#141b28] hover:border-cyan-300/30',
      ].join(' ')}
    >
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className={['rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase', priorityClass(reminder.priority)].join(' ')}>
          {reminder.priority}
        </span>
        <span className="rounded-full border border-white/15 bg-white/[0.03] px-2 py-0.5 text-[11px] font-medium uppercase tracking-[0.08em] text-slate-300">
          {reminder.source === 'ai-scheduled' ? 'AI' : 'Manual'}
        </span>
        <span className="rounded-full border border-cyan-300/30 bg-cyan-400/10 px-2 py-0.5 text-[11px] font-medium text-cyan-100">
          {reminder.repeat}
        </span>
      </div>

      <h3 className="text-sm font-semibold text-white sm:text-base">{reminder.title}</h3>
      {reminder.description ? <p className="mt-1 text-xs text-slate-300 sm:text-sm">{reminder.description}</p> : null}

      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-300">
        <span className="inline-flex items-center gap-1"><Clock3 className="h-3.5 w-3.5 text-cyan-300" /> {formatDueAt(reminder.dueAt)}</span>
        <span className="inline-flex items-center gap-1"><BellRing className="h-3.5 w-3.5 text-cyan-300" /> {reminder.minutesBefore} min before</span>
      </div>

      {reminder.topicTags.length ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {reminder.topicTags.map((tag) => (
            <span key={`${reminder.id}-${tag}`} className="rounded-full border border-white/15 bg-white/[0.03] px-2 py-0.5 text-[11px] text-slate-300">
              #{tag}
            </span>
          ))}
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {reminder.notificationChannels.map((channel) => (
          <span key={`${reminder.id}-${channel}`} className="rounded-lg border border-white/15 bg-white/[0.03] px-2 py-1 text-[11px] text-slate-300">
            {channel}
          </span>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => onToggleStatus(reminder.id)}
          className={[
            'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition',
            isCompleted
              ? 'border-emerald-300/30 bg-emerald-400/12 text-emerald-100 hover:bg-emerald-400/18'
              : 'border-cyan-300/30 bg-cyan-400/12 text-cyan-100 hover:bg-cyan-400/18',
          ].join(' ')}
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          {isCompleted ? 'Mark Scheduled' : 'Mark Complete'}
        </button>

        <button
          type="button"
          onClick={() => onSnooze(reminder.id, 30)}
          className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/[0.08]"
        >
          <PauseCircle className="h-3.5 w-3.5" />
          Snooze 30m
        </button>

        <button
          type="button"
          onClick={() => onDelete(reminder.id)}
          className="inline-flex items-center gap-1 rounded-lg border border-red-300/30 bg-red-400/10 px-2.5 py-1.5 text-xs font-medium text-red-100 transition hover:bg-red-400/16"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Delete
        </button>
      </div>
    </article>
  );
}
