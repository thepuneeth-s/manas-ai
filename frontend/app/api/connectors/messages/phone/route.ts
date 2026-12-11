function backendBaseUrl() {
  return (process.env.MANAS_API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8000').replace(/\/$/, '');
}

async function proxy(request: Request, method: string) {
  const authorization = request.headers.get('authorization');
  const body = method === 'POST' ? await request.json().catch(() => ({})) : undefined;

  try {
    const upstream = await fetch(`${backendBaseUrl()}/api/connectors/messages/phone`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(authorization ? { Authorization: authorization } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });

    const payload = await upstream.json().catch(() => ({ detail: 'Invalid response from connectors service.' }));
    if (!upstream.ok) {
      return Response.json({ detail: payload?.detail ?? 'Unable to update SMS connector.' }, { status: upstream.status });
    }

    return Response.json(payload);
  } catch {
    return Response.json({ detail: 'Unable to connect to backend connectors service.' }, { status: 502 });
  }
}

export async function GET(request: Request) {
  return proxy(request, 'GET');
}

export async function POST(request: Request) {
  return proxy(request, 'POST');
}

export async function DELETE(request: Request) {
  return proxy(request, 'DELETE');
}
