/* eslint-disable no-undef */

importScripts('https://www.gstatic.com/firebasejs/10.13.2/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.13.2/firebase-messaging-compat.js');

(function bootstrapFirebaseMessagingServiceWorker() {
  const params = new URL(self.location.href).searchParams;

  const firebaseConfig = {
    apiKey: params.get('apiKey') || '',
    authDomain: params.get('authDomain') || '',
    projectId: params.get('projectId') || '',
    storageBucket: params.get('storageBucket') || '',
    messagingSenderId: params.get('messagingSenderId') || '',
    appId: params.get('appId') || '',
  };

  const hasValidConfig = Object.values(firebaseConfig).every((value) => Boolean(value));
  if (!hasValidConfig) {
    return;
  }

  if (!firebase.apps.length) {
    firebase.initializeApp(firebaseConfig);
  }

  const messaging = firebase.messaging();

  messaging.onBackgroundMessage((payload) => {
    const notification = payload.notification || {};
    const data = payload.data || {};

    const title = notification.title || data.title || 'Manas AI';
    const body = notification.body || data.body || 'You have a new update.';
    const link = data.link || '/home';

    self.registration.showNotification(title, {
      body,
      icon: '/brand/manas-ai-logo.png',
      badge: '/brand/manas-ai-logo2.png',
      data: { link },
    });
  });

  self.addEventListener('notificationclick', (event) => {
    event.notification.close();

    const targetUrl = (event.notification && event.notification.data && event.notification.data.link) || '/home';

    event.waitUntil(
      clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
        for (const client of windowClients) {
          if ('focus' in client) {
            client.postMessage({ type: 'MANAS_PUSH_CLICK', link: targetUrl });
            if ('navigate' in client) {
              client.navigate(targetUrl);
            }
            return client.focus();
          }
        }

        if (clients.openWindow) {
          return clients.openWindow(targetUrl);
        }

        return Promise.resolve(undefined);
      }),
    );
  });
})();
