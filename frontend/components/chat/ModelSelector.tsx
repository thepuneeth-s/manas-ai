'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import { Check, ChevronDown, Lightbulb, Sparkles, Zap } from 'lucide-react';
import {
  DEFAULT_RUNTIME_SETTINGS,
  GEMINI_MODEL_OPTIONS,
  MANAS_AI_MODEL_OPTIONS,
  OLLAMA_CLOUD_MODEL_OPTIONS,
  OFFLINE_OLLAMA_MODEL_OPTIONS,
  type RuntimeSettings,
  loadRuntimeSettings,
  runtimeSettingsStorageKey,
  saveRuntimeSettings,
} from '@/lib/runtimeSettings';
import { cn } from '@/lib/utils';
import { useUserStore } from '@/store/userStore';

type ModelSource = 'manas-ai' | 'gemini' | 'ollama-cloud' | 'offline-ollama';

type ModelOption = {
  id: string;
  label: string;
  description: string;
};

const USER_STORE_STORAGE_KEY = 'manas:user-store';
const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

const loadPersistedUserId = (): string | null => {
  if (typeof window === 'undefined') {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(USER_STORE_STORAGE_KEY);
    if (!raw) {
      return null;
    }

    const parsed = JSON.parse(raw) as {
      state?: { userId?: unknown };
      userId?: unknown;
    };

    const candidate = parsed?.state?.userId ?? parsed?.userId;
    return typeof candidate === 'string' && candidate.trim().length > 0 ? candidate : null;
  } catch {
    return null;
  }
};

function GoogleLogoIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 256 262" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" className={className}>
      <path fill="#4285F4" d="M255.878 133.451c0-10.474-.936-20.54-2.673-30.23H130.55v57.177h70.9c-3.058 16.272-12.231 30.055-26.073 39.263v32.52h42.16c24.66-22.714 38.34-56.199 38.34-98.73" />
      <path fill="#34A853" d="M130.55 261.1c34.93 0 64.24-11.57 85.65-31.34l-42.16-32.52c-11.71 7.86-26.68 12.5-43.49 12.5-33.42 0-61.76-22.58-71.9-52.94H15.18v33.55c21.3 42.34 65.12 70.75 115.37 70.75" />
      <path fill="#FBBC05" d="M58.65 156.8c-2.58-7.86-4.04-16.24-4.04-24.8s1.46-16.94 4.04-24.8V73.65H15.18C6.88 90.18 2.15 108.73 2.15 132s4.73 41.82 13.03 58.35z" />
      <path fill="#EA4335" d="M130.55 54.26c18.99 0 36.08 6.53 49.53 19.36l37.14-37.14C194.73 15.53 165.42 2.9 130.55 2.9 80.3 2.9 36.48 31.32 15.18 73.65l43.47 33.55c10.14-30.36 38.48-52.94 71.9-52.94" />
    </svg>
  );
}

function JnanasGlyph({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" className={className}>
      <circle cx="10" cy="10" r="2" fill="currentColor" />
      <circle cx="10" cy="3" r="1.4" fill="currentColor" opacity="0.95" />
      <circle cx="16" cy="6.5" r="1.4" fill="currentColor" opacity="0.92" />
      <circle cx="16" cy="13.5" r="1.4" fill="currentColor" opacity="0.92" />
      <circle cx="10" cy="17" r="1.4" fill="currentColor" opacity="0.95" />
      <circle cx="4" cy="13.5" r="1.4" fill="currentColor" opacity="0.92" />
      <circle cx="4" cy="6.5" r="1.4" fill="currentColor" opacity="0.92" />
    </svg>
  );
}

function ProGradientGlyph({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" className={className}>
      <defs>
        <linearGradient id="selectorProModelGradient" x1="3" y1="3" x2="17" y2="17" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#60A5FA" />
          <stop offset="55%" stopColor="#3B82F6" />
          <stop offset="100%" stopColor="#1E3A8A" />
        </linearGradient>
      </defs>
      <circle cx="10" cy="10" r="2" fill="url(#selectorProModelGradient)" />
      <circle cx="10" cy="3" r="1.4" fill="url(#selectorProModelGradient)" opacity="0.95" />
      <circle cx="16" cy="6.5" r="1.4" fill="url(#selectorProModelGradient)" opacity="0.92" />
      <circle cx="16" cy="13.5" r="1.4" fill="url(#selectorProModelGradient)" opacity="0.92" />
      <circle cx="10" cy="17" r="1.4" fill="url(#selectorProModelGradient)" opacity="0.95" />
      <circle cx="4" cy="13.5" r="1.4" fill="url(#selectorProModelGradient)" opacity="0.92" />
      <circle cx="4" cy="6.5" r="1.4" fill="url(#selectorProModelGradient)" opacity="0.92" />
    </svg>
  );
}

