/**
 * Custom service-worker additions (BEST_ON_MARKET_INSIGHTS §1).
 *
 * next-pwa injects this file into the generated /sw.js, so push handling lives
 * alongside the existing runtime caching instead of needing a second worker.
 *
 * The payload is written by modules/notifications.py send_push():
 *   { title, body, url }
 */

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { title: "Hanabira", body: event.data ? event.data.text() : "" };
  }

  const title = payload.title || "Hanabira";
  const url = payload.url || "/";

  event.waitUntil(
    self.registration.showNotification(title, {
      body: payload.body || "",
      icon: "/hanabira-icon-192.png",
      badge: "/hanabira-icon-192.png",
      // Collapse repeats: a second reminder replaces the first rather than
      // stacking a pile of notifications the user has to dismiss one by one.
      tag: "hanabira-reviews",
      renotify: true,
      data: { url },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || "/";

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        // Focus an existing tab when one is already open, rather than piling
        // up duplicate tabs every time a reminder is tapped.
        for (const client of clientList) {
          if ("focus" in client) {
            client.navigate(target).catch(() => {});
            return client.focus();
          }
        }
        return self.clients.openWindow(target);
      })
  );
});
