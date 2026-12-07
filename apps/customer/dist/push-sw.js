// Customer app worker: shows "your order is ready" notifications. Caches nothing.
// It is registered on every visit, because browsers only offer "Install app" to sites with a worker.
self.addEventListener('install', function () {
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(self.clients.claim());
});

// Pass-through: every request goes to the network as usual (nothing is stored offline)
self.addEventListener('fetch', function () {});

// ---------- Push notifications (Firebase Cloud Messaging, data-only messages) ----------
// The server sends { title, body, link, tag, audience, icon }.
// Customers always get the notification, even with the page open (they are often in another app
// or the phone is in a pocket); the open page is also told, so it refreshes the order at once.
// Staff screens in front are only told, because they show their own new-order alert.
self.addEventListener('push', function (event) {
  var payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (e) {
    payload = {};
  }
  var data = payload.data || payload;
  var title = data.title || 'InstaDine';
  var scope = self.registration.scope;
  var options = {
    body: data.body || '',
    tag: data.tag || undefined,
    renotify: Boolean(data.tag),
    icon: data.icon ? new URL(data.icon, self.location.origin).href : scope + 'icons/pwa-192x192.png',
    badge: scope + 'icons/pwa-192x192.png',
    vibrate: [200, 100, 200],
    // Staff alerts stay until someone looks at them
    requireInteraction: data.audience === 'staff',
    data: { link: data.link || scope },
  };

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (windows) {
      var inFront = windows.filter(function (w) {
        return w.visibilityState === 'visible' && w.focused;
      });
      windows.forEach(function (w) {
        w.postMessage({ type: 'instadine-push', data: data });
      });
      if (inFront.length && data.audience !== 'customer') return undefined;
      return self.registration.showNotification(title, options);
    }),
  );
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var link = (event.notification.data && event.notification.data.link) || self.registration.scope;
  var target = new URL(link, self.location.origin);
  // Only ever open pages of this site
  if (target.origin !== self.location.origin) target = new URL(self.registration.scope);

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (windows) {
      for (var i = 0; i < windows.length; i++) {
        var w = windows[i];
        if (w.url.indexOf(self.registration.scope) === 0 && 'focus' in w) {
          return w.focus().then(function (focused) {
            return focused && focused.url !== target.href && 'navigate' in focused ? focused.navigate(target.href) : focused;
          });
        }
      }
      return self.clients.openWindow ? self.clients.openWindow(target.href) : undefined;
    }),
  );
});
