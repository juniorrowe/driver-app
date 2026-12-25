const CACHE_NAME = "driver-trips-v2";
const SHELL_FILES = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png",
  "./badge-192.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_FILES))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(names.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  // Only ever handle our own static app-shell files. Supabase calls (and
  // anything else cross-origin) must always go straight to the network -
  // this never caches or intercepts live trip data.
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) {
    return;
  }
  event.respondWith(
    fetch(req)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        return res;
      })
      .catch(() => caches.match(req))
  );
});

// A message from the office (or a reefer-temp reminder) arrived. Show it as
// a notification (this works even if the app is closed or the phone is
// asleep) and also tell any copy of the app that happens to be open right
// now to refresh its thread.
self.addEventListener("push", (event) => {
  let title = "Message from dispatch";
  let body = "You have a new message.";
  let tag = "driver-message";
  let data = null;
  try {
    const payload = event.data ? event.data.json() : null;
    if (payload) {
      title = payload.title || title;
      body = payload.body || body;
      tag = payload.tag || tag;
      data = payload.data || null;
    }
  } catch (e) {}

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, {
        body,
        icon: "icon-192.png",
        badge: "badge-192.png",
        tag,
        renotify: true,
        data,
      }),
      self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
        const message =
          data && data.type === "temp_reminder"
            ? { type: "open-temp-log", trip_id: data.trip_id }
            : { type: "new-message" };
        list.forEach((client) => client.postMessage(message));
      }),
    ])
  );
});

// Tapping the notification brings an open tab to the front, or opens one -
// and if this was a reefer-temp reminder, sends it straight to that trip's
// temp-entry form instead of just the trip list.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data;
  const isTempReminder = data && data.type === "temp_reminder" && data.trip_id;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ("focus" in client) {
          if (isTempReminder) {
            client.postMessage({ type: "open-temp-log", trip_id: data.trip_id });
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(
          isTempReminder ? `./?temp_trip=${encodeURIComponent(data.trip_id)}` : "./"
        );
      }
    })
  );
});
