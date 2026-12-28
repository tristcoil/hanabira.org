"use client";

/**
 * Notification settings (BEST_ON_MARKET_INSIGHTS §1).
 *
 * Bonsai: the daily review reminder is the one bonsai on this screen - it is
 * the setting that decides whether the SRS works at all. The weekly digest
 * is a plain row; push, delivery status and the technical detail sit in a
 * muted footer block that only speaks up when something is actually wrong.
 */

import { useCallback, useEffect, useState } from "react";
import { useUser } from "@/lib/localUser";
import {
  BellIcon,
  EnvelopeIcon,
  ChevronDownIcon,
  ArrowPathIcon,
} from "@heroicons/react/24/outline";
import { getTokens, makeAuthenticatedRequest } from "@/utils/api";
import { useToast } from "@/components/ui/ToastProvider";
import {
  isPushSubscribed,
  pushSupport,
  subscribeToPush,
  unsubscribeFromPush,
} from "@/features/notifications/push";

interface Prefs {
  dailyDue: boolean;
  weekly: boolean;
  push: boolean;
  email: string | null;
  configured: boolean;
  pushAvailable: boolean;
}

const DEFAULTS: Prefs = {
  dailyDue: true,
  weekly: true,
  push: false,
  email: null,
  configured: false,
  pushAvailable: false,
};

