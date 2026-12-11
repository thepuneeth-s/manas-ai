function backendBaseUrl() {
  return (process.env.MANAS_API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8000').replace(/\/$/, '');
}

export async function GET(request: Request) {
  const authorization = request.headers.get('authorization');
  const incoming = new URL(request.url);
  const connector = incoming.searchParams.get('connector') ?? 'both';
  const returnTo = incoming.searchParams.get('return_to') ?? '/customize';

  const target = new URL(`${backendBaseUrl()}/api/connectors/google/oauth/start`);
  target.searchParams.set('connector', connector);
  target.searchParams.set('return_to', returnTo);

  try {
    const upstream = await fetch(target.toString(), {
      method: 'GET',
      headers: {
        ...(authorization ? { Authorization: authorization } : {}),
      },
      cache: 'no-store',
    });

    const payload = await upstream.json().catch(() => ({ detail: 'Invalid response from connectors service.' }));
    if (!upstream.ok) {
      return Response.json({ detail: payload?.detail ?? 'Google OAuth start failed.' }, { status: upstream.status });
    }

    return Response.json(payload);
  } catch {
    return Response.json({ detail: 'Unable to connect to backend connectors service.' }, { status: 502 });
  }
}
