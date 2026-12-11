import { notifyLocalDataUpdated } from '@/lib/localDataEvents';

export type ChatMessageRole = 'user' | 'assistant';

export type StoredConversationParticipant = {
  name: string;
  avatarKind: 'logo' | 'image' | 'initials';
  avatarUrl?: string;
  initials?: string;
};

export type StoredConversationParticipants = {
  user: StoredConversationParticipant;
  assistant: StoredConversationParticipant;
};

export type ChatMessage = {
  id: string;
  role: ChatMessageRole;
  content: string;
  time?: string;
  createdAt?: string;
};

export type StoredChatConversation = {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
  participants?: StoredConversationParticipants;
};

export type RecentChatSource = 'general' | 'project';

export type RecentChatEntry = {
  id: string;
  title: string;
  source: RecentChatSource;
  projectId?: string;
  chatId?: string;
  updatedAt: string;
};

const DEMO_RECENT_CHAT_TITLES = new Set([
  'Project deadline planning for final submission',
  'Weekly goals and study schedule discussion',
  'Budget tracking and monthly savings reminder',
  'Health routine check-in with sleep targets',
  'Family medicine and important follow-up tasks',
]);

export function toChatSlug(chatTitle: string) {
  return chatTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function conversationStorageKey(userId?: string | null) {
  return `manas:chat-conversations:${userId ?? 'guest'}`;
}

export function recentStorageKey(userId?: string | null) {
  return `manas:recents:${userId ?? 'guest'}`;
}

export function recentSeedKey(userId?: string | null) {
  return `manas:recents-seeded:${userId ?? 'guest'}`;
}

function buildRecentEntryId(entry: {
  title: string;
  source?: RecentChatSource;
  projectId?: string;
  chatId?: string;
}) {
  if (entry.source === 'project' && entry.projectId && entry.chatId) {
    return `project:${entry.projectId}:${entry.chatId}`;
  }

  return `general:${toChatSlug(entry.title)}`;
}

function normalizeRecentChatEntry(item: unknown, index: number): RecentChatEntry | null {
  if (typeof item === 'string') {
    const title = item.trim();
    if (!title) {
      return null;
    }

    return {
      id: `legacy:${toChatSlug(title)}:${index}`,
      title,
      source: 'general',
      updatedAt: '',
    };
  }

  if (!item || typeof item !== 'object') {
    return null;
  }

  const candidate = item as Partial<RecentChatEntry>;
  if (typeof candidate.title !== 'string' || !candidate.title.trim()) {
    return null;
  }

  const source: RecentChatSource = candidate.source === 'project' ? 'project' : 'general';
  const projectId = typeof candidate.projectId === 'string' && candidate.projectId.trim() ? candidate.projectId.trim() : undefined;
  const chatId = typeof candidate.chatId === 'string' && candidate.chatId.trim() ? candidate.chatId.trim() : undefined;

  return {
    id: typeof candidate.id === 'string' && candidate.id.trim()
      ? candidate.id.trim()
      : buildRecentEntryId({ title: candidate.title, source, projectId, chatId }),
    title: candidate.title.trim(),
    source,
    projectId,
    chatId,
    updatedAt: typeof candidate.updatedAt === 'string' ? candidate.updatedAt : '',
  };
}

function parsePersistedRecentEntries(userId?: string | null): RecentChatEntry[] {
  if (typeof window === 'undefined') {
    return [];
  }

  try {
    const raw = window.localStorage.getItem(recentStorageKey(userId));
    if (!raw) {
      return [];
    }

    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }

    const normalized = parsed
      .map((item, index) => normalizeRecentChatEntry(item, index))
      .filter((entry): entry is RecentChatEntry => Boolean(entry));

    return normalized.slice(0, 100);
  } catch {
    return [];
  }
}

function isDemoRecentTitle(title: string) {
  return DEMO_RECENT_CHAT_TITLES.has(title.trim());
}

function writeRecentEntries(userId: string | null | undefined, entries: RecentChatEntry[]) {
  if (typeof window === 'undefined') {
    return;
  }

  const sanitized = entries
    .filter((entry) => entry.title.trim().length > 0)
    .slice(0, 100)
    .map((entry) => ({
      id: entry.id,
      title: entry.title.trim(),
      source: entry.source,
      projectId: entry.projectId,
      chatId: entry.chatId,
      updatedAt: entry.updatedAt,
    }));

  window.localStorage.setItem(recentStorageKey(userId), JSON.stringify(sanitized));
  window.localStorage.setItem(recentSeedKey(userId), '1');
  notifyLocalDataUpdated(recentStorageKey(userId));
}

