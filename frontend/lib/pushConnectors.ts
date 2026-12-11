import { supabase } from '@/lib/supabase';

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

export async function registerPushDeviceToken(payload: {
  device_token: string;
  device_platform: string;
  timezone?: string;
  user_agent?: string;
  device_label?: string;
}) {
  return postJson('/api/connectors/notifications/register-device', payload);
}

export async function unregisterPushDeviceToken(payload: {
  device_token: string;
}) {
  return postJson('/api/connectors/notifications/unregister-device', payload);
}

export async function sendRealtimePushNotification(payload: {
  title: string;
  body: string;
  data?: Record<string, string>;
}) {
  return postJson('/api/connectors/notifications/push', payload);
}
