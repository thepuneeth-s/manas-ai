import { supabase } from '@/lib/supabase';

type MessagePhonePayload = {
  configured?: boolean;
  masked_phone_number?: string | null;
  detail?: string;
};

async function buildAuthorizationHeader() {
  const sessionResult = supabase ? await supabase.auth.getSession() : null;
  const accessToken = sessionResult?.data.session?.access_token ?? '';

  return accessToken ? { Authorization: `Bearer ${accessToken}` } : {};
}

async function requestJson(path: string, init: RequestInit) {
  const authHeader = await buildAuthorizationHeader();
  const response = await fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
      ...authHeader,
    } as HeadersInit,
    cache: 'no-store',
  });

  const payload = (await response.json().catch(() => ({}))) as MessagePhonePayload;
  return { response, payload };
}

export async function fetchMessagePhone() {
  const authHeader = await buildAuthorizationHeader();
  const response = await fetch('/api/connectors/messages/phone', {
    method: 'GET',
    headers: {
      ...authHeader,
    } as HeadersInit,
    cache: 'no-store',
  });

  const payload = (await response.json().catch(() => ({}))) as MessagePhonePayload;
  return { response, payload };
}

export async function storeMessagePhone(phoneNumber: string) {
  return requestJson('/api/connectors/messages/phone', {
    method: 'POST',
    body: JSON.stringify({ phone_number: phoneNumber }),
  });
}

export async function removeMessagePhone() {
  return requestJson('/api/connectors/messages/phone', {
    method: 'DELETE',
  });
}
