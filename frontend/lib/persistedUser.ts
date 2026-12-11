const USER_STORE_STORAGE_KEY = 'manas:user-store';

type UserStorePayload = {
  state?: { userId?: unknown };
  userId?: unknown;
};

export const loadPersistedUserId = (): string | null => {
  if (typeof window === 'undefined') {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(USER_STORE_STORAGE_KEY);
    if (!raw) {
      return null;
    }

    const parsed = JSON.parse(raw) as UserStorePayload;
    const candidate = parsed?.state?.userId ?? parsed?.userId;
    return typeof candidate === 'string' && candidate.trim().length > 0 ? candidate : null;
  } catch {
    return null;
  }
};
