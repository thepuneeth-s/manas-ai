import { notifyLocalDataUpdated } from '@/lib/localDataEvents';

export type RuntimeMode = 'online' | 'offline';
export type OnlineProvider = 'gemini' | 'ollama-cloud' | 'manas-ai';

export type RuntimeSettings = {
  mode: RuntimeMode;
  language: string;
  onlineProvider: OnlineProvider;
  geminiApiKey: string;
  ollamaCloudApiKey: string;
  onlineGeminiModel: string;
  onlineOllamaModel: string;
  onlineManasModel: string;
  offlineOllamaModel: string;
};

export const SUPPORTED_LANGUAGES = [
  'English',
  'Kannada',
  'Telugu',
  'Tamil',
  'Hindi',
] as const;

export const GEMINI_MODEL_OPTIONS = [
  {
    id: 'gemini-3.1-pro',
    label: 'Gemini 3.1 Pro',
    description: 'Max capability for hardest tasks.',
  },
  {
    id: 'gemini-2.5-pro',
    label: 'Gemini 2.5 Pro',
    description: 'Deep reasoning for complex coding.',
  },
  {
    id: 'gemini-2.5-flash',
    label: 'Gemini 2.5 Flash',
    description: 'Balanced quality, speed, and cost.',
  },
  {
    id: 'gemini-2.0-flash',
    label: 'Gemini 2.0 Flash',
    description: 'Fast default for daily tasks.',
  },
] as const;

export const GEMINI_MODELS = GEMINI_MODEL_OPTIONS.map((option) => option.id);
export const OLLAMA_CLOUD_MODEL_OPTIONS = [
  {
    id: 'llama3.1:8b',
    label: 'Llama 3.1 8B',
    description: 'Best overall local-cloud balance.',
  },
  {
    id: 'minimax-m2.5:cloud',
    label: 'MiniMax M2.5 Cloud',
    description: 'Balanced cloud model for chat.',
  },
  {
    id: 'glm-4.7:cloud',
    label: 'GLM 4.7 Cloud',
    description: 'Strong reasoning with structured output.',
  },
  {
    id: 'kimi-k2.5:cloud',
    label: 'Kimi K2.5 Cloud',
    description: 'Great for long answers and planning.',
  },
  {
    id: 'qwen2.5:7b',
    label: 'Qwen 2.5 7B',
    description: 'Efficient model with solid reasoning.',
  },
  {
    id: 'gemma4:cloud',
    label: 'Gemma 4 Cloud',
    description: 'Clean responses with good reasoning.',
  },
  {
    id: 'mistral:7b',
    label: 'Mistral 7B',
    description: 'Fast and lightweight cloud option.',
  },
] as const;

export const OLLAMA_CLOUD_MODELS = OLLAMA_CLOUD_MODEL_OPTIONS.map((option) => option.id);
export const MANAS_AI_MODEL_OPTIONS = [
  {
    id: 'Fast',
    label: 'Fast',
    description: 'Quick answers.',
  },
  {
    id: 'Thinking',
    label: 'Thinking',
    description: 'Handles complex prompts.',
  },
  {
    id: 'Pro',
    label: 'Pro',
    description: 'Best for advanced math and code.',
  },
  {
    id: 'Jnanas 3',
    label: 'Jnanas 3',
    description: 'Deep reasoning and research mode.',
  },
] as const;

export const MANAS_AI_MODELS = MANAS_AI_MODEL_OPTIONS.map((option) => option.id);
export const OFFLINE_OLLAMA_MODEL_OPTIONS = [
  {
    id: 'qwen3.5:latest',
    label: 'Qwen 3.5 Latest',
    description: 'Strong local reasoning quality.',
  },
  {
    id: 'qwen3.5:9b',
    label: 'Qwen 3.5 9B',
    description: 'Higher-quality local model for deep prompts.',
  },
  {
    id: 'gemma4:e2b',
    label: 'Gemma 4 E2B',
    description: 'Gemma 4 local variant for instruction tasks.',
  },
  {
    id: 'ministral-3:8b',
    label: 'Ministral 3 8B',
    description: 'Balanced local model for planning and chat.',
  },
  {
    id: 'devstral:latest',
    label: 'Devstral Latest',
    description: 'High-capability local model for coding workflows.',
  },
  {
    id: 'devstral-small-2:24b',
    label: 'Devstral Small 2 24B',
    description: 'Advanced local coding model with stronger depth.',
  },
  {
    id: 'qwen3-vl:8b',
    label: 'Qwen 3 VL 8B',
    description: 'Vision-capable local model for multimodal tasks.',
  },
  {
    id: 'glm-4.7-flash:latest',
    label: 'GLM 4.7 Flash',
    description: 'Fast local model for rapid completion cycles.',
  },
  {
    id: 'gemma4:latest',
    label: 'Gemma 4 Latest',
    description: 'Latest Gemma 4 for local reasoning.',
  },
  {
    id: 'llama3.2:3b',
    label: 'Llama 3.2 3B',
    description: 'Lightweight local daily model.',
  },
  {
    id: 'phi3:mini',
    label: 'Phi 3 Mini',
    description: 'Efficient local option for short tasks.',
  },
  {
    id: 'gemma2:2b',
    label: 'Gemma 2 2B',
    description: 'Compact local model for simple chat.',
  },
] as const;

