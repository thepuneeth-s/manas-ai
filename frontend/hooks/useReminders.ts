'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MANAS_LOCAL_DATA_UPDATED_EVENT, notifyLocalDataUpdated } from '@/lib/localDataEvents';
import { loadStoredConversations } from '@/lib/chatHistory';
import { loadConnectorState } from '@/lib/connectors';
import { syncRemindersSnapshot } from '@/lib/remindersSync';
import { useIncognitoMode } from '@/hooks/useIncognitoMode';
import { useUserStore } from '@/store/userStore';

const REMINDER_STORAGE_KEY = 'manas:reminders:v1';

export type ReminderPriority = 'low' | 'medium' | 'high';
export type ReminderRepeat = 'none' | 'daily' | 'weekly' | 'monthly';
export type ReminderSource = 'manual' | 'ai-scheduled';
export type ReminderStatus = 'scheduled' | 'completed';
export type ReminderChannel = 'in-app' | 'push' | 'email';

export type Reminder = {
  id: string;
  title: string;
  description: string;
  dueAt: string;
  priority: ReminderPriority;
  repeat: ReminderRepeat;
  status: ReminderStatus;
  source: ReminderSource;
  topicTags: string[];
  notificationChannels: ReminderChannel[];
  minutesBefore: number;
  smartSchedule: boolean;
  conversationSnippet?: string;
  createdAt: string;
};

export type ReminderDraft = {
  title: string;
  description?: string;
  dueAt: string;
  priority: ReminderPriority;
  repeat: ReminderRepeat;
  source?: ReminderSource;
  topicTags?: string[];
  notificationChannels: ReminderChannel[];
  minutesBefore: number;
  smartSchedule?: boolean;
  conversationSnippet?: string;
};

export type ReminderAlert = {
  id: string;
  reminderId: string;
  title: string;
  message: string;
  createdAt: string;
};

const hasWindow = typeof window !== 'undefined';

function isSameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function toMillis(value: string) {
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : null;
}

function isLegacyDemoReminder(reminder: Reminder) {
  const title = reminder.title.toLowerCase();
  const description = reminder.description.toLowerCase();
  const tags = reminder.topicTags.map((tag) => tag.toLowerCase());
  const source = reminder.source.toLowerCase();

  if (reminder.id.startsWith('seed-rm-')) {
    return true;
  }

  if (tags.some((tag) => tag.includes('major-project-c') || tag.includes('demo'))) {
    return true;
  }

  if (source === 'ai-scheduled' && /project submission checklist|ui polish pass|oauth live test|about manas ai|major project|demo/i.test(`${title} ${description}`)) {
    return true;
  }

  if (/demo|dummy|sample|test reminder|live test|workspace routes before final demo/i.test(`${title} ${description}`)) {
    return true;
  }

  return false;
}

function sanitizeReminderList(reminders: Reminder[]) {
  return reminders.filter((reminder) => !isLegacyDemoReminder(reminder));
}

function safeParseReminders(raw: string | null): Reminder[] {
  if (!raw) {
    return [];
  }

  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed
      .filter((item): item is Reminder => {
        return typeof item === 'object' && item !== null && typeof (item as Reminder).id === 'string' && typeof (item as Reminder).title === 'string' && typeof (item as Reminder).dueAt === 'string';
      })
      .map((item) => ({
        ...item,
        description: item.description || '',
        topicTags: Array.isArray(item.topicTags) ? item.topicTags.filter((tag): tag is string => typeof tag === 'string') : [],
        notificationChannels: Array.isArray(item.notificationChannels)
          ? item.notificationChannels.filter((channel): channel is ReminderChannel => channel === 'in-app' || channel === 'push' || channel === 'email')
          : ['in-app'],
        minutesBefore: typeof item.minutesBefore === 'number' ? item.minutesBefore : 15,
      }));
  } catch {
    return [];
  }
}

