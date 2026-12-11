'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Cloud, Eye, EyeOff, KeyRound, Languages, Laptop, Lightbulb, Save, Server, Zap } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useEffect, useState } from 'react';
import { PageHeader } from '@/components/shared/PageHeader';
import { Card } from '@/components/ui/card';
import { useIncognitoMode } from '@/hooks/useIncognitoMode';
import {
  DEFAULT_RUNTIME_SETTINGS,
  GEMINI_MODEL_OPTIONS,
  GEMINI_MODELS,
  MANAS_AI_MODEL_OPTIONS,
  MANAS_AI_MODELS,
  OFFLINE_OLLAMA_MODEL_OPTIONS,
  OFFLINE_OLLAMA_MODELS,
  OLLAMA_CLOUD_MODEL_OPTIONS,
  OLLAMA_CLOUD_MODELS,
  SUPPORTED_LANGUAGES,
  type RuntimeSettings,
  loadRuntimeSettings,
  saveRuntimeSettings,
} from '@/lib/runtimeSettings';
import { useUserStore } from '@/store/userStore';

const geminiModelMetaById = new Map(
  GEMINI_MODEL_OPTIONS.map((option) => [option.id, option]),
);
const manasModelMetaById = new Map(
  MANAS_AI_MODEL_OPTIONS.map((option) => [option.id, option]),
);
const ollamaModelMetaById = new Map(
  OLLAMA_CLOUD_MODEL_OPTIONS.map((option) => [option.id, option]),
);
const offlineOllamaModelMetaById = new Map(
  OFFLINE_OLLAMA_MODEL_OPTIONS.map((option) => [option.id, option]),
);

const SETTINGS_SAVED_NOTICE_KEY = 'manas:settings-saved-notice';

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
        <linearGradient id="settingsProModelGradient" x1="3" y1="3" x2="17" y2="17" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#60A5FA" />
          <stop offset="55%" stopColor="#3B82F6" />
          <stop offset="100%" stopColor="#1E3A8A" />
        </linearGradient>
      </defs>
      <circle cx="10" cy="10" r="2" fill="url(#settingsProModelGradient)" />
      <circle cx="10" cy="3" r="1.4" fill="url(#settingsProModelGradient)" opacity="0.95" />
      <circle cx="16" cy="6.5" r="1.4" fill="url(#settingsProModelGradient)" opacity="0.92" />
      <circle cx="16" cy="13.5" r="1.4" fill="url(#settingsProModelGradient)" opacity="0.92" />
      <circle cx="10" cy="17" r="1.4" fill="url(#settingsProModelGradient)" opacity="0.95" />
      <circle cx="4" cy="13.5" r="1.4" fill="url(#settingsProModelGradient)" opacity="0.92" />
      <circle cx="4" cy="6.5" r="1.4" fill="url(#settingsProModelGradient)" opacity="0.92" />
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


type ProviderIconProps = {
  provider: 'manas-ai' | 'gemini' | 'ollama-cloud';
  isDarkTheme: boolean;
  className?: string;
};

function ProviderIcon({ provider, isDarkTheme, className = 'h-4 w-4' }: ProviderIconProps) {
  if (provider === 'gemini') {
    return <GoogleLogoIcon className={className} />;
  }

  if (provider === 'manas-ai') {
    const src = isDarkTheme ? '/brand/manas-ai-logo2.png' : '/brand/manas-ai-logo.png';

    return (
      <span className="relative inline-flex items-center justify-center" aria-hidden="true">
        <span
          className={[
            'pointer-events-none absolute -inset-1 rounded-lg blur-md',
            isDarkTheme
              ? 'bg-[radial-gradient(circle_at_center,rgba(56,189,248,0.42),rgba(14,116,144,0.24),rgba(6,182,212,0.16),transparent_75%)] opacity-90'
              : 'bg-[radial-gradient(circle_at_center,rgba(2,132,199,0.28),rgba(56,189,248,0.18),transparent_75%)] opacity-75',
          ].join(' ')}
        />
        <Image
          src={src}
          alt=""
          aria-hidden="true"
          width={16}
          height={16}
          className={[
            className,
            'relative rounded-md border object-contain',
            isDarkTheme
              ? 'border-sky-300/45 shadow-[0_0_10px_rgba(56,189,248,0.42),0_0_16px_rgba(14,116,144,0.22),0_0_12px_rgba(6,182,212,0.16)]'
              : 'border-sky-500/35 shadow-[0_0_8px_rgba(14,165,233,0.22)]',
          ].join(' ')}
        />
      </span>
    );
  }

  return <Image src="/brand/ollama-icon.png" alt="" aria-hidden="true" width={16} height={16} className={`${className} object-contain`} />;
}