export function loadRecentChatEntries(userId?: string | null) {
  const persisted = parsePersistedRecentEntries(userId);
  if (persisted.length > 0) {
    const filtered = persisted.filter((entry) => !isDemoRecentTitle(entry.title));
    if (filtered.length !== persisted.length) {
      writeRecentEntries(userId, filtered);
    }

    return filtered;
  }

  return [];
}

export function saveRecentChatEntries(userId: string | null | undefined, entries: RecentChatEntry[]) {
  writeRecentEntries(userId, entries);
}

export function upsertRecentChatEntry(
  userId: string | null | undefined,
  entry: {
    title: string;
    source?: RecentChatSource;
    projectId?: string;
    chatId?: string;
  },
) {
  const title = entry.title.trim();
  if (!title) {
    return;
  }

  const source: RecentChatSource = entry.source === 'project' ? 'project' : 'general';
  const projectId = source === 'project' ? entry.projectId?.trim() : undefined;
  const chatId = source === 'project' ? entry.chatId?.trim() : undefined;
  const now = new Date().toISOString();

  const persisted = parsePersistedRecentEntries(userId);
  const entryId = buildRecentEntryId({ title, source, projectId, chatId });

  const existingIndex = persisted.findIndex((item) => {
    if (source === 'project') {
      return item.source === 'project' && item.projectId === projectId && item.chatId === chatId;
    }

    return item.source === 'general' && item.title === title;
  });

  const nextEntry: RecentChatEntry = {
    id: entryId,
    title,
    source,
    projectId,
    chatId,
    updatedAt: now,
  };

  const nextEntries = existingIndex >= 0
    ? [nextEntry, ...persisted.slice(0, existingIndex), ...persisted.slice(existingIndex + 1)]
    : [nextEntry, ...persisted];

  writeRecentEntries(userId, nextEntries);
}

export function removeRecentChatsByProjectId(userId: string | null | undefined, projectId: string) {
  const normalizedProjectId = projectId.trim();
  if (!normalizedProjectId) {
    return;
  }

  const persisted = parsePersistedRecentEntries(userId);
  const filtered = persisted.filter((entry) => !(entry.source === 'project' && entry.projectId === normalizedProjectId));

  if (filtered.length === persisted.length) {
    return;
  }

  writeRecentEntries(userId, filtered);
}

export function removeRecentChatsByTitles(userId: string | null | undefined, titles: string[]) {
  if (titles.length === 0) {
    return;
  }

  const titleSet = new Set(titles.map((title) => title.trim()).filter(Boolean));
  if (titleSet.size === 0) {
    return;
  }

  const persisted = parsePersistedRecentEntries(userId);
  const filtered = persisted.filter((entry) => {
    if (!titleSet.has(entry.title)) {
      return true;
    }

    // Fallback title cleanup is intended for legacy title-only recents entries.
    return !entry.id.startsWith('legacy:');
  });

  if (filtered.length === persisted.length) {
    return;
  }

  writeRecentEntries(userId, filtered);
}

