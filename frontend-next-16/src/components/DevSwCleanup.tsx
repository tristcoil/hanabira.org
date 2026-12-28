"use client";

import { useEffect } from "react";

/**
 * Dev only: unregister any service worker left behind by a previous
 * production build on this origin. next-pwa's `disable` flag skips
 * registration in development but never removes an already-registered
 * worker - which then keeps serving stale cached chunks, so the browser
 * shows old UI across dev-server restarts and reloads.
 */
export default function DevSwCleanup() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "development") return;
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => Promise.all(regs.map((r) => r.unregister())))
      .then((results) => {
        if (results.some(Boolean)) {
          // Drop the workbox caches too, so nothing stale survives
          if (window.caches?.keys) {
            caches.keys().then((keys) => keys.forEach((k) => caches.delete(k)));
          }
          console.info(
            "[DevSwCleanup] Unregistered a stale service worker - reload once for fresh assets"
          );
        }
      })
      .catch(() => {
        /* no SW access (e.g. insecure context) - nothing to clean */
      });
  }, []);
  return null;
}
