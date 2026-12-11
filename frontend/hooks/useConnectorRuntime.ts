"use client";

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useIncognitoMode } from '@/hooks/useIncognitoMode';
import { loadStoredConversations } from '@/lib/chatHistory';
import {
  appendConnectorActivity,
  type ConnectorActivityEntry,
  type ConnectorRuntimeFingerprintState,
  type ConnectorState,
  loadConnectorActivity,
  loadConnectorRuntimeFingerprints,
  saveConnectorActivity,
  saveConnectorRuntimeFingerprints,
} from '@/lib/connectors';
import { MANAS_LOCAL_DATA_UPDATED_EVENT } from '@/lib/localDataEvents';
import { useUserStore } from '@/store/userStore';

type RealtimeSnapshot = {
  conversationsCount: number;
  remindersCount: number;
  scheduledReminderCount: number;
  completedReminderCount: number;
  upcomingReminderTitles: string[];
  scheduledReminders: Array<{ id: string; title: string; dueAt: string; description: string }>;
  latestConversationTitle: string;
  latestUserMessage: string;
  latestAssistantReply: string;
};

function safeParseArray(raw: string | null) {
  if (!raw) {
    return [] as unknown[];
  }

  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [] as unknown[];
  }
}

function buildRealtimeSnapshot(userId: string | null): RealtimeSnapshot {
  const conversations = loadStoredConversations(userId);
  const latestConversation = conversations[0];
  const latestMessages = latestConversation?.messages || [];
  const latestUserMessage = [...latestMessages].reverse().find((message) => message.role === 'user')?.content || '';
  const latestAssistantReply = [...latestMessages].reverse().find((message) => message.role === 'assistant')?.content || '';

  const rawReminders = safeParseArray(typeof window === 'undefined' ? null : window.localStorage.getItem('manas:reminders:v1'));
  const reminders = rawReminders.filter((item) => {
    if (!item || typeof item !== 'object') {
      return false;
    }

    const candidate = item as { id?: unknown; title?: unknown; status?: unknown; dueAt?: unknown };
    return typeof candidate.id === 'string'
      && typeof candidate.title === 'string'
      && (candidate.status === 'scheduled' || candidate.status === 'completed')
      && (typeof candidate.dueAt === 'string' || typeof candidate.dueAt === 'undefined');
  }) as Array<{ id: string; title: string; status: 'scheduled' | 'completed'; dueAt?: string }>;

  const scheduled = reminders.filter((reminder) => reminder.status === 'scheduled');
  const completed = reminders.filter((reminder) => reminder.status === 'completed');

  return {
    conversationsCount: conversations.length,
    remindersCount: reminders.length,
    scheduledReminderCount: scheduled.length,
    completedReminderCount: completed.length,
    upcomingReminderTitles: scheduled.map((item) => item.title).slice(0, 3),
    scheduledReminders: scheduled
      .filter((item) => typeof item.dueAt === 'string' && item.dueAt.trim().length > 0)
      .map((item) => ({
        id: item.id,
        title: item.title,
        dueAt: item.dueAt as string,
        description: `Synced from reminder ${item.title}`,
      }))
      .slice(0, 6),
    latestConversationTitle: conversations[0]?.title ?? '',
    latestUserMessage,
    latestAssistantReply,
  };
}

function hasRealtimeContext(snapshot: RealtimeSnapshot) {
  return snapshot.conversationsCount > 0 || snapshot.remindersCount > 0;
}

function buildFingerprints(snapshot: RealtimeSnapshot): ConnectorRuntimeFingerprintState {
  const dayKey = new Date().toISOString().slice(0, 10);
  const reminderTitlesKey = snapshot.upcomingReminderTitles.join('|');

  return {
    messages: `${snapshot.conversationsCount}:${snapshot.latestConversationTitle}`,
    notifications: `${snapshot.scheduledReminderCount}:${snapshot.completedReminderCount}`,
    gmail: `${dayKey}:${snapshot.conversationsCount}:${snapshot.remindersCount}`,
    'google-calendar': `${snapshot.scheduledReminderCount}:${reminderTitlesKey}`,
  };
}

