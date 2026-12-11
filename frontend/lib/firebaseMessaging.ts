import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getMessaging, getToken, isSupported, onMessage, type Messaging, type MessagePayload } from 'firebase/messaging';

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || '',
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || '',
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || '',
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || '',
};

const firebaseVapidKey = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY || '';

function hasFirebaseMessagingConfig() {
  return Boolean(
    firebaseConfig.apiKey
      && firebaseConfig.authDomain
      && firebaseConfig.projectId
      && firebaseConfig.storageBucket
      && firebaseConfig.messagingSenderId
      && firebaseConfig.appId
      && firebaseVapidKey,
  );
}

function getFirebaseApp(): FirebaseApp | null {
  if (!hasFirebaseMessagingConfig()) {
    return null;
  }

  if (getApps().length > 0) {
    return getApp();
  }

  return initializeApp(firebaseConfig);
}

function buildServiceWorkerUrl() {
  const query = new URLSearchParams({
    apiKey: firebaseConfig.apiKey,
    authDomain: firebaseConfig.authDomain,
    projectId: firebaseConfig.projectId,
    storageBucket: firebaseConfig.storageBucket,
    messagingSenderId: firebaseConfig.messagingSenderId,
    appId: firebaseConfig.appId,
  });

  return `/firebase-messaging-sw.js?${query.toString()}`;
}

async function getFirebaseMessaging(): Promise<Messaging | null> {
  if (typeof window === 'undefined') {
    return null;
  }

  if (!hasFirebaseMessagingConfig()) {
    return null;
  }

  if (!(await isSupported())) {
    return null;
  }

  const app = getFirebaseApp();
  if (!app) {
    return null;
  }

  return getMessaging(app);
}

export async function requestPushPermissionAndToken(): Promise<{
  token: string;
  permission: NotificationPermission | 'unsupported';
  error?: string;
}> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined' || !('serviceWorker' in navigator)) {
    return {
      token: '',
      permission: 'unsupported',
      error: 'Push notifications are not supported in this browser.',
    };
  }

  const messaging = await getFirebaseMessaging();
  if (!messaging) {
    return {
      token: '',
      permission: 'unsupported',
      error: 'Firebase Cloud Messaging is not configured or not supported in this browser.',
    };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return {
      token: '',
      permission,
      error: permission === 'denied'
        ? 'Notification permission was denied. Enable notifications in browser settings.'
        : 'Notification permission was not granted.',
    };
  }

  try {
    const serviceWorkerRegistration = await navigator.serviceWorker.register(buildServiceWorkerUrl());

    const token = await getToken(messaging, {
      vapidKey: firebaseVapidKey,
      serviceWorkerRegistration,
    });

    if (!token) {
      return {
        token: '',
        permission,
        error: 'Unable to get a Firebase push token for this device.',
      };
    }

    return { token, permission };
  } catch (error) {
    return {
      token: '',
      permission,
      error: error instanceof Error ? error.message : 'Unable to initialize push notifications.',
    };
  }
}

export async function subscribeToForegroundPushMessages(
  onPayload: (payload: MessagePayload) => void,
): Promise<() => void> {
  const messaging = await getFirebaseMessaging();
  if (!messaging) {
    return () => undefined;
  }

  return onMessage(messaging, onPayload);
}
