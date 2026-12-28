"use client";

import { useState } from "react";
import { CalendarDaysIcon } from "@heroicons/react/24/solid";
import { makeAuthenticatedRequest } from "@/utils/api";
import { refreshSrsDue } from "@/hooks/useSrsDue";
import { useToast } from "@/components/ui/ToastProvider";

interface RebalanceModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Current overdue count, shown in the confirm copy. */
  overdueCount: number;
  idToken: string;
}

/**
 * Confirm dialog for the once-a-week SRS rebalance: spreads all overdue
 * reviews over the next 7 days via POST /f-api/v1/srs-rebalance. SRS
 * stages are untouched - this reschedules debt, it doesn't forgive it.
 */
export default function RebalanceModal({
  isOpen,
  onClose,
  overdueCount,
  idToken,
}: RebalanceModalProps) {
  const { showToast } = useToast();
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const confirm = async () => {
    if (!idToken || submitting) return;
    setSubmitting(true);
    try {
      const result = await makeAuthenticatedRequest(
        "POST",
        "/f-api/v1/srs-rebalance",
        idToken,
        { days: 7 }
      );
      showToast({
        type: "success",
        message: "Reviews spread out",
        description: `${(result?.rescheduled ?? 0).toLocaleString()} reviews rescheduled over the next ${result?.days ?? 7} days. Your SRS levels are untouched.`,
        duration: 7000,
      });
      refreshSrsDue();
      onClose();
    } catch (err) {
      const e = err as Error & {
        statusCode?: number;
        responseData?: { nextAllowedAt?: string };
      };
      if (e.statusCode === 429) {
        const next = e.responseData?.nextAllowedAt;
        showToast({
          type: "info",
          message: "Rebalance already used this week",
          description: next
            ? `You can spread reviews once a week - available again on ${new Date(next).toLocaleDateString()}.`
            : "You can spread reviews once a week - try again in a few days.",
          duration: 10000,
        });
        onClose();
      } else {
        showToast({
          type: "error",
          message: "Rebalance failed",
          description: "Something went wrong - your reviews are unchanged. Please try again.",
          duration: 10000,
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rebalance-title"
    >
      <div
        className="fixed inset-0 bg-gray-500 bg-opacity-75 transition-opacity dark:bg-black dark:bg-opacity-80"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="flex min-h-full items-center justify-center p-4">
        <div className="relative w-full overflow-hidden rounded-lg bg-white shadow-xl dark:bg-[#3b4252] sm:max-w-md">
          <div className="px-4 py-5 sm:p-6">
            <h3
              id="rebalance-title"
              className="flex items-center text-lg font-medium text-gray-900 dark:text-[#eceff4]"
            >
              <CalendarDaysIcon className="mr-2 h-5 w-5 text-indigo-600 dark:text-[#88c0d0]" />
              Spread out your reviews
            </h3>
            <p className="mt-3 text-sm text-gray-700 dark:text-[#d8dee9]">
              Spread {overdueCount.toLocaleString()} overdue reviews over the next 7 days? Your
              SRS levels are untouched. You can do this once a week.
            </p>
          </div>
          <div className="bg-gray-50 px-4 py-3 dark:bg-[#2e3440] sm:flex sm:flex-row-reverse sm:px-6">
            <button
              onClick={confirm}
              disabled={submitting}
              className={`inline-flex w-full items-center justify-center rounded-md px-4 py-2 text-sm font-medium shadow-sm sm:ml-3 sm:w-auto ${
                submitting
                  ? "cursor-not-allowed bg-gray-100 text-gray-400 dark:bg-[#434c5e] dark:text-[#81a1c1]"
                  : "bg-indigo-600 text-white hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 dark:bg-[#5e81ac] dark:hover:bg-[#81a1c1] dark:focus:ring-[#88c0d0]"
              }`}
            >
              {submitting ? "Spreading…" : "Spread over 7 days"}
            </button>
            <button
              onClick={onClose}
              className="mt-3 inline-flex w-full items-center justify-center rounded-md border border-gray-300 bg-white px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 dark:border-[#4c566a] dark:bg-[#434c5e] dark:text-[#eceff4] dark:hover:bg-[#4c566a] sm:mt-0 sm:w-auto"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
