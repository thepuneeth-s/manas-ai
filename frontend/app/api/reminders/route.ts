function backendBaseUrl() {
  return (process.env.MANAS_API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8000').replace(/\/$/, '');
}

export async function GET(request: Request) {
  const authorization = request.headers.get('authorization');

  try {
    const upstream = await fetch(`${backendBaseUrl()}/api/reminders/`, {
      method: 'GET',
      headers: {
        ...(authorization ? { Authorization: authorization } : {}),
      },
      cache: 'no-store',
    });

    const payload = await upstream.json().catch(() => ({ detail: 'Invalid response from reminders service.' }));
    if (!upstream.ok) {
      return Response.json({ detail: payload?.detail ?? 'Unable to fetch reminders.' }, { status: upstream.status });
    }

    return Response.json(payload);
  } catch {
    return Response.json({ detail: 'Unable to connect to backend reminders service.' }, { status: 502 });
  }
}

export async function POST(request: Request) {
  const authorization = request.headers.get('authorization');
  const body = await request.json().catch(() => ({}));

  try {
    const upstream = await fetch(`${backendBaseUrl()}/api/reminders/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(authorization ? { Authorization: authorization } : {}),
      },
      body: JSON.stringify(body),
      cache: 'no-store',
    });

    const payload = await upstream.json().catch(() => ({ detail: 'Invalid response from reminders service.' }));
    if (!upstream.ok) {
      return Response.json({ detail: payload?.detail ?? 'Unable to sync reminders.' }, { status: upstream.status });
    }

    return Response.json(payload);
  } catch {
    return Response.json({ detail: 'Unable to connect to backend reminders service.' }, { status: 502 });
  }
}
