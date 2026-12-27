/**
 * Web-push subscription helpers (BEST_ON_MARKET_INSIGHTS §1).
 *
 * The service worker itself is registered by next-pwa; this module only deals
 * with the PushManager subscription and syncing it to f-api. Push is disabled
 * in dev (next-pwa is disabled there), so every function degrades to a clear
 * "unsupported" rather than throwing.
 */
import { makeAuthenticatedRequest } from "@/utils/api";

export type PushSupport = "supported" | "unsupported" | "denied";

export function pushSupport(): PushSupport {
  if (typeof window === "undefined") return "unsupported";
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return "unsupported";
  if (typeof Notification === "undefined") return "unsupported";
  if (Notification.permission === "denied") return "denied";
  return "supported";
}

/** Outcome of a subscribe attempt; `reason` is safe to show to the user. */
export type SubscribeResult = { ok: true } | { ok: false; reason: string };

/** VAPID keys travel as base64url; PushManager wants an ArrayBuffer view. */
function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const output = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

async function getVapidKey(): Promise<string | null> {
  try {
    const res = await fetch("/f-api/v1/notifications/vapid-public-key");
    const json = await res.json();
    return json?.key || null;
  } catch {
    return null;
  }
}

/** True when this browser already has an active push subscription. */
export async function isPushSubscribed(): Promise<boolean> {
  if (pushSupport() !== "supported") return false;
  try {
    const reg = await navigator.serviceWorker.ready;
    return !!(await reg.pushManager.getSubscription());
  } catch {
    return false;
  }
}

/**
 * Ask for permission, subscribe, and register the subscription with f-api.
 * Returns a human-readable reason on failure so the caller can toast it.
 */
export async function subscribeToPush(idToken: string): Promise<SubscribeResult> {
  if (pushSupport() === "denied") {
    return { ok: false, reason: "Notifications are blocked in your browser settings." };
  }
  if (pushSupport() === "unsupported") {
    return { ok: false, reason: "This browser does not support push notifications." };
  }

  const key = await getVapidKey();
  if (!key) {
    return { ok: false, reason: "Push is not configured on the server yet." };
  }

  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    return { ok: false, reason: "Permission was not granted." };
  }

  try {
    const reg = await navigator.serviceWorker.ready;
    const existing = await reg.pushManager.getSubscription();
    const sub =
      existing ??
      (await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(key),
      }));

    await makeAuthenticatedRequest(
      "POST",
      "/f-api/v1/push-subscription",
      idToken,
      JSON.parse(JSON.stringify(sub))
    );
    return { ok: true };
  } catch (e) {
    return {
      ok: false,
      reason: e instanceof Error ? e.message : "Could not subscribe to push.",
    };
  }
}

/** Unsubscribe this device and forget it server-side. */
export async function unsubscribeFromPush(idToken: string): Promise<void> {
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      await makeAuthenticatedRequest("DELETE", "/f-api/v1/push-subscription", idToken, {
        endpoint: sub.endpoint,
      });
      await sub.unsubscribe();
    }
  } catch {
    /* best effort - the server row is also cleared by the DELETE above */
  }
}