function maybeEmitRealtimeEvents(
  userId: string | null,
  connectors: ConnectorState,
  previousFingerprints: ConnectorRuntimeFingerprintState,
  nextFingerprints: ConnectorRuntimeFingerprintState,
  snapshot: RealtimeSnapshot,
) {
  const connectorEntries: Array<{
    key: keyof ConnectorState;
    title: string;
    description: string;
  }> = [
    {
      key: 'messages',
      title: 'Text message sync completed',
      description: snapshot.latestConversationTitle
        ? `Sent conversation text update from: ${snapshot.latestConversationTitle}`
        : `Sent ${snapshot.conversationsCount} conversation highlights as text updates.`,
    },
    {
      key: 'notifications',
      title: 'Reminder notifications synced',
      description: `Prepared ${snapshot.scheduledReminderCount} scheduled reminder alerts for instant delivery.`,
    },
    {
      key: 'gmail',
      title: 'Gmail digest synced',
      description: `Generated digest with ${snapshot.conversationsCount} chat contexts and ${snapshot.remindersCount} reminders.`,
    },
    {
      key: 'google-calendar',
      title: 'Calendar schedule synced',
      description: `Prepared ${snapshot.scheduledReminderCount} reminder events for calendar delivery.`,
    },
  ];

  connectorEntries.forEach((entry) => {
    const connectorEnabled = connectors[entry.key];

    if (connectorEnabled && nextFingerprints[entry.key] !== previousFingerprints[entry.key]) {
      appendConnectorActivity(userId, {
        connector: entry.key,
        kind: 'realtime',
        status: 'sent',
        title: entry.title,
        description: entry.description,
      });
      return;
    }

    if (!connectorEnabled && previousFingerprints[entry.key]) {
      appendConnectorActivity(userId, {
        connector: entry.key,
        kind: 'realtime',
        status: 'paused',
        title: `${entry.title} paused`,
        description: 'Connector was disconnected. Reconnect to resume live delivery.',
      });
    }
  });
}

function areFingerprintStatesEqual(
  left: ConnectorRuntimeFingerprintState,
  right: ConnectorRuntimeFingerprintState,
) {
  return (
    left.messages === right.messages
    && left.notifications === right.notifications
    && left.gmail === right.gmail
    && left['google-calendar'] === right['google-calendar']
  );
}