export default function SettingsPage() {
  const router = useRouter();
  const { resolvedTheme } = useTheme();
  const userId = useUserStore((state) => state.userId);
  const { isIncognito, toggleIncognito } = useIncognitoMode();
  const [settings, setSettings] = useState<RuntimeSettings>(DEFAULT_RUNTIME_SETTINGS);
  const [statusMessage, setStatusMessage] = useState('');
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [showOllamaKey, setShowOllamaKey] = useState(false);
  const isLoggedIn = Boolean(userId);
  const isDarkTheme = (resolvedTheme ?? 'dark') !== 'light';

  const handleBack = () => {
    if (window.history.length > 1) {
      router.back();
      return;
    }

    router.push('/home');
  };

  useEffect(() => {
    if (!isLoggedIn) {
      setSettings(DEFAULT_RUNTIME_SETTINGS);
      setStatusMessage('');
      return;
    }

    setSettings(loadRuntimeSettings(userId));
  }, [isLoggedIn, userId]);

  const saveSettings = () => {
    if (!isLoggedIn) {
      return;
    }

    if (settings.mode === 'online') {
      const isOllamaProvider = settings.onlineProvider !== 'gemini'
        && settings.onlineProvider !== 'manas-ai';
      if (settings.onlineProvider === 'gemini' && settings.geminiApiKey.trim().length === 0) {
        setStatusMessage('Google provider requires a Gemini API key. Paste your key and save again.');
        return;
      }
      if (isOllamaProvider && settings.ollamaCloudApiKey.trim().length === 0) {
        setStatusMessage('Ollama cloud provider requires an API key. Paste your key and save again.');
        return;
      }
    }

    saveRuntimeSettings(userId, settings);
    setStatusMessage('Runtime settings saved. Redirecting to Home...');

    try {
      window.sessionStorage.setItem(SETTINGS_SAVED_NOTICE_KEY, '1');
    } catch {
      // Ignore storage errors; redirect still works.
    }

    router.replace('/home');
  };

  const onlineProviderId = settings.onlineProvider as string;
  const isOllamaCloudProvider = onlineProviderId !== 'gemini' && onlineProviderId !== 'manas-ai';
  const providerUsesApiKey = settings.onlineProvider === 'gemini' || isOllamaCloudProvider;
  const providerApiKeyValue = settings.onlineProvider === 'gemini' ? settings.geminiApiKey : settings.ollamaCloudApiKey;
  const isProviderKeyMissing = providerApiKeyValue.trim().length === 0;

  const activeModel =
    settings.mode === 'offline'
      ? settings.offlineOllamaModel
      : settings.onlineProvider === 'gemini'
        ? settings.onlineGeminiModel
        : settings.onlineProvider === 'manas-ai'
          ? settings.onlineManasModel
        : settings.onlineOllamaModel;

  const activeModelDisplay =
    settings.mode === 'online' && settings.onlineProvider === 'gemini'
      ? (
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        geminiModelMetaById.get(activeModel as any)?.label ?? activeModel
      )
      : activeModel;

  const onlineReady = !providerUsesApiKey || !isProviderKeyMissing;

  const onlineModelOptions =
    settings.onlineProvider === 'gemini'
      ? GEMINI_MODELS
      : settings.onlineProvider === 'manas-ai'
        ? MANAS_AI_MODELS
        : OLLAMA_CLOUD_MODELS;

  const selectedOnlineModel =
    settings.onlineProvider === 'gemini'
      ? settings.onlineGeminiModel
      : settings.onlineProvider === 'manas-ai'
        ? settings.onlineManasModel
        : settings.onlineOllamaModel;

  const providerModelStyles =
    settings.onlineProvider === 'manas-ai'
      ? {
          panel: 'border-cyan-300/20 bg-[linear-gradient(145deg,rgba(34,211,238,0.08),rgba(15,23,42,0.28))]',
          title: 'text-cyan-200/85',
          active: 'border-cyan-300/45 bg-cyan-400/16 text-cyan-100',
          idle: 'border-white/10 bg-white/[0.02] text-white/75 hover:border-cyan-300/25 hover:text-cyan-100',
          icon: 'text-cyan-200/90',
          summary: 'text-cyan-100',
        }
      : settings.onlineProvider === 'gemini'
        ? {
            panel: 'border-amber-300/20 bg-[linear-gradient(145deg,rgba(251,191,36,0.08),rgba(15,23,42,0.28))]',
            title: 'text-amber-200/85',
            active: 'border-amber-300/45 bg-amber-400/16 text-amber-100',
            idle: 'border-white/10 bg-white/[0.02] text-white/75 hover:border-amber-300/25 hover:text-amber-100',
            icon: 'text-amber-200/90',
            summary: 'text-amber-100',
          }
        : {
            panel: 'border-emerald-300/20 bg-[linear-gradient(145deg,rgba(52,211,153,0.08),rgba(15,23,42,0.28))]',
            title: 'text-emerald-200/85',
            active: 'border-emerald-300/45 bg-emerald-400/16 text-emerald-100',
            idle: 'border-white/10 bg-white/[0.02] text-white/75 hover:border-emerald-300/25 hover:text-emerald-100',
            icon: 'text-emerald-200/90',
            summary: 'text-emerald-100',
          };

  const providerButtonClass = (provider: 'manas-ai' | 'gemini' | 'ollama-cloud') => {
    const isActive = onlineProviderId === provider || (provider === 'ollama-cloud' && isOllamaCloudProvider);

    if (provider === 'manas-ai') {
      return isActive
        ? 'border-cyan-300/45 bg-cyan-400/18 text-cyan-100'
        : 'border-cyan-300/20 bg-cyan-400/[0.05] text-cyan-100/80 hover:bg-cyan-400/[0.1]';
    }

    if (provider === 'gemini') {
      return isActive
        ? 'border-amber-300/45 bg-amber-400/18 text-amber-100'
        : 'border-amber-300/20 bg-amber-400/[0.05] text-amber-100/80 hover:bg-amber-400/[0.1]';
    }

    return isActive
      ? 'border-emerald-300/45 bg-emerald-400/18 text-emerald-100'
      : 'border-emerald-300/20 bg-emerald-400/[0.05] text-emerald-100/80 hover:bg-emerald-400/[0.1]';
  };

  const renderManasModelIcon = (model: string, active: boolean) => {
    if (model === 'Fast') {
      return <Zap className={active ? 'h-4 w-4 text-orange-300' : 'h-4 w-4 text-white/75'} />;
    }

    if (model === 'Thinking') {
      return <Lightbulb className={active ? 'h-4 w-4 text-yellow-300' : 'h-4 w-4 text-white/75'} />;
    }

    if (model === 'Pro') {
      return active
        ? <ProGradientGlyph className="h-4 w-4 drop-shadow-[0_0_6px_rgba(59,130,246,0.32)]" />
        : <JnanasGlyph className="h-4 w-4 text-white/75" />;
    }

    return <UltraGlyph className={active ? 'h-4 w-4 text-cyan-200' : 'h-4 w-4 text-white/75'} />;
  };

  return (
    <section className="mx-auto max-w-6xl px-6 py-12 lg:px-8">
      <button
        type="button"
        onClick={handleBack}
        className="group mb-4 inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border border-cyan-300/35 bg-[linear-gradient(135deg,rgba(6,182,212,0.16),rgba(14,116,144,0.12))] px-3.5 py-2 text-sm font-semibold text-cyan-100 shadow-[0_8px_22px_rgba(6,182,212,0.16)] transition hover:border-cyan-200/55 hover:bg-[linear-gradient(135deg,rgba(6,182,212,0.26),rgba(14,116,144,0.2))] hover:shadow-[0_10px_28px_rgba(6,182,212,0.24)]"
      >
        <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" />
        Back
      </button>
      <PageHeader title="Settings" description="Control runtime mode, language, and model integrations for online and offline workflows." />

      {!isLoggedIn ? (
        <Card className="mt-8 border-white/15 bg-gradient-to-br from-white/[0.08] to-white/[0.02] p-8">
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-lg font-semibold text-white">Profile settings are available after login.</p>
              <p className="mt-1 text-sm text-white/60">Sign in to customize your name, bio, phone, and plan details.</p>
            </div>
            <div className="flex items-center gap-3">
              <Link href="/login" className="rounded-xl border border-cyan-300/35 bg-cyan-400/18 px-4 py-2 text-sm font-semibold text-cyan-100 transition hover:bg-cyan-400/26">
                Login
              </Link>
              <Link href="/register" className="rounded-xl border border-white/20 px-4 py-2 text-sm font-semibold text-white/85 transition hover:bg-white/10">
                Sign up
              </Link>
            </div>
          </div>
        </Card>
      ) : (
        <div className="mt-8 grid gap-6 lg:grid-cols-[1.2fr_1fr]">
          <Card className="border-white/15 bg-gradient-to-br from-[#111722] via-[#0f151f] to-[#0c1119] p-6 sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-200/80">Runtime Mode</p>
                <h2 className="mt-2 text-2xl font-semibold text-white">Online / Offline</h2>
              </div>
            </div>

            <div className="mt-6 rounded-2xl border border-white/10 bg-[#0d121b]/85 p-1.5">
              <div className="relative grid grid-cols-2">
                <span
                  aria-hidden="true"
                  className={[
                    'pointer-events-none absolute inset-y-0.5 left-0.5 w-[calc(50%-0.25rem)] rounded-full shadow-[0_8px_20px_rgba(0,0,0,0.35)] transition-transform duration-300 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] motion-safe:animate-pulse',
                    settings.mode === 'online'
                      ? 'translate-x-0 bg-[linear-gradient(90deg,rgba(34,211,238,0.42),rgba(56,189,248,0.3),rgba(34,211,238,0.42))]'
                      : 'translate-x-[calc(100%+0.5rem)] bg-[linear-gradient(90deg,rgba(52,211,153,0.35),rgba(45,212,191,0.28),rgba(52,211,153,0.35))]',
                  ].join(' ')}
                />

                <button
                  type="button"
                  onClick={() => {
                    setSettings((prev) => ({ ...prev, mode: 'online' }));
                    setStatusMessage('');
                  }}
                  className={[
                    'relative z-10 inline-flex h-10 items-center justify-center gap-2 rounded-full px-3 text-sm font-semibold transition',
                    settings.mode === 'online' ? 'text-cyan-50' : 'text-white/70 hover:text-white',
                  ].join(' ')}
                >
                  <Cloud className="h-4 w-4" />
                  Online
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSettings((prev) => ({ ...prev, mode: 'offline' }));
                    setStatusMessage('');
                  }}
                  className={[
                    'relative z-10 inline-flex h-10 items-center justify-center gap-2 rounded-full px-3 text-sm font-semibold transition',
                    settings.mode === 'offline' ? 'text-emerald-50' : 'text-white/70 hover:text-white',
                  ].join(' ')}
                >
                  <Laptop className="h-4 w-4" />
                  Offline
                </button>
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between gap-4">
              <p className="text-sm text-white/70">Need help enabling Offline / Local Ollama?</p>
              <Link href="/offline-help" className="rounded-xl border border-emerald-300/20 bg-emerald-400/[0.06] px-3 py-2 text-sm font-semibold text-emerald-100 hover:bg-emerald-400/[0.12]">
                Learn how
              </Link>
            </div>

            <label className="mt-4 block">
              <span className="mb-1 flex items-center gap-2 text-xs font-medium uppercase tracking-[0.14em] text-white/45">
                <Languages className="h-3.5 w-3.5" />
                Language
              </span>
              <select
                value={settings.language}
                onChange={(event) => setSettings((prev) => ({ ...prev, language: event.target.value }))}
                className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-sm text-white outline-none transition focus:border-cyan-300/40"
              >
                {SUPPORTED_LANGUAGES.map((language) => (
                  <option key={language} value={language} className="bg-[#0d131d] text-white">
                    {language}
                  </option>
                ))}
              </select>
            </label>

            <div className="mt-4 rounded-xl border border-amber-300/25 bg-amber-400/10 p-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-medium uppercase tracking-[0.14em] text-amber-100/85">Privacy Mode</p>
                  <p className="mt-1 text-sm text-amber-50/90">
                    Incognito pauses persistent realtime sync for memory, reminders, and connector runtime.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={toggleIncognito}
                  className={[
                    'inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition',
                    isIncognito
                      ? 'border-amber-200/60 bg-amber-300/20 text-amber-50 hover:bg-amber-300/30'
                      : 'border-white/20 bg-white/[0.05] text-white/80 hover:bg-white/[0.12] hover:text-white',
                  ].join(' ')}
                >
                  <Server className="h-3.5 w-3.5" />
                  {isIncognito ? 'Incognito On' : 'Incognito Off'}
                </button>
              </div>
            </div>

            {settings.mode === 'online' ? (
              <div className="mt-4 space-y-4">
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                  <p className="text-xs font-medium uppercase tracking-[0.14em] text-white/45">Online Engine</p>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setSettings((prev) => ({ ...prev, onlineProvider: 'manas-ai' }))}
                      className={[
                        'inline-flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold transition',
                        providerButtonClass('manas-ai'),
                      ].join(' ')}
                    >
                      <ProviderIcon provider="manas-ai" isDarkTheme={isDarkTheme} className="h-5 w-5" />
                      Manas AI
                    </button>
                    <button
                      type="button"
                      onClick={() => setSettings((prev) => ({ ...prev, onlineProvider: 'gemini' }))}
                      className={[
                        'inline-flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold transition',
                        providerButtonClass('gemini'),
                      ].join(' ')}
                    >
                      <ProviderIcon provider="gemini" isDarkTheme={isDarkTheme} className="h-5 w-5" />
                      Google
                    </button>
                    <button
                      type="button"
                      onClick={() => setSettings((prev) => ({ ...prev, onlineProvider: 'ollama-cloud' }))}
                      className={[
                        'inline-flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold transition',
                        providerButtonClass('ollama-cloud'),
                      ].join(' ')}
                    >
                      <ProviderIcon provider="ollama-cloud" isDarkTheme={isDarkTheme} className="h-5 w-5" />
                      Ollama
                    </button>
                  </div>
                </div>

                {providerUsesApiKey ? (
                  <label className="block">
                    <span className="mb-1 flex items-center gap-2 text-xs font-medium uppercase tracking-[0.14em] text-white/45">
                      <KeyRound className="h-3.5 w-3.5" />
                      {settings.onlineProvider === 'gemini' ? 'Gemini API Key' : 'Ollama API Key'}
                      {isProviderKeyMissing ? <span className="text-amber-200/90">(required)</span> : null}
                    </span>
                    <div className="relative">
                      <input
                        type={settings.onlineProvider === 'gemini' ? (showGeminiKey ? 'text' : 'password') : (showOllamaKey ? 'text' : 'password')}
                        value={providerApiKeyValue}
                        onChange={(event) =>
                          setSettings((prev) =>
                            prev.onlineProvider === 'gemini'
                              ? { ...prev, geminiApiKey: event.target.value }
                              : { ...prev, ollamaCloudApiKey: event.target.value }
                          )
                        }
                        placeholder={settings.onlineProvider === 'gemini' ? 'Paste your Gemini API key here' : 'Paste your Ollama Cloud API key here'}
                        autoComplete="off"
                        spellCheck={false}
                        className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 pr-24 text-sm text-white placeholder:text-white/30 outline-none transition focus:border-cyan-300/40"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (settings.onlineProvider === 'gemini') {
                            setShowGeminiKey((prev) => !prev);
                            return;
                          }

                          setShowOllamaKey((prev) => !prev);
                        }}
                        className="absolute right-2 top-1/2 inline-flex -translate-y-1/2 items-center gap-1 rounded-md border border-white/15 bg-white/[0.04] px-2 py-1 text-xs text-white/80 transition hover:bg-white/[0.08] hover:text-white"
                      >
                        {settings.onlineProvider === 'gemini'
                          ? (showGeminiKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />)
                          : (showOllamaKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />)}
                        {(settings.onlineProvider === 'gemini' ? showGeminiKey : showOllamaKey) ? 'Hide' : 'Show'}
                      </button>
                    </div>
                    <p className="mt-2 text-xs text-amber-200/85">
                      Privacy notice: your API key is hidden by default and stored only on this device.
                    </p>
                    <p className="mt-2 text-xs text-white/65">
                      Need a key? {settings.onlineProvider === 'gemini' ? 'Create one in' : 'Manage it in your'}{' '}
                      <a
                        href={settings.onlineProvider === 'gemini' ? 'https://aistudio.google.com/app/apikey' : 'https://ollama.com/settings/keys'}
                        target="_blank"
                        rel="noreferrer"
                        className="font-semibold text-amber-200 transition hover:text-amber-100"
                      >
                        {settings.onlineProvider === 'gemini' ? 'Google AI Studio' : 'Ollama Account'}
                      </a>
                      .
                    </p>
                  </label>
                ) : null}

                <div className={['rounded-xl border p-3', providerModelStyles.panel].join(' ')}>
                  <p className={['text-xs font-medium uppercase tracking-[0.14em]', providerModelStyles.title].join(' ')}>
                    <span className="inline-flex items-center gap-2">
                      <ProviderIcon provider={settings.onlineProvider} isDarkTheme={isDarkTheme} className="h-5 w-5" />
                      <span>{settings.onlineProvider === 'gemini' ? 'Google Models' : settings.onlineProvider === 'manas-ai' ? 'Manas AI Models' : 'Ollama Models'}</span>
                    </span>
                  </p>
                  <div className="mt-2 space-y-2">
                    {onlineModelOptions.map((model) => {
                      // eslint-disable-next-line @typescript-eslint/no-explicit-any
                      const geminiModelMeta = geminiModelMetaById.get(model as any);
                      // eslint-disable-next-line @typescript-eslint/no-explicit-any
                      const manasModelMeta = manasModelMetaById.get(model as any);
                      // eslint-disable-next-line @typescript-eslint/no-explicit-any
                      const ollamaModelMeta = ollamaModelMetaById.get(model as any);

                      return (
                        <button
                          key={model}
                          type="button"
                          onClick={() =>
                            setSettings((prev) =>
                              prev.onlineProvider === 'gemini'
                                ? { ...prev, onlineGeminiModel: model }
                                : prev.onlineProvider === 'manas-ai'
                                  ? { ...prev, onlineManasModel: model }
                                  : { ...prev, onlineOllamaModel: model }
                            )
                          }
                          className={[
                            'flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-sm transition',
                            selectedOnlineModel === model
                              ? providerModelStyles.active
                              : providerModelStyles.idle,
                          ].join(' ')}
                        >
                          {settings.onlineProvider === 'manas-ai' ? (
                            <span className="inline-flex min-w-0 items-start gap-2">
                              <span className="mt-0.5 shrink-0" aria-hidden="true">
                                {renderManasModelIcon(model, selectedOnlineModel === model)}
                              </span>
                              <span className="min-w-0">
                                <span className="block truncate font-medium text-white">{manasModelMeta?.label ?? model}</span>
                                {manasModelMeta?.description ? (
                                  <span className="mt-0.5 block text-xs text-white/60">{manasModelMeta.description}</span>
                                ) : null}
                              </span>
                            </span>
                          ) : settings.onlineProvider === 'gemini' ? (
                            <span className="min-w-0">
                              <span className="block truncate font-medium text-white">{geminiModelMeta?.label ?? model}</span>
                              {geminiModelMeta?.description ? (
                                <span className="mt-0.5 block text-xs text-white/60">{geminiModelMeta.description}</span>
                              ) : null}
                            </span>
                          ) : (
                            <span className="min-w-0">
                              <span className="block truncate font-medium text-white">{ollamaModelMeta?.label ?? model}</span>
                              {ollamaModelMeta?.description ? (
                                <span className="mt-0.5 block text-xs text-white/60">{ollamaModelMeta.description}</span>
                              ) : null}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-4 rounded-xl border border-emerald-300/20 bg-[linear-gradient(145deg,rgba(52,211,153,0.08),rgba(15,23,42,0.28))] p-3">
                <p className="text-xs font-medium uppercase tracking-[0.14em] text-emerald-200/85">
                  <span className="inline-flex items-center gap-2">
                    <ProviderIcon provider="ollama-cloud" isDarkTheme={isDarkTheme} className="h-5 w-5" />
                    <span>Offline Ollama Models</span>
                  </span>
                </p>
                <div className="mt-2 space-y-2">
                  {OFFLINE_OLLAMA_MODELS.map((model) => {
                    const offlineModelMeta = offlineOllamaModelMetaById.get(model);

                    return (
                      <button
                        key={model}
                        type="button"
                        onClick={() => setSettings((prev) => ({ ...prev, offlineOllamaModel: model }))}
                        className={[
                          'flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-sm transition',
                          settings.offlineOllamaModel === model
                            ? 'border-emerald-300/45 bg-emerald-400/16 text-emerald-100'
                            : 'border-white/10 bg-white/[0.02] text-white/75 hover:border-emerald-300/25 hover:text-emerald-100',
                        ].join(' ')}
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-medium text-white">{offlineModelMeta?.label ?? model}</span>
                          {offlineModelMeta?.description ? (
                            <span className="mt-0.5 block text-xs text-white/60">{offlineModelMeta.description}</span>
                          ) : null}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                onClick={saveSettings}
                className="inline-flex items-center gap-2 rounded-xl border border-cyan-300/35 bg-cyan-400/18 px-4 py-2.5 text-sm font-semibold text-cyan-100 transition hover:bg-cyan-400/26"
              >
                <Save className="h-4 w-4" />
                Save Settings
              </button>
              {statusMessage ? (
                <p className={[
                  'text-sm',
                  statusMessage.toLowerCase().includes('requires') ? 'text-amber-200' : 'text-emerald-200',
                ].join(' ')}>
                  {statusMessage}
                </p>
              ) : null}
            </div>
          </Card>

          <Card className="border-white/15 bg-gradient-to-b from-[#151d2b] to-[#101722] p-6 sm:p-8">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-200/80">Runtime Summary</p>

            <div className="mt-5 rounded-2xl border border-white/10 bg-white/[0.03] p-5 text-sm text-white/75">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-white/55">Mode</span>
                  <span className="font-semibold text-white">{settings.mode === 'online' ? 'Online' : 'Offline'}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-white/55">Language</span>
                  <span className="font-semibold text-white">{settings.language}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-white/55">Provider</span>
                  <span className="inline-flex items-center gap-2 font-semibold text-white">
                    {settings.mode === 'online' ? (
                      <ProviderIcon provider={settings.onlineProvider} isDarkTheme={isDarkTheme} className="h-5 w-5" />
                    ) : (
                      <ProviderIcon provider="ollama-cloud" isDarkTheme={isDarkTheme} className="h-5 w-5" />
                    )}
                    {settings.mode === 'online' ? (settings.onlineProvider === 'gemini' ? 'Google' : settings.onlineProvider === 'manas-ai' ? 'Manas AI' : 'Ollama') : 'Local Ollama'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-white/55">Active Model</span>
                  <span className={['truncate font-semibold', settings.mode === 'offline' ? 'text-cyan-100' : providerModelStyles.summary].join(' ')}>{activeModelDisplay}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-white/55">Online Status</span>
                  <span className={onlineReady ? 'font-semibold text-emerald-200' : 'font-semibold text-amber-200'}>
                    {settings.mode === 'offline' ? 'Offline mode active' : onlineReady ? 'Ready' : settings.onlineProvider === 'gemini' ? 'Gemini key required' : 'Ollama key required'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-white/55">Incognito</span>
                  <span className={isIncognito ? 'font-semibold text-amber-200' : 'font-semibold text-emerald-200'}>
                    {isIncognito ? 'Enabled' : 'Disabled'}
                  </span>
                </div>
              </div>

              <p className="mt-5 rounded-xl border border-white/10 bg-black/20 p-3 text-xs leading-5 text-white/55">
                In online mode, requests use your selected provider and model. Google and Ollama require the API keys above. Offline mode runs with your selected local Ollama model list.
              </p>
            </div>
          </Card>
        </div>
      )}
    </section>
  );
}
