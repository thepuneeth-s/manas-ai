import { notifyLocalDataUpdated } from '@/lib/localDataEvents';

const REMINDER_STORAGE_KEY = 'manas:reminders:v1';

type StoredReminder = {
  id: string;
  title: string;
  description: string;
  dueAt: string;
  priority: 'low' | 'medium' | 'high';
  repeat: 'none' | 'daily' | 'weekly' | 'monthly';
  status: 'scheduled' | 'completed';
  source: 'manual' | 'ai-scheduled';
  topicTags: string[];
  notificationChannels: Array<'in-app' | 'push' | 'email'>;
  minutesBefore: number;
  smartSchedule: boolean;
  conversationSnippet?: string;
  createdAt: string;
};

type AutoReminderInput = {
  userMessage: string;
  assistantReply?: string;
};

type AutoReminderResult = {
  created: boolean;
  reason?: string;
};

function safeParseReminders(raw: string | null): StoredReminder[] {
  if (!raw) {
    return [];
  }

  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed
      .filter((item): item is StoredReminder => {
        if (!item || typeof item !== 'object') {
          return false;
        }

        const candidate = item as Partial<StoredReminder>;
        return typeof candidate.id === 'string'
          && typeof candidate.title === 'string'
          && typeof candidate.dueAt === 'string'
          && (candidate.status === 'scheduled' || candidate.status === 'completed');
      })
      .map((item) => ({
        ...item,
        description: typeof item.description === 'string' ? item.description : '',
        topicTags: Array.isArray(item.topicTags) ? item.topicTags.filter((tag): tag is string => typeof tag === 'string') : [],
        notificationChannels: Array.isArray(item.notificationChannels)
          ? item.notificationChannels.filter((channel): channel is 'in-app' | 'push' | 'email' => channel === 'in-app' || channel === 'push' || channel === 'email')
          : ['in-app'],
        minutesBefore: typeof item.minutesBefore === 'number' ? item.minutesBefore : 15,
      }));
  } catch {
    return [];
  }
}

function compactText(value: string, maxLength: number): string {
  const compact = value.replace(/\s+/g, ' ').trim();
  if (compact.length <= maxLength) {
    return compact;
  }

  return `${compact.slice(0, maxLength).trimEnd()}...`;
}

function normalizeHourWithContext(hour: number, normalized: string): number {
  if (hour >= 13) {
    return hour;
  }

  if (hour === 12) {
    if (/\b(midnight|night)\b/.test(normalized) || (/\b(birthday|anniversary)\b/.test(normalized) && /\b(wish|wishes)\b/.test(normalized))) {
      return 0;
    }

    if (/\b(noon|afternoon)\b/.test(normalized)) {
      return 12;
    }

    return 12;
  }

  if (/\b(evening|night|tonight|afternoon)\b/.test(normalized)) {
    return hour + 12;
  }

  if (/\b(morning|am)\b/.test(normalized)) {
    return hour;
  }

  return hour;
}

function parseExplicitTime(message: string): { hour: number; minute: number } | null {
  const normalized = message.toLowerCase();

  if (/\bmidnight\b/.test(normalized)) {
    return { hour: 0, minute: 0 };
  }

  if (/\bnoon\b/.test(normalized)) {
    return { hour: 12, minute: 0 };
  }

  const timeMatch = normalized.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/);
  if (timeMatch) {
    let hour = Number(timeMatch[1]);
    const minute = Number(timeMatch[2] ?? 0);
    const meridian = timeMatch[3];

    if (meridian === 'pm' && hour < 12) {
      hour += 12;
    }
    if (meridian === 'am' && hour === 12) {
      hour = 0;
    }

    if (Number.isFinite(hour) && Number.isFinite(minute)) {
      return { hour, minute };
    }
  }

  const oclockMatch = normalized.match(/\b(\d{1,2})\s*o'?clock\b/);
  const atMatch = normalized.match(/\b(?:at|by)\s*(\d{1,2})(?::(\d{2}))?\b/);
  const fallbackMatch = oclockMatch ?? atMatch;
  if (fallbackMatch) {
    const hourRaw = Number(fallbackMatch[1]);
    const minuteRaw = Number(fallbackMatch[2] ?? 0);
    if (Number.isFinite(hourRaw) && hourRaw >= 1 && hourRaw <= 12 && Number.isFinite(minuteRaw)) {
      const hour = normalizeHourWithContext(hourRaw, normalized);
      return { hour, minute: minuteRaw };
    }
  }

  return null;
}

