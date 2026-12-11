'use client';

import Image from 'next/image';
import { Bell, CheckCircle2, Clock3, Link2, MessageSquareText, RefreshCcw, Trash2, X, Zap } from 'lucide-react';
import { useEffect, useMemo, useState, type ComponentType, type FormEvent } from 'react';
import { ChatSidebar } from '@/components/layout/ChatSidebar';
import { type ConnectorKey, type ConnectorActivityStatus } from '@/lib/connectors';
import { useConnectors } from '@/hooks/useConnectors';
import { useConnectorRuntime } from '@/hooks/useConnectorRuntime';
import { useIncognitoMode } from '@/hooks/useIncognitoMode';

type ConnectorItem = {
  key: ConnectorKey;
  label: string;
  description: string;
  icon?: ComponentType<{ className?: string }>;
  iconSrc?: string;
  iconClassName?: string;
};

const CONNECTORS: ConnectorItem[] = [
  {
    key: 'messages',
    label: 'Messages (Text)',
    description: 'Send SMS conversation updates via Twilio (trial supported) plus realtime push alerts.',
    icon: MessageSquareText,
    iconClassName: 'text-cyan-200',
  },
  {
    key: 'notifications',
    label: 'Notifications',
    description: 'Enable Firebase push notifications for reminders and realtime system alerts.',
    icon: Bell,
    iconClassName: 'text-yellow-300',
  },
  {
    key: 'gmail',
    label: 'Gmail',
    description: 'Send daily memory summaries and reminders by email.',
    iconSrc: '/connector-icons/gmail.png',
  },
  {
    key: 'google-calendar',
    label: 'Google Calendar',
    description: 'Sync reminder events to your Google Calendar.',
    iconSrc: '/connector-icons/google-calendar.png',
  },
];

function formatRelativeTime(value: string) {
  const parsed = new Date(value).getTime();
  if (!Number.isFinite(parsed)) {
    return 'just now';
  }

  const diffMinutes = Math.round((Date.now() - parsed) / 60_000);
  if (diffMinutes < 1) {
    return 'just now';
  }

  if (diffMinutes < 60) {
    return `${diffMinutes} minute${diffMinutes === 1 ? '' : 's'} ago`;
  }

  const diffHours = Math.round(diffMinutes / 60);
  if (diffHours < 24) {
    return `${diffHours} hour${diffHours === 1 ? '' : 's'} ago`;
  }

  const diffDays = Math.round(diffHours / 24);
  return `${diffDays} day${diffDays === 1 ? '' : 's'} ago`;
}

function statusClasses(status: ConnectorActivityStatus) {
  if (status === 'sent') {
    return 'border-emerald-300/35 bg-emerald-400/10 text-emerald-100';
  }

  if (status === 'paused') {
    return 'border-rose-300/30 bg-rose-400/10 text-rose-100';
  }

  return 'border-cyan-300/35 bg-cyan-400/10 text-cyan-100';
}

