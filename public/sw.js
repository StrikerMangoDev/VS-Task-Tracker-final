// Service Worker for background and closed-tab Web Push notifications (Tasks, Chat, Mail)

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {
    title: 'Daily Work Portal',
    body: 'You have a new update.',
    url: '/notifications',
    tag: 'mtt-portal-alert',
    icon: '/mango-tree-v3.png',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = {
        ...payload,
        ...parsed,
      };
    } catch {
      try {
        payload.body = event.data.text() || payload.body;
      } catch {}
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: payload.icon || '/mango-tree-v3.png',
      badge: '/mango-tree-v3.png',
      tag: payload.tag || 'mtt-portal-alert',
      requireInteraction: true,
      data: {
        url: payload.url || '/notifications',
      },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const targetUrl = data.url || '/notifications';

  if (data.type === 'IDLE_CONFIRM') {
    const decision =
      event.action === 'working_yes'
        ? 'yes'
        : event.action === 'working_no'
          ? 'no'
          : null;

    event.waitUntil(
      (async () => {
        try {
          if (typeof BroadcastChannel !== 'undefined') {
            const bc = new BroadcastChannel('mtt-idle-confirm');
            bc.postMessage({ type: 'IDLE_CONFIRM_RESPONSE', decision });
            bc.close();
          }
        } catch {}

        const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        for (const client of clientList) {
          try {
            client.postMessage({ type: 'IDLE_CONFIRM_RESPONSE', decision });
          } catch {}
        }

        if (decision !== 'yes') {
          for (const client of clientList) {
            if ('focus' in client) {
              return client.focus();
            }
          }
          if (self.clients.openWindow) {
            return self.clients.openWindow(targetUrl);
          }
        }
        return undefined;
      })()
    );
    return;
  }

  if (data.type === 'AUTO_BREAK_APPLIED') {
    event.waitUntil(
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
        for (const client of clientList) {
          if ('focus' in client) {
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
    );
    return;
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          if ('navigate' in client) {
            return client.navigate(targetUrl).catch(() => client);
          }
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
