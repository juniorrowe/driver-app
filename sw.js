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

// A message from the office arrived. Show it as a notification (this works
// even if the app is closed or the phone is asleep) and also tell any copy
// of the app that happens to be open right now to refresh its thread.
self.addEventListener("push", (event) => {
  let title = "Message from dispatch";
  let body = "You have a new message.";
  try {
    const data = event.data ? event.data.json() : null;
    if (data) {
      title = data.title || title;
      body = data.body || body;
    }
  } catch (e) {}

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, {
        body,
        icon: "icon-192.png",
        badge: "badge-192.png",
        tag: "driver-message",
        renotify: true,
      }),
      self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
        list.forEach((client) => client.postMessage({ type: "new-message" }));
      }),
    ])
  );
});

// Tapping the notification brings an open tab to the front, or opens one.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ("focus" in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow("./");
    })
  );
});