function inferDueAt(message: string): string | null {
  const normalized = message.toLowerCase();
  const now = new Date();
  const explicitTime = parseExplicitTime(normalized);
  const hasTomorrow = /\btomorrow\b|\bnext day\b/.test(normalized);
  const hasToday = /\btoday\b|\btonight\b|\bthis evening\b/.test(normalized);
  const hasNextWeek = /\bnext week\b|\bweekly\b/.test(normalized);

  const afterHoursMatch = normalized.match(/\bafter\s+(\d{1,2})\s*(hour|hours|hr|hrs)\b/);
  if (afterHoursMatch) {
    const hours = Number(afterHoursMatch[1]);
    if (Number.isFinite(hours) && hours > 0) {
      return new Date(now.getTime() + hours * 60 * 60 * 1000).toISOString();
    }
  }

  if (explicitTime) {
    const due = new Date(now);
    if (hasNextWeek) {
      due.setDate(now.getDate() + 7);
    } else if (hasTomorrow) {
      due.setDate(now.getDate() + 1);
    } else if (hasToday) {
      due.setDate(now.getDate());
    }

    due.setHours(explicitTime.hour, explicitTime.minute, 0, 0);

    if (!hasTomorrow && !hasNextWeek && due.getTime() <= now.getTime() + 60 * 1000) {
      due.setDate(due.getDate() + 1);
    }

    return due.toISOString();
  }

  if (hasTomorrow) {
    const due = new Date(now);
    due.setDate(now.getDate() + 1);
    due.setHours(8, 0, 0, 0);
    return due.toISOString();
  }

  if (hasToday || /\basap\b/.test(normalized)) {
    return new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString();
  }

  if (hasNextWeek) {
    const due = new Date(now);
    due.setDate(now.getDate() + 7);
    due.setHours(9, 0, 0, 0);
    return due.toISOString();
  }

  return null;
}

function inferPriority(message: string): 'low' | 'medium' | 'high' {
  const normalized = message.toLowerCase();

  if (/\bexam\b|\btest\b|\binterview\b|\bdeadline\b|\burgent\b|\bimportant\b|\bbirthday\b|\banniversary\b/.test(normalized)) {
    return 'high';
  }

  if (/\bmeeting\b|\bplan\b|\bpractice\b|\breview\b|\bstudy\b/.test(normalized)) {
    return 'medium';
  }

  return 'low';
}

function inferTags(message: string): string[] {
  const words = message
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length >= 4)
    .slice(0, 4);

  return Array.from(new Set(words));
}

function inferTitle(message: string): string {
  const normalized = message.toLowerCase();

  if (/\bbirthday\b/.test(normalized)) {
    return 'Birthday wish reminder';
  }

  if (/\banniversary\b/.test(normalized)) {
    return 'Anniversary reminder';
  }

  if (/\bexam\b|\btest\b/.test(normalized)) {
    return 'Exam preparation reminder';
  }

  if (/\bmeeting\b/.test(normalized)) {
    return 'Meeting preparation reminder';
  }

  if (/\bdeadline\b|\bsubmission\b/.test(normalized)) {
    return 'Deadline follow-up reminder';
  }

  const compact = compactText(message, 80);
  const cleaned = compact.replace(/^\W+|\W+$/g, '');
  return cleaned ? `Reminder: ${cleaned}` : 'AI follow-up reminder';
}

function buildDescription(userMessage: string, assistantReply?: string): string {
  const assistantSnippet = compactText(assistantReply || '', 180);
  if (assistantSnippet) {
    return `Based on your chat: ${assistantSnippet}`;
  }

  return `Based on your chat topic: ${compactText(userMessage, 140)}`;
}

function canInferReminder(message: string): boolean {
  const normalized = message.toLowerCase();
  return /\b(remind|remember|alert|notify|ping|exam|test|deadline|submission|meeting|study|practice|birthday|anniversary|wish|tomorrow|today|tonight|next week)\b/.test(normalized);
}

export function autoCreateReminderFromConversation(input: AutoReminderInput): AutoReminderResult {
  if (typeof window === 'undefined') {
    return { created: false, reason: 'window-unavailable' };
  }

  const userMessage = compactText(input.userMessage || '', 500);
  if (!userMessage) {
    return { created: false, reason: 'empty-message' };
  }

  if (!canInferReminder(userMessage)) {
    return { created: false, reason: 'no-reminder-intent' };
  }

  const dueAt = inferDueAt(userMessage);
  if (!dueAt) {
    return { created: false, reason: 'no-due-time' };
  }

  const existing = safeParseReminders(window.localStorage.getItem(REMINDER_STORAGE_KEY));
  const title = inferTitle(userMessage);

  const hasDuplicate = existing.some((item) => {
    if (item.status !== 'scheduled') {
      return false;
    }

    const existingTitle = item.title.trim().toLowerCase();
    if (existingTitle !== title.trim().toLowerCase()) {
      return false;
    }

    const existingDue = Date.parse(item.dueAt);
    const nextDue = Date.parse(dueAt);
    if (!Number.isFinite(existingDue) || !Number.isFinite(nextDue)) {
      return false;
    }

    return Math.abs(existingDue - nextDue) <= 2 * 60 * 60 * 1000;
  });

  if (hasDuplicate) {
    return { created: false, reason: 'duplicate' };
  }

  const now = new Date().toISOString();
  const reminder: StoredReminder = {
    id: `rm-auto-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title,
    description: buildDescription(userMessage, input.assistantReply),
    dueAt,
    priority: inferPriority(userMessage),
    repeat: 'none',
    status: 'scheduled',
    source: 'ai-scheduled',
    topicTags: inferTags(userMessage),
    notificationChannels: ['in-app', 'push', 'email'],
    minutesBefore: 30,
    smartSchedule: true,
    conversationSnippet: userMessage,
    createdAt: now,
  };

  window.localStorage.setItem(REMINDER_STORAGE_KEY, JSON.stringify([reminder, ...existing]));
  notifyLocalDataUpdated(REMINDER_STORAGE_KEY);

  return { created: true };
}