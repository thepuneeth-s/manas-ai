import { supabase } from '@/lib/supabase';

export type ConnectorRuntimeState = {
  notifications: boolean;
  messages: boolean;
  gmail: boolean;
  'google-calendar': boolean;
};

async function buildAuthorizationHeader() {
  const sessionResult = supabase ? await supabase.auth.getSession() : null;
  const accessToken = sessionResult?.data.session?.access_token ?? '';

  return accessToken ? { Authorization: `Bearer ${accessToken}` } : {};
}

async function postJson(path: string, body: unknown) {
  const authHeader = await buildAuthorizationHeader();
  const headers: HeadersInit = {
    'Content-Type': 'application/json',
    ...authHeader,
  } as HeadersInit;

  const response = await fetch(path, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    cache: 'no-store',
  });

  const payload = await response.json().catch(() => ({}));
  return { response, payload };
}

async function getJson(path: string) {
  const authHeader = await buildAuthorizationHeader();
  const headers: HeadersInit = {
    ...authHeader,
  } as HeadersInit;

  const response = await fetch(path, {
    method: 'GET',
    headers,
    cache: 'no-store',
  });

  const payload = await response.json().catch(() => ({}));
  return { response, payload };
}

function normalizeConnectorRuntimeState(payload: unknown): ConnectorRuntimeState {
  const value = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
  return {
    notifications: Boolean(value.notifications),
    messages: Boolean(value.messages),
    gmail: Boolean(value.gmail),
    'google-calendar': Boolean(value['google-calendar'] ?? value.google_calendar),
  };
}

export async function fetchConnectorRuntimeState(): Promise<ConnectorRuntimeState> {
  const { response, payload } = await getJson('/api/connectors/state');
  if (!response.ok) {
    throw new Error(String((payload as { detail?: unknown })?.detail || 'Unable to fetch connector runtime state.'));
  }

  return normalizeConnectorRuntimeState(payload);
}

export async function syncConnectorRuntimeState(state: ConnectorRuntimeState) {
  return postJson('/api/connectors/state', state);
}