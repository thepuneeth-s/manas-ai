export const MANAS_LOCAL_DATA_UPDATED_EVENT = 'manas:local-data-updated';

type LocalDataUpdatedDetail = {
  key: string;
};

export function notifyLocalDataUpdated(key: string) {
  if (typeof window === 'undefined') {
    return;
  }

  try {
    window.dispatchEvent(new CustomEvent<LocalDataUpdatedDetail>(MANAS_LOCAL_DATA_UPDATED_EVENT, {
      detail: { key },
    }));
  } catch {
    // Best-effort local data event; ignore environments without CustomEvent support.
  }
}
