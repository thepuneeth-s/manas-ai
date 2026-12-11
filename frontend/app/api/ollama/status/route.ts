export async function GET(request: Request) {
  const backendBaseUrl = (process.env.MANAS_API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8000').replace(/\/$/, '');
  const { searchParams } = new URL(request.url);
  const model = searchParams.get('model')?.trim() ?? '';

  if (!model) {
    return Response.json({ detail: 'Model is required.' }, { status: 400 });
  }

  try {
    const upstream = await fetch(`${backendBaseUrl}/api/ollama/status?model=${encodeURIComponent(model)}`, {
      method: 'GET',
      cache: 'no-store',
    });

    const payload = await upstream.json().catch(() => ({ detail: 'Invalid response from backend Ollama service.' }));

    if (!upstream.ok) {
      return Response.json(
        {
          detail: payload?.detail ?? 'Backend Ollama status request failed.',
        },
        {
          status: upstream.status,
        },
      );
    }

    return Response.json(payload);
  } catch {
    return Response.json(
      {
        detail: 'Unable to connect to backend Ollama service.',
      },
      {
        status: 502,
      },
    );
  }
}
