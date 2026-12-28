"use client";

import Link from "next/link";
import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { ClockIcon } from "@heroicons/react/24/outline";

/**
 * Unit-complete celebration (W5.2). Shown once per unit by the learn-path
 * page (localStorage "unitCelebrated:<unitId>" guard lives in the caller).
 * Never a dead stop: primary action chains into the next unit, or back to
 * the path after the final one.
 */
export default function UnitCompleteModal({
  unitTitle,
  next,
  onClose,
}: {
  unitTitle: string;
  next?: { title: string; minutes: number; href: string };
  onClose: () => void;
}) {
  const handleNext = () => {
    onClose();
  };
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto" role="dialog" aria-modal="true" aria-label="Unit complete">
      <div
        className="fixed inset-0 bg-gray-500 dark:bg-black bg-opacity-75 dark:bg-opacity-80 transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="flex min-h-full items-center justify-center p-4">
        <div className="relative bg-white dark:bg-[#3b4252] shadow-xl dark:shadow-lg rounded-lg overflow-hidden sm:max-w-md w-full">
          <div className="px-4 py-6 sm:p-6 text-center">
            <CheckCircleIcon className="mx-auto h-12 w-12 text-emerald-500 dark:text-[#a3be8c]" aria-hidden="true" />
            <h3 className="mt-3 text-lg font-medium text-gray-900 dark:text-[#eceff4]">Unit complete!</h3>
            <p className="mt-1 text-sm text-gray-700 dark:text-[#d8dee9]">{unitTitle}</p>
            {next && (
              <p className="mt-4 inline-flex items-center gap-1.5 text-sm text-gray-500 dark:text-[#81a1c1]">
                Up next: <span className="font-medium text-gray-700 dark:text-[#d8dee9]">{next.title}</span>
                <ClockIcon className="h-3.5 w-3.5" aria-hidden="true" />~{next.minutes} min
              </p>
            )}
          </div>
          <div className="bg-gray-50 dark:bg-[#2e3440] px-4 py-3 sm:px-6 sm:flex sm:flex-row-reverse">
            {next ? (
              <Link
                href={next.href}
                onClick={handleNext}
                className="w-full sm:w-auto inline-flex items-center justify-center px-4 py-2 text-sm font-medium rounded-md shadow-sm text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
              >
                Start next unit
              </Link>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="w-full sm:w-auto inline-flex items-center justify-center px-4 py-2 text-sm font-medium rounded-md shadow-sm text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
              >
                Back to your path
              </button>
            )}
            <Link
              href="/user-dashboard"
              onClick={onClose}
              className="mt-2 sm:mt-0 sm:mr-3 w-full sm:w-auto inline-flex items-center justify-center px-4 py-2 text-sm text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]"
            >
              View progress →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
