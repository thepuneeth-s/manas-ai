'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { MANAS_LOCAL_DATA_UPDATED_EVENT } from '@/lib/localDataEvents';
import { LEGACY_INCOGNITO_STORAGE_KEY, incognitoStorageKey, loadIncognitoMode, saveIncognitoMode } from '@/lib/incognitoMode';
import { useUserStore } from '@/store/userStore';

export function useIncognitoMode() {
  const userId = useUserStore((state) => state.userId);
  const scopedKey = useMemo(() => incognitoStorageKey(userId), [userId]);
  const [isIncognito, setIsIncognito] = useState(false);
  const [isHydrated, setIsHydrated] = useState(false);

  const hydrate = useCallback(() => {
    setIsIncognito(loadIncognitoMode(userId));
    setIsHydrated(true);
  }, [userId]);

  useEffect(() => {
    hydrate();

    const shouldSyncForKey = (key: string | null | undefined) => {
      return !key || key === scopedKey || key === LEGACY_INCOGNITO_STORAGE_KEY;
    };

    const onStorage = (event: StorageEvent) => {
      if (shouldSyncForKey(event.key)) {
        hydrate();
      }
    };

    const onLocalDataUpdated = (event: Event) => {
      const customEvent = event as CustomEvent<{ key?: string }>;
      if (shouldSyncForKey(customEvent.detail?.key)) {
        hydrate();
      }
    };

    const onFocus = () => {
      hydrate();
    };

    window.addEventListener('storage', onStorage);
    window.addEventListener(MANAS_LOCAL_DATA_UPDATED_EVENT, onLocalDataUpdated as EventListener);
    window.addEventListener('focus', onFocus);

    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(MANAS_LOCAL_DATA_UPDATED_EVENT, onLocalDataUpdated as EventListener);
      window.removeEventListener('focus', onFocus);
    };
  }, [hydrate, scopedKey]);

  const setIncognito = useCallback((enabled: boolean) => {
    saveIncognitoMode(userId, enabled);
    setIsIncognito(enabled);
    setIsHydrated(true);
  }, [userId]);

  const toggleIncognito = useCallback(() => {
    setIncognito(!isIncognito);
  }, [isIncognito, setIncognito]);

  return {
    isIncognito,
    isHydrated,
    setIncognito,
    toggleIncognito,
  };
}
