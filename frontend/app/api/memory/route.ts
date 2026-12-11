const backendBaseUrl = (process.env.MANAS_API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8000').replace(/\/$/, '');

export async function GET(request: Request) {
  const authorization = request.headers.get('authorization');
  const url = new URL(request.url);
  const search = url.searchParams.toString();
  const targetUrl = search ? `${backendBaseUrl}/api/memory/?${search}` : `${backendBaseUrl}/api/memory/`;

  try {
    const upstream = await fetch(targetUrl, {
      method: 'GET',
      headers: {
        ...(authorization ? { Authorization: authorization } : {}),
      },
      cache: 'no-store',
    });

    const payload = await upstream.json().catch(() => ({ detail: 'Invalid response from backend memory service.' }));
    if (!upstream.ok) {
      return Response.json({ detail: payload?.detail ?? 'Backend memory request failed.', memories: [] }, { status: upstream.status });
    }

    return Response.json(payload);
  } catch {
    return Response.json({ detail: 'Unable to connect to backend memory service.', memories: [] }, { status: 502 });
  }
}

export async function POST(request: Request) {
  const authorization = request.headers.get('authorization');
  const body = await request.json().catch(() => ({}));

  try {
    const upstream = await fetch(`${backendBaseUrl}/api/memory/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(authorization ? { Authorization: authorization } : {}),
      },
      body: JSON.stringify(body),
      cache: 'no-store',
    });

    const payload = await upstream.json().catch(() => ({ detail: 'Invalid response from backend memory service.' }));
    if (!upstream.ok) {
      return Response.json({ detail: payload?.detail ?? 'Backend memory sync failed.', memories: [] }, { status: upstream.status });
    }

    return Response.json(payload);
  } catch {
    return Response.json({ detail: 'Unable to connect to backend memory service.', memories: [] }, { status: 502 });
  }
}
