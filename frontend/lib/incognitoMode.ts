import { notifyLocalDataUpdated } from '@/lib/localDataEvents';

export const LEGACY_INCOGNITO_STORAGE_KEY = 'manas:incognito-mode';

export function incognitoStorageKey(userId: string | null) {
  return `manas:incognito-mode:${userId ?? 'guest'}`;
}

export function loadIncognitoMode(userId: string | null) {
  if (typeof window === 'undefined') {
    return false;
  }

  const scopedKey = incognitoStorageKey(userId);
  const scopedValue = window.localStorage.getItem(scopedKey);
  if (scopedValue !== null) {
    return scopedValue === '1';
  }

  return window.localStorage.getItem(LEGACY_INCOGNITO_STORAGE_KEY) === '1';
}

export function saveIncognitoMode(userId: string | null, enabled: boolean) {
  if (typeof window === 'undefined') {
    return;
  }

  const value = enabled ? '1' : '0';
  const scopedKey = incognitoStorageKey(userId);

  window.localStorage.setItem(scopedKey, value);
  window.localStorage.setItem(LEGACY_INCOGNITO_STORAGE_KEY, value);

  notifyLocalDataUpdated(scopedKey);
  notifyLocalDataUpdated(LEGACY_INCOGNITO_STORAGE_KEY);
}
