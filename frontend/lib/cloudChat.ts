export type CloudProvider = 'openrouter' | 'groq';

export type CloudChatMessage = {
  role: 'user' | 'assistant' | 'system';
  content: string;
};

export type CloudChatOptions = {
  provider: CloudProvider;
  apiKey: string;
  model: string;
  messages: CloudChatMessage[];
};

export type CloudProviderOption = {
  id: CloudProvider;
  label: string;
  description: string;
  apiKeyUrl: string;
  baseUrl: string;
};

export const CLOUD_PROVIDER_OPTIONS: readonly CloudProviderOption[] = [
  {
    id: 'openrouter',
    label: 'OpenRouter',
    description: 'Broad OpenAI-compatible model access with BYOK.',
    apiKeyUrl: 'https://openrouter.ai/keys',
    baseUrl: 'https://openrouter.ai/api/v1',
  },
  {
    id: 'groq',
    label: 'Groq',
    description: 'Fast inference for supported open models.',
    apiKeyUrl: 'https://console.groq.com/keys',
    baseUrl: 'https://api.groq.com/openai/v1',
  },
] as const;

const OPENROUTER_MODEL_MAP: Record<string, string> = {
  'llama3.1:8b': 'meta-llama/llama-3.1-8b-instruct',
  'minimax-m2.5:cloud': 'minimax/minimax-m2.5',
  'glm-4.7:cloud': 'zai-org/glm-4.5',
  'kimi-k2.5:cloud': 'moonshotai/kimi-k2',
  'qwen2.5:7b': 'qwen/qwen-2.5-7b-instruct',
  'gemma4:cloud': 'google/gemma-2-9b-it',
  'mistral:7b': 'mistralai/mistral-7b-instruct',
};

const GROQ_MODEL_MAP: Record<string, string> = {
  'llama3.1:8b': 'llama-3.1-8b-instant',
  'qwen2.5:7b': 'qwen/qwen3-8b',
  'mistral:7b': 'mixtral-8x7b-32768',
};

export const resolveCloudModelId = (provider: CloudProvider, modelId: string) => {
  const normalized = modelId.trim();
  if (!normalized) {
    return '';
  }

  if (provider === 'groq') {
    return GROQ_MODEL_MAP[normalized] ?? '';
  }

  return OPENROUTER_MODEL_MAP[normalized] ?? '';
};

export const isCloudModelSupported = (provider: CloudProvider, modelId: string) => {
  return resolveCloudModelId(provider, modelId).trim().length > 0;
};

export const formatCloudErrorMessage = (error: unknown) => {
  const message = error instanceof Error ? error.message.trim() : '';
  const normalized = message.toLowerCase();

  if (normalized.includes('api key') || normalized.includes('unauthorized') || normalized.includes('invalid api key')) {
    return 'Your cloud API key is missing or invalid. Open Settings and paste a valid OpenRouter or Groq key.';
  }

  if (normalized.includes('rate limit') || normalized.includes('too many requests') || normalized.includes('429')) {
    return 'Your cloud provider rate limit was reached. Try again later or switch providers.';
  }

  if (normalized.includes('cors') || normalized.includes('origin') || normalized.includes('network')) {
    return 'The browser could not reach the cloud provider. Check your network and provider access settings.';
  }

  return message.length > 0 ? message : 'Unable to reach the cloud provider. Please try again.';
};

const extractCloudReply = (payload: unknown): string => {
  if (!payload || typeof payload !== 'object') {
    return '';
  }

  const choices = (payload as { choices?: unknown }).choices;
  if (Array.isArray(choices) && choices.length > 0) {
    const choice = choices[0];
    if (choice && typeof choice === 'object') {
      const message = (choice as { message?: unknown }).message;
      if (message && typeof message === 'object') {
        const content = (message as { content?: unknown }).content;
        if (typeof content === 'string' && content.trim()) {
          return content;
        }
      }
    }
  }

  const message = (payload as { message?: unknown }).message;
  if (message && typeof message === 'object') {
    const content = (message as { content?: unknown }).content;
    if (typeof content === 'string' && content.trim()) {
      return content;
    }
  }

  const output = (payload as { output?: unknown }).output;
  if (typeof output === 'string' && output.trim()) {
    return output;
  }

  return '';
};

export const sendCloudChat = async ({ provider, apiKey, model, messages }: CloudChatOptions): Promise<string> => {
  const resolvedModel = resolveCloudModelId(provider, model);
  if (!apiKey.trim()) {
    throw new Error('A cloud API key is required to use this model.');
  }

  if (!resolvedModel.trim()) {
    throw new Error('This cloud model is not available for the selected provider.');
  }

  const providerConfig = CLOUD_PROVIDER_OPTIONS.find((option) => option.id === provider);
  if (!providerConfig) {
    throw new Error('Unsupported cloud provider.');
  }

  const response = await fetch(`${providerConfig.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey.trim()}`,
      ...(provider === 'openrouter'
        ? {
            'HTTP-Referer': window.location.origin,
            'X-Title': 'Manas AI',
          }
        : {}),
    },
    body: JSON.stringify({
      model: resolvedModel,
      messages,
      stream: false,
    }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = (payload as { error?: unknown; message?: unknown; detail?: unknown }).error
      ?? (payload as { error?: unknown; message?: unknown; detail?: unknown }).message
      ?? (payload as { detail?: unknown }).detail;
    const message = typeof detail === 'string' && detail.trim().length > 0
      ? detail
      : `Cloud provider returned HTTP ${response.status}.`;
    throw new Error(message);
  }

  const reply = extractCloudReply(payload);
  if (!reply.trim()) {
    throw new Error('Cloud provider returned an empty response.');
  }

  return reply;
};
