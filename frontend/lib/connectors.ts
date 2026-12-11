import { notifyLocalDataUpdated } from '@/lib/localDataEvents';

export type ConnectorKey = 'messages' | 'notifications' | 'gmail' | 'google-calendar';

export type ConnectorState = Record<ConnectorKey, boolean>;

export type ConnectorActivityKind = 'realtime';

export type ConnectorActivityStatus = 'preview' | 'sent' | 'paused';

export type ConnectorActivityEntry = {
  id: string;
  connector: ConnectorKey;
  title: string;
  description: string;
  kind: ConnectorActivityKind;
  status: ConnectorActivityStatus;
  createdAt: string;
};

export type ConnectorRuntimeFingerprintState = Record<ConnectorKey, string>;

export const CONNECTOR_KEYS: ConnectorKey[] = ['messages', 'notifications', 'gmail', 'google-calendar'];

export function defaultConnectorState(): ConnectorState {
  return {
    messages: false,
    notifications: true,
    gmail: false,
    'google-calendar': false,
  };
}

export function connectorStorageKey(userId: string | null) {
  return `manas:connectors:${userId ?? 'guest'}`;
}

export function connectorActivityStorageKey(userId: string | null) {
  return `manas:connector-activity:${userId ?? 'guest'}`;
}

export function connectorRuntimeFingerprintStorageKey(userId: string | null) {
  return `manas:connector-runtime-fingerprints:${userId ?? 'guest'}`;
}

function parseConnectorState(rawValue: string | null): ConnectorState {
  if (!rawValue) {
    return defaultConnectorState();
  }

  try {
    const parsed = JSON.parse(rawValue) as Partial<Record<ConnectorKey, unknown>>;
    const legacyWhatsapp = parsed as unknown as { whatsapp?: unknown };
    return {
      messages: Boolean(parsed.messages ?? legacyWhatsapp.whatsapp),
      notifications: Boolean(parsed.notifications),
      gmail: Boolean(parsed.gmail),
      'google-calendar': Boolean(parsed['google-calendar']),
    };
  } catch {
    return defaultConnectorState();
  }
}

export function loadConnectorState(userId: string | null): ConnectorState {
  if (typeof window === 'undefined') {
    return defaultConnectorState();
  }

  return parseConnectorState(window.localStorage.getItem(connectorStorageKey(userId)));
}

export function saveConnectorState(userId: string | null, state: ConnectorState) {
  if (typeof window === 'undefined') {
    return;
  }

  const key = connectorStorageKey(userId);
  window.localStorage.setItem(key, JSON.stringify(state));
  notifyLocalDataUpdated(key);
}

function isValidConnectorKey(value: unknown): value is ConnectorKey {
  return value === 'messages' || value === 'notifications' || value === 'gmail' || value === 'google-calendar';
}

function normalizeConnectorKey(value: unknown): ConnectorKey | null {
  if (value === 'whatsapp') {
    return 'messages';
  }

  return isValidConnectorKey(value) ? value : null;
}

function isValidActivityKind(value: unknown): value is ConnectorActivityKind {
  return value === 'realtime';
}

function isValidActivityStatus(value: unknown): value is ConnectorActivityStatus {
  return value === 'preview' || value === 'sent' || value === 'paused';
}

export function loadConnectorActivity(userId: string | null): ConnectorActivityEntry[] {
  if (typeof window === 'undefined') {
    return [];
  }

  const key = connectorActivityStorageKey(userId);
  const rawValue = window.localStorage.getItem(key);
  if (!rawValue) {
    return [];
  }

  try {
    const parsed = JSON.parse(rawValue) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }

    const entries = parsed
      .map((item): ConnectorActivityEntry | null => {
        if (!item || typeof item !== 'object') {
          return null;
        }

        const candidate = item as Partial<ConnectorActivityEntry> & { connector?: unknown };
        const connector = normalizeConnectorKey(candidate.connector);
        if (!connector) {
          return null;
        }

        if (
          typeof candidate.id !== 'string'
          || typeof candidate.title !== 'string'
          || typeof candidate.description !== 'string'
          || !isValidActivityKind(candidate.kind)
          || !isValidActivityStatus(candidate.status)
          || typeof candidate.createdAt !== 'string'
        ) {
          return null;
        }

        return {
          ...candidate,
          connector,
        } as ConnectorActivityEntry;
      })
      .filter((item): item is ConnectorActivityEntry => Boolean(item))
      .slice(0, 120);

    const filteredEntries = entries.filter((entry) => entry.kind === 'realtime');
    if (filteredEntries.length !== entries.length) {
      saveConnectorActivity(userId, filteredEntries);
    }

    return filteredEntries.sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt));
  } catch {
    return [];
  }
}

export function saveConnectorActivity(userId: string | null, entries: ConnectorActivityEntry[]) {
  if (typeof window === 'undefined') {
    return;
  }

  const key = connectorActivityStorageKey(userId);
  const sanitized = entries.slice(0, 120);

  window.localStorage.setItem(key, JSON.stringify(sanitized));
  notifyLocalDataUpdated(key);
}

export function appendConnectorActivity(userId: string | null, entry: Omit<ConnectorActivityEntry, 'id' | 'createdAt'>) {
  const existing = loadConnectorActivity(userId);
  const nextEntry: ConnectorActivityEntry = {
    ...entry,
    id: `connector-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: new Date().toISOString(),
  };

  saveConnectorActivity(userId, [nextEntry, ...existing]);
  return nextEntry;
}

export function loadConnectorRuntimeFingerprints(userId: string | null): ConnectorRuntimeFingerprintState {
  if (typeof window === 'undefined') {
    return {
      messages: '',
      notifications: '',
      gmail: '',
      'google-calendar': '',
    };
  }

  const rawValue = window.localStorage.getItem(connectorRuntimeFingerprintStorageKey(userId));
  if (!rawValue) {
    return {
      messages: '',
      notifications: '',
      gmail: '',
      'google-calendar': '',
    };
  }

  try {
    const parsed = JSON.parse(rawValue) as Partial<Record<ConnectorKey, unknown>> & { whatsapp?: unknown };
    return {
      messages: typeof parsed.messages === 'string'
        ? parsed.messages
        : (typeof parsed.whatsapp === 'string' ? parsed.whatsapp : ''),
      notifications: typeof parsed.notifications === 'string' ? parsed.notifications : '',
      gmail: typeof parsed.gmail === 'string' ? parsed.gmail : '',
      'google-calendar': typeof parsed['google-calendar'] === 'string' ? parsed['google-calendar'] : '',
    };
  } catch {
    return {
      messages: '',
      notifications: '',
      gmail: '',
      'google-calendar': '',
    };
  }
}

export function saveConnectorRuntimeFingerprints(userId: string | null, fingerprints: ConnectorRuntimeFingerprintState) {
  if (typeof window === 'undefined') {
    return;
  }

  const key = connectorRuntimeFingerprintStorageKey(userId);
  window.localStorage.setItem(key, JSON.stringify(fingerprints));
  notifyLocalDataUpdated(key);
}
