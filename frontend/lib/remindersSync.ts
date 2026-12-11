import { supabase } from '@/lib/supabase';

type ReminderSyncPayload = {
  reminders: Array<{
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
  }>;
  timezone?: string;
};

async function buildAuthorizationHeader() {
  const sessionResult = supabase ? await supabase.auth.getSession() : null;
  const accessToken = sessionResult?.data.session?.access_token ?? '';

  return accessToken ? { Authorization: `Bearer ${accessToken}` } : {};
}

export async function syncRemindersSnapshot(payload: ReminderSyncPayload) {
  const authHeader = await buildAuthorizationHeader();
  const response = await fetch('/api/reminders', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeader,
    } as HeadersInit,
    body: JSON.stringify(payload),
    cache: 'no-store',
  });

  const data = await response.json().catch(() => ({}));
  return { response, payload: data };
}