export const OFFLINE_OLLAMA_MODELS = OFFLINE_OLLAMA_MODEL_OPTIONS.map((option) => option.id);

const DEFAULT_GEMINI_MODEL = 'gemini-2.0-flash';

export const DEFAULT_RUNTIME_SETTINGS: RuntimeSettings = {
  mode: 'online',
  language: 'English',
  onlineProvider: 'manas-ai',
  geminiApiKey: '',
  ollamaCloudApiKey: '',
  onlineGeminiModel: DEFAULT_GEMINI_MODEL,
  onlineOllamaModel: OLLAMA_CLOUD_MODELS[0],
  onlineManasModel: MANAS_AI_MODELS[0],
  offlineOllamaModel: OFFLINE_OLLAMA_MODELS[0],
};

export const runtimeSettingsStorageKey = (userId: string | null) => `manas:runtime-settings:${userId ?? 'guest'}`;

const normalizeString = (value: unknown, fallback: string) => {
  if (typeof value !== 'string') {
    return fallback;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : fallback;
};

const normalizeMode = (value: unknown): RuntimeMode => (value === 'offline' ? 'offline' : 'online');
const normalizeFromOptions = (value: unknown, options: readonly string[], fallback: string): string => {
  const normalized = normalizeString(value, fallback);
  return options.includes(normalized) ? normalized : fallback;
};

const normalizeLanguage = (value: unknown): string => {
  const normalized = normalizeString(value, DEFAULT_RUNTIME_SETTINGS.language);
  return (SUPPORTED_LANGUAGES as readonly string[]).includes(normalized) ? normalized : DEFAULT_RUNTIME_SETTINGS.language;
};

const normalizeProvider = (value: unknown): OnlineProvider => {
  if (value === 'ollama-cloud' || value === 'ollama') {
    return 'ollama-cloud';
  }

  if (value === 'gemini' || value === 'google') {
    return 'gemini';
  }

  if (value === 'manas-ai') {
    return 'manas-ai';
  }

  return DEFAULT_RUNTIME_SETTINGS.onlineProvider;
};

export const normalizeRuntimeSettings = (value: Partial<RuntimeSettings> | null | undefined): RuntimeSettings => {
  const source = value ?? {};

  return {
    mode: normalizeMode(source.mode),
    language: normalizeLanguage(source.language),
    onlineProvider: normalizeProvider(source.onlineProvider),
    geminiApiKey: typeof source.geminiApiKey === 'string' ? source.geminiApiKey : DEFAULT_RUNTIME_SETTINGS.geminiApiKey,
    ollamaCloudApiKey: typeof source.ollamaCloudApiKey === 'string' ? source.ollamaCloudApiKey : DEFAULT_RUNTIME_SETTINGS.ollamaCloudApiKey,
    onlineGeminiModel: normalizeFromOptions(source.onlineGeminiModel, GEMINI_MODELS, DEFAULT_RUNTIME_SETTINGS.onlineGeminiModel),
    onlineOllamaModel: normalizeFromOptions(source.onlineOllamaModel, OLLAMA_CLOUD_MODELS, DEFAULT_RUNTIME_SETTINGS.onlineOllamaModel),
    onlineManasModel: normalizeFromOptions(source.onlineManasModel, MANAS_AI_MODELS, DEFAULT_RUNTIME_SETTINGS.onlineManasModel),
    offlineOllamaModel: normalizeFromOptions(source.offlineOllamaModel, OFFLINE_OLLAMA_MODELS, DEFAULT_RUNTIME_SETTINGS.offlineOllamaModel),
  };
};

export const loadRuntimeSettings = (userId: string | null): RuntimeSettings => {
  if (typeof window === 'undefined') {
    return DEFAULT_RUNTIME_SETTINGS;
  }

  try {
    const raw = window.localStorage.getItem(runtimeSettingsStorageKey(userId));
    if (!raw) {
      return DEFAULT_RUNTIME_SETTINGS;
    }

    const parsed = JSON.parse(raw) as Partial<RuntimeSettings>;
    return normalizeRuntimeSettings(parsed);
  } catch {
    return DEFAULT_RUNTIME_SETTINGS;
  }
};

export const saveRuntimeSettings = (userId: string | null, settings: RuntimeSettings) => {
  if (typeof window === 'undefined') {
    return;
  }

  const key = runtimeSettingsStorageKey(userId);
  const payload = normalizeRuntimeSettings(settings);

  window.localStorage.setItem(key, JSON.stringify(payload));
  notifyLocalDataUpdated(key);

  try {
    window.dispatchEvent(new StorageEvent('storage', { key, newValue: JSON.stringify(payload) }));
  } catch {
    // Best-effort refresh event for views that listen to storage updates.
  }
};
