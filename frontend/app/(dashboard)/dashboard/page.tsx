'use client';

import {
  BellRing,
  BrainCircuit,
  CalendarClock,
  ChevronRight,
  Cloud,
  HardDrive,
  History,
  MessageSquareText,
  Sparkles,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo } from 'react';
import { useIncognitoMode } from '@/hooks/useIncognitoMode';
import { useMemory } from '@/hooks/useMemory';
import { useProjects } from '@/hooks/useProjects';
import { useReminders } from '@/hooks/useReminders';
import { ChatSidebar } from '@/components/layout/ChatSidebar';

function compactText(value: string, maxLength: number) {
  const compact = value.replace(/\s+/g, ' ').trim();
  if (!compact) {
    return '';
  }

  if (compact.length <= maxLength) {
    return compact;
  }

  return `${compact.slice(0, maxLength).trimEnd()}...`;
}

function isSameDay(left: Date, right: Date) {
  return (
    left.getFullYear() === right.getFullYear()
    && left.getMonth() === right.getMonth()
    && left.getDate() === right.getDate()
  );
}

function formatReminderSubtitle(value: string) {
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) {
    return 'Invalid due date';
  }

  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(parsed);
}

export default function DashboardPage() {
  const { isIncognito } = useIncognitoMode();
  const { reminders, stats, hydrated, nowMs } = useReminders();
  const {
    memories,
    rememberedFacts,
    memoryTimeline,
    storageStats,
    insightsThisWeek,
    isLoading: isMemoryLoading,
    error: memoryError,
  } = useMemory();
  const { projects } = useProjects();

  const scheduledReminders = useMemo(() => {
    return reminders
      .filter((reminder) => reminder.status === 'scheduled')
      .sort((left, right) => new Date(left.dueAt).getTime() - new Date(right.dueAt).getTime());
  }, [reminders]);

  const todayReminders = useMemo(() => {
    const now = new Date(nowMs);

    return scheduledReminders
      .filter((reminder) => {
        const dueAt = new Date(reminder.dueAt);
        return Number.isFinite(dueAt.getTime()) && isSameDay(dueAt, now);
      })
      .slice(0, 4)
      .map((reminder) => ({
        id: reminder.id,
        title: reminder.title,
        subtitle: formatReminderSubtitle(reminder.dueAt),
        tag: 'Today',
      }));
  }, [nowMs, scheduledReminders]);

  const upcomingReminders = useMemo(() => {
    const now = new Date(nowMs);

    return scheduledReminders
      .filter((reminder) => {
        const dueAt = new Date(reminder.dueAt);
        return Number.isFinite(dueAt.getTime()) && dueAt.getTime() > now.getTime() && !isSameDay(dueAt, now);
      })
      .slice(0, 4)
      .map((reminder) => ({
        id: reminder.id,
        title: reminder.title,
        subtitle: formatReminderSubtitle(reminder.dueAt),
        tag: 'Upcoming',
      }));
  }, [nowMs, scheduledReminders]);

  const conversationHighlights = useMemo(() => {
    const fromMemories = memories
      .filter((memory) => memory.kind === 'chat')
      .slice(0, 6)
      .map((memory) => ({
        id: `memory-highlight-${memory.id}`,
        title: memory.title,
        subtitle: memory.summary,
      }));

    if (fromMemories.length > 0) {
      return fromMemories.slice(0, 3);
    }

    const fromProjects = projects
      .flatMap((project) => project.conversations.map((conversation) => ({ project, conversation })))
      .slice(0, 8)
      .map(({ project, conversation }) => ({
        id: `project-highlight-${project.id}-${conversation.id}`,
        title: `${project.name}: ${conversation.title}`,
        subtitle: compactText(conversation.lastMessage || conversation.messages.at(-1)?.content || 'Project conversation activity recorded.', 140),
      }));

    const merged = [...fromMemories, ...fromProjects];
    const deduped = merged.filter((item, index) => merged.findIndex((candidate) => candidate.title === item.title) === index);
    return deduped.slice(0, 3);
  }, [memories, projects]);

  const aiRemembered = useMemo(() => {
    return rememberedFacts.length > 0
      ? rememberedFacts
      : ['Start conversations and reminders to build personalized AI memory insights.'];
  }, [rememberedFacts]);

  const memoryHistory = useMemo(() => {
    return memoryTimeline.length > 0
      ? memoryTimeline.slice(0, 4).map((item) => ({ id: item.id, event: item.title, time: item.time }))
      : [{ id: 'memory-empty', event: 'No memory history yet. Start chatting to build your history timeline.', time: 'just now' }];
  }, [memoryTimeline]);

  const assistSummary = useMemo(() => {
    return `${insightsThisWeek} new memory insights this week, ${stats.today} reminders due today, ${stats.scheduled} scheduled reminders active, and ${conversationHighlights.length} conversation highlights tracked.`;
  }, [conversationHighlights.length, insightsThisWeek, stats.scheduled, stats.today]);

  const syncBadgeLabel = memoryError
    ? 'Memory Sync Limited'
    : isMemoryLoading
      ? 'Syncing Memory'
      : 'Memory Sync Active';

  return (
    <div className="min-h-screen overflow-hidden bg-[#060607] text-white">
      <div className="mx-auto flex min-h-screen w-full max-w-[1440px]">
        <ChatSidebar activeSection="dashboard" />

        <main className="flex flex-1 px-4 pb-6 pt-20 sm:px-8 sm:py-6 lg:px-12">
          <section className="mx-auto flex w-full max-w-6xl flex-col gap-6">
            <header className="relative overflow-hidden rounded-3xl border border-cyan-300/20 bg-[radial-gradient(circle_at_85%_15%,rgba(34,211,238,0.22),transparent_42%),radial-gradient(circle_at_20%_88%,rgba(59,130,246,0.18),transparent_48%),linear-gradient(180deg,rgba(18,20,28,0.94),rgba(12,13,18,0.96))] p-6 shadow-[0_24px_80px_rgba(2,6,23,0.42)] sm:p-7">
              <div className="relative z-10 flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.25em] text-cyan-200/85">Manas Memory Intelligence</p>
                  <h1 className="mt-2 text-3xl font-semibold leading-tight text-white sm:text-4xl">Dashboard</h1>
                  <p className="mt-2 max-w-2xl text-sm text-slate-300/90 sm:text-base">
                    Track your reminders, memory history, conversation highlights, and what AI remembers about you in one place.
                  </p>
                </div>
                <div className="inline-flex items-center gap-2 rounded-full border border-cyan-300/30 bg-cyan-400/10 px-3 py-1.5 text-xs font-semibold text-cyan-100">
                  <Sparkles className="h-4 w-4" />
                  {syncBadgeLabel}
                </div>
              </div>
            </header>

            {isIncognito ? (
              <div className="rounded-2xl border border-amber-300/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">
                Incognito mode is active. Dashboard realtime sync that writes persistent history is paused.
              </div>
            ) : null}

            <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
              <div className="space-y-6">
                <article className="rounded-3xl border border-white/10 bg-[#0e1118]/95 p-5 shadow-[0_12px_35px_rgba(2,8,24,0.45)] sm:p-6">
                  <div className="mb-4 flex items-center justify-between">
                    <h2 className="flex items-center gap-2 text-lg font-semibold text-white sm:text-xl">
                      <CalendarClock className="h-5 w-5 text-cyan-300" />
                      Reminders: Today & Upcoming
                    </h2>
                    <Link
                      href="/reminders"
                      className="rounded-lg border border-cyan-300/30 bg-cyan-300/10 px-3 py-1 text-xs font-medium text-cyan-100 transition hover:bg-cyan-300/20"
                    >
                      Add Reminder
                    </Link>
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
                      <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-cyan-200/75">Today</p>
                      {!hydrated ? (
                        <p className="rounded-xl border border-white/10 bg-[#151925] px-3 py-2.5 text-xs text-slate-300">
                          Loading realtime reminders...
                        </p>
                      ) : todayReminders.length === 0 ? (
                        <p className="rounded-xl border border-white/10 bg-[#151925] px-3 py-2.5 text-xs text-slate-300">
                          No reminders due today.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {todayReminders.map((reminder) => (
                            <button
                              key={reminder.id}
                              type="button"
                              className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-[#151925] px-3 py-2.5 text-left transition hover:border-cyan-300/30 hover:bg-[#181d2b]"
                            >
                              <div className="min-w-0 pr-3">
                                <p className="truncate text-sm font-medium text-white">{reminder.title}</p>
                                <p className="truncate text-xs text-slate-400">{reminder.subtitle}</p>
                              </div>
                              <span className="rounded-full border border-cyan-300/35 px-2 py-0.5 text-[11px] font-semibold text-cyan-200">{reminder.tag}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
                      <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-blue-200/75">Upcoming</p>
                      {!hydrated ? (
                        <p className="rounded-xl border border-white/10 bg-[#151925] px-3 py-2.5 text-xs text-slate-300">
                          Loading realtime reminders...
                        </p>
                      ) : upcomingReminders.length === 0 ? (
                        <p className="rounded-xl border border-white/10 bg-[#151925] px-3 py-2.5 text-xs text-slate-300">
                          No upcoming reminders scheduled yet.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {upcomingReminders.map((reminder) => (
                            <button
                              key={reminder.id}
                              type="button"
                              className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-[#151925] px-3 py-2.5 text-left transition hover:border-blue-300/30 hover:bg-[#181d2b]"
                            >
                              <div className="min-w-0 pr-3">
                                <p className="truncate text-sm font-medium text-white">{reminder.title}</p>
                                <p className="truncate text-xs text-slate-400">{reminder.subtitle}</p>
                              </div>
                              <span className="rounded-full border border-blue-300/35 px-2 py-0.5 text-[11px] font-semibold text-blue-200">{reminder.tag}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </article>

                <article className="rounded-3xl border border-white/10 bg-[#0e1118]/95 p-5 shadow-[0_12px_35px_rgba(2,8,24,0.45)] sm:p-6">
                  <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-white sm:text-xl">
                    <MessageSquareText className="h-5 w-5 text-cyan-300" />
                    Important Conversation Highlights
                  </h2>
                  {conversationHighlights.length === 0 ? (
                    <p className="rounded-xl border border-white/10 bg-[#141a27] px-3.5 py-3 text-sm text-slate-300">
                      Conversation highlights will appear after your chats and projects become active.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {conversationHighlights.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className="flex w-full items-start justify-between rounded-2xl border border-white/10 bg-[#141a27] px-3.5 py-3 text-left transition hover:border-cyan-300/30 hover:bg-[#172031]"
                        >
                          <div className="min-w-0 pr-3">
                            <p className="truncate text-sm font-semibold text-white">{item.title}</p>
                            <p className="mt-1 text-xs text-slate-300/85">{item.subtitle}</p>
                          </div>
                          <ChevronRight className="mt-0.5 h-4 w-4 flex-shrink-0 text-slate-400" />
                        </button>
                      ))}
                    </div>
                  )}
                </article>

                <article className="rounded-3xl border border-white/10 bg-[#0e1118]/95 p-5 shadow-[0_12px_35px_rgba(2,8,24,0.45)] sm:p-6">
                  <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-white sm:text-xl">
                    <History className="h-5 w-5 text-cyan-300" />
                    Memory History
                  </h2>
                  <div className="space-y-3">
                    {memoryHistory.map((item) => (
                      <div key={item.id} className="flex items-start justify-between rounded-xl border border-white/10 bg-[#141a26] px-3.5 py-3">
                        <p className="pr-3 text-sm text-slate-200">{item.event}</p>
                        <span className="whitespace-nowrap text-xs font-medium text-slate-400">{item.time}</span>
                      </div>
                    ))}
                  </div>
                </article>
              </div>

              <div className="space-y-6">
                <article className="rounded-3xl border border-white/10 bg-[#0e1118]/95 p-5 shadow-[0_12px_35px_rgba(2,8,24,0.45)]">
                  <h2 className="mb-4 flex items-center gap-2 text-base font-semibold text-white sm:text-lg">
                    <HardDrive className="h-5 w-5 text-cyan-300" />
                    Local & Cloud Storage
                  </h2>

                  <div className="space-y-3">
                    <div className="rounded-xl border border-white/10 bg-[#141b28] p-3">
                      <div className="mb-2 flex items-center justify-between text-sm text-slate-200">
                        <span className="inline-flex items-center gap-2"><HardDrive className="h-4 w-4 text-cyan-300" /> Local Memory</span>
                        <span>{storageStats.localPercent}%</span>
                      </div>
                      <div className="h-2 rounded-full bg-white/10">
                        <div className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-blue-400" style={{ width: `${storageStats.localPercent}%` }} />
                      </div>
                    </div>

                    <div className="rounded-xl border border-white/10 bg-[#141b28] p-3">
                      <div className="mb-2 flex items-center justify-between text-sm text-slate-200">
                        <span className="inline-flex items-center gap-2"><Cloud className="h-4 w-4 text-blue-300" /> Cloud Memory</span>
                        <span>{storageStats.cloudPercent}%</span>
                      </div>
                      <div className="h-2 rounded-full bg-white/10">
                        <div className="h-full rounded-full bg-gradient-to-r from-blue-400 to-indigo-400" style={{ width: `${storageStats.cloudPercent}%` }} />
                      </div>
                    </div>
                  </div>
                </article>

                <article className="rounded-3xl border border-white/10 bg-[#0e1118]/95 p-5 shadow-[0_12px_35px_rgba(2,8,24,0.45)]">
                  <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-white sm:text-lg">
                    <BrainCircuit className="h-5 w-5 text-cyan-300" />
                    What AI Remembers
                  </h2>
                  <ul className="space-y-2">
                    {aiRemembered.map((fact) => (
                      <li key={fact} className="rounded-xl border border-white/10 bg-[#141b28] px-3 py-2.5 text-sm text-slate-200">
                        {fact}
                      </li>
                    ))}
                  </ul>
                </article>

                <article className="rounded-3xl border border-cyan-300/20 bg-gradient-to-br from-cyan-400/12 to-blue-500/10 p-5 shadow-[0_12px_35px_rgba(2,8,24,0.45)]">
                  <h2 className="mb-2 flex items-center gap-2 text-base font-semibold text-white sm:text-lg">
                    <BellRing className="h-5 w-5 text-cyan-300" />
                    AI Assist Summary
                  </h2>
                  <p className="text-sm text-slate-200/90">
                    {assistSummary}
                  </p>
                  {memoryError ? <p className="mt-2 text-xs text-amber-100/90">Memory sync note: {memoryError}</p> : null}
                </article>
              </div>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
