'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { loadStoredConversations } from '@/lib/chatHistory';
import { useIncognitoMode } from '@/hooks/useIncognitoMode';
import { MANAS_LOCAL_DATA_UPDATED_EVENT } from '@/lib/localDataEvents';
import { loadRuntimeSettings, runtimeSettingsStorageKey } from '@/lib/runtimeSettings';
import { supabase } from '@/lib/supabase';
import { useUserStore } from '@/store/userStore';

export type MemoryKind = 'chat' | 'preference' | 'task' | 'profile';
export type StorageKind = 'local' | 'cloud' | 'hybrid';
export type MemoryConfidence = 'Low' | 'Medium' | 'High';

export type MemoryRecord = {
  id: string;
  title: string;
  summary: string;
  source: string;
  updatedAt: string;
  updatedAtIso: string;
  confidence: MemoryConfidence;
  kind: MemoryKind;
  storage: StorageKind;
  pinned?: boolean;
  tags: string[];
};

type MemoryTimelineEvent = {
  id: string;
  title: string;
  time: string;
};

type MemoryStorageStats = {
  localUsed: number;
  localLimit: number;
  localPercent: number;
  cloudUsed: number;
  cloudLimit: number;
  cloudPercent: number;
  lastSyncLabel: string;
};

type MemoryApiItem = {
  id?: unknown;
  title?: unknown;
  summary?: unknown;
  source?: unknown;
  updated_at?: unknown;
  confidence?: unknown;
  kind?: unknown;
  storage?: unknown;
  pinned?: unknown;
  tags?: unknown;
};

type LocalMemoryFingerprint = {
  fingerprint: string;
  updatedAtIso: string;
};

const PROJECTS_STORAGE_KEY = 'manas:projects:v1';
const REMINDERS_STORAGE_KEY = 'manas:reminders:v1';
const PROFILE_STORAGE_PREFIX = 'manas:profile:';
const MAX_SYNC_ITEMS = 180;

const hasWindow = typeof window !== 'undefined';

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

function toRelativeTime(value: string | undefined) {
  if (!value) {
    return 'just now';
  }

  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    return 'just now';
  }

  const deltaMs = Date.now() - date.getTime();
  if (deltaMs < 0) {
    const futureMinutes = Math.round(Math.abs(deltaMs) / 60_000);
    if (futureMinutes < 60) {
      return `in ${futureMinutes} minute${futureMinutes === 1 ? '' : 's'}`;
    }

    const futureHours = Math.round(futureMinutes / 60);
    if (futureHours < 24) {
      return `in ${futureHours} hour${futureHours === 1 ? '' : 's'}`;
    }

    const futureDays = Math.round(futureHours / 24);
    return `in ${futureDays} day${futureDays === 1 ? '' : 's'}`;
  }

  const minutes = Math.round(deltaMs / 60_000);
  if (minutes < 1) {
    return 'just now';
  }

  if (minutes < 60) {
    return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  }

  const hours = Math.round(minutes / 60);
  if (hours < 24) {
    return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  }

  const days = Math.round(hours / 24);
  if (days < 30) {
    return `${days} day${days === 1 ? '' : 's'} ago`;
  }

  const months = Math.round(days / 30);
  return `${months} month${months === 1 ? '' : 's'} ago`;
}