export function createChatTitleFromPrompt(prompt: string, maxLength = 70) {
  const compact = prompt
    .replace(/\s+/g, ' ')
    .replace(/^["'`\-\s]+|["'`\-\s]+$/g, '')
    .trim();

  if (!compact) {
    return 'New conversation';
  }

  if (compact.length <= maxLength) {
    return compact;
  }

  return `${compact.slice(0, maxLength).trimEnd()}...`;
}

function cleanTitleSource(value: string) {
  return value
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[`*_#>|\[\](){}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function createConversationTitleFromMessages(
  messages: Array<Pick<ChatMessage, 'role' | 'content'>>,
  maxLength = 70,
) {
  const userTurns = messages
    .filter((message) => message.role === 'user')
    .map((message) => cleanTitleSource(message.content))
    .filter((content) => content.length > 0);

  if (userTurns.length === 0) {
    return 'New conversation';
  }

  const conversationText = userTurns[0];
  const sentenceCandidate = conversationText
    .split(/(?<=[.!?])\s+|\n+/)
    .map((part) => part.trim())
    .find((part) => part.length >= 8) ?? conversationText;

  const compact = sentenceCandidate.replace(/\s+/g, ' ').trim();
  if (!compact) {
    return 'New conversation';
  }

  if (compact.length <= maxLength) {
    return compact;
  }

  const shortByWords = compact.split(' ').slice(0, 12).join(' ').trim();
  if (shortByWords.length <= maxLength) {
    return `${shortByWords}...`;
  }

  return `${shortByWords.slice(0, maxLength).trimEnd()}...`;
}

export function formatConversationTime(value?: string) {
  if (!value) {
    return '';
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '';
  }

  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function sortByUpdatedAtDesc(conversations: StoredChatConversation[]) {
  return [...conversations].sort((a, b) => {
    const left = Date.parse(a.updatedAt);
    const right = Date.parse(b.updatedAt);
    return right - left;
  });
}

function sanitizeMessage(item: unknown): ChatMessage | null {
  if (!item || typeof item !== 'object') {
    return null;
  }

  const candidate = item as Partial<ChatMessage>;
  if (!candidate.id || (candidate.role !== 'user' && candidate.role !== 'assistant') || !candidate.content) {
    return null;
  }

  return {
    id: String(candidate.id),
    role: candidate.role,
    content: String(candidate.content),
    createdAt: typeof candidate.createdAt === 'string' ? candidate.createdAt : undefined,
    time: typeof candidate.time === 'string' ? candidate.time : undefined,
  };
}

function sanitizeParticipant(item: unknown): StoredConversationParticipant | null {
  if (!item || typeof item !== 'object') {
    return null;
  }

  const candidate = item as Partial<StoredConversationParticipant>;
  const avatarKind = candidate.avatarKind;

  if (!candidate.name || (avatarKind !== 'logo' && avatarKind !== 'image' && avatarKind !== 'initials')) {
    return null;
  }

  return {
    name: String(candidate.name),
    avatarKind,
    avatarUrl: typeof candidate.avatarUrl === 'string' ? candidate.avatarUrl : undefined,
    initials: typeof candidate.initials === 'string' ? candidate.initials : undefined,
  };
}

function sanitizeParticipants(item: unknown): StoredConversationParticipants | undefined {
  if (!item || typeof item !== 'object') {
    return undefined;
  }

  const candidate = item as { user?: unknown; assistant?: unknown };
  const user = sanitizeParticipant(candidate.user);
  const assistant = sanitizeParticipant(candidate.assistant);

  if (!user || !assistant) {
    return undefined;
  }

  return { user, assistant };
}

function sanitizeConversation(item: unknown): StoredChatConversation | null {
  if (!item || typeof item !== 'object') {
    return null;
  }

  const candidate = item as Partial<StoredChatConversation>;
  if (!candidate.id || !candidate.title || !Array.isArray(candidate.messages)) {
    return null;
  }

  const messages = candidate.messages
    .map(sanitizeMessage)
    .filter((message): message is ChatMessage => Boolean(message));

  const createdAt = typeof candidate.createdAt === 'string' ? candidate.createdAt : new Date().toISOString();
  const updatedAt = typeof candidate.updatedAt === 'string' ? candidate.updatedAt : createdAt;

  return {
    id: String(candidate.id),
    title: String(candidate.title).trim() || 'New conversation',
    createdAt,
    updatedAt,
    messages,
    participants: sanitizeParticipants((candidate as { participants?: unknown }).participants),
  };
}

function syncLegacyRecentTitles(userId: string | null | undefined, conversations: StoredChatConversation[]) {
  if (typeof window === 'undefined') {
    return;
  }

  const generalEntries = sortByUpdatedAtDesc(conversations)
    .map((conversation) => ({
      id: buildRecentEntryId({ title: conversation.title, source: 'general' }),
      title: conversation.title,
      source: 'general' as const,
      updatedAt: conversation.updatedAt,
    }))
    .filter((entry) => entry.title.trim().length > 0)
    .slice(0, 100);

  const existingProjectEntries = parsePersistedRecentEntries(userId)
    .filter((entry) => entry.source === 'project')
    .slice(0, 100);

  writeRecentEntries(userId, [...generalEntries, ...existingProjectEntries].slice(0, 100));
}

export function loadStoredConversations(userId?: string | null): StoredChatConversation[] {
  if (typeof window === 'undefined') {
    return [];
  }

  try {
    const raw = window.localStorage.getItem(conversationStorageKey(userId));
    if (!raw) {
      return [];
    }

    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }

    const conversations = parsed
      .map(sanitizeConversation)
      .filter((conversation): conversation is StoredChatConversation => Boolean(conversation));

    const filteredConversations = conversations.filter((conversation) => !isDemoRecentTitle(conversation.title));
    if (filteredConversations.length !== conversations.length) {
      saveStoredConversations(userId, filteredConversations);
      return filteredConversations;
    }

    return sortByUpdatedAtDesc(filteredConversations);
  } catch {
    return [];
  }
}

export function saveStoredConversations(userId: string | null | undefined, conversations: StoredChatConversation[]) {
  if (typeof window === 'undefined') {
    return;
  }

  const sorted = sortByUpdatedAtDesc(conversations);
  window.localStorage.setItem(conversationStorageKey(userId), JSON.stringify(sorted));
  notifyLocalDataUpdated(conversationStorageKey(userId));
  syncLegacyRecentTitles(userId, sorted);
}

export function upsertStoredConversation(userId: string | null | undefined, conversation: StoredChatConversation) {
  const current = loadStoredConversations(userId);
  const index = current.findIndex((item) => item.id === conversation.id);

  const nextConversation: StoredChatConversation = {
    ...conversation,
    title: conversation.title.trim() || 'New conversation',
    updatedAt: conversation.updatedAt || new Date().toISOString(),
    messages: Array.isArray(conversation.messages) ? conversation.messages : [],
  };

  const next = index >= 0
    ? [...current.slice(0, index), nextConversation, ...current.slice(index + 1)]
    : [nextConversation, ...current];

  saveStoredConversations(userId, next);
  return sortByUpdatedAtDesc(next);
}

export function removeStoredConversationById(userId: string | null | undefined, conversationId: string) {
  const current = loadStoredConversations(userId);
  const index = current.findIndex((conversation) => conversation.id === conversationId);
  if (index < 0) {
    return false;
  }

  const next = [...current.slice(0, index), ...current.slice(index + 1)];
  saveStoredConversations(userId, next);
  return true;
}

export function removeStoredConversationByTitle(userId: string | null | undefined, chatTitle: string) {
  const current = loadStoredConversations(userId);
  const index = current.findIndex((conversation) => conversation.title === chatTitle);
  if (index < 0) {
    return false;
  }

  const next = [...current.slice(0, index), ...current.slice(index + 1)];
  saveStoredConversations(userId, next);
  return true;
}

export function renameStoredConversationByTitle(userId: string | null | undefined, chatTitle: string, nextTitle: string) {
  const normalizedTitle = nextTitle.trim();
  if (!normalizedTitle) {
    return false;
  }

  const current = loadStoredConversations(userId);
  const index = current.findIndex((conversation) => conversation.title === chatTitle);
  if (index < 0) {
    return false;
  }

  const target = current[index];
  const nextConversation: StoredChatConversation = {
    ...target,
    title: normalizedTitle,
    updatedAt: new Date().toISOString(),
  };

  const next = [...current.slice(0, index), nextConversation, ...current.slice(index + 1)];
  saveStoredConversations(userId, next);
  return true;
}

export function renameStoredConversationById(userId: string | null | undefined, conversationId: string, nextTitle: string) {
  const normalizedTitle = nextTitle.trim();
  if (!normalizedTitle) {
    return false;
  }

  const current = loadStoredConversations(userId);
  const index = current.findIndex((conversation) => conversation.id === conversationId);
  if (index < 0) {
    return false;
  }

  const target = current[index];
  const nextConversation: StoredChatConversation = {
    ...target,
    title: normalizedTitle,
    updatedAt: new Date().toISOString(),
  };

  const next = [...current.slice(0, index), nextConversation, ...current.slice(index + 1)];
  saveStoredConversations(userId, next);
  return true;
}

export function loadRecentChatTitles(userId?: string | null) {
  const conversations = loadStoredConversations(userId);
  if (conversations.length > 0) {
    return conversations
      .map((conversation) => conversation.title)
      .filter((title) => !isDemoRecentTitle(title));
  }

  const recentEntries = loadRecentChatEntries(userId);
  const titles = recentEntries.map((entry) => entry.title).filter((title) => title.trim().length > 0);
  return titles;
}

export function findChatTitleBySlug(chatTitles: string[], slug: string) {
  return chatTitles.find((title) => toChatSlug(title) === slug);
}

export function findConversationBySlug(conversations: StoredChatConversation[], slug: string) {
  return conversations.find((conversation) => toChatSlug(conversation.title) === slug);
}

export function findConversationById(conversations: StoredChatConversation[], conversationId: string) {
  return conversations.find((conversation) => conversation.id === conversationId);
}

export function buildChatMessages(chatTitle: string): ChatMessage[] {
  return [
    {
      id: 'msg-1',
      role: 'user',
      content: `Please help me with this topic: ${chatTitle}.`,
      time: '12:01 PM',
    },
    {
      id: 'msg-2',
      role: 'assistant',
      content: 'Sure. I will break this into practical steps and action items based on your current project context.',
      time: '12:02 PM',
    },
    {
      id: 'msg-3',
      role: 'assistant',
      content: `For ${chatTitle}, I suggest a quick plan: identify requirements, create tasks with reminders, and track progress in the project workspace.`,
      time: '12:03 PM',
    },
  ];
}