function Toggle({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] ${
        disabled
          ? "cursor-not-allowed bg-gray-100 dark:bg-[#434c5e]"
          : checked
            ? "bg-indigo-600 dark:bg-[#5e81ac]"
            : "bg-gray-200 dark:bg-[#4c566a]"
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
          checked ? "translate-x-6" : "translate-x-1"
        }`}
      />
    </button>
  );
}

export default function NotificationSettingsClient() {
  const { user } = useUser();
  const { showToast } = useToast();
  const [tokens, setTokens] = useState({ idToken: "", accessToken: "" });
  const [prefs, setPrefs] = useState<Prefs>(DEFAULTS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [deviceSubscribed, setDeviceSubscribed] = useState(false);
  // Read after mount: the server cannot know what this browser supports.
  const [support, setSupport] = useState<ReturnType<typeof pushSupport>>("unsupported");

  useEffect(() => {
    getTokens(setTokens);
  }, [user]);

  useEffect(() => {
    if (!tokens.idToken) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await makeAuthenticatedRequest(
          "GET",
          "/f-api/v1/notification-preferences",
          tokens.idToken
        );
        if (!cancelled && res) setPrefs({ ...DEFAULTS, ...res });
      } catch {
        if (!cancelled)
          showToast({
            type: "error",
            message: "Could not load your settings",
            description: "Refresh the page to try again.",
            duration: 10000,
          });
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tokens.idToken, showToast]);

  useEffect(() => {
    setSupport(pushSupport());
    isPushSubscribed().then(setDeviceSubscribed);
  }, []);

  const save = useCallback(
    async (patch: Partial<Prefs>) => {
      if (!tokens.idToken) return;
      const previous = prefs;
      setPrefs((p) => ({ ...p, ...patch }));
      setSaving(true);
      try {
        const res = await makeAuthenticatedRequest(
          "POST",
          "/f-api/v1/notification-preferences",
          tokens.idToken,
          patch
        );
        if (res) setPrefs((p) => ({ ...p, ...res }));
      } catch {
        setPrefs(previous); // roll back so the UI never lies about what is saved
        showToast({
          type: "error",
          message: "Could not save that change",
          description: "Your previous setting is still in effect.",
          duration: 10000,
        });
      } finally {
        setSaving(false);
      }
    },
    [tokens.idToken, prefs, showToast]
  );

  const togglePush = useCallback(async () => {
    if (!tokens.idToken) return;
    setPushBusy(true);
    try {
      if (deviceSubscribed) {
        await unsubscribeFromPush(tokens.idToken);
        setDeviceSubscribed(false);
        setPrefs((p) => ({ ...p, push: false }));
        showToast({ type: "info", message: "Push notifications turned off", duration: 7000 });
      } else {
        const result = await subscribeToPush(tokens.idToken);
        if (result.ok) {
          setDeviceSubscribed(true);
          setPrefs((p) => ({ ...p, push: true }));
          showToast({
            type: "success",
            message: "Push notifications on",
            description: "This device will be notified when reviews are due and when your class writes.",
            duration: 7000,
          });
        } else {
          showToast({
            type: "error",
            message: "Could not enable push",
            description: "reason" in result ? result.reason : undefined,
            duration: 10000,
          });
        }
      }
    } finally {
      setPushBusy(false);
    }
  }, [deviceSubscribed, tokens.idToken, showToast]);



  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440]">
      <header className="bg-white dark:bg-[#3b4252] shadow-sm dark:shadow-lg">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex justify-between items-center">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-[#eceff4]">
            Notifications
          </h1>
          {saving && (
            <span className="text-sm text-blue-500 dark:text-[#88c0d0]">Saving…</span>
          )}
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* The bonsai: push is the channel we actually run - no spam filter, no
            domain reputation, nothing to get wrong. Email is demoted below. */}
        <section className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
          <div className="px-4 py-5 sm:p-6">
            <div className="flex items-start justify-between gap-6">
              <div className="min-w-0">
                <h2 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center">
                  <BellIcon className="w-5 h-5 mr-2" />
                  Notifications on this device
                </h2>
                <p className="mt-2 text-sm text-gray-600 dark:text-[#d8dee9]">
                  {support === "denied"
                    ? "Blocked in your browser settings - allow notifications for this site first."
                    : support === "unsupported"
                      ? "This browser does not support notifications. Try installing Hanabira to your home screen."
                      : !prefs.pushAvailable
                        ? "Not configured on this server yet."
                        : "One notification on days you have reviews waiting and have not studied yet - or, instead of it, the day you have learned the words that stood between you and a video or book you chose. If you drift away, one nudge a week and a month later. Silent during vacation mode, and never for a handful of cards. In a class, this is also how your teacher's homework and messages reach you - and, if you teach, your students' replies."}
                </p>
              </div>
              <button
                type="button"
                onClick={togglePush}
                disabled={
                  pushBusy || support !== "supported" || !prefs.pushAvailable || loading
                }
                className={`shrink-0 inline-flex items-center px-3 py-1.5 rounded-md text-sm font-medium shadow-sm transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] ${
                  pushBusy || support !== "supported" || !prefs.pushAvailable || loading
                    ? "bg-gray-100 dark:bg-[#434c5e] text-gray-400 dark:text-[#81a1c1] cursor-not-allowed"
                    : deviceSubscribed
                      ? "border border-gray-300 dark:border-[#4c566a] text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
                      : "text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1]"
                }`}
              >
                {pushBusy && <ArrowPathIcon className="w-4 h-4 mr-1.5 animate-spin" />}
                {deviceSubscribed ? "Turn off" : "Turn on"}
              </button>
            </div>
          </div>
        </section>

        {/* Deferred tier: email is off by default and stays out of the way. */}
        <details className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden group">
          <summary className="px-4 py-4 sm:px-6 cursor-pointer flex items-center justify-between text-sm text-gray-700 dark:text-[#d8dee9] hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors">
            <span className="flex items-center">
              <EnvelopeIcon className="w-4 h-4 mr-2 text-gray-400 dark:text-[#81a1c1]" />
              Email instead
              <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-gray-100 dark:bg-[#434c5e] text-gray-500 dark:text-[#81a1c1]">
                off
              </span>
            </span>
            <ChevronDownIcon className="w-4 h-4 text-gray-400 dark:text-[#81a1c1] transition-transform group-open:rotate-180" />
          </summary>

          <div className="border-t border-gray-200 dark:border-[#4c566a] divide-y divide-gray-200 dark:divide-[#4c566a]">
            <p className="px-4 py-3 sm:px-6 text-sm text-gray-500 dark:text-[#81a1c1]">
              Reminders never go out by email unless you switch them on here. Push
              is more reliable and never lands in a spam folder.
              {!prefs.configured && " Email delivery is not configured on this server."}
            </p>

            <div className="px-4 py-4 sm:px-6 flex items-center justify-between gap-6">
              <div className="min-w-0">
                <p className="text-sm font-medium text-gray-900 dark:text-[#eceff4]">
                  Daily review reminder
                </p>
                <p className="mt-1 text-sm text-gray-600 dark:text-[#d8dee9]">
                  Same reminder as above, by email.
                </p>
              </div>
              <Toggle
                checked={prefs.dailyDue}
                onChange={(next) => save({ dailyDue: next })}
                disabled={loading}
                label="Daily review reminder email"
              />
            </div>

            <div className="px-4 py-4 sm:px-6 flex items-center justify-between gap-6">
              <div className="min-w-0">
                <p className="text-sm font-medium text-gray-900 dark:text-[#eceff4]">
                  Weekly progress
                </p>
                <p className="mt-1 text-sm text-gray-600 dark:text-[#d8dee9]">
                  Sunday summary: words and kanji learned, and how much more Japanese
                  you understand than a week ago.
                </p>
              </div>
              <Toggle
                checked={prefs.weekly}
                onChange={(next) => save({ weekly: next })}
                disabled={loading}
                label="Weekly progress email"
              />
            </div>

            <p className="px-4 py-3 sm:px-6 text-xs text-gray-500 dark:text-[#81a1c1]">
              Email would go to{" "}
              <span className="font-medium text-gray-700 dark:text-[#d8dee9]">
                {prefs.email || user.email || "no address set"}
              </span>
              . Every message has a one-click unsubscribe.
            </p>
          </div>
        </details>
      </main>
    </div>
  );
}
