'use client';

import { BellRing, CalendarClock, Sparkles } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import type { ReminderChannel, ReminderDraft, ReminderPriority, ReminderRepeat } from '@/hooks/useReminders';

type ReminderFormProps = {
  onCreate: (draft: ReminderDraft) => void;
  className?: string;
  defaultTitle?: string;
  defaultDescription?: string;
  defaultConversationSnippet?: string;
  source?: 'manual' | 'ai-scheduled';
};

function toIsoDateTime(dateValue: string, timeValue: string) {
  if (!dateValue && !timeValue) {
    return null;
  }

  const now = new Date();
  const datePart = dateValue || now.toISOString().slice(0, 10);
  const timePart = timeValue || '09:00';
  const parsed = new Date(`${datePart}T${timePart}:00`);

  if (!Number.isFinite(parsed.getTime())) {
    return null;
  }

  return parsed.toISOString();
}

export function ReminderForm({
  onCreate,
  className,
  defaultTitle = '',
  defaultDescription = '',
  defaultConversationSnippet,
  source = 'manual',
}: ReminderFormProps) {
  const [title, setTitle] = useState(defaultTitle);
  const [description, setDescription] = useState(defaultDescription);
  const [dateValue, setDateValue] = useState('');
  const [timeValue, setTimeValue] = useState('');
  const [priority, setPriority] = useState<ReminderPriority>('medium');
  const [repeat, setRepeat] = useState<ReminderRepeat>('none');
  const [minutesBefore, setMinutesBefore] = useState(15);
  const [topicInput, setTopicInput] = useState('');
  const [smartSchedule, setSmartSchedule] = useState(source === 'ai-scheduled');
  const [channels, setChannels] = useState<Record<ReminderChannel, boolean>>({
    'in-app': true,
    push: false,
    email: false,
  });

  const selectedChannels = useMemo(() => {
    return (Object.keys(channels) as ReminderChannel[]).filter((key) => channels[key]);
  }, [channels]);

  const toggleChannel = (channel: ReminderChannel) => {
    setChannels((prev) => {
      const next = { ...prev, [channel]: !prev[channel] };

      if (!next['in-app'] && !next.push && !next.email) {
        next['in-app'] = true;
      }

      return next;
    });
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      return;
    }

    const dueAt = toIsoDateTime(dateValue, timeValue);
    if (!dueAt) {
      return;
    }

    const topicTags = topicInput
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, 8);

    onCreate({
      title: trimmedTitle,
      description,
      dueAt,
      priority,
      repeat,
      source,
      topicTags,
      notificationChannels: selectedChannels,
      minutesBefore,
      smartSchedule,
      conversationSnippet: defaultConversationSnippet,
    });

    setTitle('');
    setDescription('');
    setDateValue('');
    setTimeValue('');
    setPriority('medium');
    setRepeat('none');
    setMinutesBefore(15);
    setTopicInput('');
    setSmartSchedule(source === 'ai-scheduled');
    setChannels({
      'in-app': true,
      push: false,
      email: false,
    });
  };

  return (
    <form onSubmit={handleSubmit} className={[
      'rounded-3xl border border-white/10 bg-[#0e1118]/95 p-5 shadow-[0_12px_35px_rgba(2,8,24,0.45)] sm:p-6',
      className || '',
    ].join(' ')}>
      <div className="mb-4 flex items-center gap-2">
        <CalendarClock className="h-5 w-5 text-cyan-300" />
        <h2 className="text-lg font-semibold text-white">Add Reminder</h2>
      </div>

      <div className="space-y-3">
        <input
          type="text"
          placeholder="Reminder title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          className="w-full rounded-xl border border-white/10 bg-[#151a25] px-3 py-2.5 text-sm text-white placeholder:text-slate-500 outline-none transition focus:border-cyan-300/35"
          required
        />

        <textarea
          placeholder="Description (optional)"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          className="min-h-[78px] w-full rounded-xl border border-white/10 bg-[#151a25] px-3 py-2.5 text-sm text-white placeholder:text-slate-500 outline-none transition focus:border-cyan-300/35"
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <input
            type="date"
            value={dateValue}
            onChange={(event) => setDateValue(event.target.value)}
            className="w-full rounded-xl border border-white/10 bg-[#151a25] px-3 py-2.5 text-sm text-slate-200 outline-none transition focus:border-cyan-300/35"
            required
          />
          <input
            type="time"
            value={timeValue}
            onChange={(event) => setTimeValue(event.target.value)}
            className="w-full rounded-xl border border-white/10 bg-[#151a25] px-3 py-2.5 text-sm text-slate-200 outline-none transition focus:border-cyan-300/35"
            required
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <select
            value={priority}
            onChange={(event) => setPriority(event.target.value as ReminderPriority)}
            className="w-full rounded-xl border border-white/10 bg-[#151a25] px-3 py-2.5 text-sm text-slate-200 outline-none transition focus:border-cyan-300/35"
          >
            <option value="low">Low Priority</option>
            <option value="medium">Medium Priority</option>
            <option value="high">High Priority</option>
          </select>
          <select
            value={repeat}
            onChange={(event) => setRepeat(event.target.value as ReminderRepeat)}
            className="w-full rounded-xl border border-white/10 bg-[#151a25] px-3 py-2.5 text-sm text-slate-200 outline-none transition focus:border-cyan-300/35"
          >
            <option value="none">No Repeat</option>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
          </select>
        </div>

        <input
          type="text"
          placeholder="Topic tags (comma separated)"
          value={topicInput}
          onChange={(event) => setTopicInput(event.target.value)}
          className="w-full rounded-xl border border-white/10 bg-[#151a25] px-3 py-2.5 text-sm text-white placeholder:text-slate-500 outline-none transition focus:border-cyan-300/35"
        />

        <div className="rounded-2xl border border-white/10 bg-[#141b28] p-3">
          <div className="mb-2 flex items-center gap-2 text-sm font-medium text-slate-100">
            <BellRing className="h-4 w-4 text-cyan-300" />
            Notification channels
          </div>
          <div className="grid grid-cols-3 gap-2 text-xs">
            <button
              type="button"
              onClick={() => toggleChannel('in-app')}
              className={channels['in-app'] ? 'rounded-lg border border-cyan-300/35 bg-cyan-400/15 px-2 py-1.5 text-cyan-100' : 'rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1.5 text-slate-300'}
            >
              In-app
            </button>
            <button
              type="button"
              onClick={() => toggleChannel('push')}
              className={channels.push ? 'rounded-lg border border-cyan-300/35 bg-cyan-400/15 px-2 py-1.5 text-cyan-100' : 'rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1.5 text-slate-300'}
            >
              Push
            </button>
            <button
              type="button"
              onClick={() => toggleChannel('email')}
              className={channels.email ? 'rounded-lg border border-cyan-300/35 bg-cyan-400/15 px-2 py-1.5 text-cyan-100' : 'rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1.5 text-slate-300'}
            >
              Email
            </button>
          </div>

          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <label className="text-xs text-slate-300">
              Alert before
              <select
                value={minutesBefore}
                onChange={(event) => setMinutesBefore(Number(event.target.value))}
                className="mt-1 w-full rounded-lg border border-white/10 bg-[#151a25] px-2 py-1.5 text-xs text-slate-200 outline-none"
              >
                <option value={5}>5 minutes</option>
                <option value={10}>10 minutes</option>
                <option value={15}>15 minutes</option>
                <option value={30}>30 minutes</option>
                <option value={60}>1 hour</option>
                <option value={180}>3 hours</option>
                <option value={1440}>1 day</option>
              </select>
            </label>

            <label className="flex items-center gap-2 self-end rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-2 text-xs text-slate-200">
              <input
                type="checkbox"
                checked={smartSchedule}
                onChange={(event) => setSmartSchedule(event.target.checked)}
                className="h-3.5 w-3.5 accent-cyan-400"
              />
              <Sparkles className="h-3.5 w-3.5 text-cyan-300" />
              Smart AI reschedule
            </label>
          </div>
        </div>
      </div>

      <button
        type="submit"
        className="mt-4 inline-flex items-center justify-center rounded-xl border border-cyan-300/35 bg-gradient-to-r from-cyan-400/25 to-blue-400/20 px-4 py-2 text-sm font-semibold text-cyan-100 transition hover:brightness-110"
      >
        Add Reminder
      </button>
    </form>
  );
}