function safeParseJson<T>(raw: string | null): T | null {
  if (!raw) {
    return null;
  }

  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function normalizeConfidence(value: unknown): MemoryConfidence {
  if (typeof value !== 'string') {
    return 'Medium';
  }

  const normalized = value.trim().toLowerCase();
  if (normalized === 'high') {
    return 'High';
  }

  if (normalized === 'low') {
    return 'Low';
  }

  return 'Medium';
}

function normalizeKind(value: unknown): MemoryKind {
  if (value === 'preference' || value === 'task' || value === 'profile') {
    return value;
  }

  return 'chat';
}

function normalizeStorage(value: unknown): StorageKind {
  if (value === 'local' || value === 'cloud') {
    return value;
  }

  return 'hybrid';
}

function parseChatMemories(userId: string | null): MemoryRecord[] {
  const conversations = loadStoredConversations(userId);
  const records: MemoryRecord[] = [];

  for (const conversation of conversations) {
    const latestAssistant = [...conversation.messages].reverse().find((message) => message.role === 'assistant');
    const latestUser = [...conversation.messages].reverse().find((message) => message.role === 'user');
    const summarySource = latestAssistant?.content || latestUser?.content || conversation.title;
    const confidence: MemoryConfidence = conversation.messages.length >= 8 ? 'High' : conversation.messages.length >= 4 ? 'Medium' : 'Low';

    records.push({
      id: `chat-${conversation.id}`,
      title: compactText(conversation.title, 88) || 'Conversation memory',
      summary: compactText(summarySource, 280) || 'Conversation context saved for future recall.',
      source: 'From chat history',
      updatedAtIso: conversation.updatedAt || conversation.createdAt || new Date().toISOString(),
      updatedAt: toRelativeTime(conversation.updatedAt || conversation.createdAt),
      confidence,
      kind: 'chat',
      storage: 'local',
      pinned: false,
      tags: ['chat', 'conversation'],
    });
  }

  return records;
}

function parseProjectMemories(): MemoryRecord[] {
  if (!hasWindow) {
    return [];
  }

  const parsedProjects = safeParseJson<unknown[]>(window.localStorage.getItem(PROJECTS_STORAGE_KEY));
  if (!Array.isArray(parsedProjects)) {
    return [];
  }

  const records: MemoryRecord[] = [];

  for (const rawProject of parsedProjects) {
    if (!rawProject || typeof rawProject !== 'object') {
      continue;
    }

    const project = rawProject as {
      id?: unknown;
      name?: unknown;
      subtitle?: unknown;
      progress?: unknown;
      memorySummary?: unknown;
      tags?: unknown;
      conversations?: unknown;
      updatedAgo?: unknown;
    };

    if (typeof project.id !== 'string' || typeof project.name !== 'string') {
      continue;
    }

    const tags = Array.isArray(project.tags)
      ? project.tags.filter((tag): tag is string => typeof tag === 'string').slice(0, 4)
      : [];

    const conversations = Array.isArray(project.conversations) ? project.conversations : [];
    const summary = typeof project.memorySummary === 'string'
      ? project.memorySummary
      : `${project.name} has ${conversations.length} conversation threads in project workspace memory.`;

    records.push({
      id: `project-${project.id}`,
      title: `Project memory: ${compactText(project.name, 64)}`,
      summary: compactText(summary, 280) || 'Project context captured for planning and follow-ups.',
      source: 'From project workspace',
      updatedAtIso: new Date().toISOString(),
      updatedAt: typeof project.updatedAgo === 'string' ? project.updatedAgo : 'recently',
      confidence: conversations.length >= 3 ? 'High' : conversations.length > 0 ? 'Medium' : 'Low',
      kind: 'task',
      storage: 'hybrid',
      pinned: false,
      tags: ['project', ...tags],
    });

    if (typeof project.subtitle === 'string' && project.subtitle.trim().length > 0) {
      records.push({
        id: `project-focus-${project.id}`,
        title: `${compactText(project.name, 60)} focus`,
        summary: compactText(project.subtitle, 260),
        source: 'From project description',
        updatedAtIso: new Date().toISOString(),
        updatedAt: 'just now',
        confidence: typeof project.progress === 'number' && project.progress > 60 ? 'High' : 'Medium',
        kind: 'profile',
        storage: 'hybrid',
        pinned: false,
        tags: ['project', 'focus'],
      });
    }
  }

  return records;
}

function parseReminderMemories(): MemoryRecord[] {
  if (!hasWindow) {
    return [];
  }

  const parsedReminders = safeParseJson<unknown[]>(window.localStorage.getItem(REMINDERS_STORAGE_KEY));
  if (!Array.isArray(parsedReminders)) {
    return [];
  }

  const records: MemoryRecord[] = [];

  for (const rawReminder of parsedReminders.slice(0, 16)) {
    if (!rawReminder || typeof rawReminder !== 'object') {
      continue;
    }

    const reminder = rawReminder as {
      id?: unknown;
      title?: unknown;
      description?: unknown;
      status?: unknown;
      dueAt?: unknown;
      topicTags?: unknown;
      source?: unknown;
    };

    if (typeof reminder.id !== 'string' || typeof reminder.title !== 'string') {
      continue;
    }

    const tags = Array.isArray(reminder.topicTags)
      ? reminder.topicTags.filter((tag): tag is string => typeof tag === 'string').slice(0, 4)
      : [];

    const dueAt = typeof reminder.dueAt === 'string' ? reminder.dueAt : undefined;
    const status = reminder.status === 'completed' ? 'completed' : 'scheduled';

    records.push({
      id: `reminder-${reminder.id}`,
      title: `Reminder: ${compactText(reminder.title, 72)}`,
      summary: compactText(
        `${typeof reminder.description === 'string' && reminder.description.trim().length > 0 ? reminder.description : 'No description'}. Status: ${status}.`,
        280,
      ),
      source: reminder.source === 'ai-scheduled' ? 'From AI scheduled reminders' : 'From reminder planner',
      updatedAtIso: dueAt || new Date().toISOString(),
      updatedAt: toRelativeTime(dueAt),
      confidence: status === 'completed' ? 'High' : 'Medium',
      kind: 'task',
      storage: 'local',
      pinned: status === 'scheduled',
      tags: ['reminder', ...tags],
    });
  }

  return records;
}

function parseProfileMemories(userId: string | null): MemoryRecord[] {
  if (!hasWindow) {
    return [];
  }

  const profileKey = `${PROFILE_STORAGE_PREFIX}${userId ?? 'guest'}`;
  const parsedProfile = safeParseJson<Record<string, unknown>>(window.localStorage.getItem(profileKey));
  if (!parsedProfile || typeof parsedProfile !== 'object') {
    return [];
  }

  const summaryParts = Object.entries(parsedProfile)
    .filter((entry) => typeof entry[1] === 'string' || typeof entry[1] === 'number')
    .slice(0, 5)
    .map(([key, value]) => `${key}: ${String(value)}`);

  if (summaryParts.length === 0) {
    return [];
  }

  return [
    {
      id: `profile-${userId ?? 'guest'}`,
      title: 'User profile context',
      summary: compactText(summaryParts.join(' | '), 300),
      source: 'From profile preferences',
      updatedAtIso: new Date().toISOString(),
      updatedAt: 'just now',
      confidence: 'High',
      kind: 'profile',
      storage: 'hybrid',
      pinned: true,
      tags: ['profile', 'preferences'],
    },
  ];
}

function runtimePreferenceMemory(userId: string | null): MemoryRecord {
  const runtime = loadRuntimeSettings(userId);
  const selectedModel = runtime.mode === 'offline'
    ? runtime.offlineOllamaModel
    : runtime.onlineProvider === 'gemini'
      ? runtime.onlineGeminiModel
      : runtime.onlineProvider === 'manas-ai'
        ? runtime.onlineManasModel
        : runtime.onlineOllamaModel;

  return {
    id: `runtime-preference-${userId ?? 'guest'}`,
    title: 'AI runtime preference',
    summary: compactText(
      `Mode ${runtime.mode}, provider ${runtime.onlineProvider}, model ${selectedModel}, response language ${runtime.language}.`,
      280,
    ),
    source: 'From runtime settings',
    updatedAtIso: new Date().toISOString(),
    updatedAt: 'just now',
    confidence: 'High',
    kind: 'preference',
    storage: 'local',
    pinned: true,
    tags: ['runtime', 'model', 'preferences'],
  };
}

function sortByMostRecent(records: MemoryRecord[]) {
  return [...records].sort((left, right) => {
    const leftTime = Date.parse(left.updatedAtIso);
    const rightTime = Date.parse(right.updatedAtIso);

    if (Number.isFinite(leftTime) && Number.isFinite(rightTime) && leftTime !== rightTime) {
      return rightTime - leftTime;
    }

    if (left.pinned !== right.pinned) {
      return left.pinned ? -1 : 1;
    }

    return left.title.localeCompare(right.title);
  });
}

function dedupeById(records: MemoryRecord[]) {
  const map = new Map<string, MemoryRecord>();

  for (const record of records) {
    const existing = map.get(record.id);
    if (!existing) {
      map.set(record.id, record);
      continue;
    }

    const existingTime = Date.parse(existing.updatedAtIso);
    const nextTime = Date.parse(record.updatedAtIso);
    const useNext = Number.isFinite(nextTime) && (!Number.isFinite(existingTime) || nextTime >= existingTime);
    map.set(record.id, useNext ? record : existing);
  }

  return sortByMostRecent(Array.from(map.values()));
}

function buildMemoryFingerprint(record: MemoryRecord) {
  return [
    record.title,
    record.summary,
    record.source,
    record.confidence,
    record.kind,
    record.storage,
    record.pinned ? '1' : '0',
    record.tags.join('|'),
  ].join('||');
}

function stabilizeLocalMemoryRecords(
  records: MemoryRecord[],
  fingerprintMapRef: MutableRefObject<Map<string, LocalMemoryFingerprint>>,
) {
  const previousFingerprintMap = fingerprintMapRef.current;
  const nextFingerprintMap = new Map<string, LocalMemoryFingerprint>();
  const nowIso = new Date().toISOString();

  const stabilized = records.map((record) => {
    const fingerprint = buildMemoryFingerprint(record);
    const previous = previousFingerprintMap.get(record.id);
    const parsedUpdatedAt = Date.parse(record.updatedAtIso);
    const hasValidTimestamp = Number.isFinite(parsedUpdatedAt);

    let updatedAtIso = hasValidTimestamp ? record.updatedAtIso : nowIso;

    if (previous && previous.fingerprint === fingerprint) {
      updatedAtIso = previous.updatedAtIso;
    } else if (previous && previous.fingerprint !== fingerprint) {
      updatedAtIso = nowIso;
    }

    nextFingerprintMap.set(record.id, { fingerprint, updatedAtIso });

    return {
      ...record,
      updatedAtIso,
      updatedAt: toRelativeTime(updatedAtIso),
    };
  });

  fingerprintMapRef.current = nextFingerprintMap;
  return sortByMostRecent(stabilized);
}

function buildLocalMemories(userId: string | null) {
  const chatRecords = parseChatMemories(userId);

  const records = [
    ...chatRecords,
    ...parseProjectMemories(),
    ...parseReminderMemories(),
    ...parseProfileMemories(userId),
    runtimePreferenceMemory(userId),
  ];

  return dedupeById(records);
}

function mapApiMemoryItem(rawItem: MemoryApiItem): MemoryRecord | null {
  if (typeof rawItem.id !== 'string' || typeof rawItem.title !== 'string' || typeof rawItem.summary !== 'string') {
    return null;
  }

  const source = typeof rawItem.source === 'string' ? rawItem.source : 'Cloud memory sync';
  const updatedAtIso = typeof rawItem.updated_at === 'string' ? rawItem.updated_at : new Date().toISOString();
  const tags = Array.isArray(rawItem.tags)
    ? rawItem.tags.filter((tag): tag is string => typeof tag === 'string').slice(0, 12)
    : [];

  return {
    id: rawItem.id,
    title: compactText(rawItem.title, 88) || 'Memory insight',
    summary: compactText(rawItem.summary, 320) || 'No summary available.',
    source,
    updatedAtIso,
    updatedAt: toRelativeTime(updatedAtIso),
    confidence: normalizeConfidence(rawItem.confidence),
    kind: normalizeKind(rawItem.kind),
    storage: normalizeStorage(rawItem.storage),
    pinned: Boolean(rawItem.pinned),
    tags,
  };
}

function toMemoryApiPayload(records: MemoryRecord[]) {
  return {
    items: records.slice(0, MAX_SYNC_ITEMS).map((record) => ({
      id: record.id,
      title: record.title,
      summary: record.summary,
      source: record.source,
      updated_at: record.updatedAtIso,
      confidence: record.confidence,
      kind: record.kind,
      storage: record.storage,
      pinned: Boolean(record.pinned),
      tags: record.tags.slice(0, 12),
    })),
  };
}

export function useMemory() {
  const userId = useUserStore((state) => state.userId);
  const { isIncognito, isHydrated: isIncognitoHydrated } = useIncognitoMode();
  const [memories, setMemories] = useState<MemoryRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastSyncAtIso, setLastSyncAtIso] = useState<string | null>(null);
  const lastSyncedFingerprintRef = useRef('');
  const localMemoryFingerprintsRef = useRef<Map<string, LocalMemoryFingerprint>>(new Map());

  useEffect(() => {
    localMemoryFingerprintsRef.current = new Map();
    lastSyncedFingerprintRef.current = '';
  }, [userId]);

  const fetchCloudMemories = useCallback(async (): Promise<MemoryRecord[]> => {
    const session = supabase ? await supabase.auth.getSession() : null;
    const accessToken = session?.data.session?.access_token;
    if (!accessToken) {
      return [];
    }

    const response = await fetch('/api/memory', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      cache: 'no-store',
    });

    if (response.status === 401 || response.status === 403) {
      return [];
    }

    if (!response.ok) {
      throw new Error('Unable to fetch cloud memories.');
    }

    const payload = await response.json().catch(() => ({} as { memories?: MemoryApiItem[] }));
    const list = Array.isArray(payload?.memories) ? payload.memories : [];

    return list
      .map((item: MemoryApiItem) => mapApiMemoryItem(item))
      .filter((item: MemoryRecord | null): item is MemoryRecord => Boolean(item));
  }, []);

  const searchCloudMemories = useCallback(async (query: string, kind?: MemoryKind): Promise<MemoryRecord[]> => {
    const normalizedQuery = query.trim().slice(0, 200);
    if (!normalizedQuery) {
      return [];
    }

    const session = supabase ? await supabase.auth.getSession() : null;
    const accessToken = session?.data.session?.access_token;
    if (!accessToken) {
      return [];
    }

    const params = new URLSearchParams({ query: normalizedQuery, limit: '20' });
    if (kind) {
      params.set('kind', kind);
    }

    const response = await fetch(`/api/memory?${params.toString()}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    });

    if (response.status === 401 || response.status === 403) {
      return [];
    }
    if (!response.ok) {
      throw new Error('Unable to search saved memories.');
    }

    const payload = await response.json().catch(() => ({} as { memories?: MemoryApiItem[] }));
    const list = Array.isArray(payload?.memories) ? payload.memories : [];
    return list
      .map((item: MemoryApiItem) => mapApiMemoryItem(item))
      .filter((item: MemoryRecord | null): item is MemoryRecord => Boolean(item));
  }, []);

  const syncMemoriesToCloud = useCallback(async (localRecords: MemoryRecord[]) => {
    const payload = toMemoryApiPayload(localRecords);
    const fingerprint = payload.items.map((item) => `${item.id}:${item.updated_at}:${item.summary.length}`).join('|');

    if (!fingerprint || fingerprint === lastSyncedFingerprintRef.current) {
      return;
    }

    const session = supabase ? await supabase.auth.getSession() : null;
    const accessToken = session?.data.session?.access_token;
    if (!accessToken) {
      return;
    }

    const response = await fetch('/api/memory', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(payload),
      cache: 'no-store',
    });

    if (!response.ok) {
      return;
    }

    lastSyncedFingerprintRef.current = fingerprint;
    setLastSyncAtIso(new Date().toISOString());
  }, []);

  const refresh = useCallback(async () => {
    if (!hasWindow) {
      setIsLoading(false);
      return;
    }

    if (!isIncognitoHydrated) {
      return;
    }

    if (isIncognito) {
      setMemories([]);
      setError(null);
      setLastSyncAtIso(null);
      setIsLoading(false);
      return;
    }

    const localRecords = stabilizeLocalMemoryRecords(buildLocalMemories(userId), localMemoryFingerprintsRef);

    try {
      const cloudRecords = await fetchCloudMemories();
      const merged = dedupeById([...localRecords, ...cloudRecords]);
      setMemories(merged);
      setError(null);
      void syncMemoriesToCloud(localRecords);
    } catch (refreshError) {
      setMemories(localRecords);
      setError(refreshError instanceof Error ? refreshError.message : 'Unable to load memory records.');
    } finally {
      setIsLoading(false);
    }
  }, [fetchCloudMemories, isIncognito, isIncognitoHydrated, syncMemoriesToCloud, userId]);

  useEffect(() => {
    void refresh();

    const watchedKeys = new Set([
      PROJECTS_STORAGE_KEY,
      REMINDERS_STORAGE_KEY,
      runtimeSettingsStorageKey(userId),
      `manas:chat-conversations:${userId ?? 'guest'}`,
      `${PROFILE_STORAGE_PREFIX}${userId ?? 'guest'}`,
    ]);

    const shouldRefreshForKey = (key: string | null | undefined) => {
      if (!key) {
        return true;
      }

      return watchedKeys.has(key);
    };

    const handleStorage = (event: StorageEvent) => {
      if (shouldRefreshForKey(event.key)) {
        void refresh();
      }
    };

    const handleLocalDataUpdated = (event: Event) => {
      const customEvent = event as CustomEvent<{ key?: string }>;
      if (shouldRefreshForKey(customEvent.detail?.key)) {
        void refresh();
      }
    };

    const handleWindowFocus = () => {
      void refresh();
    };

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        void refresh();
      }
    };

    window.addEventListener('storage', handleStorage);
    window.addEventListener(MANAS_LOCAL_DATA_UPDATED_EVENT, handleLocalDataUpdated as EventListener);
    window.addEventListener('focus', handleWindowFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const interval = window.setInterval(() => {
      void refresh();
    }, 15_000);

    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener(MANAS_LOCAL_DATA_UPDATED_EVENT, handleLocalDataUpdated as EventListener);
      window.removeEventListener('focus', handleWindowFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.clearInterval(interval);
    };
  }, [refresh, userId]);

  const insightsThisWeek = useMemo(() => {
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    return memories.filter((memory) => {
      const updatedAt = Date.parse(memory.updatedAtIso);
      return Number.isFinite(updatedAt) && updatedAt >= weekAgo;
    }).length;
  }, [memories]);

  const rememberedFacts = useMemo(() => {
    const byPriority = sortByMostRecent(memories).slice(0, 12);
    const preferred = byPriority
      .filter((memory) => memory.kind === 'preference' || memory.kind === 'profile' || memory.pinned)
      .slice(0, 4)
      .map((memory) => compactText(memory.summary, 120));

    if (preferred.length > 0) {
      return preferred;
    }

    const fallback = byPriority.slice(0, 4).map((memory) => compactText(memory.summary, 120));
    return fallback.length > 0 ? fallback : ['Start a conversation to build your memory vault.'];
  }, [memories]);

  const memoryTimeline = useMemo<MemoryTimelineEvent[]>(() => {
    return sortByMostRecent(memories)
      .slice(0, 6)
      .map((memory) => ({
        id: `timeline-${memory.id}`,
        title: `Updated ${memory.kind}: ${compactText(memory.title, 84)}`,
        time: memory.updatedAt,
      }));
  }, [memories]);

  const storageStats = useMemo<MemoryStorageStats>(() => {
    const localUsed = memories.filter((memory) => memory.storage === 'local' || memory.storage === 'hybrid').length;
    const cloudUsed = memories.filter((memory) => memory.storage === 'cloud' || memory.storage === 'hybrid').length;
    const localLimit = 500;
    const cloudLimit = 1200;

    return {
      localUsed,
      localLimit,
      localPercent: Math.min(100, Math.round((localUsed / localLimit) * 100)),
      cloudUsed,
      cloudLimit,
      cloudPercent: Math.min(100, Math.round((cloudUsed / cloudLimit) * 100)),
      lastSyncLabel: lastSyncAtIso ? toRelativeTime(lastSyncAtIso) : 'not synced yet',
    };
  }, [lastSyncAtIso, memories]);

  return {
    memories,
    rememberedFacts,
    memoryTimeline,
    storageStats,
    insightsThisWeek,
    isLoading,
    error,
    searchCloudMemories,
    refresh,
  };
}