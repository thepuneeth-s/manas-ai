'use client';

import {
  BellRing,
  Bot,
  BrainCircuit,
  CheckCircle2,
  ClipboardList,
  Sparkles,
  Timer,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ReminderForm } from '@/components/reminders/ReminderForm';
import { ReminderCard } from '@/components/reminders/ReminderCard';
import { ChatSidebar } from '@/components/layout/ChatSidebar';
import { useConnectors } from '@/hooks/useConnectors';
import { useIncognitoMode } from '@/hooks/useIncognitoMode';
import type { ReminderDraft, ReminderPriority } from '@/hooks/useReminders';
import { useReminders } from '@/hooks/useReminders';
import { MANAS_LOCAL_DATA_UPDATED_EVENT } from '@/lib/localDataEvents';
import { useUserStore } from '@/store/userStore';

type ReminderSuggestion = {
  id: string;
  title: string;
  description: string;
  dueAt: string;
  priority: ReminderPriority;
  tags: string[];
};

function scheduleFromNow(hoursAhead: number) {
  return new Date(Date.now() + hoursAhead * 60 * 60 * 1000).toISOString();
}

function prettyDateTime(value: string) {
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

function inferPriority(topic: string): ReminderPriority {
  const normalized = topic.toLowerCase();
  if (/(deadline|exam|payment|submission|urgent|important)/.test(normalized)) {
    return 'high';
  }

  if (/(meeting|follow up|review|practice|plan)/.test(normalized)) {
    return 'medium';
  }

  return 'low';
}

function inferHoursAhead(topic: string, index: number) {
  const normalized = topic.toLowerCase();

  if (/(today|tonight|asap|urgent|important)/.test(normalized)) {
    return Math.max(1, 2 + index);
  }

  if (/(tomorrow|next day)/.test(normalized)) {
    return 18 + index * 2;
  }

  if (/(weekly|week)/.test(normalized)) {
    return 24 * 7 + index * 3;
  }

  return 6 + index * 6;
}

function collectHistoryContext(userId: string | null, existingConversationSnippets: string[]) {
  if (typeof window === 'undefined') {
    return [] as string[];
  }

  const profileKey = `manas:profile:${userId ?? 'guest'}`;
  const recentsKey = `manas:recents:${userId ?? 'guest'}`;
  const fallbackRecentsKey = 'manas:recents:guest';

  const chunks: string[] = [];

  const addChunk = (value: unknown) => {
    if (typeof value === 'string' && value.trim().length > 0) {
      chunks.push(value.trim());
    }
  };

  try {
    const recentsRaw = window.localStorage.getItem(recentsKey) ?? window.localStorage.getItem(fallbackRecentsKey);
    if (recentsRaw) {
      const recentsParsed = JSON.parse(recentsRaw) as unknown;
      if (Array.isArray(recentsParsed)) {
        recentsParsed.slice(0, 12).forEach((item) => {
          if (typeof item === 'string') {
            addChunk(item);
            return;
          }

          if (item && typeof item === 'object') {
            addChunk((item as { title?: unknown }).title);
          }
        });
      }
    }
  } catch {
    // Ignore malformed recents data and continue with other history sources.
  }

  try {
    const profileRaw = window.localStorage.getItem(profileKey);
    if (profileRaw) {
      const profileParsed = JSON.parse(profileRaw) as Record<string, unknown>;
      addChunk(profileParsed?.name);
      addChunk(profileParsed?.plan);
    }
  } catch {
    // Ignore malformed profile data and continue with other history sources.
  }

  existingConversationSnippets.forEach(addChunk);

  const unique = Array.from(new Set(chunks));
  return unique.slice(0, 18);
}

function buildAiSuggestions(sourceText: string): ReminderSuggestion[] {
  const topics = sourceText
    .split(/\n|,|\.|;|\|/)
    .map((item) => item.trim())
    .filter((item) => item.length > 2)
    .slice(0, 6);

  const finalTopics = topics;

  return finalTopics.slice(0, 4).map((topic, index) => {
    const priority = inferPriority(topic);
    const hoursAhead = inferHoursAhead(topic, index);

    return {
      id: `ai-${index}-${topic.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      title: `Reminder: ${topic}`,
      description: `AI Scheduler created this from your chat topic: ${topic}`,
      dueAt: scheduleFromNow(hoursAhead),
      priority,
      tags: topic
        .toLowerCase()
        .split(/\s+/)
        .filter((word) => word.length > 3)
        .slice(0, 3),
    };
  });
}

export default function RemindersPage() {
  const userId = useUserStore((state) => state.userId);
  const { isIncognito } = useIncognitoMode();
  const { connectors, setConnector, pushStatus, pushError, requestPushRegistration } = useConnectors();
  const {
    reminders,
    alerts,
    stats,
    hydrated,
    addReminder,
    deleteReminder,
    toggleReminderStatus,
    snoozeReminder,
    clearAlert,
  } = useReminders();

  const [chatInput, setChatInput] = useState('');
  const [aiSuggestions, setAiSuggestions] = useState<ReminderSuggestion[]>([]);
  const [autoHistoryChunks, setAutoHistoryChunks] = useState<string[]>([]);
  const hasInitializedFromHistoryRef = useRef(false);
  const lastAutoFilledInputRef = useRef('');
  const chatInputRef = useRef('');
  const isPushEnabled = connectors.notifications;
  const isPushConnected = pushStatus === 'connected';
  const shouldDisablePushButton = isIncognito;
  const pushButtonLabel = isPushConnected
    ? 'Alerts Enabled'
    : pushStatus === 'blocked' || pushStatus === 'error'
      ? 'Retry Alerts'
      : isPushEnabled
        ? 'Enabling Alerts...'
        : 'Enable Browser Alerts';
  const pushStatusLabel = isIncognito
    ? 'Disable incognito mode to enable alerts.'
    : pushStatus === 'connected'
      ? 'Realtime alerts are active on this device.'
      : pushStatus === 'blocked'
        ? 'Browser blocked notifications. Enable them in browser settings.'
        : pushStatus === 'unavailable'
          ? 'Push notifications are not supported in this browser.'
          : pushStatus === 'error'
            ? (pushError || 'Unable to enable push alerts right now.')
            : isPushEnabled
              ? 'Requesting notification permission...'
              : '';

  useEffect(() => {
    chatInputRef.current = chatInput;
  }, [chatInput]);

  const reminderConversationHistory = useMemo(() => {
    return reminders
      .map((item) => item.conversationSnippet)
      .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
      .slice(0, 20);
  }, [reminders]);

  const loadHistoryContext = useCallback(() => {
    if (isIncognito) {
      setAutoHistoryChunks([]);
      return [];
    }

    const historyChunks = collectHistoryContext(userId, reminderConversationHistory);
    setAutoHistoryChunks(historyChunks);

    return historyChunks;
  }, [isIncognito, reminderConversationHistory, userId]);

  useEffect(() => {
    if (!hydrated) {
      return;
    }

    if (isIncognito) {
      setAutoHistoryChunks([]);
      setAiSuggestions([]);
      if (chatInputRef.current === lastAutoFilledInputRef.current) {
        setChatInput('');
        lastAutoFilledInputRef.current = '';
      }
      return;
    }

    const historyChunks = loadHistoryContext();

    if (!hasInitializedFromHistoryRef.current && historyChunks.length > 0) {
      const combined = historyChunks.join(', ');
      setChatInput(combined);
      setAiSuggestions(buildAiSuggestions(combined));
      lastAutoFilledInputRef.current = combined;
      hasInitializedFromHistoryRef.current = true;
    }

    const refreshHistoryRealtime = () => {
      const latestChunks = loadHistoryContext();

      // Auto-refresh scheduler text/suggestions only when user is still on auto-filled input.
      const joined = latestChunks.join(', ');
      if (chatInputRef.current.trim().length === 0 || chatInputRef.current === lastAutoFilledInputRef.current) {
        setChatInput(joined);
        setAiSuggestions(joined ? buildAiSuggestions(joined) : []);
        lastAutoFilledInputRef.current = joined;
      }
    };

    const storageListener = (event: StorageEvent) => {
      if (event.key && !event.key.startsWith('manas:')) {
        return;
      }

      refreshHistoryRealtime();
    };

    const localDataUpdatedListener = (event: Event) => {
      const customEvent = event as CustomEvent<{ key?: string }>;
      const key = customEvent.detail?.key;
      if (key && !key.startsWith('manas:')) {
        return;
      }

      refreshHistoryRealtime();
    };

    const visibilityListener = () => {
      if (!document.hidden) {
        refreshHistoryRealtime();
      }
    };

    const focusListener = () => {
      refreshHistoryRealtime();
    };

    window.addEventListener('storage', storageListener);
    window.addEventListener(MANAS_LOCAL_DATA_UPDATED_EVENT, localDataUpdatedListener as EventListener);
    window.addEventListener('focus', focusListener);
    document.addEventListener('visibilitychange', visibilityListener);

    const interval = window.setInterval(refreshHistoryRealtime, 20_000);

    return () => {
      window.removeEventListener('storage', storageListener);
      window.removeEventListener(MANAS_LOCAL_DATA_UPDATED_EVENT, localDataUpdatedListener as EventListener);
      window.removeEventListener('focus', focusListener);
      document.removeEventListener('visibilitychange', visibilityListener);
      window.clearInterval(interval);
    };
  }, [hydrated, isIncognito, loadHistoryContext]);

  const handleCreateReminder = (draft: ReminderDraft) => {
    addReminder(draft);
  };

  const handleGenerateSuggestions = () => {
    setAiSuggestions(buildAiSuggestions(chatInput));
  };

  const handleGenerateFromHistory = () => {
    const latestHistory = loadHistoryContext();
    const combined = latestHistory.join(', ');
    if (!combined) {
      return;
    }

    setChatInput(combined);
    setAiSuggestions(buildAiSuggestions(combined));
    lastAutoFilledInputRef.current = combined;
  };

  const handleCreateFromSuggestion = (suggestion: ReminderSuggestion) => {
    addReminder({
      title: suggestion.title,
      description: suggestion.description,
      dueAt: suggestion.dueAt,
      priority: suggestion.priority,
      repeat: 'none',
      source: 'ai-scheduled',
      topicTags: suggestion.tags,
      notificationChannels: ['in-app', 'push'],
      minutesBefore: 15,
      smartSchedule: true,
      conversationSnippet: chatInput,
    });
  };

  return (
    <div className="min-h-screen overflow-hidden bg-[#060607] text-white">
      <div className="mx-auto flex min-h-screen w-full max-w-[1440px]">
        <ChatSidebar activeSection="reminders" />

        <main className="flex flex-1 px-4 pb-6 pt-20 sm:px-8 sm:py-6 lg:px-12">
          <section className="mx-auto flex w-full max-w-6xl flex-col gap-6">
            <header className="relative overflow-hidden rounded-3xl border border-cyan-300/20 bg-[radial-gradient(circle_at_86%_15%,rgba(34,211,238,0.2),transparent_42%),radial-gradient(circle_at_14%_86%,rgba(59,130,246,0.18),transparent_46%),linear-gradient(180deg,rgba(17,20,28,0.96),rgba(11,13,18,0.98))] p-6 shadow-[0_24px_80px_rgba(2,6,23,0.42)] sm:p-7">
              <div className="relative z-10 flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.25em] text-cyan-200/85">Reminder Center</p>
                  <h1 className="mt-2 text-3xl font-semibold leading-tight text-white sm:text-4xl">Schedule Alerts & Notifications</h1>
                  <p className="mt-2 max-w-2xl text-sm text-slate-300/90 sm:text-base">
                    Add manual reminders, configure user alerts, and let AI Scheduler auto-create reminders from important chat topics.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={shouldDisablePushButton}
                  onClick={() => {
                    if (shouldDisablePushButton) {
                      return;
                    }
                    setConnector('notifications', true);
                    void requestPushRegistration(true);
                  }}
                  className="inline-flex items-center gap-2 rounded-full border border-cyan-300/30 bg-cyan-400/10 px-3 py-1.5 text-xs font-semibold text-cyan-100 transition hover:bg-cyan-400/20 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <BellRing className="h-4 w-4" />
                  {pushButtonLabel}
                </button>
              </div>
              {pushStatusLabel ? (
                <p className="mt-2 text-xs text-cyan-100/80">{pushStatusLabel}</p>
              ) : null}
            </header>

            {isIncognito ? (
              <div className="rounded-2xl border border-amber-300/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">
                Incognito mode is active. Reminder persistence and live alerts are paused until incognito is turned off.
              </div>
            ) : null}

            {alerts.length ? (
              <div className="rounded-2xl border border-cyan-300/30 bg-cyan-400/10 p-3 sm:p-4">
                <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-cyan-100">
                  <BellRing className="h-4 w-4" />
                  Live Alerts
                </div>
                <div className="space-y-2">
                  {alerts.map((alert) => (
                    <div key={alert.id} className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-cyan-300/20 bg-[#132032] px-3 py-2 text-sm">
                      <div>
                        <p className="font-medium text-cyan-100">{alert.title}</p>
                        <p className="text-xs text-cyan-100/80">{alert.message}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => clearAlert(alert.id)}
                        className="rounded-lg border border-cyan-300/35 bg-cyan-400/10 px-2 py-1 text-xs text-cyan-100"
                      >
                        Dismiss
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="grid gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
              <div className="space-y-6">
                <ReminderForm onCreate={handleCreateReminder} />

                <article className="rounded-3xl border border-white/10 bg-[#0e1118]/95 p-5 shadow-[0_12px_35px_rgba(2,8,24,0.45)] sm:p-6">
                  <div className="mb-4 flex items-center gap-2">
                    <Bot className="h-5 w-5 text-cyan-300" />
                    <h2 className="text-lg font-semibold text-white">AI Scheduler</h2>
                  </div>

                  <p className="mb-3 text-sm text-slate-300/90">
                    AI automatically reads chat history context (recent chats, conversation snippets, key events) and proposes reminders. You can also paste extra topics manually.
                  </p>

                  <div className="mb-3 rounded-xl border border-cyan-300/25 bg-cyan-400/8 p-3">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold uppercase tracking-[0.12em] text-cyan-100">Detected from chat history</p>
                      <button
                        type="button"
                        onClick={handleGenerateFromHistory}
                        disabled={!autoHistoryChunks.length}
                        className="rounded-lg border border-cyan-300/35 bg-cyan-400/10 px-2.5 py-1 text-xs font-medium text-cyan-100 transition hover:bg-cyan-400/18 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        Refresh from History
                      </button>
                    </div>

                    {autoHistoryChunks.length ? (
                      <div className="flex flex-wrap gap-1.5">
                        {autoHistoryChunks.slice(0, 8).map((chunk) => (
                          <span key={chunk} className="rounded-full border border-cyan-300/25 bg-[#15253a] px-2 py-0.5 text-[11px] text-cyan-100/90">
                            {chunk}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-300/85">No chat history context detected yet. Start a few chats and AI reminders will appear here automatically.</p>
                    )}
                  </div>

                  <textarea
                    value={chatInput}
                    onChange={(event) => setChatInput(event.target.value)}
                    placeholder="Example: project deadline on Friday, follow-up with mentor, medicine routine, budget review..."
                    className="min-h-[95px] w-full rounded-xl border border-white/10 bg-[#151a25] px-3 py-2.5 text-sm text-white placeholder:text-slate-500 outline-none transition focus:border-cyan-300/35"
                  />

                  <button
                    type="button"
                    onClick={handleGenerateSuggestions}
                    className="mt-3 inline-flex items-center gap-2 rounded-xl border border-cyan-300/35 bg-gradient-to-r from-cyan-400/25 to-blue-400/20 px-4 py-2 text-sm font-semibold text-cyan-100 transition hover:brightness-110"
                  >
                    <Sparkles className="h-4 w-4" />
                    Generate AI Reminder Suggestions
                  </button>

                  <div className="mt-4 space-y-2.5">
                    {aiSuggestions.length ? (
                      aiSuggestions.map((suggestion) => (
                        <div key={suggestion.id} className="rounded-2xl border border-white/10 bg-[#141b28] p-3">
                          <div className="mb-1.5 flex items-center justify-between gap-2">
                            <p className="text-sm font-semibold text-white">{suggestion.title}</p>
                            <span className="rounded-full border border-cyan-300/35 px-2 py-0.5 text-[11px] font-semibold text-cyan-100">{suggestion.priority}</span>
                          </div>
                          <p className="text-xs text-slate-300">{suggestion.description}</p>
                          <p className="mt-1 text-xs text-slate-400">Suggested time: {prettyDateTime(suggestion.dueAt)}</p>

                          <button
                            type="button"
                            onClick={() => handleCreateFromSuggestion(suggestion)}
                            className="mt-2 rounded-lg border border-cyan-300/35 bg-cyan-400/12 px-2.5 py-1 text-xs font-medium text-cyan-100"
                          >
                            Add This Reminder
                          </button>
                        </div>
                      ))
                    ) : (
                      <div className="rounded-xl border border-white/10 bg-[#141b28] px-3 py-3 text-sm text-slate-300">
                        No AI suggestions yet. Add topic text and generate.
                      </div>
                    )}
                  </div>
                </article>
              </div>

              <div className="space-y-6">
                <article className="rounded-3xl border border-white/10 bg-[#0e1118]/95 p-5 shadow-[0_12px_35px_rgba(2,8,24,0.45)]">
                  <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-white sm:text-lg">
                    <ClipboardList className="h-5 w-5 text-cyan-300" />
                    Reminder Overview
                  </h2>
                  <div className="grid grid-cols-2 gap-2 text-sm">
                    <div className="rounded-xl border border-white/10 bg-[#141b28] px-3 py-2.5">
                      <p className="text-xs text-slate-400">Total</p>
                      <p className="text-lg font-semibold text-white">{stats.total}</p>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-[#141b28] px-3 py-2.5">
                      <p className="text-xs text-slate-400">Scheduled</p>
                      <p className="text-lg font-semibold text-cyan-100">{stats.scheduled}</p>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-[#141b28] px-3 py-2.5">
                      <p className="text-xs text-slate-400">Today</p>
                      <p className="text-lg font-semibold text-blue-100">{stats.today}</p>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-[#141b28] px-3 py-2.5">
                      <p className="text-xs text-slate-400">Completed</p>
                      <p className="text-lg font-semibold text-emerald-100">{stats.completed}</p>
                    </div>
                  </div>
                </article>

                <article className="rounded-3xl border border-white/10 bg-[#0e1118]/95 p-5 shadow-[0_12px_35px_rgba(2,8,24,0.45)]">
                  <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-white sm:text-lg">
                    <BrainCircuit className="h-5 w-5 text-cyan-300" />
                    Reminder Queue
                  </h2>

                  {!hydrated ? (
                    <p className="text-sm text-slate-300">Loading reminders...</p>
                  ) : reminders.length === 0 ? (
                    <p className="text-sm text-slate-300">No reminders added yet. Create your first reminder from the form.</p>
                  ) : (
                    <div className="space-y-3">
                      {reminders.map((reminder) => (
                        <ReminderCard
                          key={reminder.id}
                          reminder={reminder}
                          onToggleStatus={toggleReminderStatus}
                          onDelete={deleteReminder}
                          onSnooze={snoozeReminder}
                        />
                      ))}
                    </div>
                  )}
                </article>

                <article className="rounded-3xl border border-cyan-300/20 bg-gradient-to-br from-cyan-400/12 to-blue-500/10 p-5 shadow-[0_12px_35px_rgba(2,8,24,0.45)]">
                  <h2 className="mb-2 flex items-center gap-2 text-base font-semibold text-white sm:text-lg">
                    <Timer className="h-5 w-5 text-cyan-300" />
                    Automation Notes
                  </h2>
                  <ul className="space-y-1.5 text-sm text-slate-200/90">
                    <li className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 text-cyan-300" /> User can schedule reminders with exact date/time.</li>
                    <li className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 text-cyan-300" /> Alerts can trigger as in-app and browser push notifications.</li>
                    <li className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 text-cyan-300" /> AI Scheduler converts chat topics into actionable reminders.</li>
                  </ul>
                </article>
              </div>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