export function useReminders() {
  const userId = useUserStore((state) => state.userId);
  const { isIncognito, isHydrated: isIncognitoHydrated } = useIncognitoMode();
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [alerts, setAlerts] = useState<ReminderAlert[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const deliveredAlertsRef = useRef<Record<string, boolean>>({});
  const persistedSnapshotRef = useRef('[]');
  const syncedSnapshotRef = useRef('[]');

  useEffect(() => {
    if (!hasWindow) {
      return;
    }

    const updateNow = () => {
      setNowMs(Date.now());
    };

    const onVisibilityChange = () => {
      if (!document.hidden) {
        updateNow();
      }
    };

    updateNow();

    const interval = window.setInterval(updateNow, 60_000);
    window.addEventListener('focus', updateNow);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', updateNow);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  const hasRealtimeConversationContext = useCallback(() => {
    return loadStoredConversations(userId).length > 0;
  }, [userId]);

  useEffect(() => {
    if (!hasWindow) {
      return;
    }

    if (!isIncognitoHydrated) {
      return;
    }

    if (isIncognito) {
      persistedSnapshotRef.current = '[]';
      syncedSnapshotRef.current = '[]';
      setReminders([]);
      setAlerts([]);
      setHydrated(true);
      return;
    }

    const rawStoredReminders = window.localStorage.getItem(REMINDER_STORAGE_KEY);
    const storedReminders = sanitizeReminderList(safeParseReminders(rawStoredReminders));
    if (storedReminders.length > 0 || rawStoredReminders !== null) {
      const serialized = JSON.stringify(storedReminders);
      persistedSnapshotRef.current = serialized;
      if (rawStoredReminders !== serialized) {
        window.localStorage.setItem(REMINDER_STORAGE_KEY, serialized);
        notifyLocalDataUpdated(REMINDER_STORAGE_KEY);
      }
      setReminders(storedReminders);
      setHydrated(true);
      return;
    }

    persistedSnapshotRef.current = '[]';
    syncedSnapshotRef.current = '[]';
    setReminders([]);
    setHydrated(true);
  }, [isIncognito, isIncognitoHydrated]);

  useEffect(() => {
    if (!hydrated || !hasWindow || isIncognito) {
      return;
    }

    const serialized = JSON.stringify(reminders);
    if (serialized === persistedSnapshotRef.current) {
      return;
    }

    persistedSnapshotRef.current = serialized;
    window.localStorage.setItem(REMINDER_STORAGE_KEY, serialized);
    notifyLocalDataUpdated(REMINDER_STORAGE_KEY);
  }, [hydrated, isIncognito, reminders]);

  useEffect(() => {
    if (!hydrated || !hasWindow || isIncognito || !userId) {
      return;
    }

    const serialized = JSON.stringify(reminders);
    if (serialized === syncedSnapshotRef.current) {
      return;
    }

    let cancelled = false;
    const timeout = window.setTimeout(async () => {
      const result = await syncRemindersSnapshot({
        reminders,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
      }).catch(() => null);

      if (cancelled || !result || !result.response.ok) {
        return;
      }

      syncedSnapshotRef.current = serialized;
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [hydrated, isIncognito, reminders, userId]);

  useEffect(() => {
    if (!hydrated || !hasWindow) {
      return;
    }

    if (isIncognito) {
      setReminders([]);
      setAlerts([]);
      return;
    }

    const syncRemindersFromStorage = () => {
      const raw = window.localStorage.getItem(REMINDER_STORAGE_KEY);
      const parsed = sanitizeReminderList(safeParseReminders(raw));
      const serialized = JSON.stringify(parsed);

      if (serialized === persistedSnapshotRef.current) {
        return;
      }

      persistedSnapshotRef.current = serialized;
      setReminders(parsed);
    };

    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key === REMINDER_STORAGE_KEY || event.key === `manas:chat-conversations:${userId ?? 'guest'}`) {
        syncRemindersFromStorage();
      }
    };

    const onLocalDataUpdated = (event: Event) => {
      const customEvent = event as CustomEvent<{ key?: string }>;
      if (
        !customEvent.detail?.key
        || customEvent.detail.key === REMINDER_STORAGE_KEY
        || customEvent.detail.key === `manas:chat-conversations:${userId ?? 'guest'}`
      ) {
        syncRemindersFromStorage();
      }
    };

    const onVisibilityChange = () => {
      if (!document.hidden) {
        syncRemindersFromStorage();
      }
    };

    const onWindowFocus = () => {
      syncRemindersFromStorage();
    };

    window.addEventListener('storage', onStorage);
    window.addEventListener(MANAS_LOCAL_DATA_UPDATED_EVENT, onLocalDataUpdated as EventListener);
    window.addEventListener('focus', onWindowFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(MANAS_LOCAL_DATA_UPDATED_EVENT, onLocalDataUpdated as EventListener);
      window.removeEventListener('focus', onWindowFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [hydrated, isIncognito, userId]);

  const addReminder = useCallback((draft: ReminderDraft) => {
    const reminder: Reminder = {
      id: `rm-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      title: draft.title.trim(),
      description: draft.description?.trim() || '',
      dueAt: draft.dueAt,
      priority: draft.priority,
      repeat: draft.repeat,
      status: 'scheduled',
      source: draft.source || 'manual',
      topicTags: draft.topicTags || [],
      notificationChannels: draft.notificationChannels,
      minutesBefore: draft.minutesBefore,
      smartSchedule: Boolean(draft.smartSchedule),
      conversationSnippet: draft.conversationSnippet,
      createdAt: new Date().toISOString(),
    };

    setReminders((prev) => [reminder, ...prev]);
    return reminder;
  }, []);

  const deleteReminder = useCallback((id: string) => {
    setReminders((prev) => prev.filter((reminder) => reminder.id !== id));
    delete deliveredAlertsRef.current[id];
  }, []);

  const toggleReminderStatus = useCallback((id: string) => {
    setReminders((prev) =>
      prev.map((reminder) => {
        if (reminder.id !== id) {
          return reminder;
        }

        if (reminder.status === 'completed') {
          deliveredAlertsRef.current[id] = false;
        }

        return {
          ...reminder,
          status: reminder.status === 'completed' ? 'scheduled' : 'completed',
        };
      })
    );
  }, []);

  const snoozeReminder = useCallback((id: string, minutes = 30) => {
    deliveredAlertsRef.current[id] = false;

    setReminders((prev) =>
      prev.map((reminder) => {
        if (reminder.id !== id) {
          return reminder;
        }

        const dueAtMillis = toMillis(reminder.dueAt) ?? Date.now();
        return {
          ...reminder,
          dueAt: new Date(dueAtMillis + minutes * 60_000).toISOString(),
          status: 'scheduled',
        };
      })
    );
  }, []);

  const requestBrowserPermission = useCallback(async () => {
    if (!hasWindow || typeof Notification === 'undefined') {
      return 'unsupported' as const;
    }

    const permission = await Notification.requestPermission();
    return permission;
  }, []);

  useEffect(() => {
    if (!hydrated || isIncognito) {
      return;
    }

    const interval = window.setInterval(() => {
      const now = Date.now();
      const connectorState = loadConnectorState(userId);
      const dueReminders = reminders.filter((reminder) => reminder.status === 'scheduled');

      for (const reminder of dueReminders) {
        const dueAtMillis = toMillis(reminder.dueAt);
        if (!dueAtMillis) {
          continue;
        }

        const alertTriggerAt = dueAtMillis - reminder.minutesBefore * 60_000;
        if (now < alertTriggerAt || deliveredAlertsRef.current[reminder.id]) {
          continue;
        }

        if (!connectorState.notifications) {
          continue;
        }

        const alert: ReminderAlert = {
          id: `alert-${reminder.id}-${Date.now()}`,
          reminderId: reminder.id,
          title: reminder.title,
          message: `Reminder in ${Math.max(reminder.minutesBefore, 0)} minute(s): ${reminder.description || 'No description'}`,
          createdAt: new Date().toISOString(),
        };

        setAlerts((prev) => [alert, ...prev].slice(0, 8));
        deliveredAlertsRef.current[reminder.id] = true;

        if (
          reminder.notificationChannels.includes('push') &&
          typeof Notification !== 'undefined' &&
          Notification.permission === 'granted'
        ) {
          new Notification(`Manas Reminder: ${reminder.title}`, {
            body: reminder.description || 'Your reminder is due soon.',
          });
        }
      }
    }, 30_000);

    return () => window.clearInterval(interval);
  }, [hydrated, isIncognito, reminders, userId]);

  const clearAlert = useCallback((alertId: string) => {
    setAlerts((prev) => prev.filter((alert) => alert.id !== alertId));
  }, []);

  const sortedReminders = useMemo(() => {
    return [...reminders].sort((a, b) => {
      const aMillis = toMillis(a.dueAt) ?? 0;
      const bMillis = toMillis(b.dueAt) ?? 0;
      return aMillis - bMillis;
    });
  }, [reminders]);

  const stats = useMemo(() => {
    const now = new Date(nowMs);

    const scheduled = sortedReminders.filter((item) => item.status === 'scheduled');
    const completed = sortedReminders.filter((item) => item.status === 'completed');
    const today = scheduled.filter((item) => {
      const itemDate = new Date(item.dueAt);
      return Number.isFinite(itemDate.getTime()) && isSameDay(itemDate, now);
    });

    const upcoming = scheduled.filter((item) => {
      const itemDate = new Date(item.dueAt);
      return Number.isFinite(itemDate.getTime()) && itemDate.getTime() > now.getTime() && !isSameDay(itemDate, now);
    });

    return {
      total: reminders.length,
      scheduled: scheduled.length,
      completed: completed.length,
      today: today.length,
      upcoming: upcoming.length,
    };
  }, [nowMs, reminders, sortedReminders]);

  return {
    reminders: sortedReminders,
    alerts,
    stats,
    nowMs,
    hydrated,
    addReminder,
    deleteReminder,
    snoozeReminder,
    toggleReminderStatus,
    clearAlert,
    requestBrowserPermission,
  };
}