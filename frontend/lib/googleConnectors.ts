import { supabase } from '@/lib/supabase';

export type GoogleConnectorStatus = {
  connected: boolean;
  account_email?: string | null;
  scopes?: string[];
  needs_reconnect?: boolean;
};

async function buildAuthorizationHeader() {
  const sessionResult = supabase ? await supabase.auth.getSession() : null;
  const accessToken = sessionResult?.data.session?.access_token ?? '';

  return accessToken ? { Authorization: `Bearer ${accessToken}` } : {};
}

async function postJson(path: string, body: unknown) {
  const authHeader = await buildAuthorizationHeader();
  const response = await fetch(path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeader,
    } as HeadersInit,
    body: JSON.stringify(body),
    cache: 'no-store',
  });

  const payload = await response.json().catch(() => ({}));
  return { response, payload };
}

async function getJson(path: string) {
  const authHeader = await buildAuthorizationHeader();
  const response = await fetch(path, {
    method: 'GET',
    headers: {
      ...authHeader,
    } as HeadersInit,
    cache: 'no-store',
  });

  const payload = await response.json().catch(() => ({}));
  return { response, payload };
}

export async function startGoogleConnectorOAuth(connector: 'gmail' | 'google-calendar' | 'both', returnTo = '/customize') {
  const target = new URL('/api/connectors/google/oauth/start', window.location.origin);
  target.searchParams.set('connector', connector);
  target.searchParams.set('return_to', returnTo);

  const { response, payload } = await getJson(target.toString());
  if (!response.ok) {
    throw new Error(String(payload?.detail || 'Unable to start Google OAuth flow.'));
  }

  const authUrl = String(payload?.auth_url || '').trim();
  if (!authUrl) {
    throw new Error('Google OAuth URL was not returned by server.');
  }

  return authUrl;
}

export async function fetchGoogleConnectorStatus(): Promise<GoogleConnectorStatus> {
  const { response, payload } = await getJson('/api/connectors/google/status');
  if (!response.ok) {
    throw new Error(String(payload?.detail || 'Unable to fetch Google connector status.'));
  }

  return {
    connected: Boolean(payload?.connected),
    account_email: typeof payload?.account_email === 'string' ? payload.account_email : null,
    scopes: Array.isArray(payload?.scopes) ? payload.scopes.filter((item: unknown): item is string => typeof item === 'string') : [],
    needs_reconnect: Boolean(payload?.needs_reconnect),
  };
}

export async function disconnectGoogleConnectorAccount() {
  const { response, payload } = await postJson('/api/connectors/google/disconnect', {});
  if (!response.ok) {
    throw new Error(String(payload?.detail || 'Unable to disconnect Google connector account.'));
  }
}

export async function sendGmailAutoSummary(payload: {
  summary: string;
  conversations_count: number;
  reminders_count: number;
  latest_conversation_title: string;
  latest_user_message?: string;
  latest_assistant_reply?: string;
  user_timezone?: string;
}) {
  return postJson('/api/connectors/gmail/auto-summary', payload);
}

export async function syncCalendarReminders(payload: {
  reminders: Array<{ id: string; title: string; due_at: string; description?: string }>;
  timezone?: string;
}) {
  return postJson('/api/connectors/calendar/sync-reminders', payload);
}
