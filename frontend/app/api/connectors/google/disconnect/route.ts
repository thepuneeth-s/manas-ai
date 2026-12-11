function backendBaseUrl() {
  return (process.env.MANAS_API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8000').replace(/\/$/, '');
}

export async function POST(request: Request) {
  const authorization = request.headers.get('authorization');

  try {
    const upstream = await fetch(`${backendBaseUrl()}/api/connectors/google/disconnect`, {
      method: 'POST',
      headers: {
        ...(authorization ? { Authorization: authorization } : {}),
      },
      cache: 'no-store',
    });

    const payload = await upstream.json().catch(() => ({ detail: 'Invalid response from connectors service.' }));
    if (!upstream.ok) {
      return Response.json({ detail: payload?.detail ?? 'Unable to disconnect Google account.' }, { status: upstream.status });
    }

    return Response.json(payload);
  } catch {
    return Response.json({ detail: 'Unable to connect to backend connectors service.' }, { status: 502 });
  }
}