function UltraGlyph({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" className={className}>
      <path d="M10 2.8L16 6.4V13.6L10 17.2L4 13.6V6.4L10 2.8Z" stroke="currentColor" strokeWidth="1.5" opacity="0.92" />
      <path d="M10 6.6L12.8 8.2V11.8L10 13.4L7.2 11.8V8.2L10 6.6Z" fill="currentColor" opacity="0.9" />
    </svg>
  );
}

const sourceTitle: Record<ModelSource, string> = {
  'manas-ai': 'Manas AI Models',
  gemini: 'Google Models',
  'ollama-cloud': 'Ollama Cloud Models',
  'offline-ollama': 'Local Ollama Models',
};

export function ModelSelector() {
  const userId = useUserStore((state) => state.userId);
  const hasHydratedUserStore = useUserStore((state) => state.hasHydrated);

  const [open, setOpen] = useState(false);
  const [openUpwards, setOpenUpwards] = useState(false);
  const [isBelow765, setIsBelow765] = useState(false);
  const [isBelow478, setIsBelow478] = useState(false);
  const [runtimeSettings, setRuntimeSettings] = useState<RuntimeSettings>(DEFAULT_RUNTIME_SETTINGS);
  const [settingsReady, setSettingsReady] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);

  const recalculateDropdownDirection = useCallback(() => {
    if (!containerRef.current) {
      return;
    }

    const rect = containerRef.current.getBoundingClientRect();
    const estimatedHeight = isBelow478 ? 220 : isBelow765 ? 260 : 300;
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;

    if (spaceBelow < estimatedHeight && spaceAbove > spaceBelow) {
      setOpenUpwards(true);
      return;
    }

    setOpenUpwards(false);
  }, [isBelow478, isBelow765]);

  useIsomorphicLayoutEffect(() => {
    const initialSettings = loadRuntimeSettings(loadPersistedUserId());
    setRuntimeSettings(initialSettings);
    setSettingsReady(true);
  }, []);

  useEffect(() => {
    if (!hasHydratedUserStore) {
      return;
    }

    const resolvedUserId = userId ?? loadPersistedUserId();

    const syncSettings = () => {
      setRuntimeSettings(loadRuntimeSettings(resolvedUserId));
      setSettingsReady(true);
    };

    syncSettings();

    const key = runtimeSettingsStorageKey(resolvedUserId);
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key === key) {
        syncSettings();
      }
    };

    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [hasHydratedUserStore, userId]);

  useEffect(() => {
    const below765 = window.matchMedia('(max-width: 765px)');
    const below478 = window.matchMedia('(max-width: 478px)');

    const sync = () => {
      setIsBelow765(below765.matches);
      setIsBelow478(below478.matches);
    };

    sync();
    below765.addEventListener('change', sync);
    below478.addEventListener('change', sync);

    return () => {
      below765.removeEventListener('change', sync);
      below478.removeEventListener('change', sync);
    };
  }, []);

  useEffect(() => {
    if (!open) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    const handleViewportChange = () => {
      recalculateDropdownDirection();
    };

    recalculateDropdownDirection();

    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleEscape);
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);

    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleEscape);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, true);
    };
  }, [open, isBelow478, isBelow765, recalculateDropdownDirection]);

  const { source, options, selectedModelId } = useMemo(() => {
    if (runtimeSettings.mode === 'offline') {
      return {
        source: 'offline-ollama' as ModelSource,
        options: OFFLINE_OLLAMA_MODEL_OPTIONS as readonly ModelOption[],
        selectedModelId: runtimeSettings.offlineOllamaModel,
      };
    }

    if (runtimeSettings.onlineProvider === 'gemini') {
      return {
        source: 'gemini' as ModelSource,
        options: GEMINI_MODEL_OPTIONS as readonly ModelOption[],
        selectedModelId: runtimeSettings.onlineGeminiModel,
      };
    }

    if (runtimeSettings.onlineProvider === 'ollama-cloud') {
      return {
        source: 'ollama-cloud' as ModelSource,
        options: OLLAMA_CLOUD_MODEL_OPTIONS as readonly ModelOption[],
        selectedModelId: runtimeSettings.onlineOllamaModel,
      };
    }

    return {
      source: 'manas-ai' as ModelSource,
      options: MANAS_AI_MODEL_OPTIONS as readonly ModelOption[],
      selectedModelId: runtimeSettings.onlineManasModel,
    };
  }, [runtimeSettings]);

  const activeOption = useMemo(
    () => options.find((option) => option.id === selectedModelId) ?? options[0],
    [options, selectedModelId]
  );

  const activeLabel = activeOption?.label ?? options[0].label;

  const persistModelChoice = (modelId: string) => {
    setRuntimeSettings((prev) => {
      const next: RuntimeSettings = {
        ...prev,
        offlineOllamaModel: prev.mode === 'offline' ? modelId : prev.offlineOllamaModel,
        onlineGeminiModel: prev.mode === 'online' && prev.onlineProvider === 'gemini' ? modelId : prev.onlineGeminiModel,
        onlineOllamaModel: prev.mode === 'online' && prev.onlineProvider === 'ollama-cloud' ? modelId : prev.onlineOllamaModel,
        onlineManasModel: prev.mode === 'online' && prev.onlineProvider === 'manas-ai' ? modelId : prev.onlineManasModel,
      };

      saveRuntimeSettings(userId ?? null, next);
      return next;
    });
  };

  const triggerClass = cn(
    'inline-flex items-center rounded-full border border-white/5 bg-[#2a2d33]/95 font-semibold text-white/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.035)] transition hover:bg-[#30343c] hover:text-white',
    source === 'manas-ai' && activeOption?.id === 'Jnanas 3'
      ? 'border-transparent text-white bg-[linear-gradient(rgba(42,45,51,0.95),rgba(42,45,51,0.95)),linear-gradient(135deg,rgba(56,189,248,0.95),rgba(147,51,234,0.9),rgba(99,102,241,0.95))] [background-origin:border-box] [background-clip:padding-box,border-box] shadow-[0_0_0_1px_rgba(99,102,241,0.14),0_8px_18px_rgba(59,130,246,0.2)] hover:brightness-110'
      : '',
    isBelow478
      ? 'h-7 gap-1 px-2.5 text-[0.72rem]'
      : isBelow765
        ? 'h-8 gap-1.5 px-3 text-[0.8rem]'
        : 'h-9 gap-2 px-4 text-sm'
  );
  const chevronClass = cn(
    'text-white/70 transition-transform duration-200',
    isBelow478 ? 'h-3 w-3' : isBelow765 ? 'h-3.5 w-3.5' : 'h-4 w-4',
    open && 'rotate-180'
  );
  const dropdownClass = cn(
    'absolute right-0 z-40 max-h-[min(58vh,22rem)] overflow-y-auto border border-white/10 bg-[linear-gradient(180deg,rgba(21,24,31,0.96),rgba(17,20,27,0.96))] backdrop-blur-xl',
    isBelow478
      ? 'w-[min(78vw,13rem)] rounded-[0.75rem] p-0.5 shadow-[0_12px_22px_rgba(0,0,0,0.45)]'
      : isBelow765
        ? 'w-[min(82vw,16rem)] rounded-[0.9rem] p-1 shadow-[0_14px_28px_rgba(0,0,0,0.46)]'
        : 'w-[min(86vw,18rem)] rounded-[1rem] p-1.5 shadow-[0_16px_34px_rgba(0,0,0,0.48)]'
  );
  const dropdownPositionClass = cn(
    openUpwards
      ? isBelow478
        ? 'bottom-[calc(100%+0.42rem)]'
        : isBelow765
          ? 'bottom-[calc(100%+0.48rem)]'
          : 'bottom-[calc(100%+0.5rem)]'
      : isBelow478
        ? 'top-[calc(100%+0.42rem)]'
        : isBelow765
          ? 'top-[calc(100%+0.48rem)]'
          : 'top-[calc(100%+0.5rem)]'
  );
  const rowClass = cn(
    'flex w-full cursor-pointer items-center text-left transition-colors duration-150 hover:bg-white/[0.085] focus-visible:bg-white/[0.085]',
    isBelow478
      ? 'gap-0.5 rounded-[0.6rem] px-1 py-0.5'
      : isBelow765
        ? 'gap-1 rounded-[0.7rem] px-1 py-1'
        : 'gap-1.5 rounded-[0.8rem] px-1.5 py-1.5'
  );
  const manasIconWrapClass = cn(
    'flex shrink-0 items-center justify-center text-white/75',
    isBelow478 ? 'h-3.5 w-3.5' : isBelow765 ? 'h-4 w-4' : 'h-5 w-5'
  );
  const labelClass = cn('block font-semibold leading-none text-white/90', isBelow478 ? 'text-[0.7rem]' : isBelow765 ? 'text-[0.8rem]' : 'text-[0.9rem]');
  const descClass = cn('mt-0.5 block leading-[1.15] text-white/63', isBelow478 ? 'text-[0.6rem]' : isBelow765 ? 'text-[0.68rem]' : 'text-[0.76rem]');
  const checkClass = cn('shrink-0 text-[#9bc2ff] transition-opacity', isBelow478 ? 'h-2.5 w-2.5' : isBelow765 ? 'h-3 w-3' : 'h-3.5 w-3.5');
  const headerClass = cn('font-medium leading-none text-white/75', isBelow478 ? 'px-1 pb-0.5 pt-0.5 text-[0.62rem]' : isBelow765 ? 'px-1 pb-0.5 pt-0.5 text-[0.72rem]' : 'px-1.5 pb-1 pt-0.5 text-sm');

  const renderManasIcon = (modelId: string, active: boolean) => {
    if (modelId === 'Fast') {
      return <Zap className={cn('h-4 w-4', active ? 'text-orange-300' : 'text-white/75')} />;
    }

    if (modelId === 'Thinking') {
      return <Lightbulb className={cn('h-4 w-4', active ? 'text-yellow-300' : 'text-white/75')} />;
    }

    if (modelId === 'Pro') {
      return active
        ? <ProGradientGlyph className="h-4 w-4 drop-shadow-[0_0_6px_rgba(59,130,246,0.32)]" />
        : <JnanasGlyph className="h-4 w-4 text-white/75" />;
    }

    return <UltraGlyph className={cn('h-4 w-4', active ? 'text-cyan-200' : 'text-white/75')} />;
  };

  const renderSourceIcon = (modelSource: ModelSource) => {
    if (modelSource === 'gemini') {
      return <GoogleLogoIcon className="h-3.5 w-3.5" />;
    }

    if (modelSource === 'manas-ai') {
      return <Sparkles className="h-3.5 w-3.5 text-cyan-200" />;
    }

    return <Image src="/brand/ollama-icon.png" alt="" aria-hidden="true" width={14} height={14} className="h-3.5 w-3.5 object-contain" />;
  };

  const renderModelIcon = (modelId: string, isActive: boolean) => {
    if (source === 'manas-ai') {
      return renderManasIcon(modelId, isActive);
    }

    if (source === 'gemini') {
      return <GoogleLogoIcon className="h-4 w-4" />;
    }

    return <Image src="/brand/ollama-icon.png" alt="" aria-hidden="true" width={16} height={16} className="h-4 w-4 object-contain" />;
  };

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        aria-label="Choose model"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-disabled={!settingsReady}
        onClick={() => {
          if (!settingsReady) {
            return;
          }

          setOpen((current) => {
            const next = !current;
            if (next) {
              recalculateDropdownDirection();
            }
            return next;
          });
        }}
        className={cn(triggerClass, !settingsReady && 'cursor-wait opacity-70')}
      >
        <span className="shrink-0" aria-hidden="true">
          {settingsReady
            ? renderModelIcon(activeOption?.id ?? options[0].id, true)
            : <Sparkles className="h-4 w-4 text-white/55" />}
        </span>
        <span className={cn('truncate', settingsReady ? 'max-w-[9rem]' : 'w-[6.4rem]')}>
          {activeLabel}
        </span>
        <ChevronDown className={cn(chevronClass, !settingsReady && 'opacity-0')} />
      </button>

      {open && settingsReady ? (
        <div className={cn(dropdownClass, dropdownPositionClass)}>
          <p className={headerClass}>
            <span className="inline-flex items-center gap-1.5">
              {renderSourceIcon(source)}
              <span>{sourceTitle[source]}</span>
            </span>
          </p>

          <div className="space-y-0.5" role="menu" aria-label="Model options">
            {options.map((option) => {
              const isActive = option.id === selectedModelId;

              return (
                <button
                  key={option.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={isActive}
                  onClick={() => {
                    persistModelChoice(option.id);
                    setOpen(false);
                  }}
                  className={cn(
                    rowClass,
                    source === 'manas-ai' ? 'gap-2' : '',
                    isActive ? 'bg-white/[0.075]' : 'bg-transparent'
                  )}
                >
                  {source === 'manas-ai' ? (
                    <span className={manasIconWrapClass} aria-hidden="true">
                      {renderModelIcon(option.id, isActive)}
                    </span>
                  ) : null}

                  <span className="min-w-0 flex-1">
                    <span className={labelClass}>{option.label}</span>
                    <span className={descClass}>{option.description}</span>
                  </span>

                  <Check className={cn(checkClass, isActive ? 'opacity-100' : 'opacity-0')} />
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