export function useConnectorRuntime(connectors: ConnectorState) {
  const userId = useUserStore((state) => state.userId);
  const { isIncognito, isHydrated: isIncognitoHydrated } = useIncognitoMode();
  const [activity, setActivity] = useState<ConnectorActivityEntry[]>([]);
  const [isRealtimeMode, setIsRealtimeMode] = useState(false);
  const [snapshot, setSnapshot] = useState<RealtimeSnapshot>({
    conversationsCount: 0,
    remindersCount: 0,
    scheduledReminderCount: 0,
    completedReminderCount: 0,
    upcomingReminderTitles: [],
    scheduledReminders: [],
    latestConversationTitle: '',
    latestUserMessage: '',
    latestAssistantReply: '',
  });

  const refresh = useCallback((manualTrigger = false) => {
    if (!isIncognitoHydrated) {
      return;
    }

    if (isIncognito) {
      setIsRealtimeMode(false);
      const pausedEntry: ConnectorActivityEntry = {
        id: 'connector-incognito-paused',
        connector: 'notifications',
        kind: 'realtime',
        status: 'paused',
        title: 'Connector runtime paused by Incognito mode',
        description: 'Disable Incognito mode to resume realtime sync.',
        createdAt: new Date().toISOString(),
      };

      saveConnectorActivity(userId, [pausedEntry]);
      saveConnectorRuntimeFingerprints(userId, {
        messages: '',
        notifications: '',
        gmail: '',
        'google-calendar': '',
      });
      setSnapshot({
        conversationsCount: 0,
        remindersCount: 0,
        scheduledReminderCount: 0,
        completedReminderCount: 0,
        upcomingReminderTitles: [],
        scheduledReminders: [],
        latestConversationTitle: '',
        latestUserMessage: '',
        latestAssistantReply: '',
      });
      setActivity([pausedEntry]);
      return;
    }

    const nextSnapshot = buildRealtimeSnapshot(userId);
    setSnapshot(nextSnapshot);

    if (!hasRealtimeContext(nextSnapshot)) {
      setIsRealtimeMode(false);
      saveConnectorRuntimeFingerprints(userId, {
        messages: '',
        notifications: '',
        gmail: '',
        'google-calendar': '',
      });

      const existingActivity = loadConnectorActivity(userId).filter((entry) => entry.status === 'paused');
      if (existingActivity.length > 0) {
        saveConnectorActivity(userId, existingActivity);
      }

      setActivity(existingActivity);
      return;
    }

    setIsRealtimeMode(true);

    const previousFingerprints = loadConnectorRuntimeFingerprints(userId);
    const nextFingerprints = buildFingerprints(nextSnapshot);

    maybeEmitRealtimeEvents(userId, connectors, previousFingerprints, nextFingerprints, nextSnapshot);

    if (manualTrigger) {
      appendConnectorActivity(userId, {
        connector: 'notifications',
        kind: 'realtime',
        status: connectors.notifications ? 'sent' : 'paused',
        title: connectors.notifications ? 'Manual connector sync completed' : 'Manual sync paused',
        description: connectors.notifications
          ? 'Connectors checked and synced with latest realtime data.'
          : 'Notifications connector is off. Enable connectors to resume delivery sync.',
      });
    }

    const persistedFingerprints: ConnectorRuntimeFingerprintState = {
      messages: connectors.messages ? nextFingerprints.messages : '',
      notifications: connectors.notifications ? nextFingerprints.notifications : '',
      gmail: connectors.gmail ? nextFingerprints.gmail : '',
      'google-calendar': connectors['google-calendar'] ? nextFingerprints['google-calendar'] : '',
    };

    if (!areFingerprintStatesEqual(previousFingerprints, persistedFingerprints)) {
      saveConnectorRuntimeFingerprints(userId, persistedFingerprints);
    }

    setActivity(loadConnectorActivity(userId).slice(0, 60));
  }, [connectors, isIncognito, isIncognitoHydrated, userId]);

  useEffect(() => {
    refresh();

    const watchKeys = new Set([
      `manas:chat-conversations:${userId ?? 'guest'}`,
      'manas:reminders:v1',
      `manas:connectors:${userId ?? 'guest'}`,
    ]);

    const onStorage = (event: StorageEvent) => {
      if (!event.key || watchKeys.has(event.key)) {
        refresh();
      }
    };

    const onLocalDataUpdated = (event: Event) => {
      const customEvent = event as CustomEvent<{ key?: string }>;
      if (!customEvent.detail?.key || watchKeys.has(customEvent.detail.key)) {
        refresh();
      }
    };

    const onFocus = () => {
      refresh();
    };

    const onVisibilityChange = () => {
      if (!document.hidden) {
        refresh();
      }
    };

    window.addEventListener('storage', onStorage);
    window.addEventListener(MANAS_LOCAL_DATA_UPDATED_EVENT, onLocalDataUpdated as EventListener);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);

    const interval = window.setInterval(() => {
      refresh();
    }, 20_000);

    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(MANAS_LOCAL_DATA_UPDATED_EVENT, onLocalDataUpdated as EventListener);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.clearInterval(interval);
    };
  }, [refresh, userId]);

  const runSyncNow = useCallback(() => {
    refresh(true);
  }, [refresh]);

  const clearActivity = useCallback(() => {
    saveConnectorActivity(userId, []);
    setActivity([]);
  }, [userId]);

  const realtimeStats = useMemo(() => {
    return {
      chats: snapshot.conversationsCount,
      reminders: snapshot.remindersCount,
      scheduledReminders: snapshot.scheduledReminderCount,
      completedReminders: snapshot.completedReminderCount,
    };
  }, [snapshot]);

  return {
    activity,
    isRealtimeMode,
    realtimeStats,
    runSyncNow,
    clearActivity,
  };
}
