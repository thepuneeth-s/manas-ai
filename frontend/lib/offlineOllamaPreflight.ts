export type OfflineOllamaPreflightResult = {
  ok: boolean;
  detail: string;
};

const FALLBACK_OFFLINE_OLLAMA_ERROR = 'Local Ollama is not reachable. Start Ollama and ensure it allows this origin (OLLAMA_ORIGINS).';

export async function checkOfflineOllamaPreflight(modelId: string): Promise<OfflineOllamaPreflightResult> {
  const requestedModel = modelId.trim();
  if (!requestedModel) {
    return {
      ok: false,
      detail: 'Offline Ollama model is missing. Select a local model in Settings and try again.',
    };
  }

  try {
    const response = await fetch(`/api/ollama/status?model=${encodeURIComponent(requestedModel)}`, {
      method: 'GET',
      cache: 'no-store',
    });

    const payload = await response.json().catch(() => ({} as { ok?: boolean; detail?: string }));
    const detail = typeof payload?.detail === 'string' && payload.detail.trim().length > 0
      ? payload.detail
      : FALLBACK_OFFLINE_OLLAMA_ERROR;

    if (!response.ok) {
      return { ok: false, detail };
    }

    if (payload?.ok !== true) {
      return { ok: false, detail };
    }

    return { ok: true, detail: 'Local Ollama is ready.' };
  } catch {
    return {
      ok: false,
      detail: FALLBACK_OFFLINE_OLLAMA_ERROR,
    };
  }
}
