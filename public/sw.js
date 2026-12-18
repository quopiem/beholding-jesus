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

// Cache only the public application shell. API responses, accounts, chat and
// admin pages must never be written to this cache.
const shell = self.bjcShell;
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    if (shell) {
      const cache = await caches.open(shell.name);
      await cache.addAll(shell.paths.map(path => new Request(path, {cache: 'reload'})));
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    if (shell) {
      const names = await caches.keys();
      await Promise.all(names.filter(n => n.startsWith('bjc-shell-') && n !== shell.name).map(n => caches.delete(n)));
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data === 'bjc:check-shell' && event.ports[0]) {
    event.waitUntil((async () => {
      const cache = shell && await caches.open(shell.name);
      const urls = cache ? (await cache.keys()).map(r => new URL(r.url).pathname) : [];
      event.ports[0].postMessage(Boolean(shell && shell.paths.every(p => urls.includes(p))));
    })());
  }
});

self.addEventListener('fetch', event => {
  if (!shell || event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  const documentRequest = event.request.mode === 'navigate' && ['/', '/index.html', '/index'].includes(url.pathname);
  if (!documentRequest && (!shell.paths.includes(url.pathname) || url.search)) return;
  event.respondWith((async () => {
    const cache = await caches.open(shell.name);
    if (documentRequest) {
      try {
        const live = await fetch(event.request, {signal:AbortSignal.timeout(3500)});
        if (live.ok) return live;
      } catch {}
      return (await cache.match('/')) || Response.error();
    }
    return (await cache.match(url.pathname)) || fetch(event.request);
  })());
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
