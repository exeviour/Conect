// Web Push & notification click handlers imported by Workbox service worker.
self.addEventListener('push', (event) => {
  let payload = {
    title: 'Conect',
    body: 'You have a new notification',
    tag: 'conect-alert',
    url: '/',
    kind: 'message',
    callId: '',
    requireInteraction: false,
    vibrate: [200, 100, 200],
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = { ...payload, ...parsed };
      }
    } catch {
      const text = event.data.text();
      if (text) payload.body = text;
    }
  }

  const safeUrl =
    typeof payload.url === 'string' && payload.url.startsWith('/') ? payload.url : '/';

  const options = {
    body: payload.body,
    icon: '/pwa-192x192.png',
    badge: '/badge-96x96.png',
    tag: payload.tag || 'conect-alert',
    renotify: true,
    silent: false,
    timestamp: Date.now(),
    requireInteraction: Boolean(payload.requireInteraction),
    vibrate: Array.isArray(payload.vibrate) ? payload.vibrate : [200, 100, 200],
    data: {
      url: safeUrl,
      kind: payload.kind || 'message',
      callId: payload.callId || '',
    },
  };

  if (payload.kind === 'call') {
    options.actions = [
      { action: 'answer', title: 'Answer' },
      { action: 'dismiss', title: 'Dismiss' },
    ];
  }

  event.waitUntil(self.registration.showNotification(payload.title || 'Conect', options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action === 'dismiss') {
    return;
  }

  const rawUrl = event.notification.data && event.notification.data.url;
  const targetUrl = typeof rawUrl === 'string' && rawUrl.startsWith('/') ? rawUrl : '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          client.postMessage({
            type: 'conect-notification-click',
            url: targetUrl,
            action: event.action || 'open',
          });
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const key = event.oldSubscription && event.oldSubscription.options
          ? event.oldSubscription.options.applicationServerKey
          : null;
        if (key && self.registration.pushManager) {
          await self.registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: key,
          });
        }
        const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        for (const client of clients) {
          client.postMessage({ type: 'conect-push-rotated' });
        }
      } catch {
        // Window client will re-sync on next open
      }
    })()
  );
});
