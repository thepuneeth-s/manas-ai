import type { ChatMessage } from '@/types/chat.types';

export type LocalOllamaIssue = 'not-running' | 'model-missing';

export type LocalOllamaCheck = {
  ok: boolean;
  issue?: LocalOllamaIssue;
  models: string[];
  error?: string;
};

export type LocalOllamaChatMessage = {
  role: 'user' | 'assistant';
  content: string;
};

type LocalOllamaChatOptions = {
  model: string;
  messages: LocalOllamaChatMessage[];
};

const LOCAL_OLLAMA_BASE_URL = 'http://localhost:11434';
const DEFAULT_HISTORY_LIMIT = 12;

export const normalizeOllamaModelId = (value: string) => value.trim().toLowerCase();

const extractModelNames = (payload: unknown): string[] => {
  if (!payload || typeof payload !== 'object') {
    return [];
  }

  const models = (payload as { models?: unknown }).models;
  if (!Array.isArray(models)) {
    return [];
  }

  const names: string[] = [];
  for (const model of models) {
    if (typeof model === 'string') {
      names.push(model);
      continue;
    }

    if (model && typeof model === 'object') {
      const name = (model as { name?: unknown }).name;
      if (typeof name === 'string' && name.trim()) {
        names.push(name);
      }
    }
  }

  return names;
};

const normalizeErrorMessage = (error: unknown) => {
  if (error instanceof Error) {
    const message = error.message.trim();
    if (message.length > 0) {
      return message;
    }
  }

  return 'Unable to reach local Ollama. Make sure Ollama is installed, running, and allows this site via OLLAMA_ORIGINS.';
};

export const formatLocalOllamaErrorMessage = (error: unknown) => {
  const base = normalizeErrorMessage(error);
  const normalized = base.toLowerCase();
  if (normalized.includes('cors') || normalized.includes('origin')) {
    return 'Browser blocked the local Ollama request. Add your site to OLLAMA_ORIGINS and restart Ollama.';
  }

  if (normalized.includes('failed to fetch') || normalized.includes('network')) {
    return 'Unable to reach local Ollama. If it is running, add your site to OLLAMA_ORIGINS and restart Ollama.';
  }

  return base;
};

export const fetchLocalOllamaModels = async (): Promise<string[]> => {
  const response = await fetch('/api/ollama?provider=offline-ollama', {
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(`Local Ollama returned HTTP ${response.status}.`);
  }

  const payload = await response.json().catch(() => ({}));
  return extractModelNames(payload);
};

export const checkLocalOllamaReady = async (modelId: string): Promise<LocalOllamaCheck> => {
  try {
    const models = await fetchLocalOllamaModels();
    const normalizedRequestedModel = normalizeOllamaModelId(modelId);
    const installedModels = new Set(models.map(normalizeOllamaModelId));
    if (!installedModels.has(normalizedRequestedModel)) {
      return { ok: false, issue: 'model-missing', models };
    }
    return { ok: true, models };
  } catch (error) {
    return { ok: false, issue: 'not-running', models: [], error: formatLocalOllamaErrorMessage(error) };
  }
};

export const buildLocalOllamaMessages = (
  messages: Array<ChatMessage | LocalOllamaChatMessage>,
  overrideLastUserMessage?: string,
  maxHistory: number = DEFAULT_HISTORY_LIMIT,
): LocalOllamaChatMessage[] => {
  const trimmed = messages.slice(-maxHistory);
  return trimmed.map((message, index) => ({
    role: message.role,
    content: overrideLastUserMessage && index === trimmed.length - 1 && message.role === 'user'
      ? overrideLastUserMessage
      : message.content,
  }));
};

const parseOllamaResponse = (payload: unknown): string => {
  if (!payload || typeof payload !== 'object') {
    return '';
  }

  const message = (payload as { message?: unknown }).message;
  if (message && typeof message === 'object') {
    const content = (message as { content?: unknown }).content;
    if (typeof content === 'string' && content.trim()) {
      return content;
    }
  }

  const responseText = (payload as { response?: unknown }).response;
  if (typeof responseText === 'string' && responseText.trim()) {
    return responseText;
  }

  const choices = (payload as { choices?: unknown }).choices;
  if (Array.isArray(choices) && choices.length > 0) {
    const choice = choices[0];
    if (choice && typeof choice === 'object') {
      const choiceMessage = (choice as { message?: unknown }).message;
      if (choiceMessage && typeof choiceMessage === 'object') {
        const choiceContent = (choiceMessage as { content?: unknown }).content;
        if (typeof choiceContent === 'string' && choiceContent.trim()) {
          return choiceContent;
        }
      }
    }
  }

  return '';
};

export const sendLocalOllamaChat = async ({ model, messages }: LocalOllamaChatOptions): Promise<string> => {
  const response = await fetch(`${LOCAL_OLLAMA_BASE_URL}/api/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      messages,
      stream: false,
    }),
  });

  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    const detail = (payload as { error?: unknown; detail?: unknown }).error ?? (payload as { detail?: unknown }).detail;
    const message = typeof detail === 'string' && detail.trim().length > 0
      ? detail
      : `Local Ollama returned HTTP ${response.status}.`;
    throw new Error(message);
  }

  const reply = parseOllamaResponse(payload);
  if (!reply.trim()) {
    throw new Error('Local Ollama returned an empty response.');
  }

  return reply;
};

export const pullLocalOllamaModel = async (model: string): Promise<string> => {
  const response = await fetch(`${LOCAL_OLLAMA_BASE_URL}/api/pull`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: model,
      stream: false,
    }),
  });

  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    const detail = (payload as { error?: unknown; detail?: unknown }).error ?? (payload as { detail?: unknown }).detail;
    const message = typeof detail === 'string' && detail.trim().length > 0
      ? detail
      : `Local Ollama returned HTTP ${response.status}.`;
    throw new Error(message);
  }

  if (payload && typeof payload === 'object') {
    const status = (payload as { status?: unknown }).status;
    if (typeof status === 'string' && status.trim().length > 0) {
      return status;
    }
  }

  return 'ok';
};
