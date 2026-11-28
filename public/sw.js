// =========================================================================
// BEHOLDING JESUS CHURCH (BJC) — BACKGROUND SERVICE WORKER
// Supports Web Push, Background Alerts, Lock Screen & iOS Home Screen PWA Notifications
// Works reliably even when the app is completely closed or screen is locked.
// =========================================================================

const VAPID_PUBLIC_KEY =
  'BNgC0wpK1EQoeeYg0b-f0_OzNRAVSq6ynFNjvyXGfsSEfUxJkFAn_R0scnytEyoORrRvvUrENi6NwbsLyPrWJ2Q';

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Receive background push notification from Apple APNs / Google FCM / Windows WNS
self.addEventListener('push', (event) => {
  let data = {};
  if (event.data) {
    try {
      data = event.data.json();
    } catch (e) {
      try {
        data = { title: 'Beholding Jesus Church', body: event.data.text() };
      } catch (e2) {
        data = {};
      }
    }
  }

  const title = data.title || 'Beholding Jesus Church';
  const rawUrl = typeof data.url === 'string' ? data.url : '/';
  const targetUrl = rawUrl.startsWith('/') && !rawUrl.startsWith('//') ? rawUrl : '/';

  const options = {
    body: data.body || 'You have a new notification in Beholding Jesus Church.',
    icon: data.icon || '/pwa-192x192.png',
    badge: '/icons/icon-192.png',
    tag: data.tag || 'bjc-push-' + Date.now(),
    renotify: true,
    silent: false,
    vibrate: [200, 100, 200],
    timestamp: typeof data.timestamp === 'number' ? data.timestamp : Date.now(),
    data: {
      url: targetUrl,
      notification_id: data.notification_id || null,
      category: data.category || 'feed',
    },
  };

  if (data.image && typeof data.image === 'string') {
    options.image = data.image;
  }

  event.waitUntil(self.registration.showNotification(title, options));
});

// Open or focus the app when user taps the lock screen / home screen banner
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || '/';
  const absoluteUrl = new URL(targetUrl, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windowClients) => {
      for (const client of windowClients) {
        if (client.url && client.url.startsWith(self.location.origin) && 'focus' in client) {
          await client.focus();
          client.postMessage({ type: 'BJC_PUSH_NAVIGATE', url: targetUrl });
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(absoluteUrl);
      }
    })
  );
});

// Automatically recover when Chrome/Android/Apple rotates a push endpoint while app is closed
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil((async () => {
    try {
      const oldSub = event.oldSubscription;
      const applicationServerKey =
        oldSub?.options?.applicationServerKey || urlBase64ToUint8Array(VAPID_PUBLIC_KEY);

      const newSub =
        event.newSubscription ||
        (await self.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey,
        }));

      if (!newSub) return;

      const subJson = newSub.toJSON();
      await fetch('/api/send-push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'sync_subscription',
          old_endpoint: oldSub?.endpoint || null,
          endpoint: newSub.endpoint,
          p256dh: subJson.keys?.p256dh || '',
          auth: subJson.keys?.auth || '',
        }),
      });
    } catch (err) {
      console.warn('[BJC SW] pushsubscriptionchange sync warning:', err);
    }
  })());
});