export default function CustomizePage() {
  const {
    connectors,
    setConnector,
    toggleConnector,
    googleStatus,
    connectGoogle,
    disconnectGoogle,
    pushStatus,
    pushError,
    messagePhone,
    messagePhoneStatus,
    messagePhoneError,
    saveMessagePhone,
  } = useConnectors();
  const { isIncognito } = useIncognitoMode();
  const { activity, isRealtimeMode, realtimeStats, runSyncNow, clearActivity } = useConnectorRuntime(connectors);
  const [connectError, setConnectError] = useState('');
  const [isSmsModalOpen, setIsSmsModalOpen] = useState(false);
  const [smsPhoneInput, setSmsPhoneInput] = useState('');
  const [smsPhoneError, setSmsPhoneError] = useState('');
  const [pendingMessagesEnable, setPendingMessagesEnable] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const oauthState = params.get('google_oauth');
    const oauthMessage = params.get('message');

    if (oauthState === 'failed') {
      setConnectError(oauthMessage || 'Google OAuth connection failed. Please try again.');
    }

    if (oauthState === 'connected') {
      setConnectError('');
    }
  }, []);

  const oauthStatus = useMemo(() => {
    if (!googleStatus.connected) {
      return 'Google account not connected';
    }

    return `Connected: ${googleStatus.account_email || 'Google account'}`;
  }, [googleStatus.account_email, googleStatus.connected]);

  const pushStatusLabel = useMemo(() => {
    if (pushStatus === 'connected') {
      return 'Push connected';
    }

    if (pushStatus === 'blocked') {
      return 'Push blocked in browser settings';
    }

    if (pushStatus === 'unavailable') {
      return 'Push unavailable on this browser/device';
    }

    if (pushStatus === 'error') {
      return 'Push registration error';
    }

    return 'Push idle';
  }, [pushStatus]);

  const isSmsConfigured = messagePhone.configured;
  const smsStatusLabel = isSmsConfigured
    ? `SMS number: ${messagePhone.masked ?? 'configured'}`
    : 'SMS number required for Messages (Text).';

  const openSmsModal = (enableAfterSave: boolean) => {
    setPendingMessagesEnable(enableAfterSave);
    setSmsPhoneError('');
    setSmsPhoneInput('');
    setIsSmsModalOpen(true);
  };

  const closeSmsModal = () => {
    setIsSmsModalOpen(false);
    setSmsPhoneInput('');
    setSmsPhoneError('');
    setPendingMessagesEnable(false);
  };

  const handleConnectorToggle = async (connectorKey: ConnectorKey) => {
    setConnectError('');

    if (connectorKey === 'messages') {
      if (!connectors.messages) {
        if (!isSmsConfigured) {
          openSmsModal(true);
          return;
        }

        setConnector('messages', true);
        return;
      }

      toggleConnector(connectorKey);
      return;
    }

    if (connectorKey === 'gmail' || connectorKey === 'google-calendar') {
      if (!googleStatus.connected) {
        try {
          await connectGoogle(connectorKey);
        } catch (error) {
          setConnectError(error instanceof Error ? error.message : 'Unable to start Google connector OAuth flow.');
        }
        return;
      }
    }

    toggleConnector(connectorKey);
  };

  const handleDisconnectGoogleAccount = async () => {
    setConnectError('');

    try {
      await disconnectGoogle();
    } catch (error) {
      setConnectError(error instanceof Error ? error.message : 'Unable to disconnect Google account.');
    }
  };

  const handleSaveSmsNumber = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const trimmed = smsPhoneInput.trim();
    if (!trimmed) {
      setSmsPhoneError('Enter a phone number in E.164 format (example: +15551234567).');
      return;
    }

    const result = await saveMessagePhone(trimmed);
    if (!result.ok) {
      setSmsPhoneError(result.error || 'Unable to save SMS number.');
      return;
    }

    closeSmsModal();

    if (pendingMessagesEnable) {
      setConnector('messages', true);
    }
  };

  return (
    <div className="min-h-screen overflow-hidden bg-[#060607] text-white">
      <div className="mx-auto flex min-h-screen w-full max-w-[1440px]">
        <ChatSidebar activeSection="customize" />

        <main className="flex flex-1 px-4 pb-6 pt-20 sm:px-8 sm:py-6 lg:px-12">
          <section className="mx-auto flex w-full max-w-5xl flex-col gap-6">
            <header className="rounded-3xl border border-cyan-300/20 bg-[radial-gradient(circle_at_88%_14%,rgba(34,211,238,0.18),transparent_42%),linear-gradient(180deg,rgba(17,20,28,0.96),rgba(11,13,18,0.98))] px-6 py-6 shadow-[0_24px_80px_rgba(2,6,23,0.42)]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs font-semibold uppercase tracking-[0.25em] text-cyan-200/85">Connectors</p>
                <span className={[
                  'inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold',
                  isRealtimeMode
                    ? 'border-emerald-300/35 bg-emerald-400/10 text-emerald-100'
                    : 'border-slate-300/35 bg-slate-400/10 text-slate-100',
                ].join(' ')}>
                  {isRealtimeMode ? <Zap className="h-3.5 w-3.5" /> : <Clock3 className="h-3.5 w-3.5" />}
                  {isRealtimeMode ? 'Realtime Connector Mode' : 'No Realtime Data Yet'}
                </span>
              </div>
              <h1 className="mt-2 text-3xl font-semibold leading-tight text-white sm:text-4xl">Connector Integrations</h1>
              <p className="mt-2 text-sm text-slate-300/90 sm:text-base">
                Connectors stay empty until you have live chats, reminders, or other realtime activity to sync.
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-cyan-100/90">
                <span className="rounded-full border border-cyan-300/25 bg-cyan-400/10 px-2.5 py-1">{oauthStatus}</span>
                <span className="rounded-full border border-cyan-300/25 bg-cyan-400/10 px-2.5 py-1">{pushStatusLabel}</span>
                {googleStatus.connected ? (
                  <button
                    type="button"
                    onClick={() => {
                      void handleDisconnectGoogleAccount();
                    }}
                    className="rounded-full border border-rose-300/30 bg-rose-400/10 px-2.5 py-1 font-semibold text-rose-100 transition hover:bg-rose-400/20"
                  >
                    Disconnect Google Account
                  </button>
                ) : null}
              </div>
              {connectError ? <p className="mt-2 text-xs text-rose-200">{connectError}</p> : null}
              {pushError ? <p className="mt-1 text-xs text-amber-200">{pushError}</p> : null}
              {messagePhoneError ? <p className="mt-1 text-xs text-rose-200">{messagePhoneError}</p> : null}
            </header>

            <article className="rounded-3xl border border-white/10 bg-[#0e1118]/95 p-5 shadow-[0_12px_35px_rgba(2,8,24,0.45)] sm:p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-semibold text-white sm:text-xl">Connector Runtime</h2>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={runSyncNow}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-300/35 bg-cyan-400/12 px-3 py-1.5 text-xs font-semibold text-cyan-100 transition hover:bg-cyan-400/20 sm:text-sm"
                  >
                    <RefreshCcw className="h-3.5 w-3.5" />
                    Sync Now
                  </button>
                  <button
                    type="button"
                    onClick={clearActivity}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.08] sm:text-sm"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Clear Feed
                  </button>
                </div>
              </div>

              {isIncognito ? (
                <div className="mb-3 rounded-2xl border border-amber-300/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">
                  Incognito mode is enabled. External connector sync is paused until incognito is turned off.
                </div>
              ) : null}

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-2xl border border-white/10 bg-[#141b28] px-4 py-3">
                  <p className="text-xs uppercase tracking-[0.12em] text-slate-400">Chats</p>
                  <p className="mt-1 text-xl font-semibold text-white">{realtimeStats.chats}</p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-[#141b28] px-4 py-3">
                  <p className="text-xs uppercase tracking-[0.12em] text-slate-400">Reminders</p>
                  <p className="mt-1 text-xl font-semibold text-white">{realtimeStats.reminders}</p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-[#141b28] px-4 py-3">
                  <p className="text-xs uppercase tracking-[0.12em] text-slate-400">Scheduled</p>
                  <p className="mt-1 text-xl font-semibold text-white">{realtimeStats.scheduledReminders}</p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-[#141b28] px-4 py-3">
                  <p className="text-xs uppercase tracking-[0.12em] text-slate-400">Completed</p>
                  <p className="mt-1 text-xl font-semibold text-white">{realtimeStats.completedReminders}</p>
                </div>
              </div>
            </article>

            <article className="rounded-3xl border border-white/10 bg-[#0e1118]/95 p-5 shadow-[0_12px_35px_rgba(2,8,24,0.45)] sm:p-6">
              <h2 className="mb-4 text-lg font-semibold text-white sm:text-xl">Available Connectors</h2>

              <ul className="space-y-3">
                {CONNECTORS.map((connector) => {
                  const Icon = connector.icon;
                  const enabled = connectors[connector.key];
                  const isGoogleConnector = connector.key === 'gmail' || connector.key === 'google-calendar';
                  const ctaLabel = isGoogleConnector
                    ? !googleStatus.connected
                      ? 'Connect Google'
                      : enabled
                        ? 'Disable'
                        : 'Enable'
                    : enabled
                      ? 'Disconnect'
                      : 'Connect';

                  return (
                    <li
                      key={connector.key}
                      className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#141b28] px-4 py-3"
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <span className="mt-0.5 inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/12 bg-white/[0.04]">
                          {connector.iconSrc ? (
                            <Image
                              src={connector.iconSrc}
                              alt={`${connector.label} icon`}
                              width={20}
                              height={20}
                              className="h-5 w-5 object-contain"
                            />
                          ) : Icon ? (
                            <Icon className={`h-5 w-5 ${connector.iconClassName ?? 'text-white/85'}`} />
                          ) : null}
                        </span>

                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-white sm:text-base">{connector.label}</p>
                          <p className="mt-0.5 text-xs text-slate-300/85 sm:text-sm">{connector.description}</p>
                          {connector.key === 'messages' ? (
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-300/80">
                              <span>{smsStatusLabel}</span>
                              <button
                                type="button"
                                onClick={() => openSmsModal(false)}
                                className="rounded-md border border-white/15 bg-white/[0.04] px-2 py-0.5 text-[11px] text-white/70 transition hover:bg-white/[0.08]"
                              >
                                {isSmsConfigured ? 'Update number' : 'Add number'}
                              </button>
                            </div>
                          ) : null}
                          {enabled ? (
                            <p className="mt-1 inline-flex items-center gap-1 text-xs text-emerald-200">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Connected
                            </p>
                          ) : isGoogleConnector && !googleStatus.connected ? (
                            <p className="mt-1 text-xs text-amber-200">Google OAuth required for realtime delivery.</p>
                          ) : null}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          void handleConnectorToggle(connector.key);
                        }}
                        className={[
                          'inline-flex min-w-[102px] items-center justify-center rounded-lg border px-3 py-1.5 text-xs font-semibold transition sm:text-sm',
                          enabled
                            ? 'border-emerald-300/35 bg-emerald-400/12 text-emerald-100 hover:bg-emerald-400/18'
                            : 'border-cyan-300/35 bg-cyan-400/12 text-cyan-100 hover:bg-cyan-400/18',
                          isGoogleConnector && !googleStatus.connected ? 'opacity-90' : '',
                        ].join(' ')}
                      >
                        {ctaLabel}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </article>

            <article className="rounded-3xl border border-white/10 bg-[#0e1118]/95 p-5 shadow-[0_12px_35px_rgba(2,8,24,0.45)] sm:p-6">
              <h2 className="mb-4 text-lg font-semibold text-white sm:text-xl">Connector Activity Feed</h2>

              {activity.length === 0 ? (
                <div className="rounded-2xl border border-white/10 bg-[#141b28] px-4 py-3 text-sm text-slate-300">
                  No connector activity yet. Connect channels and press Sync Now to start delivery logs.
                </div>
              ) : (
                <ul className="space-y-3">
                  {activity.map((entry) => (
                    <li key={entry.id} className="rounded-2xl border border-white/10 bg-[#141b28] px-4 py-3">
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <p className="inline-flex items-center gap-2 text-sm font-semibold text-white">
                          <Link2 className="h-4 w-4 text-cyan-300" />
                          {entry.title}
                        </p>
                        <span className={[
                          'rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.08em]',
                          statusClasses(entry.status),
                        ].join(' ')}>
                          {entry.status}
                        </span>
                      </div>
                      <p className="text-sm text-slate-300">{entry.description}</p>
                      <p className="mt-2 text-xs text-slate-400">{formatRelativeTime(entry.createdAt)}</p>
                    </li>
                  ))}
                </ul>
              )}
            </article>

            {isSmsModalOpen ? (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 backdrop-blur-[2px]">
                <div className="relative w-full max-w-lg rounded-3xl border border-white/12 bg-[linear-gradient(180deg,rgba(28,30,33,0.98),rgba(20,22,25,0.98))] p-5 shadow-[0_32px_90px_rgba(0,0,0,0.55)] sm:p-6">
                  <button
                    type="button"
                    onClick={closeSmsModal}
                    className="absolute right-4 top-4 rounded-lg border border-white/10 p-1.5 text-white/60 transition hover:bg-white/[0.07] hover:text-white"
                    aria-label="Close SMS number dialog"
                  >
                    <X className="h-4 w-4" />
                  </button>

                  <h2 className="pr-8 text-2xl font-semibold tracking-tight text-white/90 sm:text-[2rem]">SMS number for Messages</h2>
                  <p className="mt-2 text-sm text-slate-300/90">
                    Twilio trial numbers require E.164 format (example: +15551234567). Verified numbers receive SMS during trial.
                  </p>

                  <form onSubmit={handleSaveSmsNumber} className="mt-4 space-y-4">
                    <div>
                      <label htmlFor="sms-phone" className="mb-1.5 block text-sm text-white/70">
                        Phone number
                      </label>
                      <input
                        id="sms-phone"
                        type="tel"
                        value={smsPhoneInput}
                        onChange={(event) => {
                          setSmsPhoneInput(event.target.value);
                          if (smsPhoneError) {
                            setSmsPhoneError('');
                          }
                        }}
                        placeholder="+15551234567"
                        className="w-full rounded-xl border border-cyan-300/35 bg-white/[0.03] px-4 py-2.5 text-white placeholder:text-white/40 outline-none transition focus:border-cyan-200/55"
                      />
                    </div>

                    {smsPhoneError ? <p className="text-sm text-rose-300">{smsPhoneError}</p> : null}

                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={closeSmsModal}
                        className="rounded-xl border border-white/14 bg-transparent px-4 py-2 text-sm font-medium text-white/75 transition hover:bg-white/[0.06] hover:text-white"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={messagePhoneStatus === 'saving'}
                        className="rounded-xl border border-white/20 bg-white/90 px-4 py-2 text-sm font-semibold text-black transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-55"
                      >
                        Save number
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            ) : null}
          </section>
        </main>
      </div>
    </div>
  );
}
