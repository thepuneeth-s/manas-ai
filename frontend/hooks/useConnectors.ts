'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { requestPushPermissionAndToken, subscribeToForegroundPushMessages } from '@/lib/firebaseMessaging';
import { fetchMessagePhone, removeMessagePhone, storeMessagePhone } from '@/lib/messageConnectors';
import { MANAS_LOCAL_DATA_UPDATED_EVENT } from '@/lib/localDataEvents';
import { syncConnectorRuntimeState } from '@/lib/connectorState';
import {
  disconnectGoogleConnectorAccount,
  fetchGoogleConnectorStatus,
  startGoogleConnectorOAuth,
  type GoogleConnectorStatus,
} from '@/lib/googleConnectors';
import { registerPushDeviceToken, unregisterPushDeviceToken } from '@/lib/pushConnectors';
import { type ConnectorKey, type ConnectorState, connectorStorageKey, defaultConnectorState, loadConnectorState, saveConnectorState } from '@/lib/connectors';
import { useUserStore } from '@/store/userStore';

export function useConnectors() {
  const userId = useUserStore((state) => state.userId);
  const storageKey = useMemo(() => connectorStorageKey(userId), [userId]);
  const [connectors, setConnectors] = useState<ConnectorState>(defaultConnectorState);
  const [connectorsHydrated, setConnectorsHydrated] = useState(false);
  const [googleStatus, setGoogleStatus] = useState<GoogleConnectorStatus>({ connected: false, scopes: [] });
  const [pushStatus, setPushStatus] = useState<'idle' | 'connected' | 'blocked' | 'unavailable' | 'error'>('idle');
  const [pushError, setPushError] = useState('');
  const [messagePhone, setMessagePhone] = useState<{ configured: boolean; masked: string | null }>({
    configured: false,
    masked: null,
  });
  const [messagePhoneStatus, setMessagePhoneStatus] = useState<'idle' | 'loading' | 'saving' | 'ready' | 'error'>('idle');
  const [messagePhoneError, setMessagePhoneError] = useState('');
  const registeredPushTokenRef = useRef('');
  const pushTokenOwnerRef = useRef<string | null>(null);
  const syncedConnectorSnapshotRef = useRef('');

  const attemptPushRegistration = useCallback(async (shouldEnablePush: boolean, isCancelled?: () => boolean) => {
    if (!userId) {
      return;
    }

    const updateState = (status: typeof pushStatus, error: string) => {
      if (isCancelled?.()) {
        return;
      }
      setPushStatus(status);
      setPushError(error);
    };

    if (!shouldEnablePush) {
      const existingToken = registeredPushTokenRef.current;
      if (existingToken && pushTokenOwnerRef.current === userId) {
        try {
          await unregisterPushDeviceToken({ device_token: existingToken });
        } catch {
          // Best-effort unregister to avoid stale tokens.
        }
      }

      registeredPushTokenRef.current = '';
      pushTokenOwnerRef.current = userId;
      updateState('idle', '');
      return;
    }

    const pushPermission = await requestPushPermissionAndToken();
    if (!pushPermission.token) {
      if (pushPermission.permission === 'denied') {
        updateState('blocked', pushPermission.error || 'Notification permission was denied.');
      } else if (pushPermission.permission === 'unsupported') {
        updateState('unavailable', pushPermission.error || 'Push notifications are not supported in this browser.');
      } else {
        updateState('error', pushPermission.error || 'Unable to register this device for realtime notifications.');
      }
      return;
    }

    if (
      registeredPushTokenRef.current === pushPermission.token
      && pushTokenOwnerRef.current === userId
    ) {
      updateState('connected', '');
      return;
    }

    let result;
    try {
      result = await registerPushDeviceToken({
        device_token: pushPermission.token,
        device_platform: 'web',
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        user_agent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
        device_label: typeof navigator !== 'undefined' ? navigator.platform : 'web',
      });
    } catch (error) {
      updateState('error', error instanceof Error ? error.message : 'Unable to register this device for realtime notifications.');
      return;
    }

    if (!result.response.ok) {
      updateState('error', String(result.payload?.detail || 'Unable to register this device for realtime notifications.'));
      return;
    }

    registeredPushTokenRef.current = pushPermission.token;
    pushTokenOwnerRef.current = userId;
    updateState('connected', '');
  }, [userId]);

  const hydrate = useCallback(() => {
    setConnectors(loadConnectorState(userId));
    setConnectorsHydrated(true);
  }, [userId]);

  const hydrateGoogleStatus = useCallback(async () => {
    try {
      const status = await fetchGoogleConnectorStatus();
      setGoogleStatus(status);

      if (!status.connected) {
        setConnectors((prev) => {
          if (!prev.gmail && !prev['google-calendar']) {
            return prev;
          }

          const next = {
            ...prev,
            gmail: false,
            'google-calendar': false,
          };

          saveConnectorState(userId, next);
          return next;
        });
      }
    } catch {
      setGoogleStatus({ connected: false, scopes: [], needs_reconnect: false });
    }
  }, [userId]);

  const refreshMessagePhone = useCallback(async () => {
    if (!userId) {
      setMessagePhone({ configured: false, masked: null });
      setMessagePhoneStatus('idle');
      setMessagePhoneError('');
      return;
    }

    setMessagePhoneStatus('loading');
    setMessagePhoneError('');

    const result = await fetchMessagePhone();
    if (!result.response.ok) {
      const detail = result.payload?.detail ?? 'Unable to load SMS number.';
      setMessagePhoneStatus('error');
      setMessagePhoneError(detail);
      return;
    }

    const configured = Boolean(result.payload?.configured);
    const masked = result.payload?.masked_phone_number ?? null;
    setMessagePhone({ configured, masked });
    setMessagePhoneStatus('ready');
  }, [userId]);

  const saveMessagePhone = useCallback(async (phoneNumber: string) => {
    if (!userId) {
      const error = 'Authentication required to save SMS number.';
      setMessagePhoneStatus('error');
      setMessagePhoneError(error);
      return { ok: false, error };
    }

    setMessagePhoneStatus('saving');
    setMessagePhoneError('');

    const result = await storeMessagePhone(phoneNumber);
    if (!result.response.ok) {
      const detail = result.payload?.detail ?? 'Unable to save SMS number.';
      setMessagePhoneStatus('error');
      setMessagePhoneError(detail);
      return { ok: false, error: detail };
    }

    const masked = result.payload?.masked_phone_number ?? null;
    setMessagePhone({ configured: true, masked });
    setMessagePhoneStatus('ready');
    return { ok: true };
  }, [userId]);

  const clearMessagePhone = useCallback(async () => {
    if (!userId) {
      const error = 'Authentication required to remove SMS number.';
      setMessagePhoneStatus('error');
      setMessagePhoneError(error);
      return { ok: false, error };
    }

    setMessagePhoneStatus('saving');
    setMessagePhoneError('');

    const result = await removeMessagePhone();
    if (!result.response.ok) {
      const detail = result.payload?.detail ?? 'Unable to remove SMS number.';
      setMessagePhoneStatus('error');
      setMessagePhoneError(detail);
      return { ok: false, error: detail };
    }

    setMessagePhone({ configured: false, masked: null });
    setMessagePhoneStatus('ready');
    return { ok: true };
  }, [userId]);

  useEffect(() => {
    hydrate();
    void hydrateGoogleStatus();
    void refreshMessagePhone();

    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key === storageKey) {
        hydrate();
      }
    };

    const onLocalDataUpdated = (event: Event) => {
      const customEvent = event as CustomEvent<{ key?: string }>;
      if (!customEvent.detail?.key || customEvent.detail.key === storageKey) {
        hydrate();
      }
    };

    const onFocus = () => {
      hydrate();
      void hydrateGoogleStatus();
      void refreshMessagePhone();
    };

    window.addEventListener('storage', onStorage);
    window.addEventListener(MANAS_LOCAL_DATA_UPDATED_EVENT, onLocalDataUpdated as EventListener);
    window.addEventListener('focus', onFocus);

    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(MANAS_LOCAL_DATA_UPDATED_EVENT, onLocalDataUpdated as EventListener);
      window.removeEventListener('focus', onFocus);
    };
  }, [hydrate, hydrateGoogleStatus, refreshMessagePhone, storageKey]);

  useEffect(() => {
    if (!connectorsHydrated || !userId) {
      return;
    }

    const snapshot = JSON.stringify(connectors);
    if (snapshot === syncedConnectorSnapshotRef.current) {
      return;
    }

    let cancelled = false;
    const timeout = window.setTimeout(async () => {
      const result = await syncConnectorRuntimeState({
        notifications: connectors.notifications,
        messages: connectors.messages,
        gmail: connectors.gmail,
        'google-calendar': connectors['google-calendar'],
      }).catch(() => null);

      if (cancelled || !result || !result.response.ok) {
        return;
      }

      syncedConnectorSnapshotRef.current = snapshot;
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [connectors, connectorsHydrated, userId]);

  useEffect(() => {
    let cancelled = false;

    const syncPushRegistration = async () => {
      const shouldEnablePush = connectors.notifications || connectors.messages;
      await attemptPushRegistration(shouldEnablePush, () => cancelled);
    };

    void syncPushRegistration();

    return () => {
      cancelled = true;
    };
  }, [attemptPushRegistration, connectors.messages, connectors.notifications]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const shouldEnablePush = connectors.notifications || connectors.messages;
    if (!shouldEnablePush) {
      return;
    }

    const refreshIfVisible = () => {
      if (document.visibilityState !== 'visible') {
        return;
      }

      if (pushStatus === 'connected') {
        return;
      }

      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        void attemptPushRegistration(true);
      }
    };

    window.addEventListener('focus', refreshIfVisible);
    document.addEventListener('visibilitychange', refreshIfVisible);

    return () => {
      window.removeEventListener('focus', refreshIfVisible);
      document.removeEventListener('visibilitychange', refreshIfVisible);
    };
  }, [attemptPushRegistration, connectors.messages, connectors.notifications, pushStatus]);

  const requestPushRegistration = useCallback(async (forceEnable?: boolean) => {
    const shouldEnablePush = forceEnable ?? (connectors.notifications || connectors.messages);
    await attemptPushRegistration(shouldEnablePush);
  }, [attemptPushRegistration, connectors.messages, connectors.notifications]);

  useEffect(() => {
    let unsubscribe: (() => void) | null = null;
    let cancelled = false;

    const setupForegroundPush = async () => {
      unsubscribe = await subscribeToForegroundPushMessages((payload) => {
        if (cancelled) {
          return;
        }

        const notification = payload.notification || {};
        const title = String(notification.title || 'Manas AI');
        const body = String(notification.body || 'You have a new realtime update.');

        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          new Notification(title, { body });
        }
      });
    };

    void setupForegroundPush();

    return () => {
      cancelled = true;
      if (unsubscribe) {
        unsubscribe();
      }
    };
  }, []);

  const setConnector = useCallback((key: ConnectorKey, enabled: boolean) => {
    setConnectors((prev) => {
      const next = {
        ...prev,
        [key]: enabled,
      };

      saveConnectorState(userId, next);
      return next;
    });
  }, [userId]);

  const toggleConnector = useCallback((key: ConnectorKey) => {
    setConnectors((prev) => {
      const next = {
        ...prev,
        [key]: !prev[key],
      };

      saveConnectorState(userId, next);
      return next;
    });
  }, [userId]);

  const connectGoogle = useCallback(async (connector: 'gmail' | 'google-calendar' | 'both' = 'both') => {
    const authUrl = await startGoogleConnectorOAuth(connector, '/customize');
    window.location.assign(authUrl);
  }, []);

  const disconnectGoogle = useCallback(async () => {
    await disconnectGoogleConnectorAccount();

    setConnectors((prev) => {
      const next = {
        ...prev,
        gmail: false,
        'google-calendar': false,
      };
      saveConnectorState(userId, next);
      return next;
    });

    setGoogleStatus({ connected: false, scopes: [], needs_reconnect: false });
  }, [userId]);

  return {
    connectors,
    setConnector,
    toggleConnector,
    pushStatus,
    pushError,
    messagePhone,
    messagePhoneStatus,
    messagePhoneError,
    saveMessagePhone,
    clearMessagePhone,
    refreshMessagePhone,
    requestPushRegistration,
    googleStatus,
    connectGoogle,
    disconnectGoogle,
    refreshGoogleStatus: hydrateGoogleStatus,
  };
}
