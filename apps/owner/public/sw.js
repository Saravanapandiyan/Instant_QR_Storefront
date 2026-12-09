// Network-only Service Worker (keeps the app installable, never serves stale files) plus push notifications
self.addEventListener('install', function () {
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches
      .keys()
      .then(function (keys) {
        return Promise.all(keys.map(function (key) { return caches.delete(key); }));
      })
      .then(function () {
        return self.clients.claim();
      }),
  );
});

// Pass-through fetch handler: never cache stale assets, always fetch from network
self.addEventListener('fetch', function (event) {
  if (event.request.method !== 'GET') return;
  event.respondWith(fetch(event.request));
});

// ---------- Push notifications (Firebase Cloud Messaging, data-only messages) ----------
// The server sends { title, body, link, tag, audience, restaurantId }. When this app is open and in front
// and the page says it already shows the alert (same restaurant), nothing pops up twice; otherwise it is shown.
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
    icon: scope + 'icons/pwa-192x192.png',
    badge: scope + 'icons/pwa-192x192.png',
    vibrate: [200, 100, 200],
    // Staff alerts stay until someone looks at them
    requireInteraction: data.audience === 'staff',
    data: { link: data.link || scope },
  };

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (windows) {
      // Only this app's own pages count (not the customer or admin site open in another tab)
      var inFront = windows.filter(function (w) {
        return w.visibilityState === 'visible' && w.focused && w.url.indexOf(scope) === 0;
      });
      if (!inFront.length) return self.registration.showNotification(title, options);
      // Ask the open page whether it already shows this alert (same restaurant selected).
      // No "yes" in time (older page, other restaurant, page busy) means the notification is shown.
      return Promise.all(inFront.map(function (w) { return askPage(w, data); })).then(function (answers) {
        if (answers.indexOf(true) !== -1) return undefined;
        return self.registration.showNotification(title, options);
      });
    }),
  );
});

function askPage(client, data) {
  return new Promise(function (resolve) {
    var done = false;
    var finish = function (value) {
      if (done) return;
      done = true;
      resolve(value);
    };
    try {
      var channel = new MessageChannel();
      channel.port1.onmessage = function (event) {
        finish(Boolean(event.data && event.data.handled));
      };
      client.postMessage({ type: 'instadine-push', data: data }, [channel.port2]);
    } catch (e) {
      finish(false);
      return;
    }
    setTimeout(function () { finish(false); }, 1500);
  });
}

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
