export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const authorization = request.headers.get('authorization');

  const backendBaseUrl = (process.env.MANAS_API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8000').replace(/\/$/, '');

  try {
    const upstream = await fetch(`${backendBaseUrl}/api/chat/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(authorization ? { Authorization: authorization } : {}),
      },
      body: JSON.stringify(body),
      cache: 'no-store',
    });

    const payload = await upstream.json().catch(() => ({
      detail: 'Invalid response from backend chat service.',
    }));

    if (!upstream.ok) {
      return Response.json(
        {
          detail: payload?.detail ?? 'Backend chat request failed.',
        },
        {
          status: upstream.status,
        }
      );
    }

    return Response.json(payload);
  } catch {
    return Response.json(
      {
        detail: 'Unable to connect to backend chat service.',
      },
      {
        status: 502,
      }
    );
  }
}
